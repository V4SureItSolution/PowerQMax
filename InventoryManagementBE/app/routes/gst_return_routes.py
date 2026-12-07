from flask import Blueprint, request, jsonify
from flask_cors import CORS
from app import db
from app.models.invoice import Invoice, ensure_invoice_schema
from app.models.purchase_bill import PurchaseBill, ensure_purchase_bill_schema
from app.models.gst_return import GSTSetting, ensure_gst_setting_schema
from datetime import datetime

gst_return_bp = Blueprint('gst_return_bp', __name__)
CORS(gst_return_bp, supports_credentials=True)


def _ensure_gst_tables():
    """Ensure gst_settings, purchase_bills, and invoice columns exist before querying."""
    try:
        ensure_gst_setting_schema(db.engine)
        ensure_purchase_bill_schema(db.engine)
        ensure_invoice_schema(db.engine)
    except Exception:
        pass


def _get_gst_rate():
    _ensure_gst_tables()
    s = GSTSetting.query.first()
    return s.gst_rate if s else 9.0


def _parse_period(period):
    """Convert 'Jan 2025' (or 'January 2025', '2025-01', etc.) → (date_from, date_to)."""
    if not period:
        return None, None
    p = period.strip()
    import calendar
    from datetime import date
    for fmt in ('%b %Y', '%B %Y', '%b-%Y', '%B-%Y', '%Y-%m', '%m/%Y'):
        try:
            dt = datetime.strptime(p, fmt)
            last_day = calendar.monthrange(dt.year, dt.month)[1]
            return date(dt.year, dt.month, 1), date(dt.year, dt.month, last_day)
        except Exception:
            continue
    return None, None


def _period_sort_key(period):
    """Safe sort key for period strings without raising ValueError."""
    p = (period or '').strip()
    for fmt in ('%b %Y', '%B %Y', '%b-%Y', '%B-%Y', '%Y-%m', '%m/%Y'):
        try:
            return (1, datetime.strptime(p, fmt))
        except Exception:
            continue
    return (0, datetime.min)


# ── GET GST rate ──────────────────────────────────────────────────────────────
@gst_return_bp.route('/gst/rate', methods=['GET'])
def get_rate():
    return jsonify({'gstRate': _get_gst_rate()}), 200


