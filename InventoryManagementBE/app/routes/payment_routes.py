# app/routes/payment_tracking_routes.py
from flask import Blueprint, request, jsonify, session, send_from_directory, current_app, make_response
from app import db
from app.models.supplier import Supplier
from app.models.supplier import Item
from app.models.payment import SupplierPayment
from app.models.expense import Expense, ensure_expense_schema
from datetime import datetime, date, timedelta
import logging
import traceback
import os
import uuid
from werkzeug.utils import secure_filename
from sqlalchemy import func, or_, and_

payment_tracking_bp = Blueprint('payment_tracking', __name__, url_prefix='/api')
logger = logging.getLogger(__name__)

# File upload configuration for expense receipts/bills
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_FOLDER = os.path.join(os.path.dirname(BASE_DIR), 'uploads')
os.makedirs(UPLOAD_FOLDER, exist_ok=True)
ALLOWED_EXTENSIONS = {'png', 'jpg', 'jpeg', 'webp', 'pdf', 'doc', 'docx', 'xlsx', 'xls', 'txt'}

def allowed_file(filename):
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS

# ==================== Supplier Payment Tracking Routes ====================

@payment_tracking_bp.route('/suppliers-with-items', methods=['GET'])
def get_suppliers_with_items():
    """Get all suppliers with their items and payment information"""
    try:
        # Get all suppliers
        suppliers = Supplier.query.order_by(Supplier.name).all()
        
        if not suppliers:
            return jsonify({
                'success': True,
                'suppliers': []
            }), 200
        
        suppliers_data = []
        for supplier in suppliers:
            # Get items for this supplier
            items = Item.query.filter_by(supplier_id=supplier.id).order_by(Item.created_at.desc()).all()
            
            suppliers_data.append({
                'id': supplier.id,
                'name': supplier.name,
                'company': supplier.company,
                'email': supplier.email,
                'phone': supplier.phone,
                'address': supplier.address,
                'created_at': supplier.created_at.isoformat() if supplier.created_at else None,
                'items': [{
                    'id': item.id,
                    'name': item.name,
                    'model': item.model,
                    'type': item.type,
                    'quantity': item.quantity,
                    'buy_price': item.buy_price,
                    'status': item.status,
                    'created_at': item.created_at.isoformat() if item.created_at else None
                } for item in items]
            })
        
        return jsonify({
            'success': True,
            'suppliers': suppliers_data
        }), 200
        
    except Exception as e:
        logger.error(f"Error fetching suppliers with items: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': 'Failed to fetch suppliers'
        }), 500


@payment_tracking_bp.route('/suppliers/<int:supplier_id>/payments', methods=['GET'])
def get_supplier_payments(supplier_id):
    """Get all payments for a specific supplier"""
    try:
        # Check if supplier exists
        supplier = Supplier.query.get(supplier_id)
        if not supplier:
            return jsonify({
                'success': False,
                'error': 'Supplier not found'
            }), 404
        
        # Get all payments for this supplier
        payments = SupplierPayment.query.filter_by(supplier_id=supplier_id)\
            .order_by(SupplierPayment.payment_date.desc()).all()
        
        return jsonify({
            'success': True,
            'payments': [{
                'id': payment.id,
                'supplier_id': payment.supplier_id,
                'amount': float(payment.amount),
                'payment_method': payment.payment_method,
                'reference_number': payment.reference_number,
                'notes': payment.notes,
                'payment_date': payment.payment_date.isoformat() if payment.payment_date else None,
                'created_at': payment.created_at.isoformat() if payment.created_at else None
            } for payment in payments]
        }), 200
        
    except Exception as e:
        logger.error(f"Error fetching supplier payments: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to fetch payments'
        }), 500


