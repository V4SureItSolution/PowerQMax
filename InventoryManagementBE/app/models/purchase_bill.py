from app import db
from datetime import datetime
import json

TAX_CODES = ['TX', 'ZP', 'IM', 'BL', 'NR', 'EP']
GST_CLAIMABLE_CODES = {'TX', 'IM'}   # only these get GST claimable


class PurchaseBill(db.Model):
    __tablename__ = 'purchase_bills'

    id               = db.Column(db.Integer, primary_key=True)
    row_no           = db.Column(db.Integer, nullable=False)          # 1-40
    bill_date        = db.Column(db.Date)
    supplier         = db.Column(db.String(200))
    supplier_id      = db.Column(db.Integer)
    attn             = db.Column(db.String(200))
    supplier_phone   = db.Column(db.String(50))
    supplier_email   = db.Column(db.String(200))
    supplier_address = db.Column(db.Text)
    supplier_gst_no  = db.Column(db.String(50))
    bill_no          = db.Column(db.String(100))
    delivery_date    = db.Column(db.Date)
    deliver_to       = db.Column(db.Text)
    your_quote_ref   = db.Column(db.String(100))
    po_status        = db.Column(db.String(50), default='issued')
    title            = db.Column(db.String(200))                      # e.g. "MATERIAL LIST & PRICE"
    project_subtitle = db.Column(db.String(300))                      # e.g. "Fire Alarm Containment..."
    description      = db.Column(db.Text)
    sections_json    = db.Column(db.Text)                             # JSON sections & items
    notes            = db.Column(db.Text)
    tax_code         = db.Column(db.String(10))                       # TX/ZP/IM/BL/NR/EP
    amount_excl_gst  = db.Column(db.Float, default=0)
    gst_paid         = db.Column(db.Float, default=0)
    gst_claimable    = db.Column(db.Float, default=0)                 # auto: TX/IM only
    total            = db.Column(db.Float, default=0)                 # excl + gst_paid
    period_label     = db.Column(db.String(20))                       # e.g. "Jan 2025"
    created_at       = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at       = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def calc(self):
        self.total = round((self.amount_excl_gst or 0) + (self.gst_paid or 0), 2)
        self.gst_claimable = round(self.gst_paid or 0, 2) if (self.tax_code or '') in GST_CLAIMABLE_CODES else 0.0

    def to_dict(self):
        sections = []
        if self.sections_json:
            try:
                parsed = json.loads(self.sections_json)
                if isinstance(parsed, list):
                    sections = parsed
            except Exception:
                sections = []
        return {
            'id':              self.id,
            'rowNo':           self.row_no,
            'billDate':        self.bill_date.isoformat() if self.bill_date else None,
            'supplier':        self.supplier,
            'supplierId':      self.supplier_id,
            'attn':            self.attn or '',
            'supplierPhone':   self.supplier_phone or '',
            'supplierEmail':   self.supplier_email or '',
            'supplierAddress': self.supplier_address or '',
            'supplierGstNo':   self.supplier_gst_no,
            'billNo':          self.bill_no,
            'deliveryDate':    self.delivery_date.isoformat() if self.delivery_date else None,
            'deliverTo':       self.deliver_to or '',
            'yourQuoteRef':    self.your_quote_ref or '',
            'poStatus':        self.po_status or 'issued',
            'title':           'PURCHASE ORDER',
            'projectSubtitle': self.project_subtitle or '',
            'description':     self.description,
            'sections':        sections,
            'notes':           self.notes or '',
            'taxCode':         self.tax_code,
            'amountExclGst':   self.amount_excl_gst,
            'gstPaid':         self.gst_paid,
            'gstClaimable':    self.gst_claimable,
            'total':           self.total,
            'periodLabel':     self.period_label,
        }


def ensure_purchase_bill_schema(engine=None):
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'purchase_bills' not in inspector.get_table_names():
            PurchaseBill.__table__.create(target_engine, checkfirst=True)
            print("Created purchase_bills table")
        else:
            existing_cols = {c['name'] for c in inspector.get_columns('purchase_bills')}
            needed_cols = [
                ('row_no', 'INT NOT NULL DEFAULT 1'),
                ('bill_date', 'DATE NULL'),
                ('supplier', 'VARCHAR(200) NULL'),
                ('supplier_id', 'INT NULL'),
                ('attn', 'VARCHAR(200) NULL'),
                ('supplier_phone', 'VARCHAR(50) NULL'),
                ('supplier_email', 'VARCHAR(200) NULL'),
                ('supplier_address', 'TEXT NULL'),
                ('supplier_gst_no', 'VARCHAR(50) NULL'),
                ('bill_no', 'VARCHAR(100) NULL'),
                ('delivery_date', 'DATE NULL'),
                ('deliver_to', 'TEXT NULL'),
                ('your_quote_ref', 'VARCHAR(100) NULL'),
                ('po_status', "VARCHAR(50) DEFAULT 'issued'"),
                ('title', 'VARCHAR(200) NULL'),
                ('project_subtitle', 'VARCHAR(300) NULL'),
                ('description', 'TEXT NULL'),
                ('sections_json', 'TEXT NULL'),
                ('notes', 'TEXT NULL'),
                ('tax_code', 'VARCHAR(10) NULL'),
                ('amount_excl_gst', 'FLOAT DEFAULT 0'),
                ('gst_paid', 'FLOAT DEFAULT 0'),
                ('gst_claimable', 'FLOAT DEFAULT 0'),
                ('total', 'FLOAT DEFAULT 0'),
                ('period_label', 'VARCHAR(20) NULL'),
                ('created_at', 'DATETIME NULL'),
                ('updated_at', 'DATETIME NULL'),
            ]
            with target_engine.connect() as conn:
                for col_name, col_sql in needed_cols:
                    if col_name not in existing_cols:
                        try:
                            conn.execute(text(f"ALTER TABLE purchase_bills ADD COLUMN {col_name} {col_sql}"))
                            conn.commit()
                        except Exception as ce:
                            print(f"Could not add column {col_name} to purchase_bills: {ce}")
    except Exception as e:
        print(f"Error in ensure_purchase_bill_schema: {e}")
