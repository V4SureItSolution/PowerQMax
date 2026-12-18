from app import db
from datetime import datetime


COST_TYPES = (
    'materials',
    'labour',
    'subcontractor',
    'equipment',
    'transport',
    'others',
)

COST_TYPE_LABELS = {
    'materials': 'Materials',
    'labour': 'Labour',
    'subcontractor': 'Subcontractor',
    'equipment': 'Equipment Rental',
    'transport': 'Transport',
    'others': 'Others',
}


class ProjectExpenseProject(db.Model):
    """Stores project contract value, category budgets, and alerting settings."""
    __tablename__ = 'project_expense_projects'

    id = db.Column(db.Integer, primary_key=True)
    project_no = db.Column(db.String(80), unique=True, nullable=False, index=True)
    project_name = db.Column(db.String(255), nullable=False, default='')
    client_name = db.Column(db.String(255), default='')
    quotation_no = db.Column(db.String(80), default='')
    work_completion_no = db.Column(db.String(80), default='')
    contract_value = db.Column(db.Float, default=0.0)  # Before GST

    # Category Budgets (Quote)
    budget_materials = db.Column(db.Float, default=0.0)
    budget_labour = db.Column(db.Float, default=0.0)
    budget_subcontractor = db.Column(db.Float, default=0.0)
    budget_equipment = db.Column(db.Float, default=0.0)
    budget_transport = db.Column(db.Float, default=0.0)
    budget_others = db.Column(db.Float, default=0.0)

    alert_threshold = db.Column(db.Float, default=90.0)  # % threshold for overspending alerts
    status = db.Column(db.String(30), default='active')  # active | completed | on_hold
    notes = db.Column(db.Text, default='')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    items = db.relationship(
        'ProjectExpenseItem',
        backref='project_record',
        lazy=True,
        cascade='all, delete-orphan',
        order_by='ProjectExpenseItem.expense_date.desc(), ProjectExpenseItem.id.desc()',
    )

    def budgets_map(self):
        return {
            'materials': round(float(self.budget_materials or 0.0), 2),
            'labour': round(float(self.budget_labour or 0.0), 2),
            'subcontractor': round(float(self.budget_subcontractor or 0.0), 2),
            'equipment': round(float(self.budget_equipment or 0.0), 2),
            'transport': round(float(self.budget_transport or 0.0), 2),
            'others': round(float(self.budget_others or 0.0), 2),
        }

    def compute_summary(self, gst_registered=True):
        budgets = self.budgets_map()
        actuals = {k: 0.0 for k in COST_TYPES}
        excl_totals = {k: 0.0 for k in COST_TYPES}
        gst_totals = {k: 0.0 for k in COST_TYPES}
        counts = {k: 0 for k in COST_TYPES}

        for item in (self.items or []):
            ctype = (item.cost_type or 'others').strip().lower()
            if ctype not in actuals:
                ctype = 'others'
            eff = item.effective_cost(gst_registered)
            actuals[ctype] += eff
            excl_totals[ctype] += float(item.amount_excl_gst or 0.0)
            gst_totals[ctype] += float(item.gst_amount or 0.0)
            counts[ctype] += 1

        actuals = {k: round(v, 2) for k, v in actuals.items()}
        excl_totals = {k: round(v, 2) for k, v in excl_totals.items()}
        gst_totals = {k: round(v, 2) for k, v in gst_totals.items()}

        total_cost = round(sum(actuals.values()), 2)
        total_budget = round(sum(budgets.values()), 2)
        contract_val = round(float(self.contract_value or 0.0), 2)
        profit = round(contract_val - total_cost, 2)
        profit_margin = round((profit / contract_val) * 100.0, 1) if contract_val > 0 else 0.0
        threshold = float(self.alert_threshold if self.alert_threshold is not None else 90.0)

        alerts = []
        budget_vs_actual = []
        for k in COST_TYPES:
            b = budgets[k]
            a = actuals[k]
            diff = round(a - b, 2)
            pct = round((a / b) * 100.0, 1) if b > 0 else (100.0 if a > 0 else 0.0)
            over = b > 0 and a > b
            warning = b > 0 and pct >= threshold and not over
            unbudgeted_spend = b <= 0 and a > 0
            if over:
                alerts.append({
                    'costType': k,
                    'label': COST_TYPE_LABELS[k],
                    'level': 'danger',
                    'pctUsed': pct,
                    'message': f"{COST_TYPE_LABELS[k]} is over budget by ${abs(diff):,.2f} ({pct:.1f}% used)",
                })
            elif warning:
                alerts.append({
                    'costType': k,
                    'label': COST_TYPE_LABELS[k],
                    'level': 'warning',
                    'pctUsed': pct,
                    'message': f"{COST_TYPE_LABELS[k]} reached {pct:.1f}% of budget (${a:,.2f} / ${b:,.2f})",
                })
            budget_vs_actual.append({
                'costType': k,
                'label': COST_TYPE_LABELS[k],
                'budget': b,
                'actual': a,
                'difference': diff,
                'pctUsed': pct,
                'isOver': over,
                'isWarning': warning,
                'unbudgetedSpend': unbudgeted_spend,
            })

        total_pct = round((total_cost / total_budget) * 100.0, 1) if total_budget > 0 else 0.0
        if total_budget > 0 and total_cost > total_budget:
            alerts.insert(0, {
                'costType': 'total',
                'label': 'Total Project Cost',
                'level': 'danger',
                'pctUsed': total_pct,
                'message': f"Total project cost exceeded budget by ${abs(total_cost - total_budget):,.2f} ({total_pct:.1f}% used)",
            })
        elif total_budget > 0 and total_pct >= threshold:
            alerts.insert(0, {
                'costType': 'total',
                'label': 'Total Project Cost',
                'level': 'warning',
                'pctUsed': total_pct,
                'message': f"Total project cost reached {total_pct:.1f}% of budget (alert threshold: {threshold:.0f}%)",
            })

        return {
            'contractValue': contract_val,
            'totalCost': total_cost,
            'totalBudget': total_budget,
            'budgetDiff': round(total_cost - total_budget, 2),
            'profit': profit,
            'profitMargin': profit_margin,
            'actuals': actuals,
            'exclTotals': excl_totals,
            'gstTotals': gst_totals,
            'budgets': budgets,
            'counts': counts,
            'budgetVsActual': budget_vs_actual,
            'alerts': alerts,
            'totalPctUsed': total_pct,
        }

    def to_dict(self, include_items=False, gst_registered=True):
        summary = self.compute_summary(gst_registered=gst_registered)
        d = {
            'id': self.id,
            'projectNo': self.project_no,
            'projectName': self.project_name or '',
            'clientName': self.client_name or '',
            'quotationNo': self.quotation_no or '',
            'workCompletionNo': self.work_completion_no or '',
            'contractValue': summary['contractValue'],
            'budgetMaterials': round(float(self.budget_materials or 0.0), 2),
            'budgetLabour': round(float(self.budget_labour or 0.0), 2),
            'budgetSubcontractor': round(float(self.budget_subcontractor or 0.0), 2),
            'budgetEquipment': round(float(self.budget_equipment or 0.0), 2),
            'budgetTransport': round(float(self.budget_transport or 0.0), 2),
            'budgetOthers': round(float(self.budget_others or 0.0), 2),
            'alertThreshold': float(self.alert_threshold if self.alert_threshold is not None else 90.0),
            'status': self.status or 'active',
            'notes': self.notes or '',
            'itemCount': len(self.items or []),
            'gstRegistered': bool(gst_registered),
            'summary': summary,
            'createdAt': self.created_at.isoformat() if self.created_at else None,
            'updatedAt': self.updated_at.isoformat() if self.updated_at else None,
        }
        if include_items:
            d['items'] = [i.to_dict(gst_registered=gst_registered) for i in (self.items or [])]
        return d