@payment_tracking_bp.route('/suppliers/<int:supplier_id>/payments', methods=['POST'])
def create_payment(supplier_id):
    """Create a new payment record for a supplier"""
    try:
        data = request.get_json()
        
        # Validate required fields
        if not data.get('amount'):
            return jsonify({
                'success': False,
                'error': 'Amount is required'
            }), 400
        
        # Check if supplier exists
        supplier = Supplier.query.get(supplier_id)
        if not supplier:
            return jsonify({
                'success': False,
                'error': 'Supplier not found'
            }), 404
        
        # Validate amount is positive
        amount = float(data['amount'])
        if amount <= 0:
            return jsonify({
                'success': False,
                'error': 'Amount must be greater than 0'
            }), 400
        
        # Create new payment
        payment = SupplierPayment(
            supplier_id=supplier_id,
            amount=amount,
            payment_method=data.get('payment_method', 'Cash'),
            reference_number=data.get('reference_number'),
            notes=data.get('notes'),
            payment_date=datetime.utcnow()
        )
        
        db.session.add(payment)
        db.session.commit()
        
        logger.info(f"Payment of {amount} recorded for supplier {supplier_id}")
        
        return jsonify({
            'success': True,
            'message': 'Payment recorded successfully',
            'payment': {
                'id': payment.id,
                'supplier_id': payment.supplier_id,
                'amount': float(payment.amount),
                'payment_method': payment.payment_method,
                'reference_number': payment.reference_number,
                'notes': payment.notes,
                'payment_date': payment.payment_date.isoformat() if payment.payment_date else None
            }
        }), 201
        
    except ValueError as e:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'Invalid amount value'
        }), 400
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error creating payment: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': 'Failed to record payment'
        }), 500


@payment_tracking_bp.route('/payments/<int:payment_id>', methods=['DELETE'])
def delete_payment(payment_id):
    """Delete a payment record"""
    try:
        payment = SupplierPayment.query.get(payment_id)
        if not payment:
            return jsonify({
                'success': False,
                'error': 'Payment record not found'
            }), 404
        
        # Store supplier_id for logging
        supplier_id = payment.supplier_id
        amount = payment.amount
        
        db.session.delete(payment)
        db.session.commit()
        
        logger.info(f"Payment of {amount} deleted for supplier {supplier_id}")
        
        return jsonify({
            'success': True,
            'message': 'Payment deleted successfully'
        }), 200
        
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error deleting payment: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to delete payment'
        }), 500


@payment_tracking_bp.route('/payments/<int:payment_id>', methods=['PUT'])
def update_payment(payment_id):
    """Update a payment record"""
    try:
        payment = SupplierPayment.query.get(payment_id)
        if not payment:
            return jsonify({
                'success': False,
                'error': 'Payment record not found'
            }), 404
        
        data = request.get_json()
        
        # Update fields if provided
        if 'amount' in data:
            amount = float(data['amount'])
            if amount <= 0:
                return jsonify({
                    'success': False,
                    'error': 'Amount must be greater than 0'
                }), 400
            payment.amount = amount
        
        if 'payment_method' in data:
            payment.payment_method = data['payment_method']
        
        if 'reference_number' in data:
            payment.reference_number = data['reference_number']
        
        if 'notes' in data:
            payment.notes = data['notes']
        
        payment.updated_at = datetime.utcnow()
        db.session.commit()
        
        logger.info(f"Payment {payment_id} updated for supplier {payment.supplier_id}")
        
        return jsonify({
            'success': True,
            'message': 'Payment updated successfully',
            'payment': {
                'id': payment.id,
                'supplier_id': payment.supplier_id,
                'amount': float(payment.amount),
                'payment_method': payment.payment_method,
                'reference_number': payment.reference_number,
                'notes': payment.notes,
                'payment_date': payment.payment_date.isoformat() if payment.payment_date else None
            }
        }), 200
        
    except ValueError as e:
        db.session.rollback()
        return jsonify({
            'success': False,
            'error': 'Invalid amount value'
        }), 400
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error updating payment: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to update payment'
        }), 500


@payment_tracking_bp.route('/suppliers/<int:supplier_id>/payment-summary', methods=['GET'])
def get_supplier_payment_summary(supplier_id):
    """Get payment summary for a specific supplier"""
    try:
        # Check if supplier exists
        supplier = Supplier.query.get(supplier_id)
        if not supplier:
            return jsonify({
                'success': False,
                'error': 'Supplier not found'
            }), 404
        
        # Get all items for this supplier
        items = Item.query.filter_by(supplier_id=supplier_id).all()
        
        # Calculate total purchase amount (quantity × buy_price)
        total_purchase = sum((item.quantity or 0) * (item.buy_price or 0) for item in items)
        
        # Get all payments
        payments = SupplierPayment.query.filter_by(supplier_id=supplier_id).all()
        total_paid = sum(payment.amount for payment in payments)
        
        remaining_balance = total_purchase - total_paid
        
        # Determine payment status
        if remaining_balance <= 0:
            payment_status = 'Paid'
        elif total_paid > 0:
            payment_status = 'Pending'
        else:
            payment_status = 'Unpaid'
        
        return jsonify({
            'success': True,
            'summary': {
                'supplier_id': supplier_id,
                'supplier_name': supplier.name,
                'supplier_company': supplier.company,
                'total_purchase': float(total_purchase),
                'total_paid': float(total_paid),
                'remaining_balance': float(remaining_balance),
                'payment_status': payment_status,
                'items_count': len(items),
                'payments_count': len(payments)
            }
        }), 200
        
    except Exception as e:
        logger.error(f"Error fetching payment summary: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to fetch payment summary'
        }), 500


