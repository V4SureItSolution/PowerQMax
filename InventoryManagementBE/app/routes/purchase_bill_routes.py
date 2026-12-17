from flask import Blueprint, request, jsonify
from flask_cors import CORS
from app.models.purchase_bill import PurchaseBill, TAX_CODES, ensure_purchase_bill_schema
from app import db
from datetime import datetime
import json

purchase_bill_bp = Blueprint('purchase_bill_bp', __name__)
CORS(purchase_bill_bp, supports_credentials=True)


def _ensure_pb_ready():
    """Ensure purchase_bills table exists even if DB was initialized prior to schema update."""
    try:
        ensure_purchase_bill_schema(db.engine)
    except Exception:
        pass


def _period_sort_key(period):
    p = (period or '').strip()
    for fmt in ('%b %Y', '%B %Y', '%b-%Y', '%B-%Y', '%Y-%m', '%m/%Y'):
        try:
            return (1, datetime.strptime(p, fmt))
        except Exception:
            continue
    return (0, datetime.min)


def _derive_period_label(bill_date, explicit_period=None):
    """Return explicit period label or derive 'Mon YYYY' from bill_date."""
    p = (explicit_period or '').strip()
    if p:
        return p
    if bill_date:
        return bill_date.strftime('%b %Y')
    return datetime.now().strftime('%b %Y')


def _parse_bill_date(raw_date):
    if not raw_date:
        return None
    try:
        return datetime.strptime(str(raw_date)[:10], '%Y-%m-%d').date()
    except Exception:
        return None


def _has_bill_data(r):
    """Return True if the purchase bill row has any user-entered data."""
    return bool(
        r.bill_date
        or (r.supplier and r.supplier.strip())
        or (r.supplier_gst_no and r.supplier_gst_no.strip())
        or (r.bill_no and r.bill_no.strip())
        or (r.project_subtitle and r.project_subtitle.strip())
        or (r.description and r.description.strip())
        or (r.sections_json and r.sections_json.strip() and r.sections_json.strip() != '[]')
        or (r.tax_code and r.tax_code.strip())
        or (r.amount_excl_gst and float(r.amount_excl_gst) != 0)
        or (r.gst_paid and float(r.gst_paid) != 0)
    )


def _normalize_sections(raw_sections):
    """Normalize Material List sections/items and compute total & item count."""
    if not raw_sections:
        return None, 0.0, 0
    if isinstance(raw_sections, str):
        try:
            raw_sections = json.loads(raw_sections)
        except Exception:
            return None, 0.0, 0
    if not isinstance(raw_sections, list):
        return None, 0.0, 0

    norm_sections = []
    grand_total = 0.0
    total_items = 0
    for s_idx, sec in enumerate(raw_sections):
        if not isinstance(sec, dict):
            continue
        code = (sec.get('code') or chr(65 + (s_idx % 26))).strip()
        title = (sec.get('title') or '').strip()
        summary_label = (sec.get('summaryLabel') or '').strip()
        raw_items = sec.get('items') if isinstance(sec.get('items'), list) else []
        norm_items = []
        sec_subtotal = 0.0
        for it in raw_items:
            if not isinstance(it, dict):
                continue
            desc = (it.get('description') or '').strip()
            qty = float(it.get('qty') or 0)
            unit = (it.get('unit') or 'pcs').strip()
            unit_price = float(it.get('unitPrice') or 0)
            amt = round(qty * unit_price, 2)
            if not desc and qty == 0 and unit_price == 0:
                continue
            sec_subtotal += amt
            total_items += 1
            norm_items.append({
                'description': desc,
                'qty': qty,
                'unit': unit,
                'unitPrice': unit_price,
                'amount': amt,
            })
        sec_subtotal = round(sec_subtotal, 2)
        grand_total += sec_subtotal
        if title or norm_items:
            norm_sections.append({
                'code': code,
                'title': title,
                'summaryLabel': summary_label,
                'subtotal': sec_subtotal,
                'items': norm_items,
            })

    if not norm_sections:
        return None, 0.0, 0
    return json.dumps(norm_sections), round(grand_total, 2), total_items


