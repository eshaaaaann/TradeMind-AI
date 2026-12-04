from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity
from models import backtests, db, convert_to_serializable
from services.market_data import get_candles
from datetime import datetime, timedelta
import math

bp = Blueprint('backtest', __name__)

def hash_symbol_to_number(symbol):
    """Deterministic hash from symbol string to number (same as market_routes)"""
    h = 0
    for c in symbol.upper():
        h = (h * 31 + ord(c)) % (2**32)
    return h

def hash_symbol_to_int(symbol):
    """Deterministic hash from symbol string to int (same as sentiment_routes)"""
    h = 0
    for c in symbol.upper():
        h = (h * 31 + ord(c)) % (2**31)
    return h

def _generate_candles(symbol, days=365):
    """Daily closes from the shared market data service (live when available, else simulated),
    so a backtest runs on the same prices the dashboard chart shows."""
    return get_candles(symbol)[-days:]

def _generate_open_price(base_close):
    """Generate open price with slight random variation from previous close"""
    seed = hash_symbol_to_number(str(base_close))
    variation = ((seed % 100) - 50) / 10000  # +/- 0.5%
    return round(base_close * (1 + variation), 2)

def _calc_ma(prices, period):
    """Calculate Simple Moving Average"""
    if len(prices) < period:
        return None
    return sum(prices[-period:]) / period

def _calc_max_drawdown(equity_curve):
    """Calculate maximum drawdown from peak to trough"""
    if not equity_curve:
        return 0.0
    peak = equity_curve[0]['value']
    max_dd = 0.0
    for point in equity_curve:
        value = point['value']
        if value > peak:
            peak = value
        dd = (peak - value) / peak * 100
        if dd > max_dd:
            max_dd = dd
    return round(max_dd, 2)

def _calc_sharpe(daily_returns, risk_free=0.0):
    """Calculate Sharpe-like ratio: (mean - rf) / std"""
    if not daily_returns or len(daily_returns) < 2:
        return 0.0
    mean_ret = sum(daily_returns) / len(daily_returns)
    std_ret = math.sqrt(sum((r - mean_ret) ** 2 for r in daily_returns) / len(daily_returns))
    if std_ret == 0:
        return 0.0
    return round((mean_ret - risk_free) / std_ret, 4)

def _zscore(arr):
    """Compute z-score: (x - mean) / std for array"""
    if not arr or len(arr) < 2:
        return 0.0
    mean = sum(arr) / len(arr)
    std = math.sqrt(sum((x - mean) ** 2 for x in arr) / len(arr))
    if std == 0:
        return 0.0
    return (arr[-1] - mean) / std