@payment_tracking_bp.route('/payment-analytics/overview', methods=['GET'])
def get_payment_analytics():
    """Get overall payment analytics"""
    try:
        # Get all suppliers
        suppliers = Supplier.query.all()
        
        total_suppliers = len(suppliers)
        total_purchase = 0
        total_paid = 0
        
        # Calculate totals
        for supplier in suppliers:
            items = Item.query.filter_by(supplier_id=supplier.id).all()
            total_purchase += sum((item.quantity or 0) * (item.buy_price or 0) for item in items)
            
            payments = SupplierPayment.query.filter_by(supplier_id=supplier.id).all()
            total_paid += sum(payment.amount for payment in payments)
        
        remaining_balance = total_purchase - total_paid
        
        # Get payment method distribution
        payment_methods = db.session.query(
            SupplierPayment.payment_method,
            db.func.count(SupplierPayment.id).label('count'),
            db.func.sum(SupplierPayment.amount).label('total_amount')
        ).group_by(SupplierPayment.payment_method).all()
        
        # Get monthly payment trends (last 6 months)
        from sqlalchemy import func, extract
        monthly_trends = db.session.query(
            func.date_format(SupplierPayment.payment_date, '%Y-%m').label('month'),
            func.sum(SupplierPayment.amount).label('total_amount'),
            func.count(SupplierPayment.id).label('payment_count')
        ).filter(
            SupplierPayment.payment_date >= datetime.utcnow().replace(day=1)
        ).group_by('month').order_by('month').limit(6).all()
        
        return jsonify({
            'success': True,
            'analytics': {
                'total_suppliers': total_suppliers,
                'total_purchase': float(total_purchase),
                'total_paid': float(total_paid),
                'remaining_balance': float(remaining_balance),
                'payment_methods': [{
                    'method': pm[0],
                    'count': pm[1],
                    'total_amount': float(pm[2]) if pm[2] else 0
                } for pm in payment_methods],
                'monthly_trends': [{
                    'month': mt[0],
                    'total_amount': float(mt[1]) if mt[1] else 0,
                    'payment_count': mt[2]
                } for mt in monthly_trends]
            }
        }), 200
        
    except Exception as e:
        logger.error(f"Error fetching payment analytics: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': 'Failed to fetch analytics'
        }), 500


@payment_tracking_bp.route('/payments/search', methods=['GET'])
def search_payments():
    """Search payments by reference number, supplier name, or date range"""
    try:
        query = request.args.get('q', '')
        from_date = request.args.get('from_date')
        to_date = request.args.get('to_date')
        
        payments_query = SupplierPayment.query.join(Supplier)
        
        # Search by reference number or supplier name
        if query:
            payments_query = payments_query.filter(
                db.or_(
                    SupplierPayment.reference_number.ilike(f'%{query}%'),
                    Supplier.name.ilike(f'%{query}%'),
                    Supplier.company.ilike(f'%{query}%')
                )
            )
        
        # Filter by date range
        if from_date:
            from_datetime = datetime.strptime(from_date, '%Y-%m-%d')
            payments_query = payments_query.filter(SupplierPayment.payment_date >= from_datetime)
        
        if to_date:
            to_datetime = datetime.strptime(to_date, '%Y-%m-%d')
            to_datetime = to_datetime.replace(hour=23, minute=59, second=59)
            payments_query = payments_query.filter(SupplierPayment.payment_date <= to_datetime)
        
        # Order by most recent first
        payments = payments_query.order_by(SupplierPayment.payment_date.desc()).limit(50).all()
        
        return jsonify({
            'success': True,
            'payments': [{
                'id': payment.id,
                'supplier_id': payment.supplier_id,
                'supplier_name': payment.supplier.name,
                'supplier_company': payment.supplier.company,
                'amount': float(payment.amount),
                'payment_method': payment.payment_method,
                'reference_number': payment.reference_number,
                'notes': payment.notes,
                'payment_date': payment.payment_date.isoformat() if payment.payment_date else None
            } for payment in payments]
        }), 200
        
    except Exception as e:
        logger.error(f"Error searching payments: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to search payments'
        }), 500