def _ensure_initial_row(period_label):
    """Auto-create row 1 for a period if no rows exist yet."""
    exists = PurchaseBill.query.filter_by(period_label=period_label).first()
    if not exists:
        db.session.add(PurchaseBill(row_no=1, period_label=period_label))
        db.session.commit()


# GET structured purchase bills list (software UI)
@purchase_bill_bp.route('/purchase-bills/list', methods=['GET'])
def list_bills():
    try:
        _ensure_pb_ready()
        period = (request.args.get('period') or '').strip()
        tax_code = (request.args.get('tax_code') or '').strip().upper()
        search = (request.args.get('search') or '').strip().lower()
        supplier_filter = (request.args.get('supplier') or '').strip().lower()
        status_filter = (request.args.get('status') or '').strip().lower()
        date_from = _parse_bill_date(request.args.get('date_from'))
        date_to = _parse_bill_date(request.args.get('date_to'))

        q = PurchaseBill.query
        if period and period.lower() != 'all':
            q = q.filter(PurchaseBill.period_label == period)
        if tax_code and tax_code != 'ALL':
            q = q.filter(PurchaseBill.tax_code == tax_code)
        if date_from:
            q = q.filter(PurchaseBill.bill_date >= date_from)
        if date_to:
            q = q.filter(PurchaseBill.bill_date <= date_to)

        all_rows = q.order_by(PurchaseBill.bill_date.desc(), PurchaseBill.id.desc()).all()
        bills = [r.to_dict() for r in all_rows if _has_bill_data(r)]

        if supplier_filter and supplier_filter != 'all':
            bills = [
                b for b in bills
                if (b.get('supplier') or '').strip().lower() == supplier_filter
            ]

        if status_filter and status_filter != 'all':
            bills = [
                b for b in bills
                if (b.get('poStatus') or 'issued').strip().lower() == status_filter
            ]

        if search:
            bills = [
                b for b in bills
                if search in (b.get('billNo') or '').lower()
                or search in (b.get('supplier') or '').lower()
                or search in (b.get('attn') or '').lower()
                or search in (b.get('supplierGstNo') or '').lower()
                or search in (b.get('description') or '').lower()
                or search in (b.get('projectSubtitle') or '').lower()
                or search in (b.get('periodLabel') or '').lower()
            ]

        period_rows = db.session.query(PurchaseBill.period_label).filter(PurchaseBill.period_label.isnot(None)).distinct().all()
        periods = sorted({p[0] for p in period_rows if p[0]}, key=_period_sort_key, reverse=True)

        stats = {
            'count': len(bills),
            'amountExclGst': round(sum(float(b.get('amountExclGst') or 0) for b in bills), 2),
            'gstPaid': round(sum(float(b.get('gstPaid') or 0) for b in bills), 2),
            'gstClaimable': round(sum(float(b.get('gstClaimable') or 0) for b in bills), 2),
            'total': round(sum(float(b.get('total') or 0) for b in bills), 2),
        }
        return jsonify({
            'success': True,
            'bills': bills,
            'periods': periods,
            'stats': stats,
        }), 200
    except Exception as e:
        return jsonify({'success': False, 'error': str(e)}), 500