class ProjectExpenseItem(db.Model):
    """Individual expense line under a ProjectExpenseProject (Materials, Labour, Subcon, Equipment, Transport, Others)."""
    __tablename__ = 'project_expense_items'

    id = db.Column(db.Integer, primary_key=True)
    project_id = db.Column(
        db.Integer,
        db.ForeignKey('project_expense_projects.id', ondelete='CASCADE'),
        nullable=False,
        index=True,
    )
    project_no = db.Column(db.String(80), nullable=False, default='', index=True)
    cost_type = db.Column(db.String(40), nullable=False, default='materials', index=True)
    expense_date = db.Column(db.Date, nullable=False, default=datetime.utcnow)
    vendor_or_worker = db.Column(db.String(200), default='')
    reference_no = db.Column(db.String(100), default='')
    description = db.Column(db.Text, default='')

    # Calculation details (Labour: men * days * rate; Equipment: units * days * rate)
    workers_count = db.Column(db.Float, default=1.0)
    days_or_qty = db.Column(db.Float, default=1.0)
    unit_rate = db.Column(db.Float, default=0.0)

    # Financials
    amount_excl_gst = db.Column(db.Float, default=0.0)
    gst_amount = db.Column(db.Float, default=0.0)
    total_incl_gst = db.Column(db.Float, default=0.0)

    # Source linkage
    source_module = db.Column(db.String(40), default='manual')
    source_id = db.Column(db.Integer, nullable=True)

    # Receipt attachment
    receipt_path = db.Column(db.String(300), default='')
    receipt_name = db.Column(db.String(255), default='')

    notes = db.Column(db.Text, default='')
    created_at = db.Column(db.DateTime, default=datetime.utcnow)
    updated_at = db.Column(db.DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    def effective_cost(self, gst_registered=True):
        excl = float(self.amount_excl_gst or 0.0)
        gst = float(self.gst_amount or 0.0)
        return round(excl if gst_registered else (excl + gst), 2)

    def recalc(self):
        excl = float(self.amount_excl_gst or 0.0)
        gst = float(self.gst_amount or 0.0)
        self.amount_excl_gst = round(excl, 2)
        self.gst_amount = round(gst, 2)
        self.total_incl_gst = round(excl + gst, 2)

    def to_dict(self, gst_registered=True):
        ctype = (self.cost_type or 'others').strip().lower()
        return {
            'id': self.id,
            'projectId': self.project_id,
            'projectNo': self.project_no or '',
            'costType': ctype,
            'costTypeLabel': COST_TYPE_LABELS.get(ctype, 'Others'),
            'expenseDate': self.expense_date.isoformat() if self.expense_date else None,
            'vendorOrWorker': self.vendor_or_worker or '',
            'referenceNo': self.reference_no or '',
            'description': self.description or '',
            'workersCount': float(self.workers_count if self.workers_count is not None else 1.0),
            'daysOrQty': float(self.days_or_qty if self.days_or_qty is not None else 1.0),
            'unitRate': float(self.unit_rate or 0.0),
            'amountExclGst': round(float(self.amount_excl_gst or 0.0), 2),
            'gstAmount': round(float(self.gst_amount or 0.0), 2),
            'totalInclGst': round(float(self.total_incl_gst or 0.0), 2),
            'effectiveCost': self.effective_cost(gst_registered=gst_registered),
            'sourceModule': self.source_module or 'manual',
            'sourceId': self.source_id,
            'receiptPath': self.receipt_path or '',
            'receiptName': self.receipt_name or '',
            'notes': self.notes or '',
            'createdAt': self.created_at.isoformat() if self.created_at else None,
        }


def ensure_project_expense_schema(engine=None):
    try:
        from sqlalchemy import inspect
        target_engine = engine or db.engine
        inspector = inspect(target_engine)
        existing = set(inspector.get_table_names())
        for model in (ProjectExpenseProject, ProjectExpenseItem):
            if model.__tablename__ not in existing:
                model.__table__.create(target_engine, checkfirst=True)
                print(f"Created {model.__tablename__} table")
    except Exception as e:
        print(f"Error in ensure_project_expense_schema: {e}")
