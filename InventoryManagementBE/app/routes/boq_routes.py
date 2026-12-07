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


def _calc_sheet_row_values(r):
    qty = float(r.get('qty') or 0)
    rate = float(r.get('rate') or 0)
    c = qty * rate

    has_prev_qty = r.get('prevQty') not in (None, '')
    prev_pct = round((float(r.get('prevQty') or 0) / qty) * 100.0, 2) if (has_prev_qty and qty > 0) else float(r.get('prevPct') or 0)
    prev_qty = float(r.get('prevQty') or 0) if has_prev_qty else round(qty * (prev_pct / 100.0), 4)
    prev_amt = (prev_qty * rate) if has_prev_qty else (c * (prev_pct / 100.0))

    has_this_qty = r.get('thisClaimQty') not in (None, '')
    has_this_pct = r.get('thisClaimPct') not in (None, '')
    has_to_date_qty = r.get('toDateQty') not in (None, '')

    if has_this_qty:
        this_qty = float(r.get('thisClaimQty') or 0)
        this_pct = round((this_qty / qty) * 100.0, 2) if qty > 0 else 0.0
        this_amt = this_qty * rate
        td_qty = round(prev_qty + this_qty, 4)
        td_pct = round((td_qty / qty) * 100.0, 2) if qty > 0 else 0.0
        td_amt = prev_amt + this_amt
    elif has_this_pct:
        this_pct = float(r.get('thisClaimPct') or 0)
        this_qty = round(qty * (this_pct / 100.0), 4)
        this_amt = c * (this_pct / 100.0)
        td_qty = round(prev_qty + this_qty, 4)
        td_pct = round((td_qty / qty) * 100.0, 2) if qty > 0 else 0.0
        td_amt = prev_amt + this_amt
    else:
        td_pct = round((float(r.get('toDateQty') or 0) / qty) * 100.0, 2) if (has_to_date_qty and qty > 0) else float(r.get('toDatePct') or 0)
        td_qty = float(r.get('toDateQty') or 0) if has_to_date_qty else round(qty * (td_pct / 100.0), 4)
        td_amt = (td_qty * rate) if has_to_date_qty else (c * (td_pct / 100.0))
        this_qty = round(td_qty - prev_qty, 4)
        this_pct = round((this_qty / qty) * 100.0, 2) if qty > 0 else 0.0
        this_amt = td_amt - prev_amt

    return {
        'contract': c,
        'prev_qty': prev_qty,
        'prev_pct': prev_pct,
        'prev_amt': prev_amt,
        'this_qty': this_qty,
        'this_pct': this_pct,
        'this_amt': this_amt,
        'td_qty': td_qty,
        'td_pct': td_pct,
        'td_amt': td_amt,
    }


def _row_match_key(r, idx):
    item_key = str(r.get('item') or '').strip().lower()
    desc_key = str(r.get('description') or '').strip().lower()
    if item_key or desc_key:
        return f"{item_key}::{desc_key}"
    return f"idx::{idx}"


