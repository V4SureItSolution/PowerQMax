from app import db
from datetime import datetime


def compute_salary_breakdown(
    salary_type='monthly',
    base_rate=0.0,
    working_days=0.0,
    days_worked=0.0,
    sunday_days=0.0,
    ot_hours_15=0.0,
    sunday_hours_20=0.0,
):
    """Compute basic_salary, standard_ot_pay, sunday_pay, and overtime_pay for monthly or daily wage."""
    stype = (salary_type or 'monthly').lower()
    rate = float(base_rate or 0.0)
    w_days = float(working_days or 0.0)
    d_worked = float(days_worked or 0.0)
    sun_days = float(sunday_days or 0.0)
    ot15 = float(ot_hours_15 or 0.0)
    sun_hrs = float(sunday_hours_20 or 0.0)

    if stype == 'daily':
        hourly_rate = rate / 8.0 if rate > 0 else 0.0
        basic_salary = round(d_worked * rate, 2)
        standard_ot_pay = round(ot15 * hourly_rate * 1.5, 2)
        sunday_pay = round((sun_days * rate * 2.0) + (sun_hrs * hourly_rate * 2.0), 2)
    else:
        if w_days > 0:
            basic_salary = round(rate, 2) if d_worked == w_days else round(rate * (d_worked / w_days), 2)
            hourly_rate = (rate / w_days) / 8.0 if rate > 0 else 0.0
        else:
            basic_salary = round(rate, 2)
            hourly_rate = rate / 176.0 if rate > 0 else 0.0
        standard_ot_pay = round(ot15 * hourly_rate * 1.5, 2)
        sunday_pay = round(sun_hrs * hourly_rate * 2.0, 2)

    overtime_pay = round(standard_ot_pay + sunday_pay, 2)
    return {
        'basic_salary': basic_salary,
        'standard_ot_pay': standard_ot_pay,
        'sunday_pay': sunday_pay,
        'overtime_pay': overtime_pay,
        'hourly_rate': round(hourly_rate, 4),
    }