@payment_tracking_bp.route('/suppliers/<int:supplier_id>/payment-history', methods=['GET'])
def get_payment_history(supplier_id):
    """Get paginated payment history for a supplier"""
    try:
        page = request.args.get('page', 1, type=int)
        per_page = request.args.get('per_page', 10, type=int)
        
        # Check if supplier exists
        supplier = Supplier.query.get(supplier_id)
        if not supplier:
            return jsonify({
                'success': False,
                'error': 'Supplier not found'
            }), 404
        
        # Get paginated payments
        paginated_payments = SupplierPayment.query.filter_by(supplier_id=supplier_id)\
            .order_by(SupplierPayment.payment_date.desc())\
            .paginate(page=page, per_page=per_page, error_out=False)
        
        return jsonify({
            'success': True,
            'payments': [{
                'id': payment.id,
                'amount': float(payment.amount),
                'payment_method': payment.payment_method,
                'reference_number': payment.reference_number,
                'notes': payment.notes,
                'payment_date': payment.payment_date.isoformat() if payment.payment_date else None
            } for payment in paginated_payments.items],
            'total': paginated_payments.total,
            'pages': paginated_payments.pages,
            'current_page': paginated_payments.page
        }), 200
        
    except Exception as e:
        logger.error(f"Error fetching payment history: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to fetch payment history'
        }), 500


# ==================== Manual Expense Entry & Tracking Routes ====================

DEFAULT_EXPENSE_CATEGORIES = [
    "Office Supplies",
    "Food & Refreshments",
    "Travel & Transport",
    "Utilities & Bills",
    "Maintenance & Repairs",
    "Fuel & Vehicle",
    "Tools & Hardware",
    "Miscellaneous"
]

@payment_tracking_bp.route('/expenses/categories', methods=['GET'])
def get_expense_categories():
    """Get list of expense categories (standard + custom from existing entries)"""
    try:
        custom_cats = db.session.query(Expense.category).distinct().filter(Expense.category != None).all()
        cats_set = set(DEFAULT_EXPENSE_CATEGORIES)
        for (c,) in custom_cats:
            if c and c.strip():
                cats_set.add(c.strip())
        
        # Sort so standard categories remain first, custom alphabetically
        sorted_cats = [c for c in DEFAULT_EXPENSE_CATEGORIES if c in cats_set]
        extra_cats = sorted([c for c in cats_set if c not in DEFAULT_EXPENSE_CATEGORIES])
        
        return jsonify({
            'success': True,
            'categories': sorted_cats + extra_cats
        }), 200
    except Exception as e:
        logger.error(f"Error fetching expense categories: {str(e)}")
        return jsonify({
            'success': True,
            'categories': DEFAULT_EXPENSE_CATEGORIES
        }), 200