def _run_ma_crossover_backtest(symbol, start_date, end_date, params):
    """Run MA Crossover strategy backtest"""
    fast_period = int(params.get('fast_period', 10) or 10)
    slow_period = int(params.get('slow_period', 30) or 30)

    # Generate candle data
    candles = _generate_candles(symbol, days=365)

    # Filter by date range
    start = datetime.strptime(start_date, '%Y-%m-%d')
    end = datetime.strptime(end_date, '%Y-%m-%d')
    filtered_candles = [c for c in candles if start <= datetime.strptime(c['time'], '%Y-%m-%d') <= end]

    if len(filtered_candles) < slow_period:
        return {'trades': [], 'equity_curve': [], 'total_return_pct': 0, 'win_rate_pct': 0, 'max_drawdown_pct': 0, 'sharpe_ratio': 0, 'benchmark_return_pct': 0}

    closes = [c['close'] for c in filtered_candles]
    dates = [c['time'] for c in filtered_candles]

    # Initialize backtest state
    cash = 10000.0
    position = 0  # number of shares held
    equity_curve = []
    trades = []
    daily_returns = []
    prev_equity = cash

    # Buy and hold benchmark
    first_close = closes[0]
    last_close = closes[-1]
    benchmark_return = round(((last_close - first_close) / first_close) * 100, 2)

    for i in range(len(closes)):
        current_close = closes[i]
        current_date = dates[i]

        # Calculate MAs using ONLY data up to current day (no look-ahead)
        fast_ma = _calc_ma(closes[:i+1], fast_period)
        slow_ma = _calc_ma(closes[:i+1], slow_period)

        # Get open price for next day (for execution)
        next_open = _generate_open_price(current_close) if i < len(closes) - 1 else current_close

        signal = 0  # 1 = buy, -1 = sell
        if fast_ma is not None and slow_ma is not None:
            if fast_ma > slow_ma:
                signal = 1
            elif fast_ma < slow_ma:
                signal = -1

        # Execute signal at next day's open
        if signal == 1 and position == 0 and i < len(closes) - 1:
            # Buy
            shares = cash / next_open
            position = shares
            cash = 0
            trades.append({
                'date': dates[i+1] if i+1 < len(dates) else current_date,
                'action': 'BUY',
                'price': next_open,
                'shares': round(shares, 4)
            })
        elif signal == -1 and position > 0 and i < len(closes) - 1:
            # Sell
            cash = position * next_open
            trades.append({
                'date': dates[i+1] if i+1 < len(dates) else current_date,
                'action': 'SELL',
                'price': next_open,
                'shares': round(position, 4)
            })
            position = 0

        # Calculate current equity
        current_equity = cash + (position * current_close)
        equity_curve.append({'date': current_date, 'value': round(current_equity, 2)})

        # Daily return for Sharpe
        if prev_equity > 0:
            daily_returns.append((current_equity - prev_equity) / prev_equity)
        prev_equity = current_equity

    # Close any open position at end
    if position > 0:
        final_close = closes[-1]
        cash = position * final_close
        trades.append({
            'date': dates[-1],
            'action': 'SELL',
            'price': final_close,
            'shares': round(position, 4)
        })
        position = 0
        equity_curve[-1]['value'] = round(cash, 2)

    # Calculate metrics
    total_return = round(((cash - 10000) / 10000) * 100, 2)

    # Win rate
    winning_trades = 0
    total_closed_trades = 0
    buy_price = None
    for trade in trades:
        if trade['action'] == 'BUY':
            buy_price = trade['price']
        elif trade['action'] == 'SELL' and buy_price is not None:
            if trade['price'] > buy_price:
                winning_trades += 1
            total_closed_trades += 1
            buy_price = None
    win_rate = round((winning_trades / total_closed_trades * 100) if total_closed_trades > 0 else 0, 2)

    max_drawdown = _calc_max_drawdown(equity_curve)
    sharpe = _calc_sharpe(daily_returns)

    return {
        'trades': trades,
        'equity_curve': equity_curve,
        'total_return_pct': total_return,
        'win_rate_pct': win_rate,
        'max_drawdown_pct': max_drawdown,
        'sharpe_ratio': sharpe,
        'benchmark_return_pct': benchmark_return
    }

