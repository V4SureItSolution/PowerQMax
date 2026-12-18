from flask import Blueprint, request, jsonify, send_from_directory
from flask_cors import CORS
from werkzeug.utils import secure_filename
from datetime import datetime
import os
import uuid

from app import db
from app.models.project_expense import (
    ProjectExpenseProject,
    ProjectExpenseItem,
    COST_TYPES,
    ensure_project_expense_schema,
)
from app.models.gst_return import GSTSetting, ensure_gst_setting_schema
from app.models.boq import Project as BoqProject
from app.models.quotation import Quotation
from app.models.delivery_order import DeliveryOrder
from app.models.company_purchase_bill import CompanyPurchaseBill
from app.models.purchase_order import PurchaseOrder
from app.models.expense_claim import ExpenseClaim
from app.models.employee import Employee

project_expense_bp = Blueprint('project_expense_bp', __name__)
CORS(project_expense_bp, supports_credentials=True)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RECEIPT_UPLOAD_FOLDER = os.path.join(os.path.dirname(BASE_DIR), 'uploads', 'project_receipts')
ALLOWED_RECEIPT_EXTENSIONS = {'pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif'}
os.makedirs(RECEIPT_UPLOAD_FOLDER, exist_ok=True)


def _ensure_ready():
    try:
        ensure_project_expense_schema(db.engine)
        ensure_gst_setting_schema(db.engine)
    except Exception:
        pass


def _get_gst_settings():
    _ensure_ready()
    s = GSTSetting.query.first()
    if not s:
        return 9.0, True
    reg = True if s.gst_registered is None else bool(s.gst_registered)
    rate = float(s.gst_rate if s.gst_rate is not None else 9.0)
    return rate, reg


def _parse_date(raw):
    if not raw:
        return None
    try:
        return datetime.strptime(str(raw)[:10], '%Y-%m-%d').date()
    except Exception:
        return None


def _next_project_no():
    n = ProjectExpenseProject.query.count() + 1
    candidate = f"PQM-PRJ-{n:04d}"
    while ProjectExpenseProject.query.filter_by(project_no=candidate).first():
        n += 1
        candidate = f"PQM-PRJ-{n:04d}"
    return candidate


def _save_receipt_file(file_obj):
    if not file_obj or not file_obj.filename:
        return '', ''
    orig_name = secure_filename(file_obj.filename)
    ext = orig_name.rsplit('.', 1)[1].lower() if '.' in orig_name else ''
    if ext and ext not in ALLOWED_RECEIPT_EXTENSIONS:
        raise ValueError(f"Unsupported receipt file type '.{ext}'. Allowed: PDF, PNG, JPG, JPEG, WEBP, GIF.")
    unique_name = f"prj_rcpt_{uuid.uuid4().hex[:10]}_{orig_name}"
    file_obj.save(os.path.join(RECEIPT_UPLOAD_FOLDER, unique_name))
    return f"/api/project-expenses/receipts/{unique_name}", orig_name


def _map_category_to_cost_type(category=''):
    c = (category or '').strip().lower()
    if any(k in c for k in ('subcon', 'sub-con', 'subcontractor')):
        return 'subcontractor'
    if any(k in c for k in ('labour', 'labor', 'levy', 'cpf', 'salary', 'worker', 'manpower')):
        return 'labour'
    if any(k in c for k in ('lift', 'scaffold', 'excavator', 'crane', 'boom', 'equipment', 'tool', 'machinery')):
        return 'equipment'
    if any(k in c for k in ('transport', 'taxi', 'fuel', 'diesel', 'petrol', 'parking', 'erp', 'lorry', 'tipper', 'toll')):
        return 'transport'
    if any(k in c for k in ('material', 'hardware', 'electrical', 'timber', 'wooden', 'cable', 'ac ', 'air-conditioning')):
        return 'materials'
    return 'others'


# ── Serve uploaded receipt ────────────────────────────────────────────────────
@project_expense_bp.route('/project-expenses/receipts/<path:filename>', methods=['GET'])
def serve_receipt(filename):
    return send_from_directory(RECEIPT_UPLOAD_FOLDER, filename)


