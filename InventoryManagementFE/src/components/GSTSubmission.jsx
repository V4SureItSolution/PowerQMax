import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import {
  FaFileInvoice,
  FaSyncAlt,
  FaPrint,
  FaSearch,
  FaCheckCircle,
  FaClock,
  FaCoins,
  FaReceipt,
  FaPlus,
  FaBalanceScale,
  FaInfoCircle,
  FaArrowRight,
} from "react-icons/fa";
import { CheckCircle, Pencil } from "lucide-react";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";
import { ActionGroup, ActionBtn } from "./ActionMenu";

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

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const fmt = (n) =>
  (parseFloat(n) || 0).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtD = (d) => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return d;
  }
};

const GSTReturn = () => {
  const navigate = useNavigate();

  const [tab, setTab] = useState(0);
  const [periods, setPeriods] = useState([]);
  const [period, setPeriod] = useState("All");
  const [search, setSearch] = useState("");
  const [gstRate, setGstRate] = useState(9.0);
  const [gstRegistered, setGstRegistered] = useState(true);
  const [editRate, setEditRate] = useState(false);
  const [rateInput, setRateInput] = useState("9");
  const [recalculating, setRecalculating] = useState(false);

  // Per-row GST editing modals
  const [editingInv, setEditingInv] = useState(null);
  const [invEditForm, setInvEditForm] = useState({ taxCode: "SR", gstRate: "9" });
  const [editingPurch, setEditingPurch] = useState(null);
  const [purchEditForm, setPurchEditForm] = useState({ taxCode: "TX", amountExclGst: "0", gstPaid: "0" });
  const [savingRowEdit, setSavingRowEdit] = useState(false);

  const [salesRows, setSalesRows] = useState([]);
  const [purchRows, setPurchRows] = useState([]);
  const [unpaidRows, setUnpaidRows] = useState([]);
  const [f5, setF5] = useState(null);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const notify = (msg, isErr = false) => {
    if (isErr) {
      setErr(msg);
      setTimeout(() => setErr(""), 4000);
    } else {
      setOk(msg);
      setTimeout(() => setOk(""), 3500);
    }
  };

  const loadPeriods = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/api/gst/periods`);
      const list = r.data || [];
      setPeriods(list);
    } catch (ex) {
      const detail =
        ex?.response?.data?.error ||
        ex?.response?.data?.message ||
        (ex?.response?.status ? `HTTP ${ex.response.status}` : ex?.message);
      notify(`Failed to load GST periods${detail ? `: ${detail}` : ""}`, true);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const targetPeriod = period || "All";
      const [srRes, prRes, f5Res, urRes] = await Promise.allSettled([
        axios.get(`${API}/api/gst/sales-register`, { params: { period: targetPeriod } }),
        axios.get(`${API}/api/gst/purchase-register`, { params: { period: targetPeriod } }),
        axios.get(`${API}/api/gst/f5-summary`, { params: { period: targetPeriod } }),
        axios.get(`${API}/api/gst/unpaid-invoices`),
      ]);

      const coreErrors = [];
      if (srRes.status === "fulfilled") {
        setSalesRows(srRes.value.data?.rows || []);
      } else {
        const e = srRes.reason;
        coreErrors.push(e?.response?.data?.error || (e?.response?.status ? `Sales HTTP ${e.response.status}` : e?.message));
      }

      if (prRes.status === "fulfilled") {
        setPurchRows(prRes.value.data?.rows || []);
      } else {
        const e = prRes.reason;
        coreErrors.push(e?.response?.data?.error || (e?.response?.status ? `Purchases HTTP ${e.response.status}` : e?.message));
      }

      if (f5Res.status === "fulfilled") {
        setF5(f5Res.value.data || null);
      } else {
        const e = f5Res.reason;
        coreErrors.push(e?.response?.data?.error || (e?.response?.status ? `F5 HTTP ${e.response.status}` : e?.message));
      }

      if (urRes.status === "fulfilled") {
        setUnpaidRows(urRes.value.data?.rows || []);
      } else {
        setUnpaidRows([]);
        if (urRes.reason?.response?.status === 404 && coreErrors.length === 0) {
          notify("Backend restart required (python run.py) to load Pending Unpaid Invoices sync.", true);
        }
      }

      if (coreErrors.length > 0) {
        notify(`Failed to load GST submission data: ${coreErrors[0]}`, true);
      }
    } catch (ex) {
      notify(`Failed to load GST submission data: ${ex?.message || "Unknown error"}`, true);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    axios
      .get(`${API}/api/gst/rate`)
      .then((r) => {
        const rateVal = r.data?.gstRate !== undefined ? parseFloat(r.data.gstRate) : 9.0;
        const regVal = r.data?.gstRegistered !== undefined ? Boolean(r.data.gstRegistered) : true;
        setGstRate(isNaN(rateVal) ? 9.0 : rateVal);
        setRateInput(String(isNaN(rateVal) ? 9.0 : rateVal));
        setGstRegistered(regVal);
      })
      .catch(() => {});
    loadPeriods();
  }, [loadPeriods]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveRate = async () => {
    try {
      const val = parseFloat(rateInput);
      if (isNaN(val) || val < 0 || val > 100) {
        notify("Enter a valid GST rate (0–100%)", true);
        return;
      }
      const res = await axios.put(`${API}/api/gst/rate`, { gstRate: val, gstRegistered });
      const savedRate = res.data?.gstRate !== undefined ? parseFloat(res.data.gstRate) : val;
      setGstRate(savedRate);
      setRateInput(String(savedRate));
      setEditRate(false);
      notify(`GST rate updated to ${savedRate}%. Click "Apply to Existing Bills" if you want to recalculate saved records.`);
      loadData();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to update GST rate", true);
    }
  };

  const handleToggleGstRegistered = async () => {
    const nextReg = !gstRegistered;
    try {
      const res = await axios.put(`${API}/api/gst/rate`, { gstRate, gstRegistered: nextReg });
      setGstRegistered(res.data?.gstRegistered !== undefined ? Boolean(res.data.gstRegistered) : nextReg);
      notify(
        nextReg
          ? `GST Registered enabled (${gstRate}% GST will auto-apply to new Invoices).`
          : "GST Registered set to No (new Invoices will default to 0% GST)."
      );
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to update GST registration status", true);
    }
  };

  const handleRecalculateExisting = async () => {
    const scopeLabel = period === "All" ? "ALL periods" : `period "${period}"`;
    const msg = `Recalculate Purchase Orders (TX/IM/BL at ${gstRate}%) and Invoices (${
      gstRegistered ? `${gstRate}%` : "0% (Non-GST)"
    }) for ${scopeLabel}?\n\nThis updates saved GST amounts in the database.`;
    if (!window.confirm(msg)) return;
    setRecalculating(true);
    try {
      const res = await axios.post(`${API}/api/gst/recalculate`, {
        period,
        target: "all",
        includeUnpaid: true,
      });
      notify(
        `Updated ${res.data?.updatedInvoices || 0} invoice(s) and ${res.data?.updatedBills || 0} purchase order(s) at ${res.data?.gstRate ?? gstRate}%.`
      );
      await loadPeriods();
      await loadData();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to recalculate existing bills", true);
    } finally {
      setRecalculating(false);
    }
  };

  const openEditInvoiceGst = (row) => {
    setEditingInv(row);
    const defaultRate = row.gstRate && row.gstRate > 0 ? row.gstRate : gstRate;
    setInvEditForm({
      taxCode: row.taxCode || (row.gst > 0 ? "SR" : "ZR"),
      gstRate: String(row.gst > 0 ? defaultRate : gstRate),
    });
  };

  const handleSaveInvoiceGst = async () => {
    if (!editingInv) return;
    setSavingRowEdit(true);
    try {
      const rateNum = invEditForm.taxCode === "ZR" ? 0 : parseFloat(invEditForm.gstRate);
      if (invEditForm.taxCode !== "ZR" && (isNaN(rateNum) || rateNum < 0 || rateNum > 100)) {
        notify("Enter a valid GST rate (0–100%)", true);
        setSavingRowEdit(false);
        return;
      }
      await axios.put(`${API}/api/gst/invoice/${editingInv.id}`, {
        taxCode: invEditForm.taxCode,
        gstRate: rateNum,
      });
      notify(`Updated GST for Invoice ${editingInv.invoiceNo}`);
      setEditingInv(null);
      await loadData();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to update invoice GST", true);
    } finally {
      setSavingRowEdit(false);
    }
  };

  const openEditPurchGst = (row) => {
    setEditingPurch(row);
    const excl = parseFloat(row.amountExclGst) || 0;
    const paid = parseFloat(row.gstPaid) || 0;
    setPurchEditForm({
      taxCode: row.taxCode || "TX",
      amountExclGst: String(excl),
      gstPaid: String(paid),
    });
  };

  const handleSavePurchGst = async () => {
    if (!editingPurch) return;
    setSavingRowEdit(true);
    try {
      await axios.put(`${API}/api/gst/purchase-bill/${editingPurch.id}`, {
        source: editingPurch.source || "purchase_order",
        taxCode: purchEditForm.taxCode,
        amountExclGst: parseFloat(purchEditForm.amountExclGst) || 0,
        gstPaid: parseFloat(purchEditForm.gstPaid) || 0,
      });
      notify(`Updated GST for ${editingPurch.source === "company_bill" ? "Purchase Bill" : "Purchase Order"} ${editingPurch.billNo || `#${editingPurch.id}`}`);
      setEditingPurch(null);
      await loadData();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to update purchase order GST", true);
    } finally {
      setSavingRowEdit(false);
    }
  };

  const handleMarkInvoicePaid = async (inv) => {
    try {
      const res = await axios.patch(`${API}/api/invoice/${inv.id}/payment`, {
        paymentStatus: "paid",
        paymentMethod: "Bank Transfer",
      });
      if (res.data?.success) {
        notify(`Invoice ${inv.invoiceNo} marked as Paid and moved into GST Submission!`);
        await loadPeriods();
        await loadData();
      }
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to mark invoice as paid", true);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredSales = q
    ? salesRows.filter(
        (r) =>
          (r.invoiceNo || "").toLowerCase().includes(q) ||
          (r.customer || "").toLowerCase().includes(q) ||
          (r.project || "").toLowerCase().includes(q)
      )
    : salesRows;

  const purchaseOrderRows = purchRows.filter((r) => (r.source || "purchase_order") !== "company_bill");
  const purchaseBillRows = purchRows.filter((r) => r.source === "company_bill");

  const filterPurchaseList = (rows) =>
    q
      ? rows.filter(
          (r) =>
            (r.billNo || "").toLowerCase().includes(q) ||
            (r.supplier || "").toLowerCase().includes(q) ||
            (r.description || "").toLowerCase().includes(q)
        )
      : rows;

  const filteredPOs = filterPurchaseList(purchaseOrderRows);
  const filteredCompanyBills = filterPurchaseList(purchaseBillRows);

  const filteredUnpaid = q
    ? unpaidRows.filter(
        (r) =>
          (r.invoiceNo || "").toLowerCase().includes(q) ||
          (r.customer || "").toLowerCase().includes(q)
      )
    : unpaidRows;

  const salesTotals = filteredSales.reduce(
    (a, r) => ({
      excl: a.excl + (r.amountExclGst || 0),
      gst: a.gst + (r.gst || 0),
      total: a.total + (r.total || 0),
    }),
    { excl: 0, gst: 0, total: 0 }
  );

  const sumPurchaseRows = (rows) =>
    rows.reduce(
      (a, r) => ({
        excl: a.excl + (parseFloat(r.amountExclGst) || 0),
        gstPaid: a.gstPaid + (parseFloat(r.gstPaid) || 0),
        claimable: a.claimable + (parseFloat(r.gstClaimable) || 0),
        total: a.total + (parseFloat(r.total) || 0),
      }),
      { excl: 0, gstPaid: 0, claimable: 0, total: 0 }
    );

  const poTotals = sumPurchaseRows(filteredPOs);
  const companyBillTotals = sumPurchaseRows(filteredCompanyBills);

  const handlePrintGSTReturn = (scope = "all") => {
    const periodLabel = period === "All" ? "All Periods" : period;
    const netGst = f5?.box8_netGst || 0;

    const escHtml = (v) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const useSalesRows = scope === "sales" && tab === 1 && q ? filteredSales : salesRows;
    const usePORows = scope === "purchase_orders" && tab === 2 && q ? filteredPOs : purchaseOrderRows;
    const useBillRows = scope === "purchase_bills" && tab === 3 && q ? filteredCompanyBills : purchaseBillRows;

    const repSalesTotals = useSalesRows.reduce(
      (a, r) => ({
        excl: a.excl + (parseFloat(r.amountExclGst) || 0),
        gst: a.gst + (parseFloat(r.gst) || 0),
        total: a.total + (parseFloat(r.total) || 0),
      }),
      { excl: 0, gst: 0, total: 0 }
    );

    const repPOTotals = sumPurchaseRows(usePORows);
    const repBillTotals = sumPurchaseRows(useBillRows);

    const salesHtml =
      useSalesRows
        .map(
          (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="white-space:nowrap;">${escHtml(fmtD(r.paymentDate || r.invoiceDate))}</td>
        <td style="white-space:nowrap;">${escHtml(fmtD(r.invoiceDate))}</td>
        <td style="white-space:nowrap;font-weight:700;color:#0b2f6b;">${escHtml(r.invoiceNo)}</td>
        <td>${escHtml(r.customer || "-")}</td>
        <td>${escHtml(r.project || "—")}</td>
        <td style="text-align:center;">
          <span class="tax-pill ${r.taxCode === "SR" ? "pill-green" : "pill-gray"}">${escHtml(r.taxCode || "-")}</span>
        </td>
        <td style="text-align:right;white-space:nowrap;">$${fmt(r.amountExclGst)}</td>
        <td style="text-align:right;white-space:nowrap;">$${fmt(r.gst)}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:700;">$${fmt(r.total)}</td>
      </tr>`
        )
        .join("") || `<tr><td colspan="10" style="text-align:center;">No paid invoices for this period</td></tr>`;

    const buildPurchRowsHtml = (rows, emptyLabel) =>
      rows
        .map((r, i) => {
          const isClaimable = ["TX", "IM"].includes(r.taxCode);
          return `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="white-space:nowrap;">${escHtml(fmtD(r.billDate))}</td>
        <td style="white-space:nowrap;font-weight:700;color:#0b2f6b;">${escHtml(r.billNo || "-")}</td>
        <td>${escHtml(r.supplier || "-")}</td>
        <td>${escHtml(r.description || "—")}</td>
        <td style="text-align:center;">
          <span class="tax-pill ${isClaimable ? "pill-green" : "pill-gray"}">${escHtml(r.taxCode || "-")}</span>
        </td>
        <td style="text-align:right;white-space:nowrap;">$${fmt(r.amountExclGst)}</td>
        <td style="text-align:right;white-space:nowrap;">$${fmt(r.gstPaid)}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:700;color:${isClaimable ? "#047857" : "#475569"};">$${fmt(r.gstClaimable)}</td>
        <td style="text-align:right;white-space:nowrap;font-weight:700;">$${fmt(r.total)}</td>
      </tr>`;
        })
        .join("") || `<tr><td colspan="10" style="text-align:center;">${emptyLabel}</td></tr>`;

    const poHtml = buildPurchRowsHtml(usePORows, "No purchase orders for this period");
    const billHtml = buildPurchRowsHtml(useBillRows, "No purchase bills for this period");

    const generatedOn = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const headerHtml = (reportTitle, subMetaHtml) => `
      <table class="header-table">
        <tr>
          <td class="header-left"><img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max Logo" /></td>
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
          <td class="header-right"><img src="${BCA_LOGO_BASE64}" alt="BCA Logo" /></td>
        </tr>
      </table>
      <div class="divider-container">
        <div class="divider-thick"></div>
        <div class="divider-gap"></div>
        <div class="divider-thin"></div>
      </div>
      <div class="doc-title">${reportTitle}</div>
      <div class="doc-sub">Accounting Period: <strong>${escHtml(periodLabel)}</strong> &nbsp;&bull;&nbsp; Standard GST Rate: <strong>${gstRate}%</strong> &nbsp;&bull;&nbsp; Report Date: <strong>${generatedOn}</strong></div>
      ${subMetaHtml}`;

    const plainRegisterHeaderHtml = (reportTitle, subMetaHtml) => `
      <div class="doc-title" style="margin-top:0;">${reportTitle}</div>
      <div class="doc-sub">Accounting Period: <strong>${escHtml(periodLabel)}</strong> &nbsp;&bull;&nbsp; Standard GST Rate: <strong>${gstRate}%</strong> &nbsp;&bull;&nbsp; Report Date: <strong>${generatedOn}</strong></div>
      ${subMetaHtml}`;

    const footerSignHtml = (declText) => `
      <div class="bottom-sign">
        <div class="sign-note">
          <strong>Declaration:</strong> ${declText}<br/>
          Prepared By: POWERQ MAX ENGINEERING PTE LTD &nbsp;|&nbsp; Date: ${generatedOn}
        </div>
        <div class="stamp-wrap">${renderCompanyStampBlock()}</div>
      </div>`;

    const f5MetaStrip = `
      <div class="meta-strip">
        <span><strong>Paid Sales Invoices:</strong> ${useSalesRows.length} ($${fmt(repSalesTotals.total)})</span>
        <span><strong>Purchase Orders:</strong> ${usePORows.length} ($${fmt(repPOTotals.total)})</span>
        <span><strong>Purchase Bills:</strong> ${useBillRows.length} ($${fmt(repBillTotals.total)})</span>
        <span><strong>${netGst >= 0 ? "Net Payable to IRAS" : "Net Refundable"}:</strong> $${fmt(Math.abs(netGst))}</span>
      </div>`;

    const salesMetaStrip = `
      <div class="meta-strip">
        <span><strong>Total Paid Invoices:</strong> ${useSalesRows.length}${scope === "sales" && tab === 1 && q ? ` (Filter: "${escHtml(search)}")` : ""}</span>
        <span><strong>Excl. GST:</strong> $${fmt(repSalesTotals.excl)}</span>
        <span><strong>Output Tax (GST):</strong> $${fmt(repSalesTotals.gst)}</span>
        <span><strong>Total Incl. GST:</strong> $${fmt(repSalesTotals.total)}</span>
      </div>`;

    const buildPurchMetaStrip = (label, rows, totals, activeTabIdx) => `
      <div class="meta-strip">
        <span><strong>Total ${label}:</strong> ${rows.length}${tab === activeTabIdx && q ? ` (Filter: "${escHtml(search)}")` : ""}</span>
        <span><strong>Excl. GST:</strong> $${fmt(totals.excl)}</span>
        <span><strong>GST Paid:</strong> $${fmt(totals.gstPaid)}</span>
        <span><strong>Claimable Input Tax:</strong> $${fmt(totals.claimable)}</span>
        <span><strong>Total:</strong> $${fmt(totals.total)}</span>
      </div>`;

    const poMetaStrip = buildPurchMetaStrip("Purchase Orders", usePORows, repPOTotals, 2);
    const billMetaStrip = buildPurchMetaStrip("Purchase Bills", useBillRows, repBillTotals, 3);

    const f5TableHtml = `
      <h3 style="margin-top:4px;">GST Summary</h3>
      <table class="rep">
        <thead><tr><th style="width:70px;">Box</th><th>Description</th><th style="width:140px;text-align:right;">Amount (SGD)</th></tr></thead>
        <tbody>
          <tr><td><strong>Box 1</strong></td><td>Total Value of Standard-Rated Supplies (Paid Invoices)</td><td style="text-align:right;">$${fmt(f5?.box1_stdRatedSupplies)}</td></tr>
          <tr><td><strong>Box 2</strong></td><td>Total Value of Zero-Rated Supplies</td><td style="text-align:right;">$${fmt(f5?.box2_zeroRatedSupplies)}</td></tr>
          <tr><td><strong>Box 3</strong></td><td>Total Value of Exempt Supplies</td><td style="text-align:right;">$${fmt(f5?.box3_exemptSupplies)}</td></tr>
          <tr class="sub-row"><td><strong>Box 4</strong></td><td><strong>Total Supplies (Box 1 + Box 2 + Box 3)</strong></td><td style="text-align:right;"><strong>$${fmt(f5?.box4_totalSupplies)}</strong></td></tr>
          <tr><td><strong>Box 5</strong></td><td>Total Value of Taxable Purchases</td><td style="text-align:right;">$${fmt(f5?.box5_taxablePurchases)}</td></tr>
          <tr><td><strong>Box 6</strong></td><td>Output Tax Due (from Paid Invoices)</td><td style="text-align:right;">$${fmt(f5?.box6_outputTax)}</td></tr>
          <tr><td><strong>Box 7</strong></td><td>Input Tax &amp; Refunds Claimed (Purchase Orders &amp; Bills TX / IM)</td><td style="text-align:right;">$${fmt(f5?.box7_inputTax)}</td></tr>
        </tbody>
        <tfoot><tr>
          <td>Box 8</td>
          <td>Net GST ${netGst >= 0 ? "Payable to IRAS (Box 6 − Box 7)" : "Refundable from IRAS (Box 7 − Box 6)"}</td>
          <td class="hi" style="text-align:right;">$${fmt(Math.abs(netGst))}</td>
        </tr></tfoot>
      </table>`;

    const salesTableHtml = `
      <h3>Paid Invoices — Output Tax Register (${useSalesRows.length})</h3>
      <table class="rep">
        <thead><tr>
          <th style="width:28px;text-align:center;">No.</th>
          <th style="width:66px;">Paid Date</th>
          <th style="width:66px;">Inv Date</th>
          <th style="width:78px;">Invoice #</th>
          <th>Customer</th>
          <th>PO Ref</th>
          <th style="width:36px;text-align:center;">Code</th>
          <th style="width:72px;text-align:right;">Excl. GST</th>
          <th style="width:62px;text-align:right;">GST</th>
          <th style="width:74px;text-align:right;">Total</th>
        </tr></thead>
        <tbody>${salesHtml}</tbody>
        <tfoot><tr>
          <td colspan="7">TOTAL PAID INVOICES (${useSalesRows.length})</td>
          <td style="text-align:right;white-space:nowrap;">$${fmt(repSalesTotals.excl)}</td>
          <td style="text-align:right;white-space:nowrap;">$${fmt(repSalesTotals.gst)}</td>
          <td class="hi" style="text-align:right;white-space:nowrap;">$${fmt(repSalesTotals.total)}</td>
        </tr></tfoot>
      </table>`;

    const buildPurchTableHtml = (titleLabel, totalLabel, rows, rowsHtml, totals) => `
      <h3>${titleLabel} (${rows.length})</h3>
      <table class="rep">
        <thead><tr>
          <th style="width:28px;text-align:center;">No.</th>
          <th style="width:66px;">Bill Date</th>
          <th style="width:78px;">Bill #</th>
          <th>Supplier / Vendor</th>
          <th>Description</th>
          <th style="width:36px;text-align:center;">Code</th>
          <th style="width:68px;text-align:right;">Excl. GST</th>
          <th style="width:62px;text-align:right;">GST Paid</th>
          <th style="width:66px;text-align:right;">Claimable</th>
          <th style="width:72px;text-align:right;">Total</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="6">${totalLabel} (${rows.length})</td>
          <td style="text-align:right;white-space:nowrap;">$${fmt(totals.excl)}</td>
          <td style="text-align:right;white-space:nowrap;">$${fmt(totals.gstPaid)}</td>
          <td style="text-align:right;white-space:nowrap;">$${fmt(totals.claimable)}</td>
          <td class="hi" style="text-align:right;white-space:nowrap;">$${fmt(totals.total)}</td>
        </tr></tfoot>
      </table>`;

    const poTableHtml = buildPurchTableHtml("Purchase Orders — Input Tax Register", "TOTAL PURCHASE ORDERS", usePORows, poHtml, repPOTotals);
    const billTableHtml = buildPurchTableHtml("Purchase Bills — Input Tax Register", "TOTAL PURCHASE BILLS", useBillRows, billHtml, repBillTotals);

    let bodySectionsHtml = "";
    let docTitle = `PowerQmax_GST_F5_${periodLabel}`;

    if (scope === "f5") {
      docTitle = `PowerQmax_GST_Summary_${periodLabel}`;
      bodySectionsHtml = `
        <div class="report-wrap">
          ${headerHtml("GST SUMMARY", f5MetaStrip)}
          ${f5TableHtml}
          ${footerSignHtml("Prepared from paid sales invoices and recorded supplier purchase orders & purchase bills in accordance with IRAS GST F5 reporting.")}
        </div>`;
    } else if (scope === "sales") {
      docTitle = `GST_Paid_Invoices_${periodLabel}`;
      bodySectionsHtml = `
        <div class="report-wrap">
          ${plainRegisterHeaderHtml("PAID INVOICES — OUTPUT TAX REGISTER", salesMetaStrip)}
          ${salesTableHtml}
        </div>`;
    } else if (scope === "purchase_orders") {
      docTitle = `GST_Purchase_Orders_${periodLabel}`;
      bodySectionsHtml = `
        <div class="report-wrap">
          ${plainRegisterHeaderHtml("PURCHASE ORDERS — INPUT TAX REGISTER", poMetaStrip)}
          ${poTableHtml}
        </div>`;
    } else if (scope === "purchase_bills") {
      docTitle = `GST_Purchase_Bills_${periodLabel}`;
      bodySectionsHtml = `
        <div class="report-wrap">
          ${plainRegisterHeaderHtml("PURCHASE BILLS — INPUT TAX REGISTER", billMetaStrip)}
          ${billTableHtml}
        </div>`;
    } else {
      docTitle = `PowerQmax_GST_Full_Return_${periodLabel}`;
      bodySectionsHtml = `
        <div class="report-wrap">
          ${headerHtml("IRAS GST F5 SUBMISSION REPORT", f5MetaStrip)}
          ${f5TableHtml}
          ${footerSignHtml("Prepared from paid sales invoices and recorded purchase orders & purchase bills in accordance with IRAS GST F5 reporting.")}
          <div class="page-brk"></div>
          ${plainRegisterHeaderHtml("PAID INVOICES — OUTPUT TAX REGISTER", salesMetaStrip)}
          ${salesTableHtml}
          <div class="page-brk"></div>
          ${plainRegisterHeaderHtml("PURCHASE ORDERS — INPUT TAX REGISTER", poMetaStrip)}
          ${poTableHtml}
          <div class="page-brk"></div>
          ${plainRegisterHeaderHtml("PURCHASE BILLS — INPUT TAX REGISTER", billMetaStrip)}
          ${billTableHtml}
        </div>`;
    }

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${escHtml(docTitle)}</title>
      <style>
        ${COMPANY_STAMP_CSS}
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        @page { size: A4 portrait; margin: 0; }
        body {
          font-family: Arial, Helvetica, sans-serif;
          margin: 0;
          padding: 10mm 11mm 12mm 11mm !important;
          color: #0f172a;
          background: #ffffff;
          font-size: 9.5px;
          line-height: 1.3;
        }
        .report-wrap { width: 100%; max-width: 780px; margin: 0 auto; }
        .page-brk { page-break-before: always; break-before: page; padding-top: 2px; }
        /* Quotation-style Header */
        .header-table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 4px; }
        .header-left { width: 112px; vertical-align: middle; text-align: left; }
        .header-left img { width: 98px; height: auto; display: block; }
        .header-center { text-align: center; vertical-align: middle; padding: 0 6px; }
        .header-right { width: 112px; vertical-align: middle; text-align: right; }
        .header-right img { width: 60px; height: auto; display: inline-block; }
        .company-name { color: #0b2f6b !important; font-size: 13pt; font-weight: 800; letter-spacing: 0.3px; margin-bottom: 2px; text-transform: uppercase; }
        .company-tags { color: #0284c7 !important; font-size: 8.2pt; font-weight: 600; margin-bottom: 2px; }
        .company-tags span { margin: 0 1px; }
        .company-info { color: #475569 !important; font-size: 7.8pt; line-height: 1.35; }
        .company-info strong { color: #1e293b !important; }
        .divider-container { margin: 5px 0 8px 0; width: 100%; }
        .divider-thick { height: 2.5px; background-color: #0b2f6b !important; width: 100%; }
        .divider-gap { height: 2px; }
        .divider-thin { height: 1px; background-color: #38bdf8 !important; width: 100%; }
        /* Report Title */
        .doc-title { text-align: center; color: #0b2f6b !important; font-size: 13pt; font-weight: 800; letter-spacing: 1px; margin: 2px 0 3px; text-transform: uppercase; }
        .doc-sub { text-align: center; color: #475569 !important; font-size: 8.2pt; margin-bottom: 8px; }
        .meta-strip {
          display: flex;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
          background-color: #e8f0fc !important;
          border: 1px solid #9db4d4;
          border-radius: 4px;
          padding: 6px 10px;
          font-size: 8.2pt;
          color: #0b2f6b !important;
          margin-bottom: 10px;
        }
        /* Section Titles & Tables */
        h3 {
          color: #0b2f6b !important;
          font-size: 9.2pt;
          font-weight: 800;
          margin: 10px 0 5px 0;
          padding-left: 7px;
          border-left: 3.5px solid #0284c7;
          text-transform: uppercase;
          letter-spacing: 0.4px;
        }
        table.rep { width: 100%; border-collapse: collapse; margin-bottom: 10px; table-layout: auto; }
        table.rep thead { display: table-header-group; }
        table.rep tr { page-break-inside: avoid; break-inside: avoid; }
        table.rep th, table.rep td {
          border: 1px solid #9db4d4;
          padding: 4.5px 6px;
          font-size: 8pt;
          text-align: left;
          word-break: break-word;
          vertical-align: middle;
        }
        table.rep thead th {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          font-weight: 700;
          border-color: #1e3a6e;
          font-size: 7.8pt;
        }
        table.rep tbody tr:nth-child(even) td { background-color: #f8fafd !important; }
        table.rep tbody tr.sub-row td {
          background-color: #e0f2fe !important;
          color: #0b2f6b !important;
          font-weight: 700;
        }
        table.rep tfoot { display: table-row-group; }
        table.rep tfoot td {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          font-weight: 800;
          border-color: #0b2f6b;
          font-size: 8.2pt;
        }
        table.rep tfoot td.hi { color: #fde047 !important; }
        .tax-pill { display: inline-block; padding: 1px 5px; border-radius: 8px; font-size: 7.2pt; font-weight: 700; }
        .pill-green { background-color: #dcfce7 !important; color: #166534 !important; border: 1px solid #86efac; }
        .pill-gray { background-color: #f1f5f9 !important; color: #475569 !important; border: 1px solid #cbd5e1; }
        .bottom-sign {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          margin-top: 14px;
          padding-top: 8px;
          border-top: 1px dashed #9db4d4;
          page-break-inside: avoid;
          break-inside: avoid;
        }
        .sign-note { font-size: 8pt; color: #475569 !important; max-width: 65%; line-height: 1.4; }
        .stamp-wrap { flex-shrink: 0; }
      </style></head><body>
      ${bodySectionsHtml}
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, docTitle);
  };

  const styles = {
    container: {
      padding: "clamp(12px, 2.5vw, 24px)",
      minHeight: "100vh",
      backgroundColor: "#0f172a",
      color: "#f8fafc",
      fontFamily: "system-ui, -apple-system, sans-serif",
    },
    headerRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "20px",
      flexWrap: "wrap",
      gap: "14px",
    },
    title: {
      fontSize: "26px",
      fontWeight: "700",
      color: "#ffffff",
      display: "flex",
      alignItems: "center",
      gap: "12px",
      margin: 0,
    },
    btnPrimary: {
      backgroundColor: "#2563eb",
      color: "#ffffff",
      padding: "9px 16px",
      borderRadius: "8px",
      border: "none",
      fontWeight: "600",
      fontSize: "13px",
      display: "inline-flex",
      alignItems: "center",
      gap: "7px",
      cursor: "pointer",
    },
    btnSecondary: {
      backgroundColor: "#334155",
      color: "#ffffff",
      padding: "9px 15px",
      borderRadius: "8px",
      border: "none",
      fontWeight: "600",
      fontSize: "13px",
      display: "inline-flex",
      alignItems: "center",
      gap: "7px",
      cursor: "pointer",
    },
    statsGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(215px, 1fr))",
      gap: "16px",
      marginBottom: "20px",
    },
    statCard: {
      backgroundColor: "#1e293b",
      borderRadius: "12px",
      padding: "18px 20px",
      border: "1px solid #334155",
      display: "flex",
      alignItems: "center",
      gap: "14px",
    },
    statIconBox: {
      width: "46px",
      height: "46px",
      borderRadius: "10px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "20px",
      flexShrink: 0,
    },
    filterBar: {
      backgroundColor: "#1e293b",
      padding: "14px 18px",
      borderRadius: "12px",
      border: "1px solid #334155",
      display: "flex",
      flexWrap: "wrap",
      gap: "12px",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: "18px",
    },
    input: {
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      borderRadius: "8px",
      padding: "8px 12px",
      color: "#ffffff",
      fontSize: "13px",
      outline: "none",
      boxSizing: "border-box",
    },
    tabBtn: (active) => ({
      padding: "9px 16px",
      borderRadius: "8px",
      border: active ? "1px solid #3b82f6" : "1px solid #334155",
      backgroundColor: active ? "#2563eb" : "#1e293b",
      color: active ? "#ffffff" : "#94a3b8",
      cursor: "pointer",
      fontSize: "13px",
      fontWeight: "600",
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
    }),
    tableContainer: {
      backgroundColor: "#1e293b",
      borderRadius: "12px",
      border: "1px solid #334155",
      overflowX: "auto",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "left",
      fontSize: "13px",
    },
    th: {
      backgroundColor: "#111827",
      color: "#94a3b8",
      padding: "12px 14px",
      fontWeight: "600",
      textTransform: "uppercase",
      fontSize: "11px",
      letterSpacing: "0.5px",
      borderBottom: "1px solid #334155",
      whiteSpace: "nowrap",
    },
    td: {
      padding: "13px 14px",
      borderBottom: "1px solid #334155",
      color: "#e2e8f0",
    },
  };

  const tabsList = [
    { id: 0, label: "GST Summary" },
    { id: 1, label: `Paid Invoices (${salesRows.length})` },
    { id: 2, label: `Purchase Orders (${purchaseOrderRows.length})` },
    { id: 3, label: `Purchase Bills (${purchaseBillRows.length})` },
    { id: 4, label: `Pending Invoices (${unpaidRows.length})` },
  ];

  const netGstVal = f5?.box8_netGst || 0;

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.headerRow}>
        <div>
          <h1 style={styles.title}>
            <FaFileInvoice color="#38bdf8" /> GST Submission (IRAS Form F5)
          </h1>
          <p style={{ color: "#94a3b8", fontSize: "13.5px", margin: "4px 0 0 0" }}>
            Paid Invoices flow automatically into Output Tax • Claimable Purchase Orders (TX/IM) reduce Net GST Payable
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {/* GST Registered Toggle */}
          <button
            type="button"
            onClick={handleToggleGstRegistered}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              background: gstRegistered ? "rgba(16, 185, 129, 0.14)" : "rgba(148, 163, 184, 0.14)",
              border: `1px solid ${gstRegistered ? "rgba(16, 185, 129, 0.45)" : "#475569"}`,
              color: gstRegistered ? "#34d399" : "#cbd5e1",
              borderRadius: "8px",
              padding: "7px 12px",
              fontSize: "12px",
              fontWeight: "700",
              cursor: "pointer",
            }}
            title="Toggle whether PowerQ Max invoices charge GST by default"
          >
            GST Registered: {gstRegistered ? "YES" : "NO"}
          </button>

          {/* GST Rate Setting */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px", background: "#1e293b", border: "1px solid #334155", borderRadius: "8px", padding: "6px 12px" }}>
            <span style={{ fontSize: "12px", color: "#94a3b8" }}>GST Rate:</span>
            {editRate ? (
              <>
                <input
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") saveRate();
                    if (e.key === "Escape") {
                      setEditRate(false);
                      setRateInput(String(gstRate));
                    }
                  }}
                  style={{ ...styles.input, width: "64px", padding: "4px 8px" }}
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  autoFocus
                />
                <span style={{ fontSize: "12px", color: "#94a3b8" }}>%</span>
                <button type="button" style={{ ...styles.btnPrimary, padding: "5px 10px", fontSize: "12px", backgroundColor: "#10b981" }} onClick={saveRate}>
                  Save
                </button>
                <button
                  type="button"
                  style={{ ...styles.btnSecondary, padding: "5px 10px", fontSize: "12px" }}
                  onClick={() => {
                    setEditRate(false);
                    setRateInput(String(gstRate));
                  }}
                >
                  Cancel
                </button>
              </>
            ) : (
              <>
                <strong style={{ fontSize: "15px", color: "#38bdf8" }}>{gstRate}%</strong>
                <button
                  type="button"
                  style={{ ...styles.btnSecondary, padding: "4px 10px", fontSize: "12px" }}
                  onClick={() => {
                    setRateInput(String(gstRate));
                    setEditRate(true);
                  }}
                >
                  Edit
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            disabled={recalculating}
            onClick={handleRecalculateExisting}
            style={{
              ...styles.btnPrimary,
              backgroundColor: "#d97706",
              opacity: recalculating ? 0.65 : 1,
            }}
            title="Apply current GST Registered & Rate settings to existing bills and invoices"
          >
            <FaSyncAlt /> {recalculating ? "Applying..." : "Apply GST to Existing Bills"}
          </button>

          <button style={styles.btnSecondary} onClick={() => { loadPeriods(); loadData(); }} title="Refresh">
            <FaSyncAlt />
          </button>
          <button
            style={{ ...styles.btnPrimary, backgroundColor: "#0b2f6b", border: "1px solid #1d4ed8" }}
            onClick={() => handlePrintGSTReturn("f5")}
            title="Print GST Summary Only"
          >
            <FaPrint /> Print GST Summary
          </button>
          <button
            style={{ ...styles.btnPrimary, backgroundColor: "#0284c7" }}
            onClick={() => handlePrintGSTReturn("sales")}
            title="Print Paid Invoices Register Only"
          >
            <FaPrint /> Print Paid Invoices
          </button>
          <button
            style={{ ...styles.btnPrimary, backgroundColor: "#059669" }}
            onClick={() => handlePrintGSTReturn("purchase_orders")}
            title="Print Purchase Orders Register Only"
          >
            <FaPrint /> Print Purchase Orders
          </button>
          <button
            style={{ ...styles.btnPrimary, backgroundColor: "#0f766e" }}
            onClick={() => handlePrintGSTReturn("purchase_bills")}
            title="Print Purchase Bills Register Only"
          >
            <FaPrint /> Print Purchase Bills
          </button>
          <button
            style={{ ...styles.btnPrimary, backgroundColor: "#7c3aed" }}
            onClick={() => handlePrintGSTReturn("all")}
            title="Print Complete GST Return (F5 + Paid Invoices + Purchase Orders + Purchase Bills)"
          >
            <FaPrint /> Print All
          </button>
        </div>
      </div>

      {/* Workflow Banner */}
      <div
        style={{
          backgroundColor: "rgba(16, 185, 129, 0.08)",
          border: "1px solid rgba(16, 185, 129, 0.28)",
          borderRadius: "10px",
          padding: "11px 16px",
          marginBottom: "18px",
          display: "flex",
          flexDirection: "column",
          gap: "6px",
          fontSize: "12.5px",
          color: "#cbd5e1",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          <FaInfoCircle color="#34d399" size={16} />
          <span>
            <strong>Workflow:</strong>{" "}
            <strong style={{ color: "#fbbf24" }}>1. Sales (Box 6):</strong> Paid Customer Invoices ({gstRegistered ? `auto ${gstRate}% GST when GST Registered` : "0% Non-GST"}) &rarr;{" "}
            <strong style={{ color: "#34d399" }}>2. Purchases (Box 7):</strong> Supplier Purchase Orders with code <strong>TX / IM</strong> &rarr;{" "}
            <strong style={{ color: "#38bdf8" }}>3. IRAS F5 (Box 8):</strong> Output Tax &minus; Claimable Input Tax.
          </span>
        </div>
        <div style={{ fontSize: "12px", color: "#94a3b8", paddingLeft: "26px" }}>
          {unpaidRows.length > 0
            ? `${unpaidRows.length} unpaid invoice(s) are waiting in "Pending Invoices" — mark them Paid to include them in Output Tax. You can also click Edit on any Paid Invoice or Purchase Order row to adjust its GST.`
            : "All non-cancelled invoices are Paid and synced. Click Edit on any Paid Invoice or Purchase Order row to adjust GST directly."}
        </div>
      </div>

      {/* Alerts */}
      {err && (
        <div style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.35)", color: "#f87171", padding: "10px 16px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>
          {err}
        </div>
      )}
      {ok && (
        <div style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.35)", color: "#34d399", padding: "10px 16px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>
          {ok}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(245,158,11,0.15)", color: "#fbbf24" }}>
            <FaCoins />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Output Tax (Box 6)</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#fbbf24", marginTop: "2px" }}>
              ${fmt(f5?.box6_outputTax)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>{salesRows.length} Paid Invoice(s)</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(16,185,129,0.15)", color: "#10b981" }}>
            <FaReceipt />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Input Tax Claimable (Box 7)</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#10b981", marginTop: "2px" }}>
              ${fmt(f5?.box7_inputTax)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>{purchRows.length} Purchase Order(s)</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div
            style={{
              ...styles.statIconBox,
              backgroundColor: netGstVal >= 0 ? "rgba(239,68,68,0.15)" : "rgba(16,185,129,0.15)",
              color: netGstVal >= 0 ? "#f87171" : "#34d399",
            }}
          >
            <FaBalanceScale />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>
              Net GST {netGstVal >= 0 ? "Payable" : "Refund"} (Box 8)
            </div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: netGstVal >= 0 ? "#f87171" : "#34d399", marginTop: "2px" }}>
              ${fmt(Math.abs(netGstVal))}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>
              {netGstVal >= 0 ? "Payable to IRAS" : "Refundable from IRAS"}
            </div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(56,189,248,0.15)", color: "#38bdf8" }}>
            <FaClock />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Total Paid Supplies (Box 4)</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#38bdf8", marginTop: "2px" }}>
              ${fmt(f5?.box4_totalSupplies)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>{unpaidRows.length} Unpaid Invoice(s) Pending</div>
          </div>
        </div>
      </div>

      {/* Controls & Tabs */}
      <div style={styles.filterBar}>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {tabsList.map((t) => (
            <button key={t.id} style={styles.tabBtn(tab === t.id)} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <FaSearch color="#64748b" />
            <input
              type="text"
              placeholder="Search invoice #, customer, supplier..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ ...styles.input, width: "min(220px, 100%)" }}
            />
          </div>

          {tab !== 3 && (
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              style={{ ...styles.input, width: "170px", cursor: "pointer" }}
            >
              <option value="All">All Periods</option>
              {periods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {loading ? (
        <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "40px", textAlign: "center", color: "#94a3b8" }}>
          Loading GST submission records...
        </div>
      ) : (
        <>
          {/* TAB 0: GST SUMMARY DASHBOARD (PAID INVOICES & PURCHASE BILLS + IRAS F5) */}
          {tab === 0 && f5 && (
            <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
              {/* 2-Column Dashboard Panels: Paid Invoices & Purchase Bills */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: "20px" }}>
                {/* LEFT PANEL: PAID INVOICES (OUTPUT TAX) */}
                <div
                  style={{
                    backgroundColor: "#1e293b",
                    border: "1px solid #334155",
                    borderRadius: "14px",
                    padding: "20px",
                    boxShadow: "0 4px 16px rgba(0, 0, 0, 0.25)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "14px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div
                        style={{
                          width: "36px",
                          height: "36px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(56, 189, 248, 0.14)",
                          color: "#38bdf8",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "16px",
                        }}
                      >
                        <FaFileInvoice />
                      </div>
                      <div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#f8fafc" }}>
                          Paid Invoices (Output Tax)
                        </div>
                        <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                          {filteredSales.length} record(s) • {period === "All" ? "All Periods" : period}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <button
                        onClick={() => handlePrintGSTReturn("sales")}
                        title="Print Paid Invoices"
                        style={{
                          backgroundColor: "rgba(2, 132, 199, 0.16)",
                          color: "#38bdf8",
                          border: "1px solid rgba(56, 189, 248, 0.3)",
                          borderRadius: "8px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <FaPrint size={11} /> Print
                      </button>
                      <button
                        onClick={() => setTab(1)}
                        style={{
                          color: "#3b82f6",
                          backgroundColor: "rgba(59, 130, 246, 0.12)",
                          border: "none",
                          borderRadius: "20px",
                          padding: "6px 14px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        View All ({salesRows.length}) <FaArrowRight size={10} />
                      </button>
                    </div>
                  </div>

                  {/* Mini Output Summary Strip */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "10px" }}>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Excl. GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#e2e8f0", marginTop: "2px" }}>
                        ${fmt(salesTotals.excl)}
                      </div>
                    </div>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Output GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#fbbf24", marginTop: "2px" }}>
                        ${fmt(salesTotals.gst)}
                      </div>
                    </div>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Total Incl. GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#60a5fa", marginTop: "2px" }}>
                        ${fmt(salesTotals.total)}
                      </div>
                    </div>
                  </div>

                  {/* Recent Paid Invoices Table */}
                  <div style={{ overflowX: "auto", borderRadius: "10px", border: "1px solid #334155", backgroundColor: "#0f172a" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#172033" }}>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Invoice #</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Paid Date</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Customer</th>
                          <th style={{ ...styles.th, padding: "10px 10px", fontSize: "11px", textAlign: "center" }}>Code</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px", textAlign: "right" }}>GST</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px", textAlign: "right" }}>Total</th>
                          <th style={{ ...styles.th, padding: "10px 8px", fontSize: "11px", textAlign: "center" }}>Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredSales.length === 0 ? (
                          <tr>
                            <td colSpan="7" style={{ padding: "28px 16px", textAlign: "center", color: "#64748b" }}>
                              No paid invoices found for {period === "All" ? "any period" : period}.
                            </td>
                          </tr>
                        ) : (
                          filteredSales.slice(0, 6).map((r, idx) => (
                            <tr key={r.id || idx} style={{ borderBottom: "1px solid #1e293b" }}>
                              <td style={{ padding: "10px 12px", fontWeight: "700", color: "#38bdf8", whiteSpace: "nowrap" }}>
                                {r.invoiceNo}
                              </td>
                              <td style={{ padding: "10px 12px", color: "#cbd5e1", whiteSpace: "nowrap" }}>
                                {fmtD(r.paymentDate)}
                              </td>
                              <td style={{ padding: "10px 12px", color: "#e2e8f0", maxWidth: "150px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.customer}>
                                {r.customer || "—"}
                              </td>
                              <td style={{ padding: "10px 10px", textAlign: "center" }}>
                                <span
                                  style={{
                                    padding: "2px 8px",
                                    borderRadius: "10px",
                                    fontSize: "10.5px",
                                    fontWeight: "700",
                                    backgroundColor: r.taxCode === "SR" ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)",
                                    color: r.taxCode === "SR" ? "#34d399" : "#94a3b8",
                                  }}
                                >
                                  {r.taxCode}
                                </span>
                              </td>
                              <td style={{ padding: "10px 12px", textAlign: "right", color: r.gst > 0 ? "#fbbf24" : "#64748b", fontWeight: "600", whiteSpace: "nowrap" }}>
                                ${fmt(r.gst)}
                              </td>
                              <td style={{ padding: "10px 12px", textAlign: "right", fontWeight: "700", color: "#60a5fa", whiteSpace: "nowrap" }}>
                                ${fmt(r.total)}
                              </td>
                              <td style={{ padding: "10px 8px", textAlign: "center" }}>
                                <ActionGroup align="center">
                                  <ActionBtn
                                    variant="edit"
                                    onClick={() => openEditInvoiceGst(r)}
                                    title="Edit Invoice Tax Code / GST %"
                                  >
                                    <Pencil size={13} />
                                  </ActionBtn>
                                </ActionGroup>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  {filteredSales.length > 6 && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "#94a3b8" }}>
                      <span>Showing 6 of {filteredSales.length} paid invoice(s)</span>
                      <button
                        onClick={() => setTab(1)}
                        style={{ background: "none", border: "none", color: "#38bdf8", fontWeight: "600", cursor: "pointer", padding: 0 }}
                      >
                        Open Paid Invoices Table →
                      </button>
                    </div>
                  )}
                </div>

                {/* MIDDLE PANEL: PURCHASE ORDERS (INPUT TAX) */}
                <div
                  style={{
                    backgroundColor: "#1e293b",
                    border: "1px solid #334155",
                    borderRadius: "14px",
                    padding: "20px",
                    boxShadow: "0 4px 16px rgba(0, 0, 0, 0.25)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "14px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div
                        style={{
                          width: "36px",
                          height: "36px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(52, 211, 153, 0.14)",
                          color: "#34d399",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "16px",
                        }}
                      >
                        <FaReceipt />
                      </div>
                      <div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#f8fafc" }}>
                          Purchase Orders (Input Tax)
                        </div>
                        <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                          {filteredPOs.length} order(s) • {period === "All" ? "All Periods" : period}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        onClick={() => navigate("/purchase-orders")}
                        title="Open Purchase Orders"
                        style={{
                          backgroundColor: "rgba(16, 185, 129, 0.16)",
                          color: "#34d399",
                          border: "1px solid rgba(52, 211, 153, 0.3)",
                          borderRadius: "8px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <FaPlus size={10} /> Add PO
                      </button>
                      <button
                        onClick={() => handlePrintGSTReturn("purchase_orders")}
                        title="Print Purchase Orders"
                        style={{
                          backgroundColor: "rgba(5, 150, 105, 0.16)",
                          color: "#34d399",
                          border: "1px solid rgba(52, 211, 153, 0.3)",
                          borderRadius: "8px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <FaPrint size={11} /> Print
                      </button>
                      <button
                        onClick={() => setTab(2)}
                        style={{
                          color: "#3b82f6",
                          backgroundColor: "rgba(59, 130, 246, 0.12)",
                          border: "none",
                          borderRadius: "20px",
                          padding: "6px 14px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        View All ({purchaseOrderRows.length}) <FaArrowRight size={10} />
                      </button>
                    </div>
                  </div>

                  {/* Mini Input Summary Strip */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "10px" }}>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Excl. GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#e2e8f0", marginTop: "2px" }}>
                        ${fmt(poTotals.excl)}
                      </div>
                    </div>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>GST Paid</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#fbbf24", marginTop: "2px" }}>
                        ${fmt(poTotals.gstPaid)}
                      </div>
                    </div>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Claimable GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#34d399", marginTop: "2px" }}>
                        ${fmt(poTotals.claimable)}
                      </div>
                    </div>
                  </div>

                  {/* Recent Purchase Orders Table */}
                  <div style={{ overflowX: "auto", borderRadius: "10px", border: "1px solid #334155", backgroundColor: "#0f172a" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#172033" }}>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>PO #</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Date</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Supplier</th>
                          <th style={{ ...styles.th, padding: "10px 10px", fontSize: "11px", textAlign: "center" }}>Code</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px", textAlign: "right" }}>Claimable</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px", textAlign: "right" }}>Total</th>
                          <th style={{ ...styles.th, padding: "10px 8px", fontSize: "11px", textAlign: "center" }}>Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredPOs.length === 0 ? (
                          <tr>
                            <td colSpan="7" style={{ padding: "28px 16px", textAlign: "center", color: "#64748b" }}>
                              No purchase orders found for {period === "All" ? "any period" : period}.
                            </td>
                          </tr>
                        ) : (
                          filteredPOs.slice(0, 6).map((r, idx) => {
                            const claimable = ["TX", "IM"].includes(r.taxCode);
                            return (
                              <tr key={`po-${r.id || idx}`} style={{ borderBottom: "1px solid #1e293b" }}>
                                <td style={{ padding: "9px 12px", fontWeight: "700", color: "#38bdf8", whiteSpace: "nowrap" }}>
                                  {r.billNo || "—"}
                                </td>
                                <td style={{ padding: "9px 12px", color: "#cbd5e1", whiteSpace: "nowrap" }}>
                                  {fmtD(r.billDate)}
                                </td>
                                <td style={{ padding: "9px 12px", color: "#e2e8f0", maxWidth: "150px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.supplier}>
                                  {r.supplier || "—"}
                                </td>
                                <td style={{ padding: "9px 10px", textAlign: "center" }}>
                                  <span style={{ padding: "2px 8px", borderRadius: "10px", fontSize: "10.5px", fontWeight: "700", backgroundColor: claimable ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)", color: claimable ? "#34d399" : "#94a3b8" }}>
                                    {r.taxCode || "—"}
                                  </span>
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", color: claimable ? "#34d399" : "#64748b", fontWeight: "700", whiteSpace: "nowrap" }}>
                                  ${fmt(r.gstClaimable)}
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", fontWeight: "700", color: "#60a5fa", whiteSpace: "nowrap" }}>
                                  ${fmt(r.total)}
                                </td>
                                <td style={{ padding: "9px 8px", textAlign: "center" }}>
                                  <ActionGroup align="center">
                                    <ActionBtn variant="edit" onClick={() => openEditPurchGst(r)} title="Edit PO Tax Code / GST Paid">
                                      <Pencil size={13} />
                                    </ActionBtn>
                                  </ActionGroup>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {filteredPOs.length > 6 && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "#94a3b8" }}>
                      <span>Showing 6 of {filteredPOs.length} purchase order(s)</span>
                      <button onClick={() => setTab(2)} style={{ background: "none", border: "none", color: "#34d399", fontWeight: "600", cursor: "pointer", padding: 0 }}>
                        Open Purchase Orders Table →
                      </button>
                    </div>
                  )}
                </div>

                {/* RIGHT PANEL: PURCHASE BILLS (INPUT TAX) */}
                <div
                  style={{
                    backgroundColor: "#1e293b",
                    border: "1px solid #334155",
                    borderRadius: "14px",
                    padding: "20px",
                    boxShadow: "0 4px 16px rgba(0, 0, 0, 0.25)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "14px",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                      <div
                        style={{
                          width: "36px",
                          height: "36px",
                          borderRadius: "10px",
                          backgroundColor: "rgba(251, 191, 36, 0.14)",
                          color: "#fbbf24",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "16px",
                        }}
                      >
                        <FaReceipt />
                      </div>
                      <div>
                        <div style={{ fontSize: "16px", fontWeight: "700", color: "#f8fafc" }}>
                          Purchase Bills (Input Tax)
                        </div>
                        <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                          {filteredCompanyBills.length} bill(s) • {period === "All" ? "All Periods" : period}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        onClick={() => navigate("/company-purchase-bills")}
                        title="Manage / Add Purchase Bills"
                        style={{
                          backgroundColor: "rgba(16, 185, 129, 0.16)",
                          color: "#34d399",
                          border: "1px solid rgba(52, 211, 153, 0.3)",
                          borderRadius: "8px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <FaPlus size={10} /> Add Bill
                      </button>
                      <button
                        onClick={() => handlePrintGSTReturn("purchase_bills")}
                        title="Print Purchase Bills"
                        style={{
                          backgroundColor: "rgba(5, 150, 105, 0.16)",
                          color: "#34d399",
                          border: "1px solid rgba(52, 211, 153, 0.3)",
                          borderRadius: "8px",
                          padding: "6px 10px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                      >
                        <FaPrint size={11} /> Print
                      </button>
                      <button
                        onClick={() => setTab(3)}
                        style={{
                          color: "#3b82f6",
                          backgroundColor: "rgba(59, 130, 246, 0.12)",
                          border: "none",
                          borderRadius: "20px",
                          padding: "6px 14px",
                          fontSize: "12px",
                          fontWeight: "600",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        View All ({purchaseBillRows.length}) <FaArrowRight size={10} />
                      </button>
                    </div>
                  </div>

                  {/* Mini Input Summary Strip */}
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: "10px" }}>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Excl. GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#e2e8f0", marginTop: "2px" }}>
                        ${fmt(companyBillTotals.excl)}
                      </div>
                    </div>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>GST Paid</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#fbbf24", marginTop: "2px" }}>
                        ${fmt(companyBillTotals.gstPaid)}
                      </div>
                    </div>
                    <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "10px 12px" }}>
                      <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "600" }}>Claimable GST</div>
                      <div style={{ fontSize: "15px", fontWeight: "700", color: "#34d399", marginTop: "2px" }}>
                        ${fmt(companyBillTotals.claimable)}
                      </div>
                    </div>
                  </div>

                  {/* Recent Purchase Bills Table */}
                  <div style={{ overflowX: "auto", borderRadius: "10px", border: "1px solid #334155", backgroundColor: "#0f172a" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#172033" }}>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Bill #</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Date</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px" }}>Vendor</th>
                          <th style={{ ...styles.th, padding: "10px 10px", fontSize: "11px", textAlign: "center" }}>Code</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px", textAlign: "right" }}>Claimable</th>
                          <th style={{ ...styles.th, padding: "10px 12px", fontSize: "11px", textAlign: "right" }}>Total</th>
                          <th style={{ ...styles.th, padding: "10px 8px", fontSize: "11px", textAlign: "center" }}>Edit</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCompanyBills.length === 0 ? (
                          <tr>
                            <td colSpan="7" style={{ padding: "28px 16px", textAlign: "center", color: "#64748b" }}>
                              No purchase bills found for {period === "All" ? "any period" : period}.
                            </td>
                          </tr>
                        ) : (
                          filteredCompanyBills.slice(0, 6).map((r, idx) => {
                            const claimable = ["TX", "IM"].includes(r.taxCode);
                            return (
                              <tr key={`cb-${r.id || idx}`} style={{ borderBottom: "1px solid #1e293b" }}>
                                <td style={{ padding: "9px 12px", fontWeight: "700", color: "#38bdf8", whiteSpace: "nowrap" }}>
                                  {r.billNo || "—"}
                                </td>
                                <td style={{ padding: "9px 12px", color: "#cbd5e1", whiteSpace: "nowrap" }}>
                                  {fmtD(r.billDate)}
                                </td>
                                <td style={{ padding: "9px 12px", color: "#e2e8f0", maxWidth: "150px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.supplier}>
                                  {r.supplier || "—"}
                                </td>
                                <td style={{ padding: "9px 10px", textAlign: "center" }}>
                                  <span style={{ padding: "2px 8px", borderRadius: "10px", fontSize: "10.5px", fontWeight: "700", backgroundColor: claimable ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)", color: claimable ? "#34d399" : "#94a3b8" }}>
                                    {r.taxCode || "—"}
                                  </span>
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", color: claimable ? "#34d399" : "#64748b", fontWeight: "700", whiteSpace: "nowrap" }}>
                                  ${fmt(r.gstClaimable)}
                                </td>
                                <td style={{ padding: "9px 12px", textAlign: "right", fontWeight: "700", color: "#60a5fa", whiteSpace: "nowrap" }}>
                                  ${fmt(r.total)}
                                </td>
                                <td style={{ padding: "9px 8px", textAlign: "center" }}>
                                  <ActionGroup align="center">
                                    <ActionBtn variant="edit" onClick={() => openEditPurchGst(r)} title="Edit Bill Tax Code / GST Paid">
                                      <Pencil size={13} />
                                    </ActionBtn>
                                  </ActionGroup>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {filteredCompanyBills.length > 6 && (
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "#94a3b8" }}>
                      <span>Showing 6 of {filteredCompanyBills.length} purchase bill(s)</span>
                      <button onClick={() => setTab(3)} style={{ background: "none", border: "none", color: "#34d399", fontWeight: "600", cursor: "pointer", padding: 0 }}>
                        Open Purchase Bills Table →
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Pending Unpaid Invoices Callout Banner */}
              {unpaidRows.length > 0 && (
                <div
                  style={{
                    backgroundColor: "rgba(245, 158, 11, 0.08)",
                    border: "1px solid rgba(245, 158, 11, 0.35)",
                    borderRadius: "12px",
                    padding: "14px 18px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    <FaClock color="#fbbf24" size={18} />
                    <div>
                      <div style={{ fontSize: "14px", fontWeight: "700", color: "#fde68a" }}>
                        {unpaidRows.length} Unpaid Invoice(s) Pending Payment
                      </div>
                      <div style={{ fontSize: "12px", color: "#cbd5e1" }}>
                        Mark pending customer invoices as Paid to automatically include their Output Tax in your GST Summary.
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => setTab(4)}
                    style={{
                      backgroundColor: "rgba(245, 158, 11, 0.2)",
                      color: "#fbbf24",
                      border: "1px solid rgba(245, 158, 11, 0.4)",
                      borderRadius: "20px",
                      padding: "7px 14px",
                      fontSize: "12px",
                      fontWeight: "700",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    Review Pending Invoices <FaArrowRight size={10} />
                  </button>
                </div>
              )}

              {/* IRAS F5 Summary Breakdown */}
              <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "14px", padding: "22px", boxShadow: "0 4px 16px rgba(0, 0, 0, 0.25)" }}>
                <div style={{ marginBottom: "20px" }}>
                  <div style={{ fontSize: "12px", fontWeight: "700", color: "#60a5fa", marginBottom: "10px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Output Tax — Paid Invoices ({period === "All" ? "All Periods" : period})
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
                    {[
                      ["Box 1", "Standard-Rated Supplies", f5.box1_stdRatedSupplies, "#10b981"],
                      ["Box 2", "Zero-Rated Supplies", f5.box2_zeroRatedSupplies, "#94a3b8"],
                      ["Box 3", "Exempt Supplies", f5.box3_exemptSupplies, "#94a3b8"],
                      ["Box 4", "Total Supplies (1 + 2 + 3)", f5.box4_totalSupplies, "#38bdf8"],
                      ["Box 6", "Output Tax Due", f5.box6_outputTax, "#fbbf24"],
                    ].map(([box, label, val, color]) => (
                      <div key={box} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>{box}</div>
                          <div style={{ fontSize: "13px", color: "#e2e8f0", marginTop: "2px" }}>{label}</div>
                        </div>
                        <div style={{ fontSize: "18px", fontWeight: "800", color }}>${fmt(val)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ marginBottom: "20px" }}>
                  <div style={{ fontSize: "12px", fontWeight: "700", color: "#34d399", marginBottom: "10px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Input Tax — Purchase Orders &amp; Purchase Bills
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "12px" }}>
                    {[
                      ["Box 5", "Taxable Purchases", f5.box5_taxablePurchases, "#38bdf8"],
                      ["Box 7", "Input Tax Claimable (TX & IM)", f5.box7_inputTax, "#10b981"],
                    ].map(([box, label, val, color]) => (
                      <div key={box} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div>
                          <div style={{ fontSize: "11px", color: "#64748b", fontWeight: "700" }}>{box}</div>
                          <div style={{ fontSize: "13px", color: "#e2e8f0", marginTop: "2px" }}>{label}</div>
                        </div>
                        <div style={{ fontSize: "18px", fontWeight: "800", color }}>${fmt(val)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div
                  style={{
                    background: netGstVal >= 0 ? "rgba(239,68,68,0.1)" : "rgba(16,185,129,0.1)",
                    border: `1.5px solid ${netGstVal >= 0 ? "#ef4444" : "#10b981"}`,
                    borderRadius: "10px",
                    padding: "16px 20px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "12px",
                  }}
                >
                  <div>
                    <div style={{ fontSize: "11px", color: "#94a3b8", fontWeight: "700" }}>BOX 8 — IRAS SETTLEMENT</div>
                    <div style={{ fontSize: "16px", fontWeight: "700", color: "#ffffff", marginTop: "2px" }}>
                      Net GST {netGstVal >= 0 ? "Payable to IRAS" : "Refundable from IRAS"}
                    </div>
                    <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                      Output Tax (Box 6: ${fmt(f5.box6_outputTax)}) − Input Tax Claimable (Box 7: ${fmt(f5.box7_inputTax)})
                    </div>
                  </div>
                  <div style={{ fontSize: "26px", fontWeight: "800", color: netGstVal >= 0 ? "#f87171" : "#34d399" }}>
                    ${fmt(Math.abs(netGstVal))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 1: PAID INVOICES (OUTPUT TAX) */}
          {tab === 1 && (
            <div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
                <button
                  style={{ ...styles.btnPrimary, backgroundColor: "#0284c7" }}
                  onClick={() => handlePrintGSTReturn("sales")}
                >
                  <FaPrint /> Print Paid Invoices
                </button>
              </div>
              <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>No.</th>
                    <th style={styles.th}>Paid Date</th>
                    <th style={styles.th}>Invoice Date</th>
                    <th style={styles.th}>Invoice #</th>
                    <th style={styles.th}>Customer</th>
                    <th style={styles.th}>PO Ref</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Tax Code</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>GST ($)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Edit GST</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#64748b" }}>
                        No paid invoices found for {period === "All" ? "any period" : period}. Mark invoices as Paid to automatically include them here.
                      </td>
                    </tr>
                  ) : (
                    filteredSales.map((r, idx) => (
                      <tr key={r.id || idx}>
                        <td style={{ ...styles.td, color: "#64748b" }}>{idx + 1}</td>
                        <td style={styles.td}>{fmtD(r.paymentDate)}</td>
                        <td style={{ ...styles.td, color: "#94a3b8" }}>{fmtD(r.invoiceDate)}</td>
                        <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>{r.invoiceNo}</td>
                        <td style={styles.td}>{r.customer}</td>
                        <td style={{ ...styles.td, color: "#94a3b8" }}>{r.project || "—"}</td>
                        <td style={{ ...styles.td, textAlign: "center" }}>
                          <span
                            style={{
                              padding: "3px 9px",
                              borderRadius: "12px",
                              fontSize: "11px",
                              fontWeight: "700",
                              backgroundColor: r.taxCode === "SR" ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)",
                              color: r.taxCode === "SR" ? "#34d399" : "#94a3b8",
                            }}
                          >
                            {r.taxCode}
                          </span>
                        </td>
                        <td style={{ ...styles.td, textAlign: "right" }}>${fmt(r.amountExclGst)}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: r.gst > 0 ? "#fbbf24" : "#64748b" }}>
                          ${fmt(r.gst)}
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                          ${fmt(r.total)}
                        </td>
                        <td style={{ ...styles.td, textAlign: "center" }}>
                          <ActionGroup align="center">
                            <ActionBtn
                              variant="edit"
                              onClick={() => openEditInvoiceGst(r)}
                              title="Edit Invoice Tax Code / GST %"
                            >
                              <Pencil size={14} />
                            </ActionBtn>
                          </ActionGroup>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {filteredSales.length > 0 && (
                  <tfoot>
                    <tr style={{ backgroundColor: "#111827" }}>
                      <td colSpan="7" style={{ padding: "12px 14px", fontWeight: "700", color: "#ffffff" }}>
                        TOTAL PAID INVOICES
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                        ${fmt(salesTotals.excl)}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#fbbf24" }}>
                        ${fmt(salesTotals.gst)}
                      </td>
                      <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                        ${fmt(salesTotals.total)}
                      </td>
                      <td />
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            </div>
          )}

          {/* TAB 2: PURCHASE ORDERS (INPUT TAX) */}
          {tab === 2 && (
            <div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
                <button
                  style={{ ...styles.btnPrimary, backgroundColor: "#059669" }}
                  onClick={() => handlePrintGSTReturn("purchase_orders")}
                >
                  <FaPrint /> Print Purchase Orders
                </button>
                <button style={styles.btnSecondary} onClick={() => navigate("/purchase-orders")}>
                  <FaPlus /> Manage Purchase Orders
                </button>
              </div>
              <div style={styles.tableContainer}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>No.</th>
                      <th style={styles.th}>PO Date</th>
                      <th style={styles.th}>PO #</th>
                      <th style={styles.th}>Supplier</th>
                      <th style={styles.th}>Description</th>
                      <th style={{ ...styles.th, textAlign: "center" }}>Tax Code</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>GST Paid ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Claimable ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
                      <th style={{ ...styles.th, textAlign: "center" }}>Edit GST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPOs.length === 0 ? (
                      <tr>
                        <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#64748b" }}>
                          No purchase orders found for {period === "All" ? "any period" : period}. Add orders in the Purchase Order module to claim Input Tax.
                        </td>
                      </tr>
                    ) : (
                      filteredPOs.map((r, idx) => {
                        const claimable = ["TX", "IM"].includes(r.taxCode);
                        return (
                          <tr key={`purchase_order-${r.id || idx}`}>
                            <td style={{ ...styles.td, color: "#64748b" }}>{idx + 1}</td>
                            <td style={styles.td}>{fmtD(r.billDate)}</td>
                            <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>
                              {r.billNo || "—"}
                            </td>
                            <td style={styles.td}>{r.supplier || "—"}</td>
                            <td style={{ ...styles.td, color: "#94a3b8" }}>{r.description || "—"}</td>
                            <td style={{ ...styles.td, textAlign: "center" }}>
                              <span
                                style={{
                                  padding: "3px 9px",
                                  borderRadius: "12px",
                                  fontSize: "11px",
                                  fontWeight: "700",
                                  backgroundColor: claimable ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)",
                                  color: claimable ? "#34d399" : "#94a3b8",
                                }}
                              >
                                {r.taxCode || "—"}
                              </span>
                            </td>
                            <td style={{ ...styles.td, textAlign: "right" }}>${fmt(r.amountExclGst)}</td>
                            <td style={{ ...styles.td, textAlign: "right", color: "#fbbf24" }}>${fmt(r.gstPaid)}</td>
                            <td style={{ ...styles.td, textAlign: "right", color: claimable ? "#34d399" : "#64748b", fontWeight: "700" }}>
                              ${fmt(r.gstClaimable)}
                            </td>
                            <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                              ${fmt(r.total)}
                            </td>
                            <td style={{ ...styles.td, textAlign: "center" }}>
                              <ActionGroup align="center">
                                <ActionBtn
                                  variant="edit"
                                  onClick={() => openEditPurchGst(r)}
                                  title="Edit Purchase Order Tax Code / GST Paid"
                                >
                                  <Pencil size={14} />
                                </ActionBtn>
                              </ActionGroup>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {filteredPOs.length > 0 && (
                    <tfoot>
                      <tr style={{ backgroundColor: "#111827" }}>
                        <td colSpan="6" style={{ padding: "12px 14px", fontWeight: "700", color: "#ffffff" }}>
                          TOTAL PURCHASE ORDERS
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                          ${fmt(poTotals.excl)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#fbbf24" }}>
                          ${fmt(poTotals.gstPaid)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#34d399" }}>
                          ${fmt(poTotals.claimable)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                          ${fmt(poTotals.total)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PURCHASE BILLS (INPUT TAX) */}
          {tab === 3 && (
            <div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginBottom: "12px", flexWrap: "wrap" }}>
                <button
                  style={{ ...styles.btnPrimary, backgroundColor: "#0f766e" }}
                  onClick={() => handlePrintGSTReturn("purchase_bills")}
                >
                  <FaPrint /> Print Purchase Bills
                </button>
                <button style={styles.btnPrimary} onClick={() => navigate("/company-purchase-bills")}>
                  <FaPlus /> Manage / Add Purchase Bills
                </button>
              </div>
              <div style={styles.tableContainer}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>No.</th>
                      <th style={styles.th}>Bill Date</th>
                      <th style={styles.th}>Bill #</th>
                      <th style={styles.th}>Vendor</th>
                      <th style={styles.th}>Description</th>
                      <th style={{ ...styles.th, textAlign: "center" }}>Tax Code</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>GST Paid ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Claimable ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
                      <th style={{ ...styles.th, textAlign: "center" }}>Edit GST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCompanyBills.length === 0 ? (
                      <tr>
                        <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#64748b" }}>
                          No purchase bills found for {period === "All" ? "any period" : period}. Add bills in the Purchase Bills module to claim Input Tax.
                        </td>
                      </tr>
                    ) : (
                      filteredCompanyBills.map((r, idx) => {
                        const claimable = ["TX", "IM"].includes(r.taxCode);
                        return (
                          <tr key={`company_bill-${r.id || idx}`}>
                            <td style={{ ...styles.td, color: "#64748b" }}>{idx + 1}</td>
                            <td style={styles.td}>{fmtD(r.billDate)}</td>
                            <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>
                              {r.billNo || "—"}
                            </td>
                            <td style={styles.td}>{r.supplier || "—"}</td>
                            <td style={{ ...styles.td, color: "#94a3b8" }}>{r.description || "—"}</td>
                            <td style={{ ...styles.td, textAlign: "center" }}>
                              <span
                                style={{
                                  padding: "3px 9px",
                                  borderRadius: "12px",
                                  fontSize: "11px",
                                  fontWeight: "700",
                                  backgroundColor: claimable ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)",
                                  color: claimable ? "#34d399" : "#94a3b8",
                                }}
                              >
                                {r.taxCode || "—"}
                              </span>
                            </td>
                            <td style={{ ...styles.td, textAlign: "right" }}>${fmt(r.amountExclGst)}</td>
                            <td style={{ ...styles.td, textAlign: "right", color: "#fbbf24" }}>${fmt(r.gstPaid)}</td>
                            <td style={{ ...styles.td, textAlign: "right", color: claimable ? "#34d399" : "#64748b", fontWeight: "700" }}>
                              ${fmt(r.gstClaimable)}
                            </td>
                            <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                              ${fmt(r.total)}
                            </td>
                            <td style={{ ...styles.td, textAlign: "center" }}>
                              <ActionGroup align="center">
                                <ActionBtn
                                  variant="edit"
                                  onClick={() => openEditPurchGst(r)}
                                  title="Edit Purchase Bill Tax Code / GST Paid"
                                >
                                  <Pencil size={14} />
                                </ActionBtn>
                              </ActionGroup>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {filteredCompanyBills.length > 0 && (
                    <tfoot>
                      <tr style={{ backgroundColor: "#111827" }}>
                        <td colSpan="6" style={{ padding: "12px 14px", fontWeight: "700", color: "#ffffff" }}>
                          TOTAL PURCHASE BILLS
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                          ${fmt(companyBillTotals.excl)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#fbbf24" }}>
                          ${fmt(companyBillTotals.gstPaid)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#34d399" }}>
                          ${fmt(companyBillTotals.claimable)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                          ${fmt(companyBillTotals.total)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: PENDING / UNPAID INVOICES (1-Click Mark Paid -> Send to GST) */}
          {tab === 4 && (
            <div style={styles.tableContainer}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Invoice #</th>
                    <th style={styles.th}>Invoice Date</th>
                    <th style={styles.th}>Due Date</th>
                    <th style={styles.th}>Customer</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Payment Status</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>GST ($)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Send to GST</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUnpaid.length === 0 ? (
                    <tr>
                      <td colSpan="9" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#34d399" }}>
                        <FaCheckCircle style={{ marginRight: "6px" }} /> All active invoices are Paid and synced into GST Submission!
                      </td>
                    </tr>
                  ) : (
                    filteredUnpaid.map((inv) => (
                      <tr key={inv.id}>
                        <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>{inv.invoiceNo}</td>
                        <td style={styles.td}>{fmtD(inv.invoiceDate)}</td>
                        <td style={styles.td}>{fmtD(inv.dueDate)}</td>
                        <td style={styles.td}>{inv.customer}</td>
                        <td style={{ ...styles.td, textAlign: "center" }}>
                          <span
                            style={{
                              padding: "3px 9px",
                              borderRadius: "12px",
                              fontSize: "11px",
                              fontWeight: "700",
                              backgroundColor: "rgba(239,68,68,0.16)",
                              color: "#f87171",
                              textTransform: "uppercase",
                            }}
                          >
                            {inv.paymentStatus}
                          </span>
                        </td>
                        <td style={{ ...styles.td, textAlign: "right" }}>${fmt(inv.amountExclGst)}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#fbbf24" }}>${fmt(inv.gst)}</td>
                        <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                          ${fmt(inv.total)}
                        </td>
                        <td style={{ ...styles.td, textAlign: "center" }}>
                          <ActionGroup align="center">
                            <ActionBtn
                              variant="edit"
                              onClick={() => openEditInvoiceGst(inv)}
                              title="Edit Invoice Tax Code / GST %"
                            >
                              <Pencil size={14} />
                            </ActionBtn>
                            <ActionBtn
                              variant="approve"
                              onClick={() => handleMarkInvoicePaid(inv)}
                              title="Mark as Paid (Send to GST Submission)"
                            >
                              <CheckCircle size={15} />
                            </ActionBtn>
                          </ActionGroup>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {/* Modal: Edit Invoice GST */}
      {editingInv && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "22px", width: "100%", maxWidth: "420px" }}>
            <h3 style={{ margin: "0 0 6px 0", color: "#ffffff", fontSize: "17px" }}>
              Edit Invoice GST — {editingInv.invoiceNo}
            </h3>
            <p style={{ margin: "0 0 16px 0", color: "#94a3b8", fontSize: "12.5px" }}>
              {editingInv.customer} • Excl. GST: ${fmt(editingInv.amountExclGst)}
            </p>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "5px" }}>Tax Code</label>
              <select
                value={invEditForm.taxCode}
                onChange={(e) => {
                  const code = e.target.value;
                  setInvEditForm((prev) => ({
                    ...prev,
                    taxCode: code,
                    gstRate: code === "ZR" ? "0" : (parseFloat(prev.gstRate) > 0 ? prev.gstRate : String(gstRate)),
                  }));
                }}
                style={{ ...styles.input, width: "100%" }}
              >
                <option value="SR">SR — Standard-Rated Supply (Box 1 &amp; Box 6)</option>
                <option value="ZR">ZR — Zero-Rated / No GST (Box 2)</option>
              </select>
            </div>

            {invEditForm.taxCode === "SR" && (
              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "5px" }}>GST Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="100"
                  value={invEditForm.gstRate}
                  onChange={(e) => setInvEditForm((prev) => ({ ...prev, gstRate: e.target.value }))}
                  style={{ ...styles.input, width: "100%" }}
                />
              </div>
            )}

            <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "8px", padding: "10px 12px", marginBottom: "16px", fontSize: "12.5px" }}>
              {(() => {
                const excl = parseFloat(editingInv.amountExclGst) || 0;
                const r = invEditForm.taxCode === "ZR" ? 0 : (parseFloat(invEditForm.gstRate) || 0);
                const newGst = (excl * r) / 100;
                return (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#e2e8f0" }}>
                    <span>New GST ({r}%): <strong style={{ color: "#fbbf24" }}>${fmt(newGst)}</strong></span>
                    <span>New Total: <strong style={{ color: "#38bdf8" }}>${fmt(excl + newGst)}</strong></span>
                  </div>
                );
              })()}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" style={styles.btnSecondary} onClick={() => setEditingInv(null)}>
                Cancel
              </button>
              <button type="button" style={{ ...styles.btnPrimary, backgroundColor: "#10b981" }} disabled={savingRowEdit} onClick={handleSaveInvoiceGst}>
                {savingRowEdit ? "Saving..." : "Save GST"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Purchase Bill GST */}
      {editingPurch && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(0,0,0,0.7)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: "16px",
          }}
        >
          <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "22px", width: "100%", maxWidth: "440px" }}>
            <h3 style={{ margin: "0 0 6px 0", color: "#ffffff", fontSize: "17px" }}>
              Edit Purchase Order GST — {editingPurch.billNo || `#${editingPurch.id}`}
            </h3>
            <p style={{ margin: "0 0 16px 0", color: "#94a3b8", fontSize: "12.5px" }}>
              {editingPurch.supplier || "Supplier"} • {fmtD(editingPurch.billDate)}
            </p>

            <div style={{ marginBottom: "12px" }}>
              <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "5px" }}>Tax Code</label>
              <select
                value={purchEditForm.taxCode}
                onChange={(e) => {
                  const code = e.target.value;
                  const excl = parseFloat(purchEditForm.amountExclGst) || 0;
                  const taxable = ["TX", "IM", "BL"].includes(code);
                  setPurchEditForm((prev) => ({
                    ...prev,
                    taxCode: code,
                    gstPaid: taxable ? ((excl * gstRate) / 100).toFixed(2) : "0.00",
                  }));
                }}
                style={{ ...styles.input, width: "100%" }}
              >
                <option value="TX">TX — Standard-Rated Purchases (Claimable)</option>
                <option value="IM">IM — Import GST (Claimable)</option>
                <option value="BL">BL — Blocked Input Tax (Not Claimable)</option>
                <option value="ZP">ZP — Zero-Rated Purchases (0%)</option>
                <option value="NR">NR — Non-GST Registered Supplier (0%)</option>
                <option value="EP">EP — Exempt Purchases (0%)</option>
              </select>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px", marginBottom: "14px" }}>
              <div>
                <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "5px" }}>Amount Excl. GST ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={purchEditForm.amountExclGst}
                  onChange={(e) => {
                    const val = e.target.value;
                    const excl = parseFloat(val) || 0;
                    const taxable = ["TX", "IM", "BL"].includes(purchEditForm.taxCode);
                    setPurchEditForm((prev) => ({
                      ...prev,
                      amountExclGst: val,
                      gstPaid: taxable ? ((excl * gstRate) / 100).toFixed(2) : "0.00",
                    }));
                  }}
                  style={{ ...styles.input, width: "100%" }}
                />
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "5px" }}>
                  <label style={{ fontSize: "12px", color: "#94a3b8" }}>GST Paid ($)</label>
                  <button
                    type="button"
                    onClick={() => {
                      const excl = parseFloat(purchEditForm.amountExclGst) || 0;
                      const taxable = ["TX", "IM", "BL"].includes(purchEditForm.taxCode);
                      setPurchEditForm((prev) => ({
                        ...prev,
                        gstPaid: taxable ? ((excl * gstRate) / 100).toFixed(2) : "0.00",
                      }));
                    }}
                    style={{
                      background: "rgba(56,189,248,0.14)",
                      color: "#38bdf8",
                      border: "1px solid rgba(56,189,248,0.35)",
                      borderRadius: "4px",
                      padding: "1px 6px",
                      fontSize: "10px",
                      fontWeight: "600",
                      cursor: "pointer",
                    }}
                  >
                    Auto ({gstRate}%)
                  </button>
                </div>
                <input
                  type="number"
                  step="0.01"
                  value={purchEditForm.gstPaid}
                  onChange={(e) => setPurchEditForm((prev) => ({ ...prev, gstPaid: e.target.value }))}
                  style={{ ...styles.input, width: "100%" }}
                />
              </div>
            </div>

            <div style={{ backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "8px", padding: "10px 12px", marginBottom: "16px", fontSize: "12.5px" }}>
              {(() => {
                const excl = parseFloat(purchEditForm.amountExclGst) || 0;
                const paid = parseFloat(purchEditForm.gstPaid) || 0;
                const claim = ["TX", "IM"].includes(purchEditForm.taxCode) ? paid : 0;
                return (
                  <div style={{ display: "flex", justifyContent: "space-between", color: "#e2e8f0" }}>
                    <span>Claimable: <strong style={{ color: "#34d399" }}>${fmt(claim)}</strong></span>
                    <span>Total: <strong style={{ color: "#38bdf8" }}>${fmt(excl + paid)}</strong></span>
                  </div>
                );
              })()}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" style={styles.btnSecondary} onClick={() => setEditingPurch(null)}>
                Cancel
              </button>
              <button type="button" style={{ ...styles.btnPrimary, backgroundColor: "#10b981" }} disabled={savingRowEdit} onClick={handleSavePurchGst}>
                {savingRowEdit ? "Saving..." : "Save GST"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default GSTReturn;
