from flask import Blueprint, request, jsonify
import requests
import os
from datetime import datetime, timedelta

from services.finbert_service import analyze_text

bp = Blueprint('news', __name__)

NEWS_API_KEY = os.getenv('NEWS_API_KEY', 'demo') or 'demo'
PAGE_SIZE = 10

CATEGORY_QUERIES = {
    'business': 'stock market',
    'technology': 'tech stocks',
    'markets': 'stock market OR bond yields',
    'crypto': 'bitcoin OR cryptocurrency',
    'stocks': 'stocks earnings',
}


def _sentiment_from_score(score):
    if score >= 0.1:
        label = 'positive'
    elif score <= -0.1:
        label = 'negative'
    else:
        label = 'neutral'
    return {'label': label, 'score': round(score, 4)}


def _convert_article(article):
    title = article.get('title') or ''
    description = article.get('description') or ''
    result = analyze_text(f'{title} {description}'[:500])
    return {
        'title': title,
        'source': (article.get('source') or {}).get('name') or 'Unknown',
        'author': article.get('author') or '',
        'url': article.get('url') or '',
        'published_at': article.get('publishedAt') or '',
        'description': description,
        'content': article.get('content') or '',
        'image_url': article.get('urlToImage') or '',
        'sentiment': _sentiment_from_score(result['score']),
    }


def fetch_financial_news(query='', category='business', page=1):
    """Fetch from NewsAPI; fall back to simulated articles on any failure or empty result."""
    if NEWS_API_KEY != 'demo':
        try:
            q = query.strip() or CATEGORY_QUERIES.get(category, 'stock market')
            resp = requests.get(
                'https://newsapi.org/v2/everything',
                params={
                    'q': q,
                    'apiKey': NEWS_API_KEY,
                    'pageSize': PAGE_SIZE,
                    'page': page,
                    'sortBy': 'publishedAt',
                    'language': 'en',
                },
                timeout=8,
            )
            data = resp.json()
            if data.get('status') == 'ok':
                articles = [
                    a for a in data.get('articles', [])
                    if a.get('title') and a.get('title') != '[Removed]'
                ]
                if articles:
                    total = int(data.get('totalResults') or 0)
                    return [_convert_article(a) for a in articles], page * PAGE_SIZE < min(total, 100)
        except Exception:
            pass
    return _simulate_news(query, category, page)


_TEMPLATES = [
    ('Stock market hits new highs amid tech rally', 'MarketWatch', 0.62),
    ('Federal Reserve signals potential rate cuts in coming months', 'Reuters', 0.05),
    ('Major bank reports strong quarterly earnings beat', 'Bloomberg', 0.55),
    ('Oil prices surge as supply concerns mount globally', 'CNBC', -0.41),
    ('EV makers face increasing competition in battery sector', 'Financial Times', -0.08),
    ('AI boom drives record trading volumes on Wall Street', 'Wall Street Journal', 0.48),
    ('Consumer spending shows signs of slowdown this quarter', 'AP Business', -0.37),
    ('Pharmaceutical company reports positive late-stage trial results', 'Healthcare Today', 0.51),
    ('Housing market stabilises after months of decline', 'Realtor.com', 0.07),
    ('Cryptocurrency regulation framework takes shape in Congress', 'CoinDesk', 0.02),
    ('Supply chain disruptions continue to hit manufacturing', 'Industry Week', -0.46),
    ('Renewable energy investment reaches an all-time high', 'GreenBiz', 0.44),
    ('Tech layoffs continue despite strong revenue growth', 'TechCrunch', -0.33),
    ('Small-cap stocks outperform large caps this month', "Barron's", 0.29),
    ('Global trade tensions ease as new deal is reached', 'BBC Business', 0.39),
]


def _simulate_news(query='', category='business', page=1):
    q = query.strip().lower()
    templates = _TEMPLATES
    if q:
        matched = [t for t in _TEMPLATES if any(w in t[0].lower() for w in q.split())]
        templates = matched or _TEMPLATES
    # Rotate the list per category so each tab reads differently
    offset = sum(ord(c) for c in (category or '')) % len(templates)
    templates = templates[offset:] + templates[:offset]

    start = (page - 1) * PAGE_SIZE
    chunk = templates[start:start + PAGE_SIZE]
    now = datetime.utcnow()
    results = []
    for i, (title, source, score) in enumerate(chunk):
        published = now - timedelta(hours=(start + i) * 2 + 1)
        results.append({
            'title': title,
            'source': source,
            'author': '',
            'url': '',
            'published_at': published.isoformat() + 'Z',
            'description': f'Sample article for the demo feed. {title}.',
            'content': (
                f'{title}. This is simulated coverage generated because no NewsAPI key is configured. '
                'Add NEWS_API_KEY to backend/.env to load live headlines.'
            ),
            'image_url': '',
            'sentiment': _sentiment_from_score(score),
            'simulated': True,
        })
    return results, start + PAGE_SIZE < len(templates)


TRENDING = [
    {'topic': 'Interest rates', 'query': 'interest rates', 'mentions': 1243, 'sentiment': 'neutral'},
    {'topic': 'AI stocks', 'query': 'AI stocks', 'mentions': 987, 'sentiment': 'positive'},
    {'topic': 'Inflation data', 'query': 'inflation', 'mentions': 876, 'sentiment': 'negative'},
    {'topic': 'Electric vehicles', 'query': 'electric vehicles', 'mentions': 654, 'sentiment': 'mixed'},
    {'topic': 'Cryptocurrency', 'query': 'cryptocurrency', 'mentions': 543, 'sentiment': 'mixed'},
    {'topic': 'Dividend stocks', 'query': 'dividend stocks', 'mentions': 432, 'sentiment': 'positive'},
    {'topic': 'REITs', 'query': 'REIT', 'mentions': 321, 'sentiment': 'neutral'},
    {'topic': 'IPO pipeline', 'query': 'IPO', 'mentions': 298, 'sentiment': 'positive'},
]


@bp.route('/financial-news', methods=['GET'])
def get_financial_news():
    query = request.args.get('query', '')
    category = request.args.get('category', 'business')
    try:
        page = max(1, int(request.args.get('page', 1)))
    except ValueError:
        page = 1
    articles, has_more = fetch_financial_news(query, category, page)
    return jsonify({
        'articles': articles,
        'total': len(articles),
        'page': page,
        'has_more': has_more,
        'live': NEWS_API_KEY != 'demo' and not any(a.get('simulated') for a in articles),
    })


@bp.route('/trending-topics', methods=['GET'])
def get_trending():
    return jsonify(TRENDING)


@bp.route('/article-sentiment', methods=['POST'])
def analyze_article_sentiment():
    data = request.get_json(silent=True) or {}
    text = data.get('text', '')
    title = data.get('title', '')
    if not text and not title:
        return jsonify({'error': 'Text or title required'}), 400
    return jsonify(analyze_text(title + ' ' + text[:500]))
