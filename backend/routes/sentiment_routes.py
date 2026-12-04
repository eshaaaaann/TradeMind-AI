from flask import Blueprint, request, jsonify
import re

from services.sentiment_engine import analyze_symbol, market_scores, history

bp = Blueprint('sentiment', __name__)

SYMBOL_RE = re.compile(r'^[A-Z][A-Z0-9.\-]{0,9}$')


def _clean(symbol):
    sym = (symbol or '').upper().strip()
    return sym if SYMBOL_RE.match(sym) else None


@bp.route('/analyze/<symbol>', methods=['GET'])
def get_sentiment(symbol):
    sym = _clean(symbol)
    if not sym:
        return jsonify({'error': 'Invalid symbol'}), 400
    return jsonify(analyze_symbol(sym))


@bp.route('/analyze-market', methods=['GET'])
def get_market_sentiment():
    return jsonify(market_scores())


@bp.route('/history/<symbol>', methods=['GET'])
def sentiment_history(symbol):
    sym = _clean(symbol)
    if not sym:
        return jsonify({'error': 'Invalid symbol'}), 400
    try:
        days = int(request.args.get('days', 30))
    except ValueError:
        days = 30
    return jsonify(history(sym, days))


@bp.route('/compare', methods=['POST'])
def compare_sentiments():
    data = request.get_json(silent=True) or {}
    symbols = []
    for s in data.get('symbols', [])[:12]:
        sym = _clean(s)
        if sym and sym not in symbols:
            symbols.append(sym)
    return jsonify([analyze_symbol(s) for s in symbols])
