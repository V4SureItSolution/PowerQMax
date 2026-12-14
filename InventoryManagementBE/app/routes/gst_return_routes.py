from flask import Blueprint, request, jsonify
from flask_cors import CORS
from app import db
from app.models.invoice import Invoice, ensure_invoice_schema
from app.models.purchase_bill import PurchaseBill, ensure_purchase_bill_schema
from app.models.company_purchase_bill import CompanyPurchaseBill, ensure_company_purchase_bill_schema
from app.models.gst_return import GSTSetting, ensure_gst_setting_schema
from datetime import datetime

gst_return_bp = Blueprint('gst_return_bp', __name__)
CORS(gst_return_bp, supports_credentials=True)


def _ensure_gst_tables():
    """Ensure gst_settings, purchase_bills, and invoice columns exist before querying."""
    try:
        ensure_gst_setting_schema(db.engine)
        ensure_purchase_bill_schema(db.engine)
        ensure_company_purchase_bill_schema(db.engine)
        ensure_invoice_schema(db.engine)
    except Exception:
        pass


def _get_gst_settings():
    _ensure_gst_tables()
    s = GSTSetting.query.first()
    if not s:
        return 9.0, True
    reg = True if s.gst_registered is None else bool(s.gst_registered)
    rate = float(s.gst_rate if s.gst_rate is not None else 9.0)
    return rate, reg


def _get_gst_rate():
    return _get_gst_settings()[0]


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


# ── GET GST rate & registration status ────────────────────────────────────────
@gst_return_bp.route('/gst/rate', methods=['GET'])
def get_rate():
    rate, registered = _get_gst_settings()
    return jsonify({'gstRate': rate, 'gstRegistered': registered}), 200


# ── UPDATE GST rate & registration status ─────────────────────────────────────
@gst_return_bp.route('/gst/rate', methods=['PUT'])
def update_rate():
    try:
        _ensure_gst_tables()
        d = request.get_json() or {}
        s = GSTSetting.query.first()
        if not s:
            s = GSTSetting(gst_rate=9.0, gst_registered=True)
            db.session.add(s)
        if 'gstRate' in d and d.get('gstRate') is not None:
            rate = float(d.get('gstRate'))
            if rate < 0 or rate > 100:
                return jsonify({'error': 'GST rate must be between 0 and 100'}), 400
            s.gst_rate = rate
        if 'gstRegistered' in d and d.get('gstRegistered') is not None:
            s.gst_registered = bool(d.get('gstRegistered'))
        db.session.commit()
        return jsonify({
            'success': True,
            'gstRate': float(s.gst_rate if s.gst_rate is not None else 9.0),
            'gstRegistered': True if s.gst_registered is None else bool(s.gst_registered),
        }), 200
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
        cb_periods = db.session.query(CompanyPurchaseBill.period_label)\
                        .filter(CompanyPurchaseBill.period_label.isnot(None))\
                        .distinct().all()
        pb_set = {p[0] for p in pb_periods if p[0]} | {p[0] for p in cb_periods if p[0]}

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
        gst_rate, gst_registered = _get_gst_settings()
        invoices = _filter_paid_invoices(period)

        rows = []
        for inv in invoices:
            excl = float(inv.subtotal or 0) - float(inv.discount or 0)
            gst  = float(inv.igst_total or 0) + float(inv.cgst_total or 0) + float(inv.sgst_total or 0)
            total = float(inv.total or 0)
            tax_code = 'SR' if gst > 0 else 'ZR'
            paid_dt = _effective_invoice_date(inv)
            inv_rate = 0.0
            if inv.items:
                rates = [float(it.gst_rate or 0) for it in inv.items if (it.gst_rate or 0) > 0]
                if rates:
                    inv_rate = rates[0]
            elif excl > 0 and gst > 0:
                inv_rate = round((gst / excl) * 100, 2)

            rows.append({
                'id':            inv.id,
                'invoiceDate':   inv.invoice_date.isoformat() if inv.invoice_date else None,
                'paymentDate':   paid_dt.isoformat() if paid_dt else None,
                'invoiceNo':     inv.invoice_number,
                'customer':      inv.customer_name,
                'project':       inv.your_po_no or '',
                'paymentMethod': inv.payment_method or 'cash',
                'taxCode':       tax_code,
                'gstRate':       inv_rate,
                'amountExclGst': round(excl, 2),
                'gst':           round(gst, 2),
                'total':         round(total, 2),
            })

        return jsonify({'rows': rows, 'gstRate': gst_rate, 'gstRegistered': gst_registered}), 200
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
        cq = CompanyPurchaseBill.query
        if period and period.lower() != 'all':
            q = q.filter_by(period_label=period)
            cq = cq.filter_by(period_label=period)

        rows = q.order_by(PurchaseBill.bill_date.desc(), PurchaseBill.row_no).all()
        data = []
        for r in rows:
            if r.bill_no or r.supplier or (r.amount_excl_gst or 0) != 0 or (r.gst_paid or 0) != 0:
                d = r.to_dict()
                d['source'] = 'purchase_order'
                data.append(d)

        cb_rows = cq.order_by(CompanyPurchaseBill.bill_date.desc(), CompanyPurchaseBill.id.desc()).all()
        for r in cb_rows:
            data.append(r.to_dict())

        data.sort(key=lambda item: item.get('billDate') or '', reverse=True)
        return jsonify({'rows': data}), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET F5 Summary for a period ───────────────────────────────────────────────
