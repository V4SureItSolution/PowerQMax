from flask import Blueprint, request, jsonify
from app.models.purchase_bill import PurchaseBill, TAX_CODES
from app import db
from datetime import datetime

purchase_bill_bp = Blueprint('purchase_bill_bp', __name__)


def _ensure_40_rows(period_label):
    """Auto-create 40 empty rows for a period if not present."""
    existing = {r.row_no for r in PurchaseBill.query.filter_by(period_label=period_label).all()}
    if len(existing) < 40:
        for i in range(1, 41):
            if i not in existing:
                db.session.add(PurchaseBill(row_no=i, period_label=period_label))
        db.session.commit()


# GET all rows for a period (auto-create 40 if missing)
@purchase_bill_bp.route('/purchase-bills', methods=['GET'])
def get_bills():
    try:
        period = request.args.get('period', '')
        if not period:
            # Return distinct periods list
            periods = db.session.query(PurchaseBill.period_label)\
                          .distinct().order_by(PurchaseBill.period_label.desc()).all()
            return jsonify([p[0] for p in periods if p[0]]), 200

        _ensure_40_rows(period)
        rows = PurchaseBill.query.filter_by(period_label=period)\
                   .order_by(PurchaseBill.row_no).all()
        return jsonify([r.to_dict() for r in rows]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# CREATE a new period (just initialises 40 rows)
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
        _ensure_40_rows(period)
        return jsonify({'success': True, 'period': period}), 201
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
