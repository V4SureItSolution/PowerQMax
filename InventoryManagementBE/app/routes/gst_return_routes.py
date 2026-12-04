from flask import Blueprint, request, jsonify
from app import db
from app.models.invoice import Invoice
from app.models.purchase_bill import PurchaseBill
from app.models.gst_return import GSTSetting
from datetime import datetime

gst_return_bp = Blueprint('gst_return_bp', __name__)


def _get_gst_rate():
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


# ── GET available periods (union of invoice months + purchase bill periods) ───
@gst_return_bp.route('/gst/periods', methods=['GET'])
def get_periods():
    try:
        # Invoice months (paid invoices only)
        inv_dates = db.session.query(Invoice.invoice_date)\
                       .filter(Invoice.invoice_date.isnot(None))\
                       .filter(Invoice.status != 'cancelled')\
                       .filter(db.func.lower(Invoice.payment_status) == 'paid').all()
        inv_periods = set()
        for (d,) in inv_dates:
            if d:
                inv_periods.add(d.strftime('%b %Y'))

        # Purchase bill periods
        pb_periods = db.session.query(PurchaseBill.period_label)\
                        .filter(PurchaseBill.period_label.isnot(None))\
                        .distinct().all()
        pb_set = {p[0] for p in pb_periods if p[0]}

        # Always include current month so the dropdown is never empty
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
        period = request.args.get('period', '')
        gst_rate = _get_gst_rate()
        date_from, date_to = _parse_period(period)

        q = Invoice.query.filter(
            Invoice.status != 'cancelled',
            db.func.lower(Invoice.payment_status) == 'paid'
        )
        if date_from and date_to:
            q = q.filter(Invoice.invoice_date >= date_from,
                         Invoice.invoice_date <= date_to)
        invoices = q.order_by(Invoice.invoice_date.asc()).all()

        rows = []
        for inv in invoices:
            # subtotal = amount excl GST, igst_total = GST collected
            excl = float(inv.subtotal or 0) - float(inv.discount or 0)
            gst  = float(inv.igst_total or 0) + float(inv.cgst_total or 0) + float(inv.sgst_total or 0)
            total = float(inv.total or 0)

            # Determine tax code: if GST > 0 → SR, else ZR
            if gst > 0:
                tax_code = 'SR'
            else:
                tax_code = 'ZR'

            rows.append({
                'invoiceDate': inv.invoice_date.isoformat() if inv.invoice_date else None,
                'invoiceNo':   inv.invoice_number,
                'customer':    inv.customer_name,
                'project':     inv.your_po_no or '',
                'taxCode':     tax_code,
                'amountExclGst': round(excl, 2),
                'gst':           round(gst, 2),
                'total':         round(total, 2),
            })

        return jsonify({'rows': rows, 'gstRate': gst_rate}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET Purchase Register (Input Tax) for a period ───────────────────────────
@gst_return_bp.route('/gst/purchase-register', methods=['GET'])
def purchase_register():
    try:
        period = request.args.get('period', '')
        rows = PurchaseBill.query.filter_by(period_label=period)\
                   .order_by(PurchaseBill.row_no).all()
        # Only return rows that have data
        data = [r.to_dict() for r in rows
                if r.bill_no or r.supplier or (r.amount_excl_gst or 0) != 0]
        return jsonify({'rows': data}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET F5 Summary for a period ───────────────────────────────────────────────
@gst_return_bp.route('/gst/f5-summary', methods=['GET'])
def f5_summary():
    try:
        period = request.args.get('period', '')
        gst_rate = _get_gst_rate()
        date_from, date_to = _parse_period(period)

        # ── OUTPUT TAX (Sales) ──
        q = Invoice.query.filter(
            Invoice.status != 'cancelled',
            db.func.lower(Invoice.payment_status) == 'paid'
        )
        if date_from and date_to:
            q = q.filter(Invoice.invoice_date >= date_from,
                         Invoice.invoice_date <= date_to)
        invoices = q.all()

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
        pb_rows = PurchaseBill.query.filter_by(period_label=period).all()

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
