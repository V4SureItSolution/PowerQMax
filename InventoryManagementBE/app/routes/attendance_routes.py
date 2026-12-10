# app/routes/attendance_routes.py
from flask import Blueprint, request, jsonify
from flask_jwt_extended import jwt_required, get_jwt_identity, verify_jwt_in_request
from datetime import datetime, date, timezone, timedelta
from sqlalchemy import and_, func
from app import db
from app.models import Attendance, Holiday, Employee, ensure_attendance_schema
from app.models.employee import compute_mom_rates, ensure_employee_schema
import calendar
import logging

_SCHEMA_SYNCED = False


def _ensure_schemas_once():
    global _SCHEMA_SYNCED
    if not _SCHEMA_SYNCED:
        try:
            ensure_attendance_schema(db.engine)
            ensure_employee_schema(db.engine)
            _SCHEMA_SYNCED = True
        except Exception as ex:
            logger.warning(f"Schema sync check failed: {ex}")
    else:
        try:
            if not Holiday.query.filter_by(date=date(2026, 12, 25)).first():
                ensure_attendance_schema(db.engine)
        except Exception:
            pass


def _parse_hhmm(val):
    if val is None:
        return None
    s = str(val).strip()
    if not s or ':' not in s:
        return None
    try:
        parts = s.split(':')
        h = int(parts[0])
        m = int(parts[1])
        if 0 <= h <= 24 and 0 <= m < 60:
            return h * 60 + m
    except Exception:
        return None
    return None


def _status_to_code(status_str, day_type='Normal'):
    s = (status_str or '').strip().lower()
    if s in ('p', 'present', 'late'):
        return 'P'
    if s in ('a', 'absent'):
        return 'A'
    if s == 'mc':
        return 'MC'
    if s in ('al', 'leave'):
        return 'AL'
    if s in ('off',):
        return 'OFF'
    if s in ('ph', 'holiday'):
        return 'PH'
    if s == 'half-day':
        return 'P'
    if day_type == 'PH':
        return 'PH'
    if day_type == 'Sunday':
        return 'OFF'
    return 'P'


def _code_to_db_status(code):
    c = (code or 'P').strip().upper()
    mapping = {
        'P': 'present',
        'A': 'absent',
        'MC': 'mc',
        'AL': 'al',
        'OFF': 'off',
        'PH': 'ph',
    }
    return mapping.get(c, c.lower())


def compute_timesheet_row_hours(day_type, status_code, time_in, time_out, break_hours, normal_hrs_per_day=8.0, manual_overtime=None):
    """Compute (total_hours, normal_hours, ot_15_hours, ot_20_hours, overtime) matching Excel rules."""
    code = (status_code or 'P').strip().upper()
    norm_cap = float(normal_hrs_per_day or 8.0)
    brk = float(break_hours or 0.0)

    if code not in ('P', 'PRESENT', 'HALF-DAY'):
        return 0.0, 0.0, 0.0, 0.0, 0.0

    in_min = _parse_hhmm(time_in)
    out_min = _parse_hhmm(time_out)

    if in_min is not None and out_min is not None:
        if out_min < in_min:
            out_min += 24 * 60
        raw_hrs = (out_min - in_min) / 60.0
        total = round(max(raw_hrs - brk, 0.0), 2)
        if day_type == 'Normal':
            norm = round(min(total, norm_cap), 2)
            ot15 = round(max(total - norm_cap, 0.0), 2)
            ot20 = 0.0
            ot = ot15
        else:
            norm = 0.0
            ot15 = 0.0
            ot20 = total
            ot = total
        return total, norm, ot15, ot20, ot

    ot_val = float(manual_overtime or 0.0)
    if day_type == 'Normal':
        norm = 4.0 if code == 'HALF-DAY' else norm_cap
        total = round(norm + ot_val, 2)
        return total, norm, round(ot_val, 2), 0.0, round(ot_val, 2)
    else:
        ot20 = round(ot_val if ot_val > 0 else norm_cap, 2)
        return ot20, 0.0, 0.0, ot20, ot20

try:
    from zoneinfo import ZoneInfo
    SG_TZ = ZoneInfo("Asia/Singapore")
except Exception:
    SG_TZ = timezone(timedelta(hours=8))


def sg_now():
    """Return current naive datetime in Singapore Time (Asia/Singapore, UTC+8)."""
    return datetime.now(SG_TZ).replace(tzinfo=None)


def sg_today():
    """Return current date in Singapore Time (Asia/Singapore, UTC+8)."""
    return datetime.now(SG_TZ).date()


def _query_holiday(target_date):
    """Query Holiday by date, auto-creating/seeding the holidays table if needed."""
    try:
        return Holiday.query.filter_by(date=target_date).first()
    except Exception:
        db.session.rollback()
        ensure_attendance_schema(db.engine)
        return Holiday.query.filter_by(date=target_date).first()


def check_non_working_day(target_date):
    """Return (is_holiday, holiday_type, holiday_name) for Sunday Leave or Government Holiday."""
    holiday = None
    try:
        holiday = _query_holiday(target_date)
    except Exception as e:
        logger.warning(f"Holiday lookup skipped: {e}")
    if holiday:
        return True, 'government_holiday', holiday.name
    if target_date.weekday() == 6:
        return True, 'sunday_leave', 'Sunday Leave'
    return False, None, None

from flask_cors import CORS

attendance_bp = Blueprint('attendance', __name__, url_prefix='/api/attendance')
CORS(attendance_bp)
logger = logging.getLogger(__name__)


