"""Trade routes — virtual buy/sell engine.

Orders fill at the same cached quote the UI shows (services.market_data).
Uses a MongoDB multi-document transaction when the server supports it
(replica set / Atlas). On a standalone local MongoDB it falls back to a
single-document conditional update, which is still atomic for the cash and
holdings change, so a double-click can never spend the same cash twice.
"""
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from bson import ObjectId
from pymongo.errors import OperationFailure, ConfigurationError
from datetime import datetime
import hashlib
import re

from models import portfolios, transactions, journal_entries, db, convert_to_serializable, to_object_id
from services.market_data import get_price
from services.portfolio_service import get_portfolio, shares_of, avg_cost_of, valuation, record_snapshot

bp = Blueprint('trade', __name__)

SYMBOL_RE = re.compile(r'^[A-Z][A-Z0-9.\-]{0,9}$')
MAX_QUANTITY = 1_000_000


class TradeError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def _compute_tx_hash(user_id, tx_type, symbol, quantity, timestamp):
    raw = f"{user_id}:{tx_type}:{symbol}:{quantity}:{timestamp.isoformat()}"
    return hashlib.sha256(raw.encode()).hexdigest()


def _parse_order(data):
    symbol = str(data.get('symbol') or '').upper().strip()
    if not SYMBOL_RE.match(symbol):
        raise TradeError('Enter a valid symbol')
    try:
        quantity = int(data.get('quantity'))
    except (TypeError, ValueError):
        raise TradeError('Quantity must be a whole number of shares')
    if quantity <= 0:
        raise TradeError('Quantity must be at least 1 share')
    if quantity > MAX_QUANTITY:
        raise TradeError('Quantity is too large')
    return symbol, quantity


def _supports_transactions(error):
    msg = str(error).lower()
    return getattr(error, 'code', None) == 20 or 'replica set' in msg or 'transaction numbers' in msg


def _run_atomic(work):
    """Run work(session) inside a transaction when possible, else work(None)."""
    try:
        with db.client.start_session() as session:
            with session.start_transaction():
                return work(session)
    except (OperationFailure, ConfigurationError) as e:
        if _supports_transactions(e):
            return work(None)
        raise
    except NotImplementedError:  # test doubles such as mongomock have no sessions
        return work(None)


def _execute(user_id, side, symbol, quantity):
    price = get_price(symbol)
    amount = round(price * quantity, 2)
    get_portfolio(user_id)  # make sure a portfolio exists

    def work(session):
        portfolio = portfolios.find_one({'user_id': user_id}, session=session)
        if not portfolio:
            raise TradeError('Portfolio not found', 404)

        cash = portfolio.get('cash', 0)
        holdings = dict(portfolio.get('holdings') or {})
        current = holdings.get(symbol) or {}
        owned = shares_of(current)
        avg_cost = avg_cost_of(current)
        realized_pnl = None

        if side == 'buy':
            if cash < amount:
                raise TradeError(f'Not enough cash. This order costs ${amount:,.2f} and you have ${cash:,.2f}', 409)
            total_shares = owned + quantity
            new_avg = ((avg_cost * owned) + (price * quantity)) / total_shares
            holdings[symbol] = {'symbol': symbol, 'shares': total_shares, 'avg_cost': round(new_avg, 4)}
            new_cash = round(cash - amount, 2)
        else:
            if owned < quantity:
                raise TradeError(f'You own {owned:g} shares of {symbol}, so you can sell at most {owned:g}', 409)
            realized_pnl = round((price - (avg_cost or price)) * quantity, 2)
            remaining = owned - quantity
            if remaining <= 0:
                holdings.pop(symbol, None)
            else:
                holdings[symbol] = {'symbol': symbol, 'shares': remaining, 'avg_cost': avg_cost}
            new_cash = round(cash + amount, 2)

        # Optimistic lock: only applies if nobody changed this portfolio since we read it.
        # {'version': None} also matches older documents that have no version field yet.
        version = portfolio.get('version')
        result = portfolios.update_one(
            {'_id': portfolio['_id'], 'version': version},
            {'$set': {'cash': new_cash, 'holdings': holdings, 'version': (version or 0) + 1}},
            session=session,
        )
        if result.modified_count != 1:
            raise TradeError('Your portfolio changed while placing this order. Try again.', 409)

        timestamp = datetime.utcnow()
        txn = {
            'user_id': user_id,
            'type': side,
            'symbol': symbol,
            'quantity': quantity,
            'price': price,
            'total': amount,
            'realized_pnl': realized_pnl,
            'timestamp': timestamp,
            'tx_hash': _compute_tx_hash(user_id, side, symbol, quantity, timestamp),
            'status': 'completed',
        }
        txn['_id'] = transactions.insert_one(txn, session=session).inserted_id

        verb = 'Bought' if side == 'buy' else 'Sold'
        note = f'{verb} {quantity} {symbol} at ${price:,.2f}'
        if realized_pnl is not None:
            note += f' (realised P&L {"+" if realized_pnl >= 0 else "-"}${abs(realized_pnl):,.2f})'
        journal_entries.update_one(
            {'user_id': user_id},
            {'$push': {'entries': {
                '_id': ObjectId(),
                'kind': 'trade',
                'text': note,
                'symbol': symbol,
                'created_at': timestamp,
            }}},
            upsert=True,
            session=session,
        )
        return txn, new_cash

    txn, new_cash = _run_atomic(work)

    try:
        record_snapshot(user_id, valuation(portfolios.find_one({'user_id': user_id}))['total_value'])
    except Exception:
        pass

    return txn, new_cash


