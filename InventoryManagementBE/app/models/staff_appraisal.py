from app import db
from datetime import datetime

COMPETENCIES = [
    ("Quality of work",                    "Neat, correct installation; little rework; passes inspection first time", 15),
    ("Technical skill & knowledge",        "Reads drawings, knows codes, uses tools and testers correctly", 15),
    ("Safety (WSH) compliance",            "Wears PPE, follows permit-to-work, LOTO and work-at-height rules", 15),
    ("Productivity & timeliness",          "Completes jobs within the planned time; meets deadlines", 10),
    ("Attendance & punctuality",           "On time; few unplanned absences; informs in advance", 10),
    ("Teamwork",                           "Helps colleagues, shares workload, works well with other trades", 10),
    ("Customer service & communication",   "Polite with clients; reports clearly; completes service reports", 10),
    ("Initiative & problem solving",       "Finds and fixes problems without being told; suggests improvements", 5),
    ("Company procedures & paperwork",     "Follows SOPs; cash bills, claims and reports are complete", 5),
    ("Care of tools, vehicles & materials","Keeps tools/van clean and safe; minimal waste", 5),
]

RATING_BANDS = [
    (4.50, "Outstanding"),
    (3.50, "Exceeds Expectations"),
    (2.50, "Meets Expectations"),
    (1.50, "Needs Improvement"),
    (0.00, "Unsatisfactory"),
]


def get_rating_label(score):
    for threshold, label in RATING_BANDS:
        if score >= threshold:
            return label
    return "Unsatisfactory"


class StaffAppraisal(db.Model):
    __tablename__ = 'staff_appraisals'

    id                  = db.Column(db.Integer, primary_key=True)
    appraisal_ref       = db.Column(db.String(50), unique=True, nullable=False)

    # Header
    employee_id         = db.Column(db.Integer, db.ForeignKey('employees.id'), nullable=True)
    employee_name       = db.Column(db.String(200), nullable=False)
    employee_code       = db.Column(db.String(50))
    designation         = db.Column(db.String(100))
    department          = db.Column(db.String(100))
    appraiser           = db.Column(db.String(200))
    appraisal_type      = db.Column(db.String(50))   # Annual/Mid-year/Probation/Ad-hoc
    period_from         = db.Column(db.Date)
    period_to           = db.Column(db.Date)
    date_joined         = db.Column(db.Date)
    appraisal_date      = db.Column(db.Date)

    # Scores
    part_a_score        = db.Column(db.Float, default=0)   # out of 5
    part_b_score        = db.Column(db.Float, default=0)   # out of 5
    overall_score       = db.Column(db.Float, default=0)   # Part A 70% + Part B 30%
    overall_rating      = db.Column(db.String(50))

    # Part C
    key_strengths       = db.Column(db.Text)
    areas_improvement   = db.Column(db.Text)
    training_needed     = db.Column(db.Text)
    goals_next_period   = db.Column(db.Text)
    employee_comments   = db.Column(db.Text)

    # Part D
    recommendation      = db.Column(db.Text)
    increment_bonus     = db.Column(db.String(200))
    effective_date      = db.Column(db.Date)

    # Workflow
    status              = db.Column(db.String(20), default='draft')
    submitted_at        = db.Column(db.DateTime)
    approved_by         = db.Column(db.String(100))
    approved_at         = db.Column(db.DateTime)

    created_at          = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at          = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    employee            = db.relationship('Employee', backref=db.backref('appraisals', lazy=True))
    part_a_items        = db.relationship('AppraisalPartA', backref='appraisal', lazy=True,
                                          cascade='all, delete-orphan', order_by='AppraisalPartA.item_no')
    part_b_items        = db.relationship('AppraisalPartB', backref='appraisal', lazy=True,
                                          cascade='all, delete-orphan', order_by='AppraisalPartB.item_no')

    def recalc(self):
        # Part A: weighted score = weight% × supervisor_rating / 100 → sum → out of 5
        a_score = sum(
            (float(i.weight or 0) / 100) * float(i.supervisor_rating or 0)
            for i in self.part_a_items
        )
        self.part_a_score = round(a_score, 2)

        # Part B: weighted score = (weight% / total_b_weight) × rating
        total_b_weight = sum(float(i.weight or 0) for i in self.part_b_items)
        if total_b_weight > 0:
            b_score = sum(
                (float(i.weight or 0) / total_b_weight) * float(i.rating or 0)
                for i in self.part_b_items
            )
        else:
            b_score = 0
        self.part_b_score = round(b_score, 2)

        # Overall: Part A 70% + Part B 30%
        self.overall_score  = round(self.part_a_score * 0.7 + self.part_b_score * 0.3, 2)
        self.overall_rating = get_rating_label(self.overall_score)

    def to_dict(self, include_parts=False):
        d = {
            'id': self.id, 'appraisalRef': self.appraisal_ref,
            'employeeId': self.employee_id, 'employeeName': self.employee_name,
            'employeeCode': self.employee_code, 'designation': self.designation,
            'department': self.department, 'appraiser': self.appraiser,
            'appraisalType': self.appraisal_type,
            'periodFrom': self.period_from.isoformat() if self.period_from else None,
            'periodTo': self.period_to.isoformat() if self.period_to else None,
            'dateJoined': self.date_joined.isoformat() if self.date_joined else None,
            'appraisalDate': self.appraisal_date.isoformat() if self.appraisal_date else None,
            'partAScore': self.part_a_score, 'partBScore': self.part_b_score,
            'overallScore': self.overall_score, 'overallRating': self.overall_rating,
            'keyStrengths': self.key_strengths, 'areasImprovement': self.areas_improvement,
            'trainingNeeded': self.training_needed, 'goalsNextPeriod': self.goals_next_period,
            'employeeComments': self.employee_comments,
            'recommendation': self.recommendation, 'incrementBonus': self.increment_bonus,
            'effectiveDate': self.effective_date.isoformat() if self.effective_date else None,
            'status': self.status,
            'submittedAt': self.submitted_at.isoformat() if self.submitted_at else None,
            'approvedBy': self.approved_by,
            'approvedAt': self.approved_at.isoformat() if self.approved_at else None,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }
        if include_parts:
            d['partAItems'] = [i.to_dict() for i in self.part_a_items]
            d['partBItems'] = [i.to_dict() for i in self.part_b_items]
        return d