def _run_sentiment_cross_backtest(symbol, start_date, end_date, params):
    """Run Sentiment Cross strategy backtest"""
    threshold = float(params.get('threshold', 0.2) or 0.2)

    # Generate candle data
    candles = _generate_candles(symbol, days=365)

    # Filter by date range
    start = datetime.strptime(start_date, '%Y-%m-%d')
    end = datetime.strptime(end_date, '%Y-%m-%d')
    filtered_candles = [c for c in candles if start <= datetime.strptime(c['time'], '%Y-%m-%d') <= end]

    if len(filtered_candles) < 2:
        return {'trades': [], 'equity_curve': [], 'total_return_pct': 0, 'win_rate_pct': 0, 'max_drawdown_pct': 0, 'sharpe_ratio': 0, 'benchmark_return_pct': 0}

    closes = [c['close'] for c in filtered_candles]
    dates = [c['time'] for c in filtered_candles]

    # Generate deterministic sentiment scores for each day (same pattern as sentiment_routes)
    sentiment_scores = []
    for i in range(len(closes)):
        h = hash_symbol_to_int(symbol + dates[i])
        score = (math.sin(h * 0.001) * 0.6 + math.cos(h * 0.003) * 0.4)
        score = max(-1.0, min(1.0, score))
        sentiment_scores.append(round(score, 4))

    # Initialize backtest state
    cash = 10000.0
    position = 0
    equity_curve = []
    trades = []
    daily_returns = []
    prev_equity = cash

    # Buy and hold benchmark
    first_close = closes[0]
    last_close = closes[-1]
    benchmark_return = round(((last_close - first_close) / first_close) * 100, 2)

    for i in range(len(closes)):
        current_close = closes[i]
        current_date = dates[i]

        # Get sentiment score for current day (no look-ahead)
        current_sentiment = sentiment_scores[i]

        # Get open price for next day (for execution)
        next_open = _generate_open_price(current_close) if i < len(closes) - 1 else current_close

        signal = 0
        if current_sentiment > threshold:
            signal = 1
        elif current_sentiment < -threshold:
            signal = -1

        # Execute signal at next day's open
        if signal == 1 and position == 0 and i < len(closes) - 1:
            # Buy
            shares = cash / next_open
            position = shares
            cash = 0
            trades.append({
                'date': dates[i+1] if i+1 < len(dates) else current_date,
                'action': 'BUY',
                'price': next_open,
                'shares': round(shares, 4)
            })
        elif signal == -1 and position > 0 and i < len(closes) - 1:
            # Sell
            cash = position * next_open
            trades.append({
                'date': dates[i+1] if i+1 < len(dates) else current_date,
                'action': 'SELL',
                'price': next_open,
                'shares': round(position, 4)
            })
            position = 0

        # Calculate current equity
        current_equity = cash + (position * current_close)
        equity_curve.append({'date': current_date, 'value': round(current_equity, 2)})

        # Daily return for Sharpe
        if prev_equity > 0:
            daily_returns.append((current_equity - prev_equity) / prev_equity)
        prev_equity = current_equity

    # Close any open position at end
    if position > 0:
        final_close = closes[-1]
        cash = position * final_close
        trades.append({
            'date': dates[-1],
            'action': 'SELL',
            'price': final_close,
            'shares': round(position, 4)
        })
        position = 0
        equity_curve[-1]['value'] = round(cash, 2)

    # Calculate metrics
    total_return = round(((cash - 10000) / 10000) * 100, 2)

    # Win rate
    winning_trades = 0
    total_closed_trades = 0
    buy_price = None
    for trade in trades:
        if trade['action'] == 'BUY':
            buy_price = trade['price']
        elif trade['action'] == 'SELL' and buy_price is not None:
            if trade['price'] > buy_price:
                winning_trades += 1
            total_closed_trades += 1
            buy_price = None
    win_rate = round((winning_trades / total_closed_trades * 100) if total_closed_trades > 0 else 0, 2)

    max_drawdown = _calc_max_drawdown(equity_curve)
    sharpe = _calc_sharpe(daily_returns)

    return {
        'trades': trades,
        'equity_curve': equity_curve,
        'total_return_pct': total_return,
        'win_rate_pct': win_rate,
        'max_drawdown_pct': max_drawdown,
        'sharpe_ratio': sharpe,
        'benchmark_return_pct': benchmark_return
    }

