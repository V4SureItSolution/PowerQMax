import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import {
  Award, Plus, RefreshCw, Search, ArrowLeft, Eye, Pencil, Save, FileText,
  Printer, Trash2, Send, CheckCircle, User, Star, Target, MessageSquare,
  Briefcase, Clock, Info, TrendingUp
} from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { generateAppraisalPDF } from "./generateStaffAppraisalPDF";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";

const COMPANY_STAMP_CSS = `
  .pqm-stamp-block { display: inline-flex; flex-direction: column; align-items: flex-start; page-break-inside: avoid; break-inside: avoid; }
  .pqm-stamp-heading { font-weight: 700; font-size: 9pt; color: #000000 !important; margin-bottom: 4px; text-align: left; white-space: nowrap; }
  .pqm-stamp-img-wrap { width: 195px; display: flex; align-items: center; justify-content: center; margin: 2px 0 4px 0; }
  .company-stamp { width: 66px; height: 66px; object-fit: contain; mix-blend-mode: multiply; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .pqm-stamp-legend { font-size: 7.8pt; color: #666666 !important; text-align: left; white-space: nowrap; }
  @page { size: A4 portrait; margin: 0; }
  body { position: relative; margin: 0; padding: 8mm 12mm 14mm 12mm !important; box-sizing: border-box; }
  .doc-footer { position: fixed; bottom: 4mm; left: 0; right: 0; width: 100%; max-width: 780px; margin: 0 auto; text-align: center; background: transparent; padding: 4px 0; z-index: 9999; page-break-inside: avoid; }
  .doc-footer-pages { font-family: Arial, Helvetica, sans-serif; font-size: 10.5px; color: #565656 !important; line-height: 1.2; text-align: center; }
`;

const renderCompanyStampBlock = (
  title = "For PowerQ Max Engineering Pte Ltd",
  legend = "This is a computer-generated document. No signature is required."
) => `
  <div class="pqm-stamp-block">
    <div class="pqm-stamp-heading">${title}</div>
    <div class="pqm-stamp-img-wrap">
      <img src="${COMPANY_STAMP_BASE64}" alt="PowerQ Max Company Stamp" class="company-stamp" />
    </div>
    <div class="pqm-stamp-legend">${legend}</div>
  </div>
`;

const renderDocumentFooterHtml = (currentPage = 1, totalPages = 1) => `
  <div class="doc-footer">
    <div class="doc-footer-pages">Page <span class="page-current">${currentPage}</span> of <span class="page-total">${totalPages}</span></div>
  </div>
`;

const DOC_PRINT_SCRIPT = `
  <script>
    function initPrintDoc() {
      try {
        var container = document.querySelector('.invoice-container, .po-container, .do-container, .quotation-container, .appraisal-container') || document.body;
        var totalPages = Math.max(1, Math.ceil((container.scrollHeight || document.body.scrollHeight) / 1040));
        var totalEls = document.querySelectorAll('.page-total');
        for (var i = 0; i < totalEls.length; i++) totalEls[i].textContent = totalPages;
      } catch (e) {}
      try { if (document.title && window.parent && window.parent !== window) window.parent.document.title = document.title; } catch (e) {}
      setTimeout(function() { try { window.focus(); } catch (err) {} window.print(); }, 350);
    }
    if (document.readyState === 'complete') initPrintDoc(); else window.onload = initPrintDoc;
  </script>
`;