def _sync_prior_cumulative_into_header(header):
    """For Claim #2+, set each row's Previous Cumulative = sum of This Claim Qty across all earlier claims on this project."""
    import json
    prior_claims = ProgressClaimHeader.query.filter(
        ProgressClaimHeader.project_id == header.project_id,
        ProgressClaimHeader.id != header.id
    ).order_by(ProgressClaimHeader.claim_no.asc(), ProgressClaimHeader.id.asc()).all()

    earlier = [
        c for c in prior_claims
        if ((c.claim_no or 0), c.id) < ((header.claim_no or 0), header.id)
    ]
    if not earlier:
        return

    def _apply_section(attr_name):
        prior_by_key = {}
        prior_by_idx = {}
        for prev_c in earlier:
            p_rows = _parse_json_rows(getattr(prev_c, attr_name))
            for idx, r in enumerate(p_rows):
                vals = _calc_sheet_row_values(r)
                k = _row_match_key(r, idx)
                prior_by_key[k] = round(prior_by_key.get(k, 0.0) + vals['this_qty'], 4)
                prior_by_idx[idx] = round(prior_by_idx.get(idx, 0.0) + vals['this_qty'], 4)

        cur_rows = _parse_json_rows(getattr(header, attr_name))
        if not cur_rows:
            return
        updated = []
        for idx, r in enumerate(cur_rows):
            qty = float(r.get('qty') or 0)
            k = _row_match_key(r, idx)
            prev_qty = prior_by_key.get(k, prior_by_idx.get(idx, 0.0))
            prev_pct = round((prev_qty / qty) * 100.0, 2) if qty > 0 else 0.0

            if r.get('thisClaimQty') not in (None, ''):
                this_qty = float(r.get('thisClaimQty') or 0)
            elif r.get('thisClaimPct') not in (None, ''):
                this_qty = round(qty * (float(r.get('thisClaimPct') or 0) / 100.0), 4)
            else:
                old_prev = float(r.get('prevQty') or 0)
                old_td = float(r.get('toDateQty')) if r.get('toDateQty') not in (None, '') else round(qty * (float(r.get('toDatePct') or 0) / 100.0), 4)
                this_qty = max(round(old_td - prev_qty, 4), 0.0) if (old_prev > 0 or old_td < qty) else 0.0

            this_pct = round((this_qty / qty) * 100.0, 2) if qty > 0 else 0.0
            td_qty = round(prev_qty + this_qty, 4)
            td_pct = round((td_qty / qty) * 100.0, 2) if qty > 0 else 0.0

            row_copy = dict(r)
            row_copy['prevQty'] = prev_qty
            row_copy['prevPct'] = prev_pct
            row_copy['thisClaimQty'] = this_qty
            row_copy['thisClaimPct'] = this_pct
            row_copy['toDateQty'] = td_qty
            row_copy['toDatePct'] = td_pct
            updated.append(row_copy)

        setattr(header, attr_name, json.dumps(updated))

    _apply_section('contract_works_json')
    _apply_section('variation_orders_json')


def _roll_forward_sheet_rows(raw):
    import json
    rows = _parse_json_rows(raw)
    rolled = []
    for r in rows:
        vals = _calc_sheet_row_values(r)
        rolled.append({
            'item': r.get('item', ''),
            'description': r.get('description', ''),
            'unit': r.get('unit', 'LOT'),
            'qty': r.get('qty', 1),
            'rate': r.get('rate', 0),
            'prevQty': vals['td_qty'],
            'prevPct': vals['td_pct'],
            'thisClaimQty': 0,
            'thisClaimPct': 0,
            'toDateQty': vals['td_qty'],
            'toDatePct': vals['td_pct'],
        })
    return json.dumps(rolled)


def _sum_sheet_rows(rows):
    contract = prev_amt = cum_amt = 0.0
    for r in rows:
        try:
            vals = _calc_sheet_row_values(r)
            contract += vals['contract']
            prev_amt += vals['prev_amt']
            cum_amt += vals['td_amt']
        except Exception:
            continue
    return contract, prev_amt, cum_amt


def _get_invoice_bank_defaults():
    defaults = {
        'bank_name': 'Oversea-Chinese Banking Corporation Limited (OCBC)',
        'account_no': '702-421991-001',
        'paynow_uen': '202649167W',
    }
    try:
        from app.models.invoice import Invoice
        inv = Invoice.query.order_by(Invoice.id.desc()).first()
        if inv:
            if getattr(inv, 'bank_name', None):
                defaults['bank_name'] = inv.bank_name
            if getattr(inv, 'account_no', None):
                defaults['account_no'] = inv.account_no
            if getattr(inv, 'paynow_uen', None):
                defaults['paynow_uen'] = inv.paynow_uen
    except Exception:
        pass
    return defaults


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


def _resolve_register_start_dt(header):
    now = datetime.utcnow()
    for raw in (header.start_month, header.claim_month):
        s = (raw or '').strip()
        if len(s) >= 7:
            try:
                return datetime.strptime(s[:7] + '-01', '%Y-%m-%d')
            except Exception:
                pass
    if header.claim_date:
        return datetime(header.claim_date.year, header.claim_date.month, 1)
    return now.replace(day=1)


