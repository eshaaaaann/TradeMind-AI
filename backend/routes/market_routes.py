from flask import Blueprint, request, jsonify
from datetime import datetime
import re

from services.market_data import get_quote, get_candles

bp = Blueprint('market', __name__)

SYMBOL_RE = re.compile(r'^[A-Z][A-Z0-9.\-]{0,9}$')

POPULAR_STOCKS = [
    ('AAPL', 'Apple Inc.', 'Technology'),
    ('GOOGL', 'Alphabet Inc.', 'Technology'),
    ('MSFT', 'Microsoft Corporation', 'Technology'),
    ('AMZN', 'Amazon.com Inc.', 'E-Commerce'),
    ('TSLA', 'Tesla Inc.', 'Automotive'),
    ('NVDA', 'NVIDIA Corporation', 'Semiconductors'),
    ('META', 'Meta Platforms Inc.', 'Social Media'),
    ('NFLX', 'Netflix Inc.', 'Entertainment'),
    ('JPM', 'JPMorgan Chase & Co.', 'Banking'),
    ('V', 'Visa Inc.', 'Financial Services'),
    ('WMT', 'Walmart Inc.', 'Retail'),
    ('DIS', 'The Walt Disney Company', 'Entertainment'),
    ('AMD', 'Advanced Micro Devices', 'Semiconductors'),
    ('INTC', 'Intel Corporation', 'Semiconductors'),
    ('BAC', 'Bank of America Corp', 'Banking'),
    ('KO', 'The Coca-Cola Company', 'Beverages'),
    ('PEP', 'PepsiCo Inc.', 'Beverages'),
    ('NKE', 'Nike Inc.', 'Apparel'),
    ('PYPL', 'PayPal Holdings Inc.', 'Fintech'),
    ('UBER', 'Uber Technologies Inc.', 'Ride-sharing'),
]

INDICES = [
    ('SPY', 'S&P 500'),
    ('QQQ', 'Nasdaq 100'),
    ('DIA', 'Dow Jones 30'),
    ('IWM', 'Russell 2000'),
]


def _clean_symbol(symbol):
    sym = (symbol or '').upper().strip()
    return sym if SYMBOL_RE.match(sym) else None


@bp.route('/quote/<symbol>', methods=['GET'])
def quote(symbol):
    sym = _clean_symbol(symbol)
    if not sym:
        return jsonify({'error': 'Invalid symbol'}), 400
    name = next((n for s, n, _ in POPULAR_STOCKS if s == sym), None)
    return jsonify({'symbol': sym, 'name': name, **get_quote(sym)})


@bp.route('/chart/<symbol>', methods=['GET'])
def chart(symbol):
    sym = _clean_symbol(symbol)
    if not sym:
        return jsonify({'error': 'Invalid symbol'}), 400
    resolution = request.args.get('resolution', 'D')
    return jsonify({'symbol': sym, 'data': get_candles(sym, resolution)})


@bp.route('/search', methods=['GET'])
def search_stock():
    query = request.args.get('q', '').strip().lower()
    if not query:
        results = POPULAR_STOCKS[:10]
    else:
        results = [s for s in POPULAR_STOCKS if query in s[0].lower() or query in s[1].lower()]
    return jsonify([{'symbol': s, 'name': n, 'sector': sec} for s, n, sec in results])


@bp.route('/market-overview', methods=['GET'])
def market_overview():
    index_data = {}
    for sym, name in INDICES:
        index_data[sym] = {'name': name, **get_quote(sym)}
    return jsonify({'indices': index_data, 'timestamp': datetime.utcnow().isoformat()})
