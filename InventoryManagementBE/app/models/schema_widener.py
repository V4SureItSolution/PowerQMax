"""Idempotent MySQL schema widening for item descriptions and names."""

from sqlalchemy import inspect, text
from sqlalchemy.sql.sqltypes import Text


# (table_name, column_name, target_kind, target_length, mysql_column_sql)
_WIDENING_SPECS = [
    ("quotation_items", "product_name", "text", None, "TEXT NOT NULL"),
    ("quotation_items", "product_model", "varchar", 255, "VARCHAR(255) NULL"),
    ("quotation_items", "unit", "varchar", 50, "VARCHAR(50) DEFAULT 'nos'"),
    ("quotations", "customer_name", "varchar", 255, "VARCHAR(255) NOT NULL"),
    ("quotations", "project", "varchar", 255, "VARCHAR(255) NULL"),
    ("invoice_items", "product_name", "text", None, "TEXT NOT NULL"),
    ("invoice_items", "product_model", "varchar", 255, "VARCHAR(255) DEFAULT ''"),
    ("invoice_items", "unit", "varchar", 50, "VARCHAR(50) DEFAULT 'nos'"),
    ("invoices", "customer_name", "varchar", 255, "VARCHAR(255) NOT NULL"),
    ("delivery_order_items", "product_name", "text", None, "TEXT NULL"),
    ("delivery_order_items", "product_model", "varchar", 255, "VARCHAR(255) DEFAULT ''"),
    ("delivery_order_items", "unit", "varchar", 50, "VARCHAR(50) DEFAULT 'nos'"),
    ("delivery_orders", "customer_name", "varchar", 255, "VARCHAR(255) NULL"),
    ("bill_items", "product_name", "text", None, "TEXT NOT NULL"),
    ("bill_items", "product_model", "varchar", 255, "VARCHAR(255) NULL"),
    ("service_bill_items", "service_name", "text", None, "TEXT NOT NULL"),
    ("products", "name", "varchar", 255, "VARCHAR(255) NOT NULL"),
    ("products", "model", "varchar", 255, "VARCHAR(255) NULL"),
    ("services", "name", "varchar", 255, "VARCHAR(255) NOT NULL"),
]


def _needs_widening(col_info, target_kind, target_length):
    """Return True if an inspected column is narrower than the target type."""
    col_type = col_info.get("type")
    if col_type is None:
        return False

    if target_kind == "text":
        return not isinstance(col_type, Text)

    current_len = getattr(col_type, "length", None)
    if isinstance(col_type, Text):
        return False
    if current_len is None:
        return False
    return current_len < target_length


def ensure_widened_schemas(engine=None):
    """Widen narrow VARCHAR columns on existing MySQL tables idempotently."""
    from app import db

    target_engine = engine or db.engine
    if "mysql" not in target_engine.dialect.name.lower():
        return

    try:
        inspector = inspect(target_engine)
        existing_tables = set(inspector.get_table_names())
        cols_by_table = {}

        with target_engine.connect() as conn:
            for table_name, col_name, target_kind, target_length, mysql_sql in _WIDENING_SPECS:
                if table_name not in existing_tables:
                    continue
                if table_name not in cols_by_table:
                    cols_by_table[table_name] = {
                        c["name"]: c for c in inspector.get_columns(table_name)
                    }
                col_info = cols_by_table[table_name].get(col_name)
                if not col_info or not _needs_widening(col_info, target_kind, target_length):
                    continue
                try:
                    conn.execute(
                        text(f"ALTER TABLE `{table_name}` MODIFY COLUMN `{col_name}` {mysql_sql}")
                    )
                    conn.commit()
                    print(f"Widened {table_name}.{col_name} -> {mysql_sql}")
                except Exception as col_err:
                    print(f"Could not widen {table_name}.{col_name}: {col_err}")
    except Exception as exc:
        print(f"Error in ensure_widened_schemas: {exc}")
