import React, { useState, useEffect } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import axios from "axios";
import { FaBuilding, FaCog, FaFileInvoiceDollar, FaClipboardList, FaPrint, FaTimes } from "react-icons/fa";
import ProjectList from "./ProjectList";
import ClaimSetup from "./ClaimSetup";
import MonthlyClaimSheet from "./MonthlyClaimSheet";
import ClaimRegister from "./ClaimRegister";
import { API, T, fmt, fmtDate, normalizeContractWorks, calcClaimRow, sumClaimRows, DEFAULT_INVOICE_PAYMENT, filterRegisterRowsForClaim } from "./boqUtils";
import { generateProgressClaimPDF } from "./generateProgressClaimPDF";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../../assets/invoiceLogos";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../../utils/sessionDraft";

const COMPANY_STAMP_CSS = `
  .pqm-stamp-block { display: inline-flex; flex-direction: column; align-items: flex-start; page-break-inside: avoid; break-inside: avoid; }
  .pqm-stamp-heading { font-weight: 700; font-size: 9pt; color: #000000 !important; margin-bottom: 4px; text-align: left; white-space: nowrap; }
  .pqm-stamp-img-wrap { width: 195px; display: flex; align-items: center; justify-content: center; margin: 2px 0 4px 0; }
  .company-stamp { width: 66px; height: 66px; object-fit: contain; mix-blend-mode: multiply; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .pqm-stamp-legend { font-size: 7.8pt; color: #666666 !important; text-align: left; white-space: nowrap; }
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

const DOC_PRINT_SCRIPT = `
  <script>
    function initPrintDoc() {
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
  try {
    let printFrame = document.getElementById('print-clean-iframe');
    if (printFrame) printFrame.parentNode.removeChild(printFrame);
    printFrame = document.createElement('iframe');
    printFrame.id = 'print-clean-iframe';
    Object.assign(printFrame.style, { position: 'fixed', top: '0', left: '0', width: '800px', height: '1000px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-9999' });
    document.body.appendChild(printFrame);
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

const TABS = [
  { key: "setup",    slug: "setup",          label: "Page 1: Setup",            icon: <FaCog /> },
  { key: "monthly",  slug: "monthly-claim",  label: "Pages 2–4: Monthly Claim", icon: <FaFileInvoiceDollar /> },
  { key: "register", slug: "claim-register", label: "Page 5: Claim Register",   icon: <FaClipboardList /> },
];

const BOQModule = ({ defaultTab = "setup" }) => {
  const { projectId } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [project, setProject]     = useState(null);
  const [tab, setTab]             = useState(defaultTab);
  const [activeClaim, setActiveClaim] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [viewData, setViewData]   = useState(null);

  useEffect(() => {
    setTab(defaultTab || "setup");
  }, [defaultTab]);

  useEffect(() => {
    const pidNum = parseInt(projectId, 10);
    if (!pidNum) {
      const navDraft = loadSessionDraft("boq_nav");
      if (navDraft?.projectId) {
        const claimQs = navDraft.claimId ? `?claim=${navDraft.claimId}` : "";
        navigate(`/progress-claim/${navDraft.projectId}/${tabSlug(navDraft.tab || defaultTab || "setup")}${claimQs}`, { replace: true });
      }
      return;
    }
    if (project?.id === pidNum && activeClaim) return;

    const claimParam = parseInt(searchParams.get("claim"), 10);
    Promise.all([
      axios.get(`${API}/api/boq/projects/${pidNum}`),
      axios.get(`${API}/api/boq/projects/${pidNum}/claims`),
    ])
      .then(([pRes, cRes]) => {
        if (pRes.data) setProject(pRes.data);
        const list = cRes.data || [];
        if (list.length > 0) {
          const matched = (claimParam && list.find((c) => c.id === claimParam)) || list[0];
          axios.get(`${API}/api/boq/claims/${matched.id}`).then((r) => setActiveClaim(r.data)).catch(() => setActiveClaim(matched));
        } else {
          setActiveClaim(null);
        }
      })
      .catch(() => {
        clearSessionDraft("boq_nav");
      });
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (project?.id) {
      saveSessionDraft("boq_nav", {
        projectId: project.id,
        tab,
        claimId: activeClaim?.id || null,
      });
    }
  }, [project?.id, tab, activeClaim?.id]);

  const tabSlug = (key) => (TABS.find((t) => t.key === key)?.slug || "setup");

  const handleClaimChanged = (c) => {
    setActiveClaim(c);
    if (project?.id && c?.id && String(searchParams.get("claim")) !== String(c.id)) {
      navigate(`/progress-claim/${project.id}/${tabSlug(tab)}?claim=${c.id}`, { replace: true });
    }
  };

  const handleTabChange = (nextTab) => {
    setTab(nextTab);
    if (project?.id) {
      const claimQs = activeClaim?.id ? `?claim=${activeClaim.id}` : "";
      navigate(`/progress-claim/${project.id}/${tabSlug(nextTab)}${claimQs}`);
    } else {
      navigate(`/progress-claim/${tabSlug(nextTab)}`);
    }
  };

  const selectProject = (p) => {
    setProject(p);
    setActiveClaim(null);
    const targetTab = tab || defaultTab || "setup";
    setTab(targetTab);
    navigate(`/progress-claim/${p.id}/${tabSlug(targetTab)}`);
  };

  const backToProjects = () => {
    clearSessionDraft("boq_nav");
    setProject(null);
    setActiveClaim(null);
    navigate("/progress-claim");
  };

  const parseJsonList = (val) => {
    if (Array.isArray(val)) return val;
    try { return JSON.parse(val || "[]"); } catch { return []; }
  };

  const resolveClaimData = async (claimOverride, registerOverride) => {
    const claimToUse = claimOverride || activeClaim;
    if (!project || !claimToUse) return null;
    let regRows = registerOverride;
    if (!regRows) {
      try {
        const qs = claimToUse?.id ? `?claim_id=${claimToUse.id}` : "";
        const res = await axios.get(`${API}/api/boq/projects/${project.id}/register${qs}`);
        regRows = res.data || [];
      } catch {
        regRows = [];
      }
    }
    return { claimToUse, regRows };
  };

  const computeClaimTotals = (claimToUse, regRows = []) => {
    const partA = normalizeContractWorks(parseJsonList(claimToUse.contractWorks));
    const partB = parseJsonList(claimToUse.variationOrders).filter(
      (r) => (r.item && String(r.item).trim()) || (r.description && String(r.description).trim()) || (parseFloat(r.rate) || 0) !== 0
    );
    const subA = sumClaimRows(partA);
    const subB = sumClaimRows(partB);
    const grossContract = subA.contract + subB.contract;
    const grossPrev = subA.prevAmt + subB.prevAmt;
    const grossToDate = subA.toDateAmt + subB.toDateAmt;
    const grossThisClaim = subA.thisClaim + subB.thisClaim;
    const retPct = parseFloat(claimToUse.retentionPct) || 0;
    const retLimitPct = parseFloat(claimToUse.retentionLimitPct) || 0;
    const maxRet = retLimitPct > 0 ? grossContract * (retLimitPct / 100) : Infinity;
    const retPrev = -Math.min(grossPrev * (retPct / 100), maxRet);
    const retToDate = -Math.min(grossToDate * (retPct / 100), maxRet);
    const retThisClaim = retToDate - retPrev;
    const netPrev = grossPrev + retPrev;
    const netToDate = grossToDate + retToDate;
    const netThisClaim = grossThisClaim + retThisClaim;
    const gstRate = claimToUse.gstRegistered ? parseFloat(claimToUse.gstPct) || 0 : 0;
    const gstThisClaim = claimToUse.gstRegistered ? Math.max(netThisClaim, 0) * (gstRate / 100) : 0;
    const amountDue = netThisClaim + gstThisClaim;
    const filteredReg = filterRegisterRowsForClaim(regRows, claimToUse);
    const effectiveReg = (filteredReg && filteredReg.length > 0)
      ? filteredReg
      : [{
          rowNo: 1,
          monthLabel: claimToUse.claimMonth || claimToUse.startMonth || (claimToUse.claimDate ? String(claimToUse.claimDate).slice(0, 7) : "—"),
          claimRef: claimToUse.claimReference || claimToUse.claimNumber || "",
          amountExclGst: Math.max(netThisClaim, 0),
          gstAmount: gstThisClaim,
          totalClaimed: amountDue,
          amountCertified: 0,
          dateCertified: "",
          amountPaid: 0,
          datePaid: "",
          outstanding: amountDue,
          remarks: "",
        }];
    return {
      partA, partB, subA, subB,
      grossContract, grossPrev, grossToDate, grossThisClaim,
      retPct, retLimitPct, retPrev, retToDate, retThisClaim,
      netPrev, netToDate, netThisClaim, gstRate, gstThisClaim, amountDue,
      effectiveReg,
    };
  };

  const handlePrintClaim = async (claimOverride, registerOverride, scope = "all") => {
    const resolved = await resolveClaimData(claimOverride, registerOverride);
    if (!resolved) return;
    const { claimToUse, regRows } = resolved;
    const t = computeClaimTotals(claimToUse, regRows);

    const includeSetup = scope === "all" || scope === "setup";
    const includeMonthly = scope === "all" || scope === "monthly";
    const includeRegister = scope === "all" || scope === "register";
    const pageOrientation = scope === "setup" ? "A4 portrait" : "A4 landscape";

    const addrLine = [project.clientAddress, project.clientAddress2].filter(Boolean).join(", ") || "—";
    const telEmail = [project.clientTel, project.clientEmail].filter(Boolean).join(" / ") || "—";
    const attnLine = [project.clientAttn, project.clientDesignation].filter(Boolean).join(" — ") || "—";
    const quotPo = [claimToUse.approvedQuotationRef, claimToUse.poLoaNo].filter(Boolean).join(" / ") || "—";
    const periodLabel = claimToUse.claimMonth || claimToUse.startMonth || (claimToUse.claimDate ? String(claimToUse.claimDate).slice(0, 7) : "—");
    const fmtPrint = (n) => {
      const v = parseFloat(n) || 0;
      if (v === 0) return "-";
      return v < 0 ? `-${fmt(Math.abs(v))}` : fmt(v);
    };

    const mapWorkRows = (rows, emptyMsg) => rows.map((r) => {
      const c = calcClaimRow(r);
      return `<tr>
        <td style="text-align:center;">${r.item || ""}</td>
        <td>${r.description || ""}</td>
        <td style="text-align:center;">${r.unit || ""}</td>
        <td style="text-align:right;">${c.qty || ""}</td>
        <td style="text-align:right;">${fmtPrint(c.rate)}</td>
        <td style="text-align:right;font-weight:600;">${fmtPrint(c.contract)}</td>
        <td class="col-todate" style="text-align:right;">${c.toDateQty || 0}</td>
        <td class="col-todate" style="text-align:right;">${c.toDatePct}%</td>
        <td class="col-todate" style="text-align:right;font-weight:700;">${fmtPrint(c.toDateAmt)}</td>
        <td style="text-align:right;color:#475569;">${c.prevQty || 0}</td>
        <td style="text-align:right;color:#475569;">${c.prevPct}%</td>
        <td style="text-align:right;color:#475569;">${fmtPrint(c.prevAmt)}</td>
        <td class="col-this" style="text-align:right;">${c.thisClaimQty || 0}</td>
        <td class="col-this" style="text-align:right;">${c.thisClaimPct}%</td>
        <td class="col-this" style="text-align:right;font-weight:700;">${fmtPrint(c.thisClaim)}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="15" style="text-align:center;color:#64748b;">${emptyMsg}</td></tr>`;

    const regTotals = t.effectiveReg.reduce((acc, r) => ({
      excl: acc.excl + (parseFloat(r.amountExclGst) || 0),
      gst: acc.gst + (parseFloat(r.gstAmount) || 0),
      total: acc.total + (parseFloat(r.totalClaimed) || 0),
      cert: acc.cert + (parseFloat(r.amountCertified) || 0),
      paid: acc.paid + (parseFloat(r.amountPaid) || 0),
      out: acc.out + (parseFloat(r.outstanding) || 0),
    }), { excl: 0, gst: 0, total: 0, cert: 0, paid: 0, out: 0 });

    const regHtml = t.effectiveReg.map((r, i) => `
      <tr>
        <td style="text-align:center;white-space:nowrap;">${r.rowNo || i + 1}</td>
        <td style="white-space:nowrap;font-weight:600;">${r.monthLabel || ""}</td>
        <td style="white-space:nowrap;">${r.claimRef || ""}</td>
        <td style="text-align:right;white-space:nowrap;">${fmtPrint(r.amountExclGst)}</td>
        <td style="text-align:right;white-space:nowrap;">${fmtPrint(r.gstAmount)}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:600;">${fmtPrint(r.totalClaimed)}</td>
        <td style="text-align:right;white-space:nowrap;">${fmtPrint(r.amountCertified)}</td>
        <td style="text-align:center;white-space:nowrap;">${r.dateCertified ? fmtDate(r.dateCertified) : ""}</td>
        <td style="text-align:right;white-space:nowrap;">${fmtPrint(r.amountPaid)}</td>
        <td style="text-align:center;white-space:nowrap;">${r.datePaid ? fmtDate(r.datePaid) : ""}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:700;color:${(parseFloat(r.outstanding) || 0) > 0 ? '#b45309' : '#047857'};">${fmtPrint(r.outstanding)}</td>
        <td>${r.remarks || ""}</td>
      </tr>
    `).join("");

    const docHeaderHtml = (barTitle) => `
      <div class="hdr">
        <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" />
        <div class="hdr-mid">
          <h2>POWERQ MAX ENGINEERING PTE LTD</h2>
          <p>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</p>
          <p>Tel: +65 9860 4001 | Email: powerqmaxengineering@gmail.com | UEN: 202649167W | BCA Registered Contractor</p>
        </div>
        <img src="${BCA_LOGO_BASE64}" alt="BCA" />
      </div>
      <div class="divider-navy"></div>
      <div class="title-bar">${barTitle}</div>`;

    const setupSectionHtml = `
      ${docHeaderHtml("PROGRESS CLAIM")}
      <table class="setup-tbl"><thead><tr><th colspan="2">CLIENT / MAIN CONTRACTOR</th></tr></thead><tbody>
        <tr><td class="lbl">Company name</td><td>${project.clientName || "—"}</td></tr>
        <tr><td class="lbl">Address line 1</td><td>${project.clientAddress || "—"}</td></tr>
        <tr><td class="lbl">Address line 2</td><td>${project.clientAddress2 || "—"}</td></tr>
        <tr><td class="lbl">Tel</td><td>${project.clientTel || "—"}</td></tr>
        <tr><td class="lbl">Email</td><td>${project.clientEmail || "—"}</td></tr>
        <tr><td class="lbl">Attention (name)</td><td>${project.clientAttn || "—"}</td></tr>
        <tr><td class="lbl">Designation</td><td>${project.clientDesignation || "—"}</td></tr>
      </tbody></table>
      <table class="setup-tbl"><thead><tr><th colspan="2">PROJECT &amp; APPROVED QUOTATION</th></tr></thead><tbody>
        <tr><td class="lbl">Project title</td><td>${project.projectName || "—"}</td></tr>
        <tr><td class="lbl">Approved quotation ref.</td><td>${claimToUse.approvedQuotationRef || "—"}</td></tr>
        <tr><td class="lbl">Quotation approved date</td><td>${fmtDate(claimToUse.quotationApprovedDate)}</td></tr>
        <tr><td class="lbl">Client PO / LOA no.</td><td>${claimToUse.poLoaNo || "—"}</td></tr>
        <tr><td class="lbl">Project start month</td><td>${claimToUse.startMonth || "—"}</td></tr>
        <tr><td class="lbl">Project duration (months)</td><td>${claimToUse.durationMonths || 12}</td></tr>
      </tbody></table>
      <table class="setup-tbl"><thead><tr><th colspan="2">THIS CLAIM</th></tr></thead><tbody>
        <tr><td class="lbl">Claim no.</td><td>${claimToUse.claimNo || 1}</td></tr>
        <tr><td class="lbl">Claim month</td><td>${claimToUse.claimMonth || "—"}</td></tr>
        <tr><td class="lbl">Claim date</td><td>${fmtDate(claimToUse.claimDate)}</td></tr>
        <tr><td class="lbl">Claim reference (automatic)</td><td style="font-weight:700;color:#0b2f6b;">${claimToUse.claimReference || claimToUse.claimNumber || "—"}</td></tr>
      </tbody></table>
      <table class="setup-tbl"><thead><tr><th colspan="2">COMMERCIAL TERMS</th></tr></thead><tbody>
        <tr><td class="lbl">Retention (% of work done)</td><td>${t.retPct}%</td></tr>
        <tr><td class="lbl">Retention limit (% of contract sum)</td><td>${t.retLimitPct}%</td></tr>
        <tr><td class="lbl">GST registered? (Yes / No)</td><td>${claimToUse.gstRegistered ? "Yes" : "No"}</td></tr>
        <tr><td class="lbl">GST rate</td><td>${claimToUse.gstRegistered ? `${t.gstRate}%` : "N/A"}</td></tr>
        <tr><td class="lbl">Payment terms (days)</td><td>${claimToUse.paymentTermsDays || 30} days</td></tr>
        <tr><td class="lbl">Bank</td><td>${claimToUse.bankName || DEFAULT_INVOICE_PAYMENT.bankName}</td></tr>
        <tr><td class="lbl">Account no.</td><td>${claimToUse.accountNo || DEFAULT_INVOICE_PAYMENT.accountNo}</td></tr>
        <tr><td class="lbl">PayNow (UEN)</td><td>${claimToUse.paynowUen || DEFAULT_INVOICE_PAYMENT.paynowUen}</td></tr>
        <tr><td class="lbl">Signatory name</td><td>${claimToUse.signatoryName || "—"}</td></tr>
        <tr><td class="lbl">Signatory designation</td><td>${claimToUse.signatoryDesignation || "—"}</td></tr>
      </tbody></table>
      <div class="doc-foot"><span>POWERQ MAX ENGINEERING PTE LTD</span><span>Progress Claim</span></div>`;

    const monthlySectionHtml = `
      ${includeSetup ? '<div class="page-brk"></div>' : ""}
      ${docHeaderHtml("PROGRESS CLAIM")}
      <table class="info-tbl">
        <colgroup>
          <col style="width:11%;" />
          <col style="width:47%;" />
          <col style="width:14%;" />
          <col style="width:28%;" />
        </colgroup>
        <tbody>
          <tr><td class="lbl">Client</td><td style="font-weight:700;">${project.clientName || "—"}</td><td class="lbl">Claim Ref</td><td style="font-weight:700;color:#0b2f6b;">${claimToUse.claimReference || claimToUse.claimNumber || "—"}</td></tr>
          <tr><td class="lbl">Address</td><td>${addrLine}</td><td class="lbl">Claim Date</td><td>${fmtDate(claimToUse.claimDate)}</td></tr>
          <tr><td class="lbl">Tel / Email</td><td>${telEmail}</td><td class="lbl">Period</td><td>${periodLabel}</td></tr>
          <tr><td class="lbl">Attention</td><td>${attnLine}</td><td class="lbl">Quotation / PO</td><td>${quotPo}</td></tr>
          <tr><td class="lbl">Project</td><td style="font-weight:700;color:#0b2f6b;">${project.projectName || "—"}</td><td class="lbl">Claim No.</td><td>Claim #${claimToUse.claimNo || 1}</td></tr>
        </tbody>
      </table>

      <table class="zebra">
        <thead>
          <tr>
            <th rowspan="2">Item</th><th rowspan="2">Description</th><th rowspan="2">Unit</th><th rowspan="2" style="text-align:right;">Qty</th><th rowspan="2" style="text-align:right;">Rate (S$)</th><th rowspan="2" style="text-align:right;">Contract Amount (S$)</th>
            <th colspan="3" style="text-align:center;background:#1d4ed8 !important;">Cumulative To Date</th><th colspan="3" style="text-align:center;">Previous Claim</th><th colspan="3" style="text-align:center;background:#065f46 !important;">This Claim</th>
          </tr>
          <tr>
            <th style="text-align:right;background:#1d4ed8 !important;">Qty</th><th style="text-align:right;background:#1d4ed8 !important;">%</th><th style="text-align:right;background:#1d4ed8 !important;">Amount (S$)</th><th style="text-align:right;">Qty</th><th style="text-align:right;">%</th><th style="text-align:right;">Amount (S$)</th><th style="text-align:right;background:#065f46 !important;">Qty</th><th style="text-align:right;background:#065f46 !important;">%</th><th style="text-align:right;background:#065f46 !important;">Amount (S$)</th>
          </tr>
        </thead>
        <tbody>
          <tr class="sec-bar"><td colspan="15">A CONTRACT WORKS (as per approved quotation)</td></tr>
          ${mapWorkRows(t.partA, "No contract works items")}
          <tr class="sub-tot">
            <td colspan="5">SUBTOTAL A — CONTRACT WORKS</td>
            <td style="text-align:right;">${fmtPrint(t.subA.contract)}</td><td></td><td></td>
            <td style="text-align:right;color:#1d4ed8 !important;">${fmtPrint(t.subA.toDateAmt)}</td><td></td><td></td>
            <td style="text-align:right;">${fmtPrint(t.subA.prevAmt)}</td><td></td><td></td>
            <td style="text-align:right;color:#065f46 !important;">${fmtPrint(t.subA.thisClaim)}</td>
          </tr>
          <tr class="sec-bar"><td colspan="15">B APPROVED VARIATION ORDERS (enter VO ref. in Item column)</td></tr>
          ${mapWorkRows(t.partB, "No variation orders")}
          <tr class="sub-tot">
            <td colspan="5">SUBTOTAL B — VARIATION ORDERS</td>
            <td style="text-align:right;">${fmtPrint(t.subB.contract)}</td><td></td><td></td>
            <td style="text-align:right;color:#1d4ed8 !important;">${fmtPrint(t.subB.toDateAmt)}</td><td></td><td></td>
            <td style="text-align:right;">${fmtPrint(t.subB.prevAmt)}</td><td></td><td></td>
            <td style="text-align:right;color:#065f46 !important;">${fmtPrint(t.subB.thisClaim)}</td>
          </tr>
        </tbody>
      </table>

      <table>
        <thead>
          <tr><th colspan="5">CLAIM SUMMARY</th></tr>
          <tr class="sub-hd"><th>Description</th><th style="text-align:right;">Contract (S$)</th><th style="text-align:right;">Previous (S$)</th><th style="text-align:right;">To Date (S$)</th><th style="text-align:right;">This Claim (S$)</th></tr>
        </thead>
        <tbody>
          <tr><td>1. Contract works (A)</td><td style="text-align:right;">${fmtPrint(t.subA.contract)}</td><td style="text-align:right;">${fmtPrint(t.subA.prevAmt)}</td><td style="text-align:right;">${fmtPrint(t.subA.toDateAmt)}</td><td style="text-align:right;">${fmtPrint(t.subA.thisClaim)}</td></tr>
          <tr><td>2. Variation orders (B)</td><td style="text-align:right;">${fmtPrint(t.subB.contract)}</td><td style="text-align:right;">${fmtPrint(t.subB.prevAmt)}</td><td style="text-align:right;">${fmtPrint(t.subB.toDateAmt)}</td><td style="text-align:right;">${fmtPrint(t.subB.thisClaim)}</td></tr>
          <tr class="sub-tot"><td>3. Gross value of work done (1 + 2)</td><td style="text-align:right;">${fmtPrint(t.grossContract)}</td><td style="text-align:right;">${fmtPrint(t.grossPrev)}</td><td style="text-align:right;">${fmtPrint(t.grossToDate)}</td><td style="text-align:right;">${fmtPrint(t.grossThisClaim)}</td></tr>
          <tr><td>4. Less retention (${t.retPct}%, limit ${t.retLimitPct}% of contract sum)</td><td style="text-align:right;">-</td><td style="text-align:right;">${fmtPrint(t.retPrev)}</td><td style="text-align:right;">${fmtPrint(t.retToDate)}</td><td style="text-align:right;">${fmtPrint(t.retThisClaim)}</td></tr>
          <tr class="sub-tot"><td>5. Net value of work done (3 + 4)</td><td style="text-align:right;">-</td><td style="text-align:right;">${fmtPrint(t.netPrev)}</td><td style="text-align:right;">${fmtPrint(t.netToDate)}</td><td style="text-align:right;">${fmtPrint(t.netThisClaim)}</td></tr>
          <tr><td colspan="4">${claimToUse.gstRegistered ? `6. GST (${t.gstRate}%)` : "6. GST — not applicable (not GST registered)"}</td><td style="text-align:right;">${claimToUse.gstRegistered ? fmtPrint(t.gstThisClaim) : "-"}</td></tr>
          <tr class="due-row"><td colspan="4">AMOUNT DUE THIS CLAIM (S$)</td><td style="text-align:right;color:#fbbf24 !important;">${fmtPrint(t.amountDue)}</td></tr>
        </tbody>
      </table>

      <table><tbody><tr><td class="lbl" style="width:13%;">Payment</td><td>Terms: <strong>${claimToUse.paymentTermsDays || 30} days</strong> &nbsp;|&nbsp; Bank: <strong>${claimToUse.bankName || DEFAULT_INVOICE_PAYMENT.bankName}</strong> &nbsp;|&nbsp; Account No.: <strong>${claimToUse.accountNo || DEFAULT_INVOICE_PAYMENT.accountNo}</strong> &nbsp;|&nbsp; PayNow (UEN): <strong>${claimToUse.paynowUen || DEFAULT_INVOICE_PAYMENT.paynowUen}</strong></td></tr></tbody></table>
      <p style="font-style:italic;color:#475569;margin:4px 0 10px;font-size:9.5px;">This is a payment claim made under the Building and Construction Industry Security of Payment Act 2004.</p>
      <div class="sig-grid">
        <div class="sig-box">
          ${renderCompanyStampBlock()}
          <div style="margin-top:6px;">Name: ${claimToUse.signatoryName || "_________________________"}${claimToUse.signatoryDesignation ? ` (${claimToUse.signatoryDesignation})` : ""}</div>
          <div>Date: ${fmtDate(claimToUse.claimDate)}</div>
        </div>
        <div class="sig-box">
          <strong>Agreed &amp; Confirmed by:</strong>
          <div class="sig-line"></div>
          <div style="font-size:9px;color:#64748b;margin-bottom:3px;">Signature / Company Stamp</div>
          <div>Company: ${project.clientName || "_________________________"}${claimToUse.confirmedByName ? ` &nbsp;|&nbsp; Name: ${claimToUse.confirmedByName}` : ""}</div>
          <div>Date: ${claimToUse.confirmedDate ? fmtDate(claimToUse.confirmedDate) : "_____________"}</div>
        </div>
      </div>
      <div class="doc-foot"><span>POWERQ MAX ENGINEERING PTE LTD</span><span>Monthly Claim · ${claimToUse.claimReference || claimToUse.claimNumber || ""}</span></div>`;

    const registerSectionHtml = `
      ${(includeSetup || includeMonthly) ? '<div class="page-brk"></div>' : ""}
      ${docHeaderHtml("MONTHLY CLAIM REGISTER — CLAIMED, CERTIFIED & PAID")}
      <table class="info-tbl">
        <colgroup>
          <col style="width:12%;" />
          <col style="width:48%;" />
          <col style="width:18%;" />
          <col style="width:22%;" />
        </colgroup>
        <tbody>
          <tr><td class="lbl">Project</td><td colspan="3" style="font-weight:700;color:#0b2f6b;">${project.projectName || "—"}</td></tr>
          <tr><td class="lbl">Client</td><td style="font-weight:600;">${project.clientName || "—"}</td><td class="lbl">Contract Sum (S$)</td><td style="text-align:right;font-weight:800;color:#0b2f6b;">${fmtPrint(t.grossContract || project.originalContractSum || claimToUse.originalContractSum || 0)}</td></tr>
        </tbody>
      </table>
      <table class="zebra">
        <thead><tr>
          <th style="text-align:center;">No.</th><th>Month</th><th>Claim Ref</th><th style="text-align:right;">Amount Claimed excl. GST (S$)</th><th style="text-align:right;">GST (S$)</th><th style="text-align:right;">Total Claimed (S$)</th>
          <th style="text-align:right;">Amount Certified (S$)</th><th style="text-align:center;">Date Certified</th><th style="text-align:right;">Amount Paid (S$)</th><th style="text-align:center;">Date Paid</th><th style="text-align:right;">Outstanding (S$)</th><th>Remarks</th>
        </tr></thead>
        <tbody>${regHtml}</tbody>
        <tfoot><tr class="due-row">
          <td colspan="3">TOTAL</td>
          <td style="text-align:right;">${fmtPrint(regTotals.excl)}</td><td style="text-align:right;">${fmtPrint(regTotals.gst)}</td>
          <td style="text-align:right;">${fmtPrint(regTotals.total)}</td><td style="text-align:right;">${fmtPrint(regTotals.cert)}</td>
          <td></td><td style="text-align:right;">${fmtPrint(regTotals.paid)}</td><td></td>
          <td style="text-align:right;color:#fbbf24 !important;">${fmtPrint(regTotals.out)}</td><td></td>
        </tr></tfoot>
      </table>
      <p style="font-style:italic;color:#475569;margin:6px 0 0;font-size:9px;">Months follow the project start month and duration on the Setup sheet. Enter each month's claim amount (from the Monthly Claim), then the certified and paid amounts as they come in.</p>
      <div class="doc-foot"><span>POWERQ MAX ENGINEERING PTE LTD</span><span>Claim Register · ${claimToUse.claimReference || claimToUse.claimNumber || ""}</span></div>`;

    const titleSuffix = scope === "setup" ? "Setup" : scope === "monthly" ? "MonthlyClaim" : scope === "register" ? "ClaimRegister" : "ProgressClaim";

    const html = `<!DOCTYPE html><html><head><title>Progress Claim - ${claimToUse.claimReference || claimToUse.claimNumber || project.projectName}</title>
      <style>
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        @page { size: ${pageOrientation}; margin: 0; }
        body { font-family: Arial, Helvetica, sans-serif; padding: 9mm 11mm !important; margin: 0; color: #0f172a; background: #ffffff; font-size: 10px; line-height: 1.3; box-sizing: border-box; }
        .page-brk { page-break-before: always; padding-top: 9mm; }
        .hdr { display: flex; justify-content: space-between; align-items: center; padding-bottom: 6px; }
        .hdr img { height: 52px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 16px; font-weight: 800; letter-spacing: 0.4px; }
        .hdr-mid p { margin: 2px 0; font-size: 9.5px; color: #475569; }
        .divider-navy { height: 2.5px; background: #0b2f6b !important; margin-bottom: 5px; border-bottom: 1px solid #0284c7; }
        .title-bar { background: #0b2f6b !important; color: #ffffff !important; text-align: center; padding: 6px 10px; font-weight: 800; font-size: 12px; letter-spacing: 0.5px; margin-bottom: 10px; border-radius: 2px; }
        table { width: 100%; border-collapse: collapse; font-size: 9.5px; margin-bottom: 10px; }
        .setup-tbl td, .setup-tbl th { padding: 5.5px 8px; }
        .info-tbl { table-layout: fixed; width: 100%; }
        .info-tbl td { word-break: break-word; overflow-wrap: anywhere; }
        th, td { border: 1px solid #9db4d4; padding: 4.5px 6px; text-align: left; }
        th { background: #0b2f6b !important; color: #ffffff !important; font-weight: 700; border-color: #1e3a6e; }
        .sub-hd th { background: #1e3a8a !important; color: #ffffff !important; font-weight: 700; }
        .sec-bar td { background: #1e3a8a !important; color: #ffffff !important; font-weight: 700; font-size: 10px; padding: 5px 8px; }
        .lbl { background: #e8f0fc !important; font-weight: 700; color: #0b2f6b !important; }
        .setup-tbl .lbl { width: 34%; }
        .zebra tbody tr:nth-child(even) td { background: #f8fafd !important; }
        .col-this { background: #ecfdf5 !important; color: #065f46 !important; }
        .col-todate { background: #eff6ff !important; color: #1e40af !important; }
        .sub-tot td { background: #dbe7f8 !important; font-weight: 700; color: #0b2f6b !important; }
        .due-row td { background: #0b2f6b !important; color: #ffffff !important; font-weight: 800; font-size: 10.5px; border-color: #0b2f6b; }
        .sig-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 10px; }
        .sig-box { border: 1px solid #b9c8e0; background: #fbfdff !important; padding: 8px 12px; border-radius: 3px; }
        .sig-line { border-bottom: 1px solid #475569; height: 52px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 3px; margin-bottom: 4px; }
        .doc-foot { display: flex; justify-content: space-between; margin-top: 12px; padding-top: 5px; border-top: 1px solid #cbd5e1; font-size: 8.5px; color: #64748b; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      ${includeSetup ? setupSectionHtml : ""}
      ${includeMonthly ? monthlySectionHtml : ""}
      ${includeRegister ? registerSectionHtml : ""}
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_${titleSuffix}_${claimToUse.claimReference || claimToUse.claimNumber || project.projectNumber}`);
  };

  const handleViewClaim = async (claimOverride, registerOverride) => {
    const resolved = await resolveClaimData(claimOverride, registerOverride);
    if (!resolved) return;
    const totals = computeClaimTotals(resolved.claimToUse, resolved.regRows);
    setViewData({
      claim: resolved.claimToUse,
      regRows: totals.effectiveReg,
      ...totals,
    });
  };

  const handleExportPDF = async (claimOverride, registerOverride) => {
    const claimToUse = claimOverride || activeClaim;
    if (!project || !claimToUse) return;
    setExporting(true);
    try {
      let regRows = registerOverride;
      if (!regRows) {
        const qs = claimToUse?.id ? `?claim_id=${claimToUse.id}` : "";
        const res = await axios.get(`${API}/api/boq/projects/${project.id}/register${qs}`);
        regRows = res.data || [];
      }
      await generateProgressClaimPDF(project, claimToUse, regRows);
    } catch (e) {
      console.error("Progress Claim 5-page PDF error:", e);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={{ ...T.page, padding: "24px 28px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "linear-gradient(135deg, #2563eb, #0284c7)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", boxShadow: "0 6px 18px rgba(37,99,235,0.3)" }}>
            <FaBuilding style={{ fontSize: 20 }} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: "#f8fafc" }}>Progress Claims</h1>
            <p style={{ margin: "3px 0 0", fontSize: 13, color: "#94a3b8" }}>SOP Act claim management — Setup, Monthly Valuation & Claim Register</p>
          </div>
        </div>
      </div>

      {!project && <ProjectList onSelectProject={selectProject} />}

      {project && (
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 16, flexWrap: "wrap", background: "#1e293b", border: "1px solid #334155", borderRadius: 12, padding: "12px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button type="button" onClick={backToProjects} style={{ ...T.btn("#0f172a", "#cbd5e1"), border: "1px solid #334155", fontSize: 12 }}>← All Projects</button>
              <span style={{ color: "#475569", fontSize: 14 }}>›</span>
              <span style={{ color: "#f8fafc", fontWeight: 700, fontSize: 14 }}>{project.projectName}</span>
              <span style={{ padding: "2px 10px", borderRadius: 999, fontSize: 11, fontWeight: 700, background: "rgba(56,189,248,0.14)", color: "#38bdf8", border: "1px solid rgba(56,189,248,0.3)" }}>
                {project.projectNumber}
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {TABS.map(t => (
                <button type="button" key={t.key} style={T.tab(tab === t.key)} onClick={() => handleTabChange(t.key)}>
                  {t.icon} {t.label}
                </button>
              ))}
            </div>
          </div>

          {tab === "setup" ? (
            <ClaimSetup
              project={project}
              selectedClaimId={activeClaim?.id}
              onProjectUpdated={setProject}
              onClaimChanged={handleClaimChanged}
              onExportPDF={(c) => handleExportPDF(c)}
              onPrintClaim={(c) => handlePrintClaim(c, null, "setup")}
              onViewClaim={(c) => handleViewClaim(c)}
              exporting={exporting}
            />
          ) : tab === "monthly" ? (
            <MonthlyClaimSheet
              project={project}
              claim={activeClaim}
              onClaimUpdated={handleClaimChanged}
              onExportPDF={(c) => handleExportPDF(c)}
              onPrintClaim={(c) => handlePrintClaim(c, null, "monthly")}
              onViewClaim={(c) => handleViewClaim(c)}
              exporting={exporting}
            />
          ) : (
            <ClaimRegister
              project={project}
              claim={activeClaim}
              onExportPDF={(c, rows) => handleExportPDF(c, rows)}
              onPrintClaim={(c, rows) => handlePrintClaim(c, rows, "register")}
              onViewClaim={(c, rows) => handleViewClaim(c, rows)}
              exporting={exporting}
            />
          )}
        </>
      )}

      {viewData && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10000, padding: 20 }}>
          <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 10, width: "100%", maxWidth: 960, maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "14px 20px", borderBottom: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>
                Progress Claim Preview — {viewData.claim.claimReference || viewData.claim.claimNumber || project?.projectName}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button style={T.btn("#7c3aed")} onClick={() => handlePrintClaim(viewData.claim, viewData.regRows, tab)}><FaPrint /> Print</button>
                <button style={T.btn("#334155")} onClick={() => setViewData(null)}><FaTimes /> Close</button>
              </div>
            </div>
            <div style={{ padding: 20, overflowY: "auto", fontSize: 12, color: "#e2e8f0" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, background: "#1e293b", padding: 12, borderRadius: 8, marginBottom: 16 }}>
                <div><strong>Client:</strong> {project?.clientName || "-"}</div>
                <div><strong>Claim Ref:</strong> {viewData.claim.claimReference || viewData.claim.claimNumber || "-"}</div>
                <div><strong>Address:</strong> {[project?.clientAddress, project?.clientAddress2].filter(Boolean).join(", ") || "-"}</div>
                <div><strong>Claim Date:</strong> {fmtDate(viewData.claim.claimDate)}</div>
                <div><strong>Tel / Email:</strong> {[project?.clientTel, project?.clientEmail].filter(Boolean).join(" / ") || "-"}</div>
                <div><strong>Period:</strong> {viewData.claim.claimMonth || viewData.claim.startMonth || "-"}</div>
                <div><strong>Attention:</strong> {[project?.clientAttn, project?.clientDesignation].filter(Boolean).join(" — ") || "-"}</div>
                <div><strong>Quotation / PO:</strong> {[viewData.claim.approvedQuotationRef, viewData.claim.poLoaNo].filter(Boolean).join(" / ") || "-"}</div>
                <div><strong>Project:</strong> {project?.projectName || "-"}</div>
                <div><strong>Amount Due This Claim:</strong> <span style={{ color: "#34d399", fontWeight: 700 }}>{fmt(viewData.amountDue)}</span></div>
              </div>

              <div style={{ fontWeight: 700, color: "#38bdf8", marginBottom: 6 }}>A — Contract Works ({viewData.partA.length})</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                <thead>
                  <tr>
                    <th style={T.th}>Item</th><th style={T.th}>Description</th><th style={T.th}>Unit</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Qty</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Rate</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Contract (S$)</th>
                    <th style={{ ...T.th, textAlign: "right" }}>To Date Qty / % / Amt</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Prev Qty / % / Amt</th>
                    <th style={{ ...T.th, textAlign: "right" }}>This Claim Qty / % / Amt</th>
                  </tr>
                </thead>
                <tbody>
                  {viewData.partA.length === 0 ? (
                    <tr><td colSpan={9} style={{ ...T.td, textAlign: "center", color: "#64748b" }}>No contract works items</td></tr>
                  ) : viewData.partA.map((r, i) => {
                    const c = calcClaimRow(r);
                    return (
                      <tr key={i}>
                        <td style={T.td}>{r.item || i + 1}</td>
                        <td style={T.td}>{r.description || "-"}</td>
                        <td style={T.td}>{r.unit || "-"}</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{c.qty}</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{fmt(c.rate)}</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{fmt(c.contract)}</td>
                        <td style={{ ...T.td, textAlign: "right", color: "#38bdf8" }}>{c.toDateQty} ({c.toDatePct}% · {fmt(c.toDateAmt)})</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{c.prevQty} ({c.prevPct}% · {fmt(c.prevAmt)})</td>
                        <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981" }}>{c.thisClaimQty} ({c.thisClaimPct}% · {fmt(c.thisClaim)})</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div style={{ fontWeight: 700, color: "#a78bfa", marginBottom: 6 }}>B — Approved Variation Orders ({viewData.partB.length})</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                <thead>
                  <tr>
                    <th style={T.th}>Item</th><th style={T.th}>Description</th><th style={T.th}>Unit</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Qty</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Rate</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Contract (S$)</th>
                    <th style={{ ...T.th, textAlign: "right" }}>To Date Qty / % / Amt</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Prev Qty / % / Amt</th>
                    <th style={{ ...T.th, textAlign: "right" }}>This Claim Qty / % / Amt</th>
                  </tr>
                </thead>
                <tbody>
                  {viewData.partB.length === 0 ? (
                    <tr><td colSpan={9} style={{ ...T.td, textAlign: "center", color: "#64748b" }}>No variation orders</td></tr>
                  ) : viewData.partB.map((r, i) => {
                    const c = calcClaimRow(r);
                    return (
                      <tr key={i}>
                        <td style={T.td}>{r.item || i + 1}</td>
                        <td style={T.td}>{r.description || "-"}</td>
                        <td style={T.td}>{r.unit || "-"}</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{c.qty}</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{fmt(c.rate)}</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{fmt(c.contract)}</td>
                        <td style={{ ...T.td, textAlign: "right", color: "#38bdf8" }}>{c.toDateQty} ({c.toDatePct}% · {fmt(c.toDateAmt)})</td>
                        <td style={{ ...T.td, textAlign: "right" }}>{c.prevQty} ({c.prevPct}% · {fmt(c.prevAmt)})</td>
                        <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981" }}>{c.thisClaimQty} ({c.thisClaimPct}% · {fmt(c.thisClaim)})</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div style={{ fontWeight: 700, color: "#f8fafc", marginBottom: 6 }}>Claim Summary</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                <tbody>
                  <tr><td style={T.td}>1. Contract works (A)</td><td style={{ ...T.td, textAlign: "right" }}>{fmt(viewData.subA.thisClaim)}</td></tr>
                  <tr><td style={T.td}>2. Variation orders (B)</td><td style={{ ...T.td, textAlign: "right" }}>{fmt(viewData.subB.thisClaim)}</td></tr>
                  <tr><td style={{ ...T.td, fontWeight: 700 }}>3. Gross value of work done (1 + 2)</td><td style={{ ...T.td, textAlign: "right", fontWeight: 700 }}>{fmt(viewData.grossThisClaim)}</td></tr>
                  <tr><td style={T.td}>4. Less retention ({viewData.retPct}%, limit {viewData.retLimitPct}% of contract sum)</td><td style={{ ...T.td, textAlign: "right", color: "#f59e0b" }}>{fmt(viewData.retThisClaim)}</td></tr>
                  <tr><td style={{ ...T.td, fontWeight: 700 }}>5. Net value of work done (3 + 4)</td><td style={{ ...T.td, textAlign: "right", fontWeight: 700 }}>{fmt(viewData.netThisClaim)}</td></tr>
                  <tr><td style={T.td}>{viewData.claim.gstRegistered ? `6. GST (${viewData.gstRate}%)` : "6. GST — not applicable (not GST registered)"}</td><td style={{ ...T.td, textAlign: "right" }}>{viewData.claim.gstRegistered ? fmt(viewData.gstThisClaim) : "—"}</td></tr>
                  <tr style={{ background: "rgba(16,185,129,0.14)" }}><td style={{ ...T.td, fontWeight: 800 }}>AMOUNT DUE THIS CLAIM (S$)</td><td style={{ ...T.td, textAlign: "right", fontWeight: 800, color: "#34d399" }}>{fmt(viewData.amountDue)}</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BOQModule;
