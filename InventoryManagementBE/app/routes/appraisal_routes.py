from flask import Blueprint, request, jsonify
from app.models.staff_appraisal import (StaffAppraisal, AppraisalPartA, AppraisalPartB,
                                         COMPETENCIES, get_rating_label)
from app.models.employee import Employee
from app import db
from datetime import datetime

appraisal_bp = Blueprint('appraisal_bp', __name__)


def _ref():
    n = StaffAppraisal.query.count() + 1
    ref = f"APR-{n:04d}"
    while StaffAppraisal.query.filter_by(appraisal_ref=ref).first():
        n += 1; ref = f"APR-{n:04d}"
    return ref


def _seed_part_a(appraisal_id):
    for i, (comp, desc, weight) in enumerate(COMPETENCIES, 1):
        db.session.add(AppraisalPartA(
            appraisal_id=appraisal_id, item_no=i,
            competency=comp, good_looks_like=desc, weight=weight,
        ))


def _seed_part_b(appraisal_id):
    for i in range(1, 6):
        db.session.add(AppraisalPartB(appraisal_id=appraisal_id, item_no=i))


# LIST
@appraisal_bp.route('/appraisals', methods=['GET'])
def list_appraisals():
    try:
        emp_id = request.args.get('employee_id', type=int)
        q = StaffAppraisal.query
        if emp_id: q = q.filter_by(employee_id=emp_id)
        items = q.order_by(StaffAppraisal.created_at.desc()).all()
        return jsonify([a.to_dict() for a in items]), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# GET single
@appraisal_bp.route('/appraisals/<int:aid>', methods=['GET'])
def get_appraisal(aid):
    try:
        a = StaffAppraisal.query.get_or_404(aid)
        return jsonify(a.to_dict(include_parts=True)), 200
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# CREATE
@appraisal_bp.route('/appraisals', methods=['POST'])
def create_appraisal():
    try:
        d = request.get_json()
        emp = Employee.query.get(d['employeeId']) if d.get('employeeId') else None
        a = StaffAppraisal(
            appraisal_ref  = _ref(),
            employee_id    = emp.id if emp else None,
            employee_name  = d.get('employeeName') or (emp.full_name if emp else ''),
            employee_code  = d.get('employeeCode') or (emp.employee_id if emp else ''),
            designation    = d.get('designation') or (emp.designation if emp else ''),
            department     = d.get('department') or (emp.department if emp else ''),
            appraiser      = d.get('appraiser', ''),
            appraisal_type = d.get('appraisalType', 'Annual'),
            period_from    = datetime.strptime(d['periodFrom'], '%Y-%m-%d').date() if d.get('periodFrom') else None,
            period_to      = datetime.strptime(d['periodTo'],   '%Y-%m-%d').date() if d.get('periodTo')   else None,
            date_joined    = datetime.strptime(d['dateJoined'], '%Y-%m-%d').date() if d.get('dateJoined') else (emp.date_of_joining if emp else None),
            appraisal_date = datetime.strptime(d['appraisalDate'], '%Y-%m-%d').date() if d.get('appraisalDate') else datetime.utcnow().date(),
            status         = 'draft',
        )
        db.session.add(a)
        db.session.flush()
        _seed_part_a(a.id)
        _seed_part_b(a.id)
        db.session.flush()
        a.recalc()
        db.session.commit()
        return jsonify({'success': True, 'appraisal': a.to_dict(include_parts=True)}), 201
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# UPDATE
@appraisal_bp.route('/appraisals/<int:aid>', methods=['PUT'])
def update_appraisal(aid):
    try:
        a = StaffAppraisal.query.get_or_404(aid)
        if a.status not in ('draft', 'submitted'):
            return jsonify({'error': 'Cannot edit in current status'}), 400
        d = request.get_json()

        for field, col in [('employeeName','employee_name'),('employeeCode','employee_code'),
                           ('designation','designation'),('department','department'),
                           ('appraiser','appraiser'),('appraisalType','appraisal_type'),
                           ('keyStrengths','key_strengths'),('areasImprovement','areas_improvement'),
                           ('trainingNeeded','training_needed'),('goalsNextPeriod','goals_next_period'),
                           ('employeeComments','employee_comments'),('recommendation','recommendation'),
                           ('incrementBonus','increment_bonus')]:
            if field in d: setattr(a, col, d[field])

        for field, col in [('periodFrom','period_from'),('periodTo','period_to'),
                           ('dateJoined','date_joined'),('appraisalDate','appraisal_date'),
                           ('effectiveDate','effective_date')]:
            if field in d and d[field]:
                setattr(a, col, datetime.strptime(d[field], '%Y-%m-%d').date())

        # Update Part A
        for row in d.get('partAItems', []):
            item = AppraisalPartA.query.get(row['id'])
            if item and item.appraisal_id == aid:
                if 'selfRating'       in row: item.self_rating       = float(row['selfRating'] or 0)
                if 'supervisorRating' in row: item.supervisor_rating = float(row['supervisorRating'] or 0)
                item.calc()

        # Update Part B
        for row in d.get('partBItems', []):
            item = AppraisalPartB.query.get(row['id'])
            if item and item.appraisal_id == aid:
                for f, c in [('goal','goal'),('resultAchieved','result_achieved'),
                              ('target','target')]:
                    if f in row: setattr(item, c, row[f])
                if 'weight' in row: item.weight = float(row['weight'] or 0)
                if 'rating' in row: item.rating = float(row['rating'] or 0)
                # weighted_score calc done in recalc

        a.recalc()
        db.session.commit()
        return jsonify({'success': True, 'appraisal': a.to_dict(include_parts=True)}), 200
    except Exception as e:
        db.session.rollback()
        return jsonify({'error': str(e)}), 500


# DELETE
@appraisal_bp.route('/appraisals/<int:aid>', methods=['DELETE'])
def delete_appraisal(aid):
    try:
        a = StaffAppraisal.query.get_or_404(aid)
        if a.status != 'draft': return jsonify({'error': 'Only draft can be deleted'}), 400
        db.session.delete(a)
        db.session.commit()
        return jsonify({'success': True}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


# WORKFLOW
@appraisal_bp.route('/appraisals/<int:aid>/submit', methods=['POST'])
def submit(aid):
    try:
        a = StaffAppraisal.query.get_or_404(aid)
        if a.status != 'draft': return jsonify({'error': 'Not draft'}), 400
        a.status = 'submitted'; a.submitted_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'success': True, 'status': a.status}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


@appraisal_bp.route('/appraisals/<int:aid>/approve', methods=['POST'])
def approve(aid):
    try:
        a = StaffAppraisal.query.get_or_404(aid)
        if a.status not in ('submitted', 'draft'): return jsonify({'error': 'Cannot approve'}), 400
        d = request.get_json() or {}
        a.status = 'approved'
        a.approved_by = d.get('approvedBy', 'Management')
        a.approved_at = datetime.utcnow()
        db.session.commit()
        return jsonify({'success': True, 'status': a.status}), 200
    except Exception as e:
        db.session.rollback(); return jsonify({'error': str(e)}), 500


# GET competencies template
@appraisal_bp.route('/appraisals/competencies', methods=['GET'])
def get_competencies():
    return jsonify([{'itemNo': i+1, 'competency': c, 'goodLooksLike': d, 'weight': w}
                    for i, (c, d, w) in enumerate(COMPETENCIES)]), 200
