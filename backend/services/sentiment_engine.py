"""
Deterministic per-symbol, per-day sentiment (demo stand-in for FinBERT on news).

Each symbol has a stable base tone; the daily score drifts around it, so a
30-day history has real shape and today's score can be compared against it.
"""
import math
import statistics
from datetime import date, datetime, timedelta

TRACKED_SYMBOLS = ['SPY', 'QQQ', 'AAPL', 'MSFT', 'GOOGL', 'TSLA', 'NVDA', 'META']

LABELS = ['Bearish', 'Slightly bearish', 'Neutral', 'Slightly bullish', 'Bullish']

SUMMARIES = [
    'Earnings beat expectations across large-cap tech and lifted the tone of coverage',
    'Coverage centres on possible rate cuts next quarter',
    'Falling oil prices and demand worries weigh on the headlines',
    'A new trade agreement improved the tone of investor coverage',
    'Weaker retail sales data raised recession questions in the press',
    'Unemployment claims fell to a three-month low',
    'Strong forward guidance drew institutional buying',
    'Reports point to slower consumer spending this season',
    'Manufacturing data beat forecasts, pointing to continued expansion',
    'A softer dollar after dovish Fed comments is the main theme',
]


def _hash(text):
    h = 0
    for c in text.upper():
        h = (h * 31 + ord(c)) % (2 ** 31)
    return h


def label_for(score):
    idx = min(4, max(0, int((score + 1) * 2.5)))
    return LABELS[idx]


def base_score(symbol):
    h = _hash(symbol)
    return max(-1.0, min(1.0, math.sin(h * 0.001) * 0.6 + math.cos(h * 0.003) * 0.4))


def score_on(symbol, day):
    """Sentiment for a symbol on a given date, in [-1, 1]."""
    h = _hash(symbol)
    d = day.toordinal()
    s = base_score(symbol) * 0.7 + 0.22 * math.sin(h * 0.37 + d * 0.45) + 0.08 * math.sin(d * 1.3 + h)
    return round(max(-1.0, min(1.0, s)), 4)


def analyze_symbol(symbol, day=None):
    sym = symbol.upper().strip()
    day = day or date.today()
    score = score_on(sym, day)
    h = _hash(sym + day.isoformat())
    return {
        'symbol': sym,
        'sentiment_score': score,
        'label': label_for(score),
        'body': SUMMARIES[h % len(SUMMARIES)],
        'article_count': (h % 40) + 12,
        'calculated_at': datetime.utcnow().isoformat(),
    }


def history(symbol, days=30):
    sym = symbol.upper().strip()
    days = max(2, min(int(days), 365))
    today = date.today()
    out = []
    for i in range(days - 1, -1, -1):
        d = today - timedelta(days=i)
        s = score_on(sym, d)
        out.append({'date': d.isoformat(), 'sentiment_score': s, 'label': label_for(s)})
    return out


def market_scores(symbols=None):
    return [analyze_symbol(s) for s in (symbols or TRACKED_SYMBOLS)]


def unusual_moves(symbols, threshold=1.5, window=30):
    """Flag symbols whose score today is unusual versus their own recent history."""
    alerts = []
    for sym in symbols:
        series = [p['sentiment_score'] for p in history(sym, window + 1)]
        past, today_score = series[:-1], series[-1]
        if len(past) < 2:
            continue
        mean = statistics.mean(past)
        std = statistics.stdev(past)
        if std == 0:
            continue
        z = (today_score - mean) / std
        if abs(z) <= threshold:
            continue
        direction = 'unusually bullish' if z > 0 else 'unusually bearish'
        alerts.append({
            'symbol': sym.upper(),
            'sentiment_score': today_score,
            'label': label_for(today_score),
            'z_score': round(z, 2),
            'mean_score': round(mean, 4),
            'std_score': round(std, 4),
            'direction': direction,
            'severity': 'high' if abs(z) > 2.5 else 'medium',
            'message': f'{sym.upper()} sentiment is {direction} against its {window}-day average',
            'detected_at': datetime.utcnow().isoformat(),
        })
    alerts.sort(key=lambda a: abs(a['z_score']), reverse=True)
    return alerts
