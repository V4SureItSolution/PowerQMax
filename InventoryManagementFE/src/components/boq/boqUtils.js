// boqUtils.js - shared helpers
import axios from "axios";

export const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

export const DEFAULT_INVOICE_PAYMENT = {
  bankName: "Oversea-Chinese Banking Corporation Limited (OCBC)",
  accountNo: "702-421991-001",
  paynowUen: "202649167W",
};

export const fetchInvoiceBankDetails = async () => {
  try {
    const res = await axios.get(`${API}/api/invoice?per_page=10`);
    const list = res.data?.items || res.data?.invoices || [];
    const inv = list.find((i) => i.bankName || i.bank_name || i.accountNo || i.account_no) || list[0];
    if (inv) {
      return {
        bankName: (inv.bankName || inv.bank_name || DEFAULT_INVOICE_PAYMENT.bankName).trim(),
        accountNo: (inv.accountNo || inv.account_no || DEFAULT_INVOICE_PAYMENT.accountNo).trim(),
        paynowUen: (inv.paynowUen || inv.paynow_uen || DEFAULT_INVOICE_PAYMENT.paynowUen).trim(),
        invoiceNumber: inv.invoiceNumber || inv.invoice_number || "",
      };
    }
  } catch {
    // fallback to defaults if no invoice endpoint data
  }
  return { ...DEFAULT_INVOICE_PAYMENT, invoiceNumber: "" };
};

export const fetchQuotationSuggestions = async () => {
  const res = await axios.get(`${API}/api/quotation?per_page=200`);
  return res.data?.items || [];
};

export const fetchQuotationByNumber = async (quotationNumber) => {
  const cleaned = (quotationNumber || "").trim();
  if (!cleaned) return null;
  const res = await axios.get(
    `${API}/api/quotation/by-number/${encodeURIComponent(cleaned)}`
  );
  return res.data;
};

