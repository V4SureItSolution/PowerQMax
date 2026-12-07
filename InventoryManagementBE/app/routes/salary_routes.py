from flask import Blueprint, request, jsonify
from app import db
from app.models.salary import Salary, compute_salary_breakdown
from app.models.employee import Employee
from datetime import datetime, date
import logging
from flask_cors import CORS

salary_bp = Blueprint('salary', __name__, url_prefix='/api/salary')
CORS(salary_bp)
logger = logging.getLogger(__name__)


def _apply_salary_fields(salary, data):
    """Populate and calculate wage structure, OT/Sunday breakdown, and totals on a Salary record."""
    stype = str(data.get('salary_type', getattr(salary, 'salary_type', 'monthly')) or 'monthly').strip().lower()
    if stype not in ('monthly', 'daily'):
        stype = 'monthly'
    salary.salary_type = stype

    if 'base_rate' in data and data.get('base_rate') is not None and data.get('base_rate') != '':
        salary.base_rate = float(data['base_rate'])
    elif salary.id is None:
        salary.base_rate = float(data.get('basic_salary') or 0.0)

    if 'working_days' in data:
        salary.working_days = float(data.get('working_days') or 0.0)
    if 'days_worked' in data:
        salary.days_worked = float(data.get('days_worked') or 0.0)
    if 'sunday_days' in data:
        salary.sunday_days = float(data.get('sunday_days') or 0.0)
    if 'ot_hours_15' in data:
        salary.ot_hours_15 = float(data.get('ot_hours_15') or 0.0)
    if 'sunday_hours_20' in data:
        salary.sunday_hours_20 = float(data.get('sunday_hours_20') or 0.0)

    breakdown = compute_salary_breakdown(
        salary_type=salary.salary_type,
        base_rate=salary.base_rate,
        working_days=salary.working_days,
        days_worked=salary.days_worked,
        sunday_days=salary.sunday_days,
        ot_hours_15=salary.ot_hours_15,
        sunday_hours_20=salary.sunday_hours_20,
    )

    if 'basic_salary' in data and data.get('basic_salary') is not None and data.get('basic_salary') != '':
        salary.basic_salary = float(data['basic_salary'])
    else:
        salary.basic_salary = breakdown['basic_salary']

    if 'standard_ot_pay' in data and data.get('standard_ot_pay') is not None and data.get('standard_ot_pay') != '':
        salary.standard_ot_pay = float(data['standard_ot_pay'])
    else:
        salary.standard_ot_pay = breakdown['standard_ot_pay']

    if 'sunday_pay' in data and data.get('sunday_pay') is not None and data.get('sunday_pay') != '':
        salary.sunday_pay = float(data['sunday_pay'])
    else:
        salary.sunday_pay = breakdown['sunday_pay']

    if 'overtime_pay' in data and data.get('overtime_pay') is not None and data.get('overtime_pay') != '':
        salary.overtime_pay = float(data['overtime_pay'])
    else:
        salary.overtime_pay = breakdown['overtime_pay']

    if 'allowances' in data:
        salary.allowances = float(data.get('allowances') or 0.0)
    if 'bonus' in data:
        salary.bonus = float(data.get('bonus') or 0.0)
    if 'deductions' in data:
        salary.deductions = float(data.get('deductions') or 0.0)
    if 'cpf_employee' in data:
        salary.cpf_employee = float(data.get('cpf_employee') or 0.0)
    if 'cpf_employer' in data:
        salary.cpf_employer = float(data.get('cpf_employer') or 0.0)
    if 'payment_method' in data:
        salary.payment_method = data.get('payment_method') or 'Bank Transfer'
    if 'payment_status' in data:
        salary.payment_status = data.get('payment_status') or 'Pending'
    if 'payment_date' in data:
        if data['payment_date']:
            try:
                salary.payment_date = datetime.strptime(data['payment_date'], '%Y-%m-%d').date()
            except Exception:
                pass
        else:
            salary.payment_date = None
    if 'notes' in data:
        salary.notes = data.get('notes') or ''

    salary.calculate_totals()

