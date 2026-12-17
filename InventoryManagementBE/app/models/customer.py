from datetime import datetime
from app import db


class Customer(db.Model):
    __tablename__ = 'customers'

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(100), nullable=False)
    company = db.Column(db.String(150))
    email = db.Column(db.String(120))
    phone = db.Column(db.String(30))
    hp = db.Column(db.String(30))
    website = db.Column(db.String(255))
    address = db.Column(db.Text)
    category = db.Column(db.String(100), default='Regular')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def __repr__(self):
        return f"<Customer {self.name} - {self.company}>"

    def to_dict(self):
        return {
            'id': self.id,
            'name': self.name,
            'company': self.company or '',
            'email': self.email or '',
            'phone': self.phone or '',
            'hp': self.hp or '',
            'website': self.website or '',
            'address': self.address or '',
            'category': self.category or 'Regular',
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None,
        }


def ensure_customer_schema(engine=None):
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        if 'customers' not in inspector.get_table_names():
            Customer.__table__.create(target_engine, checkfirst=True)
            print("Created customers table")
            return

        existing_cols = {c['name'] for c in inspector.get_columns('customers')}
        needed_cols = [
            ('name', "VARCHAR(100) NOT NULL DEFAULT ''"),
            ('company', 'VARCHAR(150) NULL'),
            ('email', 'VARCHAR(120) NULL'),
            ('phone', 'VARCHAR(30) NULL'),
            ('hp', 'VARCHAR(30) NULL'),
            ('website', 'VARCHAR(255) NULL'),
            ('address', 'TEXT NULL'),
            ('category', "VARCHAR(100) DEFAULT 'Regular'"),
            ('created_at', 'DATETIME NULL'),
            ('updated_at', 'DATETIME NULL'),
        ]
        with target_engine.connect() as conn:
            for col_name, col_sql in needed_cols:
                if col_name not in existing_cols:
                    try:
                        conn.execute(text(f"ALTER TABLE customers ADD COLUMN {col_name} {col_sql}"))
                        conn.commit()
                    except Exception as ce:
                        print(f"Could not add column {col_name} to customers: {ce}")
    except Exception as e:
        print(f"Error in ensure_customer_schema: {e}")
