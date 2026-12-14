from app import db
from datetime import datetime

GST_CLAIMABLE_CODES = {'TX', 'IM'}


class CompanyPurchaseBill(db.Model):
    """Company purchase bills & operating bills (utilities, rent, materials, vendor bills)."""
    __tablename__ = 'company_purchase_bills'

    id              = db.Column(db.Integer, primary_key=True)
    bill_date       = db.Column(db.Date, nullable=False)
    due_date        = db.Column(db.Date, nullable=True)
    bill_no         = db.Column(db.String(100), nullable=False, default='')
    vendor_name     = db.Column(db.String(200), nullable=False, default='')
    vendor_gst_no   = db.Column(db.String(60), default='')
    category        = db.Column(db.String(100), default='General')
    description     = db.Column(db.Text, default='')
    tax_code        = db.Column(db.String(10), default='TX')
    amount_excl_gst = db.Column(db.Float, default=0.0)
    gst_paid        = db.Column(db.Float, default=0.0)
    gst_claimable   = db.Column(db.Float, default=0.0)
    total           = db.Column(db.Float, default=0.0)
    payment_status  = db.Column(db.String(30), default='Paid')
    payment_method  = db.Column(db.String(50), default='Bank Transfer')
    period_label    = db.Column(db.String(20), default='')
    attachment_path = db.Column(db.String(300), default='')
    attachment_name = db.Column(db.String(255), default='')
    notes           = db.Column(db.Text, default='')
    created_at      = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at      = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def calc(self):
        code = (self.tax_code or 'TX').strip().upper()
        self.tax_code = code
        excl = float(self.amount_excl_gst or 0.0)
        gst = float(self.gst_paid or 0.0)
        self.total = round(excl + gst, 2)
        self.gst_claimable = round(gst, 2) if code in GST_CLAIMABLE_CODES else 0.0

    def to_dict(self):
        return {
            'id':            self.id,
            'source':        'company_bill',
            'billDate':      self.bill_date.isoformat() if self.bill_date else None,
            'dueDate':       self.due_date.isoformat() if self.due_date else None,
            'billNo':        self.bill_no or '',
            'vendorName':    self.vendor_name or '',
            'supplier':      self.vendor_name or '',
            'vendorGstNo':   self.vendor_gst_no or '',
            'supplierGstNo': self.vendor_gst_no or '',
            'category':      self.category or 'General',
            'description':   self.description or '',
            'taxCode':       self.tax_code or 'TX',
            'amountExclGst': round(float(self.amount_excl_gst or 0), 2),
            'gstPaid':       round(float(self.gst_paid or 0), 2),
            'gstClaimable':  round(float(self.gst_claimable or 0), 2),
            'total':         round(float(self.total or 0), 2),
            'paymentStatus': self.payment_status or 'Paid',
            'paymentMethod': self.payment_method or 'Bank Transfer',
            'periodLabel':   self.period_label or '',
            'attachmentPath': self.attachment_path or '',
            'attachmentName': self.attachment_name or '',
            'notes':         self.notes or '',
            'createdAt':     self.created_at.isoformat() if self.created_at else None,
        }


def ensure_company_purchase_bill_schema(engine=None):
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'company_purchase_bills' not in inspector.get_table_names():
            CompanyPurchaseBill.__table__.create(target_engine, checkfirst=True)
            print("Created company_purchase_bills table")
    except Exception as e:
        print(f"Error in ensure_company_purchase_bill_schema: {e}")
