from flask import Blueprint, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
from datetime import datetime
import os
import uuid

from app import db
from app.models.company_purchase_bill import (
    CompanyPurchaseBill,
    ensure_company_purchase_bill_schema,
)

company_purchase_bill_bp = Blueprint('company_purchase_bill_bp', __name__)
CORS(company_purchase_bill_bp, supports_credentials=True)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BILL_UPLOAD_FOLDER = os.path.join(os.path.dirname(BASE_DIR), 'uploads', 'company_bills')
ALLOWED_BILL_EXTENSIONS = {'pdf', 'png', 'jpg', 'jpeg', 'webp', 'doc', 'docx', 'xlsx', 'csv'}
os.makedirs(BILL_UPLOAD_FOLDER, exist_ok=True)


def _ensure_ready():
    try:
        ensure_company_purchase_bill_schema(db.engine)
    except Exception:
        pass


def _parse_date(raw):
    if not raw:
        return None
    try:
        return datetime.strptime(str(raw)[:10], '%Y-%m-%d').date()
    except Exception:
        return None


def _derive_period(bill_date, explicit_period=None):
    p = (explicit_period or '').strip()
    if p:
        return p
    if bill_date:
        return bill_date.strftime('%b %Y')
    return datetime.now().strftime('%b %Y')


def _period_sort_key(period):
    p = (period or '').strip()
    for fmt in ('%b %Y', '%B %Y', '%b-%Y', '%B-%Y', '%Y-%m', '%m/%Y'):
        try:
            return (1, datetime.strptime(p, fmt))
        except Exception:
            continue
    return (0, datetime.min)


