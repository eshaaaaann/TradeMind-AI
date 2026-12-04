import os
import pymongo
from bson.objectid import ObjectId
from datetime import datetime, date
import hashlib
from dotenv import load_dotenv

load_dotenv()


class Database:
    def __init__(self, db_name='trademind'):
        # Fail fast (5s) instead of hanging 30s per request when MongoDB is down
        self.client = pymongo.MongoClient(
            os.getenv('MONGO_URI', 'mongodb://localhost:27017'),
            serverSelectionTimeoutMS=5000,
        )
        self.db = self.client[db_name]

    def get_collection(self, name):
        return self.db[name]


# Initialize database
db = Database()

# Collections
users = db.get_collection('users')
portfolios = db.get_collection('portfolios')
transactions = db.get_collection('transactions')
watchlists = db.get_collection('watchlists')
articles = db.get_collection('articles')
sentiment_daily = db.get_collection('sentiment_daily')
journal_entries = db.get_collection('journal_entries')
portfolio_snapshots = db.get_collection('portfolio_snapshots')
backtests = db.get_collection('backtests')


def hash_password(password):
    return hashlib.sha256(password.encode()).hexdigest()


def verify_password(password, hashed):
    return hash_password(password) == hashed


def to_object_id(value):
    """Return an ObjectId for a JWT identity string, or None if it isn't one."""
    try:
        return ObjectId(str(value))
    except Exception:
        return None


def convert_to_serializable(obj):
    """Recursively convert ObjectId / datetime values so the result is JSON-safe."""
    if isinstance(obj, ObjectId):
        return str(obj)
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    if isinstance(obj, dict):
        return {k: convert_to_serializable(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [convert_to_serializable(v) for v in obj]
    return obj