# ✅ Check In - Simple check-in without location/device
@attendance_bp.route('/check-in', methods=['POST'])
def check_in():
    """Employee check-in - Simple version"""
    try:
        data = request.get_json() or {}
        current_user_id = None
        
        logger.info(f"Check-in request data: {data}")
        
        # Try to get JWT if provided (optional)
        try:
            verify_jwt_in_request(optional=True)
            current_user_id = get_jwt_identity()
            logger.info(f"JWT Identity: {current_user_id}")
        except:
            pass
        
        # Get employee by user_id, employee_id, or email
        employee = None
        if 'employee_id' in data:
            logger.info(f"Looking for employee by ID: {data['employee_id']}")
            employee = Employee.query.get(data['employee_id'])
        elif 'email' in data:
            logger.info(f"Looking for employee by email: {data['email']}")
            employee = Employee.query.filter_by(email=data['email']).first()
        elif current_user_id:
            logger.info(f"Looking for employee by user ID: {current_user_id}")
            employee = Employee.query.filter_by(id=current_user_id).first()
        
        if not employee:
            logger.error(f"Employee not found. Data: {data}, Current User ID: {current_user_id}")
            # Debug: return all employees for troubleshooting
            all_employees = Employee.query.all()
            return jsonify({
                'error': 'Employee not found. Please provide employee_id or email in request body.',
                'debug_employees_count': len(all_employees),
                'received_data': data
            }), 404
        
        today = sg_today()
        is_non_working, _, holiday_name = check_non_working_day(today)
        if is_non_working:
            return jsonify({'error': f'No work allowed on {holiday_name} ({today.isoformat()})'}), 400
        
        # Check if already checked in today
        existing_attendance = Attendance.query.filter(
            and_(
                Attendance.employee_id == employee.id,
                Attendance.date == today
            )
        ).first()
        
        if existing_attendance and existing_attendance.check_in_time:
            return jsonify({'error': 'Already checked in today'}), 400
        
        # Create or update attendance record
        if existing_attendance:
            attendance = existing_attendance
            attendance.check_in_time = sg_now()
            attendance.status = 'present'
        else:
            attendance = Attendance(
                employee_id=employee.id,
                date=today,
                check_in_time=sg_now(),
                status='present'
            )
            db.session.add(attendance)
        
        db.session.commit()
        
        return jsonify({
            'message': 'Check-in successful',
            'data': attendance.to_dict()
        }), 200
        
    except Exception as e:
        logger.error(f"Check-in error: {str(e)}", exc_info=True)
        db.session.rollback()
        return jsonify({'error': f"Internal server error: {str(e)}"}), 500


# ✅ Check Out - Simple check-out without location/device
@attendance_bp.route('/check-out', methods=['PUT'])
def check_out():
    """Employee check-out - Simple version"""
    try:
        data = request.get_json() or {}
        current_user_id = None
        
        # Try to get JWT if provided (optional)
        try:
            verify_jwt_in_request(optional=True)
            current_user_id = get_jwt_identity()
        except:
            pass
        
        # Get employee
        employee = None
        if 'employee_id' in data:
            employee = Employee.query.get(data['employee_id'])
        elif 'email' in data:
            employee = Employee.query.filter_by(email=data['email']).first()
        elif current_user_id:
            employee = Employee.query.filter_by(id=current_user_id).first()
        
        if not employee:
            return jsonify({'error': 'Employee not found. Please provide employee_id or email in request body.'}), 404
        
        today = sg_today()
        is_non_working, _, holiday_name = check_non_working_day(today)
        if is_non_working:
            return jsonify({'error': f'No work allowed on {holiday_name} ({today.isoformat()})'}), 400
        
        attendance = Attendance.query.filter(
            and_(
                Attendance.employee_id == employee.id,
                Attendance.date == today
            )
        ).first()
        
        if not attendance or not attendance.check_in_time:
            return jsonify({'error': 'No check-in record found for today'}), 404
        
        if attendance.check_out_time:
            return jsonify({'error': 'Already checked out today'}), 400
        
        # Set check-out time
        attendance.check_out_time = sg_now()
        
        # Calculate total hours
        if attendance.check_in_time and attendance.check_out_time:
            time_diff = attendance.check_out_time - attendance.check_in_time
            attendance.total_hours = round(time_diff.total_seconds() / 3600, 2)
            
            # Calculate overtime (assuming 8 hours standard workday)
            standard_hours = 8
            if attendance.total_hours > standard_hours:
                attendance.overtime = round(attendance.total_hours - standard_hours, 2)
        
        attendance.status = 'present'
        db.session.commit()
        
        return jsonify({
            'message': 'Check-out successful',
            'data': attendance.to_dict()
        }), 200
        
    except Exception as e:
        logger.error(f"Check-out error: {str(e)}")
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ✅ Get today's attendance for current user
@attendance_bp.route('/today', methods=['GET'])
def get_today_attendance():
    """Get today's attendance for current user"""
    try:
        current_user_id = None
        
        # Try to get JWT if provided (optional)
        try:
            verify_jwt_in_request(optional=True)
            current_user_id = get_jwt_identity()
        except:
            pass
        
        employee_id = request.args.get('employee_id')
        
        # Get employee
        if employee_id:
            employee = Employee.query.get(employee_id)
        elif current_user_id:
            employee = Employee.query.filter_by(id=current_user_id).first()
        else:
            return jsonify({'error': 'Please provide employee_id as query parameter or JWT token'}), 400
        
        if not employee:
            return jsonify({'error': 'Employee not found'}), 404
        
        today = sg_today()
        
        attendance = Attendance.query.filter(
            and_(
                Attendance.employee_id == employee.id,
                Attendance.date == today
            )
        ).first()
        
        if attendance:
            return jsonify(attendance.to_dict()), 200
        else:
            return jsonify({
                'employee_id': employee.id,
                'employee_name': getattr(employee, 'full_name', getattr(employee, 'name', '')),
                'date': today.isoformat(),
                'check_in_time': None,
                'check_out_time': None,
                'status': 'not_started',
                'total_hours': 0
            }), 200
            
    except Exception as e:
        logger.error(f"Get today's attendance error: {str(e)}")
        return jsonify({'error': str(e)}), 500


# ✅ Get attendance history for current user
@attendance_bp.route('/history', methods=['GET'])
def get_attendance_history():
    """Get attendance history for current user"""
    try:
        current_user_id = None
        
        # Try to get JWT if provided (optional)
        try:
            verify_jwt_in_request(optional=True)
            current_user_id = get_jwt_identity()
        except:
            pass
        
        employee_id = request.args.get('employee_id')
        
        # Get employee
        if employee_id:
            employee = Employee.query.get(employee_id)
        elif current_user_id:
            employee = Employee.query.filter_by(id=current_user_id).first()
        else:
            return jsonify({'error': 'Please provide employee_id as query parameter or JWT token'}), 400
        
        if not employee:
            return jsonify({'error': 'Employee not found'}), 404
        
        # Get query parameters for filtering
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        limit = request.args.get('limit', 30, type=int)
        
        query = Attendance.query.filter(Attendance.employee_id == employee.id)
        
        # Apply filters
        if start_date:
            query = query.filter(Attendance.date >= start_date)
        if end_date:
            query = query.filter(Attendance.date <= end_date)
        
        # Order by date descending and limit
        attendances = query.order_by(Attendance.date.desc()).limit(limit).all()
        
        # Calculate summary
        total_present = sum(1 for a in attendances if a.status == 'present')
        total_absent = sum(1 for a in attendances if a.status == 'absent')
        total_late = sum(1 for a in attendances if a.status == 'late')
        total_hours = sum(a.total_hours or 0 for a in attendances)
        total_overtime = sum(a.overtime or 0 for a in attendances)
        
        return jsonify({
            'attendances': [a.to_dict() for a in attendances],
            'summary': {
                'total_days': len(attendances),
                'present': total_present,
                'absent': total_absent,
                'late': total_late,
                'total_hours': round(total_hours, 2),
                'total_overtime': round(total_overtime, 2)
            }
        }), 200
        
    except Exception as e:
        logger.error(f"Get attendance history error: {str(e)}")
        return jsonify({'error': str(e)}), 500


