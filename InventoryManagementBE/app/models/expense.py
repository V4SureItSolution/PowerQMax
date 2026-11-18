from app import db
from datetime import datetime, date

class Expense(db.Model):
    """
    Expense model for tracking manual day-to-day business expenses,
    receipts/bill proofs, categories, and spending monitoring.
    """
    __tablename__ = 'expenses'

    id = db.Column(db.Integer, primary_key=True)
    description = db.Column(db.Text, nullable=False)
    amount = db.Column(db.Numeric(10, 2), nullable=False)
    expense_date = db.Column(db.Date, nullable=False, default=date.today)
    category = db.Column(db.String(100), nullable=False, default='Miscellaneous')
    payment_method = db.Column(db.String(50), nullable=False, default='Cash')
    reference_number = db.Column(db.String(100), nullable=True)
    bill_attachment = db.Column(db.String(255), nullable=True)
    bill_original_name = db.Column(db.String(255), nullable=True)
    notes = db.Column(db.Text, nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def to_dict(self):
        """Convert expense object to dictionary for API responses"""
        return {
            'id': self.id,
            'description': self.description,
            'amount': float(self.amount) if self.amount is not None else 0.0,
            'expense_date': self.expense_date.strftime('%Y-%m-%d') if self.expense_date else None,
            'category': self.category or 'Miscellaneous',
            'payment_method': self.payment_method or 'Cash',
            'reference_number': self.reference_number,
            'bill_attachment': self.bill_attachment,
            'bill_original_name': self.bill_original_name,
            'bill_url': f"/uploads/{self.bill_attachment}" if self.bill_attachment else None,
            'notes': self.notes or '',
            'created_at': self.created_at.isoformat() if self.created_at else None,
            'updated_at': self.updated_at.isoformat() if self.updated_at else None
        }

    def __repr__(self):
        return f'<Expense {self.id}: {self.description} - ${self.amount}>'


def ensure_expense_schema(engine=None):
    """
    Ensures the expenses table exists and has all required columns.
    Safe for SQLite, MySQL, and PostgreSQL.
    """
    try:
        from sqlalchemy import inspect, text
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        tables = inspector.get_table_names()

        if 'expenses' not in tables:
            Expense.__table__.create(target_engine, checkfirst=True)
            print("✅ 'expenses' table created successfully.")
        else:
            columns = {c['name'] for c in inspector.get_columns('expenses')}
            col_defs = [
                ('description', "TEXT NOT NULL"),
                ('amount', "DECIMAL(10, 2) NOT NULL DEFAULT 0.00"),
                ('expense_date', "DATE NOT NULL"),
                ('category', "VARCHAR(100) NOT NULL DEFAULT 'Miscellaneous'"),
                ('payment_method', "VARCHAR(50) NOT NULL DEFAULT 'Cash'"),
                ('reference_number', "VARCHAR(100) NULL"),
                ('bill_attachment', "VARCHAR(255) NULL"),
                ('bill_original_name', "VARCHAR(255) NULL"),
                ('notes', "TEXT NULL"),
                ('created_at', "DATETIME DEFAULT CURRENT_TIMESTAMP"),
                ('updated_at', "DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP")
            ]

            is_mysql = 'mysql' in str(target_engine.url).lower()
            with target_engine.connect() as conn:
                for col_name, col_sql in col_defs:
                    if col_name not in columns:
                        try:
                            if is_mysql:
                                conn.execute(text(f"ALTER TABLE expenses ADD COLUMN {col_name} {col_sql}"))
                            else:
                                conn.execute(text(f"ALTER TABLE expenses ADD COLUMN {col_name} {col_sql.split('AFTER')[0]}"))
                            conn.commit()
                            print(f"✅ Added missing column '{col_name}' to expenses table")
                        except Exception as col_err:
                            print(f"Column '{col_name}' check/add notice: {col_err}")
    except Exception as e:
        print(f"Error in ensure_expense_schema: {e}")