@payment_tracking_bp.route('/expenses', methods=['GET'])
def get_expenses():
    """
    Get expenses with comprehensive filtering:
    - filter_type: 'all' | 'daily' | 'monthly' | 'custom'
    - date: specific date 'YYYY-MM-DD' for daily filter
    - month: specific month 'YYYY-MM' for monthly filter
    - from_date / start_date, to_date / end_date for custom range
    - category: category name
    - payment_method: payment method
    - search: search keyword
    - page, limit: pagination
    """
    try:
        filter_type = request.args.get('filter_type', 'all').lower()
        selected_date = request.args.get('date')
        selected_month = request.args.get('month')
        from_date = request.args.get('from_date') or request.args.get('start_date')
        to_date = request.args.get('to_date') or request.args.get('end_date')
        category = request.args.get('category')
        payment_method = request.args.get('payment_method')
        search = request.args.get('search', '').strip()
        
        page = request.args.get('page', 1, type=int)
        limit = request.args.get('limit', 0, type=int)  # 0 means return all, or positive for pagination
        
        query = Expense.query

        # 1. Date / Period Filters
        if filter_type == 'daily':
            if selected_date:
                try:
                    d = datetime.strptime(selected_date, '%Y-%m-%d').date()
                    query = query.filter(Expense.expense_date == d)
                except ValueError:
                    pass
            else:
                # Default daily is today
                query = query.filter(Expense.expense_date == date.today())
                
        elif filter_type == 'monthly':
            if selected_month:
                # format YYYY-MM
                try:
                    parts = selected_month.split('-')
                    y = int(parts[0])
                    m = int(parts[1])
                    start_d = date(y, m, 1)
                    if m == 12:
                        end_d = date(y + 1, 1, 1) - timedelta(days=1)
                    else:
                        end_d = date(y, m + 1, 1) - timedelta(days=1)
                    query = query.filter(and_(Expense.expense_date >= start_d, Expense.expense_date <= end_d))
                except Exception:
                    pass
            else:
                # Default monthly is current month
                today = date.today()
                start_d = date(today.year, today.month, 1)
                if today.month == 12:
                    end_d = date(today.year + 1, 1, 1) - timedelta(days=1)
                else:
                    end_d = date(today.year, today.month + 1, 1) - timedelta(days=1)
                query = query.filter(and_(Expense.expense_date >= start_d, Expense.expense_date <= end_d))
                
        elif filter_type == 'custom':
            if from_date:
                try:
                    fd = datetime.strptime(from_date, '%Y-%m-%d').date()
                    query = query.filter(Expense.expense_date >= fd)
                except ValueError:
                    pass
            if to_date:
                try:
                    td = datetime.strptime(to_date, '%Y-%m-%d').date()
                    query = query.filter(Expense.expense_date <= td)
                except ValueError:
                    pass
        else:
            # Fallback if specific dates passed without filter_type explicitly set
            if from_date:
                try:
                    fd = datetime.strptime(from_date, '%Y-%m-%d').date()
                    query = query.filter(Expense.expense_date >= fd)
                except ValueError:
                    pass
            if to_date:
                try:
                    td = datetime.strptime(to_date, '%Y-%m-%d').date()
                    query = query.filter(Expense.expense_date <= td)
                except ValueError:
                    pass

        # 2. Category Filter
        if category and category.lower() != 'all':
            query = query.filter(Expense.category == category)

        # 3. Payment Method Filter
        if payment_method and payment_method.lower() != 'all':
            query = query.filter(Expense.payment_method == payment_method)

        # 4. Search Keyword Filter
        if search:
            search_pattern = f"%{search}%"
            query = query.filter(
                or_(
                    Expense.description.ilike(search_pattern),
                    Expense.notes.ilike(search_pattern),
                    Expense.category.ilike(search_pattern),
                    Expense.payment_method.ilike(search_pattern),
                    Expense.reference_number.ilike(search_pattern)
                )
            )

        # Order by expense date descending, then id descending
        query = query.order_by(Expense.expense_date.desc(), Expense.id.desc())

        # Total amount for the filtered query
        all_filtered = query.all()
        total_amount = sum(float(e.amount or 0) for e in all_filtered)
        total_count = len(all_filtered)

        # Handle Pagination if requested
        if limit and limit > 0:
            total_pages = max(1, (total_count + limit - 1) // limit)
            offset = (page - 1) * limit
            paginated = all_filtered[offset:offset + limit]
            expense_list = [e.to_dict() for e in paginated]
            return jsonify({
                'success': True,
                'expenses': expense_list,
                'total_count': total_count,
                'total_amount': round(total_amount, 2),
                'page': page,
                'pages': total_pages,
                'limit': limit
            }), 200
        else:
            expense_list = [e.to_dict() for e in all_filtered]
            return jsonify({
                'success': True,
                'expenses': expense_list,
                'total_count': total_count,
                'total_amount': round(total_amount, 2)
            }), 200

    except Exception as e:
        logger.error(f"Error fetching expenses: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': 'Failed to fetch expenses'
        }), 500