@gst_return_bp.route('/gst/f5-summary', methods=['GET'])
def f5_summary():
    try:
        _ensure_gst_tables()
        period = (request.args.get('period') or 'All').strip()
        gst_rate, gst_registered = _get_gst_settings()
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

        # ── INPUT TAX (Purchase Orders + Company Purchase Bills) ──
        pb_q = PurchaseBill.query
        cb_q = CompanyPurchaseBill.query
        if period and period.lower() != 'all':
            pb_q = pb_q.filter_by(period_label=period)
            cb_q = cb_q.filter_by(period_label=period)
        pb_rows = pb_q.all()
        cb_rows = cb_q.all()

        taxable_purchases = 0.0    # Box 5
        input_tax = 0.0            # Box 7

        for r in pb_rows:
            if (r.amount_excl_gst or 0) != 0 or (r.gst_paid or 0) != 0:
                taxable_purchases += float(r.amount_excl_gst or 0)
                input_tax += float(r.gst_claimable or 0)

        for r in cb_rows:
            taxable_purchases += float(r.amount_excl_gst or 0)
            input_tax += float(r.gst_claimable or 0)

        net_gst = round(output_tax - input_tax, 2)

        return jsonify({
            'period': period,
            'gstRate': gst_rate,
            'gstRegistered': gst_registered,
            'paidInvoiceCount': len(invoices),
            'purchaseBillCount': (
                sum(1 for r in pb_rows if (r.amount_excl_gst or 0) != 0 or (r.gst_paid or 0) != 0 or r.bill_no or r.supplier)
                + len(cb_rows)
            ),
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


def _apply_rate_to_invoice(inv, target_rate):
    """Apply additive GST rate (%) across an invoice and recalculate totals."""
    rate = max(0.0, float(target_rate or 0.0))
    is_inter = float(inv.igst_total or 0) > 0
    if inv.items:
        for item in inv.items:
            item.gst_rate = rate
            item.calculate_totals(is_inter)
        inv.calculate_totals()
    else:
        excl = max(0.0, float(inv.subtotal or 0) - float(inv.discount or 0))
        gst_amt = round(excl * (rate / 100.0), 2)
        if is_inter:
            inv.igst_total = gst_amt
            inv.cgst_total = 0.0
            inv.sgst_total = 0.0
        else:
            half = round(gst_amt / 2.0, 2)
            inv.cgst_total = half
            inv.sgst_total = round(gst_amt - half, 2)
            inv.igst_total = 0.0
        inv.total = round(excl + gst_amt, 2)


# ── EDIT Invoice Tax Code / GST Rate directly from GST Submission ─────────────
@gst_return_bp.route('/gst/invoice/<int:inv_id>', methods=['PUT'])
def update_invoice_gst(inv_id):
    try:
        _ensure_gst_tables()
        inv = Invoice.query.get_or_404(inv_id)
        d = request.get_json() or {}
        tax_code = (d.get('taxCode') or 'SR').strip().upper()
        default_rate = _get_gst_rate()
        if tax_code == 'ZR':
            target_rate = 0.0
        else:
            target_rate = float(d.get('gstRate') if d.get('gstRate') is not None else default_rate)
            if target_rate < 0 or target_rate > 100:
                return jsonify({'error': 'GST rate must be between 0 and 100'}), 400

        _apply_rate_to_invoice(inv, target_rate)
        db.session.commit()
        return jsonify({'success': True, 'gstRate': target_rate, 'taxCode': 'SR' if target_rate > 0 else 'ZR'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── EDIT Purchase Bill GST / Tax Code directly from GST Submission ────────────
@gst_return_bp.route('/gst/purchase-bill/<int:bill_id>', methods=['PUT'])
def update_purchase_bill_gst(bill_id):
    try:
        _ensure_gst_tables()
        d = request.get_json() or {}
        source = (d.get('source') or '').strip().lower()
        if source == 'company_bill':
            bill = CompanyPurchaseBill.query.get_or_404(bill_id)
        else:
            bill = PurchaseBill.query.get_or_404(bill_id)
        if 'taxCode' in d:
            bill.tax_code = (d.get('taxCode') or '').strip().upper()
        if 'amountExclGst' in d and d.get('amountExclGst') is not None:
            bill.amount_excl_gst = float(d.get('amountExclGst') or 0)
        if 'gstPaid' in d and d.get('gstPaid') is not None:
            bill.gst_paid = float(d.get('gstPaid') or 0)
        elif d.get('autoCalc'):
            rate = _get_gst_rate()
            if (bill.tax_code or '') in {'TX', 'IM', 'BL'}:
                bill.gst_paid = round((float(bill.amount_excl_gst or 0) * rate) / 100.0, 2)
            else:
                bill.gst_paid = 0.0
        bill.calc()
        db.session.commit()
        res_row = bill.to_dict()
        if source != 'company_bill':
            res_row['source'] = 'purchase_order'
        return jsonify({'success': True, 'row': res_row}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── RECALCULATE Existing Bills / Invoices using current GST settings ──────────
@gst_return_bp.route('/gst/recalculate', methods=['POST'])
def recalculate_existing_bills():
    try:
        rate, registered = _get_gst_settings()
        d = request.get_json() or {}
        period = (d.get('period') or 'All').strip()
        target = (d.get('target') or 'all').strip().lower()
        include_unpaid = bool(d.get('includeUnpaid', True))

        updated_bills = 0
        updated_invoices = 0

        if target in ('all', 'purchases'):
            pb_q = PurchaseBill.query
            cb_q = CompanyPurchaseBill.query
            if period and period.lower() != 'all':
                pb_q = pb_q.filter_by(period_label=period)
                cb_q = cb_q.filter_by(period_label=period)
            for b in pb_q.all():
                has_data = bool(b.bill_no or b.supplier or (b.amount_excl_gst or 0) != 0 or (b.gst_paid or 0) != 0)
                if not has_data:
                    continue
                code = (b.tax_code or 'TX').strip().upper()
                b.tax_code = code
                excl = float(b.amount_excl_gst or 0)
                if code in {'TX', 'IM', 'BL'}:
                    b.gst_paid = round((excl * rate) / 100.0, 2)
                else:
                    b.gst_paid = 0.0
                b.calc()
                updated_bills += 1
            for b in cb_q.all():
                code = (b.tax_code or 'TX').strip().upper()
                b.tax_code = code
                excl = float(b.amount_excl_gst or 0)
                if code in {'TX', 'IM', 'BL'}:
                    b.gst_paid = round((excl * rate) / 100.0, 2)
                else:
                    b.gst_paid = 0.0
                b.calc()
                updated_bills += 1

        if target in ('all', 'invoices'):
            if include_unpaid:
                inv_q = Invoice.query.filter(Invoice.status != 'cancelled').all()
                if period and period.lower() != 'all':
                    d_from, d_to = _parse_period(period)
                    if d_from and d_to:
                        inv_q = [
                            inv for inv in inv_q
                            if (_effective_invoice_date(inv) and d_from <= _effective_invoice_date(inv) <= d_to)
                        ]
            else:
                inv_q = _filter_paid_invoices(period)

            inv_rate = rate if registered else 0.0
            for inv in inv_q:
                _apply_rate_to_invoice(inv, inv_rate)
                updated_invoices += 1

        db.session.commit()
        return jsonify({
            'success': True,
            'gstRate': rate,
            'gstRegistered': registered,
            'updatedBills': updated_bills,
            'updatedInvoices': updated_invoices,
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500