# ── Sources lookup for linking/importing ──────────────────────────────────────
@project_expense_bp.route('/project-expenses/sources', methods=['GET'])
def get_project_sources():
    try:
        _ensure_ready()
        gst_rate, gst_registered = _get_gst_settings()

        boq_projects = []
        try:
            for p in BoqProject.query.order_by(BoqProject.id.desc()).all():
                boq_projects.append({
                    'id': p.id,
                    'projectNo': p.project_number,
                    'projectName': p.project_name or '',
                    'clientName': p.client_name or '',
                    'contractValue': p.original_contract_sum() or 0.0,
                    'status': p.status or 'active',
                })
        except Exception:
            pass

        quotations = []
        try:
            for q in Quotation.query.order_by(Quotation.id.desc()).limit(100).all():
                quotations.append({
                    'id': q.id,
                    'quotationNumber': q.quotation_number,
                    'projectName': q.project or '',
                    'clientName': q.customer_name or '',
                    'total': float(q.total or 0.0),
                    'subtotal': float(q.subtotal or 0.0),
                    'approvalStatus': q.approval_status or 'pending',
                })
        except Exception:
            pass

        work_completions = []
        try:
            for d in DeliveryOrder.query.order_by(DeliveryOrder.do_date.desc(), DeliveryOrder.id.desc()).limit(100).all():
                work_completions.append({
                    'id': d.id,
                    'doNumber': d.do_number,
                    'doDate': d.do_date.isoformat() if d.do_date else None,
                    'customerName': d.customer_name or '',
                    'quotationNo': d.quotation_no or '',
                    'yourPoNo': d.your_po_no or '',
                    'status': d.status or 'completed',
                    'totalQuantity': d.total_quantity or 0,
                })
        except Exception:
            pass

        company_bills = []
        try:
            for b in CompanyPurchaseBill.query.order_by(CompanyPurchaseBill.bill_date.desc(), CompanyPurchaseBill.id.desc()).limit(150).all():
                company_bills.append({
                    'id': b.id,
                    'billNo': b.bill_no or f'BILL-{b.id}',
                    'billDate': b.bill_date.isoformat() if b.bill_date else None,
                    'vendorName': b.vendor_name or '',
                    'category': b.category or '',
                    'description': b.description or '',
                    'projectNo': getattr(b, 'project_no', '') or '',
                    'amountExclGst': round(float(b.amount_excl_gst or 0.0), 2),
                    'gstPaid': round(float(b.gst_paid or 0.0), 2),
                    'total': round(float(b.total or 0.0), 2),
                    'suggestedCostType': _map_category_to_cost_type(b.category),
                })
        except Exception:
            pass

        purchase_orders = []
        try:
            for po in PurchaseOrder.query.order_by(PurchaseOrder.po_date.desc(), PurchaseOrder.id.desc()).limit(100).all():
                purchase_orders.append({
                    'id': po.id,
                    'poNumber': po.po_number,
                    'poDate': po.po_date.isoformat() if po.po_date else None,
                    'supplierName': po.supplier_name or '',
                    'yourQuoteRef': po.your_quote_ref or '',
                    'subtotal': round(float(po.subtotal or 0.0), 2),
                    'total': round(float(po.total or 0.0), 2),
                })
        except Exception:
            pass

        staff_claims = []
        try:
            for sc in ExpenseClaim.query.order_by(ExpenseClaim.id.desc()).limit(100).all():
                for ln in (sc.lines or []):
                    staff_claims.append({
                        'id': ln.id,
                        'claimId': sc.id,
                        'claimRef': sc.claim_ref,
                        'employeeName': sc.employee_name or '',
                        'date': ln.date.isoformat() if ln.date else None,
                        'project': ln.project or '',
                        'category': ln.category or '',
                        'description': ln.description or '',
                        'receiptNo': ln.receipt_no or '',
                        'amount': round(float(ln.amount or 0.0), 2),
                        'suggestedCostType': _map_category_to_cost_type(ln.category),
                    })
        except Exception:
            pass

        employees = []
        try:
            for emp in Employee.query.order_by(Employee.full_name.asc()).all():
                sal = float(emp.salary or 0.0)
                ptype = (emp.pay_type or 'Monthly').strip()
                daily_est = round(sal / 26.0, 2) if ptype.lower() == 'monthly' and sal > 0 else round(sal, 2)
                employees.append({
                    'id': emp.id,
                    'employeeId': emp.employee_id,
                    'fullName': emp.full_name,
                    'designation': emp.designation or '',
                    'payType': ptype,
                    'salary': round(sal, 2),
                    'estimatedDailyRate': daily_est,
                })
        except Exception:
            pass

        return jsonify({
            'gstRate': gst_rate,
            'gstRegistered': gst_registered,
            'boqProjects': boq_projects,
            'quotations': quotations,
            'workCompletions': work_completions,
            'companyBills': company_bills,
            'purchaseOrders': purchase_orders,
            'staffClaims': staff_claims,
            'employees': employees,
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── LIST all project expenses trackers ────────────────────────────────────────
@project_expense_bp.route('/project-expenses', methods=['GET'])
def list_projects():
    try:
        _ensure_ready()
        gst_rate, gst_registered = _get_gst_settings()
        search = (request.args.get('search') or '').strip().lower()
        status = (request.args.get('status') or '').strip().lower()

        rows = ProjectExpenseProject.query.order_by(
            ProjectExpenseProject.created_at.desc(),
            ProjectExpenseProject.id.desc()
        ).all()

        filtered = []
        for r in rows:
            if status and status != 'all' and (r.status or 'active').lower() != status:
                continue
            if search:
                hay = ' '.join([
                    r.project_no or '',
                    r.project_name or '',
                    r.client_name or '',
                    r.quotation_no or '',
                    r.work_completion_no or '',
                ]).lower()
                if search not in hay:
                    continue
            filtered.append(r.to_dict(include_items=False, gst_registered=gst_registered))

        total_contract = round(sum(p['summary']['contractValue'] for p in filtered), 2)
        total_cost = round(sum(p['summary']['totalCost'] for p in filtered), 2)
        total_profit = round(total_contract - total_cost, 2)
        avg_margin = round((total_profit / total_contract) * 100.0, 1) if total_contract > 0 else 0.0

        return jsonify({
            'projects': filtered,
            'gstRate': gst_rate,
            'gstRegistered': gst_registered,
            'overall': {
                'projectCount': len(filtered),
                'totalContractValue': total_contract,
                'totalCost': total_cost,
                'totalProfit': total_profit,
                'profitMargin': avg_margin,
                'alertProjectCount': sum(1 for p in filtered if p['summary']['alerts']),
            },
        }), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── GET single project with all items ─────────────────────────────────────────
@project_expense_bp.route('/project-expenses/<int:project_id>', methods=['GET'])
def get_project(project_id):
    try:
        _ensure_ready()
        gst_rate, gst_registered = _get_gst_settings()
        proj = ProjectExpenseProject.query.get_or_404(project_id)
        data = proj.to_dict(include_items=True, gst_registered=gst_registered)
        data['gstRate'] = gst_rate
        return jsonify(data), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ── CREATE project expense tracker ────────────────────────────────────────────
@project_expense_bp.route('/project-expenses', methods=['POST'])
def create_project():
    try:
        _ensure_ready()
        _, gst_registered = _get_gst_settings()
        d = request.get_json() or {}

        project_no = (d.get('projectNo') or '').strip() or _next_project_no()
        if ProjectExpenseProject.query.filter_by(project_no=project_no).first():
            return jsonify({'error': f'Project No. "{project_no}" already exists'}), 400

        project_name = (d.get('projectName') or '').strip()
        if not project_name:
            return jsonify({'error': 'Project Name is required'}), 400

        proj = ProjectExpenseProject(
            project_no=project_no,
            project_name=project_name,
            client_name=(d.get('clientName') or '').strip(),
            quotation_no=(d.get('quotationNo') or '').strip(),
            work_completion_no=(d.get('workCompletionNo') or '').strip(),
            contract_value=float(d.get('contractValue') or 0.0),
            budget_materials=float(d.get('budgetMaterials') or 0.0),
            budget_labour=float(d.get('budgetLabour') or 0.0),
            budget_subcontractor=float(d.get('budgetSubcontractor') or 0.0),
            budget_equipment=float(d.get('budgetEquipment') or 0.0),
            budget_transport=float(d.get('budgetTransport') or 0.0),
            budget_others=float(d.get('budgetOthers') or 0.0),
            alert_threshold=float(d.get('alertThreshold') if d.get('alertThreshold') not in (None, '') else 90.0),
            status=(d.get('status') or 'active').strip(),
            notes=(d.get('notes') or '').strip(),
        )
        db.session.add(proj)
        db.session.commit()
        return jsonify({'success': True, 'project': proj.to_dict(include_items=True, gst_registered=gst_registered)}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── UPDATE project details & budgets ──────────────────────────────────────────
@project_expense_bp.route('/project-expenses/<int:project_id>', methods=['PUT'])
def update_project(project_id):
    try:
        _ensure_ready()
        _, gst_registered = _get_gst_settings()
        proj = ProjectExpenseProject.query.get_or_404(project_id)
        d = request.get_json() or {}

        if 'projectNo' in d and (d.get('projectNo') or '').strip():
            new_no = d['projectNo'].strip()
            dup = ProjectExpenseProject.query.filter(
                ProjectExpenseProject.project_no == new_no,
                ProjectExpenseProject.id != project_id,
            ).first()
            if dup:
                return jsonify({'error': f'Project No. "{new_no}" is already in use'}), 400
            proj.project_no = new_no
            for it in (proj.items or []):
                it.project_no = new_no

        if 'projectName' in d:
            proj.project_name = (d.get('projectName') or '').strip() or proj.project_name
        if 'clientName' in d:
            proj.client_name = (d.get('clientName') or '').strip()
        if 'quotationNo' in d:
            proj.quotation_no = (d.get('quotationNo') or '').strip()
        if 'workCompletionNo' in d:
            proj.work_completion_no = (d.get('workCompletionNo') or '').strip()
        if 'contractValue' in d:
            proj.contract_value = float(d.get('contractValue') or 0.0)
        if 'budgetMaterials' in d:
            proj.budget_materials = float(d.get('budgetMaterials') or 0.0)
        if 'budgetLabour' in d:
            proj.budget_labour = float(d.get('budgetLabour') or 0.0)
        if 'budgetSubcontractor' in d:
            proj.budget_subcontractor = float(d.get('budgetSubcontractor') or 0.0)
        if 'budgetEquipment' in d:
            proj.budget_equipment = float(d.get('budgetEquipment') or 0.0)
        if 'budgetTransport' in d:
            proj.budget_transport = float(d.get('budgetTransport') or 0.0)
        if 'budgetOthers' in d:
            proj.budget_others = float(d.get('budgetOthers') or 0.0)
        if 'alertThreshold' in d:
            proj.alert_threshold = float(d.get('alertThreshold') if d.get('alertThreshold') not in (None, '') else 90.0)
        if 'status' in d:
            proj.status = (d.get('status') or 'active').strip()
        if 'notes' in d:
            proj.notes = (d.get('notes') or '').strip()

        db.session.commit()
        return jsonify({'success': True, 'project': proj.to_dict(include_items=True, gst_registered=gst_registered)}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── DELETE project expense tracker ────────────────────────────────────────────
@project_expense_bp.route('/project-expenses/<int:project_id>', methods=['DELETE'])
def delete_project(project_id):
    try:
        _ensure_ready()
        proj = ProjectExpenseProject.query.get_or_404(project_id)
        db.session.delete(proj)
        db.session.commit()
        return jsonify({'success': True, 'message': 'Project deleted'}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── ADD expense item (supports JSON & multipart receipt upload) ───────────────
@project_expense_bp.route('/project-expenses/<int:project_id>/items', methods=['POST'])
def add_expense_item(project_id):
    try:
        _ensure_ready()
        _, gst_registered = _get_gst_settings()
        proj = ProjectExpenseProject.query.get_or_404(project_id)

        if request.content_type and 'multipart/form-data' in request.content_type:
            d = request.form.to_dict()
            receipt_file = request.files.get('receipt')
        else:
            d = request.get_json() or {}
            receipt_file = None

        cost_type = (d.get('costType') or 'materials').strip().lower()
        if cost_type not in COST_TYPES:
            return jsonify({'error': f'Invalid costType "{cost_type}"'}), 400

        workers_count = float(d.get('workersCount') if d.get('workersCount') not in (None, '') else 1.0)
        days_or_qty = float(d.get('daysOrQty') if d.get('daysOrQty') not in (None, '') else 1.0)
        unit_rate = float(d.get('unitRate') if d.get('unitRate') not in (None, '') else 0.0)

        raw_excl = d.get('amountExclGst')
        if raw_excl not in (None, ''):
            amount_excl = float(raw_excl)
        else:
            amount_excl = round(workers_count * days_or_qty * unit_rate, 2)

        gst_amt = float(d.get('gstAmount') or 0.0)
        exp_date = _parse_date(d.get('expenseDate')) or datetime.utcnow().date()

        receipt_path, receipt_name = '', ''
        if receipt_file:
            receipt_path, receipt_name = _save_receipt_file(receipt_file)

        item = ProjectExpenseItem(
            project_id=proj.id,
            project_no=(d.get('projectNo') or proj.project_no).strip(),
            cost_type=cost_type,
            expense_date=exp_date,
            vendor_or_worker=(d.get('vendorOrWorker') or '').strip(),
            reference_no=(d.get('referenceNo') or '').strip(),
            description=(d.get('description') or '').strip(),
            workers_count=workers_count,
            days_or_qty=days_or_qty,
            unit_rate=unit_rate,
            amount_excl_gst=amount_excl,
            gst_amount=gst_amt,
            source_module=(d.get('sourceModule') or 'manual').strip(),
            source_id=int(d['sourceId']) if d.get('sourceId') not in (None, '') else None,
            receipt_path=receipt_path,
            receipt_name=receipt_name,
            notes=(d.get('notes') or '').strip(),
        )
        item.recalc()
        db.session.add(item)
        db.session.commit()
        return jsonify({
            'success': True,
            'item': item.to_dict(gst_registered=gst_registered),
            'project': proj.to_dict(include_items=True, gst_registered=gst_registered),
        }), 201
    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── UPDATE expense item ───────────────────────────────────────────────────────
@project_expense_bp.route('/project-expenses/<int:project_id>/items/<int:item_id>', methods=['PUT'])
def update_expense_item(project_id, item_id):
    try:
        _ensure_ready()
        _, gst_registered = _get_gst_settings()
        proj = ProjectExpenseProject.query.get_or_404(project_id)
        item = ProjectExpenseItem.query.filter_by(id=item_id, project_id=project_id).first_or_404()

        if request.content_type and 'multipart/form-data' in request.content_type:
            d = request.form.to_dict()
            receipt_file = request.files.get('receipt')
        else:
            d = request.get_json() or {}
            receipt_file = None

        if 'costType' in d and d['costType']:
            ctype = d['costType'].strip().lower()
            if ctype not in COST_TYPES:
                return jsonify({'error': f'Invalid costType "{ctype}"'}), 400
            item.cost_type = ctype

        if 'expenseDate' in d:
            parsed = _parse_date(d.get('expenseDate'))
            if parsed:
                item.expense_date = parsed
        if 'projectNo' in d:
            item.project_no = (d.get('projectNo') or proj.project_no).strip()
        if 'vendorOrWorker' in d:
            item.vendor_or_worker = (d.get('vendorOrWorker') or '').strip()
        if 'referenceNo' in d:
            item.reference_no = (d.get('referenceNo') or '').strip()
        if 'description' in d:
            item.description = (d.get('description') or '').strip()
        if 'workersCount' in d:
            item.workers_count = float(d.get('workersCount') if d.get('workersCount') not in (None, '') else 1.0)
        if 'daysOrQty' in d:
            item.days_or_qty = float(d.get('daysOrQty') if d.get('daysOrQty') not in (None, '') else 1.0)
        if 'unitRate' in d:
            item.unit_rate = float(d.get('unitRate') or 0.0)
        if 'amountExclGst' in d:
            item.amount_excl_gst = float(d.get('amountExclGst') or 0.0)
        if 'gstAmount' in d:
            item.gst_amount = float(d.get('gstAmount') or 0.0)
        if 'notes' in d:
            item.notes = (d.get('notes') or '').strip()

        if receipt_file:
            r_path, r_name = _save_receipt_file(receipt_file)
            item.receipt_path = r_path
            item.receipt_name = r_name
        elif str(d.get('clearReceipt', '')).lower() == 'true':
            item.receipt_path = ''
            item.receipt_name = ''

        item.recalc()
        db.session.commit()
        return jsonify({
            'success': True,
            'item': item.to_dict(gst_registered=gst_registered),
            'project': proj.to_dict(include_items=True, gst_registered=gst_registered),
        }), 200
    except ValueError as ve:
        return jsonify({'error': str(ve)}), 400
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── DELETE expense item ───────────────────────────────────────────────────────
@project_expense_bp.route('/project-expenses/<int:project_id>/items/<int:item_id>', methods=['DELETE'])
def delete_expense_item(project_id, item_id):
    try:
        _ensure_ready()
        _, gst_registered = _get_gst_settings()
        proj = ProjectExpenseProject.query.get_or_404(project_id)
        item = ProjectExpenseItem.query.filter_by(id=item_id, project_id=project_id).first_or_404()
        db.session.delete(item)
        db.session.commit()
        return jsonify({
            'success': True,
            'project': proj.to_dict(include_items=True, gst_registered=gst_registered),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── IMPORT / SYNC items from Purchase Bills, POs, Staff Claims ────────────────
@project_expense_bp.route('/project-expenses/<int:project_id>/import-items', methods=['POST'])
def import_expense_items(project_id):
    try:
        _ensure_ready()
        _, gst_registered = _get_gst_settings()
        proj = ProjectExpenseProject.query.get_or_404(project_id)
        d = request.get_json() or {}
        entries = d.get('items') or []
        if not isinstance(entries, list) or not entries:
            return jsonify({'error': 'No items provided to import'}), 400

        added = 0
        skipped = 0
        for row in entries:
            src_mod = (row.get('sourceModule') or '').strip()
            src_id = row.get('sourceId')
            if src_mod and src_id is not None:
                exists = ProjectExpenseItem.query.filter_by(
                    project_id=proj.id,
                    source_module=src_mod,
                    source_id=int(src_id),
                ).first()
                if exists:
                    skipped += 1
                    continue

            ctype = (row.get('costType') or 'materials').strip().lower()
            if ctype not in COST_TYPES:
                ctype = 'others'

            item = ProjectExpenseItem(
                project_id=proj.id,
                project_no=proj.project_no,
                cost_type=ctype,
                expense_date=_parse_date(row.get('expenseDate')) or datetime.utcnow().date(),
                vendor_or_worker=(row.get('vendorOrWorker') or '').strip(),
                reference_no=(row.get('referenceNo') or '').strip(),
                description=(row.get('description') or '').strip(),
                workers_count=float(row.get('workersCount') or 1.0),
                days_or_qty=float(row.get('daysOrQty') or 1.0),
                unit_rate=float(row.get('unitRate') or 0.0),
                amount_excl_gst=float(row.get('amountExclGst') or 0.0),
                gst_amount=float(row.get('gstAmount') or 0.0),
                source_module=src_mod or 'manual',
                source_id=int(src_id) if src_id is not None else None,
                notes=(row.get('notes') or '').strip(),
            )
            item.recalc()
            db.session.add(item)
            added += 1

        db.session.commit()
        return jsonify({
            'success': True,
            'added': added,
            'skipped': skipped,
            'project': proj.to_dict(include_items=True, gst_registered=gst_registered),
        }), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500