# POST create a new purchase bill directly
@purchase_bill_bp.route('/purchase-bills', methods=['POST'])
def create_bill():
    try:
        _ensure_pb_ready()
        d = request.get_json() or {}
        bill_date = _parse_bill_date(d.get('billDate'))
        delivery_date = _parse_bill_date(d.get('deliveryDate'))
        period_label = _derive_period_label(bill_date, d.get('periodLabel'))

        last_row = PurchaseBill.query.filter_by(period_label=period_label).order_by(PurchaseBill.row_no.desc()).first()
        next_row_no = (last_row.row_no + 1) if last_row else 1

        sections_json, sec_total, _ = _normalize_sections(d.get('sections'))
        excl_val = float(d.get('amountExclGst') or 0)
        if sections_json and excl_val == 0:
            excl_val = sec_total

        desc_text = (d.get('description') or '').strip()
        if not desc_text and (d.get('projectSubtitle') or '').strip():
            desc_text = (d.get('projectSubtitle') or '').strip()

        row = PurchaseBill(
            row_no=next_row_no,
            bill_date=bill_date,
            supplier=(d.get('supplier') or '').strip(),
            supplier_id=int(d['supplierId']) if d.get('supplierId') not in (None, '') else None,
            attn=(d.get('attn') or '').strip(),
            supplier_phone=(d.get('supplierPhone') or '').strip(),
            supplier_email=(d.get('supplierEmail') or '').strip(),
            supplier_address=(d.get('supplierAddress') or '').strip(),
            supplier_gst_no=(d.get('supplierGstNo') or '').strip(),
            bill_no=(d.get('billNo') or '').strip(),
            delivery_date=delivery_date,
            deliver_to=(d.get('deliverTo') or '').strip(),
            your_quote_ref=(d.get('yourQuoteRef') or '').strip(),
            po_status=(d.get('poStatus') or 'issued').strip().lower(),
            title='PURCHASE ORDER',
            project_subtitle=(d.get('projectSubtitle') or '').strip(),
            description=desc_text,
            sections_json=sections_json,
            notes=(d.get('notes') or '').strip(),
            tax_code=(d.get('taxCode') or 'TX').strip().upper(),
            amount_excl_gst=excl_val,
            gst_paid=float(d.get('gstPaid') or 0),
            period_label=period_label,
        )
        row.calc()
        db.session.add(row)
        db.session.commit()
        return jsonify({'success': True, 'row': row.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500


# DELETE a single purchase bill
@purchase_bill_bp.route('/purchase-bills/<int:rid>', methods=['DELETE'])
def delete_bill(rid):
    try:
        row = PurchaseBill.query.get_or_404(rid)
        db.session.delete(row)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Purchase bill deleted'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'success': False, 'error': str(e)}), 500


# GET rows for a period (filled rows + 1 blank entry row)
@purchase_bill_bp.route('/purchase-bills', methods=['GET'])
def get_bills():
    try:
        _ensure_pb_ready()
        period = request.args.get('period', '')
        if not period:
            # Return distinct periods list
            periods = db.session.query(PurchaseBill.period_label)\
                          .distinct().order_by(PurchaseBill.period_label.desc()).all()
            return jsonify([p[0] for p in periods if p[0]]), 200

        _ensure_initial_row(period)
        all_rows = PurchaseBill.query.filter_by(period_label=period)\
                       .order_by(PurchaseBill.row_no).all()

        # Find the last row that has data, and include at most one blank row after it
        last_filled_idx = -1
        for idx, r in enumerate(all_rows):
            if _has_bill_data(r):
                last_filled_idx = idx

        visible_rows = all_rows[:last_filled_idx + 2] if last_filled_idx >= 0 else all_rows[:1]
        return jsonify([r.to_dict() for r in visible_rows]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# CREATE a new period (starts with 1 row)
@purchase_bill_bp.route('/purchase-bills/period', methods=['POST'])
def create_period():
    try:
        d = request.get_json()
        period = (d.get('period') or '').strip()
        if not period:
            return jsonify({'error': 'period is required'}), 400
        exists = PurchaseBill.query.filter_by(period_label=period).first()
        if exists:
            return jsonify({'error': 'Period already exists'}), 400
        _ensure_initial_row(period)
        return jsonify({'success': True, 'period': period}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ADD a new row to a period (only when user clicks Add Bill Row)
@purchase_bill_bp.route('/purchase-bills/row', methods=['POST'])
def add_bill_row():
    try:
        d = request.get_json() or {}
        period = (d.get('period') or '').strip()
        if not period:
            return jsonify({'error': 'period is required'}), 400

        rows = PurchaseBill.query.filter_by(period_label=period)\
                   .order_by(PurchaseBill.row_no).all()

        next_row_no = (rows[-1].row_no + 1) if rows else 1
        new_row = PurchaseBill(row_no=next_row_no, period_label=period)
        db.session.add(new_row)
        db.session.commit()
        return jsonify({'success': True, 'row': new_row.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# UPDATE a single row
@purchase_bill_bp.route('/purchase-bills/<int:rid>', methods=['PUT'])
def update_bill(rid):
    try:
        row = PurchaseBill.query.get_or_404(rid)
        d = request.get_json() or {}
        if 'billDate' in d:
            row.bill_date = _parse_bill_date(d['billDate'])
        if 'periodLabel' in d and (d['periodLabel'] or '').strip():
            row.period_label = d['periodLabel'].strip()
        elif row.bill_date and not row.period_label:
            row.period_label = row.bill_date.strftime('%b %Y')
        elif 'billDate' in d and row.bill_date and 'periodLabel' not in d:
            row.period_label = row.bill_date.strftime('%b %Y')
        if 'supplier'        in d: row.supplier         = (d['supplier'] or '').strip()
        if 'supplierId'      in d: row.supplier_id      = int(d['supplierId']) if d['supplierId'] not in (None, '') else None
        if 'attn'            in d: row.attn             = (d['attn'] or '').strip()
        if 'supplierPhone'   in d: row.supplier_phone   = (d['supplierPhone'] or '').strip()
        if 'supplierEmail'   in d: row.supplier_email   = (d['supplierEmail'] or '').strip()
        if 'supplierAddress' in d: row.supplier_address = (d['supplierAddress'] or '').strip()
        if 'supplierGstNo'   in d: row.supplier_gst_no  = (d['supplierGstNo'] or '').strip()
        if 'billNo'          in d: row.bill_no          = (d['billNo'] or '').strip()
        if 'deliveryDate'    in d: row.delivery_date    = _parse_bill_date(d['deliveryDate'])
        if 'deliverTo'       in d: row.deliver_to       = (d['deliverTo'] or '').strip()
        if 'yourQuoteRef'    in d: row.your_quote_ref   = (d['yourQuoteRef'] or '').strip()
        if 'poStatus'        in d: row.po_status        = (d['poStatus'] or 'issued').strip().lower()
        row.title = 'PURCHASE ORDER'
        if 'projectSubtitle' in d: row.project_subtitle = (d['projectSubtitle'] or '').strip()
        if 'description'     in d: row.description      = d['description']
        if 'notes'           in d: row.notes            = (d['notes'] or '').strip()
        if 'sections' in d:
            sections_json, sec_total, _ = _normalize_sections(d.get('sections'))
            row.sections_json = sections_json
            if sections_json and 'amountExclGst' not in d:
                row.amount_excl_gst = sec_total
        if 'taxCode'         in d: row.tax_code         = (d['taxCode'] or '').strip().upper()
        if 'amountExclGst'   in d: row.amount_excl_gst  = float(d['amountExclGst'] or 0)
        if 'gstPaid'         in d: row.gst_paid         = float(d['gstPaid'] or 0)
        row.calc()
        db.session.commit()
        return jsonify({'success': True, 'row': row.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# DELETE a period (all 40 rows)
@purchase_bill_bp.route('/purchase-bills/period/<string:period>', methods=['DELETE'])
def delete_period(period):
    try:
        PurchaseBill.query.filter_by(period_label=period).delete()
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# GET tax codes list
@purchase_bill_bp.route('/purchase-bills/tax-codes', methods=['GET'])
def get_tax_codes():
    return jsonify(TAX_CODES), 200
