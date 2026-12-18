from app import db
from datetime import datetime
import json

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
    project_no      = db.Column(db.String(80), default='')
    items_json      = db.Column(db.Text, default='[]')
    created_at      = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at      = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def get_items(self):
        if not self.items_json:
            return []
        try:
            parsed = json.loads(self.items_json)
            return parsed if isinstance(parsed, list) else []
        except Exception:
            return []

    def calc(self):
        items = self.get_items()
        if items:
            excl_sum = 0.0
            gst_sum = 0.0
            claim_sum = 0.0
            codes = set()
            for it in items:
                if not isinstance(it, dict):
                    continue
                code = str(it.get('taxCode') or 'TX').strip().upper()
                codes.add(code)
                e = float(it.get('amountExclGst') or 0.0)
                g = float(it.get('gstPaid') or 0.0)
                c = g if code in GST_CLAIMABLE_CODES else 0.0
                it['taxCode'] = code
                it['amountExclGst'] = round(e, 2)
                it['gstPaid'] = round(g, 2)
                it['gstClaimable'] = round(c, 2)
                it['total'] = round(e + g, 2)
                excl_sum += e
                gst_sum += g
                claim_sum += c
            self.items_json = json.dumps(items)
            self.amount_excl_gst = round(excl_sum, 2)
            self.gst_paid = round(gst_sum, 2)
            self.gst_claimable = round(claim_sum, 2)
            self.total = round(excl_sum + gst_sum, 2)
            if len(codes) == 1:
                self.tax_code = next(iter(codes))
            elif len(codes) > 1:
                self.tax_code = 'MIXED'
        else:
            code = (self.tax_code or 'TX').strip().upper()
            self.tax_code = code
            excl = float(self.amount_excl_gst or 0.0)
            gst = float(self.gst_paid or 0.0)
            self.total = round(excl + gst, 2)
            self.gst_claimable = round(gst, 2) if code in GST_CLAIMABLE_CODES else 0.0

    def to_dict(self):
        return {
            'id':             self.id,
            'source':         'company_bill',
            'billDate':       self.bill_date.isoformat() if self.bill_date else None,
            'dueDate':        self.due_date.isoformat() if self.due_date else None,
            'billNo':         self.bill_no or '',
            'vendorName':     self.vendor_name or '',
            'supplier':       self.vendor_name or '',
            'vendorGstNo':    self.vendor_gst_no or '',
            'supplierGstNo':  self.vendor_gst_no or '',
            'category':       self.category or 'General',
            'description':    self.description or '',
            'taxCode':        self.tax_code or 'TX',
            'amountExclGst':  round(float(self.amount_excl_gst or 0), 2),
            'gstPaid':        round(float(self.gst_paid or 0), 2),
            'gstClaimable':   round(float(self.gst_claimable or 0), 2),
            'total':          round(float(self.total or 0), 2),
            'paymentStatus':  self.payment_status or 'Paid',
            'paymentMethod':  self.payment_method or 'Bank Transfer',
            'periodLabel':    self.period_label or '',
            'attachmentPath': self.attachment_path or '',
            'attachmentName': self.attachment_name or '',
            'notes':          self.notes or '',
            'projectNo':      getattr(self, 'project_no', '') or '',
            'items':          self.get_items(),
            'createdAt':      self.created_at.isoformat() if self.created_at else None,
        }


def ensure_company_purchase_bill_schema(engine=None):
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'company_purchase_bills' not in inspector.get_table_names():
            CompanyPurchaseBill.__table__.create(target_engine, checkfirst=True)
            print("Created company_purchase_bills table")
        else:
            existing_cols = {c['name'] for c in inspector.get_columns('company_purchase_bills')}
            if 'items_json' not in existing_cols:
                with target_engine.connect() as conn:
                    conn.execute(text("ALTER TABLE company_purchase_bills ADD COLUMN items_json TEXT NULL"))
                    conn.commit()
            if 'project_no' not in existing_cols:
                with target_engine.connect() as conn:
                    conn.execute(text("ALTER TABLE company_purchase_bills ADD COLUMN project_no VARCHAR(80) DEFAULT ''"))
                    conn.commit()
    except Exception as e:
        print(f"Error in ensure_company_purchase_bill_schema: {e}")