def _order_endpoint(side):
    try:
        user_id = get_jwt_identity()
        symbol, quantity = _parse_order(request.get_json(silent=True) or {})
        txn, cash = _execute(user_id, side, symbol, quantity)
        verb = 'Bought' if side == 'buy' else 'Sold'
        return jsonify({
            'message': f'{verb} {quantity} {symbol} at ${txn["price"]:,.2f}',
            'transaction': convert_to_serializable(txn),
            'price': txn['price'],
            'total': txn['total'],
            'realized_pnl': txn['realized_pnl'],
            'cash': cash,
        }), 201
    except TradeError as e:
        return jsonify({'error': str(e)}), e.status
    except Exception as e:
        return jsonify({'error': f'Order failed: {e}'}), 500


@bp.route('/buy', methods=['POST'])
@jwt_required()
def buy():
    return _order_endpoint('buy')


@bp.route('/sell', methods=['POST'])
@jwt_required()
def sell():
    return _order_endpoint('sell')


@bp.route('/transactions', methods=['GET'])
@jwt_required()
def get_transactions():
    try:
        user_id = get_jwt_identity()
        try:
            limit = max(1, min(int(request.args.get('limit', 50)), 500))
        except ValueError:
            limit = 50
        cursor = transactions.find({'user_id': user_id}).sort('timestamp', -1).limit(limit)
        return jsonify([convert_to_serializable(t) for t in cursor]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/transaction/<tx_id>', methods=['GET'])
@jwt_required()
def get_transaction(tx_id):
    try:
        oid = to_object_id(tx_id)
        if not oid:
            return jsonify({'error': 'Transaction not found'}), 404
        txn = transactions.find_one({'_id': oid, 'user_id': get_jwt_identity()})
        if not txn:
            return jsonify({'error': 'Transaction not found'}), 404
        return jsonify(convert_to_serializable(txn)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/simulate', methods=['POST'])
@jwt_required()
def simulate_trade():
    """Dry run: returns the price and total an order would fill at right now."""
    try:
        data = request.get_json(silent=True) or {}
        symbol, quantity = _parse_order(data)
        action = 'sell' if str(data.get('action', 'buy')).lower() == 'sell' else 'buy'
        price = get_price(symbol)
        return jsonify({
            'action': action,
            'symbol': symbol,
            'quantity': quantity,
            'estimated_price': price,
            'estimated_total': round(price * quantity, 2),
        })
    except TradeError as e:
        return jsonify({'error': str(e)}), e.status
    except Exception as e:
        return jsonify({'error': str(e)}), 500
