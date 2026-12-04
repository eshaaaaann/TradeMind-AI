"""Insights routes — market summary, unusual-sentiment alerts, symbol briefs and the trading journal."""
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from bson.objectid import ObjectId
from datetime import datetime
import re

from models import journal_entries, convert_to_serializable, to_object_id
from services.sentiment_engine import market_scores, analyze_symbol, unusual_moves, label_for, TRACKED_SYMBOLS
from routes.news_routes import fetch_financial_news

bp = Blueprint('insights', __name__)

SYMBOL_RE = re.compile(r'^[A-Z][A-Z0-9.\-]{0,9}$')


def _tone(avg):
    if avg > 0.3:
        return 'bullish'
    if avg > 0.1:
        return 'cautiously optimistic'
    if avg > -0.1:
        return 'neutral'
    if avg > -0.3:
        return 'cautiously pessimistic'
    return 'bearish'


@bp.route('/summary', methods=['GET'])
def get_summary():
    """Market-wide summary: overall sentiment, breadth, leaders and the latest headlines."""
    try:
        scores = market_scores()
        avg = sum(s['sentiment_score'] for s in scores) / len(scores)
        top = max(scores, key=lambda s: s['sentiment_score'])
        bottom = min(scores, key=lambda s: s['sentiment_score'])
        positive = sum(1 for s in scores if s['sentiment_score'] > 0)

        articles, _ = fetch_financial_news(category='business', page=1)
        headlines = [
            {
                'title': a['title'],
                'source': a['source'],
                'url': a.get('url') or '',
                'published_at': a.get('published_at') or '',
                'sentiment': a.get('sentiment'),
            }
            for a in articles[:5]
        ]

        tone = _tone(avg)
        observations = [
            f'{positive} of {len(scores)} tracked symbols have positive news sentiment',
            f'Most positive coverage: {top["symbol"]} ({top["sentiment_score"]:+.2f})',
            f'Most negative coverage: {bottom["symbol"]} ({bottom["sentiment_score"]:+.2f})',
        ]
        summary_text = (
            f'News sentiment across the {len(scores)} tracked symbols averages {avg:+.2f}, '
            f'a {tone} tone overall. ' + '. '.join(observations) + '.'
        )

        return jsonify({
            'generated_at': datetime.utcnow().isoformat(),
            'overall_sentiment': {'score': round(avg, 4), 'label': label_for(avg), 'tone': tone},
            'symbol_sentiments': scores,
            'observations': observations,
            'headlines': headlines,
            'summary_text': summary_text,
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/alerts', methods=['GET'])
def get_alerts():
    """Symbols whose sentiment today is unusual against their own 30-day history (|z| > 1.5)."""
    try:
        symbols = list(TRACKED_SYMBOLS)
        extra = request.args.get('symbols', '')
        for s in extra.split(','):
            sym = s.strip().upper()
            if sym and SYMBOL_RE.match(sym) and sym not in symbols:
                symbols.append(sym)
        alerts = unusual_moves(symbols)
        return jsonify({
            'alerts': alerts,
            'count': len(alerts),
            'stats': {'threshold': 1.5, 'window_days': 30, 'total_symbols_analyzed': len(symbols)},
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/news/<symbol>', methods=['GET'])
def get_company_news(symbol):
    """Recent articles about a symbol, each with a sentiment score, plus today's symbol sentiment."""
    try:
        sym = (symbol or '').upper().strip()
        if not SYMBOL_RE.match(sym):
            return jsonify({'error': 'Invalid symbol'}), 400
        articles, _ = fetch_financial_news(query=sym, category='stocks', page=1)
        return jsonify({
            'symbol': sym,
            'sentiment_context': analyze_symbol(sym),
            'articles': articles[:8],
            'count': min(len(articles), 8),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


def _normalise_entry(entry):
    """Journal entries come from two writers (notes and trades, old and new); give them one shape."""
    created = entry.get('created_at') or entry.get('timestamp') or ''
    if isinstance(created, str):
        try:
            created = datetime.fromisoformat(created.replace('Z', ''))
        except ValueError:
            created = None
    return {
        '_id': str(entry['_id']) if entry.get('_id') else None,
        'kind': entry.get('kind') or ('trade' if entry.get('type') == 'trade' else 'note'),
        'text': entry.get('text') or entry.get('content') or entry.get('action') or '',
        'symbol': entry.get('symbol'),
        'sentiment_context': convert_to_serializable(entry.get('sentiment_context')),
        'created_at': created.isoformat() if isinstance(created, datetime) else None,
    }


@bp.route('/journal', methods=['GET'])
@jwt_required()
def get_journal():
    try:
        user_id = get_jwt_identity()
        try:
            page = max(1, int(request.args.get('page', 1)))
            per_page = int(request.args.get('per_page', 50))
        except ValueError:
            page, per_page = 1, 50
        if per_page < 1 or per_page > 100:
            per_page = 50

        journal = journal_entries.find_one({'user_id': user_id}) or {}
        entries = [_normalise_entry(e) for e in journal.get('entries', [])]
        entries.sort(key=lambda e: e['created_at'] or '', reverse=True)

        total = len(entries)
        start = (page - 1) * per_page
        return jsonify({
            'entries': entries[start:start + per_page],
            'total': total,
            'page': page,
            'per_page': per_page,
            'pages': max(1, -(-total // per_page)),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/journal', methods=['POST'])
@jwt_required()
def add_journal_entry():
    """Add a note with an optional symbol; today's sentiment for that symbol is attached automatically."""
    try:
        user_id = get_jwt_identity()
        data = request.get_json(silent=True) or {}

        text = str(data.get('text') or data.get('content') or '').strip()
        if not text:
            return jsonify({'error': 'Write something before saving the entry'}), 400
        if len(text) > 4000:
            return jsonify({'error': 'Entries are limited to 4,000 characters'}), 400

        symbol = str(data.get('symbol') or '').strip().upper() or None
        if symbol and not SYMBOL_RE.match(symbol):
            return jsonify({'error': 'Invalid symbol'}), 400

        sentiment_context = None
        if symbol:
            s = analyze_symbol(symbol)
            sentiment_context = {
                'symbol': symbol,
                'sentiment_score': s['sentiment_score'],
                'label': s['label'],
            }

        entry = {
            '_id': ObjectId(),
            'kind': 'note',
            'text': text,
            'symbol': symbol,
            'sentiment_context': sentiment_context,
            'created_at': datetime.utcnow(),
        }
        journal_entries.update_one({'user_id': user_id}, {'$push': {'entries': entry}}, upsert=True)
        return jsonify({'message': 'Entry saved', 'entry': _normalise_entry(entry)}), 201
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/journal/<entry_id>', methods=['DELETE'])
@jwt_required()
def delete_journal_entry(entry_id):
    try:
        oid = to_object_id(entry_id)
        if not oid:
            return jsonify({'error': 'Invalid entry ID'}), 400
        result = journal_entries.update_one(
            {'user_id': get_jwt_identity()},
            {'$pull': {'entries': {'_id': oid}}},
        )
        if result.modified_count == 0:
            return jsonify({'error': 'Entry not found'}), 404
        return jsonify({'message': 'Entry deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500