# ── UPDATE GST rate ───────────────────────────────────────────────────────────
@gst_return_bp.route('/gst/rate', methods=['PUT'])
def update_rate():
    try:
        d = request.get_json()
        rate = float(d.get('gstRate', 9.0))
        s = GSTSetting.query.first()
        if s:
            s.gst_rate = rate
        else:
            db.session.add(GSTSetting(gst_rate=rate))
        db.session.commit()
        return jsonify({'success': True, 'gstRate': rate}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


def _effective_invoice_date(inv):
    """Use payment_date (date paid) when available, otherwise invoice_date."""
    if getattr(inv, 'payment_date', None):
        return inv.payment_date.date() if isinstance(inv.payment_date, datetime) else inv.payment_date
    return getattr(inv, 'invoice_date', None)


def _filter_paid_invoices(period):
    """Return paid non-cancelled invoices matching period ('All' returns all paid invoices)."""
    all_paid = Invoice.query.filter(
        Invoice.status != 'cancelled',
        db.func.lower(Invoice.payment_status) == 'paid'
    ).all()
    if not period or period.strip().lower() == 'all':
        return sorted(all_paid, key=lambda i: _effective_invoice_date(i) or datetime.min.date(), reverse=True)

    date_from, date_to = _parse_period(period)
    if not date_from or not date_to:
        return all_paid

    matched = []
    for inv in all_paid:
        eff = _effective_invoice_date(inv)
        if eff and date_from <= eff <= date_to:
            matched.append(inv)
        elif inv.invoice_date and date_from <= inv.invoice_date <= date_to and not inv.payment_date:
            matched.append(inv)
    return sorted(matched, key=lambda i: _effective_invoice_date(i) or datetime.min.date())


# ── GET available periods (union of paid invoice months + purchase bill periods) ───
@gst_return_bp.route('/gst/periods', methods=['GET'])
def get_periods():
    try:
        _ensure_gst_tables()
        paid_invoices = Invoice.query.filter(
            Invoice.status != 'cancelled',
            db.func.lower(Invoice.payment_status) == 'paid'
        ).all()
        inv_periods = set()
        for inv in paid_invoices:
            eff = _effective_invoice_date(inv)
            if eff:
                inv_periods.add(eff.strftime('%b %Y'))

        pb_periods = db.session.query(PurchaseBill.period_label)\
                        .filter(PurchaseBill.period_label.isnot(None))\
                        .distinct().all()
        pb_set = {p[0] for p in pb_periods if p[0]}

        current_period = datetime.now().strftime('%b %Y')
        all_periods = sorted(
            inv_periods | pb_set | {current_period},
            key=_period_sort_key,
            reverse=True
        )
        return jsonify(all_periods), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET Sales Register (Output Tax) for a period ─────────────────────────────
@gst_return_bp.route('/gst/sales-register', methods=['GET'])
def sales_register():
    try:
        period = (request.args.get('period') or 'All').strip()
        gst_rate = _get_gst_rate()
        invoices = _filter_paid_invoices(period)

        rows = []
        for inv in invoices:
            excl = float(inv.subtotal or 0) - float(inv.discount or 0)
            gst  = float(inv.igst_total or 0) + float(inv.cgst_total or 0) + float(inv.sgst_total or 0)
            total = float(inv.total or 0)
            tax_code = 'SR' if gst > 0 else 'ZR'
            paid_dt = _effective_invoice_date(inv)

            rows.append({
                'id':            inv.id,
                'invoiceDate':   inv.invoice_date.isoformat() if inv.invoice_date else None,
                'paymentDate':   paid_dt.isoformat() if paid_dt else None,
                'invoiceNo':     inv.invoice_number,
                'customer':      inv.customer_name,
                'project':       inv.your_po_no or '',
                'paymentMethod': inv.payment_method or 'cash',
                'taxCode':       tax_code,
                'amountExclGst': round(excl, 2),
                'gst':           round(gst, 2),
                'total':         round(total, 2),
            })

        return jsonify({'rows': rows, 'gstRate': gst_rate}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET Unpaid Invoices waiting to enter GST Submission ─────────────────────
@gst_return_bp.route('/gst/unpaid-invoices', methods=['GET'])
def unpaid_invoices():
    try:
        _ensure_gst_tables()
        q = Invoice.query.filter(
            Invoice.status != 'cancelled',
            db.func.lower(db.func.coalesce(Invoice.payment_status, 'unpaid')) != 'paid'
        ).order_by(Invoice.invoice_date.desc(), Invoice.id.desc()).all()

        rows = []
        for inv in q:
            excl = float(inv.subtotal or 0) - float(inv.discount or 0)
            gst = float(inv.igst_total or 0) + float(inv.cgst_total or 0) + float(inv.sgst_total or 0)
            rows.append({
                'id':            inv.id,
                'invoiceNo':     inv.invoice_number,
                'invoiceDate':   inv.invoice_date.isoformat() if inv.invoice_date else None,
                'dueDate':       inv.due_date.isoformat() if inv.due_date else None,
                'customer':      inv.customer_name,
                'paymentStatus': inv.payment_status or 'unpaid',
                'amountExclGst': round(excl, 2),
                'gst':           round(gst, 2),
                'total':         round(float(inv.total or 0), 2),
            })
        return jsonify({'rows': rows, 'count': len(rows)}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET Purchase Register (Input Tax) for a period ───────────────────────────
@gst_return_bp.route('/gst/purchase-register', methods=['GET'])
def purchase_register():
    try:
        _ensure_gst_tables()
        period = (request.args.get('period') or 'All').strip()
        q = PurchaseBill.query
        if period and period.lower() != 'all':
            q = q.filter_by(period_label=period)
        rows = q.order_by(PurchaseBill.bill_date.desc(), PurchaseBill.row_no).all()
        data = [r.to_dict() for r in rows
                if r.bill_no or r.supplier or (r.amount_excl_gst or 0) != 0 or (r.gst_paid or 0) != 0]
        return jsonify({'rows': data}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET F5 Summary for a period ───────────────────────────────────────────────
@gst_return_bp.route('/gst/f5-summary', methods=['GET'])
def f5_summary():
    try:
        _ensure_gst_tables()
        period = (request.args.get('period') or 'All').strip()
        gst_rate = _get_gst_rate()
        invoices = _filter_paid_invoices(period)

        std_rated_supplies = 0.0   # Box 1
        zero_rated_supplies = 0.0  # Box 2
        exempt_supplies = 0.0      # Box 3
        output_tax = 0.0           # Box 6

        for inv in invoices:
            excl = float(inv.subtotal or 0) - float(inv.discount or 0)
            gst  = float(inv.igst_total or 0) + float(inv.cgst_total or 0) + float(inv.sgst_total or 0)
            if gst > 0:
                std_rated_supplies += excl
                output_tax += gst
            else:
                zero_rated_supplies += excl

        total_supplies = std_rated_supplies + zero_rated_supplies + exempt_supplies  # Box 4

        # ── INPUT TAX (Purchases) ──
        pb_q = PurchaseBill.query
        if period and period.lower() != 'all':
            pb_q = pb_q.filter_by(period_label=period)
        pb_rows = pb_q.all()

        taxable_purchases = 0.0    # Box 5
        input_tax = 0.0            # Box 7

        for r in pb_rows:
            if (r.amount_excl_gst or 0) != 0 or (r.gst_paid or 0) != 0:
                taxable_purchases += float(r.amount_excl_gst or 0)
                input_tax += float(r.gst_claimable or 0)

        net_gst = round(output_tax - input_tax, 2)

        return jsonify({
            'period': period,
            'gstRate': gst_rate,
            'paidInvoiceCount': len(invoices),
            'purchaseBillCount': sum(1 for r in pb_rows if (r.amount_excl_gst or 0) != 0 or (r.gst_paid or 0) != 0 or r.bill_no or r.supplier),
            # F5 boxes
            'box1_stdRatedSupplies':  round(std_rated_supplies, 2),
            'box2_zeroRatedSupplies': round(zero_rated_supplies, 2),
            'box3_exemptSupplies':    round(exempt_supplies, 2),
            'box4_totalSupplies':     round(total_supplies, 2),
            'box5_taxablePurchases':  round(taxable_purchases, 2),
            'box6_outputTax':         round(output_tax, 2),
            'box7_inputTax':          round(input_tax, 2),
            'box8_netGst':            net_gst,   # positive = payable, negative = refund
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500