# ✅ Get monthly summary for dashboard
@attendance_bp.route('/monthly-summary', methods=['GET'])
def get_monthly_summary():
    """Get monthly attendance summary"""
    try:
        current_user_id = None
        
        # Try to get JWT if provided (optional)
        try:
            verify_jwt_in_request(optional=True)
            current_user_id = get_jwt_identity()
        except:
            pass
        
        employee_id = request.args.get('employee_id')
        
        # Get employee
        if employee_id:
            employee = Employee.query.get(employee_id)
        elif current_user_id:
            employee = Employee.query.filter_by(id=current_user_id).first()
        else:
            return jsonify({'error': 'Please provide employee_id as query parameter or JWT token'}), 400
        
        if not employee:
            return jsonify({'error': 'Employee not found'}), 404
        
        year = request.args.get('year', sg_now().year, type=int)
        month = request.args.get('month', sg_now().month, type=int)
        
        # Get attendance for the month
        attendances = Attendance.query.filter(
            and_(
                Attendance.employee_id == employee.id,
                func.year(Attendance.date) == year,
                func.month(Attendance.date) == month
            )
        ).all()

        # Exclude Sundays and Government Holidays
        from sqlalchemy import extract
        holidays_in_month = Holiday.query.filter(
            extract('year', Holiday.date) == year,
            extract('month', Holiday.date) == month
        ).all()
        holiday_dates = {h.date for h in holidays_in_month}
        working_attendances = [
            a for a in attendances
            if a.date and a.date.weekday() != 6 and a.date not in holiday_dates
        ]
        
        # Calculate statistics
        total_days = len(working_attendances)
        present_days = sum(1 for a in working_attendances if a.status == 'present')
        absent_days = sum(1 for a in working_attendances if a.status == 'absent')
        late_days = sum(1 for a in working_attendances if a.status == 'late')
        total_hours = sum(a.total_hours or 0 for a in working_attendances)
        
        return jsonify({
            'year': year,
            'month': month,
            'statistics': {
                'total_days': total_days,
                'present': present_days,
                'absent': absent_days,
                'late': late_days,
                'attendance_rate': round((present_days / total_days * 100) if total_days > 0 else 0, 2),
                'total_hours': round(total_hours, 2)
            },
            'attendances': [a.to_dict() for a in attendances]
        }), 200
        
    except Exception as e:
        logger.error(f"Get monthly summary error: {str(e)}")
        return jsonify({'error': str(e)}), 500


# ✅ Get all employees for attendance tracking (Admin)
@attendance_bp.route('/employees', methods=['GET'])
def get_employees():
    """Get list of employees for attendance tracking"""
    try:
        employees = Employee.query.all()
        
        logger.info(f"Total employees in database: {len(employees)}")
        
        return jsonify({
            'total_employees': len(employees),
            'employees': [{
                'id': e.id,
                'employee_id': e.employee_id,
                'full_name': e.full_name,
                'email': e.email,
                'department': e.department,
                'designation': e.designation
            } for e in employees]
        }), 200
        
    except Exception as e:
        logger.error(f"Get employees error: {str(e)}")
        return jsonify({'error': str(e)}), 500


# ✅ Update attendance record (Admin only)
@attendance_bp.route('/update/<int:attendance_id>', methods=['PUT'])
def update_attendance(attendance_id):
    """Update attendance record (admin only)"""
    try:
        data = request.get_json()
        
        attendance = Attendance.query.get(attendance_id)
        if not attendance:
            return jsonify({'error': 'Attendance record not found'}), 404
        
        # Update fields
        if 'check_in_time' in data:
            attendance.check_in_time = datetime.fromisoformat(data['check_in_time'])
        if 'check_out_time' in data:
            attendance.check_out_time = datetime.fromisoformat(data['check_out_time'])
        if 'status' in data:
            attendance.status = data['status']
        if 'notes' in data:
            attendance.notes = data['notes']
        
        # Recalculate hours if times updated
        if attendance.check_in_time and attendance.check_out_time:
            time_diff = attendance.check_out_time - attendance.check_in_time
            attendance.total_hours = round(time_diff.total_seconds() / 3600, 2)
            
            standard_hours = 8
            if attendance.total_hours > standard_hours:
                attendance.overtime = round(attendance.total_hours - standard_hours, 2)
        
        db.session.commit()
        
        return jsonify({
            'message': 'Attendance updated successfully',
            'data': attendance.to_dict()
        }), 200
        
    except Exception as e:
        logger.error(f"Update attendance error: {str(e)}")
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ✅ Get all attendances with filters (for HR/Admin view)
@attendance_bp.route('/all', methods=['GET'])
def get_all_attendances():
    try:
        query = Attendance.query.join(Employee, Attendance.employee_id == Employee.id)
        
        employee_id = request.args.get('employee_id', type=int)
        status = request.args.get('status')
        filter_date = request.args.get('date')
        month = request.args.get('month', type=int)
        year = request.args.get('year', type=int)
        search = request.args.get('search')
        
        if employee_id:
            query = query.filter(Attendance.employee_id == employee_id)
        if status and status.lower() != 'all':
            query = query.filter(Attendance.status == status)
        if filter_date:
            try:
                d = datetime.strptime(filter_date, '%Y-%m-%d').date()
                query = query.filter(Attendance.date == d)
            except:
                pass
        if year:
            query = query.filter(func.year(Attendance.date) == year)
        if month:
            query = query.filter(func.month(Attendance.date) == month)
        if search:
            search_term = f"%{search}%"
            query = query.filter(
                (Employee.full_name.ilike(search_term)) |
                (Employee.employee_id.ilike(search_term))
            )
            
        attendances = query.order_by(Attendance.date.desc(), Attendance.id.desc()).all()
        return jsonify({
            'success': True,
            'count': len(attendances),
            'attendances': [a.to_dict() for a in attendances]
        }), 200
    except Exception as e:
        logger.error(f"Get all attendances error: {str(e)}")
        return jsonify({'success': False, 'error': str(e)}), 500


