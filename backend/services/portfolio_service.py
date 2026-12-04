"""Shared portfolio helpers used by the trade and portfolio routes."""
from datetime import datetime

from models import portfolios, portfolio_snapshots
from services.market_data import get_quote

STARTING_CASH = 100000.0


def get_portfolio(user_id):
    """Fetch the user's portfolio, creating a fresh one if it doesn't exist."""
    portfolio = portfolios.find_one({'user_id': user_id})
    if not portfolio:
        portfolio = {
            'user_id': user_id,
            'cash': STARTING_CASH,
            'initial_cash': STARTING_CASH,
            'holdings': {},
            'created_at': datetime.utcnow(),
        }
        portfolios.insert_one(portfolio)
    return portfolio


def shares_of(info):
    return info.get('shares', info.get('quantity', 0)) or 0


def avg_cost_of(info):
    return info.get('avg_cost', info.get('average_cost', 0)) or 0


def holdings_with_prices(portfolio):
    """Holdings enriched with the current quote. One quote lookup per symbol."""
    items = []
    for sym, info in (portfolio.get('holdings') or {}).items():
        shares = shares_of(info)
        if shares <= 0:
            continue
        quote = get_quote(sym)
        price = quote['current']
        avg_cost = avg_cost_of(info)
        market_value = round(shares * price, 2)
        cost_basis = round(shares * avg_cost, 2)
        unrealized = round(market_value - cost_basis, 2)
        items.append({
            'symbol': sym,
            'shares': shares,
            'avg_cost': round(avg_cost, 2),
            'current_price': price,
            'prev_close': quote['prev_close'],
            'market_value': market_value,
            'cost_basis': cost_basis,
            'unrealized_pnl': unrealized,
            'unrealized_pnl_percent': round((unrealized / cost_basis * 100) if cost_basis else 0, 2),
            'day_change': round(shares * (price - quote['prev_close']), 2),
        })
    items.sort(key=lambda h: h['market_value'], reverse=True)
    return items


def valuation(portfolio):
    holdings = holdings_with_prices(portfolio)
    cash = round(portfolio.get('cash', 0), 2)
    holdings_value = round(sum(h['market_value'] for h in holdings), 2)
    day_change = round(sum(h['day_change'] for h in holdings), 2)
    total = round(cash + holdings_value, 2)
    initial = portfolio.get('initial_cash') or STARTING_CASH
    return {
        'cash': cash,
        'holdings': holdings,
        'holdings_value': holdings_value,
        'total_value': total,
        'daily_pnl': day_change,
        'daily_pnl_percent': round((day_change / (total - day_change) * 100) if (total - day_change) else 0, 2),
        'initial_cash': initial,
        'total_return': round(total - initial, 2),
        'total_return_percent': round(((total - initial) / initial * 100) if initial else 0, 2),
    }


def apply_daily_change(user_id, portfolio, v):
    """
    Today's change = current value minus the value at the start of today
    (the last snapshot from an earlier day, or the opening balance for a new account).
    Comparing every holding against yesterday's close would wrongly count shares
    bought today as gains or losses.
    """
    try:
        today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
        base = None
        snap = portfolio_snapshots.find_one({'user_id': user_id, 'date': {'$lt': today}}, sort=[('date', -1)])
        if snap:
            base = snap.get('total_value')
        else:
            created = portfolio.get('created_at')
            if isinstance(created, datetime) and created >= today:
                base = portfolio.get('initial_cash') or STARTING_CASH
        if base:
            change = round(v['total_value'] - base, 2)
            v['daily_pnl'] = change
            v['daily_pnl_percent'] = round(change / base * 100, 2)
    except Exception:
        pass
    return v


def record_snapshot(user_id, total_value):
    """Upsert today's equity value so the equity curve builds up day by day."""
    try:
        today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
        portfolio_snapshots.update_one(
            {'user_id': user_id, 'date': today},
            {'$set': {'total_value': round(total_value, 2), 'updated_at': datetime.utcnow()}},
            upsert=True,
        )
    except Exception:
        pass  # a missing snapshot should never break a page load or a trade
