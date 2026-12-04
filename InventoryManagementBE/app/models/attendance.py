from app import db
from datetime import datetime

class Attendance(db.Model):
    __tablename__ = 'attendance'
    
    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.Integer, db.ForeignKey('employees.id'), nullable=False)
    date = db.Column(db.Date, nullable=False, default=datetime.utcnow().date)
    check_in_time = db.Column(db.DateTime, nullable=True)
    check_out_time = db.Column(db.DateTime, nullable=True)
    status = db.Column(db.String(20), default='present')  # present, absent, late, half-day
    total_hours = db.Column(db.Float, default=0.0)  # hours worked
    overtime = db.Column(db.Float, default=0.0)  # overtime hours
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationship
    employee = db.relationship('Employee', backref='attendances')
    
    def to_dict(self):
        emp_name = None
        emp_code = None
        if self.employee:
            emp_name = getattr(self.employee, 'full_name', getattr(self.employee, 'name', None))
            emp_code = getattr(self.employee, 'employee_id', None)
        return {
            'id': self.id,
            'employee_id': self.employee_id,
            'employee_name': emp_name,
            'employee_code': emp_code,
            'date': self.date.isoformat() if self.date else None,
            'check_in_time': self.check_in_time.isoformat() if self.check_in_time else None,
            'check_out_time': self.check_out_time.isoformat() if self.check_out_time else None,
            'status': self.status,
            'total_hours': self.total_hours or 0.0,
            'overtime': self.overtime or 0.0,
            'notes': self.notes or ''
        }


class Holiday(db.Model):
    __tablename__ = 'holidays'

    id = db.Column(db.Integer, primary_key=True)
    date = db.Column(db.Date, nullable=False, unique=True)
    name = db.Column(db.String(150), nullable=False)
    holiday_type = db.Column(db.String(50), default='government')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            'id': self.id,
            'date': self.date.isoformat() if self.date else None,
            'name': self.name,
            'holiday_type': self.holiday_type or 'government',
            'day_name': self.date.strftime('%A') if self.date else None,
        }


def ensure_attendance_schema(engine=None):
    """Ensure attendance and holidays tables exist and have necessary columns."""
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        tables = inspector.get_table_names()

        if 'attendance' not in tables:
            Attendance.__table__.create(target_engine, checkfirst=True)
            print("Created attendance table")
        if 'holidays' not in tables:
            Holiday.__table__.create(target_engine, checkfirst=True)
            print("Created holidays table")

        # Seed default Singapore 2027 Government Holidays (in English) if not already present
        from datetime import date as dt_date
        default_sg_holidays = [
            (dt_date(2027, 1, 1),  "New Year's Day"),
            (dt_date(2027, 2, 6),  "Chinese New Year"),
            (dt_date(2027, 2, 7),  "Chinese New Year"),
            (dt_date(2027, 2, 8),  "Chinese New Year – Holiday"),
            (dt_date(2027, 3, 10), "Hari Raya Puasa"),
            (dt_date(2027, 3, 26), "Good Friday"),
            (dt_date(2027, 5, 1),  "Labour Day"),
            (dt_date(2027, 5, 17), "Hari Raya Haji"),
            (dt_date(2027, 5, 20), "Vesak Day"),
            (dt_date(2027, 8, 9),  "National Day"),
            (dt_date(2027, 10, 28), "Deepavali"),
            (dt_date(2027, 12, 25), "Christmas Day"),
        ]
        existing_dates = {h.date for h in Holiday.query.all()}
        added = 0
        for h_date, h_name in default_sg_holidays:
            if h_date not in existing_dates:
                db.session.add(Holiday(date=h_date, name=h_name, holiday_type='government'))
                added += 1
        if added:
            db.session.commit()
            print(f"Seeded {added} Singapore Government Holidays")
    except Exception as e:
        print(f"Error in ensure_attendance_schema: {e}")