class AppraisalPartA(db.Model):
    __tablename__ = 'appraisal_part_a'

    id               = db.Column(db.Integer, primary_key=True)
    appraisal_id     = db.Column(db.Integer, db.ForeignKey('staff_appraisals.id'), nullable=False)
    item_no          = db.Column(db.Integer, nullable=False)   # 1-10
    competency       = db.Column(db.String(200))
    good_looks_like  = db.Column(db.Text)
    weight           = db.Column(db.Float, default=0)          # e.g. 15
    self_rating      = db.Column(db.Float, default=0)          # 1-5
    supervisor_rating= db.Column(db.Float, default=0)          # 1-5
    weighted_score   = db.Column(db.Float, default=0)          # weight/100 × supervisor_rating

    def calc(self):
        self.weighted_score = round((float(self.weight or 0) / 100) * float(self.supervisor_rating or 0), 2)

    def to_dict(self):
        return {
            'id': self.id, 'appraisalId': self.appraisal_id, 'itemNo': self.item_no,
            'competency': self.competency, 'goodLooksLike': self.good_looks_like,
            'weight': self.weight, 'selfRating': self.self_rating,
            'supervisorRating': self.supervisor_rating, 'weightedScore': self.weighted_score,
        }


class AppraisalPartB(db.Model):
    __tablename__ = 'appraisal_part_b'

    id              = db.Column(db.Integer, primary_key=True)
    appraisal_id    = db.Column(db.Integer, db.ForeignKey('staff_appraisals.id'), nullable=False)
    item_no         = db.Column(db.Integer, nullable=False)   # 1-5
    goal            = db.Column(db.Text)
    result_achieved = db.Column(db.Text)
    weight          = db.Column(db.Float, default=0)
    target          = db.Column(db.String(200))
    rating          = db.Column(db.Float, default=0)          # 1-5
    weighted_score  = db.Column(db.Float, default=0)

    def to_dict(self):
        return {
            'id': self.id, 'appraisalId': self.appraisal_id, 'itemNo': self.item_no,
            'goal': self.goal, 'resultAchieved': self.result_achieved,
            'weight': self.weight, 'target': self.target,
            'rating': self.rating, 'weightedScore': self.weighted_score,
        }


def ensure_appraisal_schema(engine=None):
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        for model in [StaffAppraisal, AppraisalPartA, AppraisalPartB]:
            if model.__tablename__ not in inspector.get_table_names():
                model.__table__.create(target_engine, checkfirst=True)
                print(f"Created {model.__tablename__}")
    except Exception as e:
        print(f"ensure_appraisal_schema error: {e}")
