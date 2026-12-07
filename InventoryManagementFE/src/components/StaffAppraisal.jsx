import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { generateAppraisalPDF } from "./generateStaffAppraisalPDF";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64 } from "../assets/invoiceLogos";
import { COMPANY_STAMP_CSS, DOC_PRINT_SCRIPT, renderCompanyStamp, printDocumentHtml } from "../assets/companyStampHelper";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5001";

const APPRAISAL_TYPES = ["Annual", "Mid-year", "Probation", "Ad-hoc"];

const STATUS_COLOR = {
  draft: "#94a3b8",
  submitted: "#f59e0b",
  approved: "#10b981",
};

const RATING_BANDS = [
  { min: 4.5, label: "Outstanding", color: "#10b981" },
  { min: 3.5, label: "Exceeds Expectations", color: "#38bdf8" },
  { min: 2.5, label: "Meets Expectations", color: "#a78bfa" },
  { min: 1.5, label: "Needs Improvement", color: "#f59e0b" },
  { min: 0,   label: "Unsatisfactory",    color: "#ef4444" },
];

const getRatingBand = (score) =>
  RATING_BANDS.find((b) => score >= b.min) || RATING_BANDS[4];

const fmt2 = (n) => (parseFloat(n) || 0).toFixed(2);
const today = () => new Date().toISOString().split("T")[0];

