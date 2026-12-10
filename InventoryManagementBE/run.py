# run.py
from app import create_app, db
from app.models.delivery_order import ensure_delivery_order_schema
from app.models.attendance import ensure_attendance_schema
from app.models.employee import ensure_employee_schema
from app.models.salary import ensure_salary_schema
from app.models.billing import ensure_billing_schema
from app.models.supplier import ensure_supplier_schema
from app.models.expense import ensure_expense_schema
from app.models.quotation import ensure_quotation_schema
from app.models.expense_claim import ensure_expense_claim_schema
from app.models.staff_appraisal import ensure_appraisal_schema
from app.models.purchase_bill import ensure_purchase_bill_schema
from app.models.gst_return import ensure_gst_setting_schema
from app.models.schema_widener import ensure_widened_schemas

app = create_app()

if __name__ == '__main__':
    with app.app_context():
        db.create_all()
        ensure_delivery_order_schema(db.engine)
        ensure_attendance_schema(db.engine)
        ensure_employee_schema(db.engine)
        ensure_salary_schema(db.engine)
        ensure_billing_schema(db.engine)
        ensure_supplier_schema(db.engine)
        ensure_expense_schema(db.engine)
        ensure_quotation_schema(db.engine)
        ensure_expense_claim_schema(db.engine)
        ensure_appraisal_schema(db.engine)
        ensure_purchase_bill_schema(db.engine)
        ensure_gst_setting_schema(db.engine)
        ensure_widened_schemas(db.engine)
    app.run(debug=True, host="127.0.0.1", port=5000, use_reloader=False)
