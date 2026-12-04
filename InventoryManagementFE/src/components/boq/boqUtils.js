// boqUtils.js - shared helpers
import axios from "axios";

export const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5001";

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
  const contractWorksRows = items.map((it, idx) => ({
    item: String(idx + 1),
    description: [it.productName || it.product_name, it.productModel || it.product_model]
      .filter(Boolean)
      .join(" — "),
    unit: String(it.unit || "nos").toUpperCase(),
    qty: parseFloat(it.quantity) || 1,
    rate: parseFloat(it.price) || 0,
    prevPct: 0,
    toDatePct: 100,
  }));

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
  return rows.map((r) =>
    (parseFloat(r.qty) || 0) * (parseFloat(r.rate) || 0) > 0
      ? { ...r, toDatePct: 100 }
      : r
  );
};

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