export const mapQuotationToProgressClaim = (q, claimNo = 1) => {
  if (!q) return null;
  const qNum = (q.quotationNumber || q.quotation_number || "").trim();
  const addrLines = String(q.customerAddress || q.customer_address || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items = Array.isArray(q.items) ? q.items : [];
  const contractWorksRows = items.map((it, idx) => {
    const qVal = parseFloat(it.quantity) || 1;
    return {
      item: String(idx + 1),
      description: [it.productName || it.product_name, it.productModel || it.product_model]
        .filter(Boolean)
        .join(" — "),
      unit: String(it.unit || "nos").toUpperCase(),
      qty: qVal,
      rate: parseFloat(it.price) || 0,
      prevQty: 0,
      prevPct: 0,
      toDateQty: qVal,
      toDatePct: 100,
    };
  });

  const gstItem = items.find((it) => parseFloat(it.gst) > 0);
  const rawDate = q.approvedAt || q.approved_at || q.quotationDate || q.quotation_date || "";
  const approvedDate = String(rawDate).slice(0, 10);
  const quotationDate = String(q.quotationDate || q.quotation_date || "").slice(0, 10);

  return {
    quotationNumber: qNum,
    itemCount: contractWorksRows.length,
    projectPatch: {
      projectName: (q.project || q.customerName || q.customer_name || "").trim(),
      clientName: (q.customerName || q.customer_name || "").trim(),
      clientAddress: addrLines[0] || "",
      clientAddress2: addrLines.slice(1).join(", "),
      clientTel: (q.customerPhone || q.customer_phone || "").trim(),
      clientEmail: (q.customerEmail || q.customer_email || "").trim(),
      clientAttn: (q.attn || "").trim(),
      clientDesignation: (q.designation || "").trim(),
      projectDate: quotationDate,
      notes: (q.notes || "").trim(),
    },
    claimPatch: {
      approvedQuotationRef: qNum,
      quotationApprovedDate: approvedDate,
      claimReference: qNum ? `PC-${qNum}-${String(claimNo || 1).padStart(2, "0")}` : "",
      startMonth: quotationDate ? quotationDate.slice(0, 7) : "",
      ...(gstItem ? { gstRegistered: true, gstPct: parseFloat(gstItem.gst) } : {}),
      ...(contractWorksRows.length > 0
        ? { contractWorks: JSON.stringify(contractWorksRows) }
        : {}),
      notes: (q.notes || "").trim(),
    },
  };
};

export const fmt = (n) =>
  `$${(parseFloat(n) || 0).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const fmtDate = (d) => {
  if (!d) return "-";
  try { return new Date(d).toLocaleDateString("en-SG", { day: "2-digit", month: "short", year: "numeric" }); }
  catch { return d; }
};

export const today = () => new Date().toISOString().split("T")[0];

export const calcContractWorksSum = (claim) => {
  if (!claim?.contractWorks) return 0;
  try {
    const rows = Array.isArray(claim.contractWorks)
      ? claim.contractWorks
      : JSON.parse(claim.contractWorks);
    if (!Array.isArray(rows)) return 0;
    return rows.reduce(
      (sum, r) => sum + (parseFloat(r.qty) || 0) * (parseFloat(r.rate) || 0),
      0
    );
  } catch {
    return 0;
  }
};

export const normalizeContractWorks = (rows = []) => {
  if (!Array.isArray(rows) || rows.length === 0) return rows;
  const priced = rows.filter((r) => (parseFloat(r.qty) || 0) * (parseFloat(r.rate) || 0) > 0);
  const allUnclaimed =
    priced.length > 0 &&
    priced.every(
      (r) => (parseFloat(r.prevPct) || 0) === 0 && (parseFloat(r.toDatePct) || 0) === 0
    );
  if (!allUnclaimed) return rows;
  return rows.map((r) => {
    if ((parseFloat(r.qty) || 0) * (parseFloat(r.rate) || 0) > 0) {
      const q = parseFloat(r.qty) || 0;
      return { ...r, toDatePct: 100, toDateQty: q };
    }
    return r;
  });
};

export const rollForwardClaimRows = (raw) => {
  let rows = [];
  if (Array.isArray(raw)) rows = raw;
  else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) rows = parsed;
    } catch (_) {}
  }
  const rolled = rows.map((r) => {
    const c = calcClaimRow(r);
    return {
      item: r.item || "",
      description: r.description || "",
      unit: r.unit || "LOT",
      qty: r.qty ?? 1,
      rate: r.rate ?? 0,
      prevQty: c.toDateQty,
      prevPct: c.toDatePct,
      thisClaimQty: 0,
      thisClaimPct: 0,
      toDateQty: c.toDateQty,
      toDatePct: c.toDatePct,
    };
  });
  return JSON.stringify(rolled);
};

export const filterRegisterRowsForClaim = (rows = [], claim = null) => {
  if (!Array.isArray(rows) || !claim) return rows || [];
  const targetNo = parseInt(claim.claimNo, 10) || null;
  const cm = String(claim.claimMonth || "").trim();
  let targetYm = null;
  if (/^\d{4}-\d{2}/.test(cm)) {
    targetYm = parseInt(cm.slice(0, 4), 10) * 12 + parseInt(cm.slice(5, 7), 10);
  }

  const MONTH_MAP = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const parseLabelYm = (lbl) => {
    const m = String(lbl || "").trim().match(/^([A-Za-z]{3})\s+(\d{4})$/);
    if (!m) return null;
    const mo = MONTH_MAP[m[1].toLowerCase()];
    return mo ? parseInt(m[2], 10) * 12 + mo : null;
  };

  return rows.map((r) => {
    let isFuture = false;
    if (r.claimNo != null && targetNo != null) {
      isFuture = Number(r.claimNo) > targetNo;
    } else {
      const rowYm = parseLabelYm(r.monthLabel);
      if (targetYm != null && rowYm != null) {
        isFuture = rowYm > targetYm;
      } else if (targetNo != null) {
        const refMatch = String(r.claimRef || "").trim().match(/-(\d+)$/);
        if (refMatch) {
          isFuture = parseInt(refMatch[1], 10) > targetNo;
        }
      }
    }

    if (!isFuture) return r;
    return {
      ...r,
      claimRef: "",
      amountExclGst: 0,
      gstAmount: 0,
      totalClaimed: 0,
      amountCertified: 0,
      dateCertified: "",
      amountPaid: 0,
      datePaid: "",
      outstanding: 0,
      remarks: "",
    };
  });
};

export const calcClaimRow = (r) => {
  const qty = parseFloat(r.qty) || 0;
  const rate = parseFloat(r.rate) || 0;
  const contract = qty * rate;

  const hasPrevQty = r.prevQty !== undefined && r.prevQty !== "" && r.prevQty !== null;
  const prevPct = hasPrevQty && qty > 0
    ? Math.round(((parseFloat(r.prevQty) || 0) / qty) * 10000) / 100
    : (parseFloat(r.prevPct) || 0);
  const prevQty = hasPrevQty
    ? (parseFloat(r.prevQty) || 0)
    : Math.round(qty * (prevPct / 100) * 10000) / 10000;
  const prevAmt = hasPrevQty ? prevQty * rate : contract * (prevPct / 100);

  const hasThisQty = r.thisClaimQty !== undefined && r.thisClaimQty !== "" && r.thisClaimQty !== null;
  const hasThisPct = r.thisClaimPct !== undefined && r.thisClaimPct !== "" && r.thisClaimPct !== null;
  const hasToDateQty = r.toDateQty !== undefined && r.toDateQty !== "" && r.toDateQty !== null;

  let thisClaimQty = 0;
  let thisClaimPct = 0;
  let thisClaim = 0;
  let toDateQty = 0;
  let toDatePct = 0;
  let toDateAmt = 0;

  if (hasThisQty) {
    thisClaimQty = parseFloat(r.thisClaimQty) || 0;
    thisClaimPct = qty > 0 ? Math.round((thisClaimQty / qty) * 10000) / 100 : 0;
    thisClaim = thisClaimQty * rate;
    toDateQty = Math.round((prevQty + thisClaimQty) * 10000) / 10000;
    toDatePct = qty > 0 ? Math.round((toDateQty / qty) * 10000) / 100 : 0;
    toDateAmt = prevAmt + thisClaim;
  } else if (hasThisPct) {
    thisClaimPct = parseFloat(r.thisClaimPct) || 0;
    thisClaimQty = Math.round(qty * (thisClaimPct / 100) * 10000) / 10000;
    thisClaim = contract * (thisClaimPct / 100);
    toDateQty = Math.round((prevQty + thisClaimQty) * 10000) / 10000;
    toDatePct = qty > 0 ? Math.round((toDateQty / qty) * 10000) / 100 : 0;
    toDateAmt = prevAmt + thisClaim;
  } else {
    toDatePct = hasToDateQty && qty > 0
      ? Math.round(((parseFloat(r.toDateQty) || 0) / qty) * 10000) / 100
      : (parseFloat(r.toDatePct) || 0);
    toDateQty = hasToDateQty
      ? (parseFloat(r.toDateQty) || 0)
      : Math.round(qty * (toDatePct / 100) * 10000) / 10000;
    toDateAmt = hasToDateQty ? toDateQty * rate : contract * (toDatePct / 100);
    thisClaimQty = Math.round((toDateQty - prevQty) * 10000) / 10000;
    thisClaimPct = qty > 0 ? Math.round((thisClaimQty / qty) * 10000) / 100 : 0;
    thisClaim = toDateAmt - prevAmt;
  }

  return {
    qty,
    rate,
    contract,
    prevQty,
    prevPct,
    prevAmt,
    thisClaimQty,
    thisClaimPct,
    thisClaim,
    toDateQty,
    toDatePct,
    toDateAmt,
  };
};

export const sumClaimRows = (rows = []) =>
  rows.reduce(
    (acc, r) => {
      const c = calcClaimRow(r);
      return {
        contract: acc.contract + c.contract,
        prevAmt: acc.prevAmt + c.prevAmt,
        toDateAmt: acc.toDateAmt + c.toDateAmt,
        thisClaim: acc.thisClaim + c.thisClaim,
      };
    },
    { contract: 0, prevAmt: 0, toDateAmt: 0, thisClaim: 0 }
  );

export const UNITS = ["M", "M2", "M3", "NOS", "LOT", "ITEM", "KG", "L", "SET", "PCS", "HR", "DAY"];

export const STATUS_COLORS = {
  draft:     { bg: "rgba(100,116,139,0.15)", color: "#94a3b8", border: "rgba(100,116,139,0.3)" },
  submitted: { bg: "rgba(245,158,11,0.15)",  color: "#f59e0b", border: "rgba(245,158,11,0.3)" },
  approved:  { bg: "rgba(16,185,129,0.15)",  color: "#10b981", border: "rgba(16,185,129,0.3)" },
  rejected:  { bg: "rgba(239,68,68,0.15)",   color: "#ef4444", border: "rgba(239,68,68,0.3)" },
  pending:   { bg: "rgba(245,158,11,0.15)",  color: "#f59e0b", border: "rgba(245,158,11,0.3)" },
  active:    { bg: "rgba(16,185,129,0.15)",  color: "#10b981", border: "rgba(16,185,129,0.3)" },
  completed: { bg: "rgba(139,92,246,0.15)",  color: "#a78bfa", border: "rgba(139,92,246,0.3)" },
};

export const Badge = ({ status }) => {
  const s = STATUS_COLORS[status] || STATUS_COLORS.draft;
  return (
    <span style={{ padding: "3px 10px", borderRadius: 12, fontSize: 11, fontWeight: 600,
      backgroundColor: s.bg, color: s.color, border: `1px solid ${s.border}`,
      textTransform: "capitalize", display: "inline-block" }}>
      {status}
    </span>
  );
};

export const T = {
  page:    { padding: 24, backgroundColor: "#0f172a", minHeight: "100vh", color: "#e2e8f0", fontFamily: "Inter, system-ui, sans-serif" },
  card:    { backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 12, overflow: "hidden" },
  th:      { padding: "10px 12px", backgroundColor: "#111827", color: "#94a3b8", fontSize: 11, fontWeight: 600, textTransform: "uppercase", borderBottom: "1px solid #334155", whiteSpace: "nowrap" },
  td:      { padding: "10px 12px", borderBottom: "1px solid #334155", color: "#e2e8f0", fontSize: 13 },
  input:   { width: "100%", backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "7px 10px", color: "#fff", fontSize: 13, boxSizing: "border-box", outline: "none" },
  label:   { display: "block", fontSize: 11, color: "#94a3b8", marginBottom: 4, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.4px" },
  overlay: { position: "fixed", inset: 0, backgroundColor: "rgba(0,0,0,0.8)", backdropFilter: "blur(4px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999, padding: 16 },
  modal:   { backgroundColor: "#1e293b", border: "1px solid #475569", borderRadius: 14, width: "100%", maxWidth: 640, maxHeight: "92vh", overflowY: "auto", padding: 24 },
  btn:     (bg, color = "#fff") => ({ padding: "7px 14px", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer", border: "none", backgroundColor: bg, color, display: "inline-flex", alignItems: "center", gap: 5 }),
  tab:     (active) => ({ padding: "7px 16px", borderRadius: 8, border: active ? "1px solid #3b82f6" : "1px solid #334155", backgroundColor: active ? "#2563eb" : "#1e293b", color: active ? "#fff" : "#94a3b8", cursor: "pointer", fontSize: 12, fontWeight: 600 }),
};

export const Alert = ({ msg, type }) => {
  if (!msg) return null;
  const isErr = type === "error";
  return (
    <div style={{ backgroundColor: isErr ? "rgba(239,68,68,0.15)" : "rgba(16,185,129,0.15)",
      border: `1px solid ${isErr ? "rgba(239,68,68,0.3)" : "rgba(16,185,129,0.3)"}`,
      color: isErr ? "#f87171" : "#34d399", padding: "10px 16px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>
      {msg}
    </div>
  );
};
