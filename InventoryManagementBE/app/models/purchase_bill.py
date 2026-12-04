from app import db
from datetime import datetime

TAX_CODES = ['TX', 'ZP', 'IM', 'BL', 'NR', 'EP']
GST_CLAIMABLE_CODES = {'TX', 'IM'}   # only these get GST claimable


class PurchaseBill(db.Model):
    __tablename__ = 'purchase_bills'

    id              = db.Column(db.Integer, primary_key=True)
    row_no          = db.Column(db.Integer, nullable=False)          # 1-40
    bill_date       = db.Column(db.Date)
    supplier        = db.Column(db.String(200))
    supplier_gst_no = db.Column(db.String(50))
    bill_no         = db.Column(db.String(100))
    description     = db.Column(db.Text)
    tax_code        = db.Column(db.String(10))                       # TX/ZP/IM/BL/NR/EP
    amount_excl_gst = db.Column(db.Float, default=0)
    gst_paid        = db.Column(db.Float, default=0)
    gst_claimable   = db.Column(db.Float, default=0)                 # auto: TX/IM only
    total           = db.Column(db.Float, default=0)                 # excl + gst_paid
    period_label    = db.Column(db.String(20))                       # e.g. "Jan 2025"
    created_at      = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at      = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def calc(self):
        self.total = round((self.amount_excl_gst or 0) + (self.gst_paid or 0), 2)
        self.gst_claimable = round(self.gst_paid or 0, 2) if (self.tax_code or '') in GST_CLAIMABLE_CODES else 0.0

    def to_dict(self):
        return {
            'id':            self.id,
            'rowNo':         self.row_no,
            'billDate':      self.bill_date.isoformat() if self.bill_date else None,
            'supplier':      self.supplier,
            'supplierGstNo': self.supplier_gst_no,
            'billNo':        self.bill_no,
            'description':   self.description,
            'taxCode':       self.tax_code,
            'amountExclGst': self.amount_excl_gst,
            'gstPaid':       self.gst_paid,
            'gstClaimable':  self.gst_claimable,
            'total':         self.total,
            'periodLabel':   self.period_label,
        }


def ensure_purchase_bill_schema(engine=None):
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'purchase_bills' not in inspector.get_table_names():
            PurchaseBill.__table__.create(target_engine, checkfirst=True)
            print("Created purchase_bills table")
    except Exception as e:
        print(f"Error in ensure_purchase_bill_schema: {e}")