# ✅ Admin mark / record attendance
@attendance_bp.route('/record', methods=['POST'])
def record_attendance():
    try:
        data = request.get_json() or {}
        employee_id = data.get('employee_id')
        rec_date = data.get('date')
        status = data.get('status', 'present')
        total_hours = float(data.get('total_hours') or 0.0)
        overtime = float(data.get('overtime') or 0.0)
        notes = data.get('notes', '')
        
        if not employee_id:
            return jsonify({'error': 'employee_id is required'}), 400
        if not rec_date:
            return jsonify({'error': 'date is required'}), 400
            
        target_date = datetime.strptime(rec_date, '%Y-%m-%d').date()
        is_non_working, _, holiday_name = check_non_working_day(target_date)
        if is_non_working:
            return jsonify({'error': f'No work allowed on {holiday_name} ({target_date.isoformat()})'}), 400
        
        # Check if record already exists for this employee on this date
        attendance = Attendance.query.filter_by(employee_id=employee_id, date=target_date).first()
        if not attendance:
            attendance = Attendance(
                employee_id=employee_id,
                date=target_date,
                status=status,
                total_hours=total_hours,
                overtime=overtime,
                notes=notes
            )
            db.session.add(attendance)
        else:
            attendance.status = status
            attendance.total_hours = total_hours
            attendance.overtime = overtime
            attendance.notes = notes
            
        if data.get('check_in_time'):
            try:
                attendance.check_in_time = datetime.fromisoformat(data['check_in_time'])
            except:
                pass
        if data.get('check_out_time'):
            try:
                attendance.check_out_time = datetime.fromisoformat(data['check_out_time'])
            except:
                pass
                
        db.session.commit()
        return jsonify({
            'success': True,
            'message': 'Attendance recorded successfully',
            'data': attendance.to_dict()
        }), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Record attendance error: {str(e)}")
        return jsonify({'error': str(e)}), 500


# ✅ Delete attendance record
@attendance_bp.route('/<int:attendance_id>', methods=['DELETE'])
def delete_attendance(attendance_id):
    try:
        attendance = Attendance.query.get(attendance_id)
        if not attendance:
            return jsonify({'error': 'Attendance record not found'}), 404
        db.session.delete(attendance)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Attendance record deleted'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ✅ Daily Roster - All employees default to Present (Office hours: 8:00 AM - 5:00 PM)
