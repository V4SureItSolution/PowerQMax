from flask import Blueprint, request, jsonify
from app.models.purchase_bill import PurchaseBill, TAX_CODES
from app import db
from datetime import datetime

purchase_bill_bp = Blueprint('purchase_bill_bp', __name__)


def _has_bill_data(r):
    """Return True if the purchase bill row has any user-entered data."""
    return bool(
        r.bill_date
        or (r.supplier and r.supplier.strip())
        or (r.supplier_gst_no and r.supplier_gst_no.strip())
        or (r.bill_no and r.bill_no.strip())
        or (r.description and r.description.strip())
        or (r.tax_code and r.tax_code.strip())
        or (r.amount_excl_gst and float(r.amount_excl_gst) != 0)
        or (r.gst_paid and float(r.gst_paid) != 0)
    )


def _ensure_initial_row(period_label):
    """Auto-create row 1 for a period if no rows exist yet."""
    exists = PurchaseBill.query.filter_by(period_label=period_label).first()
    if not exists:
        db.session.add(PurchaseBill(row_no=1, period_label=period_label))
        db.session.commit()


# GET rows for a period (filled rows + 1 blank entry row)
@purchase_bill_bp.route('/purchase-bills', methods=['GET'])
def get_bills():
    try:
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


# ADD a new row to a period
@purchase_bill_bp.route('/purchase-bills/row', methods=['POST'])
def add_bill_row():
    try:
        d = request.get_json() or {}
        period = (d.get('period') or '').strip()
        if not period:
            return jsonify({'error': 'period is required'}), 400

        rows = PurchaseBill.query.filter_by(period_label=period)\
                   .order_by(PurchaseBill.row_no).all()

        # If there is already a trailing empty row beyond the last filled row, reuse it
        last_filled_idx = -1
        for idx, r in enumerate(rows):
            if _has_bill_data(r):
                last_filled_idx = idx

        if last_filled_idx + 1 < len(rows):
            next_row = rows[last_filled_idx + 1]
            return jsonify({'success': True, 'row': next_row.to_dict()}), 200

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
        d = request.get_json()
        if 'billDate'      in d and d['billDate']:
            row.bill_date = datetime.strptime(d['billDate'], '%Y-%m-%d').date()
        elif 'billDate' in d and not d['billDate']:
            row.bill_date = None
        if 'supplier'      in d: row.supplier       = d['supplier']
        if 'supplierGstNo' in d: row.supplier_gst_no= d['supplierGstNo']
        if 'billNo'        in d: row.bill_no        = d['billNo']
        if 'description'   in d: row.description    = d['description']
        if 'taxCode'       in d: row.tax_code       = d['taxCode']
        if 'amountExclGst' in d: row.amount_excl_gst= float(d['amountExclGst'] or 0)
        if 'gstPaid'       in d: row.gst_paid       = float(d['gstPaid'] or 0)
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
