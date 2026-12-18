from app import db
from datetime import datetime

CATEGORIES = [
    'Dormitory Rental',
    'Office Rental',
    'Building Materials',
    'Electrical Materials',
    'Air-Conditioning (AC) Materials',
    'Timber & Wooden Materials',
    'Hardware Supplies',
    'Crane Lorry Rental',
    'Tipper Lorry Rental',
    'Scaffolding Rental',
    'Scissor Lift Rental',
    'Boom Lift Rental',
    'Excavator Rental',
    'Excavator Repairs',
    'Repairs & Maintenance',
    'Diesel Fuel',
    'MOM Worker Levy',
    'CPF Contributions',
    'Insurance',
    'Medical Expenses',
    'Loan Repayment',
    'Transport/Taxi',
    'Fuel/Petrol',
    'Parking',
    'ERP/Toll',
    'Meals',
    'Materials/Tools',
    'Phone',
    'Others',
]

EXPENSE_STATUSES = ['draft', 'submitted', 'verified', 'approved', 'paid']


class ExpenseClaim(db.Model):
    __tablename__ = 'expense_claims'

    id               = db.Column(db.Integer, primary_key=True)
    claim_ref        = db.Column(db.String(50), unique=True, nullable=False)

    # Header
    employee_id      = db.Column(db.Integer, db.ForeignKey('employees.id'), nullable=True)
    employee_name    = db.Column(db.String(200), nullable=False)
    employee_code    = db.Column(db.String(50))
    designation      = db.Column(db.String(100))
    claim_month      = db.Column(db.String(20))   # e.g. "Jan 2025"
    vehicle_no       = db.Column(db.String(30))
    paynow_bank      = db.Column(db.String(200))

    # Totals
    total_expenses   = db.Column(db.Float, default=0)
    cash_advance     = db.Column(db.Float, default=0)
    net_payable      = db.Column(db.Float, default=0)

    # Category summary (auto-calc)
    cat_transport    = db.Column(db.Float, default=0)
    cat_fuel         = db.Column(db.Float, default=0)
    cat_parking      = db.Column(db.Float, default=0)
    cat_erp          = db.Column(db.Float, default=0)
    cat_meals        = db.Column(db.Float, default=0)
    cat_materials    = db.Column(db.Float, default=0)
    cat_phone        = db.Column(db.Float, default=0)
    cat_others       = db.Column(db.Float, default=0)

    # Workflow
    status           = db.Column(db.String(20), default='draft')
    submitted_at     = db.Column(db.DateTime)
    verified_by      = db.Column(db.String(100))
    verified_at      = db.Column(db.DateTime)
    approved_by      = db.Column(db.String(100))
    approved_at      = db.Column(db.DateTime)

    # Office use
    paid_on          = db.Column(db.Date)
    payment_mode     = db.Column(db.String(50))   # Cash/PayNow/Bank transfer
    payment_ref      = db.Column(db.String(100))

    notes            = db.Column(db.Text)
    created_at       = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at       = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee         = db.relationship('Employee', backref=db.backref('expense_claims', lazy=True))
    lines            = db.relationship('ExpenseClaimLine', backref='claim', lazy=True,
                                       cascade='all, delete-orphan', order_by='ExpenseClaimLine.line_no')

    def recalc(self):
        cat_map = {c: 0.0 for c in CATEGORIES}
        total = 0.0
        for ln in self.lines:
            amt = float(ln.amount or 0)
            total += amt
            if ln.category in cat_map:
                cat_map[ln.category] += amt
        self.total_expenses = round(total, 2)
        self.net_payable    = round(total - float(self.cash_advance or 0), 2)
        self.cat_transport  = round(cat_map['Transport/Taxi'], 2)
        self.cat_fuel       = round(cat_map['Fuel/Petrol'], 2)
        self.cat_parking    = round(cat_map['Parking'], 2)
        self.cat_erp        = round(cat_map['ERP/Toll'], 2)
        self.cat_meals      = round(cat_map['Meals'], 2)
        self.cat_materials  = round(cat_map['Materials/Tools'], 2)
        self.cat_phone      = round(cat_map['Phone'], 2)
        self.cat_others     = round(cat_map['Others'], 2)

    def to_dict(self, include_lines=False):
        d = {
            'id': self.id, 'claimRef': self.claim_ref,
            'employeeId': self.employee_id, 'employeeName': self.employee_name,
            'employeeCode': self.employee_code, 'designation': self.designation,
            'claimMonth': self.claim_month, 'vehicleNo': self.vehicle_no,
            'paynowBank': self.paynow_bank,
            'totalExpenses': self.total_expenses, 'cashAdvance': self.cash_advance,
            'netPayable': self.net_payable,
            'catTransport': self.cat_transport, 'catFuel': self.cat_fuel,
            'catParking': self.cat_parking, 'catErp': self.cat_erp,
            'catMeals': self.cat_meals, 'catMaterials': self.cat_materials,
            'catPhone': self.cat_phone, 'catOthers': self.cat_others,
            'status': self.status,
            'submittedAt': self.submitted_at.isoformat() if self.submitted_at else None,
            'verifiedBy': self.verified_by,
            'verifiedAt': self.verified_at.isoformat() if self.verified_at else None,
            'approvedBy': self.approved_by,
            'approvedAt': self.approved_at.isoformat() if self.approved_at else None,
            'paidOn': self.paid_on.isoformat() if self.paid_on else None,
            'paymentMode': self.payment_mode, 'paymentRef': self.payment_ref,
            'notes': self.notes,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }
        if include_lines:
            d['lines'] = [ln.to_dict() for ln in self.lines]
        return d


class ExpenseClaimLine(db.Model):
    __tablename__ = 'expense_claim_lines'

    id          = db.Column(db.Integer, primary_key=True)
    claim_id    = db.Column(db.Integer, db.ForeignKey('expense_claims.id'), nullable=False)
    line_no     = db.Column(db.Integer, nullable=False)   # 1-20
    date        = db.Column(db.Date)
    project     = db.Column(db.String(200))
    category    = db.Column(db.String(50))
    description = db.Column(db.Text)
    receipt_no  = db.Column(db.String(100))
    amount      = db.Column(db.Float, default=0)
    receipt_file= db.Column(db.String(255))   # uploaded filename

    def to_dict(self):
        return {
            'id': self.id, 'claimId': self.claim_id, 'lineNo': self.line_no,
            'date': self.date.isoformat() if self.date else None,
            'project': self.project, 'category': self.category,
            'description': self.description, 'receiptNo': self.receipt_no,
            'amount': self.amount, 'receiptFile': self.receipt_file,
        }


def ensure_expense_claim_schema(engine=None):
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        for model in [ExpenseClaim, ExpenseClaimLine]:
            if model.__tablename__ not in inspector.get_table_names():
                model.__table__.create(target_engine, checkfirst=True)
                print(f"Created {model.__tablename__}")
    except Exception as e:
        print(f"ensure_expense_claim_schema error: {e}")
