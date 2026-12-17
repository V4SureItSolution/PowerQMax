import re
from flask import Blueprint, request, jsonify
from app import db
from app.models.customer import Customer, ensure_customer_schema

customer_bp = Blueprint('customer', __name__)


def _clean_sg_phone(raw):
    text = str(raw or '').strip()
    if not text:
        return ''
    digits = re.sub(r'\D', '', re.sub(r'^\+?65[\s-]*', '', text))
    if not digits:
        return ''
    if len(digits) != 8:
        raise ValueError('Singapore phone numbers must be exactly 8 digits (+65)')
    return f'+65 {digits}'


@customer_bp.route('/customers', methods=['GET'])
def list_customers():
    try:
        ensure_customer_schema()
        rows = Customer.query.order_by(Customer.created_at.desc(), Customer.id.desc()).all()
        return jsonify({
            'success': True,
            'customers': [c.to_dict() for c in rows],
        }), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


@customer_bp.route('/customers', methods=['POST'])
def create_customer():
    try:
        ensure_customer_schema()
        data = request.get_json() or {}
        name = (data.get('name') or '').strip()
        company = (data.get('company') or '').strip()
        if not name and not company:
            return jsonify({'success': False, 'error': 'Customer Name or Company Name is required'}), 400

        try:
            phone = _clean_sg_phone(data.get('phone'))
            hp = _clean_sg_phone(data.get('hp'))
        except ValueError as ve:
            return jsonify({'success': False, 'error': str(ve)}), 400

        cust = Customer(
            name=name or company,
            company=company,
            email=(data.get('email') or '').strip(),
            phone=phone,
            hp=hp,
            website=(data.get('website') or '').strip(),
            address=(data.get('address') or '').strip(),
            category=(data.get('category') or 'Regular').strip() or 'Regular',
        )
        db.session.add(cust)
        db.session.commit()
        return jsonify({'success': True, 'customer': cust.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500


@customer_bp.route('/customers/<int:cid>', methods=['PUT'])
def update_customer(cid):
    try:
        ensure_customer_schema()
        cust = Customer.query.get_or_404(cid)
        data = request.get_json() or {}

        if 'name' in data or 'company' in data:
            new_name = (data.get('name') if 'name' in data else cust.name or '').strip()
            new_company = (data.get('company') if 'company' in data else cust.company or '').strip()
            if not new_name and not new_company:
                return jsonify({'success': False, 'error': 'Customer Name or Company Name is required'}), 400
            cust.name = new_name or new_company
            if 'company' in data:
                cust.company = new_company

        try:
            if 'phone' in data:
                cust.phone = _clean_sg_phone(data.get('phone'))
            if 'hp' in data:
                cust.hp = _clean_sg_phone(data.get('hp'))
        except ValueError as ve:
            return jsonify({'success': False, 'error': str(ve)}), 400

        if 'email' in data:
            cust.email = (data.get('email') or '').strip()
        if 'website' in data:
            cust.website = (data.get('website') or '').strip()
        if 'address' in data:
            cust.address = (data.get('address') or '').strip()
        if 'category' in data:
            cust.category = (data.get('category') or 'Regular').strip() or 'Regular'

        db.session.commit()
        return jsonify({'success': True, 'customer': cust.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500


@customer_bp.route('/customers/<int:cid>', methods=['DELETE'])
def delete_customer(cid):
    try:
        ensure_customer_schema()
        cust = Customer.query.get_or_404(cid)
        db.session.delete(cust)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Customer deleted'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
