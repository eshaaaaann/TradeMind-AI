"""
FinBERT demo fallback service.
Uses deterministic hash-based sentiment scoring — no torch/huggingface required.
Replicates the pattern found in sentiment_routes.py.
"""
import math


_SENTIMENT_TEMPLATES = [
    "Stocks rallied today as earnings beat expectations across major tech companies",
    "Fed officials hinted at potential rate cuts coming in the next quarter",
    "Oil prices dropped sharply amid concerns about global demand slowdown",
    "New trade agreement between major economies boosted investor confidence",
    "Retail sales data came in weaker than expected, raising recession fears",
    "Unemployment claims fell to lowest level in three months",
    "Tech sector saw massive institutional buying after strong guidance",
    "Consumer spending slowed significantly during the holiday season",
    "Manufacturing PMI exceeded forecasts indicating expansion continues",
    "Dollar weakened against major currencies on dovish Fed commentary",
]

_LABELS = ['Bearish', 'Slightly Bearish', 'Neutral', 'Slightly Bullish', 'Bullish']


def _hash_to_int(text: str) -> int:
    """Deterministic integer from a string (same algorithm as sentiment_routes)."""
    h = 0
    for c in text.upper():
        h = (h * 31 + ord(c)) % (2 ** 31)
    return h


def analyze_text(text: str) -> dict:
    """
    Return a deterministic sentiment score for the given text.

    Returns:
        {
            'score': float in [-1.0, 1.0],
            'label': one of the 5 label strings,
            'explanation': human-readable summary sentence
        }
    """
    if not text or not text.strip():
        return {'score': 0.0, 'label': 'Neutral', 'explanation': 'No input text provided.'}

    h = _hash_to_int(text[:200])
    # Combine sin/cos waves to get a deterministic value in roughly [-1, 1]
    raw_score = math.sin(h * 0.001) * 0.6 + math.cos(h * 0.003) * 0.4
    score = max(-1.0, min(1.0, round(raw_score, 4)))

    idx = min(4, max(0, int((score + 1) * 2.5)))
    label = _LABELS[idx]
    explanation = _SENTIMENT_TEMPLATES[h % len(_SENTIMENT_TEMPLATES)]

    return {'score': score, 'label': label, 'explanation': explanation}
