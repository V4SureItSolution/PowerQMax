from flask import Blueprint, request, jsonify
from app.models.boq import (Project, BOQSection, BOQItem,
                             ProgressClaimHeader, ProgressClaimItem,
                             VariationOrder, ApprovalHistory, ClaimRegisterEntry)
from app import db
from datetime import datetime

boq_bp = Blueprint('boq_bp', __name__)


# ── helpers ──────────────────────────────────────────────────────────────────
def _project_number():
    n = Project.query.count() + 1
    num = f"PQM-PRJ-{n:04d}"
    while Project.query.filter_by(project_number=num).first():
        n += 1
        num = f"PQM-PRJ-{n:04d}"
    return num

def _claim_number(project_id):
    count = ProgressClaimHeader.query.filter_by(project_id=project_id).count() + 1
    num = f"PC-{project_id:03d}-{count:02d}"
    while ProgressClaimHeader.query.filter_by(claim_number=num).first():
        count += 1
        num = f"PC-{project_id:03d}-{count:02d}"
    return num

def _vo_number(project_id):
    count = VariationOrder.query.filter_by(project_id=project_id).count() + 1
    return f"VO-{project_id:03d}-{count:02d}"

def _parse_json_rows(raw):
    import json
    if not raw:
        return []
    if isinstance(raw, list):
        return raw
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def _sum_sheet_rows(rows):
    contract = prev_amt = cum_amt = 0.0
    for r in rows:
        try:
            qty = float(r.get('qty') or 0)
            rate = float(r.get('rate') or 0)
            c = qty * rate
            p_pct = float(r.get('prevPct') or 0)
            t_pct = float(r.get('toDatePct') or 0)
            contract += c
            prev_amt += c * (p_pct / 100.0)
            cum_amt += c * (t_pct / 100.0)
        except Exception:
            continue
    return contract, prev_amt, cum_amt


def _recalc_header(header):
    """Recalculate all payment summary fields for a claim header."""
    items = header.claim_items
    proj = header.project
    boq_contract_sum = round(proj.original_contract_sum(), 2) if proj else 0.0

    if items:
        header.current_claim_amount    = round(sum(i.current_amount    for i in items), 2)
        header.cumulative_claim_amount = round(sum(i.cumulative_amount for i in items), 2)
        header.previous_claim_amount   = round(sum(i.prev_amount       for i in items), 2)
        header.original_contract_sum   = boq_contract_sum
    else:
        part_a = _parse_json_rows(header.contract_works_json)
        part_b = _parse_json_rows(header.variation_orders_json)
        a_contract, a_prev, a_cum = _sum_sheet_rows(part_a)
        b_contract, b_prev, b_cum = _sum_sheet_rows(part_b)
        header.original_contract_sum   = round(boq_contract_sum or a_contract, 2)
        header.previous_claim_amount   = round(a_prev + b_prev, 2)
        header.cumulative_claim_amount = round(a_cum + b_cum, 2)
        header.current_claim_amount    = round((a_cum + b_cum) - (a_prev + b_prev), 2)

    approved_vos = VariationOrder.query.filter_by(
        project_id=header.project_id, approval_status='approved').all()
    header.variation_add_amount  = round(sum(v.add_amount   for v in approved_vos), 2)
    header.variation_omit_amount = round(sum(v.omit_amount  for v in approved_vos), 2)
    header.revised_contract_sum  = round(
        header.original_contract_sum + header.variation_add_amount - header.variation_omit_amount, 2)

    net = header.current_claim_amount
    ret_pct = header.retention_pct or 0
    ret_limit_pct = header.retention_limit_pct or 0
    max_ret = (header.original_contract_sum * ret_limit_pct / 100.0) if ret_limit_pct > 0 else float('inf')
    prev_ret = min(header.previous_claim_amount * (ret_pct / 100.0), max_ret)
    cum_ret = min(header.cumulative_claim_amount * (ret_pct / 100.0), max_ret)
    header.retention_amount = round(max(cum_ret - prev_ret, 0.0), 2) if not items else round(net * ret_pct / 100.0, 2)
    taxable = max(net - header.retention_amount, 0.0)
    header.gst_amount    = round(taxable * ((header.gst_pct or 0) / 100.0), 2) if header.gst_registered else 0.0
    header.final_payable = round((net - header.retention_amount) + header.gst_amount, 2)