/* ─────────────── Style tokens ─────────────── */
const T = {
  page:   { padding: 24, backgroundColor: "#0f172a", minHeight: "100vh", color: "#e2e8f0", fontFamily: "Inter,system-ui,sans-serif" },
  card:   { backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 10, overflow: "hidden" },
  th:     { padding: "7px 10px", backgroundColor: "#111827", color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", borderBottom: "1px solid #334155", whiteSpace: "nowrap" },
  td:     { padding: "5px 8px", borderBottom: "1px solid #1e293b", color: "#e2e8f0", fontSize: 12 },
  input:  { width: "100%", backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 5, padding: "5px 8px", color: "#fff", fontSize: 12, boxSizing: "border-box", outline: "none" },
  label:  { display: "block", fontSize: 10, color: "#94a3b8", marginBottom: 3, fontWeight: 600, textTransform: "uppercase" },
  btn:    (bg) => ({ padding: "7px 14px", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer", border: "none", backgroundColor: bg, color: "#fff", display: "inline-flex", alignItems: "center", gap: 5 }),
  badge:  (s) => ({ padding: "2px 10px", borderRadius: 10, fontSize: 11, fontWeight: 600, background: `${STATUS_COLOR[s] || "#94a3b8"}22`, color: STATUS_COLOR[s] || "#94a3b8", border: `1px solid ${STATUS_COLOR[s] || "#94a3b8"}44`, textTransform: "capitalize" }),
  section:(title) => ({ background: "#1a3a6e", color: "#fff", padding: "5px 14px", fontWeight: 700, fontSize: 12 }),
};

const Field = ({ label, children }) => (
  <div>
    <label style={T.label}>{label}</label>
    {children}
  </div>
);

/* ══════════════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════════════ */
const StaffAppraisal = () => {
  const [list, setList]           = useState([]);
  const [loading, setLoading]     = useState(true);
  const [editForm, setEditForm]   = useState(null);
  const [viewOnly, setViewOnly]   = useState(false);
  const [employees, setEmployees] = useState([]);
  const [saving, setSaving]       = useState(false);
  const [err, setErr]             = useState("");
  const [ok, setOk]               = useState("");

  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else        { setOk(msg);  setTimeout(() => setOk(""),  3000); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ar, er] = await Promise.all([
        axios.get(`${API}/api/appraisals`),
        axios.get(`${API}/api/employees`),
      ]);
      setList(ar.data || []);
      setEmployees(er.data?.employees || er.data || []);
    } catch { notify("Failed to load", true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  /* ── Open / fetch full record ── */
  const openEdit = async (id, isViewOnly = false) => {
    try {
      const r = await axios.get(`${API}/api/appraisals/${id}`);
      setViewOnly(isViewOnly);
      setEditForm(r.data);
    } catch { notify("Failed to load appraisal", true); }
  };

  const deleteAppraisal = async (a) => {
    if (!window.confirm(`Delete Staff Appraisal ${a.appraisalRef}?`)) return;
    try {
      await axios.delete(`${API}/api/appraisals/${a.id}`);
      notify(`Deleted ${a.appraisalRef}`);
      if (editForm?.id === a.id) { setEditForm(null); setViewOnly(false); }
      load();
    } catch (ex) {
      notify(ex.response?.data?.error || "Delete failed", true);
    }
  };

  /* ── Create new ── */
  const createNew = async () => {
    setSaving(true);
    try {
      const r = await axios.post(`${API}/api/appraisals`, {
        employeeName: "", appraisalType: "Annual",
        periodFrom: today(), periodTo: today(), appraisalDate: today(),
      });
      setEditForm(r.data.appraisal);
      load();
    } catch (ex) { notify(ex.response?.data?.error || "Create failed", true); }
    finally { setSaving(false); }
  };

  /* ── Save ── */
  const save = async () => {
    setSaving(true);
    try {
      const r = await axios.put(`${API}/api/appraisals/${editForm.id}`, editForm);
      setEditForm(r.data.appraisal);
      notify("Saved ✓");
      load();
    } catch (ex) { notify(ex.response?.data?.error || "Save failed", true); }
    finally { setSaving(false); }
  };

  /* ── Workflow ── */
  const workflow = async (action) => {
    try {
      await axios.post(`${API}/api/appraisals/${editForm.id}/${action}`, {
        approvedBy: user.full_name || "Management",
      });
      const r = await axios.get(`${API}/api/appraisals/${editForm.id}`);
      setEditForm(r.data);
      notify(action + " done");
      load();
    } catch (ex) { notify(ex.response?.data?.error || action + " failed", true); }
  };

  /* ── Field helpers ── */
  const setH = (field, val) => setEditForm((p) => ({ ...p, [field]: val }));

  const setPartA = (idx, field, val) => {
    setEditForm((prev) => {
      const items = [...(prev.partAItems || [])];
      items[idx] = { ...items[idx], [field]: val };
      // Recalculate weighted score locally
      items[idx].weightedScore = ((items[idx].weight || 0) / 100) * parseFloat(items[idx].supervisorRating || 0);
      // Recalc Part A score
      const partAScore = items.reduce((sum, it) => sum + (parseFloat(it.weightedScore) || 0), 0);
      const partBScore = parseFloat(prev.partBScore) || 0;
      const overall = partAScore * 0.7 + partBScore * 0.3;
      return { ...prev, partAItems: items, partAScore: parseFloat(partAScore.toFixed(2)), overallScore: parseFloat(overall.toFixed(2)), overallRating: getRatingBand(overall).label };
    });
  };

  const setPartB = (idx, field, val) => {
    setEditForm((prev) => {
      const items = [...(prev.partBItems || [])];
      items[idx] = { ...items[idx], [field]: val };
      // Recalc Part B weighted
      const totalW = items.reduce((s, it) => s + (parseFloat(it.weight) || 0), 0);
      const partBScore = totalW > 0
        ? items.reduce((s, it) => s + ((parseFloat(it.weight) || 0) / totalW) * (parseFloat(it.rating) || 0), 0)
        : 0;
      items[idx].weightedScore = totalW > 0
        ? ((parseFloat(items[idx].weight) || 0) / totalW) * (parseFloat(items[idx].rating) || 0)
        : 0;
      const partAScore = parseFloat(prev.partAScore) || 0;
      const overall = partAScore * 0.7 + partBScore * 0.3;
      return { ...prev, partBItems: items, partBScore: parseFloat(partBScore.toFixed(2)), overallScore: parseFloat(overall.toFixed(2)), overallRating: getRatingBand(overall).label };
    });
  };

  const handlePrintAppraisal = (appr) => {
    if (!appr) return;
    const score = parseFloat(appr.overallScore) || 0;
    const band = getRatingBand(score);
    const itemsA = appr.partAItems || appr.partA || [];
    const partARows = itemsA.map((r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${r.criterion || r.kpi || r.description || "-"}</td>
        <td style="text-align:center;">${r.weight || 0}%</td>
        <td style="text-align:center;">${r.rating || r.selfRating || "-"}</td>
        <td>${r.remarks || r.comments || "-"}</td>
      </tr>
    `).join("") || `<tr><td colspan="5" style="text-align:center;color:#64748b;">No Part A items</td></tr>`;

    const html = `<!DOCTYPE html><html><head><title>Staff Appraisal - ${appr.appraisalRef}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #1e293b; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 10px; margin-bottom: 14px; }
        .hdr img { height: 52px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 17px; }
        .hdr-mid p { margin: 2px 0; font-size: 11px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 6px; font-weight: bold; font-size: 13px; margin-bottom: 12px; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; margin-bottom: 14px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 14px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #1e3a8a; color: #fff; }
        .score-box { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 10px 14px; font-size: 13px; display: flex; justify-content: space-between; }
        .stamp-wrap { margin-top: 24px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="hdr">
        <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" />
        <div class="hdr-mid">
          <h2>POWERQ MAX ENGINEERING PTE LTD</h2>
          <p>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | UEN: 202649167W</p>
        </div>
        <img src="${BCA_LOGO_BASE64}" alt="BCA" />
      </div>
      <div class="title-bar">STAFF PERFORMANCE APPRAISAL — ${appr.appraisalRef}</div>
      <div class="meta">
        <div><strong>Employee Name:</strong> ${appr.employeeName || "-"}</div>
        <div><strong>Employee ID:</strong> ${appr.employeeCode || "-"}</div>
        <div><strong>Designation:</strong> ${appr.designation || "-"}</div>
        <div><strong>Department:</strong> ${appr.department || "-"}</div>
        <div><strong>Appraisal Type:</strong> ${appr.appraisalType || "-"}</div>
        <div><strong>Period:</strong> ${appr.periodFrom || "-"} to ${appr.periodTo || "-"}</div>
      </div>
      <table>
        <thead><tr>
          <th style="text-align:center;">No.</th><th>KPI / Criterion</th><th style="text-align:center;">Weight</th>
          <th style="text-align:center;">Rating</th><th>Remarks</th>
        </tr></thead>
        <tbody>${partARows}</tbody>
      </table>
      <div class="score-box">
        <div><strong>Overall Score:</strong> ${fmt2(score)}</div>
        <div><strong>Rating:</strong> ${appr.overallRating || band.label || "-"}</div>
        <div><strong>Status:</strong> ${(appr.status || "draft").toUpperCase()}</div>
      </div>
      <div class="stamp-wrap">${renderCompanyStamp()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_Appraisal_${appr.appraisalRef}`);
  };

  const handlePrintFromList = async (id) => {
    try {
      const r = await axios.get(`${API}/api/appraisals/${id}`);
      handlePrintAppraisal(r.data);
    } catch {
      notify("Failed to load appraisal for printing", true);
    }
  };

  /* ══════════════ EDIT VIEW ══════════════ */
  if (editForm) {
    const isEditableStatus = editForm.status === "draft" || editForm.status === "submitted";
    const canEdit = !viewOnly && isEditableStatus;
    const inp = (field, type = "text") => (
      <input type={type} style={T.input} value={editForm[field] ?? ""}
        onChange={(e) => setH(field, e.target.value)} readOnly={!canEdit} />
    );
    const ta = (field, rows = 3) => (
      <textarea rows={rows} style={{ ...T.input, resize: "vertical" }} value={editForm[field] ?? ""}
        onChange={(e) => setH(field, e.target.value)} readOnly={!canEdit} />
    );

    const overall = parseFloat(editForm.overallScore) || 0;
    const band = getRatingBand(overall);

    return (
      <div style={T.page}>
        {/* ── Toolbar ── */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#fff" }}>Staff Appraisal — {editForm.appraisalRef}</div>
            <div style={{ fontSize: 12, color: "#94a3b8" }}>
              {editForm.employeeName} · <span style={T.badge(editForm.status)}>{editForm.status}</span>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={T.btn("#334155")} onClick={() => { setEditForm(null); setViewOnly(false); }}>← Back</button>
            {viewOnly && isEditableStatus && <button style={T.btn("#0f766e")} onClick={() => setViewOnly(false)}>✏️ Edit</button>}
            {canEdit && <button style={T.btn("#2563eb")} onClick={save} disabled={saving}>{saving ? "Saving..." : "💾 Save"}</button>}
            <button style={T.btn("#dc2626")} onClick={() => generateAppraisalPDF(editForm)}>📄 Export PDF</button>
            <button style={T.btn("#7c3aed")} onClick={() => handlePrintAppraisal(editForm)}>🖨️ Print</button>
            <button style={T.btn("#991b1b")} onClick={() => deleteAppraisal(editForm)}>🗑️ Delete</button>
            {editForm.status === "draft" && <button style={T.btn("#0891b2")} onClick={() => workflow("submit")}>Submit</button>}
            {editForm.status === "submitted" && <button style={T.btn("#7c3aed")} onClick={() => workflow("approve")}>✓ Approve</button>}
          </div>
        </div>

        {err && <div style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171", padding: "8px 14px", borderRadius: 8, marginBottom: 12, fontSize: 12 }}>{err}</div>}
        {ok  && <div style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", padding: "8px 14px", borderRadius: 8, marginBottom: 12, fontSize: 12 }}>{ok}</div>}

        {/* ── Company header ── */}
        <div style={{ background: "#002060", color: "#fff", textAlign: "center", padding: "8px 16px", borderRadius: "6px 6px 0 0" }}>
          <div style={{ fontSize: 14, fontWeight: 800 }}>POWERQ MAX ENGINEERING PTE LTD</div>
          <div style={{ fontSize: 10, color: "#b0c8f0" }}>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | UEN: 202649167W</div>
          <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>STAFF PERFORMANCE APPRAISAL</div>
        </div>

        {/* ── HEADER FIELDS ── */}
        <div style={{ ...T.card, borderRadius: "0 0 0 0", padding: 16, marginBottom: 0 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12 }}>
            <Field label="Employee Name">{inp("employeeName")}</Field>
            <Field label="Employee ID">{inp("employeeCode")}</Field>
            <Field label="Designation">{inp("designation")}</Field>
            <Field label="Department">{inp("department")}</Field>
            <Field label="Appraiser">{inp("appraiser")}</Field>
            <Field label="Appraisal Type">
              <select style={T.input} value={editForm.appraisalType || "Annual"}
                onChange={(e) => setH("appraisalType", e.target.value)} disabled={!canEdit}>
                {APPRAISAL_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </Field>
            <Field label="Period From">{inp("periodFrom", "date")}</Field>
            <Field label="Period To">{inp("periodTo", "date")}</Field>
            <Field label="Date Joined">{inp("dateJoined", "date")}</Field>
            <Field label="Appraisal Date">{inp("appraisalDate", "date")}</Field>
          </div>
        </div>

        {/* ══ PART A — Core Competencies ══ */}
        <div style={T.section()}>PART A — CORE COMPETENCIES (Weight: 70% of Overall Score)</div>
        <div style={{ ...T.card, borderRadius: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {["#", "Competency", "Weight %", "What 'Good' Looks Like", "Self Rating (1–5)", "Supervisor Rating (1–5)", "Weighted Score"].map((h) => (
                  <th key={h} style={T.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(editForm.partAItems || []).map((item, idx) => (
                <tr key={item.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                  <td style={{ ...T.td, textAlign: "center", color: "#64748b", width: 24 }}>{item.itemNo}</td>
                  <td style={{ ...T.td, fontWeight: 600, color: "#93c5fd", minWidth: 160 }}>{item.competency}</td>
                  <td style={{ ...T.td, textAlign: "center", color: "#f59e0b", width: 70 }}>{item.weight}%</td>
                  <td style={{ ...T.td, color: "#64748b", fontSize: 11, minWidth: 200 }}>{item.goodLooksLike}</td>
                  <td style={{ ...T.td, width: 110 }}>
                    <select style={{ ...T.input, width: 90 }} value={item.selfRating || ""} disabled={!canEdit}
                      onChange={(e) => setPartA(idx, "selfRating", parseFloat(e.target.value) || 0)}>
                      <option value="">—</option>
                      {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </td>
                  <td style={{ ...T.td, width: 130 }}>
                    <select style={{ ...T.input, width: 90 }} value={item.supervisorRating || ""} disabled={!canEdit}
                      onChange={(e) => setPartA(idx, "supervisorRating", parseFloat(e.target.value) || 0)}>
                      <option value="">—</option>
                      {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </td>
                  <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981", width: 100 }}>
                    {fmt2(item.weightedScore)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: "#1e293b" }}>
                <td colSpan={6} style={{ padding: "7px 10px", fontWeight: 700, color: "#fff", fontSize: 12 }}>Part A Score (out of 5)</td>
                <td style={{ padding: "7px 8px", textAlign: "right", fontWeight: 800, color: "#10b981", fontSize: 14 }}>
                  {fmt2(editForm.partAScore)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* ══ PART B — Goals / KPIs ══ */}
        <div style={{ ...T.section(), marginTop: 12 }}>PART B — GOALS / KPIs (Weight: 30% of Overall Score)</div>
        <div style={{ ...T.card, borderRadius: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                {["#", "Goal / KPI", "Result Achieved", "Weight %", "Target", "Rating (1–5)", "Weighted Score"].map((h) => (
                  <th key={h} style={T.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(editForm.partBItems || []).map((item, idx) => (
                <tr key={item.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                  <td style={{ ...T.td, textAlign: "center", color: "#64748b", width: 24 }}>{item.itemNo}</td>
                  <td style={T.td}>
                    <input style={{ ...T.input, minWidth: 160 }} value={item.goal || ""} readOnly={!canEdit}
                      onChange={(e) => setPartB(idx, "goal", e.target.value)} />
                  </td>
                  <td style={T.td}>
                    <input style={{ ...T.input, minWidth: 150 }} value={item.resultAchieved || ""} readOnly={!canEdit}
                      onChange={(e) => setPartB(idx, "resultAchieved", e.target.value)} />
                  </td>
                  <td style={{ ...T.td, width: 80 }}>
                    <input type="number" min={0} max={100} style={{ ...T.input, width: 70 }} value={item.weight || ""} readOnly={!canEdit}
                      onChange={(e) => setPartB(idx, "weight", e.target.value)} />
                  </td>
                  <td style={{ ...T.td, width: 120 }}>
                    <input style={{ ...T.input, width: 110 }} value={item.target || ""} readOnly={!canEdit}
                      onChange={(e) => setPartB(idx, "target", e.target.value)} />
                  </td>
                  <td style={{ ...T.td, width: 110 }}>
                    <select style={{ ...T.input, width: 90 }} value={item.rating || ""} disabled={!canEdit}
                      onChange={(e) => setPartB(idx, "rating", parseFloat(e.target.value) || 0)}>
                      <option value="">—</option>
                      {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                  </td>
                  <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981", width: 100 }}>
                    {fmt2(item.weightedScore)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ background: "#1e293b" }}>
                <td colSpan={6} style={{ padding: "7px 10px", fontWeight: 700, color: "#fff", fontSize: 12 }}>Part B Score (out of 5)</td>
                <td style={{ padding: "7px 8px", textAlign: "right", fontWeight: 800, color: "#10b981", fontSize: 14 }}>
                  {fmt2(editForm.partBScore)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* ── Overall score ── */}
        <div style={{ ...T.card, borderRadius: 0, padding: 16, marginTop: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
            <div style={{ display: "flex", gap: 24, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Part A (70%)</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: "#38bdf8" }}>{fmt2(editForm.partAScore)}</div>
              </div>
              <div style={{ color: "#334155", fontSize: 24, alignSelf: "center" }}>+</div>
              <div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Part B (30%)</div>
                <div style={{ fontSize: 20, fontWeight: 800, color: "#a78bfa" }}>{fmt2(editForm.partBScore)}</div>
              </div>
              <div style={{ color: "#334155", fontSize: 24, alignSelf: "center" }}>=</div>
              <div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Overall Score</div>
                <div style={{ fontSize: 24, fontWeight: 900, color: band.color }}>{fmt2(overall)} / 5.00</div>
              </div>
            </div>
            <div style={{ background: `${band.color}22`, border: `2px solid ${band.color}`, borderRadius: 8, padding: "10px 20px", textAlign: "center" }}>
              <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 600 }}>OVERALL RATING</div>
              <div style={{ fontSize: 16, fontWeight: 800, color: band.color }}>{band.label}</div>
            </div>
          </div>
          <div style={{ marginTop: 12, fontSize: 11, color: "#64748b" }}>
            Rating bands: &nbsp;
            {[{ min: 4.5, l: "Outstanding" }, { min: 3.5, l: "Exceeds" }, { min: 2.5, l: "Meets" }, { min: 1.5, l: "Needs Improvement" }, { min: 0, l: "Unsatisfactory" }].map((b, i) => (
              <span key={i} style={{ marginRight: 12 }}><b style={{ color: getRatingBand(b.min).color }}>{b.min}+</b> = {b.l}</span>
            ))}
          </div>
        </div>

        {/* ══ PART C ══ */}
        <div style={{ ...T.section(), marginTop: 12 }}>PART C — QUALITATIVE ASSESSMENT</div>
        <div style={{ ...T.card, borderRadius: 0, padding: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            <Field label="Key Strengths">{ta("keyStrengths", 3)}</Field>
            <Field label="Areas for Improvement">{ta("areasImprovement", 3)}</Field>
            <Field label="Training / Development Needed">{ta("trainingNeeded", 3)}</Field>
            <Field label="Goals for Next Appraisal Period">{ta("goalsNextPeriod", 3)}</Field>
            <div style={{ gridColumn: "1/-1" }}>
              <Field label="Employee's Comments">{ta("employeeComments", 3)}</Field>
            </div>
          </div>
        </div>

        {/* ══ PART D ══ */}
        <div style={{ ...T.section(), marginTop: 12 }}>PART D — MANAGEMENT RECOMMENDATION</div>
        <div style={{ ...T.card, borderRadius: 0, padding: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr", gap: 14 }}>
            <Field label="Recommendation">{ta("recommendation", 3)}</Field>
            <Field label="Increment / Bonus (amount or %)">{inp("incrementBonus")}</Field>
            <Field label="Effective Date">{inp("effectiveDate", "date")}</Field>
          </div>
        </div>

        {/* ── Signatures ── */}
        <div style={{ ...T.card, padding: 16, marginTop: 12, borderRadius: 8 }}>
          <div style={{ display: "flex", gap: 16 }}>
            {["Employee", "Appraiser / Supervisor", "Management"].map((title) => (
              <div key={title} style={{ flex: 1, border: "1px solid #334155", borderRadius: 6, padding: "10px 12px" }}>
                <div style={{ fontWeight: 700, color: "#93c5fd", fontSize: 11, marginBottom: 20 }}>{title}</div>
                <div style={{ borderBottom: "1px solid #475569", marginBottom: 4 }}>&nbsp;</div>
                <div style={{ fontSize: 10, color: "#64748b" }}>Signature</div>
                <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 6 }}>Name: _____________ &nbsp; Date: _____________</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ══════════════ LIST VIEW ══════════════ */
  return (
    <div style={T.page}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#fff" }}>Staff Appraisals</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>Performance Appraisal Register</div>
        </div>
        <button style={T.btn("#2563eb")} onClick={createNew} disabled={saving}>+ New Appraisal</button>
      </div>

      {err && <div style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171", padding: "8px 14px", borderRadius: 8, marginBottom: 12, fontSize: 12 }}>{err}</div>}
      {ok  && <div style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", padding: "8px 14px", borderRadius: 8, marginBottom: 12, fontSize: 12 }}>{ok}</div>}

      <div style={T.card}>
        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>Loading...</div>
        ) : list.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>No appraisals yet.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                {["Ref", "Employee", "Designation", "Type", "Period", "Overall Score", "Rating", "Status", "Actions"].map((h) => (
                  <th key={h} style={T.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((a) => {
                const band = getRatingBand(parseFloat(a.overallScore) || 0);
                return (
                  <tr key={a.id}>
                    <td style={{ ...T.td, color: "#38bdf8", fontWeight: 600 }}>{a.appraisalRef}</td>
                    <td style={T.td}>{a.employeeName}</td>
                    <td style={{ ...T.td, color: "#94a3b8" }}>{a.designation}</td>
                    <td style={{ ...T.td, color: "#a78bfa" }}>{a.appraisalType}</td>
                    <td style={{ ...T.td, color: "#94a3b8" }}>{a.periodFrom} → {a.periodTo}</td>
                    <td style={{ ...T.td, fontWeight: 800, color: band.color, textAlign: "center" }}>{fmt2(a.overallScore)}</td>
                    <td style={{ ...T.td, color: band.color, fontWeight: 600 }}>{a.overallRating || "—"}</td>
                    <td style={T.td}><span style={T.badge(a.status)}>{a.status}</span></td>
                    <td style={{ ...T.td, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button style={T.btn("#334155")} onClick={() => openEdit(a.id, true)}>👁️ View</button>
                      <button style={T.btn("#0f766e")} onClick={() => openEdit(a.id, false)}>✏️ Edit</button>
                      <button style={T.btn("#7c3aed")} onClick={() => handlePrintFromList(a.id)}>🖨️ Print</button>
                      <button style={T.btn("#dc2626")} onClick={() => deleteAppraisal(a)}>🗑️ Delete</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default StaffAppraisal;