@payment_tracking_bp.route('/expenses/summary', methods=['GET'])
def get_expenses_summary():
    """
    Get aggregated expense summaries:
    - Today's total and count
    - Current month total and count
    - Overall spending total and count
    - Category-wise breakdown with totals and percentages
    """
    try:
        today = date.today()
        start_of_month = date(today.year, today.month, 1)
        if today.month == 12:
            end_of_month = date(today.year + 1, 1, 1) - timedelta(days=1)
        else:
            end_of_month = date(today.year, today.month + 1, 1) - timedelta(days=1)

        all_expenses = Expense.query.all()

        today_total = 0.0
        today_count = 0
        month_total = 0.0
        month_count = 0
        overall_total = 0.0
        overall_count = len(all_expenses)

        category_totals = {}
        category_counts = {}

        for exp in all_expenses:
            amt = float(exp.amount or 0.0)
            overall_total += amt

            exp_d = exp.expense_date
            if exp_d == today:
                today_total += amt
                today_count += 1

            if exp_d and start_of_month <= exp_d <= end_of_month:
                month_total += amt
                month_count += 1

            cat = exp.category or "Miscellaneous"
            category_totals[cat] = category_totals.get(cat, 0.0) + amt
            category_counts[cat] = category_counts.get(cat, 0) + 1

        # Calculate percentages
        category_summary = []
        for cat, tot in category_totals.items():
            pct = (tot / overall_total * 100.0) if overall_total > 0 else 0.0
            category_summary.append({
                'category': cat,
                'total': round(tot, 2),
                'count': category_counts.get(cat, 0),
                'percentage': round(pct, 1)
            })

        # Sort categories by highest total first
        category_summary.sort(key=lambda x: x['total'], reverse=True)

        return jsonify({
            'success': True,
            'summary': {
                'today_total': round(today_total, 2),
                'today_count': today_count,
                'month_total': round(month_total, 2),
                'month_count': month_count,
                'overall_total': round(overall_total, 2),
                'overall_count': overall_count,
                'category_summary': category_summary,
                'current_date': today.strftime('%Y-%m-%d'),
                'current_month': today.strftime('%Y-%m')
            }
        }), 200

    except Exception as e:
        logger.error(f"Error calculating expense summary: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': 'Failed to calculate expense summary'
        }), 500


@payment_tracking_bp.route('/expenses', methods=['POST'])
def create_expense():
    """
    Manually add an expense entry.
    Supports application/json and multipart/form-data (for direct bill/receipt file upload).
    """
    try:
        # Check if multipart form data or json
        if request.content_type and 'multipart/form-data' in request.content_type:
            data = request.form.to_dict()
            file = request.files.get('file') or request.files.get('bill_file') or request.files.get('bill')
        else:
            data = request.get_json(silent=True) or {}
            file = None

        description = data.get('description', '').strip()
        amount_raw = data.get('amount')
        
        if not description:
            return jsonify({
                'success': False,
                'error': 'Expense description is required'
            }), 400

        if amount_raw is None or str(amount_raw).strip() == '':
            return jsonify({
                'success': False,
                'error': 'Amount is required'
            }), 400

        try:
            amount = float(amount_raw)
            if amount <= 0:
                return jsonify({
                    'success': False,
                    'error': 'Amount must be greater than 0'
                }), 400
        except ValueError:
            return jsonify({
                'success': False,
                'error': 'Invalid amount number'
            }), 400

        # Parse date
        date_str = data.get('date') or data.get('expense_date')
        if date_str:
            try:
                expense_date = datetime.strptime(date_str, '%Y-%m-%d').date()
            except ValueError:
                expense_date = date.today()
        else:
            expense_date = date.today()

        category = data.get('category', 'Miscellaneous').strip() or 'Miscellaneous'
        payment_method = data.get('payment_method', 'Cash').strip() or 'Cash'
        reference_number = data.get('reference_number', '').strip() or None
        notes = data.get('notes', '').strip() or None

        # Handle file upload if provided
        bill_attachment = None
        bill_original_name = None

        if file and file.filename:
            if allowed_file(file.filename):
                original_name = secure_filename(file.filename)
                unique_name = f"expense_{uuid.uuid4().hex[:10]}_{original_name}"
                save_path = os.path.join(UPLOAD_FOLDER, unique_name)
                file.save(save_path)
                bill_attachment = unique_name
                bill_original_name = file.filename
            else:
                return jsonify({
                    'success': False,
                    'error': 'Invalid file format. Allowed: PNG, JPG, JPEG, WEBP, PDF, DOC, DOCX, XLSX, TXT'
                }), 400
        elif data.get('bill_attachment'):
            # Pre-uploaded filename reference
            bill_attachment = data.get('bill_attachment')
            bill_original_name = data.get('bill_original_name') or bill_attachment

        new_expense = Expense(
            description=description,
            amount=amount,
            expense_date=expense_date,
            category=category,
            payment_method=payment_method,
            reference_number=reference_number,
            bill_attachment=bill_attachment,
            bill_original_name=bill_original_name,
            notes=notes
        )

        db.session.add(new_expense)
        db.session.commit()

        logger.info(f"Recorded expense ID {new_expense.id}: '{description}' - ${amount}")

        return jsonify({
            'success': True,
            'message': 'Expense recorded successfully',
            'expense': new_expense.to_dict()
        }), 201

    except Exception as e:
        db.session.rollback()
        logger.error(f"Error creating expense: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': f'Failed to record expense: {str(e)}'
        }), 500


