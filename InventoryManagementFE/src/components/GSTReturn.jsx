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
} from "react-icons/fa";
import { CheckCircle } from "lucide-react";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64 } from "../assets/invoiceLogos";
import {
  COMPANY_STAMP_CSS,
  DOC_PRINT_SCRIPT,
  renderCompanyStamp,
  printDocumentHtml,
} from "../assets/companyStampHelper";
import { ActionGroup, ActionBtn } from "./ActionMenu";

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
  const [editRate, setEditRate] = useState(false);
  const [rateInput, setRateInput] = useState("9");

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
        setGstRate(r.data.gstRate);
        setRateInput(String(r.data.gstRate));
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
      if (isNaN(val) || val < 0) {
        notify("Enter a valid GST rate", true);
        return;
      }
      await axios.put(`${API}/api/gst/rate`, { gstRate: val });
      setGstRate(val);
      setEditRate(false);
      notify("GST rate updated");
      loadData();
    } catch {
      notify("Failed to update GST rate", true);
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

  const filteredPurch = q
    ? purchRows.filter(
        (r) =>
          (r.billNo || "").toLowerCase().includes(q) ||
          (r.supplier || "").toLowerCase().includes(q) ||
          (r.description || "").toLowerCase().includes(q)
      )
    : purchRows;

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

  const purchTotals = filteredPurch.reduce(
    (a, r) => ({
      excl: a.excl + (parseFloat(r.amountExclGst) || 0),
      gstPaid: a.gstPaid + (parseFloat(r.gstPaid) || 0),
      claimable: a.claimable + (parseFloat(r.gstClaimable) || 0),
      total: a.total + (parseFloat(r.total) || 0),
    }),
    { excl: 0, gstPaid: 0, claimable: 0, total: 0 }
  );

  const handlePrintGSTReturn = () => {
    const periodLabel = period === "All" ? "All Periods" : period;
    const netGst = f5?.box8_netGst || 0;
    const salesHtml =
      filteredSales
        .map(
          (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${fmtD(r.paymentDate || r.invoiceDate)}</td>
        <td>${r.invoiceNo}</td>
        <td>${r.customer || "-"}</td>
        <td style="text-align:center;">${r.taxCode}</td>
        <td style="text-align:right;">$${fmt(r.amountExclGst)}</td>
        <td style="text-align:right;">$${fmt(r.gst)}</td>
        <td style="text-align:right;">$${fmt(r.total)}</td>
      </tr>`
        )
        .join("") || `<tr><td colspan="8" style="text-align:center;">No paid invoices for this period</td></tr>`;

    const purchHtml =
      filteredPurch
        .map(
          (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${fmtD(r.billDate)}</td>
        <td>${r.billNo || "-"}</td>
        <td>${r.supplier || "-"}</td>
        <td style="text-align:center;">${r.taxCode || "-"}</td>
        <td style="text-align:right;">$${fmt(r.amountExclGst)}</td>
        <td style="text-align:right;">$${fmt(r.gstPaid)}</td>
        <td style="text-align:right;">$${fmt(r.gstClaimable)}</td>
        <td style="text-align:right;">$${fmt(r.total)}</td>
      </tr>`
        )
        .join("") || `<tr><td colspan="9" style="text-align:center;">No purchase bills for this period</td></tr>`;

    const generatedOn = new Date().toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>PowerQmax_GST_F5_${periodLabel}</title>
      <style>
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }
        @page { size: A4 portrait; margin: 10mm 12mm; }
        body {
          font-family: Arial, Helvetica, sans-serif;
          margin: 0;
          padding: 4px 8px;
          color: #0f172a;
          background: #ffffff;
          font-size: 10px;
          line-height: 1.3;
        }
        .report-wrap { width: 100%; max-width: 780px; margin: 0 auto; }
        /* Quotation-style Header */
        .header-table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 4px; }
        .header-left { width: 120px; vertical-align: middle; text-align: left; }
        .header-left img { width: 104px; height: auto; display: block; }
        .header-center { text-align: center; vertical-align: middle; padding: 0 6px; }
        .header-right { width: 120px; vertical-align: middle; text-align: right; }
        .header-right img { width: 64px; height: auto; display: inline-block; }
        .company-name { color: #0b2f6b; font-size: 13.5pt; font-weight: 800; letter-spacing: 0.3px; margin-bottom: 2px; text-transform: uppercase; }
        .company-tags { color: #0284c7; font-size: 8.5pt; font-weight: 600; margin-bottom: 3px; }
        .company-tags span { margin: 0 1px; }
        .company-info { color: #555555; font-size: 8pt; line-height: 1.35; }
        .company-info strong { color: #333333; }
        .divider-container { margin: 6px 0 10px 0; width: 100%; }
        .divider-thick { height: 2.5px; background-color: #0b2f6b !important; width: 100%; }
        .divider-gap { height: 2px; }
        .divider-thin { height: 1px; background-color: #38bdf8 !important; width: 100%; }
        /* Report Title */
        .doc-title { text-align: center; color: #0b2f6b; font-size: 14pt; font-weight: 800; letter-spacing: 1.2px; margin: 2px 0 3px; text-transform: uppercase; }
        .doc-sub { text-align: center; color: #475569; font-size: 8.5pt; margin-bottom: 10px; }
        .meta-strip {
          display: flex;
          justify-content: space-between;
          background-color: #f1f5f9 !important;
          border: 1px solid #cbd5e1;
          border-radius: 4px;
          padding: 5px 10px;
          font-size: 8.5pt;
          color: #1e293b;
          margin-bottom: 10px;
        }
        /* Section Titles & Tables */
        h3 {
          color: #0b2f6b;
          font-size: 9.5pt;
          font-weight: 800;
          margin: 12px 0 5px 0;
          padding-left: 7px;
          border-left: 3.5px solid #0284c7;
          text-transform: uppercase;
          letter-spacing: 0.4px;
        }
        table.rep { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
        table.rep th, table.rep td { border: 1px solid #cbd5e1; padding: 4.5px 7px; font-size: 8.8pt; text-align: left; }
        table.rep thead th {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          font-weight: 700;
          border-color: #0b2f6b;
          font-size: 8.5pt;
        }
        table.rep tbody tr:nth-child(even) td { background-color: #f8fafc !important; }
        table.rep tbody tr.sub-row td {
          background-color: #e0f2fe !important;
          color: #0b2f6b !important;
          font-weight: 700;
        }
        table.rep tfoot td {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          font-weight: 800;
          border-color: #0b2f6b;
          font-size: 9pt;
        }
        table.rep tfoot td.hi { color: #fde047 !important; }
        .bottom-sign {
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          margin-top: 14px;
          padding-top: 8px;
          border-top: 1px dashed #cbd5e1;
          page-break-inside: avoid;
        }
        .sign-note { font-size: 8pt; color: #475569; max-width: 65%; line-height: 1.4; }
        .stamp-wrap { flex-shrink: 0; transform: scale(0.85); transform-origin: bottom right; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="report-wrap">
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
        <div class="doc-title">IRAS GST F5 SUBMISSION REPORT</div>
        <div class="doc-sub">Accounting Period: <strong>${periodLabel}</strong> &nbsp;&bull;&nbsp; Standard GST Rate: <strong>${gstRate}%</strong> &nbsp;&bull;&nbsp; Report Date: <strong>${generatedOn}</strong></div>
        <div class="meta-strip">
          <span><strong>Paid Sales Invoices:</strong> ${filteredSales.length} ($${fmt(salesTotals.total)})</span>
          <span><strong>Purchase Bills:</strong> ${filteredPurch.length} ($${fmt(purchTotals.total)})</span>
          <span><strong>${netGst >= 0 ? "Net Payable to IRAS" : "Net Refundable"}:</strong> $${fmt(Math.abs(netGst))}</span>
        </div>

        <h3 style="margin-top:4px;">IRAS Form F5 Summary</h3>
        <table class="rep">
          <thead><tr><th style="width:70px;">Box</th><th>Description</th><th style="width:140px;text-align:right;">Amount (SGD)</th></tr></thead>
          <tbody>
            <tr><td><strong>Box 1</strong></td><td>Total Value of Standard-Rated Supplies (Paid Invoices)</td><td style="text-align:right;">$${fmt(f5?.box1_stdRatedSupplies)}</td></tr>
            <tr><td><strong>Box 2</strong></td><td>Total Value of Zero-Rated Supplies</td><td style="text-align:right;">$${fmt(f5?.box2_zeroRatedSupplies)}</td></tr>
            <tr><td><strong>Box 3</strong></td><td>Total Value of Exempt Supplies</td><td style="text-align:right;">$${fmt(f5?.box3_exemptSupplies)}</td></tr>
            <tr class="sub-row"><td><strong>Box 4</strong></td><td><strong>Total Supplies (Box 1 + Box 2 + Box 3)</strong></td><td style="text-align:right;"><strong>$${fmt(f5?.box4_totalSupplies)}</strong></td></tr>
            <tr><td><strong>Box 5</strong></td><td>Total Value of Taxable Purchases</td><td style="text-align:right;">$${fmt(f5?.box5_taxablePurchases)}</td></tr>
            <tr><td><strong>Box 6</strong></td><td>Output Tax Due (from Paid Invoices)</td><td style="text-align:right;">$${fmt(f5?.box6_outputTax)}</td></tr>
            <tr><td><strong>Box 7</strong></td><td>Input Tax &amp; Refunds Claimed (Purchase Bills TX / IM)</td><td style="text-align:right;">$${fmt(f5?.box7_inputTax)}</td></tr>
          </tbody>
          <tfoot><tr>
            <td>Box 8</td>
            <td>Net GST ${netGst >= 0 ? "Payable to IRAS (Box 6 − Box 7)" : "Refundable from IRAS (Box 7 − Box 6)"}</td>
            <td class="hi" style="text-align:right;">$${fmt(Math.abs(netGst))}</td>
          </tr></tfoot>
        </table>

        <h3>Paid Invoices — Output Tax Register</h3>
        <table class="rep">
          <thead><tr>
            <th style="width:34px;text-align:center;">No.</th><th>Paid Date</th><th>Invoice #</th><th>Customer</th>
            <th style="width:48px;text-align:center;">Code</th><th style="text-align:right;">Excl GST</th>
            <th style="text-align:right;">GST</th><th style="text-align:right;">Total</th>
          </tr></thead>
          <tbody>${salesHtml}</tbody>
          <tfoot><tr>
            <td colspan="5">TOTAL PAID INVOICES (${filteredSales.length})</td>
            <td style="text-align:right;">$${fmt(salesTotals.excl)}</td>
            <td style="text-align:right;">$${fmt(salesTotals.gst)}</td>
            <td class="hi" style="text-align:right;">$${fmt(salesTotals.total)}</td>
          </tr></tfoot>
        </table>

        <h3>Purchase Bills — Input Tax Register</h3>
        <table class="rep">
          <thead><tr>
            <th style="width:34px;text-align:center;">No.</th><th>Bill Date</th><th>Bill #</th><th>Supplier</th>
            <th style="width:48px;text-align:center;">Code</th><th style="text-align:right;">Excl GST</th>
            <th style="text-align:right;">GST Paid</th><th style="text-align:right;">Claimable</th><th style="text-align:right;">Total</th>
          </tr></thead>
          <tbody>${purchHtml}</tbody>
          <tfoot><tr>
            <td colspan="5">TOTAL PURCHASE BILLS (${filteredPurch.length})</td>
            <td style="text-align:right;">$${fmt(purchTotals.excl)}</td>
            <td style="text-align:right;">$${fmt(purchTotals.gstPaid)}</td>
            <td style="text-align:right;">$${fmt(purchTotals.claimable)}</td>
            <td class="hi" style="text-align:right;">$${fmt(purchTotals.total)}</td>
          </tr></tfoot>
        </table>

        <div class="bottom-sign">
          <div class="sign-note">
            <strong>Declaration:</strong> Prepared from paid sales invoices and recorded supplier purchase bills in accordance with IRAS GST F5 reporting.<br/>
            Prepared By: POWERQ MAX ENGINEERING PTE LTD &nbsp;|&nbsp; Date: ${generatedOn}
          </div>
          <div class="stamp-wrap">${renderCompanyStamp()}</div>
        </div>
      </div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_GST_F5_${periodLabel}`);
  };

  const styles = {
    container: {
      padding: "24px",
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
    { id: 0, label: "GST F5 Summary" },
    { id: 1, label: `Paid Invoices (${salesRows.length})` },
    { id: 2, label: `Purchase Bills (${purchRows.length})` },
    { id: 3, label: `Pending Invoices (${unpaidRows.length})` },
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
            Paid Invoices flow automatically into Output Tax • Claimable Purchase Bills (TX/IM) reduce Net GST Payable
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
          {/* GST Rate Setting */}
          <div style={{ display: "flex", alignItems: "center", gap: "8px", background: "#1e293b", border: "1px solid #334155", borderRadius: "8px", padding: "6px 12px" }}>
            <span style={{ fontSize: "12px", color: "#94a3b8" }}>GST Rate:</span>
            {editRate ? (
              <>
                <input
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  style={{ ...styles.input, width: "64px", padding: "4px 8px" }}
                  type="number"
                  step="0.1"
                />
                <span style={{ fontSize: "12px", color: "#94a3b8" }}>%</span>
                <button style={{ ...styles.btnPrimary, padding: "5px 10px", fontSize: "12px", backgroundColor: "#10b981" }} onClick={saveRate}>
                  Save
                </button>
                <button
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
                  style={{ ...styles.btnSecondary, padding: "4px 10px", fontSize: "12px" }}
                  onClick={() => setEditRate(true)}
                >
                  Edit
                </button>
              </>
            )}
          </div>

          <button style={styles.btnSecondary} onClick={() => { loadPeriods(); loadData(); }} title="Refresh">
            <FaSyncAlt />
          </button>
          <button
            style={{ ...styles.btnPrimary, backgroundColor: "#7c3aed" }}
            onClick={handlePrintGSTReturn}
          >
            <FaPrint /> Print GST Return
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
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "10px",
          fontSize: "12.5px",
          color: "#cbd5e1",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <FaInfoCircle color="#34d399" size={16} />
          <span>
            Only <strong>Paid Invoices</strong> enter GST Submission automatically.{" "}
            {unpaidRows.length > 0
              ? `${unpaidRows.length} unpaid invoice(s) are waiting in "Pending Invoices" — mark them Paid to include them here.`
              : "All non-cancelled invoices are currently Paid and included."}
          </span>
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
            <div style={{ fontSize: "11px", color: "#64748b" }}>{purchRows.length} Purchase Bill(s)</div>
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
          {tab > 0 && (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <FaSearch color="#64748b" />
              <input
                type="text"
                placeholder="Search invoice #, customer, supplier..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ ...styles.input, width: "220px" }}
              />
            </div>
          )}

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
          {/* TAB 0: IRAS F5 SUMMARY */}
          {tab === 0 && f5 && (
            <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "22px" }}>
              <div style={{ marginBottom: "20px" }}>
                <div style={{ fontSize: "12px", fontWeight: "700", color: "#60a5fa", marginBottom: "10px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  Output Tax — Paid Invoices ({period === "All" ? "All Periods" : period})
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "12px" }}>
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
                  Input Tax — Purchase Bills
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
          )}

          {/* TAB 1: PAID INVOICES (OUTPUT TAX) */}
          {tab === 1 && (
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
                  </tr>
                </thead>
                <tbody>
                  {filteredSales.length === 0 ? (
                    <tr>
                      <td colSpan="10" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#64748b" }}>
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
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}

          {/* TAB 2: PURCHASE BILLS (INPUT TAX) */}
          {tab === 2 && (
            <div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "12px" }}>
                <button style={styles.btnPrimary} onClick={() => navigate("/purchase-bills")}>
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
                      <th style={styles.th}>Supplier</th>
                      <th style={styles.th}>Description</th>
                      <th style={{ ...styles.th, textAlign: "center" }}>Tax Code</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>GST Paid ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Claimable ($)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPurch.length === 0 ? (
                      <tr>
                        <td colSpan="10" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#64748b" }}>
                          No purchase bills found for {period === "All" ? "any period" : period}. Add bills in the Purchase Bills module to claim Input Tax.
                        </td>
                      </tr>
                    ) : (
                      filteredPurch.map((r, idx) => {
                        const claimable = ["TX", "IM"].includes(r.taxCode);
                        return (
                          <tr key={r.id || idx}>
                            <td style={{ ...styles.td, color: "#64748b" }}>{idx + 1}</td>
                            <td style={styles.td}>{fmtD(r.billDate)}</td>
                            <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>{r.billNo || "—"}</td>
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
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                  {filteredPurch.length > 0 && (
                    <tfoot>
                      <tr style={{ backgroundColor: "#111827" }}>
                        <td colSpan="6" style={{ padding: "12px 14px", fontWeight: "700", color: "#ffffff" }}>
                          TOTAL PURCHASE BILLS
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                          ${fmt(purchTotals.excl)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#fbbf24" }}>
                          ${fmt(purchTotals.gstPaid)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#34d399" }}>
                          ${fmt(purchTotals.claimable)}
                        </td>
                        <td style={{ padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                          ${fmt(purchTotals.total)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: PENDING / UNPAID INVOICES (1-Click Mark Paid -> Send to GST) */}
          {tab === 3 && (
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
    </div>
  );
};

export default GSTReturn;