def _claim_ym(header, fallback_ym=None):
    now = datetime.utcnow()
    fallback = fallback_ym or (now.year, now.month)
    cm = (header.claim_month or '').strip()
    if len(cm) >= 7 and cm[4] == '-':
        try:
            return (int(cm[:4]), int(cm[5:7]))
        except Exception:
            pass
    if header.claim_date:
        return (header.claim_date.year, header.claim_date.month)
    return fallback


def _sync_register_for_claim(header):
    """Ensure the ClaimRegisterEntry for header's month reflects the latest saved claim amounts."""
    from calendar import month_abbr
    y, m = _claim_ym(header)
    label = f'{month_abbr[m]} {y}'
    ref = header.claim_reference or header.claim_number

    entries = ClaimRegisterEntry.query.filter_by(project_id=header.project_id)\
                  .order_by(ClaimRegisterEntry.row_no).all()
    entry = next((e for e in entries if (e.month_label or '').strip() == label), None)

    if not entry:
        start = (header.start_month or '').strip()
        try:
            start_dt = datetime.strptime(start + '-01', '%Y-%m-%d')
            row_no = (y - start_dt.year) * 12 + (m - start_dt.month) + 1
            if row_no < 1:
                row_no = (max((e.row_no for e in entries), default=0) + 1)
        except Exception:
            row_no = max((e.row_no for e in entries), default=0) + 1

        # Avoid row_no collision
        used_nos = {e.row_no for e in entries}
        while row_no in used_nos:
            row_no += 1

        entry = ClaimRegisterEntry(
            header_id=header.id,
            project_id=header.project_id,
            row_no=row_no,
            month_label=label,
        )
        db.session.add(entry)

    excl_gst = round(max((header.current_claim_amount or 0) - (header.retention_amount or 0), 0.0), 2)
    gst_amt = round(header.gst_amount or 0, 2)
    total_clm = round(excl_gst + gst_amt, 2)

    can_sync = (
        entry.header_id == header.id
        or not (entry.claim_ref or '').strip()
        or (entry.claim_ref or '').strip() == ref
        or (entry.total_claimed or 0) == 0
    )
    if can_sync and (excl_gst > 0 or total_clm > 0 or ref):
        entry.header_id = header.id
        entry.claim_ref = ref
        entry.amount_excl_gst = excl_gst
        entry.gst_amount = gst_amt
        entry.total_claimed = total_clm
        entry.outstanding = round(total_clm - (entry.amount_paid or 0), 2)