@company_purchase_bill_bp.route('/company-purchase-bills', methods=['GET'])
def list_company_bills():
    try:
        _ensure_ready()
        period = (request.args.get('period') or 'All').strip()
        tax_code = (request.args.get('taxCode') or '').strip().upper()
        category = (request.args.get('category') or '').strip()
        status = (request.args.get('status') or '').strip()
        search = (request.args.get('search') or '').strip().lower()

        all_rows = CompanyPurchaseBill.query.order_by(
            CompanyPurchaseBill.bill_date.desc(),
            CompanyPurchaseBill.id.desc()
        ).all()

        periods = sorted(
            {r.period_label for r in all_rows if r.period_label and r.period_label.strip()},
            key=_period_sort_key,
            reverse=True
        )

        filtered = []
        for r in all_rows:
            if period and period.lower() != 'all' and (r.period_label or '') != period:
                continue
            if tax_code and (r.tax_code or '').upper() != tax_code:
                continue
            if category and (r.category or '') != category:
                continue
            if status and (r.payment_status or '').lower() != status.lower():
                continue
            if search:
                hay = ' '.join([
                    r.bill_no or '',
                    r.vendor_name or '',
                    r.vendor_gst_no or '',
                    r.category or '',
                    r.description or '',
                    r.notes or '',
                ]).lower()
                if search not in hay:
                    continue
            filtered.append(r)

        stats = {
            'count': len(filtered),
            'amountExclGst': round(sum(float(r.amount_excl_gst or 0) for r in filtered), 2),
            'gstPaid': round(sum(float(r.gst_paid or 0) for r in filtered), 2),
            'gstClaimable': round(sum(float(r.gst_claimable or 0) for r in filtered), 2),
            'total': round(sum(float(r.total or 0) for r in filtered), 2),
            'unpaidCount': sum(1 for r in filtered if (r.payment_status or '').lower() != 'paid'),
            'unpaidAmount': round(sum(float(r.total or 0) for r in filtered if (r.payment_status or '').lower() != 'paid'), 2),
        }

        return jsonify({
            'bills': [r.to_dict() for r in filtered],
            'periods': periods,
            'stats': stats,
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


def _normalize_bill_items(raw_items, default_vendor='', default_category='General'):
    import json
    if not raw_items or not isinstance(raw_items, list):
        return []
    cleaned = []
    for it in raw_items:
        if not isinstance(it, dict):
            continue
        b_no = str(it.get('billNo') or '').strip()
        v_name = str(it.get('vendorName') or default_vendor or '').strip()
        desc = str(it.get('description') or '').strip()
        cat = str(it.get('category') or default_category or 'General').strip()
        tax_code = str(it.get('taxCode') or 'TX').strip().upper()
        excl = float(it.get('amountExclGst') or 0)
        gst = float(it.get('gstPaid') or 0)
        if not b_no and not desc and excl == 0 and gst == 0:
            continue
        cleaned.append({
            'billNo': b_no,
            'billDate': str(it.get('billDate') or '').strip(),
            'vendorName': v_name,
            'vendorGstNo': str(it.get('vendorGstNo') or '').strip(),
            'category': cat,
            'description': desc,
            'taxCode': tax_code,
            'amountExclGst': round(excl, 2),
            'gstPaid': round(gst, 2),
        })
    return cleaned


@company_purchase_bill_bp.route('/company-purchase-bills', methods=['POST'])
def create_company_bill():
    try:
        import json
        _ensure_ready()
        d = request.get_json() or {}
        bill_no = (d.get('billNo') or '').strip()
        vendor_name = (d.get('vendorName') or d.get('supplier') or '').strip()
        default_cat = (d.get('category') or 'General').strip()

        items = _normalize_bill_items(d.get('items'), vendor_name, default_cat)
        first_item_date = _parse_date(items[0].get('billDate')) if items else None
        bill_date = _parse_date(d.get('billDate')) or first_item_date or datetime.now().date()
        due_date = _parse_date(d.get('dueDate'))
        if not vendor_name and items:
            vendor_name = items[0].get('vendorName') or ''
        if not vendor_name:
            return jsonify({'error': 'Vendor / Provider name is required'}), 400
        if not bill_no and items:
            nos = [x['billNo'] for x in items if x.get('billNo')]
            bill_no = ', '.join(nos[:3]) + (f' (+{len(nos) - 3})' if len(nos) > 3 else '')

        desc_text = (d.get('description') or '').strip()
        if not desc_text and items:
            descs = [x['description'] for x in items if x.get('description')]
            desc_text = '; '.join(descs[:3])

        bill = CompanyPurchaseBill(
            bill_date=bill_date,
            due_date=due_date,
            bill_no=bill_no,
            vendor_name=vendor_name,
            vendor_gst_no=(d.get('vendorGstNo') or '').strip(),
            category=default_cat,
            description=desc_text,
            tax_code=(d.get('taxCode') or 'TX').strip().upper(),
            amount_excl_gst=float(d.get('amountExclGst') or 0),
            gst_paid=float(d.get('gstPaid') or 0),
            payment_status=(d.get('paymentStatus') or 'Paid').strip(),
            payment_method=(d.get('paymentMethod') or 'Bank Transfer').strip(),
            period_label=_derive_period(bill_date, d.get('periodLabel')),
            attachment_path=(d.get('attachmentPath') or '').strip(),
            attachment_name=(d.get('attachmentName') or '').strip(),
            notes=(d.get('notes') or '').strip(),
            project_no=(d.get('projectNo') or '').strip(),
            items_json=json.dumps(items),
        )
        bill.calc()
        db.session.add(bill)
        db.session.commit()
        return jsonify({'success': True, 'bill': bill.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@company_purchase_bill_bp.route('/company-purchase-bills/<int:bill_id>', methods=['PUT'])
def update_company_bill(bill_id):
    try:
        import json
        _ensure_ready()
        bill = CompanyPurchaseBill.query.get_or_404(bill_id)
        d = request.get_json() or {}

        if 'billDate' in d:
            parsed = _parse_date(d.get('billDate'))
            if parsed:
                bill.bill_date = parsed
        if 'dueDate' in d:
            bill.due_date = _parse_date(d.get('dueDate'))
        if 'periodLabel' in d and (d.get('periodLabel') or '').strip():
            bill.period_label = d['periodLabel'].strip()
        elif 'billDate' in d and bill.bill_date and not bill.period_label:
            bill.period_label = bill.bill_date.strftime('%b %Y')
        if 'billNo' in d: bill.bill_no = (d['billNo'] or '').strip()
        if 'vendorName' in d or 'supplier' in d:
            bill.vendor_name = (d.get('vendorName') or d.get('supplier') or '').strip()
        if 'vendorGstNo' in d: bill.vendor_gst_no = (d['vendorGstNo'] or '').strip()
        if 'category' in d: bill.category = (d['category'] or 'General').strip()
        if 'description' in d: bill.description = (d['description'] or '').strip()
        if 'taxCode' in d: bill.tax_code = (d['taxCode'] or 'TX').strip().upper()
        if 'amountExclGst' in d: bill.amount_excl_gst = float(d['amountExclGst'] or 0)
        if 'gstPaid' in d: bill.gst_paid = float(d['gstPaid'] or 0)
        if 'paymentStatus' in d: bill.payment_status = (d['paymentStatus'] or 'Paid').strip()
        if 'paymentMethod' in d: bill.payment_method = (d['paymentMethod'] or 'Bank Transfer').strip()
        if 'attachmentPath' in d: bill.attachment_path = (d['attachmentPath'] or '').strip()
        if 'attachmentName' in d: bill.attachment_name = (d['attachmentName'] or '').strip()
        if 'notes' in d: bill.notes = (d['notes'] or '').strip()
        if 'projectNo' in d: bill.project_no = (d['projectNo'] or '').strip()
        if 'items' in d:
            items = _normalize_bill_items(d.get('items'), bill.vendor_name, bill.category)
            bill.items_json = json.dumps(items)
            if not bill.bill_no and items:
                nos = [x['billNo'] for x in items if x.get('billNo')]
                bill.bill_no = ', '.join(nos[:3]) + (f' (+{len(nos) - 3})' if len(nos) > 3 else '')

        bill.calc()
        db.session.commit()
        return jsonify({'success': True, 'bill': bill.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@company_purchase_bill_bp.route('/company-purchase-bills/<int:bill_id>', methods=['DELETE'])
def delete_company_bill(bill_id):
    try:
        _ensure_ready()
        bill = CompanyPurchaseBill.query.get_or_404(bill_id)
        db.session.delete(bill)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Company purchase bill deleted'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@company_purchase_bill_bp.route('/company-purchase-bills/upload', methods=['POST', 'OPTIONS'])
def upload_company_bill_file():
    if request.method == 'OPTIONS':
        return '', 200
    try:
        if 'file' not in request.files:
            return jsonify({'error': 'No file part in request'}), 400
        file = request.files['file']
        if not file or file.filename == '':
            return jsonify({'error': 'No selected file'}), 400

        ext = file.filename.rsplit('.', 1)[1].lower() if '.' in file.filename else ''
        if ext not in ALLOWED_BILL_EXTENSIONS:
            return jsonify({
                'error': f'File type not allowed. Allowed: {", ".join(sorted(ALLOWED_BILL_EXTENSIONS))}'
            }), 400

        orig_name = secure_filename(file.filename)
        unique_name = f"pb_{uuid.uuid4().hex[:10]}_{orig_name}"
        save_path = os.path.join(BILL_UPLOAD_FOLDER, unique_name)
        file.save(save_path)

        return jsonify({
            'success': True,
            'filePath': f"/api/company-purchase-bills/file/{unique_name}",
            'fileName': orig_name,
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@company_purchase_bill_bp.route('/company-purchase-bills/file/<path:filename>', methods=['GET'])
def serve_company_bill_file(filename):
    safe_name = os.path.basename(filename)
    return send_from_directory(BILL_UPLOAD_FOLDER, safe_name)
