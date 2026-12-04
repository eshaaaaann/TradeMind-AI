"""
Single source of truth for prices.

Every route (market, trade, portfolio, backtest) reads prices from here, so the
price a user sees on a quote is the price their order fills at.

Live data comes from Finnhub when FINNHUB_API_KEY is set; anything that fails
(no key, rate limit, unknown symbol, free-tier endpoint) falls back to a
deterministic simulation so the demo always works.
"""
import math
import os
import time
from datetime import datetime, timedelta

import requests
from dotenv import load_dotenv

load_dotenv()

FINNHUB_API_KEY = os.getenv('FINNHUB_API_KEY', 'demo') or 'demo'
QUOTE_TTL_SECONDS = 60
CANDLE_TTL_SECONDS = 600

_quote_cache = {}
_candle_cache = {}


def hash_symbol(symbol):
    h = 0
    for c in symbol.upper():
        h = (h * 31 + ord(c)) % (2 ** 32)
    return h


def _r2(x):
    return round(float(x), 2)


def simulated_quote(symbol):
    """Deterministic, realistic quote: price 10–509, daily move within ±3%."""
    sym = symbol.upper()
    current = hash_symbol(sym) % 500 + 10
    frac = ((hash_symbol(sym + 'ch') % 600) - 300) / 10000.0  # -0.03 .. +0.0299
    prev_close = current / (1 + frac)
    open_ = prev_close * (1 + frac * 0.3)
    swing = abs(frac) * 0.3 + 0.002
    high = max(current, open_) * (1 + swing)
    low = min(current, open_) * (1 - swing)
    return {
        'current': _r2(current),
        'open': _r2(open_),
        'high': _r2(high),
        'low': _r2(low),
        'prev_close': _r2(prev_close),
        'change': _r2(current - prev_close),
        'change_percent': round(frac * 100, 2),
        'source': 'simulated',
    }


def _finnhub_quote(symbol):
    if FINNHUB_API_KEY == 'demo':
        return None
    try:
        resp = requests.get(
            'https://finnhub.io/api/v1/quote',
            params={'symbol': symbol.upper(), 'token': FINNHUB_API_KEY},
            timeout=4,
        )
        resp.raise_for_status()
        data = resp.json()
        current = data.get('c') or 0
        prev = data.get('pc') or 0
        if current <= 0:  # unknown symbol or no data
            return None
        change = current - prev if prev else 0
        return {
            'current': _r2(current),
            'open': _r2(data.get('o') or current),
            'high': _r2(data.get('h') or current),
            'low': _r2(data.get('l') or current),
            'prev_close': _r2(prev or current),
            'change': _r2(change),
            'change_percent': round((change / prev) * 100, 2) if prev else 0.0,
            'source': 'live',
        }
    except Exception:
        return None


def get_quote(symbol):
    sym = symbol.upper().strip()
    cached = _quote_cache.get(sym)
    now = time.time()
    if cached and now - cached[0] < QUOTE_TTL_SECONDS:
        return dict(cached[1])
    quote = _finnhub_quote(sym) or simulated_quote(sym)
    _quote_cache[sym] = (now, quote)
    return dict(quote)


def get_price(symbol):
    return get_quote(symbol)['current']


def simulated_candles(symbol, days=365, end_price=None):
    """
    Deterministic daily closes: a gentle trend plus ~1.2% daily noise.
    When end_price is given the series is scaled so the last close matches it.
    """
    sym = symbol.upper()
    seed = hash_symbol(sym) or 1
    state = seed
    price = float(hash_symbol(sym) % 500 + 10)
    closes = []
    for i in range(days):
        state = (1103515245 * state + 12345) % (2 ** 31)
        noise = (state / 2 ** 31 - 0.5) * 0.024
        trend = math.sin(seed * 0.01 + i * 0.035) * 0.0025
        price = max(1.0, price * (1 + trend + noise))
        closes.append(price)

    scale = (end_price / closes[-1]) if end_price and closes[-1] else 1.0
    today = datetime.now()
    return [
        {
            'time': (today - timedelta(days=days - 1 - i)).strftime('%Y-%m-%d'),
            'close': _r2(c * scale),
        }
        for i, c in enumerate(closes)
    ]


def _finnhub_candles(symbol, resolution='D'):
    if FINNHUB_API_KEY == 'demo':
        return None
    try:
        end_time = int(datetime.utcnow().timestamp())
        start_time = end_time - 365 * 24 * 3600
        resp = requests.get(
            'https://finnhub.io/api/v1/stock/candle',
            params={
                'symbol': symbol.upper(),
                'resolution': resolution,
                'from': start_time,
                'to': end_time,
                'token': FINNHUB_API_KEY,
            },
            timeout=6,
        )
        data = resp.json()
        if resp.status_code != 200 or data.get('s') != 'ok':
            return None
        return [
            {'time': datetime.fromtimestamp(t).strftime('%Y-%m-%d'), 'close': _r2(c)}
            for t, c in zip(data.get('t', []), data.get('c', []))
            if c is not None
        ] or None
    except Exception:
        return None


def get_candles(symbol, resolution='D'):
    sym = symbol.upper().strip()
    key = (sym, resolution)
    cached = _candle_cache.get(key)
    now = time.time()
    if cached and now - cached[0] < CANDLE_TTL_SECONDS:
        return list(cached[1])
    candles = _finnhub_candles(sym, resolution)
    if not candles:
        candles = simulated_candles(sym, end_price=get_price(sym))
    _candle_cache[key] = (now, candles)
    return list(candles)