@bp.route('/run', methods=['POST'])
def run_backtest():
    """Submit a backtest request"""
    try:
        data = request.get_json(silent=True) or {}

        # Validate required fields
        required = ['strategy', 'symbol', 'start_date', 'end_date']
        for field in required:
            if not data.get(field):
                return jsonify({'error': f'{field} is required'}), 400

        strategy = data['strategy']
        symbol = data['symbol'].upper()
        start_date = data['start_date']
        end_date = data['end_date']
        params = data.get('params', {})

        if not isinstance(params, dict):
            params = {}
        if strategy == 'ma_crossover':
            try:
                fast = int(params.get('fast_period', 10) or 10)
                slow = int(params.get('slow_period', 30) or 30)
            except (TypeError, ValueError):
                return jsonify({'error': 'Moving-average periods must be whole numbers'}), 400
            if fast < 2 or slow <= fast:
                return jsonify({'error': 'Slow period must be longer than the fast period (fast at least 2)'}), 400

        # Validate strategy
        valid_strategies = ['ma_crossover', 'sentiment_cross']
        if strategy not in valid_strategies:
            return jsonify({'error': f'Invalid strategy. Must be one of: {valid_strategies}'}), 400

        # Validate dates
        try:
            start = datetime.strptime(start_date, '%Y-%m-%d')
            end = datetime.strptime(end_date, '%Y-%m-%d')
            if start >= end:
                return jsonify({'error': 'start_date must be before end_date'}), 400
            if (end - start).days < 10:
                return jsonify({'error': 'Date range must be at least 10 days'}), 400
        except ValueError:
            return jsonify({'error': 'Invalid date format. Use YYYY-MM-DD'}), 400

        # Run the appropriate backtest
        if strategy == 'ma_crossover':
            result = _run_ma_crossover_backtest(symbol, start_date, end_date, params)
        else:  # sentiment_cross
            result = _run_sentiment_cross_backtest(symbol, start_date, end_date, params)

        # Try to get user_id from JWT (optional, since POST /run doesn't require auth)
        user_id = None
        try:
            from flask_jwt_extended import verify_jwt_in_request, get_jwt_identity
            verify_jwt_in_request(optional=True)
            user_id = get_jwt_identity()
        except:
            pass

        # Store result in database
        backtest_doc = {
            'user_id': str(user_id) if user_id else 'anonymous',
            'strategy': strategy,
            'symbol': symbol,
            'params': params,
            'start_date': start_date,
            'end_date': end_date,
            'trades': result['trades'],
            'equity_curve': result['equity_curve'],
            'total_return_pct': result['total_return_pct'],
            'win_rate_pct': result['win_rate_pct'],
            'max_drawdown_pct': result['max_drawdown_pct'],
            'sharpe_ratio': result['sharpe_ratio'],
            'benchmark_return_pct': result['benchmark_return_pct'],
            'created_at': datetime.utcnow()
        }

        # Saving history is optional: a database hiccup should not throw away the result
        result_id = None
        try:
            result_id = str(backtests.insert_one(backtest_doc).inserted_id)
        except Exception:
            pass

        return jsonify({
            'result_id': result_id,
            'message': 'Backtest completed successfully',
            'summary': {
                'total_return_pct': result['total_return_pct'],
                'win_rate_pct': result['win_rate_pct'],
                'max_drawdown_pct': result['max_drawdown_pct'],
                'sharpe_ratio': result['sharpe_ratio'],
                'benchmark_return_pct': result['benchmark_return_pct'],
                'num_trades': len(result['trades'])
            },
            'equity_curve': result['equity_curve'],
            'trades': result['trades']
        }), 201

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@bp.route('/results/<result_id>', methods=['GET'])
def get_backtest_result(result_id):
    """Retrieve saved backtest result by ID"""
    try:
        from bson.objectid import ObjectId
        result = backtests.find_one({'_id': ObjectId(result_id)})

        if not result:
            return jsonify({'error': 'Backtest result not found'}), 404

        # Convert ObjectId and datetime for JSON serialization
        result = convert_to_serializable(result)

        return jsonify(result)

    except Exception as e:
        return jsonify({'error': str(e)}), 500

@bp.route('/history', methods=['GET'])
@jwt_required()
def get_backtest_history():
    """List all backtest results for the authenticated user"""
    try:
        user_id = get_jwt_identity()

        cursor = backtests.find({'user_id': user_id}).sort('created_at', -1)
        results = []
        for doc in cursor:
            doc = convert_to_serializable(doc)
            # Return summary only for history list
            results.append({
                'result_id': doc['_id'],
                'strategy': doc['strategy'],
                'symbol': doc['symbol'],
                'start_date': doc['start_date'],
                'end_date': doc['end_date'],
                'total_return_pct': doc['total_return_pct'],
                'win_rate_pct': doc['win_rate_pct'],
                'max_drawdown_pct': doc['max_drawdown_pct'],
                'sharpe_ratio': doc['sharpe_ratio'],
                'benchmark_return_pct': doc['benchmark_return_pct'],
                'num_trades': len(doc['trades']),
                'created_at': doc['created_at']
            })

        return jsonify(results)

    except Exception as e:
        return jsonify({'error': str(e)}), 500