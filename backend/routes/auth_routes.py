from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity, create_access_token
from models import users, portfolios, watchlists, journal_entries
from models import hash_password, verify_password, to_object_id
from datetime import datetime
import re

bp = Blueprint('auth', __name__)

STARTING_CASH = 100000.0


def _public_user(user):
    return {
        'id': str(user['_id']),
        'username': user['username'],
        'email': user['email'],
        'created_at': user['created_at'].isoformat() if user.get('created_at') else None,
        'role': user.get('role', 'user'),
    }


def _find_user(user_id, projection=None):
    oid = to_object_id(user_id)
    if not oid:
        return None
    return users.find_one({'_id': oid}, projection)


@bp.route('/register', methods=['POST'])
def register():
    try:
        data = request.get_json(silent=True) or {}

        for field in ['username', 'email', 'password']:
            if not str(data.get(field) or '').strip():
                return jsonify({'error': f'{field.capitalize()} is required'}), 400

        username = data['username'].strip().lower()
        email = data['email'].strip().lower()
        password = data['password']

        if not re.match(r'^[a-z0-9_.-]{3,30}$', username):
            return jsonify({'error': 'Username must be 3–30 characters: letters, numbers, dots, dashes or underscores'}), 400
        if not re.match(r'^[\w\.+-]+@[\w\.-]+\.\w+$', email):
            return jsonify({'error': 'Enter a valid email address'}), 400
        if len(password) < 6:
            return jsonify({'error': 'Password must be at least 6 characters'}), 400

        if users.find_one({'$or': [{'username': username}, {'email': email}]}):
            return jsonify({'error': 'That username or email is already registered'}), 409

        now = datetime.utcnow()
        user = {
            'username': username,
            'email': email,
            'password': hash_password(password),
            'created_at': now,
            'role': 'user',
        }
        result = users.insert_one(user)
        user_id = str(result.inserted_id)

        portfolios.insert_one({
            'user_id': user_id,
            'cash': STARTING_CASH,
            'initial_cash': STARTING_CASH,
            'holdings': {},
            'created_at': now,
        })
        watchlists.insert_one({'user_id': user_id, 'symbols': [], 'created_at': now})
        journal_entries.insert_one({'user_id': user_id, 'entries': [], 'created_at': now})

        access_token = create_access_token(identity=user_id)
        user['_id'] = result.inserted_id
        return jsonify({
            'message': 'Registration successful',
            'access_token': access_token,
            'user': _public_user(user),
        }), 201

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/login', methods=['POST'])
def login():
    try:
        data = request.get_json(silent=True) or {}

        if not data.get('username') or not data.get('password'):
            return jsonify({'error': 'Username and password are required'}), 400

        username = data['username'].strip().lower()
        user = users.find_one({'$or': [{'username': username}, {'email': username}]})

        if not user or not verify_password(data['password'], user['password']):
            return jsonify({'error': 'Username or password is incorrect'}), 401

        access_token = create_access_token(identity=str(user['_id']))
        return jsonify({
            'message': 'Login successful',
            'access_token': access_token,
            'user': _public_user(user),
        })

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/profile', methods=['GET'])
@jwt_required()
def get_profile():
    try:
        user = _find_user(get_jwt_identity(), {'password': 0})
        if not user:
            return jsonify({'error': 'User not found'}), 404
        return jsonify(_public_user(user))
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/update-password', methods=['PUT'])
@jwt_required()
def update_password():
    try:
        data = request.get_json(silent=True) or {}
        current_password = data.get('current_password')
        new_password = data.get('new_password')

        if not current_password or not new_password:
            return jsonify({'error': 'Current and new password are required'}), 400
        if len(new_password) < 6:
            return jsonify({'error': 'New password must be at least 6 characters'}), 400

        user = _find_user(get_jwt_identity())
        if not user or not verify_password(current_password, user['password']):
            return jsonify({'error': 'Current password is incorrect'}), 400

        users.update_one({'_id': user['_id']}, {'$set': {'password': hash_password(new_password)}})
        return jsonify({'message': 'Password updated'})

    except Exception as e:
        return jsonify({'error': str(e)}), 500