const printDocumentHtml = (printContent, documentTitle) => {
  let docTitle = documentTitle;
  if (!docTitle && printContent) {
    const match = printContent.match(/<title>([^<]+)<\/title>/i);
    if (match && match[1]) docTitle = match[1].trim();
  }
  if (docTitle && printContent && /<title>[^<]*<\/title>/i.test(printContent)) {
    printContent = printContent.replace(/<title>[^<]*<\/title>/i, `<title>${docTitle}</title>`);
  }
  const originalTitle = document.title || "PowerQMax";
  let titleRestored = false;
  const restoreTitle = () => {
    if (titleRestored) return;
    titleRestored = true;
    document.title = originalTitle;
    window.removeEventListener('afterprint', restoreTitle);
    const existingFrame = document.getElementById('print-clean-iframe');
    if (existingFrame && existingFrame.contentWindow) {
      try { existingFrame.contentWindow.removeEventListener('afterprint', restoreTitle); } catch (e) {}
    }
  };
  if (docTitle) {
    document.title = docTitle;
    window.addEventListener('afterprint', restoreTitle);
    setTimeout(restoreTitle, 60000);
  }
  try {
    let printFrame = document.getElementById('print-clean-iframe');
    if (printFrame) printFrame.parentNode.removeChild(printFrame);
    printFrame = document.createElement('iframe');
    printFrame.id = 'print-clean-iframe';
    Object.assign(printFrame.style, { position: 'fixed', top: '0', left: '0', width: '800px', height: '1000px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-9999' });
    document.body.appendChild(printFrame);
    if (docTitle && printFrame.contentWindow) {
      try { printFrame.contentWindow.addEventListener('afterprint', restoreTitle); } catch (e) {}
    }
    const frameDoc = printFrame.contentWindow.document;
    frameDoc.open(); frameDoc.write(printContent); frameDoc.close();
    if (docTitle) { try { frameDoc.title = docTitle; } catch (e) {} }
    if (!/window\.print\s*\(/i.test(printContent)) {
      setTimeout(() => { try { printFrame.contentWindow.focus(); printFrame.contentWindow.print(); } catch (e) {} }, 350);
    }
  } catch (err) {
    const printWin = window.open('', '_blank');
    if (printWin) { printWin.document.open(); printWin.document.write(printContent); printWin.document.close(); }
  }
};

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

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
  page:   { padding: "24px 28px", backgroundColor: "#0f172a", minHeight: "100vh", color: "#e2e8f0", fontFamily: "'Inter',system-ui,sans-serif", boxSizing: "border-box" },
  card:   { backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 12, overflow: "hidden" },
  sectionHead: { padding: "12px 16px", backgroundColor: "#111827", borderBottom: "1px solid #334155", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 },
  th:     { padding: "11px 12px", backgroundColor: "#111827", color: "#94a3b8", fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.45px", borderBottom: "1px solid #334155", whiteSpace: "nowrap", textAlign: "left" },
  td:     { padding: "10px 12px", borderBottom: "1px solid #334155", color: "#e2e8f0", fontSize: 13 },
  cellTd: { padding: "7px 9px", borderBottom: "1px solid #334155", color: "#e2e8f0", fontSize: 12.5 },
  input:  { width: "100%", backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "7px 10px", color: "#f8fafc", fontSize: 12.5, boxSizing: "border-box", outline: "none" },
  label:  { display: "block", fontSize: 10.5, color: "#94a3b8", marginBottom: 4, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.4px" },
  btn:    (bg, border = "none", color = "#fff") => ({ padding: "8px 14px", borderRadius: 8, fontSize: 12.5, fontWeight: 600, cursor: "pointer", border, backgroundColor: bg, color, display: "inline-flex", alignItems: "center", gap: 6 }),
  badge:  (s) => ({ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: `${STATUS_COLOR[s] || "#94a3b8"}20`, color: STATUS_COLOR[s] || "#94a3b8", border: `1px solid ${STATUS_COLOR[s] || "#94a3b8"}44`, textTransform: "capitalize" }),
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
  const [searchTerm, setSearchTerm]     = useState("");
  const [typeFilter, setTypeFilter]     = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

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

  const filteredList = useMemo(() => {
    return list.filter((a) => {
      if (typeFilter !== "all" && (a.appraisalType || "") !== typeFilter) return false;
      if (statusFilter !== "all" && (a.status || "draft").toLowerCase() !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hit =
          (a.appraisalRef || "").toLowerCase().includes(q) ||
          (a.employeeName || "").toLowerCase().includes(q) ||
          (a.designation || "").toLowerCase().includes(q) ||
          (a.department || "").toLowerCase().includes(q) ||
          (a.overallRating || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [list, typeFilter, statusFilter, searchTerm]);

  const kpiStats = useMemo(() => {
    const totalCount = list.length;
    const scored = list.filter((a) => parseFloat(a.overallScore) > 0);
    const avgScore = scored.length > 0
      ? scored.reduce((s, a) => s + (parseFloat(a.overallScore) || 0), 0) / scored.length
      : 0;
    const pendingCount = list.filter((a) => (a.status || "draft") !== "approved").length;
    const approvedCount = list.filter((a) => a.status === "approved").length;
    return { totalCount, avgScore, pendingCount, approvedCount };
  }, [list]);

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

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>PowerQmax_Appraisal_${appr.appraisalRef || ""}</title>
      <style>
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        body {
          font-family: Arial, Helvetica, sans-serif;
          color: #000;
          background: #fff;
          font-size: 11px;
          line-height: 1.25;
        }
        .appraisal-container {
          width: 100%;
          max-width: 780px;
          margin: 0 auto;
        }
        .header-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          margin-bottom: 4px;
        }
        .header-table td {
          border: none !important;
          padding: 0;
        }
        .header-left {
          width: 125px;
          vertical-align: middle;
          text-align: left;
        }
        .header-left img {
          width: 110px;
          height: auto;
          display: block;
        }
        .header-center {
          text-align: center;
          vertical-align: middle;
          padding: 0 4px;
        }
        .header-right {
          width: 125px;
          vertical-align: middle;
          text-align: right;
        }
        .header-right img {
          width: 68px;
          height: auto;
          display: inline-block;
        }
        .company-name {
          color: #0b2f6b !important;
          font-size: 13.5pt;
          font-weight: 800;
          letter-spacing: 0.3px;
          margin-bottom: 2px;
          text-transform: uppercase;
        }
        .company-tags {
          color: #0284c7 !important;
          font-size: 8.5pt;
          font-weight: 600;
          margin-bottom: 3px;
        }
        .company-tags span { margin: 0 1px; }
        .company-info {
          color: #555 !important;
          font-size: 8pt;
          line-height: 1.35;
        }
        .company-info strong { color: #333 !important; }
        .divider-container { margin: 6px 0 10px 0; width: 100%; }
        .divider-thick { height: 2.5px; background-color: #0b2f6b !important; width: 100%; }
        .divider-gap { height: 2px; }
        .divider-thin { height: 1px; background-color: #38bdf8 !important; width: 100%; }
        .title-bar {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          text-align: center;
          padding: 6px 10px;
          font-weight: 800;
          font-size: 12px;
          letter-spacing: 0.8px;
          margin-bottom: 12px;
          text-transform: uppercase;
        }
        .meta {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px 12px;
          font-size: 10.5px;
          margin-bottom: 12px;
          background-color: #f8fafc !important;
          padding: 9px 12px;
          border: 1px solid #cbd5e1;
        }
        table.kpi-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 10.5px;
          margin-bottom: 12px;
        }
        table.kpi-table th, table.kpi-table td {
          border: 1px solid #9ca3af;
          padding: 5px 7px;
          text-align: left;
        }
        table.kpi-table th {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          font-weight: 700;
        }
        .score-box {
          background-color: #f1f5f9 !important;
          border: 1px solid #9ca3af;
          padding: 9px 14px;
          font-size: 11px;
          display: flex;
          justify-content: space-between;
        }
        .stamp-wrap { margin-top: 20px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="appraisal-container">
        <table class="header-table">
          <tr>
            <td class="header-left">
              <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max Logo" />
            </td>
            <td class="header-center">
              <div class="company-name">POWERQ MAX ENGINEERING PTE LTD</div>
              <div class="company-tags">
                <span>Electrical</span> &bull;
                <span>BMS</span> &bull;
                <span>ELV &amp; Security</span> &bull;
                <span>Fire Alarm</span> &bull;
                <span>Renovation</span> &bull;
                <span>IT</span>
              </div>
              <div class="company-info">Company Registration No. (UEN): 202649167W</div>
              <div class="company-info">10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</div>
              <div class="company-info"><strong>Tel:</strong> +65 9860 4001 &nbsp;|&nbsp; <strong>Email:</strong> powerqmaxengineering@gmail.com</div>
            </td>
            <td class="header-right">
              <img src="${BCA_LOGO_BASE64}" alt="BCA Registered Contractor" />
            </td>
          </tr>
        </table>

        <div class="divider-container">
          <div class="divider-thick"></div>
          <div class="divider-gap"></div>
          <div class="divider-thin"></div>
        </div>

        <div class="title-bar">STAFF PERFORMANCE APPRAISAL &mdash; ${appr.appraisalRef || ""}</div>

        <div class="meta">
          <div><strong>Employee Name:</strong> ${appr.employeeName || "-"}</div>
          <div><strong>Employee ID:</strong> ${appr.employeeCode || "-"}</div>
          <div><strong>Designation:</strong> ${appr.designation || "-"}</div>
          <div><strong>Department:</strong> ${appr.department || "-"}</div>
          <div><strong>Appraisal Type:</strong> ${appr.appraisalType || "-"}</div>
          <div><strong>Period:</strong> ${appr.periodFrom || "-"} to ${appr.periodTo || "-"}</div>
        </div>
        <table class="kpi-table">
          <thead><tr>
            <th style="text-align:center;width:44px;">No.</th><th>KPI / Criterion</th><th style="text-align:center;width:68px;">Weight</th>
            <th style="text-align:center;width:68px;">Rating</th><th>Remarks</th>
          </tr></thead>
          <tbody>${partARows}</tbody>
        </table>
        <div class="score-box">
          <div><strong>Overall Score:</strong> ${fmt2(score)}</div>
          <div><strong>Rating:</strong> ${appr.overallRating || band.label || "-"}</div>
          <div><strong>Status:</strong> ${(appr.status || "draft").toUpperCase()}</div>
        </div>
        <div class="stamp-wrap">${renderCompanyStampBlock()}</div>
      </div>
      ${renderDocumentFooterHtml()}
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

    const handleEmployeeSelect = (nameVal) => {
      const matched = employees.find((e) => (e.name || e.full_name || "").toLowerCase() === (nameVal || "").trim().toLowerCase());
      setEditForm((p) => ({
        ...p,
        employeeName: nameVal,
        employeeCode: matched?.employee_code || matched?.employeeCode || p.employeeCode,
        designation: matched?.designation || matched?.role || p.designation,
        department: matched?.department || p.department,
        dateJoined: matched?.date_joined || matched?.dateJoined || p.dateJoined,
      }));
    };

    return (
      <div style={T.page}>
        {/* ── Toolbar ── */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button style={T.btn("#1e293b", "1px solid #334155", "#cbd5e1")} onClick={() => { setEditForm(null); setViewOnly(false); }}>
              <ArrowLeft size={15} /> Back to Appraisals
            </button>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 20, fontWeight: 800, color: "#f8fafc" }}>Staff Appraisal — {editForm.appraisalRef}</span>
                <span style={T.badge(editForm.status)}>{editForm.status}</span>
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8" }}>
                {editForm.employeeName || "Unassigned Employee"} · {editForm.appraisalType || "Annual"}
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {viewOnly && isEditableStatus && <button style={T.btn("#0f766e")} onClick={() => setViewOnly(false)}><Pencil size={14} /> Edit</button>}
            {canEdit && <button style={T.btn("#2563eb")} onClick={save} disabled={saving}><Save size={14} /> {saving ? "Saving..." : "Save"}</button>}
            <button style={T.btn("#dc2626")} onClick={() => generateAppraisalPDF(editForm)}><FileText size={14} /> Export PDF</button>
            <button style={T.btn("#7c3aed")} onClick={() => handlePrintAppraisal(editForm)}><Printer size={14} /> Print</button>
            <button style={T.btn("rgba(239,68,68,0.12)", "1px solid rgba(239,68,68,0.35)", "#f87171")} onClick={() => deleteAppraisal(editForm)}><Trash2 size={14} /> Delete</button>
            {editForm.status === "draft" && <button style={T.btn("#0891b2")} onClick={() => workflow("submit")}><Send size={14} /> Submit</button>}
            {editForm.status === "submitted" && <button style={T.btn("#10b981")} onClick={() => workflow("approve")}><CheckCircle size={14} /> Approve</button>}
          </div>
        </div>

        {err && <div style={{ background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.35)", color: "#fca5a5", padding: "10px 14px", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{err}</div>}
        {ok  && <div style={{ background: "rgba(16,185,129,0.14)", border: "1px solid rgba(16,185,129,0.35)", color: "#6ee7b7", padding: "10px 14px", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{ok}</div>}

        {/* ── Live Score Summary Strip ── */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14, marginBottom: 16 }}>
          <div style={{ ...T.card, padding: "14px 16px" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Part A — Core Competencies (70%)</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#38bdf8", marginTop: 4 }}>{fmt2(editForm.partAScore)} / 5.00</div>
          </div>
          <div style={{ ...T.card, padding: "14px 16px" }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Part B — Goals & KPIs (30%)</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#a78bfa", marginTop: 4 }}>{fmt2(editForm.partBScore)} / 5.00</div>
          </div>
          <div style={{ ...T.card, padding: "14px 16px", border: `1px solid ${band.color}55` }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Overall Weighted Score</div>
            <div style={{ fontSize: 22, fontWeight: 900, color: band.color, marginTop: 4 }}>{fmt2(overall)} / 5.00</div>
          </div>
          <div style={{ ...T.card, padding: "14px 16px", background: `${band.color}14`, border: `1px solid ${band.color}55` }}>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Performance Rating</div>
            <div style={{ fontSize: 18, fontWeight: 800, color: band.color, marginTop: 6 }}>{band.label}</div>
          </div>
        </div>

        {/* ── EMPLOYEE & APPRAISAL DETAILS ── */}
        <div style={{ ...T.card, marginBottom: 16 }}>
          <div style={T.sectionHead}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
              <User size={15} color="#38bdf8" /> Employee & Appraisal Details
            </div>
            <span style={{ fontSize: 11, color: "#64748b" }}>POWERQ MAX ENGINEERING PTE LTD</span>
          </div>
          <div style={{ padding: 16, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
            <Field label="Employee Name">
              <input
                list="sa-employee-list"
                style={T.input}
                value={editForm.employeeName ?? ""}
                onChange={(e) => handleEmployeeSelect(e.target.value)}
                readOnly={!canEdit}
                placeholder="Type or select employee"
              />
              <datalist id="sa-employee-list">
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.name || emp.full_name || ""} />
                ))}
              </datalist>
            </Field>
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
        <div style={{ ...T.card, marginBottom: 16 }}>
          <div style={T.sectionHead}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
              <Star size={15} color="#38bdf8" /> PART A — CORE COMPETENCIES (Weight: 70% of Overall Score)
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#10b981" }}>Score: {fmt2(editForm.partAScore)} / 5.00</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["#", "Competency", "Weight %", "What 'Good' Looks Like", "Self Rating (1–5)", "Supervisor Rating (1–5)", "Weighted Score"].map((h) => (
                    <th key={h} style={{ ...T.th, textAlign: h === "Weighted Score" ? "right" : (h === "#" || h === "Weight %") ? "center" : "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(editForm.partAItems || []).map((item, idx) => (
                  <tr key={item.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)" }}>
                    <td style={{ ...T.cellTd, textAlign: "center", color: "#64748b", width: 28 }}>{item.itemNo}</td>
                    <td style={{ ...T.cellTd, fontWeight: 600, color: "#93c5fd", minWidth: 165 }}>{item.competency}</td>
                    <td style={{ ...T.cellTd, textAlign: "center", color: "#fbbf24", fontWeight: 700, width: 76 }}>{item.weight}%</td>
                    <td style={{ ...T.cellTd, color: "#94a3b8", fontSize: 11.5, minWidth: 210 }}>{item.goodLooksLike}</td>
                    <td style={{ ...T.cellTd, width: 115 }}>
                      <select style={{ ...T.input, width: 92 }} value={item.selfRating || ""} disabled={!canEdit}
                        onChange={(e) => setPartA(idx, "selfRating", parseFloat(e.target.value) || 0)}>
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </td>
                    <td style={{ ...T.cellTd, width: 135 }}>
                      <select style={{ ...T.input, width: 92 }} value={item.supervisorRating || ""} disabled={!canEdit}
                        onChange={(e) => setPartA(idx, "supervisorRating", parseFloat(e.target.value) || 0)}>
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </td>
                    <td style={{ ...T.cellTd, textAlign: "right", fontWeight: 800, color: "#34d399", width: 110 }}>
                      {fmt2(item.weightedScore)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#111827" }}>
                  <td colSpan={6} style={{ padding: "10px 12px", fontWeight: 700, color: "#f8fafc", fontSize: 12.5, textAlign: "right" }}>Part A Score (out of 5)</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 800, color: "#10b981", fontSize: 14 }}>
                    {fmt2(editForm.partAScore)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* ══ PART B — Goals / KPIs ══ */}
        <div style={{ ...T.card, marginBottom: 16 }}>
          <div style={T.sectionHead}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
              <Target size={15} color="#a78bfa" /> PART B — GOALS / KPIs (Weight: 30% of Overall Score)
            </div>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#a78bfa" }}>Score: {fmt2(editForm.partBScore)} / 5.00</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  {["#", "Goal / KPI", "Result Achieved", "Weight %", "Target", "Rating (1–5)", "Weighted Score"].map((h) => (
                    <th key={h} style={{ ...T.th, textAlign: h === "Weighted Score" ? "right" : h === "#" ? "center" : "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(editForm.partBItems || []).map((item, idx) => (
                  <tr key={item.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)" }}>
                    <td style={{ ...T.cellTd, textAlign: "center", color: "#64748b", width: 28 }}>{item.itemNo}</td>
                    <td style={T.cellTd}>
                      <input style={{ ...T.input, minWidth: 165 }} value={item.goal || ""} readOnly={!canEdit}
                        onChange={(e) => setPartB(idx, "goal", e.target.value)} placeholder="Goal / KPI" />
                    </td>
                    <td style={T.cellTd}>
                      <input style={{ ...T.input, minWidth: 155 }} value={item.resultAchieved || ""} readOnly={!canEdit}
                        onChange={(e) => setPartB(idx, "resultAchieved", e.target.value)} placeholder="Outcome" />
                    </td>
                    <td style={{ ...T.cellTd, width: 88 }}>
                      <input type="number" min={0} max={100} style={{ ...T.input, width: 76 }} value={item.weight || ""} readOnly={!canEdit}
                        onChange={(e) => setPartB(idx, "weight", e.target.value)} />
                    </td>
                    <td style={{ ...T.cellTd, width: 125 }}>
                      <input style={{ ...T.input, width: 115 }} value={item.target || ""} readOnly={!canEdit}
                        onChange={(e) => setPartB(idx, "target", e.target.value)} placeholder="Target" />
                    </td>
                    <td style={{ ...T.cellTd, width: 110 }}>
                      <select style={{ ...T.input, width: 92 }} value={item.rating || ""} disabled={!canEdit}
                        onChange={(e) => setPartB(idx, "rating", parseFloat(e.target.value) || 0)}>
                        <option value="">—</option>
                        {[1, 2, 3, 4, 5].map((v) => <option key={v} value={v}>{v}</option>)}
                      </select>
                    </td>
                    <td style={{ ...T.cellTd, textAlign: "right", fontWeight: 800, color: "#34d399", width: 110 }}>
                      {fmt2(item.weightedScore)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#111827" }}>
                  <td colSpan={6} style={{ padding: "10px 12px", fontWeight: 700, color: "#f8fafc", fontSize: 12.5, textAlign: "right" }}>Part B Score (out of 5)</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: 800, color: "#a78bfa", fontSize: 14 }}>
                    {fmt2(editForm.partBScore)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* ── Rating Bands Reference ── */}
        <div style={{ ...T.card, padding: "12px 16px", marginBottom: 16, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#94a3b8" }}>Rating Scale Reference:</span>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12 }}>
            {[{ min: 4.5, l: "Outstanding" }, { min: 3.5, l: "Exceeds" }, { min: 2.5, l: "Meets" }, { min: 1.5, l: "Needs Improvement" }, { min: 0, l: "Unsatisfactory" }].map((b, i) => (
              <span key={i} style={{ color: "#cbd5e1" }}><b style={{ color: getRatingBand(b.min).color }}>{b.min}+</b> {b.l}</span>
            ))}
          </div>
        </div>

        {/* ══ PART C ══ */}
        <div style={{ ...T.card, marginBottom: 16 }}>
          <div style={T.sectionHead}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
              <MessageSquare size={15} color="#fbbf24" /> PART C — QUALITATIVE ASSESSMENT
            </div>
          </div>
          <div style={{ padding: 16, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 14 }}>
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
        <div style={{ ...T.card, marginBottom: 16 }}>
          <div style={T.sectionHead}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>
              <Briefcase size={15} color="#34d399" /> PART D — MANAGEMENT RECOMMENDATION
            </div>
          </div>
          <div style={{ padding: 16, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 14 }}>
            <Field label="Recommendation">{ta("recommendation", 3)}</Field>
            <Field label="Increment / Bonus (amount or %)">{inp("incrementBonus")}</Field>
            <Field label="Effective Date">{inp("effectiveDate", "date")}</Field>
          </div>
        </div>

        {/* ── Signatures ── */}
        <div style={{ ...T.card, padding: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>
            {["Employee", "Appraiser / Supervisor", "Management"].map((title) => (
              <div key={title} style={{ border: "1px solid #334155", background: "#0f172a", borderRadius: 8, padding: "12px 14px" }}>
                <div style={{ fontWeight: 700, color: "#93c5fd", fontSize: 11.5, marginBottom: 20 }}>{title}</div>
                <div style={{ borderBottom: "1px solid #475569", marginBottom: 6 }}>&nbsp;</div>
                <div style={{ fontSize: 10.5, color: "#64748b" }}>Signature</div>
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
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 18, flexWrap: "wrap", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "linear-gradient(135deg, #2563eb, #7c3aed)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", boxShadow: "0 6px 18px rgba(37,99,235,0.3)" }}>
            <Award size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: "#f8fafc" }}>Staff Appraisals</h1>
            <p style={{ margin: "3px 0 0", fontSize: 13, color: "#94a3b8" }}>Performance review, competency scoring & management evaluation</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button style={T.btn("#1e293b", "1px solid #334155", "#cbd5e1")} onClick={load}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button style={T.btn("#2563eb")} onClick={createNew} disabled={saving}>
            <Plus size={15} /> {saving ? "Creating..." : "New Appraisal"}
          </button>
        </div>
      </div>

      {/* Workflow banner */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderRadius: 10, background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.28)", color: "#bae6fd", fontSize: 12.5, marginBottom: 18 }}>
        <Info size={16} color="#38bdf8" style={{ flexShrink: 0 }} />
        <span><strong>Evaluation Workflow:</strong> Draft → Submitted → Approved. Scores are weighted automatically across Part A Core Competencies (70%) and Part B Goals / KPIs (30%).</span>
      </div>

      {err && <div style={{ background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.35)", color: "#fca5a5", padding: "10px 14px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>{err}</div>}
      {ok  && <div style={{ background: "rgba(16,185,129,0.14)", border: "1px solid rgba(16,185,129,0.35)", color: "#6ee7b7", padding: "10px 14px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>{ok}</div>}

      {/* KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14, marginBottom: 18 }}>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(59,130,246,0.14)", color: "#60a5fa", display: "flex", alignItems: "center", justifyContent: "center" }}><Award size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Appraisals</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#f8fafc", marginTop: 2 }}>{kpiStats.totalCount}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>{filteredList.length} shown</div>
          </div>
        </div>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(167,139,250,0.14)", color: "#a78bfa", display: "flex", alignItems: "center", justifyContent: "center" }}><TrendingUp size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Average Score</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#a78bfa", marginTop: 2 }}>{fmt2(kpiStats.avgScore)} / 5</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Across scored reviews</div>
          </div>
        </div>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(245,158,11,0.14)", color: "#fbbf24", display: "flex", alignItems: "center", justifyContent: "center" }}><Clock size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>In Progress</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#fbbf24", marginTop: 2 }}>{kpiStats.pendingCount}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Draft or submitted</div>
          </div>
        </div>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(16,185,129,0.14)", color: "#34d399", display: "flex", alignItems: "center", justifyContent: "center" }}><CheckCircle size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Approved Reviews</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#34d399", marginTop: 2 }}>{kpiStats.approvedCount}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Finalized by management</div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ ...T.card, padding: "14px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 260px", minWidth: 220 }}>
          <Search size={15} color="#64748b" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input
            style={{ ...T.input, paddingLeft: 36 }}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Ref, Employee, Designation, Department..."
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>Type:</span>
          <select style={{ ...T.input, width: 140 }} value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="all">All Types</option>
            {APPRAISAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>Status:</span>
          <select style={{ ...T.input, width: 140 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="approved">Approved</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div style={T.card}>
        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: "#94a3b8" }}>Loading appraisals...</div>
        ) : filteredList.length === 0 ? (
          <div style={{ padding: 48, textAlign: "center", color: "#94a3b8" }}>No appraisals match your filter.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={T.th}>Ref</th>
                  <th style={T.th}>Employee</th>
                  <th style={T.th}>Type</th>
                  <th style={T.th}>Period</th>
                  <th style={{ ...T.th, textAlign: "center" }}>Score</th>
                  <th style={T.th}>Rating</th>
                  <th style={T.th}>Status</th>
                  <th style={{ ...T.th, textAlign: "center" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredList.map((a) => {
                  const band = getRatingBand(parseFloat(a.overallScore) || 0);
                  return (
                    <tr key={a.id}>
                      <td style={{ ...T.td, color: "#38bdf8", fontWeight: 700, whiteSpace: "nowrap" }}>{a.appraisalRef}</td>
                      <td style={T.td}>
                        <div style={{ fontWeight: 600, color: "#f8fafc" }}>{a.employeeName || "—"}</div>
                        {(a.designation || a.department) && (
                          <div style={{ fontSize: 11, color: "#94a3b8" }}>{[a.designation, a.department].filter(Boolean).join(" · ")}</div>
                        )}
                      </td>
                      <td style={T.td}>
                        <span style={{ padding: "2px 9px", borderRadius: 999, fontSize: 11, fontWeight: 600, background: "rgba(167,139,250,0.14)", color: "#c4b5fd", border: "1px solid rgba(167,139,250,0.3)" }}>
                          {a.appraisalType || "Annual"}
                        </span>
                      </td>
                      <td style={{ ...T.td, color: "#94a3b8", whiteSpace: "nowrap" }}>{a.periodFrom || "—"} → {a.periodTo || "—"}</td>
                      <td style={{ ...T.td, fontWeight: 800, color: band.color, textAlign: "center" }}>{fmt2(a.overallScore)}</td>
                      <td style={{ ...T.td, color: band.color, fontWeight: 600 }}>{a.overallRating || "—"}</td>
                      <td style={T.td}><span style={T.badge(a.status)}>{a.status}</span></td>
                      <td style={{ ...T.td, textAlign: "center" }}>
                        <ActionGroup align="center">
                          <ActionBtn variant="view" onClick={() => openEdit(a.id, true)} title="View Appraisal"><Eye size={15} /></ActionBtn>
                          <ActionBtn variant="edit" onClick={() => openEdit(a.id, false)} title="Edit Appraisal"><Pencil size={15} /></ActionBtn>
                          <ActionBtn variant="print" onClick={() => handlePrintFromList(a.id)} title="Print Appraisal"><Printer size={15} /></ActionBtn>
                          <ActionBtn variant="delete" onClick={() => deleteAppraisal(a)} title="Delete Appraisal"><Trash2 size={15} /></ActionBtn>
                        </ActionGroup>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default StaffAppraisal;