@payment_tracking_bp.route('/expenses/<int:expense_id>', methods=['GET'])
def get_single_expense(expense_id):
    """Get a single expense by ID"""
    try:
        expense = Expense.query.get(expense_id)
        if not expense:
            return jsonify({
                'success': False,
                'error': 'Expense not found'
            }), 404

        return jsonify({
            'success': True,
            'expense': expense.to_dict()
        }), 200
    except Exception as e:
        logger.error(f"Error fetching expense {expense_id}: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to fetch expense'
        }), 500


@payment_tracking_bp.route('/expenses/<int:expense_id>', methods=['PUT'])
def update_expense(expense_id):
    """
    Update an expense entry.
    Supports updating details and uploading/replacing/removing bill attachment.
    """
    try:
        expense = Expense.query.get(expense_id)
        if not expense:
            return jsonify({
                'success': False,
                'error': 'Expense record not found'
            }), 404

        if request.content_type and 'multipart/form-data' in request.content_type:
            data = request.form.to_dict()
            file = request.files.get('file') or request.files.get('bill_file') or request.files.get('bill')
        else:
            data = request.get_json(silent=True) or {}
            file = None

        if 'description' in data:
            desc = data['description'].strip()
            if not desc:
                return jsonify({
                    'success': False,
                    'error': 'Description cannot be empty'
                }), 400
            expense.description = desc

        if 'amount' in data:
            try:
                amt = float(data['amount'])
                if amt <= 0:
                    return jsonify({
                        'success': False,
                        'error': 'Amount must be greater than 0'
                    }), 400
                expense.amount = amt
            except ValueError:
                return jsonify({
                    'success': False,
                    'error': 'Invalid amount value'
                }), 400

        if 'date' in data or 'expense_date' in data:
            date_str = data.get('date') or data.get('expense_date')
            try:
                expense.expense_date = datetime.strptime(date_str, '%Y-%m-%d').date()
            except Exception:
                pass

        if 'category' in data:
            expense.category = data['category'].strip() or 'Miscellaneous'

        if 'payment_method' in data:
            expense.payment_method = data['payment_method'].strip() or 'Cash'

        if 'reference_number' in data:
            expense.reference_number = data['reference_number'].strip() or None

        if 'notes' in data:
            expense.notes = data['notes'].strip() or None

        # Check remove_bill flag
        remove_bill = data.get('remove_bill') in [True, 'true', '1', 1]
        if remove_bill and expense.bill_attachment:
            old_path = os.path.join(UPLOAD_FOLDER, expense.bill_attachment)
            if os.path.exists(old_path):
                try:
                    os.remove(old_path)
                except Exception:
                    pass
            expense.bill_attachment = None
            expense.bill_original_name = None

        # Handle new bill file upload
        if file and file.filename:
            if allowed_file(file.filename):
                # Remove previous attachment file if exists
                if expense.bill_attachment:
                    old_path = os.path.join(UPLOAD_FOLDER, expense.bill_attachment)
                    if os.path.exists(old_path):
                        try:
                            os.remove(old_path)
                        except Exception:
                            pass

                original_name = secure_filename(file.filename)
                unique_name = f"expense_{uuid.uuid4().hex[:10]}_{original_name}"
                save_path = os.path.join(UPLOAD_FOLDER, unique_name)
                file.save(save_path)
                expense.bill_attachment = unique_name
                expense.bill_original_name = file.filename
            else:
                return jsonify({
                    'success': False,
                    'error': 'Invalid file format. Allowed: PNG, JPG, JPEG, WEBP, PDF, DOC, DOCX, XLSX, TXT'
                }), 400

        expense.updated_at = datetime.utcnow()
        db.session.commit()

        logger.info(f"Updated expense ID {expense.id}")

        return jsonify({
            'success': True,
            'message': 'Expense updated successfully',
            'expense': expense.to_dict()
        }), 200

    except Exception as e:
        db.session.rollback()
        logger.error(f"Error updating expense {expense_id}: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': f'Failed to update expense: {str(e)}'
        }), 500


