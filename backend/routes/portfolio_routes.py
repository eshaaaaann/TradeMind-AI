"""Portfolio routes — overview, holdings, allocation, equity curve and performance."""
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from datetime import datetime, timedelta
import statistics

from models import transactions, portfolio_snapshots
from services.portfolio_service import get_portfolio, valuation, record_snapshot, apply_daily_change, STARTING_CASH

bp = Blueprint('portfolio', __name__)


@bp.route('/', methods=['GET'])
@jwt_required()
def get_portfolio_overview():
    """Cash, holdings, total value, today's change and return since the account opened."""
    try:
        user_id = get_jwt_identity()
        portfolio = get_portfolio(user_id)
        v = apply_daily_change(user_id, portfolio, valuation(portfolio))
        record_snapshot(user_id, v['total_value'])
        return jsonify({**v, 'holdings_count': len(v['holdings'])}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/holdings', methods=['GET'])
@jwt_required()
def get_holdings():
    try:
        return jsonify(valuation(get_portfolio(get_jwt_identity()))['holdings']), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/allocation', methods=['GET'])
@jwt_required()
def get_allocation():
    """Allocation as [{symbol, percentage, value}], cash included, largest first."""
    try:
        v = valuation(get_portfolio(get_jwt_identity()))
        total = v['total_value']
        allocation = [
            {
                'symbol': h['symbol'],
                'value': h['market_value'],
                'percentage': round((h['market_value'] / total * 100) if total else 0, 2),
            }
            for h in v['holdings']
        ]
        allocation.append({
            'symbol': 'CASH',
            'value': v['cash'],
            'percentage': round((v['cash'] / total * 100) if total else 0, 2),
        })
        allocation.sort(key=lambda x: x['value'], reverse=True)
        return jsonify({'total_value': total, 'allocation': allocation}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/equity-curve', methods=['GET'])
@jwt_required()
def get_equity_curve():
    """Daily account value. Starts with the opening balance, then one point per day the app was used."""
    try:
        user_id = get_jwt_identity()
        try:
            days = max(1, min(int(request.args.get('days', 90)), 730))
        except ValueError:
            days = 90

        portfolio = get_portfolio(user_id)
        v = valuation(portfolio)
        record_snapshot(user_id, v['total_value'])

        cutoff = datetime.utcnow() - timedelta(days=days)
        snapshots = list(portfolio_snapshots.find(
            {'user_id': user_id, 'date': {'$gte': cutoff}},
            sort=[('date', 1)],
        ))

        data = []
        created = portfolio.get('created_at')
        first_date = snapshots[0]['date'] if snapshots else None
        if isinstance(created, datetime) and created >= cutoff and (
            first_date is None or created.date() < first_date.date()
        ):
            data.append({
                'date': created.strftime('%Y-%m-%d'),
                'total_value': round(portfolio.get('initial_cash') or STARTING_CASH, 2),
            })
        for snap in snapshots:
            d = snap['date']
            data.append({
                'date': d.strftime('%Y-%m-%d') if isinstance(d, datetime) else str(d)[:10],
                'total_value': round(snap.get('total_value', 0), 2),
            })
        return jsonify({'data': data}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/performance', methods=['GET'])
@jwt_required()
def get_performance():
    """Win rate and gain/loss from closed (sell) trades; drawdown and volatility from daily snapshots."""
    try:
        user_id = get_jwt_identity()

        sells = list(transactions.find({'user_id': user_id, 'type': 'sell'}, sort=[('timestamp', 1)]))
        pnls = []
        for t in sells:
            pnl = t.get('realized_pnl', t.get('pnl'))
            if pnl is not None:
                pnls.append(float(pnl))

        wins = [p for p in pnls if p > 0]
        losses = [p for p in pnls if p <= 0]
        total_trades = len(pnls)

        portfolio = get_portfolio(user_id)
        current_total = valuation(portfolio)['total_value']
        snapshots = list(portfolio_snapshots.find({'user_id': user_id}, sort=[('date', 1)]))
        equity = [portfolio.get('initial_cash') or STARTING_CASH]
        equity += [s.get('total_value', 0) for s in snapshots]
        equity.append(current_total)

        max_dd, peak = 0.0, equity[0]
        for value in equity:
            peak = max(peak, value)
            if peak > 0:
                max_dd = max(max_dd, (peak - value) / peak * 100)

        returns = [
            (equity[i] - equity[i - 1]) / equity[i - 1]
            for i in range(1, len(equity)) if equity[i - 1] > 0
        ]
        volatility = round(statistics.stdev(returns) * 100, 2) if len(returns) > 1 else 0

        return jsonify({
            'win_rate': round(len(wins) / total_trades * 100, 2) if total_trades else 0,
            'avg_gain': round(statistics.mean(wins), 2) if wins else 0,
            'avg_loss': round(statistics.mean([p for p in losses if p < 0]), 2) if any(p < 0 for p in losses) else 0,
            'realized_pnl': round(sum(pnls), 2),
            'max_drawdown': round(max_dd, 2),
            'volatility': volatility,
            'total_trades': total_trades,
            'winning_trades': len(wins),
            'losing_trades': len(losses),
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