def _sync_register_schedule(header):
    """Ensure rows 1..duration match header's start_month and prune stale empty rows beyond duration."""
    from calendar import month_abbr
    duration = max(int(header.duration_months or 12), 1)
    start_dt = _resolve_register_start_dt(header)

    entries = ClaimRegisterEntry.query.filter_by(project_id=header.project_id)\
                  .order_by(ClaimRegisterEntry.row_no).all()
    by_no = {e.row_no: e for e in entries}

    for i in range(1, duration + 1):
        month = start_dt.month + (i - 1)
        year = start_dt.year + (month - 1) // 12
        month = ((month - 1) % 12) + 1
        label = f'{month_abbr[month]} {year}'
        entry = by_no.get(i)
        if not entry:
            entry = ClaimRegisterEntry(
                header_id=header.id,
                project_id=header.project_id,
                row_no=i,
                month_label=label,
                is_manual=False,
            )
            db.session.add(entry)
            by_no[i] = entry
        else:
            entry.month_label = label

    for e in entries:
        if e.row_no > duration and not getattr(e, 'is_manual', False):
            has_settled_data = (
                (e.amount_certified or 0) != 0
                or (e.amount_paid or 0) != 0
                or bool((e.remarks or '').strip())
            )
            if not has_settled_data:
                db.session.delete(e)


def _sync_register_for_claim(header):
    """Ensure the ClaimRegisterEntry for header's month reflects the latest saved claim amounts."""
    from calendar import month_abbr
    _sync_register_schedule(header)
    duration = max(int(header.duration_months or 12), 1)
    start_dt = _resolve_register_start_dt(header)

    # Determine target month: use claim_month if set, else fall back to claim_no row within schedule
    cm = (header.claim_month or '').strip()
    if len(cm) >= 7 and cm[4] == '-':
        y, m = _claim_ym(header)
        label = f'{month_abbr[m]} {y}'
    else:
        idx = max(min(int(header.claim_no or 1), duration), 1)
        m_total = start_dt.month + (idx - 1)
        y = start_dt.year + (m_total - 1) // 12
        m = ((m_total - 1) % 12) + 1
        label = f'{month_abbr[m]} {y}'

    ref = header.claim_reference or header.claim_number
    entries = ClaimRegisterEntry.query.filter_by(project_id=header.project_id)\
                  .order_by(ClaimRegisterEntry.row_no).all()
    entry = next((e for e in entries if (e.month_label or '').strip() == label), None)
    if not entry:
        return

    # Clear stale $0 auto-synced ref on another month if this claim's claimMonth changed
    for other_e in entries:
        if (
            other_e.id != entry.id
            and other_e.header_id == header.id
            and (other_e.total_claimed or 0) == 0
            and (other_e.amount_certified or 0) == 0
            and (other_e.amount_paid or 0) == 0
        ):
            other_e.claim_ref = ''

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
                     .order_by(ProgressClaimHeader.claim_no.asc(), ProgressClaimHeader.id.asc()).all()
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
        _sync_prior_cumulative_into_header(c)
        _recalc_header(c)
        db.session.commit()
        return jsonify(c.to_dict(include_items=True)), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


