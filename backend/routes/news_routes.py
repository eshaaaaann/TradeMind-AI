from flask import Blueprint, request, jsonify
import requests
import os
import re
import time
from datetime import datetime, timedelta, timezone

from services.finbert_service import analyze_text

bp = Blueprint('news', __name__)

# Live news comes from Finnhub (free plan: real-time market and company news).
# With no key ('demo') the feed falls back to simulated articles.
FINNHUB_API_KEY = os.getenv('FINNHUB_API_KEY', 'demo') or 'demo'
NEWS_LIVE = FINNHUB_API_KEY != 'demo'
PAGE_SIZE = 10
NEWS_TTL_SECONDS = 300  # Finnhub free plan allows 60 calls/minute; cache to stay well under it
_news_cache = {}

TICKER_RE = re.compile(r'^[A-Z][A-Z0-9.\-]{0,9}$')

# Finnhub market-news category per UI tab, plus keywords that narrow the general feed
CATEGORY_SOURCES = {
    'business': ('general', ['market', 'stock', 'share', 'earnings', 'economy', 'economic', 'fed', 'rate', 'inflation',
                             'bank', 'invest', 'trade', 'tariff', 'oil', 'profit', 'revenue', 'sales', 'ipo', 'merger',
                             'acqui', 'deal', 'ceo', 'dollar', 'bond', 'nasdaq', 'dow', 's&p', 'wall street', 'company',
                             'retail', 'jobs', 'gdp', 'price']),
    'markets': ('general', ['market', 'stock', 'index', 's&p', 'nasdaq', 'dow', 'yield', 'bond', 'fed', 'rate', 'treasur']),
    'stocks': ('general', ['stock', 'share', 'earnings', 'revenue', 'profit', 'guidance', 'ipo', 'dividend']),
    'technology': ('general', ['tech', 'ai', 'chip', 'semiconductor', 'software', 'apple', 'nvidia', 'microsoft',
                               'google', 'alphabet', 'meta', 'amazon', 'tesla', 'cloud']),
    'crypto': ('crypto', []),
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
    """Finnhub article -> the shape the frontend expects."""
    title = (article.get('headline') or '').strip()
    description = (article.get('summary') or '').strip()
    result = analyze_text(f'{title} {description}'[:500])
    ts = article.get('datetime') or 0
    published = datetime.fromtimestamp(ts, tz=timezone.utc).isoformat().replace('+00:00', 'Z') if ts else ''
    return {
        'title': title,
        'source': article.get('source') or 'Unknown',
        'author': '',
        'url': article.get('url') or '',
        'published_at': published,
        'description': description,
        'content': description,
        'image_url': article.get('image') or '',
        'sentiment': _sentiment_from_score(result['score']),
    }


def _finnhub_get(path, params):
    """GET a Finnhub endpoint with a short cache. Returns a list, or None on any failure."""
    key = (path, tuple(sorted(params.items())))
    cached = _news_cache.get(key)
    now = time.time()
    if cached and now - cached[0] < NEWS_TTL_SECONDS:
        return cached[1]
    try:
        resp = requests.get(
            f'https://finnhub.io/api/v1/{path}',
            params={**params, 'token': FINNHUB_API_KEY},
            timeout=8,
        )
        if resp.status_code != 200:
            return None
        data = resp.json()
        if not isinstance(data, list):
            return None
        _news_cache[key] = (now, data)
        return data
    except Exception:
        return None


def _company_news(symbol):
    today = datetime.utcnow().date()
    return _finnhub_get('company-news', {
        'symbol': symbol,
        'from': (today - timedelta(days=7)).isoformat(),
        'to': today.isoformat(),
    })


def _matches(article, words):
    text = f"{article.get('headline') or ''} {article.get('summary') or ''}".lower()
    # Match at word starts so 'ai' finds "AI chips" but not "said"
    return any(re.search(r'\b' + re.escape(w), text) for w in words)


def fetch_financial_news(query='', category='business', page=1):
    """Live news from Finnhub; falls back to simulated articles if there's no key or Finnhub fails."""
    if NEWS_LIVE:
        q = (query or '').strip()
        raw = None
        if q and TICKER_RE.match(q.upper()) and len(q) <= 5:
            # Looks like a ticker (AAPL, TSLA): company news for that symbol
            raw = _company_news(q.upper())
        if raw is None or (q and not raw):
            feed, keywords = CATEGORY_SOURCES.get(category, ('general', []))
            if q:
                feed, keywords = 'general', [w for w in q.lower().split() if w]
            raw = _finnhub_get('news', {'category': feed})
            if raw is not None and keywords:
                narrowed = [a for a in raw if _matches(a, keywords)]
                # A search shows only matches; a tab falls back to the whole feed if too few match
                raw = narrowed if (q or len(narrowed) >= PAGE_SIZE) else raw
        if raw is not None:
            seen, articles = set(), []
            for a in sorted(raw, key=lambda a: a.get('datetime') or 0, reverse=True):
                title = (a.get('headline') or '').strip()
                if not title or title in seen:
                    continue
                seen.add(title)
                articles.append(a)
            start = (page - 1) * PAGE_SIZE
            chunk = articles[start:start + PAGE_SIZE]
            return [_convert_article(a) for a in chunk], start + PAGE_SIZE < len(articles)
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
                f'{title}. This is simulated coverage generated because no Finnhub key is configured. '
                'Add FINNHUB_API_KEY to backend/.env to load live headlines.'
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
        'live': NEWS_LIVE and not any(a.get('simulated') for a in articles),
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
