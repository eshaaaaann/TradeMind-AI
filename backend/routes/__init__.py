"""Barrel export for all Flask blueprint modules."""
import types

# Import each route module preserving its module-level identity so app.py
# can access `module.bp` (not just the bare Blueprint).
from . import auth_routes, market_routes, news_routes, sentiment_routes
from . import trade_routes, portfolio_routes, insights_routes, backtest_routes, watchlist_routes

__all__ = [
    'auth_routes', 'market_routes', 'news_routes', 'sentiment_routes',
    'trade_routes', 'portfolio_routes', 'insights_routes', 'backtest_routes', 'watchlist_routes',
]