# ═══════════════════════════════════════════════════════════════════════════════
# PROJECTS
# ═══════════════════════════════════════════════════════════════════════════════
@boq_bp.route('/boq/projects', methods=['GET'])
def list_projects():
    try:
        status = request.args.get('status')
        q = Project.query
        if status:
            q = q.filter_by(status=status)
        projects = q.order_by(Project.created_at.desc()).all()
        return jsonify([p.to_dict() for p in projects]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>', methods=['GET'])
def get_project(pid):
    try:
        p = Project.query.get_or_404(pid)
        return jsonify(p.to_dict(include_sections=True)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects', methods=['POST'])
def create_project():
    try:
        d = request.get_json()
        if not d or not d.get('projectName'):
            return jsonify({'error': 'projectName is required'}), 400
        if not d.get('clientName'):
            return jsonify({'error': 'clientName is required'}), 400

        # Build kwargs — only include new columns if they exist in the table
        from sqlalchemy import inspect as sa_inspect
        existing_cols = {c['name'] for c in sa_inspect(db.engine).get_columns('boq_projects')}

        kwargs = dict(
            project_number  = d.get('projectNumber') or _project_number(),
            project_name    = d['projectName'].strip(),
            client_name     = d['clientName'].strip(),
            client_address  = d.get('clientAddress', ''),
            company_name    = d.get('companyName', ''),
            company_address = d.get('companyAddress', ''),
            project_date    = datetime.strptime(d['projectDate'], '%Y-%m-%d').date() if d.get('projectDate') else datetime.utcnow().date(),
            status          = 'active',
            notes           = d.get('notes', ''),
        )
        if 'client_tel'          in existing_cols: kwargs['client_tel']          = d.get('clientTel', '')
        if 'client_email'        in existing_cols: kwargs['client_email']        = d.get('clientEmail', '')
        if 'client_attn'         in existing_cols: kwargs['client_attn']         = d.get('clientAttn', '')
        if 'client_address2'     in existing_cols: kwargs['client_address2']     = d.get('clientAddress2', '')
        if 'client_designation'  in existing_cols: kwargs['client_designation']  = d.get('clientDesignation', '')
        if 'project_description' in existing_cols: kwargs['project_description'] = d.get('projectDescription', '')

        p = Project(**kwargs)
        db.session.add(p)
        db.session.commit()
        return jsonify({'success': True, 'project': p.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>', methods=['PUT'])
def update_project(pid):
    try:
        p = Project.query.get_or_404(pid)
        d = request.get_json()
        # Always-safe fields
        for field, col in [('projectName','project_name'),('clientName','client_name'),
                           ('clientAddress','client_address'),('companyName','company_name'),
                           ('companyAddress','company_address'),('status','status'),('notes','notes')]:
            if field in d:
                setattr(p, col, d[field])
        if d.get('projectDate'):
            p.project_date = datetime.strptime(d['projectDate'], '%Y-%m-%d').date()
        # New optional columns — only set if column exists
        from sqlalchemy import inspect as sa_inspect
        existing_cols = {c['name'] for c in sa_inspect(db.engine).get_columns('boq_projects')}
        for field, col in [('clientTel','client_tel'),('clientEmail','client_email'),
                           ('clientAttn','client_attn'),('clientAddress2','client_address2'),
                           ('clientDesignation','client_designation'),('projectDescription','project_description')]:
            if field in d and col in existing_cols:
                setattr(p, col, d[field])
        db.session.commit()
        return jsonify({'success': True, 'project': p.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>', methods=['DELETE'])
def delete_project(pid):
    try:
        p = Project.query.get_or_404(pid)
        db.session.delete(p)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════════════════
# BOQ SECTIONS
# ═══════════════════════════════════════════════════════════════════════════════
@boq_bp.route('/boq/projects/<int:pid>/sections', methods=['GET'])
def list_sections(pid):
    try:
        Project.query.get_or_404(pid)
        sections = BOQSection.query.filter_by(project_id=pid).order_by(BOQSection.sort_order).all()
        return jsonify([s.to_dict(include_items=True) for s in sections]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>/sections', methods=['POST'])
def create_section(pid):
    try:
        Project.query.get_or_404(pid)
        d = request.get_json()
        max_order = db.session.query(db.func.max(BOQSection.sort_order)).filter_by(project_id=pid).scalar() or 0
        s = BOQSection(project_id=pid, title=d.get('title','New Section').strip(),
                       sort_order=max_order+1)
        db.session.add(s)
        db.session.commit()
        return jsonify({'success': True, 'section': s.to_dict(include_items=True)}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/sections/<int:sid>', methods=['PUT'])
def update_section(sid):
    try:
        s = BOQSection.query.get_or_404(sid)
        d = request.get_json()
        if 'title' in d:
            s.title = d['title'].strip()
        if 'sortOrder' in d:
            s.sort_order = d['sortOrder']
        db.session.commit()
        return jsonify({'success': True, 'section': s.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/sections/<int:sid>', methods=['DELETE'])
def delete_section(sid):
    try:
        s = BOQSection.query.get_or_404(sid)
        db.session.delete(s)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════════════════
# BOQ ITEMS
# ═══════════════════════════════════════════════════════════════════════════════
@boq_bp.route('/boq/sections/<int:sid>/items', methods=['POST'])
def create_item(sid):
    try:
        BOQSection.query.get_or_404(sid)
        d = request.get_json()
        item = BOQItem(
            section_id   = sid,
            item_number  = d.get('itemNumber', ''),
            description  = d.get('description', '').strip(),
            unit         = d.get('unit', 'NOS').upper(),
            contract_qty = float(d.get('contractQty', 0)),
            rate         = float(d.get('rate', 0)),
        )
        item.calc_amount()
        db.session.add(item)
        db.session.commit()
        return jsonify({'success': True, 'item': item.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/items/<int:iid>', methods=['PUT'])
def update_item(iid):
    try:
        item = BOQItem.query.get_or_404(iid)
        d = request.get_json()
        if 'itemNumber'  in d: item.item_number  = d['itemNumber']
        if 'description' in d: item.description  = d['description'].strip()
        if 'unit'        in d: item.unit          = d['unit'].upper()
        if 'contractQty' in d: item.contract_qty  = float(d['contractQty'])
        if 'rate'        in d: item.rate          = float(d['rate'])
        item.calc_amount()
        db.session.commit()
        return jsonify({'success': True, 'item': item.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/items/<int:iid>', methods=['DELETE'])
def delete_item(iid):
    try:
        item = BOQItem.query.get_or_404(iid)
        db.session.delete(item)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>/items/bulk', methods=['POST'])
def bulk_create_items(pid):
    """Bulk import BOQ items (from Excel parse on frontend)."""
    try:
        Project.query.get_or_404(pid)
        data = request.get_json()
        sections_data = data.get('sections', [])
        created = 0
        for sec_data in sections_data:
            sec = BOQSection(project_id=pid,
                             title=sec_data.get('title', 'Section').strip(),
                             sort_order=sec_data.get('sortOrder', 0))
            db.session.add(sec)
            db.session.flush()
            for row in sec_data.get('items', []):
                item = BOQItem(
                    section_id   = sec.id,
                    item_number  = row.get('itemNumber', ''),
                    description  = row.get('description', ''),
                    unit         = str(row.get('unit', 'NOS')).upper(),
                    contract_qty = float(row.get('contractQty', 0)),
                    rate         = float(row.get('rate', 0)),
                )
                item.calc_amount()
                db.session.add(item)
                created += 1
        db.session.commit()
        return jsonify({'success': True, 'created': created}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════════════════
# PROGRESS CLAIM HEADERS
# ═══════════════════════════════════════════════════════════════════════════════
@boq_bp.route('/boq/projects/<int:pid>/claims', methods=['GET'])
def list_claims(pid):
    try:
        Project.query.get_or_404(pid)
        claims = ProgressClaimHeader.query.filter_by(project_id=pid)\
                     .order_by(ProgressClaimHeader.created_at.desc()).all()
        return jsonify([c.to_dict() for c in claims]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/claims', methods=['GET'])
def list_all_claims():
    try:
        status = request.args.get('status')
        q = ProgressClaimHeader.query
        if status:
            q = q.filter_by(status=status)
        claims = q.order_by(ProgressClaimHeader.created_at.desc()).all()
        return jsonify([c.to_dict() for c in claims]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/claims/<int:cid>', methods=['GET'])
def get_claim(cid):
    try:
        c = ProgressClaimHeader.query.get_or_404(cid)
        return jsonify(c.to_dict(include_items=True)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>/claims', methods=['POST'])
def create_claim(pid):
    try:
        proj = Project.query.get_or_404(pid)
        d = request.get_json()

        # Auto-generate claim reference: PC-<ProjectNo>-<ClaimNo:02d>
        claim_no = int(d.get('claimNo', 1))
        claim_ref = d.get('claimReference') or f"PC-{proj.project_number}-{claim_no:02d}"

        header = ProgressClaimHeader(
            claim_number              = _claim_number(pid),
            project_id                = pid,
            claim_date                = datetime.strptime(d['claimDate'], '%Y-%m-%d').date() if d.get('claimDate') else datetime.utcnow().date(),
            period_from               = datetime.strptime(d['periodFrom'], '%Y-%m-%d').date() if d.get('periodFrom') else None,
            period_to                 = datetime.strptime(d['periodTo'],   '%Y-%m-%d').date() if d.get('periodTo')   else None,
            retention_pct             = float(d.get('retentionPct', 5.0)),
            gst_pct                   = float(d.get('gstPct', 9.0)),
            notes                     = d.get('notes', ''),
            status                    = 'draft',
            # Setup fields
            approved_quotation_ref    = d.get('approvedQuotationRef', ''),
            quotation_approved_date   = datetime.strptime(d['quotationApprovedDate'][:10], '%Y-%m-%d').date() if d.get('quotationApprovedDate') else None,
            po_loa_no                 = d.get('poLoaNo', ''),
            start_month               = d.get('startMonth', ''),
            duration_months           = int(d.get('durationMonths', 12)),
            claim_no                  = claim_no,
            claim_month               = d.get('claimMonth', ''),
            claim_reference           = claim_ref,
            retention_limit_pct       = float(d.get('retentionLimitPct', 5.0)),
            gst_registered            = bool(d.get('gstRegistered', True)),
            payment_terms_days        = int(d.get('paymentTermsDays', 30)),
            bank_name                 = d.get('bankName', ''),
            account_no                = d.get('accountNo', ''),
            paynow_uen                = d.get('paynowUen', ''),
            signatory_name            = d.get('signatoryName', ''),
            signatory_designation     = d.get('signatoryDesignation', ''),
            contract_works_json       = d.get('contractWorks', '[]'),
            variation_orders_json     = d.get('variationOrders', '[]'),
        )
        db.session.add(header)
        db.session.flush()

        # Get previous cumulative quantities per BOQ item
        prev_claims = ProgressClaimHeader.query.filter(
            ProgressClaimHeader.project_id == pid,
            ProgressClaimHeader.status.in_(['approved']),
            ProgressClaimHeader.id != header.id
        ).order_by(ProgressClaimHeader.created_at.asc()).all()

        prev_qty_map = {}
        for pc in prev_claims:
            for pi in pc.claim_items:
                prev_qty_map[pi.boq_item_id] = pi.cumulative_qty

        # Create claim items for every BOQ item in project
        for section in proj.sections:
            for boq_item in section.items:
                prev_qty = prev_qty_map.get(boq_item.id, 0)
                ci = ProgressClaimItem(
                    header_id   = header.id,
                    boq_item_id = boq_item.id,
                    item_number = boq_item.item_number,
                    description = boq_item.description,
                    unit        = boq_item.unit,
                    contract_qty= boq_item.contract_qty,
                    rate        = boq_item.rate,
                    prev_qty    = prev_qty,
                    current_qty = 0,
                )
                ci.recalculate()
                db.session.add(ci)

        db.session.flush()
        _recalc_header(header)
        _sync_register_for_claim(header)
        db.session.commit()
        return jsonify({'success': True, 'claim': header.to_dict(include_items=True)}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/claims/<int:cid>', methods=['PUT'])
def update_claim(cid):
    try:
        header = ProgressClaimHeader.query.get_or_404(cid)
        if header.status not in ('draft', 'rejected'):
            return jsonify({'error': 'Only draft/rejected claims can be edited'}), 400
        d = request.get_json()

        if d.get('claimDate'):   header.claim_date  = datetime.strptime(d['claimDate'][:10],  '%Y-%m-%d').date()
        if d.get('periodFrom'):  header.period_from = datetime.strptime(d['periodFrom'][:10], '%Y-%m-%d').date()
        if d.get('periodTo'):    header.period_to   = datetime.strptime(d['periodTo'][:10],   '%Y-%m-%d').date()
        if 'retentionPct'  in d: header.retention_pct  = float(d['retentionPct'])
        if 'gstPct'        in d: header.gst_pct         = float(d['gstPct'])
        if 'notes'         in d: header.notes            = d['notes']
        # Setup fields
        if 'approvedQuotationRef'  in d: header.approved_quotation_ref  = d['approvedQuotationRef']
        if 'quotationApprovedDate' in d:
            header.quotation_approved_date = (
                datetime.strptime(d['quotationApprovedDate'][:10], '%Y-%m-%d').date()
                if d['quotationApprovedDate'] else None
            )
        if 'poLoaNo'               in d: header.po_loa_no               = d['poLoaNo']
        if 'startMonth'            in d: header.start_month             = d['startMonth']
        if 'durationMonths'        in d: header.duration_months         = int(d['durationMonths'])
        if 'claimNo'               in d: header.claim_no                = int(d['claimNo'])
        if 'claimMonth'            in d: header.claim_month             = d['claimMonth']
        if 'claimReference'        in d: header.claim_reference         = d['claimReference']
        if 'retentionLimitPct'     in d: header.retention_limit_pct     = float(d['retentionLimitPct'])
        if 'gstRegistered'         in d: header.gst_registered          = bool(d['gstRegistered'])
        if 'paymentTermsDays'      in d: header.payment_terms_days      = int(d['paymentTermsDays'])
        if 'bankName'              in d: header.bank_name               = d['bankName']
        if 'accountNo'             in d: header.account_no              = d['accountNo']
        if 'paynowUen'             in d: header.paynow_uen              = d['paynowUen']
        if 'signatoryName'         in d: header.signatory_name          = d['signatoryName']
        if 'signatoryDesignation'  in d: header.signatory_designation   = d['signatoryDesignation']
        if 'contractWorks'         in d: header.contract_works_json     = d['contractWorks']
        if 'variationOrders'       in d: header.variation_orders_json   = d['variationOrders']

        # Update claim item quantities
        items_data = d.get('claimItems', [])
        for row in items_data:
            ci = ProgressClaimItem.query.get(row['id'])
            if ci and ci.header_id == cid:
                ci.current_qty = float(row.get('currentQty', ci.current_qty))
                ci.recalculate()

        _recalc_header(header)
        _sync_register_for_claim(header)
        db.session.commit()
        return jsonify({'success': True, 'claim': header.to_dict(include_items=True)}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/claims/<int:cid>', methods=['DELETE'])
def delete_claim(cid):
    try:
        header = ProgressClaimHeader.query.get_or_404(cid)
        if header.status not in ('draft', 'rejected'):
            return jsonify({'error': 'Only draft/rejected claims can be deleted'}), 400
        db.session.delete(header)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ── Workflow ──────────────────────────────────────────────────────────────────
def _add_history(header_id, action, actor, comment=''):
    h = ApprovalHistory(header_id=header_id, action=action, actor=actor, comment=comment)
    db.session.add(h)


@boq_bp.route('/boq/claims/<int:cid>/submit', methods=['POST'])
def submit_claim(cid):
    try:
        header = ProgressClaimHeader.query.get_or_404(cid)
        if header.status not in ('draft', 'rejected'):
            return jsonify({'error': 'Cannot submit in current state'}), 400
        d = request.get_json() or {}
        header.status = 'submitted'
        header.submitted_at = datetime.utcnow()
        _add_history(cid, 'submitted', d.get('actor', 'User'), d.get('comment', ''))
        db.session.commit()
        return jsonify({'success': True, 'claim': header.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/claims/<int:cid>/approve', methods=['POST'])
def approve_claim(cid):
    try:
        header = ProgressClaimHeader.query.get_or_404(cid)
        if header.status not in ('draft', 'submitted'):
            return jsonify({'error': 'Cannot approve in current state'}), 400
        d = request.get_json() or {}
        header.status = 'approved'
        header.approved_by = d.get('approvedBy', 'Manager')
        header.approved_at = datetime.utcnow()
        _add_history(cid, 'approved', header.approved_by, d.get('comment', ''))
        db.session.commit()
        return jsonify({'success': True, 'claim': header.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/claims/<int:cid>/reject', methods=['POST'])
def reject_claim(cid):
    try:
        header = ProgressClaimHeader.query.get_or_404(cid)
        if header.status not in ('draft', 'submitted'):
            return jsonify({'error': 'Cannot reject in current state'}), 400
        d = request.get_json() or {}
        header.status = 'rejected'
        header.rejection_reason = d.get('rejectionReason', 'Rejected')
        header.approved_by = d.get('approvedBy', 'Manager')
        header.approved_at = datetime.utcnow()
        _add_history(cid, 'rejected', header.approved_by, header.rejection_reason)
        db.session.commit()
        return jsonify({'success': True, 'claim': header.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════════════════
# VARIATION ORDERS
# ═══════════════════════════════════════════════════════════════════════════════
@boq_bp.route('/boq/projects/<int:pid>/variations', methods=['GET'])
def list_variations(pid):
    try:
        vos = VariationOrder.query.filter_by(project_id=pid)\
                  .order_by(VariationOrder.created_at.desc()).all()
        return jsonify([v.to_dict() for v in vos]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>/variations', methods=['POST'])
def create_variation(pid):
    try:
        Project.query.get_or_404(pid)
        d = request.get_json()
        vo = VariationOrder(
            vo_number        = d.get('voNumber') or _vo_number(pid),
            project_id       = pid,
            vo_date          = datetime.strptime(d['voDate'], '%Y-%m-%d').date() if d.get('voDate') else datetime.utcnow().date(),
            add_description  = d.get('addDescription', ''),
            add_qty          = float(d.get('addQty', 0)),
            add_rate         = float(d.get('addRate', 0)),
            omit_description = d.get('omitDescription', ''),
            omit_amount      = float(d.get('omitAmount', 0)),
            approval_status  = 'pending',
            notes            = d.get('notes', ''),
        )
        vo.calc()
        proj = Project.query.get(pid)
        orig = proj.original_contract_sum() if proj else 0
        vo.revised_contract_amount = round(orig + vo.add_amount - vo.omit_amount, 2)
        db.session.add(vo)
        db.session.commit()
        return jsonify({'success': True, 'variation': vo.to_dict()}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/variations/<int:vid>', methods=['PUT'])
def update_variation(vid):
    try:
        vo = VariationOrder.query.get_or_404(vid)
        d = request.get_json()
        for f, c in [('addDescription','add_description'),('omitDescription','omit_description'),
                     ('notes','notes'),('approvalStatus','approval_status')]:
            if f in d: setattr(vo, c, d[f])
        for f, c in [('addQty','add_qty'),('addRate','add_rate'),('omitAmount','omit_amount')]:
            if f in d: setattr(vo, c, float(d[f]))
        if d.get('voDate'):
            vo.vo_date = datetime.strptime(d['voDate'], '%Y-%m-%d').date()
        vo.calc()
        proj = Project.query.get(vo.project_id)
        orig = proj.original_contract_sum() if proj else 0
        vo.revised_contract_amount = round(orig + vo.add_amount - vo.omit_amount, 2)
        db.session.commit()
        return jsonify({'success': True, 'variation': vo.to_dict()}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/variations/<int:vid>', methods=['DELETE'])
def delete_variation(vid):
    try:
        vo = VariationOrder.query.get_or_404(vid)
        db.session.delete(vo)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500

# ═══════════════════════════════════════════════════════════════════════════════
# CLAIM REGISTER
# ═══════════════════════════════════════════════════════════════════════════════
@boq_bp.route('/boq/projects/<int:pid>/register', methods=['GET'])
def get_register(pid):
    """Return register entries for arrived months (up to current month) and claimed months."""
    try:
        from calendar import month_abbr
        Project.query.get_or_404(pid)
        claims = ProgressClaimHeader.query.filter_by(project_id=pid)\
                     .order_by(ProgressClaimHeader.created_at.asc()).all()
        if not claims:
            return jsonify([]), 200

        latest = claims[-1]
        entries = ClaimRegisterEntry.query.filter_by(project_id=pid)\
                      .order_by(ClaimRegisterEntry.row_no).all()

        now = datetime.utcnow()
        current_ym = (now.year, now.month)

        start = latest.start_month or ''
        try:
            start_dt = datetime.strptime(start + '-01', '%Y-%m-%d')
        except Exception:
            start_dt = now.replace(day=1)

        # Build map of claimed months -> claim summary so synced claims appear cleanly
        claimed_by_ym = {}
        for c in claims:
            _recalc_header(c)
            cm = (c.claim_month or '').strip()
            ym = None
            if len(cm) >= 7 and cm[4] == '-':
                try:
                    ym = (int(cm[:4]), int(cm[5:7]))
                except Exception:
                    ym = None
            if ym is None and c.claim_date:
                ym = (c.claim_date.year, c.claim_date.month)
            if ym is None:
                ym = current_ym
            claimed_by_ym[ym] = c

        duration = latest.duration_months or 12
        # Only ensure rows up to current month (or any claimed month), not unarrived empty future months
        max_ym = max([current_ym] + list(claimed_by_ym.keys()))
        existing_by_no = {e.row_no: e for e in entries}
        dirty = False

        for i in range(1, duration + 1):
            month = start_dt.month + (i - 1)
            year  = start_dt.year + (month - 1) // 12
            month = ((month - 1) % 12) + 1
            ym = (year, month)
            if ym > max_ym and i not in existing_by_no:
                continue

            label = f'{month_abbr[month]} {year}'
            entry = existing_by_no.get(i)
            if not entry:
                entry = ClaimRegisterEntry(
                    header_id=latest.id,
                    project_id=pid,
                    row_no=i,
                    month_label=label,
                )
                db.session.add(entry)
                existing_by_no[i] = entry
                dirty = True

            # Sync claim amounts into register row when a claim exists for that month and row isn't manually populated yet
            matched_claim = claimed_by_ym.get(ym)
            if matched_claim:
                m_ref = matched_claim.claim_reference or matched_claim.claim_number
                if (
                    not (entry.claim_ref or '').strip()
                    or ((entry.claim_ref or '').strip() == m_ref and (entry.total_claimed or 0) == 0)
                    or ((entry.amount_excl_gst or 0) == 0 and (entry.total_claimed or 0) == 0 and (entry.amount_paid or 0) == 0)
                ):
                    excl_gst = round(max((matched_claim.current_claim_amount or 0) - (matched_claim.retention_amount or 0), 0.0), 2)
                    gst_amt = round(matched_claim.gst_amount or 0, 2)
                    total_clm = round(excl_gst + gst_amt, 2)
                    if excl_gst > 0 or total_clm > 0 or m_ref:
                        entry.header_id = matched_claim.id
                        entry.claim_ref = m_ref
                        entry.amount_excl_gst = excl_gst
                        entry.gst_amount = gst_amt
                        entry.total_claimed = total_clm
                        entry.outstanding = round(total_clm - (entry.amount_paid or 0), 2)
                        dirty = True

        if dirty:
            db.session.commit()
            entries = ClaimRegisterEntry.query.filter_by(project_id=pid)\
                          .order_by(ClaimRegisterEntry.row_no).all()

        def _parse_label_ym(lbl):
            try:
                dt = datetime.strptime((lbl or '').strip(), '%b %Y')
                return (dt.year, dt.month)
            except Exception:
                return None

        visible = []
        for e in entries:
            ym = _parse_label_ym(e.month_label)
            has_claim_data = bool(
                (e.claim_ref or '').strip()
                or (e.amount_excl_gst or 0) > 0
                or (e.gst_amount or 0) > 0
                or (e.total_claimed or 0) > 0
                or (e.amount_certified or 0) > 0
                or (e.amount_paid or 0) > 0
                or (ym is not None and ym in claimed_by_ym)
            )
            if has_claim_data or (ym is not None and ym <= current_ym):
                visible.append(e)

        if not visible and entries:
            visible = [entries[0]]

        return jsonify([e.to_dict() for e in visible]), 200
    except Exception as ex:
        return jsonify({'error': str(ex)}), 500


@boq_bp.route('/boq/register/<int:eid>', methods=['PUT'])
def update_register_entry(eid):
    try:
        e = ClaimRegisterEntry.query.get_or_404(eid)
        d = request.get_json()
        if 'claimRef'        in d: e.claim_ref         = d['claimRef']
        if 'amountExclGst'   in d: e.amount_excl_gst   = float(d['amountExclGst'] or 0)
        if 'gstAmount'       in d: e.gst_amount         = float(d['gstAmount'] or 0)
        if 'totalClaimed'    in d: e.total_claimed      = float(d['totalClaimed'] or 0)
        if 'amountCertified' in d: e.amount_certified   = float(d['amountCertified'] or 0)
        if 'dateCertified'   in d and d['dateCertified']:
            e.date_certified = datetime.strptime(d['dateCertified'], '%Y-%m-%d').date()
        if 'amountPaid'      in d: e.amount_paid        = float(d['amountPaid'] or 0)
        if 'datePaid'        in d and d['datePaid']:
            e.date_paid = datetime.strptime(d['datePaid'], '%Y-%m-%d').date()
        if 'remarks'         in d: e.remarks            = d['remarks']
        # Auto-calc outstanding
        e.outstanding = round((e.total_claimed or 0) - (e.amount_paid or 0), 2)
        db.session.commit()
        return jsonify({'success': True, 'entry': e.to_dict()}), 200
    except Exception as ex:
        db.session.rollback()
        return jsonify({'error': str(ex)}), 500
