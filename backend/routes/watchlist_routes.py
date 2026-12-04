"""Watchlist routes — per-user stock watch management."""
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from datetime import datetime
from models import watchlists

bp = Blueprint('watchlist', __name__)


def _get_user_watchlist(user_id):
    """Get or create empty watchlist for user."""
    wl = watchlists.find_one({'user_id': user_id})
    if not wl:
        wl = {
            'user_id': user_id,
            'symbols': [],
            'created_at': datetime.utcnow()
        }
        watchlists.insert_one(wl)
    return wl


@bp.route('/', methods=['GET'])
@jwt_required()
def get_watchlist():
    """Return list of symbols on user's watchlist."""
    try:
        user_id = get_jwt_identity()
        wl = _get_user_watchlist(user_id)
        return jsonify({'symbols': wl.get('symbols', [])}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/', methods=['POST'])
@jwt_required()
def add_to_watchlist():
    """Add a symbol to the user's watchlist (idempotent)."""
    try:
        user_id = get_jwt_identity()
        data = request.get_json() or {}
        symbol = (data.get('symbol') or '').upper().strip()
        if not symbol:
            return jsonify({'error': 'symbol is required'}), 400
        # Validate: must be alphabetic, 1-5 chars (stock ticker convention)
        if not symbol.isalpha() or len(symbol) > 5:
            return jsonify({'error': 'Invalid stock symbol'}), 400

        wl = _get_user_watchlist(user_id)
        symbols = wl.get('symbols', [])
        if symbol in symbols:
            return jsonify({'message': f'{symbol} already on watchlist', 'symbols': symbols}), 200

        symbols.append(symbol)
        watchlists.update_one(
            {'user_id': user_id},
            {'$set': {'symbols': symbols, 'updated_at': datetime.utcnow()}},
            upsert=True
        )
        return jsonify({'message': f'{symbol} added', 'symbols': symbols}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/<symbol>', methods=['DELETE'])
@jwt_required()
def remove_from_watchlist(symbol):
    """Remove a symbol from the user's watchlist."""
    try:
        user_id = get_jwt_identity()
        sym = symbol.upper()
        wl = watchlists.find_one({'user_id': user_id})
        if not wl:
            return jsonify({'symbols': []}), 200

        symbols = [s for s in wl.get('symbols', []) if s != sym]
        watchlists.update_one(
            {'user_id': user_id},
            {'$set': {'symbols': symbols, 'updated_at': datetime.utcnow()}},
            upsert=True
        )
        return jsonify({'message': f'{sym} removed', 'symbols': symbols}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