@payment_tracking_bp.route('/expenses/<int:expense_id>', methods=['DELETE'])
def delete_expense(expense_id):
    """Delete an expense record and its attached bill file if any"""
    try:
        expense = Expense.query.get(expense_id)
        if not expense:
            return jsonify({
                'success': False,
                'error': 'Expense not found'
            }), 404

        # Delete attached bill file from disk
        if expense.bill_attachment:
            file_path = os.path.join(UPLOAD_FOLDER, expense.bill_attachment)
            if os.path.exists(file_path):
                try:
                    os.remove(file_path)
                    logger.info(f"Deleted bill file {expense.bill_attachment}")
                except Exception as file_err:
                    logger.warning(f"Failed to remove bill file: {file_err}")

        db.session.delete(expense)
        db.session.commit()

        logger.info(f"Deleted expense ID {expense_id}")

        return jsonify({
            'success': True,
            'message': 'Expense deleted successfully'
        }), 200

    except Exception as e:
        db.session.rollback()
        logger.error(f"Error deleting expense {expense_id}: {str(e)}")
        return jsonify({
            'success': False,
            'error': 'Failed to delete expense'
        }), 500


@payment_tracking_bp.route('/expenses/upload-bill', methods=['POST'])
def upload_expense_bill():
    """
    Standalone endpoint to upload a bill, receipt, or payment proof document.
    Returns the uploaded filename and URL.
    """
    try:
        if 'file' not in request.files and 'bill_file' not in request.files and 'bill' not in request.files:
            return jsonify({
                'success': False,
                'error': 'No file uploaded'
            }), 400

        file = request.files.get('file') or request.files.get('bill_file') or request.files.get('bill')
        if not file or file.filename == '':
            return jsonify({
                'success': False,
                'error': 'No selected file'
            }), 400

        if not allowed_file(file.filename):
            return jsonify({
                'success': False,
                'error': 'File format not supported. Allowed: PNG, JPG, JPEG, WEBP, PDF, DOC, DOCX, XLSX, TXT'
            }), 400

        original_name = secure_filename(file.filename)
        unique_name = f"expense_{uuid.uuid4().hex[:10]}_{original_name}"
        save_path = os.path.join(UPLOAD_FOLDER, unique_name)
        file.save(save_path)

        return jsonify({
            'success': True,
            'message': 'Bill uploaded successfully',
            'filename': unique_name,
            'original_name': file.filename,
            'url': f"/uploads/{unique_name}"
        }), 200

    except Exception as e:
        logger.error(f"Error uploading bill file: {str(e)}")
        traceback.print_exc()
        return jsonify({
            'success': False,
            'error': f'Failed to upload file: {str(e)}'
        }), 500


@payment_tracking_bp.route('/expenses/bill/<filename>', methods=['GET'])
def get_expense_bill(filename):
    """Serve or download uploaded expense bill / receipt file"""
    try:
        if '..' in filename or filename.startswith('/'):
            return jsonify({'error': 'Invalid filename'}), 400

        file_path = os.path.join(UPLOAD_FOLDER, filename)
        if not os.path.exists(file_path):
            return jsonify({'error': 'Bill attachment not found'}), 404

        as_download = request.args.get('download') in [True, 'true', '1', 1]
        return send_from_directory(
            UPLOAD_FOLDER,
            filename,
            as_attachment=as_download
        )
    except Exception as e:
        logger.error(f"Error serving expense bill {filename}: {str(e)}")
        return jsonify({'error': 'Failed to retrieve bill file'}), 500