class Salary(db.Model):
    __tablename__ = 'salaries'
    
    id = db.Column(db.Integer, primary_key=True)
    employee_id = db.Column(db.Integer, db.ForeignKey('employees.id'), nullable=False)
    month = db.Column(db.String(20), nullable=False)   # e.g., 'January', 'February'
    year = db.Column(db.Integer, nullable=False)       # e.g., 2026

    # Wage Structure: 'monthly' (day-based basic + hourly OT) or 'daily' (8-5 1x, after 5 1.5x, Sunday 2x)
    salary_type = db.Column(db.String(20), default='monthly')
    base_rate = db.Column(db.Float, default=0.0)       # Monthly base salary OR Daily wage rate
    working_days = db.Column(db.Float, default=0.0)    # Working days in month
    days_worked = db.Column(db.Float, default=0.0)     # Normal 8-5 days worked
    sunday_days = db.Column(db.Float, default=0.0)     # Sunday 8-5 days worked (2x daily rate)
    ot_hours_15 = db.Column(db.Float, default=0.0)     # After 5pm / weekday-Sat OT hours (1.5x)
    sunday_hours_20 = db.Column(db.Float, default=0.0) # Sunday OT / work hours (2.0x)
    standard_ot_pay = db.Column(db.Float, default=0.0) # Computed 1.5x OT amount
    sunday_pay = db.Column(db.Float, default=0.0)      # Computed 2.0x Sunday amount
    
    # Earnings (in SGD $)
    basic_salary = db.Column(db.Float, default=0.0)
    allowances = db.Column(db.Float, default=0.0)
    overtime_pay = db.Column(db.Float, default=0.0)
    bonus = db.Column(db.Float, default=0.0)
    gross_salary = db.Column(db.Float, default=0.0)
    
    # Deductions (in SGD $)
    deductions = db.Column(db.Float, default=0.0)
    cpf_employee = db.Column(db.Float, default=0.0)    # Employee CPF contribution
    cpf_employer = db.Column(db.Float, default=0.0)    # Employer CPF contribution (info)
    net_salary = db.Column(db.Float, default=0.0)
    
    # Payout details
    payment_method = db.Column(db.String(50), default='Bank Transfer')  # Bank Transfer, PayNow, Cash, Cheque
    payment_status = db.Column(db.String(20), default='Pending')        # Pending, Paid, Processing
    payment_date = db.Column(db.Date, nullable=True)
    notes = db.Column(db.Text, nullable=True)
    
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    # Relationship
    employee = db.relationship('Employee', backref=db.backref('salaries', lazy=True, cascade='all, delete-orphan'))
    
    def calculate_totals(self):
        """Calculate gross and net salaries."""
        basic = float(self.basic_salary or 0.0)
        allowance = float(self.allowances or 0.0)
        ot = float(self.overtime_pay or 0.0)
        bon = float(self.bonus or 0.0)
        ded = float(self.deductions or 0.0)
        cpf = float(self.cpf_employee or 0.0)
        
        self.gross_salary = round(basic + allowance + ot + bon, 2)
        self.net_salary = round(self.gross_salary - (ded + cpf), 2)
        return self.net_salary

    def to_dict(self):
        emp_name = None
        emp_code = None
        emp_dept = None
        emp_desig = None
        emp_email = None
        if self.employee:
            emp_name = getattr(self.employee, 'full_name', getattr(self.employee, 'name', None))
            emp_code = getattr(self.employee, 'employee_id', None)
            emp_dept = getattr(self.employee, 'department', None)
            emp_desig = getattr(self.employee, 'designation', None)
            emp_email = getattr(self.employee, 'email', None)
            
        return {
            'id': self.id,
            'employee_id': self.employee_id,
            'employee_name': emp_name,
            'employee_code': emp_code,
            'department': emp_dept,
            'designation': emp_desig,
            'email': emp_email,
            'month': self.month,
            'year': self.year,
            'salary_type': (self.salary_type or 'monthly'),
            'base_rate': float(self.base_rate if self.base_rate is not None else (self.basic_salary or 0.0)),
            'working_days': float(self.working_days or 0.0),
            'days_worked': float(self.days_worked or 0.0),
            'sunday_days': float(self.sunday_days or 0.0),
            'ot_hours_15': float(self.ot_hours_15 or 0.0),
            'sunday_hours_20': float(self.sunday_hours_20 or 0.0),
            'standard_ot_pay': float(self.standard_ot_pay or 0.0),
            'sunday_pay': float(self.sunday_pay or 0.0),
            'basic_salary': float(self.basic_salary or 0.0),
            'allowances': float(self.allowances or 0.0),
            'overtime_pay': float(self.overtime_pay or 0.0),
            'bonus': float(self.bonus or 0.0),
            'gross_salary': float(self.gross_salary or 0.0),
            'deductions': float(self.deductions or 0.0),
            'cpf_employee': float(self.cpf_employee or 0.0),
            'cpf_employer': float(self.cpf_employer or 0.0),
            'net_salary': float(self.net_salary or 0.0),
            'payment_method': self.payment_method or 'Bank Transfer',
            'payment_status': self.payment_status or 'Pending',
            'payment_date': self.payment_date.isoformat() if self.payment_date else None,
            'notes': self.notes or '',
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }


def ensure_salary_schema(engine=None):
    """Ensure salaries table exists and has columns for daily wages & day-based monthly salary."""
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        tables = inspector.get_table_names()

        if 'salaries' not in tables:
            Salary.__table__.create(target_engine, checkfirst=True)
            print("Created salaries table")
            return

        columns = {c['name'] for c in inspector.get_columns('salaries')}
        col_defs = [
            ('salary_type', "VARCHAR(20) DEFAULT 'monthly'"),
            ('base_rate', "FLOAT DEFAULT 0.0"),
            ('working_days', "FLOAT DEFAULT 0.0"),
            ('days_worked', "FLOAT DEFAULT 0.0"),
            ('sunday_days', "FLOAT DEFAULT 0.0"),
            ('ot_hours_15', "FLOAT DEFAULT 0.0"),
            ('sunday_hours_20', "FLOAT DEFAULT 0.0"),
            ('standard_ot_pay', "FLOAT DEFAULT 0.0"),
            ('sunday_pay', "FLOAT DEFAULT 0.0"),
        ]
        with target_engine.connect() as conn:
            for col_name, col_sql in col_defs:
                if col_name not in columns:
                    try:
                        conn.execute(text(f"ALTER TABLE salaries ADD COLUMN {col_name} {col_sql}"))
                        conn.commit()
                        print(f"Added column {col_name} to salaries table")
                    except Exception as ex:
                        print(f"Could not add column {col_name} to salaries: {ex}")
    except Exception as e:
        print(f"Error in ensure_salary_schema: {e}")
