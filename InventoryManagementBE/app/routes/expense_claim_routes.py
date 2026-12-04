from flask import Blueprint, request, jsonify
from app.models.expense_claim import ExpenseClaim, ExpenseClaimLine, CATEGORIES
from app.models.employee import Employee
from app import db
from datetime import datetime

expense_claim_bp = Blueprint('expense_claim_bp', __name__)


def _ref():
    n = ExpenseClaim.query.count() + 1
    ref = f"EXP-{n:04d}"
    while ExpenseClaim.query.filter_by(claim_ref=ref).first():
        n += 1
        ref = f"EXP-{n:04d}"
    return ref


def _ensure_20_lines(claim):
    existing = {ln.line_no for ln in claim.lines}
    for i in range(1, 21):
        if i not in existing:
            db.session.add(ExpenseClaimLine(claim_id=claim.id, line_no=i))


# LIST
@expense_claim_bp.route('/expense-claims', methods=['GET'])
def list_claims():
    try:
        emp_id = request.args.get('employee_id', type=int)
        status = request.args.get('status')
        q = ExpenseClaim.query
        if emp_id:  q = q.filter_by(employee_id=emp_id)
        if status:  q = q.filter_by(status=status)
        claims = q.order_by(ExpenseClaim.created_at.desc()).all()
        return jsonify([c.to_dict() for c in claims]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# GET single
@expense_claim_bp.route('/expense-claims/<int:cid>', methods=['GET'])
def get_claim(cid):
    try:
        c = ExpenseClaim.query.get_or_404(cid)
        return jsonify(c.to_dict(include_lines=True)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# CREATE
@expense_claim_bp.route('/expense-claims', methods=['POST'])
def create_claim():
    try:
        d = request.get_json()
        emp = Employee.query.get(d['employeeId']) if d.get('employeeId') else None
        claim = ExpenseClaim(
            claim_ref      = _ref(),
            employee_id    = emp.id if emp else None,
            employee_name  = d.get('employeeName') or (emp.full_name if emp else ''),
            employee_code  = d.get('employeeCode') or (emp.employee_id if emp else ''),
            designation    = d.get('designation') or (emp.designation if emp else ''),
            claim_month    = d.get('claimMonth', ''),
            vehicle_no     = d.get('vehicleNo', ''),
            paynow_bank    = d.get('paynowBank', ''),
            cash_advance   = float(d.get('cashAdvance', 0)),
            notes          = d.get('notes', ''),
            status         = 'draft',
        )
        db.session.add(claim)
        db.session.flush()
        _ensure_20_lines(claim)
        claim.recalc()
        db.session.commit()
        return jsonify({'success': True, 'claim': claim.to_dict(include_lines=True)}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# UPDATE header + lines
@expense_claim_bp.route('/expense-claims/<int:cid>', methods=['PUT'])
def update_claim(cid):
    try:
        claim = ExpenseClaim.query.get_or_404(cid)
        if claim.status not in ('draft', 'submitted'):
            return jsonify({'error': 'Cannot edit in current status'}), 400
        d = request.get_json()
        for field, col in [('employeeName','employee_name'),('employeeCode','employee_code'),
                           ('designation','designation'),('claimMonth','claim_month'),
                           ('vehicleNo','vehicle_no'),('paynowBank','paynow_bank'),('notes','notes')]:
            if field in d: setattr(claim, col, d[field])
        if 'cashAdvance' in d: claim.cash_advance = float(d['cashAdvance'])

        # Update lines
        for row in d.get('lines', []):
            ln = ExpenseClaimLine.query.get(row['id'])
            if ln and ln.claim_id == cid:
                if 'date'        in row and row['date']:
                    ln.date = datetime.strptime(row['date'], '%Y-%m-%d').date()
                elif 'date' in row:
                    ln.date = None
                for f, c in [('project','project'),('category','category'),
                              ('description','description'),('receiptNo','receipt_no')]:
                    if f in row: setattr(ln, c, row[f])
                if 'amount' in row: ln.amount = float(row['amount'] or 0)

        claim.recalc()
        db.session.commit()
        return jsonify({'success': True, 'claim': claim.to_dict(include_lines=True)}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# DELETE
@expense_claim_bp.route('/expense-claims/<int:cid>', methods=['DELETE'])
def delete_claim(cid):
    try:
        claim = ExpenseClaim.query.get_or_404(cid)
        if claim.status != 'draft':
            return jsonify({'error': 'Only draft claims can be deleted'}), 400
        db.session.delete(claim)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# WORKFLOW
@expense_claim_bp.route('/expense-claims/<int:cid>/submit', methods=['POST'])
def submit(cid):
    try:
        claim = ExpenseClaim.query.get_or_404(cid)
        if claim.status != 'draft': return jsonify({'error': 'Not in draft'}), 400
        claim.status = 'submitted'
        claim.submitted_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'success': True, 'status': claim.status}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


@expense_claim_bp.route('/expense-claims/<int:cid>/verify', methods=['POST'])
def verify(cid):
    try:
        claim = ExpenseClaim.query.get_or_404(cid)
        if claim.status != 'submitted': return jsonify({'error': 'Not submitted'}), 400
        d = request.get_json() or {}
        claim.status = 'verified'
        claim.verified_by = d.get('verifiedBy', 'Supervisor')
        claim.verified_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'success': True, 'status': claim.status}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


@expense_claim_bp.route('/expense-claims/<int:cid>/approve', methods=['POST'])
def approve(cid):
    try:
        claim = ExpenseClaim.query.get_or_404(cid)
        if claim.status not in ('submitted', 'verified'): return jsonify({'error': 'Cannot approve'}), 400
        d = request.get_json() or {}
        claim.status = 'approved'
        claim.approved_by = d.get('approvedBy', 'Management')
        claim.approved_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'success': True, 'status': claim.status}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


@expense_claim_bp.route('/expense-claims/<int:cid>/pay', methods=['POST'])
def mark_paid(cid):
    try:
        claim = ExpenseClaim.query.get_or_404(cid)
        if claim.status != 'approved': return jsonify({'error': 'Not approved'}), 400
        d = request.get_json() or {}
        claim.status = 'paid'
        if d.get('paidOn'):
            claim.paid_on = datetime.strptime(d['paidOn'], '%Y-%m-%d').date()
        claim.payment_mode = d.get('paymentMode', '')
        claim.payment_ref  = d.get('paymentRef', '')
        db.session.commit()
        return jsonify({'success': True, 'status': claim.status}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


# GET categories list
@expense_claim_bp.route('/expense-claims/categories', methods=['GET'])
def get_categories():
    return jsonify(CATEGORIES), 200