@attendance_bp.route('/daily-roster', methods=['GET'])
def get_daily_roster():
    """
    Get daily attendance roster for all employees.
    Normal days default to 'present' (8:00 AM - 5:00 PM); Sundays default to 'off'; Holidays default to 'ph'.
    Sundays and Government Holidays allow logging work ('P' / 2.0x OT).
    """
    try:
        _ensure_schemas_once()
        date_str = request.args.get('date')
        if date_str:
            target_date = datetime.strptime(date_str, '%Y-%m-%d').date()
        else:
            target_date = sg_today()

        is_sunday = (target_date.weekday() == 6)
        holiday = None
        try:
            holiday = _query_holiday(target_date)
        except Exception:
            pass
        is_govt_holiday = holiday is not None
        holiday_type = 'government_holiday' if is_govt_holiday else ('sunday_leave' if is_sunday else None)
        holiday_name = holiday.name if is_govt_holiday else ('Sunday Leave' if is_sunday else None)
        is_holiday = is_govt_holiday or is_sunday
        day_type = 'PH' if is_govt_holiday else ('Sunday' if is_sunday else 'Normal')
        daily_multiplier = 2.0 if day_type in ('Sunday', 'PH') else 1.5

        employees = Employee.query.order_by(Employee.id.asc()).all()
        attendance_records = Attendance.query.filter_by(date=target_date).all()
        attendance_map = {rec.employee_id: rec for rec in attendance_records}

        roster = []
        present_count = 0
        absent_count = 0
        leave_count = 0
        holiday_count = 0

        for emp in employees:
            emp_name = getattr(emp, 'full_name', getattr(emp, 'name', f"Employee #{emp.id}"))
            emp_code = getattr(emp, 'employee_id', f"EMP{emp.id}")
            department = getattr(emp, 'department', 'General')
            designation = getattr(emp, 'designation', 'Staff')
            pass_type = getattr(emp, 'pass_type', None) or 'Work Permit'
            pay_type = getattr(emp, 'pay_type', None) or 'Monthly'
            salary_val = float(getattr(emp, 'salary', 0.0) or 0.0)
            norm_hrs_day = float(getattr(emp, 'normal_hours_per_day', None) or 8.0)
            ot_eligible = (getattr(emp, 'ot_eligible', None) or 'Y').upper()
            rates = compute_mom_rates(pay_type, salary_val, norm_hrs_day)

            rec = attendance_map.get(emp.id)
            if rec:
                raw_st = (rec.status or 'present').lower()
                status_code = _status_to_code(raw_st, day_type)
                status = raw_st
                notes = rec.notes or ''
                att_id = rec.id
                is_exception = raw_st in ['absent', 'leave', 'mc', 'al', 'half-day', 'off', 'ph']
                time_in = rec.time_in or ('08:00' if status_code == 'P' else '')
                time_out = rec.time_out or ('17:00' if status_code == 'P' else '')
                break_hrs = float(rec.break_hours if rec.break_hours is not None else (1.0 if status_code == 'P' else 0.0))
                daily_ot = float(rec.ot_20_hours if (day_type != 'Normal' and rec.ot_20_hours) else (rec.ot_15_hours if (day_type == 'Normal' and rec.ot_15_hours) else (rec.overtime or 0.0)))
                normal_hrs = float(rec.normal_hours or 0.0)
                total_hrs = float(rec.total_hours or 0.0)
            else:
                if day_type == 'PH':
                    status = 'ph'
                    status_code = 'PH'
                    notes = holiday_name or ''
                    time_in = ''
                    time_out = ''
                    break_hrs = 0.0
                    normal_hrs = 0.0
                    total_hrs = 0.0
                    holiday_count += 1
                elif day_type == 'Sunday':
                    status = 'off'
                    status_code = 'OFF'
                    notes = 'Sunday Off'
                    time_in = ''
                    time_out = ''
                    break_hrs = 0.0
                    normal_hrs = 0.0
                    total_hrs = 0.0
                else:
                    status = 'present'
                    status_code = 'P'
                    notes = ''
                    time_in = '08:00'
                    time_out = '17:00'
                    break_hrs = 1.0
                    normal_hrs = norm_hrs_day
                    total_hrs = norm_hrs_day
                att_id = None
                is_exception = False
                daily_ot = 0.0

            if status in ('absent', 'a'):
                absent_count += 1
            elif status in ('leave', 'mc', 'al', 'half-day', 'off', 'ph', 'holiday'):
                leave_count += 1
            else:
                present_count += 1

            roster.append({
                'employee_id': emp.id,
                'employee_name': emp_name,
                'employee_code': emp_code,
                'department': department,
                'designation': designation,
                'pass_type': pass_type,
                'pay_type': pay_type,
                'salary': salary_val,
                'normal_hours_per_day': norm_hrs_day,
                'ot_eligible': ot_eligible,
                'hourly_rate': rates['hourly_rate'],
                'ot_15_rate': rates['ot_15_rate'],
                'ot_20_rate': rates['ot_20_rate'],
                'status': status,
                'status_code': status_code,
                'day_type': day_type,
                'is_exception': is_exception,
                'attendance_id': att_id,
                'time_in': time_in,
                'time_out': time_out,
                'break_hours': break_hrs,
                'total_hours': total_hrs,
                'normal_hours': normal_hrs,
                'notes': notes,
                'date': target_date.isoformat(),
                'standard_hours': f'{day_type} ({holiday_name})' if is_holiday else '08:00 AM - 05:00 PM',
                'daily_overtime': daily_ot,
                'is_sunday': is_sunday,
                'is_holiday': is_holiday,
                'is_govt_holiday': is_govt_holiday,
                'holiday_type': holiday_type,
                'holiday_name': holiday_name,
                'ot_multiplier': daily_multiplier,
            })

        return jsonify({
            'success': True,
            'date': target_date.isoformat(),
            'sg_now': sg_now().isoformat(),
            'sg_today': sg_today().isoformat(),
            'office_hours': f'{day_type} ({holiday_name})' if is_holiday else '08:00 AM - 05:00 PM',
            'day_type': day_type,
            'is_sunday': is_sunday,
            'is_holiday': is_holiday,
            'is_govt_holiday': is_govt_holiday,
            'holiday_type': holiday_type,
            'holiday_name': holiday_name,
            'day_name': target_date.strftime('%A'),
            'ot_multiplier': daily_multiplier,
            'total_employees': len(employees),
            'present_count': present_count,
            'absent_count': absent_count,
            'leave_count': leave_count,
            'holiday_count': holiday_count,
            'roster': roster
        }), 200

    except Exception as e:
        logger.error(f"Daily roster error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


# ✅ Mark Status - Mark status (P/A/MC/AL/OFF/PH) & Time In/Out / Overtime (including Sunday & PH work)
@attendance_bp.route('/mark-status', methods=['POST'])
def mark_attendance_status():
    """
    Update attendance status, Time In/Out, Break, and Overtime for any date (including Sunday/PH 2.0x work).
    """
    try:
        _ensure_schemas_once()
        data = request.get_json() or {}
        emp_id = data.get('employee_id')
        date_str = data.get('date')
        raw_status = (data.get('status') or data.get('status_code') or 'absent').strip()
        notes = data.get('notes', '')
        overtime_hours = float(data.get('overtime_hours', 0.0) or 0.0)
        time_in = (data.get('time_in') or '').strip()
        time_out = (data.get('time_out') or '').strip()
        break_hours = float(data.get('break_hours', 0.0) or 0.0)

        if not emp_id:
            return jsonify({'error': 'employee_id is required'}), 400

        target_date = datetime.strptime(date_str, '%Y-%m-%d').date() if date_str else sg_today()
        emp = Employee.query.get(emp_id)
        if not emp:
            return jsonify({'error': f'Employee with id {emp_id} not found'}), 404

        holiday = _query_holiday(target_date)
        day_type = 'PH' if holiday else ('Sunday' if target_date.weekday() == 6 else 'Normal')
        norm_hrs_day = float(getattr(emp, 'normal_hours_per_day', None) or 8.0)

        status_code = _status_to_code(raw_status, day_type)
        db_status = raw_status.lower() if raw_status.lower() in ('present', 'absent', 'leave', 'half-day', 'mc', 'al', 'off', 'ph') else _code_to_db_status(status_code)

        if db_status == 'present' and not time_in and not time_out and overtime_hours == 0 and day_type == 'Normal':
            time_in = '08:00'
            time_out = '17:00'
            break_hours = 1.0

        total_h, norm_h, ot15_h, ot20_h, ot_total = compute_timesheet_row_hours(
            day_type=day_type,
            status_code='HALF-DAY' if db_status == 'half-day' else status_code,
            time_in=time_in,
            time_out=time_out,
            break_hours=break_hours,
            normal_hrs_per_day=norm_hrs_day,
            manual_overtime=overtime_hours,
        )

        existing = Attendance.query.filter_by(employee_id=emp_id, date=target_date).first()
        if existing:
            attendance_record = existing
        else:
            attendance_record = Attendance(employee_id=emp_id, date=target_date)
            db.session.add(attendance_record)

        attendance_record.status = db_status
        attendance_record.time_in = time_in
        attendance_record.time_out = time_out
        attendance_record.break_hours = break_hours
        attendance_record.total_hours = total_h
        attendance_record.normal_hours = norm_h
        attendance_record.ot_15_hours = ot15_h
        attendance_record.ot_20_hours = ot20_h
        attendance_record.overtime = ot_total
        attendance_record.notes = notes

        db.session.commit()

        return jsonify({
            'success': True,
            'message': 'Attendance updated successfully',
            'data': attendance_record.to_dict()
        }), 200

    except Exception as e:
        db.session.rollback()
        logger.error(f"Mark status error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


# ✅ Get Monthly Daily-Overtime Breakdown for an Employee
@attendance_bp.route('/employee/<int:emp_id>/monthly-overtime', methods=['GET'])
def get_employee_monthly_overtime(emp_id):
    """
    Retrieve itemized daily overtime records for an employee for a specific month and year.
    Calculates total standard OT hours (1.5x on weekdays/Sat) and total Sunday OT hours (2.0x on Sunday).
    """
    try:
        month_param = request.args.get('month')  # e.g., 'November' or '11'
        year_param = request.args.get('year', sg_now().year, type=int)

        month_map = {
            'january': 1, 'february': 2, 'march': 3, 'april': 4,
            'may': 5, 'june': 6, 'july': 7, 'august': 8,
            'september': 9, 'october': 10, 'november': 11, 'december': 12
        }

        if month_param and month_param.lower() in month_map:
            month_num = month_map[month_param.lower()]
        else:
            try:
                month_num = int(month_param) if month_param else sg_now().month
            except:
                month_num = sg_now().month

        # Query all attendances for this employee in this month (to compute working days & OT)
        import calendar
        from sqlalchemy import extract
        all_attendances = Attendance.query.filter(
            Attendance.employee_id == emp_id,
            extract('year', Attendance.date) == year_param,
            extract('month', Attendance.date) == month_num,
        ).order_by(Attendance.date.asc()).all()

        # Holidays in month
        holidays_in_month = Holiday.query.filter(
            extract('year', Holiday.date) == year_param,
            extract('month', Holiday.date) == month_num
        ).all()
        holiday_dates = {h.date for h in holidays_in_month}

        _, num_days = calendar.monthrange(year_param, month_num)
        working_dates = [
            date(year_param, month_num, d)
            for d in range(1, num_days + 1)
            if date(year_param, month_num, d).weekday() != 6
            and date(year_param, month_num, d) not in holiday_dates
        ]
        working_days_in_month = len(working_dates)
        att_by_date = {a.date: a for a in all_attendances if a.date}

        absent_days = sum(
            1 for d in working_dates
            if d in att_by_date and (att_by_date[d].status or '').lower() in ('absent', 'a')
        )
        leave_days = sum(
            1 for d in working_dates
            if d in att_by_date and (att_by_date[d].status or '').lower() in ('leave', 'mc', 'al')
        )
        half_days = sum(
            1 for d in working_dates
            if d in att_by_date and (att_by_date[d].status or '').lower() == 'half-day'
        )
        days_worked = round(max(0.0, working_days_in_month - absent_days - leave_days - 0.5 * half_days), 1)
        days_worked_monthly = round(max(0.0, working_days_in_month - absent_days - 0.5 * half_days), 1)

        daily_records = []
        total_standard_ot = 0.0
        total_sunday_ot = 0.0
        sunday_days_worked = 0

        for att in all_attendances:
            att_date = att.date
            if not att_date:
                continue
            is_ph = att_date in holiday_dates
            is_sunday = (att_date.weekday() == 6)
            st = (att.status or '').lower()
            ot15 = float(att.ot_15_hours if att.ot_15_hours else (0.0 if (is_sunday or is_ph) else (att.overtime or 0.0)))
            ot20 = float(att.ot_20_hours if att.ot_20_hours else ((att.overtime or 0.0) if (is_sunday or is_ph) else 0.0))

            if is_sunday or is_ph:
                if is_sunday and st in ('present', 'p'):
                    sunday_days_worked += 1
                if ot20 > 0 or st in ('present', 'p'):
                    total_sunday_ot += ot20
                    daily_records.append({
                        'date': att_date.isoformat(),
                        'day_name': att_date.strftime('%A'),
                        'hours': ot20,
                        'is_sunday': True,
                        'multiplier': 2.0,
                        'notes': att.notes or ''
                    })
            elif ot15 > 0:
                total_standard_ot += ot15
                daily_records.append({
                    'date': att_date.isoformat(),
                    'day_name': att_date.strftime('%A'),
                    'hours': ot15,
                    'is_sunday': False,
                    'multiplier': 1.5,
                    'notes': att.notes or ''
                })

        return jsonify({
            'success': True,
            'employee_id': emp_id,
            'month': month_param,
            'year': year_param,
            'working_days_in_month': working_days_in_month,
            'days_worked': days_worked,
            'days_worked_monthly': days_worked_monthly,
            'absent_days': absent_days,
            'leave_days': leave_days,
            'half_days': half_days,
            'sunday_days_worked': sunday_days_worked,
            'total_standard_ot_hours': round(total_standard_ot, 2),
            'total_sunday_ot_hours': round(total_sunday_ot, 2),
            'holidays_excluded': [h.to_dict() for h in holidays_in_month],
            'record_count': len(daily_records),
            'daily_records': daily_records
        }), 200

    except Exception as e:
        logger.error(f"Monthly overtime error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


# ✅ Holiday Management (Manual Government Holidays)
@attendance_bp.route('/holidays', methods=['GET'])
def get_holidays():
    """List all manually configured Government Holidays (optionally filtered by year/month)."""
    try:
        from sqlalchemy import extract
        year = request.args.get('year', type=int)
        month = request.args.get('month', type=int)
        try:
            q = Holiday.query
            if year:
                q = q.filter(extract('year', Holiday.date) == year)
            if month:
                q = q.filter(extract('month', Holiday.date) == month)
            holidays = q.order_by(Holiday.date.asc()).all()
        except Exception:
            db.session.rollback()
            ensure_attendance_schema(db.engine)
            q = Holiday.query
            if year:
                q = q.filter(extract('year', Holiday.date) == year)
            if month:
                q = q.filter(extract('month', Holiday.date) == month)
            holidays = q.order_by(Holiday.date.asc()).all()
        return jsonify({
            'success': True,
            'sg_today': sg_today().isoformat(),
            'holidays': [h.to_dict() for h in holidays]
        }), 200
    except Exception as e:
        logger.error(f"Get holidays error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@attendance_bp.route('/holidays', methods=['POST'])
def add_holiday():
    """Manually add a Government Holiday date and name."""
    try:
        data = request.get_json() or {}
        date_str = (data.get('date') or '').strip()
        name = (data.get('name') or '').strip()

        if not date_str or not name:
            return jsonify({'error': 'Both date and holiday name are required'}), 400

        target_date = datetime.strptime(date_str, '%Y-%m-%d').date()
        existing = Holiday.query.filter_by(date=target_date).first()
        if existing:
            return jsonify({'error': f'Holiday already exists on {date_str}: {existing.name}'}), 400

        holiday = Holiday(
            date=target_date,
            name=name,
            holiday_type=data.get('holiday_type', 'government')
        )
        db.session.add(holiday)
        db.session.commit()

        return jsonify({
            'success': True,
            'message': f'Government Holiday "{name}" added for {date_str}',
            'holiday': holiday.to_dict()
        }), 201
    except Exception as e:
        db.session.rollback()
        logger.error(f"Add holiday error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@attendance_bp.route('/holidays/<int:holiday_id>', methods=['DELETE'])
def delete_holiday(holiday_id):
    """Delete a Government Holiday."""
    try:
        holiday = Holiday.query.get(holiday_id)
        if not holiday:
            return jsonify({'error': 'Holiday not found'}), 404
        db.session.delete(holiday)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Holiday deleted successfully'}), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Delete holiday error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


# ✅ Payroll & OT Settings (Designated Employee Payroll Info in Attendance)
@attendance_bp.route('/payroll-settings', methods=['GET'])
def get_payroll_settings():
    """Return all employees with their Pass Type, Pay Type, Salary, Normal Hrs/Day, OT Eligible, and auto-calculated MOM rates."""
    try:
        _ensure_schemas_once()
        employees = Employee.query.order_by(Employee.id.asc()).all()
        items = []
        for e in employees:
            pass_type = getattr(e, 'pass_type', None) or 'Work Permit'
            pay_type = getattr(e, 'pay_type', None) or 'Monthly'
            salary_val = float(getattr(e, 'salary', 0.0) or 0.0)
            norm_hrs = float(getattr(e, 'normal_hours_per_day', None) or 8.0)
            ot_eligible = (getattr(e, 'ot_eligible', None) or 'Y').upper()
            rates = compute_mom_rates(pay_type, salary_val, norm_hrs)
            items.append({
                'id': e.id,
                'employee_id': e.employee_id,
                'full_name': e.full_name,
                'email': e.email,
                'department': e.department,
                'designation': e.designation,
                'pass_type': pass_type,
                'pay_type': pay_type,
                'salary': salary_val,
                'normal_hours_per_day': norm_hrs,
                'ot_eligible': ot_eligible,
                'hourly_rate': rates['hourly_rate'],
                'ot_15_rate': rates['ot_15_rate'],
                'ot_20_rate': rates['ot_20_rate'],
            })
        return jsonify({'success': True, 'employees': items}), 200
    except Exception as e:
        logger.error(f"Get payroll settings error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


@attendance_bp.route('/payroll-settings/<int:emp_id>', methods=['PUT'])
def update_payroll_settings(emp_id):
    """Update Pass Type, Pay Type, Salary, Normal Hrs/Day, and OT Eligible on Employee record."""
    try:
        _ensure_schemas_once()
        emp = Employee.query.get(emp_id)
        if not emp:
            return jsonify({'error': 'Employee not found'}), 404

        data = request.get_json() or {}
        if 'pass_type' in data:
            emp.pass_type = (data.get('pass_type') or 'Work Permit').strip()
        if 'pay_type' in data:
            pt = (data.get('pay_type') or 'Monthly').strip().capitalize()
            emp.pay_type = pt if pt in ('Monthly', 'Daily') else 'Monthly'
        if 'salary' in data:
            sal = float(data.get('salary') or 0.0)
            emp.salary = max(sal, 0.0)
        if 'normal_hours_per_day' in data:
            nh = float(data.get('normal_hours_per_day') or 8.0)
            emp.normal_hours_per_day = nh if nh > 0 else 8.0
        if 'ot_eligible' in data:
            oe = (data.get('ot_eligible') or 'Y').strip().upper()
            emp.ot_eligible = 'N' if oe == 'N' else 'Y'

        db.session.commit()
        rates = compute_mom_rates(emp.pay_type, emp.salary, emp.normal_hours_per_day)
        return jsonify({
            'success': True,
            'message': f'Payroll settings updated for {emp.full_name}',
            'employee': {
                'id': emp.id,
                'employee_id': emp.employee_id,
                'full_name': emp.full_name,
                'pass_type': emp.pass_type,
                'pay_type': emp.pay_type,
                'salary': float(emp.salary or 0.0),
                'normal_hours_per_day': float(emp.normal_hours_per_day or 8.0),
                'ot_eligible': emp.ot_eligible,
                'hourly_rate': rates['hourly_rate'],
                'ot_15_rate': rates['ot_15_rate'],
                'ot_20_rate': rates['ot_20_rate'],
            },
        }), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Update payroll settings error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


def _build_monthly_sheet_payload(emp, year_num, month_num):
    """Build Excel-style day-by-day monthly timesheet + bottom summary + MOM pay estimate."""
    from sqlalchemy import extract
    all_att = Attendance.query.filter(
        Attendance.employee_id == emp.id,
        extract('year', Attendance.date) == year_num,
        extract('month', Attendance.date) == month_num,
    ).order_by(Attendance.date.asc()).all()
    att_by_date = {a.date: a for a in all_att if a.date}

    holidays = Holiday.query.filter(
        extract('year', Holiday.date) == year_num,
        extract('month', Holiday.date) == month_num,
    ).all()
    holiday_map = {h.date: h.name for h in holidays}

    norm_cap = float(getattr(emp, 'normal_hours_per_day', None) or 8.0)
    pay_type = getattr(emp, 'pay_type', None) or 'Monthly'
    pass_type = getattr(emp, 'pass_type', None) or 'Work Permit'
    salary_val = float(getattr(emp, 'salary', 0.0) or 0.0)
    ot_eligible = (getattr(emp, 'ot_eligible', None) or 'Y').upper()
    rates = compute_mom_rates(pay_type, salary_val, norm_cap)

    _, num_days = calendar.monthrange(year_num, month_num)
    rows = []
    working_days_normal = 0
    days_present_normal = 0
    days_absent_unpaid = 0
    public_holidays_count = 0
    mc_al_days = 0
    sum_total = 0.0
    sum_normal = 0.0
    sum_ot15 = 0.0
    sum_ot20 = 0.0

    for d in range(1, num_days + 1):
        cur_date = date(year_num, month_num, d)
        is_ph = cur_date in holiday_map
        is_sun = (cur_date.weekday() == 6)
        day_type = 'PH' if is_ph else ('Sunday' if is_sun else 'Normal')
        if day_type == 'Normal':
            working_days_normal += 1
        elif day_type == 'PH':
            public_holidays_count += 1

        rec = att_by_date.get(cur_date)
        has_record = rec is not None
        if rec:
            status_code = _status_to_code(rec.status, day_type)
            time_in = rec.time_in or ''
            time_out = rec.time_out or ''
            break_hrs = float(rec.break_hours or 0.0)
            notes = rec.notes or (holiday_map.get(cur_date, '') if day_type == 'PH' else '')
            # Guard: if a stale normal-day record was saved before this date was flagged as PH, default back to PH
            if day_type == 'PH' and status_code == 'P' and float(rec.ot_20_hours or 0.0) == 0.0 and float(rec.normal_hours or 0.0) > 0.0:
                status_code = 'PH'
                time_in = ''
                time_out = ''
                break_hrs = 0.0
                tot_h, norm_h, ot15_h, ot20_h = 0.0, 0.0, 0.0, 0.0
            elif time_in and time_out:
                tot_h, norm_h, ot15_h, ot20_h, _ = compute_timesheet_row_hours(
                    day_type, status_code, time_in, time_out, break_hrs, norm_cap
                )
            else:
                tot_h = float(rec.total_hours or 0.0)
                norm_h = float(rec.normal_hours or (tot_h - float(rec.overtime or 0.0) if day_type == 'Normal' else 0.0))
                ot15_h = float(rec.ot_15_hours or (float(rec.overtime or 0.0) if day_type == 'Normal' else 0.0))
                ot20_h = float(rec.ot_20_hours or (float(rec.overtime or 0.0) if day_type != 'Normal' else 0.0))
        else:
            if day_type == 'Normal':
                status_code = 'P'
                time_in = '08:00'
                time_out = '17:00'
                break_hrs = 1.0
                tot_h = norm_cap
                norm_h = norm_cap
                ot15_h = 0.0
                ot20_h = 0.0
                notes = ''
            elif day_type == 'PH':
                status_code = 'PH'
                time_in = ''
                time_out = ''
                break_hrs = 0.0
                tot_h = 0.0
                norm_h = 0.0
                ot15_h = 0.0
                ot20_h = 0.0
                notes = holiday_map.get(cur_date, '')
            else:
                status_code = 'OFF'
                time_in = ''
                time_out = ''
                break_hrs = 0.0
                tot_h = 0.0
                norm_h = 0.0
                ot15_h = 0.0
                ot20_h = 0.0
                notes = ''

        if day_type == 'Normal':
            if status_code == 'P':
                days_present_normal += 1
            elif status_code == 'A':
                days_absent_unpaid += 1
        if status_code in ('MC', 'AL'):
            mc_al_days += 1

        sum_total += tot_h
        sum_normal += norm_h
        sum_ot15 += ot15_h
        sum_ot20 += ot20_h

        rows.append({
            'date': cur_date.isoformat(),
            'day': cur_date.strftime('%a'),
            'day_type': day_type,
            'holiday_name': holiday_map.get(cur_date, ''),
            'status_code': status_code,
            'has_record': has_record,
            'time_in': time_in,
            'time_out': time_out,
            'break_hours': break_hrs,
            'total_hours': round(tot_h, 2),
            'normal_hours': round(norm_h, 2),
            'ot_15_hours': round(ot15_h, 2),
            'ot_20_hours': round(ot20_h, 2),
            'notes': notes,
        })

    if pay_type.lower() == 'daily':
        basic_pay = round(salary_val * (days_present_normal + public_holidays_count), 2)
        absence_deduction = 0.0
    else:
        basic_pay = round(salary_val, 2)
        absence_deduction = round((salary_val / working_days_normal) * days_absent_unpaid, 2) if working_days_normal > 0 else 0.0

    ot_15_pay = round(sum_ot15 * rates['ot_15_rate'], 2) if ot_eligible == 'Y' else 0.0
    ot_20_pay = round(sum_ot20 * rates['ot_20_rate'], 2) if ot_eligible == 'Y' else 0.0
    gross_pay = round(basic_pay - absence_deduction + ot_15_pay + ot_20_pay, 2)

    return {
        'employee': {
            'id': emp.id,
            'employee_id': emp.employee_id,
            'full_name': emp.full_name,
            'pass_type': pass_type,
            'pay_type': pay_type,
            'salary': salary_val,
            'normal_hours_per_day': norm_cap,
            'ot_eligible': ot_eligible,
            **rates,
        },
        'year': year_num,
        'month': month_num,
        'rows': rows,
        'summary': {
            'working_days_normal': working_days_normal,
            'days_present_normal': days_present_normal,
            'days_absent_unpaid': days_absent_unpaid,
            'public_holidays_count': public_holidays_count,
            'mc_al_days': mc_al_days,
            'total_hours': round(sum_total, 2),
            'normal_hours': round(sum_normal, 2),
            'ot_15_hours': round(sum_ot15, 2),
            'ot_20_hours': round(sum_ot20, 2),
            'basic_pay': basic_pay,
            'absence_deduction': absence_deduction,
            'ot_15_pay': ot_15_pay,
            'ot_20_pay': ot_20_pay,
            'gross_pay': gross_pay,
        },
    }


@attendance_bp.route('/employee/<int:emp_id>/monthly-sheet', methods=['GET', 'PUT'])
def employee_monthly_sheet(emp_id):
    """Get or update an employee's full month Excel-style attendance sheet."""
    try:
        _ensure_schemas_once()
        emp = Employee.query.get(emp_id)
        if not emp:
            return jsonify({'error': 'Employee not found'}), 404

        ym = request.args.get('month') or ''
        year_num = request.args.get('year', type=int)
        month_num = None
        if '-' in ym:
            parts = ym.split('-')
            year_num = int(parts[0])
            month_num = int(parts[1])
        else:
            if not year_num:
                year_num = sg_now().year
            try:
                month_num = int(ym) if ym else sg_now().month
            except Exception:
                month_num = sg_now().month

        if request.method == 'PUT':
            data = request.get_json() or {}
            rows_in = data.get('rows') or []
            norm_cap = float(getattr(emp, 'normal_hours_per_day', None) or 8.0)

            for r in rows_in:
                d_str = r.get('date')
                if not d_str:
                    continue
                target_date = datetime.strptime(d_str, '%Y-%m-%d').date()
                holiday = _query_holiday(target_date)
                day_type = 'PH' if holiday else ('Sunday' if target_date.weekday() == 6 else 'Normal')
                status_code = (r.get('status_code') or ('PH' if day_type == 'PH' else ('OFF' if day_type == 'Sunday' else 'P'))).strip().upper()
                db_status = _code_to_db_status(status_code)
                time_in = (r.get('time_in') or '').strip()
                time_out = (r.get('time_out') or '').strip()
                break_hrs = float(r.get('break_hours') or 0.0)
                notes = r.get('notes') or ''

                tot_h, norm_h, ot15_h, ot20_h, ot_tot = compute_timesheet_row_hours(
                    day_type=day_type,
                    status_code=status_code,
                    time_in=time_in,
                    time_out=time_out,
                    break_hours=break_hrs,
                    normal_hrs_per_day=norm_cap,
                )

                rec = Attendance.query.filter_by(employee_id=emp_id, date=target_date).first()
                if not rec:
                    rec = Attendance(employee_id=emp_id, date=target_date)
                    db.session.add(rec)

                rec.status = db_status
                rec.time_in = time_in
                rec.time_out = time_out
                rec.break_hours = break_hrs
                rec.total_hours = tot_h
                rec.normal_hours = norm_h
                rec.ot_15_hours = ot15_h
                rec.ot_20_hours = ot20_h
                rec.overtime = ot_tot
                rec.notes = notes

            db.session.commit()

        payload = _build_monthly_sheet_payload(emp, year_num, month_num)
        return jsonify({'success': True, **payload}), 200
    except Exception as e:
        db.session.rollback()
        logger.error(f"Monthly sheet error: {str(e)}", exc_info=True)
        return jsonify({'error': str(e)}), 500


