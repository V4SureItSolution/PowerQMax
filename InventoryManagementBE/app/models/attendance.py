from app import db
from datetime import datetime

class Attendance(db.Model):
    __tablename__ = 'attendance'
    
    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.Integer, db.ForeignKey('employees.id'), nullable=False)
    date = db.Column(db.Date, nullable=False, default=datetime.utcnow().date)
    check_in_time = db.Column(db.DateTime, nullable=True)
    check_out_time = db.Column(db.DateTime, nullable=True)
    status = db.Column(db.String(20), default='present')  # present, absent, mc, al, off, ph, leave, half-day
    time_in = db.Column(db.String(10), nullable=True)     # 24-hr e.g. '08:00'
    time_out = db.Column(db.String(10), nullable=True)    # 24-hr e.g. '19:00'
    break_hours = db.Column(db.Float, default=0.0)        # break hours deducted (e.g. 1.0)
    total_hours = db.Column(db.Float, default=0.0)        # total worked hours (out - in - break)
    normal_hours = db.Column(db.Float, default=0.0)       # normal working day hours (up to normal_hours_per_day)
    ot_15_hours = db.Column(db.Float, default=0.0)        # 1.5x OT hours (Normal day > normal hrs)
    ot_20_hours = db.Column(db.Float, default=0.0)        # 2.0x OT hours (Sunday / PH worked)
    overtime = db.Column(db.Float, default=0.0)           # total overtime hours (compat)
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
            'time_in': self.time_in or '',
            'time_out': self.time_out or '',
            'break_hours': float(self.break_hours or 0.0),
            'total_hours': float(self.total_hours or 0.0),
            'normal_hours': float(self.normal_hours or 0.0),
            'ot_15_hours': float(self.ot_15_hours or 0.0),
            'ot_20_hours': float(self.ot_20_hours or 0.0),
            'overtime': float(self.overtime or 0.0),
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
        else:
            from sqlalchemy import text
            att_cols = {c['name'] for c in inspector.get_columns('attendance')}
            col_defs = [
                ('time_in', "VARCHAR(10) NULL"),
                ('time_out', "VARCHAR(10) NULL"),
                ('break_hours', "FLOAT DEFAULT 0.0"),
                ('normal_hours', "FLOAT DEFAULT 0.0"),
                ('ot_15_hours', "FLOAT DEFAULT 0.0"),
                ('ot_20_hours', "FLOAT DEFAULT 0.0"),
            ]
            with target_engine.connect() as conn:
                for col_name, col_sql in col_defs:
                    if col_name not in att_cols:
                        try:
                            conn.execute(text(f"ALTER TABLE attendance ADD COLUMN {col_name} {col_sql}"))
                            conn.commit()
                            print(f"Added column {col_name} to attendance table")
                        except Exception as ex:
                            print(f"Could not add column {col_name} to attendance: {ex}")
        if 'holidays' not in tables:
            Holiday.__table__.create(target_engine, checkfirst=True)
            print("Created holidays table")

        # Seed official Singapore 2026 & 2027 MOM Government Holidays if not already present
        from datetime import date as dt_date
        default_sg_holidays = [
            # 2026 Singapore MOM Public Holidays
            (dt_date(2026, 1, 1),   "New Year's Day"),
            (dt_date(2026, 2, 17),  "Chinese New Year"),
            (dt_date(2026, 2, 18),  "Chinese New Year"),
            (dt_date(2026, 3, 21),  "Hari Raya Puasa"),
            (dt_date(2026, 4, 3),   "Good Friday"),
            (dt_date(2026, 5, 1),   "Labour Day"),
            (dt_date(2026, 5, 27),  "Hari Raya Haji"),
            (dt_date(2026, 5, 31),  "Vesak Day"),
            (dt_date(2026, 6, 1),   "Vesak Day (In Lieu)"),
            (dt_date(2026, 8, 9),   "National Day"),
            (dt_date(2026, 8, 10),  "National Day (In Lieu)"),
            (dt_date(2026, 11, 8),  "Deepavali"),
            (dt_date(2026, 11, 9),  "Deepavali (In Lieu)"),
            (dt_date(2026, 12, 25), "Christmas Day"),
            # 2027 Singapore Government Holidays
            (dt_date(2027, 1, 1),   "New Year's Day"),
            (dt_date(2027, 2, 6),   "Chinese New Year"),
            (dt_date(2027, 2, 7),   "Chinese New Year"),
            (dt_date(2027, 2, 8),   "Chinese New Year – Holiday"),
            (dt_date(2027, 3, 10),  "Hari Raya Puasa"),
            (dt_date(2027, 3, 26),  "Good Friday"),
            (dt_date(2027, 5, 1),   "Labour Day"),
            (dt_date(2027, 5, 17),  "Hari Raya Haji"),
            (dt_date(2027, 5, 20),  "Vesak Day"),
            (dt_date(2027, 8, 9),   "National Day"),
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
