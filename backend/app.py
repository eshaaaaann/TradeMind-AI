from flask import Flask, jsonify
from flask_cors import CORS
from flask_jwt_extended import JWTManager
from datetime import timedelta
import os
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
# Accept both /api/watchlist and /api/watchlist/ (avoids 308 redirects through the Vite proxy)
app.url_map.strict_slashes = False

# Configuration
app.config['JWT_SECRET_KEY'] = os.getenv('JWT_SECRET_KEY', 'trade-mind-secret-key-change-in-production')
app.config['JWT_ACCESS_TOKEN_EXPIRES'] = timedelta(hours=12)

# Initialize extensions
CORS(app, supports_credentials=True)
jwt = JWTManager(app)


# Return JWT problems in the same {"error": ...} shape as every other endpoint
@jwt.expired_token_loader
def _expired(_header, _payload):
    return jsonify({'error': 'Your session expired. Sign in again.'}), 401


@jwt.invalid_token_loader
def _invalid(reason):
    return jsonify({'error': f'Invalid session token: {reason}'}), 401


@jwt.unauthorized_loader
def _missing(reason):
    return jsonify({'error': 'Sign in to continue.'}), 401


# Import routes after app creation to avoid circular imports
from routes import auth_routes, market_routes, news_routes, sentiment_routes, trade_routes, portfolio_routes, insights_routes, backtest_routes, watchlist_routes

# Register blueprints
app.register_blueprint(auth_routes.bp, url_prefix='/api/auth')
app.register_blueprint(market_routes.bp, url_prefix='/api/market')
app.register_blueprint(news_routes.bp, url_prefix='/api/news')
app.register_blueprint(sentiment_routes.bp, url_prefix='/api/sentiment')
app.register_blueprint(trade_routes.bp, url_prefix='/api/trade')
app.register_blueprint(portfolio_routes.bp, url_prefix='/api/portfolio')
app.register_blueprint(insights_routes.bp, url_prefix='/api/insights')
app.register_blueprint(backtest_routes.bp, url_prefix='/api/backtest')
app.register_blueprint(watchlist_routes.bp, url_prefix='/api/watchlist')


@app.route('/')
def index():
    return {'message': 'TradeMind API is running'}


def _check_database():
    """Say clearly at startup whether MongoDB is reachable, instead of failing on the first request."""
    from models import db
    try:
        db.client.admin.command('ping')
        print(' * MongoDB: connected')
    except Exception:
        print('\n * MongoDB: NOT REACHABLE at', os.getenv('MONGO_URI', 'mongodb://localhost:27017'))
        print(' * Start MongoDB first (Windows: "net start MongoDB" in an admin terminal, or open MongoDB Compass),')
        print(' * then restart this server. Sign-in and trading need the database.\n')


if __name__ == '__main__':
    if os.environ.get('WERKZEUG_RUN_MAIN') != 'true':  # only once, not again in the debug reloader
        _check_database()
    app.run(debug=True, port=int(os.getenv('PORT', 5000)))