# List all salary records with filters
@salary_bp.route('', methods=['GET'])
@salary_bp.route('/', methods=['GET'])
def get_salaries():
    try:
        query = Salary.query.join(Employee, Salary.employee_id == Employee.id)
        
        # Filters
        month = request.args.get('month')
        year = request.args.get('year', type=int)
        employee_id = request.args.get('employee_id', type=int)
        status = request.args.get('status')
        search = request.args.get('search')
        
        if month and month.lower() != 'all':
            query = query.filter(Salary.month == month)
        if year:
            query = query.filter(Salary.year == year)
        if employee_id:
            query = query.filter(Salary.employee_id == employee_id)
        if status and status.lower() != 'all':
            query = query.filter(Salary.payment_status == status)
        if search:
            search_term = f"%{search}%"
            query = query.filter(
                (Employee.full_name.ilike(search_term)) |
                (Employee.employee_id.ilike(search_term)) |
                (Employee.department.ilike(search_term))
            )
            
        salaries = query.order_by(Salary.year.desc(), Salary.id.desc()).all()
        return jsonify({
            'success': True,
            'count': len(salaries),
            'salaries': [s.to_dict() for s in salaries]
        }), 200
    except Exception as e:
        logger.error(f"Error fetching salaries: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500


# Summary stats for dashboard / salary overview
@salary_bp.route('/stats', methods=['GET'])
def get_salary_stats():
    try:
        year = request.args.get('year', datetime.now().year, type=int)
        month = request.args.get('month')
        
        query = Salary.query
        if year:
            query = query.filter(Salary.year == year)
        if month and month.lower() != 'all':
            query = query.filter(Salary.month == month)
            
        salaries = query.all()
        
        total_payroll = sum(s.net_salary or 0.0 for s in salaries)
        total_gross = sum(s.gross_salary or 0.0 for s in salaries)
        total_paid = sum(s.net_salary or 0.0 for s in salaries if (s.payment_status or '').lower() == 'paid')
        total_pending = sum(s.net_salary or 0.0 for s in salaries if (s.payment_status or '').lower() != 'paid')
        total_deductions = sum((s.deductions or 0.0) + (s.cpf_employee or 0.0) for s in salaries)
        
        paid_count = sum(1 for s in salaries if (s.payment_status or '').lower() == 'paid')
        pending_count = sum(1 for s in salaries if (s.payment_status or '').lower() != 'paid')
        
        return jsonify({
            'success': True,
            'currency': 'SGD',
            'stats': {
                'total_records': len(salaries),
                'total_payroll': round(total_payroll, 2),
                'total_gross': round(total_gross, 2),
                'total_paid': round(total_paid, 2),
                'total_pending': round(total_pending, 2),
                'total_deductions': round(total_deductions, 2),
                'paid_count': paid_count,
                'pending_count': pending_count
            }
        }), 200
    except Exception as e:
        logger.error(f"Error calculating salary stats: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500


# Get single salary record
@salary_bp.route('/<int:salary_id>', methods=['GET'])
def get_salary(salary_id):
    try:
        salary = Salary.query.get(salary_id)
        if not salary:
            return jsonify({'success': False, 'error': 'Salary record not found'}), 404
        return jsonify({'success': True, 'salary': salary.to_dict()}), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


# Create salary record
@salary_bp.route('', methods=['POST'])
@salary_bp.route('/', methods=['POST'])
def create_salary():
    try:
        data = request.get_json() or {}
        employee_id = data.get('employee_id')
        month = data.get('month')
        year = data.get('year', datetime.now().year)
        
        if not employee_id:
            return jsonify({'success': False, 'error': 'Employee is required'}), 400
        if not month:
            return jsonify({'success': False, 'error': 'Month is required'}), 400
            
        employee = Employee.query.get(employee_id)
        if not employee:
            return jsonify({'success': False, 'error': 'Employee not found'}), 404
            
        # Check for existing record
        existing = Salary.query.filter_by(employee_id=employee_id, month=month, year=int(year)).first()
        if existing:
            return jsonify({'success': False, 'error': f'Salary record for {employee.full_name} for {month} {year} already exists.'}), 400

        salary = Salary(
            employee_id=employee_id,
            month=month,
            year=int(year),
            payment_method=data.get('payment_method', 'Bank Transfer'),
            payment_status=data.get('payment_status', 'Pending'),
            notes=data.get('notes', '')
        )
        _apply_salary_fields(salary, data)
        
        db.session.add(salary)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Salary record created successfully',
            'salary': salary.to_dict()
        }), 201
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error creating salary: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500


# Update salary record
@salary_bp.route('/<int:salary_id>', methods=['PUT'])
def update_salary(salary_id):
    try:
        salary = Salary.query.get(salary_id)
        if not salary:
            return jsonify({'success': False, 'error': 'Salary record not found'}), 404
            
        data = request.get_json() or {}
        
        if 'month' in data:
            salary.month = data['month']
        if 'year' in data:
            salary.year = int(data['year'])
        _apply_salary_fields(salary, data)
        db.session.commit()
        
        return jsonify({
            'success': True,
            'message': 'Salary record updated successfully',
            'salary': salary.to_dict()
        }), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Error updating salary: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500


# Update payment status
@salary_bp.route('/<int:salary_id>/status', methods=['PATCH'])
def update_salary_status(salary_id):
    try:
        salary = Salary.query.get(salary_id)
        if not salary:
            return jsonify({'success': False, 'error': 'Salary record not found'}), 404
            
        data = request.get_json() or {}
        new_status = data.get('payment_status', 'Paid')
        salary.payment_status = new_status
        if new_status.lower() == 'paid' and not salary.payment_date:
            salary.payment_date = date.today()
            
        db.session.commit()
        return jsonify({
            'success': True,
            'message': f'Status updated to {new_status}',
            'salary': salary.to_dict()
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500


# Delete salary record
@salary_bp.route('/<int:salary_id>', methods=['DELETE'])
def delete_salary(salary_id):
    try:
        salary = Salary.query.get(salary_id)
        if not salary:
            return jsonify({'success': False, 'error': 'Salary record not found'}), 404
            
        db.session.delete(salary)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Salary record deleted successfully'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500