@boq_bp.route('/boq/projects/<int:pid>/claims', methods=['POST'])
def create_claim(pid):
    try:
        proj = Project.query.get_or_404(pid)
        d = request.get_json() or {}

        # Check latest existing claim on this project so Claim 2+ inherits Setup & rolls cumulative forward
        prev_header = ProgressClaimHeader.query.filter_by(project_id=pid)\
                          .order_by(ProgressClaimHeader.claim_no.desc(), ProgressClaimHeader.id.desc()).first()

        default_claim_no = ((prev_header.claim_no or 1) + 1) if prev_header else 1
        claim_no = int(d.get('claimNo') or default_claim_no)

        def _pick(key, prev_val, default_val):
            if key in d and d[key] not in (None, ''):
                return d[key]
            return prev_val if prev_header and prev_val not in (None, '') else default_val

        approved_quotation_ref = _pick('approvedQuotationRef', prev_header.approved_quotation_ref if prev_header else '', '')
        q_app_date_raw = d.get('quotationApprovedDate')
        if q_app_date_raw:
            quotation_approved_date = datetime.strptime(str(q_app_date_raw)[:10], '%Y-%m-%d').date()
        elif prev_header and prev_header.quotation_approved_date:
            quotation_approved_date = prev_header.quotation_approved_date
        else:
            quotation_approved_date = None

        ref_base = approved_quotation_ref or proj.project_number
        claim_ref = d.get('claimReference') or f"PC-{ref_base}-{claim_no:02d}"
        inv_defaults = _get_invoice_bank_defaults()

        contract_works_json = d.get('contractWorks')
        if contract_works_json is None:
            contract_works_json = _roll_forward_sheet_rows(prev_header.contract_works_json) if prev_header else '[]'

        variation_orders_json = d.get('variationOrders')
        if variation_orders_json is None:
            variation_orders_json = _roll_forward_sheet_rows(prev_header.variation_orders_json) if prev_header else '[]'

        ret_pct = float(d['retentionPct']) if 'retentionPct' in d else (float(prev_header.retention_pct or 0) if prev_header else 0.0)
        ret_lim_pct = float(d['retentionLimitPct']) if 'retentionLimitPct' in d else (float(prev_header.retention_limit_pct or 0) if prev_header else 0.0)
        gst_reg = bool(d['gstRegistered']) if 'gstRegistered' in d else (bool(prev_header.gst_registered) if prev_header else False)
        gst_pct = float(d['gstPct']) if 'gstPct' in d else (float(prev_header.gst_pct or 9.0) if prev_header else 9.0)
        pay_days = int(d['paymentTermsDays']) if 'paymentTermsDays' in d else (int(prev_header.payment_terms_days or 30) if prev_header else 30)
        dur_months = max(int(d['durationMonths']) if d.get('durationMonths') else (int(prev_header.duration_months or 12) if prev_header else 12), 1)

        header = ProgressClaimHeader(
            claim_number              = _claim_number(pid),
            project_id                = pid,
            claim_date                = datetime.strptime(str(d['claimDate'])[:10], '%Y-%m-%d').date() if d.get('claimDate') else datetime.utcnow().date(),
            period_from               = datetime.strptime(str(d['periodFrom'])[:10], '%Y-%m-%d').date() if d.get('periodFrom') else None,
            period_to                 = datetime.strptime(str(d['periodTo'])[:10],   '%Y-%m-%d').date() if d.get('periodTo')   else None,
            retention_pct             = ret_pct,
            gst_pct                   = gst_pct,
            notes                     = _pick('notes', prev_header.notes if prev_header else '', ''),
            status                    = 'draft',
            # Setup fields
            approved_quotation_ref    = approved_quotation_ref,
            quotation_approved_date   = quotation_approved_date,
            po_loa_no                 = _pick('poLoaNo', prev_header.po_loa_no if prev_header else '', ''),
            start_month               = _pick('startMonth', prev_header.start_month if prev_header else '', ''),
            duration_months           = dur_months,
            claim_no                  = claim_no,
            claim_month               = d.get('claimMonth', ''),
            claim_reference           = claim_ref,
            retention_limit_pct       = ret_lim_pct,
            gst_registered            = gst_reg,
            payment_terms_days        = pay_days,
            bank_name                 = _pick('bankName', prev_header.bank_name if prev_header else '', inv_defaults['bank_name']),
            account_no                = _pick('accountNo', prev_header.account_no if prev_header else '', inv_defaults['account_no']),
            paynow_uen                = _pick('paynowUen', prev_header.paynow_uen if prev_header else '', inv_defaults['paynow_uen']),
            signatory_name            = _pick('signatoryName', prev_header.signatory_name if prev_header else '', ''),
            signatory_designation     = _pick('signatoryDesignation', prev_header.signatory_designation if prev_header else '', ''),
            confirmed_by_name         = d.get('confirmedByName', ''),
            confirmed_date            = datetime.strptime(str(d['confirmedDate'])[:10], '%Y-%m-%d').date() if d.get('confirmedDate') else None,
            contract_works_json       = contract_works_json,
            variation_orders_json     = variation_orders_json,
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
        _sync_prior_cumulative_into_header(header)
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
        d = request.get_json() or {}

        if d.get('claimDate'):   header.claim_date  = datetime.strptime(str(d['claimDate'])[:10],  '%Y-%m-%d').date()
        if d.get('periodFrom'):  header.period_from = datetime.strptime(str(d['periodFrom'])[:10], '%Y-%m-%d').date()
        if d.get('periodTo'):    header.period_to   = datetime.strptime(str(d['periodTo'])[:10],   '%Y-%m-%d').date()
        if 'retentionPct'  in d: header.retention_pct  = float(d['retentionPct'] or 0)
        if 'gstPct'        in d: header.gst_pct         = float(d['gstPct'] or 0)
        if 'notes'         in d: header.notes            = d['notes']
        # Setup fields
        if 'approvedQuotationRef'  in d: header.approved_quotation_ref  = d['approvedQuotationRef']
        if 'quotationApprovedDate' in d:
            header.quotation_approved_date = (
                datetime.strptime(str(d['quotationApprovedDate'])[:10], '%Y-%m-%d').date()
                if d['quotationApprovedDate'] else None
            )
        if 'poLoaNo'               in d: header.po_loa_no               = d['poLoaNo']
        if 'startMonth'            in d: header.start_month             = d['startMonth'] or ''
        if 'durationMonths'        in d: header.duration_months         = max(int(d['durationMonths'] or 1), 1)
        if 'claimNo'               in d: header.claim_no                = int(d['claimNo'] or 1)
        if 'claimMonth'            in d: header.claim_month             = d['claimMonth'] or ''
        if 'claimReference'        in d: header.claim_reference         = d['claimReference']
        if 'retentionLimitPct'     in d: header.retention_limit_pct     = float(d['retentionLimitPct'])
        if 'gstRegistered'         in d: header.gst_registered          = bool(d['gstRegistered'])
        if 'paymentTermsDays'      in d: header.payment_terms_days      = int(d['paymentTermsDays'])
        if 'bankName'              in d: header.bank_name               = d['bankName']
        if 'accountNo'             in d: header.account_no              = d['accountNo']
        if 'paynowUen'             in d: header.paynow_uen              = d['paynowUen']
        if 'signatoryName'         in d: header.signatory_name          = d['signatoryName']
        if 'signatoryDesignation'  in d: header.signatory_designation   = d['signatoryDesignation']
        if 'confirmedByName'       in d: header.confirmed_by_name       = d['confirmedByName']
        if 'confirmedDate'         in d:
            header.confirmed_date = (
                datetime.strptime(d['confirmedDate'][:10], '%Y-%m-%d').date()
                if d['confirmedDate'] else None
            )
        if 'contractWorks'         in d: header.contract_works_json     = d['contractWorks']
        if 'variationOrders'       in d: header.variation_orders_json   = d['variationOrders']

        # Update claim item quantities
        items_data = d.get('claimItems', [])
        for row in items_data:
            ci = ProgressClaimItem.query.get(row['id'])
            if ci and ci.header_id == cid:
                ci.current_qty = float(row.get('currentQty', ci.current_qty))
                ci.recalculate()

        _sync_prior_cumulative_into_header(header)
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
        pid = header.project_id
        other = ProgressClaimHeader.query.filter(
            ProgressClaimHeader.project_id == pid,
            ProgressClaimHeader.id != cid
        ).order_by(ProgressClaimHeader.created_at.desc()).first()
        if other:
            # Reassign register entries to remaining claim so schedule stays intact unless no claims remain
            ClaimRegisterEntry.query.filter_by(header_id=cid).update({'header_id': other.id})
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
    """Return register entries starting from project start month for project duration months."""
    try:
        from calendar import month_abbr
        Project.query.get_or_404(pid)
        claims = ProgressClaimHeader.query.filter_by(project_id=pid)\
                     .order_by(ProgressClaimHeader.updated_at.desc(), ProgressClaimHeader.id.desc()).all()
        if not claims:
            return jsonify([]), 200

        req_claim_id = request.args.get('claim_id', type=int)
        latest = next((c for c in claims if c.id == req_claim_id), None) or claims[0]
        entries = ClaimRegisterEntry.query.filter_by(project_id=pid)\
                      .order_by(ClaimRegisterEntry.row_no).all()

        start_dt = _resolve_register_start_dt(latest)
        duration = max(int(latest.duration_months or 12), 1)

        # Build map of claimed months -> claim summary
        claimed_by_ym = {}
        for c in reversed(claims):
            _recalc_header(c)
            cm = (c.claim_month or '').strip()
            if len(cm) >= 7 and cm[4] == '-':
                try:
                    ym = (int(cm[:4]), int(cm[5:7]))
                except Exception:
                    ym = (start_dt.year, start_dt.month)
            else:
                idx = max(min(int(c.claim_no or 1), duration), 1)
                m_total = start_dt.month + (idx - 1)
                ym = (start_dt.year + (m_total - 1) // 12, ((m_total - 1) % 12) + 1)
            claimed_by_ym[ym] = c

        existing_by_no = {e.row_no: e for e in entries}
        dirty = False

        for i in range(1, duration + 1):
            month = start_dt.month + (i - 1)
            year  = start_dt.year + (month - 1) // 12
            month = ((month - 1) % 12) + 1
            ym = (year, month)

            label = f'{month_abbr[month]} {year}'
            entry = existing_by_no.get(i)
            if not entry:
                entry = ClaimRegisterEntry(
                    header_id=latest.id,
                    project_id=pid,
                    row_no=i,
                    month_label=label,
                    is_manual=False,
                )
                db.session.add(entry)
                existing_by_no[i] = entry
                dirty = True
            elif (entry.month_label or '').strip() != label:
                entry.month_label = label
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

        # Remove stale auto-generated rows beyond project duration (including old auto-synced rows with no certified/paid data)
        for e in entries:
            if e.row_no > duration and not getattr(e, 'is_manual', False):
                has_settled_data = (
                    (e.amount_certified or 0) != 0
                    or (e.amount_paid or 0) != 0
                    or bool((e.remarks or '').strip())
                )
                if not has_settled_data:
                    db.session.delete(e)
                    dirty = True

        if dirty:
            db.session.commit()
            entries = ClaimRegisterEntry.query.filter_by(project_id=pid)\
                          .order_by(ClaimRegisterEntry.row_no).all()

        visible = [
            e for e in entries
            if e.row_no <= duration
            or getattr(e, 'is_manual', False)
            or (e.amount_certified or 0) != 0
            or (e.amount_paid or 0) != 0
            or bool((e.remarks or '').strip())
        ]
        from calendar import month_abbr
        claim_by_label = {}
        for ym_k, c_obj in claimed_by_ym.items():
            claim_by_label[f'{month_abbr[ym_k[1]]} {ym_k[0]}'] = c_obj
        claim_by_id = {c_obj.id: c_obj for c_obj in claims}

        target_claim_no = latest.claim_no if req_claim_id else None
        target_ym_val = None
        if req_claim_id and (latest.claim_month or '').strip():
            cm_t = (latest.claim_month or '').strip()
            if len(cm_t) >= 7 and cm_t[4] == '-':
                try:
                    target_ym_val = int(cm_t[:4]) * 12 + int(cm_t[5:7])
                except Exception:
                    target_ym_val = None

        MONTH_MAP = {'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
                     'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12}

        def _lbl_ym(lbl_str):
            parts = lbl_str.split()
            if len(parts) == 2 and parts[0].lower() in MONTH_MAP and parts[1].isdigit():
                return int(parts[1]) * 12 + MONTH_MAP[parts[0].lower()]
            return None

        result_rows = []
        for e in visible:
            d = e.to_dict()
            lbl = (e.month_label or '').strip()
            matched_c = claim_by_label.get(lbl)
            if not matched_c and ((e.claim_ref or '').strip() or (e.total_claimed or 0) > 0):
                matched_c = claim_by_id.get(e.header_id)
            row_claim_no = matched_c.claim_no if matched_c else None
            d['claimNo'] = row_claim_no

            # Treat claims individually: when viewing a specific claim_id, only show past & present claims (<= target claim)
            is_future = False
            if target_claim_no is not None:
                if row_claim_no is not None:
                    is_future = row_claim_no > target_claim_no
                else:
                    ry = _lbl_ym(lbl)
                    if target_ym_val is not None and ry is not None:
                        is_future = ry > target_ym_val

            if is_future:
                d['claimNo'] = None
                d['claimRef'] = ''
                d['amountExclGst'] = 0
                d['gstAmount'] = 0
                d['totalClaimed'] = 0
                d['amountCertified'] = 0
                d['dateCertified'] = None
                d['amountPaid'] = 0
                d['datePaid'] = None
                d['outstanding'] = 0
                d['remarks'] = ''

            result_rows.append(d)

        return jsonify(result_rows), 200
    except Exception as ex:
        return jsonify({'error': str(ex)}), 500


@boq_bp.route('/boq/projects/<int:pid>/register/rows', methods=['POST'])
def add_register_row(pid):
    """Append an extra register row (Month N+1) for additional claim entries."""
    try:
        from calendar import month_abbr
        Project.query.get_or_404(pid)
        claims = ProgressClaimHeader.query.filter_by(project_id=pid)\
                     .order_by(ProgressClaimHeader.created_at.asc()).all()
        if not claims:
            return jsonify({'error': 'Create a claim in Setup first'}), 400

        latest = claims[-1]
        entries = ClaimRegisterEntry.query.filter_by(project_id=pid)\
                      .order_by(ClaimRegisterEntry.row_no).all()
        next_no = max((e.row_no for e in entries), default=0) + 1

        start_dt = _resolve_register_start_dt(latest)

        month = start_dt.month + (next_no - 1)
        year = start_dt.year + (month - 1) // 12
        month = ((month - 1) % 12) + 1
        label = f'{month_abbr[month]} {year}'

        d = request.get_json(silent=True) or {}
        entry = ClaimRegisterEntry(
            header_id=latest.id,
            project_id=pid,
            row_no=next_no,
            month_label=d.get('monthLabel') or label,
            is_manual=True,
        )
        db.session.add(entry)
        db.session.commit()
        return jsonify({'success': True, 'entry': entry.to_dict()}), 201
    except Exception as ex:
        db.session.rollback()
        return jsonify({'error': str(ex)}), 500


@boq_bp.route('/boq/register/<int:eid>', methods=['PUT'])
def update_register_entry(eid):
    try:
        e = ClaimRegisterEntry.query.get_or_404(eid)
        d = request.get_json()
        if 'monthLabel'      in d: e.month_label       = d['monthLabel']
        if 'claimRef'        in d: e.claim_ref         = d['claimRef']
        if 'amountExclGst'   in d: e.amount_excl_gst   = float(d['amountExclGst'] or 0)
        if 'gstAmount'       in d: e.gst_amount         = float(d['gstAmount'] or 0)
        if 'totalClaimed'    in d: e.total_claimed      = float(d['totalClaimed'] or 0)
        if 'amountCertified' in d: e.amount_certified   = float(d['amountCertified'] or 0)
        if 'dateCertified'   in d:
            e.date_certified = datetime.strptime(str(d['dateCertified'])[:10], '%Y-%m-%d').date() if d['dateCertified'] else None
        if 'amountPaid'      in d: e.amount_paid        = float(d['amountPaid'] or 0)
        if 'datePaid'        in d:
            e.date_paid = datetime.strptime(str(d['datePaid'])[:10], '%Y-%m-%d').date() if d['datePaid'] else None
        if 'remarks'         in d: e.remarks            = d['remarks']
        # Auto-calc outstanding
        e.outstanding = round((e.total_claimed or 0) - (e.amount_paid or 0), 2)
        db.session.commit()
        return jsonify({'success': True, 'entry': e.to_dict()}), 200
    except Exception as ex:
        db.session.rollback()
        return jsonify({'error': str(ex)}), 500
