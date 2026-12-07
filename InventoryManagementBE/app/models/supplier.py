from app import db
from datetime import datetime

class Supplier(db.Model):
    __tablename__ = 'suppliers'
    
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    company = db.Column(db.String(100), nullable=False)
    email = db.Column(db.String(100))
    phone = db.Column(db.String(20))
    hp = db.Column(db.String(30))
    website = db.Column(db.String(255))
    address = db.Column(db.Text)
    category = db.Column(db.String(100), default='General')
    created_by = db.Column(db.Integer, db.ForeignKey('login.id'), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    items = db.relationship('Item', backref='supplier', lazy=True, cascade='all, delete-orphan')
    
    def __repr__(self):
        return f"<Supplier {self.name} - {self.company}>"
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'company': self.company,
            'email': self.email,
            'phone': self.phone,
            'hp': self.hp or '',
            'website': self.website or '',
            'address': self.address,
            'category': self.category or 'General',
            'created_by': self.created_by,
            'items': [item.to_dict() for item in self.items] if self.items else [],
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }


class Item(db.Model):
    __tablename__ = 'items'
    
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    type = db.Column(db.String(50))
    model = db.Column(db.String(100), nullable=False)
    watts = db.Column(db.Float, default=0)
    buy_price = db.Column(db.Float, nullable=False)
    supplier_id = db.Column(db.Integer, db.ForeignKey('suppliers.id'), nullable=False)

    # ✅ NEW FIELDS ADDED
    status = db.Column(db.String(50), default="Active")
    attachment = db.Column(db.String(255))  # stores file path (pdf/excel/word)
    quantity = db.Column(db.Integer, default=0)  # ADDED quantity field

    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)
    
    def __repr__(self):
        return f"<Item {self.name} - {self.model}>"
    
    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'type': self.type,
            'model': self.model,
            'watts': self.watts,
            'buy_price': self.buy_price,
            'supplier_id': self.supplier_id,
            'status': self.status,           
            'attachment': self.attachment,
            'quantity': self.quantity,  # ADDED quantity to dict
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }


def ensure_supplier_schema(engine=None):
    """
    Ensure suppliers table has category column.
    """
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        tables = inspector.get_table_names()

        if 'suppliers' in tables:
            columns = {c['name'] for c in inspector.get_columns('suppliers')}
            with target_engine.connect() as conn:
                for col_name, col_sql in [
                    ('category', "VARCHAR(100) DEFAULT 'General'"),
                    ('hp', "VARCHAR(30) NULL"),
                    ('website', "VARCHAR(255) NULL"),
                ]:
                    if col_name not in columns:
                        try:
                            conn.execute(text(f"ALTER TABLE suppliers ADD COLUMN {col_name} {col_sql}"))
                            conn.commit()
                            print(f"Added column {col_name} to suppliers table")
                        except Exception as ce:
                            print(f"Could not add column {col_name} to suppliers: {ce}")
    except Exception as e:
        print(f"Error in ensure_supplier_schema: {e}")
