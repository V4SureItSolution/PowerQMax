import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64 } from "../assets/invoiceLogos";
import { COMPANY_STAMP_CSS, DOC_PRINT_SCRIPT, renderCompanyStamp, printDocumentHtml } from "../assets/companyStampHelper";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5001";
const TAX_CODES = ["TX", "ZP", "IM", "BL", "NR", "EP"];
const GST_CLAIMABLE = new Set(["TX", "IM"]);

const fmt = (n) =>
  (parseFloat(n) || 0).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const T = {
  page:  { padding: 24, backgroundColor: "#0f172a", minHeight: "100vh", color: "#e2e8f0", fontFamily: "Inter, system-ui, sans-serif" },
  card:  { backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 10, overflow: "hidden" },
  th:    { padding: "8px 8px", backgroundColor: "#111827", color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", borderBottom: "1px solid #334155", whiteSpace: "nowrap", textAlign: "left" },
  td:    { padding: "4px 6px", borderBottom: "1px solid #1e293b", color: "#e2e8f0", fontSize: 11 },
  input: { width: "100%", backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 5, padding: "4px 6px", color: "#fff", fontSize: 11, boxSizing: "border-box", outline: "none" },
  btn:   (bg) => ({ padding: "7px 14px", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer", border: "none", backgroundColor: bg, color: "#fff", display: "inline-flex", alignItems: "center", gap: 5 }),
};

const PurchaseBills = () => {
  const [periods, setPeriods]     = useState([]);
  const [selPeriod, setSelPeriod] = useState("");
  const [rows, setRows]           = useState([]);
  const [loading, setLoading]     = useState(false);
  const [saving, setSaving]       = useState(null);
  const [err, setErr]             = useState("");
  const [ok, setOk]               = useState("");
  const [newPeriod, setNewPeriod] = useState("");
  const [showNew, setShowNew]     = useState(false);
  const dirtyIdsRef               = useRef(new Set());

  const hasBillData = (r) =>
    Boolean(
      r?.billDate ||
      (r?.supplier && r.supplier.trim()) ||
      (r?.supplierGstNo && r.supplierGstNo.trim()) ||
      (r?.billNo && r.billNo.trim()) ||
      (r?.description && r.description.trim()) ||
      (r?.taxCode && r.taxCode.trim()) ||
      parseFloat(r?.amountExclGst) > 0 ||
      parseFloat(r?.gstPaid) > 0
    );

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else       { setOk(msg);  setTimeout(() => setOk(""),  3000); }
  };

  const loadPeriods = useCallback(async () => {
    try {
      const r = await axios.get(`${API}/api/purchase-bills`);
      setPeriods(r.data || []);
    } catch { notify("Failed to load periods", true); }
  }, []);

  const loadRows = useCallback(async (period) => {
    if (!period) return;
    setLoading(true);
    try {
      const r = await axios.get(`${API}/api/purchase-bills?period=${encodeURIComponent(period)}`);
      dirtyIdsRef.current.clear();
      setRows(r.data || []);
    } catch { notify("Failed to load rows", true); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadPeriods(); }, [loadPeriods]);
  useEffect(() => { loadRows(selPeriod); }, [selPeriod, loadRows]);

  const createPeriod = async () => {
    if (!newPeriod.trim()) return;
    try {
      await axios.post(`${API}/api/purchase-bills/period`, { period: newPeriod.trim() });
      notify("Period created");
      setShowNew(false);
      setNewPeriod("");
      await loadPeriods();
      setSelPeriod(newPeriod.trim());
    } catch (ex) { notify(ex.response?.data?.error || "Failed", true); }
  };

  const deletePeriod = async () => {
    if (!selPeriod || !window.confirm(`Delete all rows for "${selPeriod}"?`)) return;
    try {
      await axios.delete(`${API}/api/purchase-bills/period/${encodeURIComponent(selPeriod)}`);
      notify("Period deleted");
      setSelPeriod("");
      setRows([]);
      loadPeriods();
    } catch (ex) { notify(ex.response?.data?.error || "Failed", true); }
  };

  // Local update — auto-calc total and gstClaimable
  const updateRow = (idx, field, val) => {
    setRows(prev => {
      const next = [...prev];
      const r = { ...next[idx], [field]: val };
      const excl = parseFloat(r.amountExclGst) || 0;
      const gst  = parseFloat(r.gstPaid)       || 0;
      r.total        = (excl + gst).toFixed(2);
      r.gstClaimable = GST_CLAIMABLE.has(r.taxCode) ? gst.toFixed(2) : "0.00";
      if (r.id) dirtyIdsRef.current.add(r.id);
      next[idx] = r;
      return next;
    });
  };

  const addNextRowIfNeeded = async (savedRow) => {
    if (!selPeriod || !hasBillData(savedRow)) return;
    setRows(prev => {
      const last = prev[prev.length - 1];
      if (last && last.id === savedRow.id) {
        // Trigger adding next blank row asynchronously
        axios.post(`${API}/api/purchase-bills/row`, { period: selPeriod })
          .then(res => {
            const newRow = res.data?.row;
            if (newRow) {
              setRows(curr => (curr.some(r => r.id === newRow.id) ? curr : [...curr, newRow]));
            }
          })
          .catch(() => {});
      }
      return prev;
    });
  };

  const handleAddRow = async () => {
    if (!selPeriod) return;
    try {
      const res = await axios.post(`${API}/api/purchase-bills/row`, { period: selPeriod });
      const newRow = res.data?.row;
      if (newRow) {
        setRows(prev => (prev.some(r => r.id === newRow.id) ? prev : [...prev, newRow]));
      }
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to add row", true);
    }
  };

  const saveRow = async (row, { silent = false } = {}) => {
    if (!row) return;
    setSaving(row.id);
    try {
      await axios.put(`${API}/api/purchase-bills/${row.id}`, row);
      dirtyIdsRef.current.delete(row.id);
      if (!silent) notify("Saved");
    } catch (ex) { notify(ex.response?.data?.error || "Save failed", true); }
    finally { setSaving(null); }
  };

  const handlePrintPurchaseBills = () => {
    const filled = rows.filter(hasBillData);
    const list = filled.length > 0 ? filled : rows;
    if (list.length === 0) {
      notify("No purchase bills to print", true);
      return;
    }
    const rowsHtml = list.map((r, i) => `
      <tr>
        <td style="text-align:center;">${r.rowNo || i + 1}</td>
        <td>${r.billDate || "-"}</td>
        <td>${r.supplier || "-"}</td>
        <td>${r.supplierGstNo || "-"}</td>
        <td>${r.billNo || "-"}</td>
        <td>${r.description || "-"}</td>
        <td style="text-align:center;">${r.taxCode || "-"}</td>
        <td style="text-align:right;">$${fmt(r.amountExclGst)}</td>
        <td style="text-align:right;">$${fmt(r.gstPaid)}</td>
        <td style="text-align:right;">$${fmt(r.gstClaimable)}</td>
        <td style="text-align:right;font-weight:bold;">$${fmt(r.total)}</td>
      </tr>
    `).join("");

    const html = `<!DOCTYPE html><html><head><title>Purchase Bills - ${selPeriod}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #1e293b; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 12px; margin-bottom: 14px; }
        .hdr img { height: 54px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 18px; }
        .hdr-mid p { margin: 2px 0; font-size: 11px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 6px; font-weight: bold; font-size: 13px; margin-bottom: 12px; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #1e3a8a; color: #fff; }
        tfoot td { background: #0b2f6b; color: #fff; font-weight: bold; }
        .stamp-wrap { margin-top: 24px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="hdr">
        <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" />
        <div class="hdr-mid">
          <h2>POWERQ MAX ENGINEERING PTE LTD</h2>
          <p>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | Tel: +65 9860 4001</p>
          <p>Email: powerqmaxengineering@gmail.com | UEN: 202649167W | BCA Registered Contractor</p>
        </div>
        <img src="${BCA_LOGO_BASE64}" alt="BCA" />
      </div>
      <div class="title-bar">PURCHASE BILLS REGISTER (INPUT TAX) — ${selPeriod}</div>
      <table>
        <thead><tr>
          <th style="text-align:center;">No.</th><th>Bill Date</th><th>Supplier</th><th>GST Reg No</th>
          <th>Bill No</th><th>Description</th><th style="text-align:center;">Tax Code</th>
          <th style="text-align:right;">Excl GST</th><th style="text-align:right;">GST Paid</th>
          <th style="text-align:right;">Claimable</th><th style="text-align:right;">Total</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="7">TOTAL</td>
          <td style="text-align:right;">$${fmt(totals.amountExclGst)}</td>
          <td style="text-align:right;">$${fmt(totals.gstPaid)}</td>
          <td style="text-align:right;">$${fmt(totals.gstClaimable)}</td>
          <td style="text-align:right;">$${fmt(totals.total)}</td>
        </tr></tfoot>
      </table>
      <div class="stamp-wrap">${renderCompanyStamp()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_PurchaseBills_${selPeriod}`);
  };

  const handlePrintSingleBill = (row) => {
    const html = `<!DOCTYPE html><html><head><title>Purchase Bill ${row.billNo || row.rowNo}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 28px; color: #1e293b; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 12px; margin-bottom: 16px; }
        .hdr img { height: 56px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 18px; }
        .hdr-mid p { margin: 2px 0; font-size: 11px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 7px; font-weight: bold; font-size: 14px; margin-bottom: 16px; }
        .grid { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 18px; }
        .grid td { border: 1px solid #cbd5e1; padding: 8px 12px; }
        .lbl { background: #f1f5f9; font-weight: bold; width: 32%; color: #334155; }
        .stamp-wrap { margin-top: 28px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="hdr">
        <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" />
        <div class="hdr-mid">
          <h2>POWERQ MAX ENGINEERING PTE LTD</h2>
          <p>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | Tel: +65 9860 4001</p>
          <p>Email: powerqmaxengineering@gmail.com | UEN: 202649167W</p>
        </div>
        <img src="${BCA_LOGO_BASE64}" alt="BCA" />
      </div>
      <div class="title-bar">PURCHASE BILL VOUCHER — ${selPeriod}</div>
      <table class="grid">
        <tr><td class="lbl">Bill No</td><td>${row.billNo || "-"}</td></tr>
        <tr><td class="lbl">Bill Date</td><td>${row.billDate || "-"}</td></tr>
        <tr><td class="lbl">Supplier</td><td>${row.supplier || "-"}</td></tr>
        <tr><td class="lbl">Supplier GST Reg No</td><td>${row.supplierGstNo || "-"}</td></tr>
        <tr><td class="lbl">Description</td><td>${row.description || "-"}</td></tr>
        <tr><td class="lbl">Tax Code</td><td>${row.taxCode || "-"}</td></tr>
        <tr><td class="lbl">Amount Excl GST (SGD)</td><td>$${fmt(row.amountExclGst)}</td></tr>
        <tr><td class="lbl">GST Paid (SGD)</td><td>$${fmt(row.gstPaid)}</td></tr>
        <tr><td class="lbl">GST Claimable (SGD)</td><td>$${fmt(row.gstClaimable)}</td></tr>
        <tr><td class="lbl">Total Amount (SGD)</td><td style="font-weight:bold;font-size:15px;">$${fmt(row.total)}</td></tr>
      </table>
      <div class="stamp-wrap">${renderCompanyStamp()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_PurchaseBill_${row.billNo || row.rowNo}`);
  };

  const handleCellBlur = (row) => {
    if (row && dirtyIdsRef.current.has(row.id)) {
      saveRow(row, { silent: true });
    }
  };

  // Totals
  const totals = rows.reduce((acc, r) => ({
    amountExclGst: acc.amountExclGst + (parseFloat(r.amountExclGst) || 0),
    gstPaid:       acc.gstPaid       + (parseFloat(r.gstPaid)       || 0),
    gstClaimable:  acc.gstClaimable  + (parseFloat(r.gstClaimable)  || 0),
    total:         acc.total         + (parseFloat(r.total)         || 0),
  }), { amountExclGst: 0, gstPaid: 0, gstClaimable: 0, total: 0 });

  const inp = (row, idx, field, type = "text", width = "100%", align = "left") => (
    <input
      type={type}
      value={row[field] ?? ""}
      onChange={e => updateRow(idx, field, e.target.value)}
      onBlur={() => handleCellBlur(rows[idx])}
      style={{ ...T.input, width, textAlign: align }}
    />
  );

  return (
    <div style={T.page}>
      {/* Page title */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#fff" }}>Purchase Bills</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>Supplier Bill Register (Input Tax)</div>
        </div>
      </div>

      {/* Alerts */}
      {err && <div style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171", padding: "10px 16px", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{err}</div>}
      {ok  && <div style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", padding: "10px 16px", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{ok}</div>}

      {/* Period selector */}
      <div style={{ display: "flex", gap: 10, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
        <select
          value={selPeriod}
          onChange={e => setSelPeriod(e.target.value)}
          style={{ ...T.input, width: 180, fontSize: 13 }}
        >
          <option value="">— Select Period —</option>
          {periods.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <button style={T.btn("#2563eb")} onClick={() => setShowNew(true)}>+ New Period</button>
        {selPeriod && <button style={T.btn("#10b981")} onClick={handleAddRow}>+ Add Bill Row</button>}
        {selPeriod && <button style={T.btn("#7c3aed")} onClick={handlePrintPurchaseBills}>🖨️ Print</button>}
        {selPeriod && <button style={T.btn("#dc2626")} onClick={deletePeriod}>Delete Period</button>}
      </div>

      {/* New period input */}
      {showNew && (
        <div style={{ display: "flex", gap: 8, marginBottom: 16, alignItems: "center" }}>
          <input
            placeholder="e.g. Jan 2025"
            value={newPeriod}
            onChange={e => setNewPeriod(e.target.value)}
            onKeyDown={e => e.key === "Enter" && createPeriod()}
            style={{ ...T.input, width: 180, fontSize: 13 }}
            autoFocus
          />
          <button style={T.btn("#10b981")} onClick={createPeriod}>Create</button>
          <button style={T.btn("#334155")} onClick={() => { setShowNew(false); setNewPeriod(""); }}>Cancel</button>
        </div>
      )}

      {!selPeriod ? (
        <div style={{ ...T.card, padding: 40, textAlign: "center", color: "#94a3b8" }}>
          Select a period or create a new one to start entering purchase bills.
        </div>
      ) : loading ? (
        <div style={{ ...T.card, padding: 40, textAlign: "center", color: "#94a3b8" }}>Loading...</div>
      ) : (
        <>
          {/* Company header */}
          <div style={{ background: "#002060", color: "#fff", textAlign: "center", padding: "10px 16px", borderRadius: "8px 8px 0 0" }}>
            <div style={{ fontSize: 15, fontWeight: 800 }}>POWERQ MAX ENGINEERING PTE LTD</div>
            <div style={{ fontSize: 10, color: "#b0c8f0", marginTop: 2 }}>
              10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 &nbsp;|&nbsp; Tel: +65 9860 4001 &nbsp;|&nbsp; Email: powerqmaxengineering@gmail.com
            </div>
            <div style={{ fontSize: 10, color: "#b0c8f0" }}>UEN: 202649167W &nbsp;|&nbsp; BCA Registered Contractor</div>
          </div>
          <div style={{ background: "#1a3a6e", color: "#fff", textAlign: "center", padding: "6px 16px", fontSize: 13, fontWeight: 700 }}>
            PURCHASE BILLS REGISTER (INPUT TAX) — {selPeriod}
          </div>
          <div style={{ background: "#eef2fa", textAlign: "center", padding: "4px 8px", fontSize: 10, color: "#333", borderBottom: "2px solid #002060", marginBottom: 0 }}>
            Tax codes: &nbsp;<b>TX</b> standard-rated &nbsp;·&nbsp; <b>ZP</b> zero-rated purchases &nbsp;·&nbsp; <b>IM</b> imports &nbsp;·&nbsp; <b>BL</b> blocked &nbsp;·&nbsp; <b>NR</b> non-GST registered &nbsp;·&nbsp; <b>EP</b> exempt purchases.
            &nbsp; GST Claimable applies to TX and IM only. GST rate 9%.
          </div>

          {/* Table */}
          <div style={{ ...T.card, borderRadius: "0 0 10px 10px", overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr>
                  {[
                    ["No.", "40px", "center"],
                    ["Bill Date", "100px", "left"],
                    ["Supplier", "160px", "left"],
                    ["Supplier GST Reg No", "130px", "left"],
                    ["Bill No", "100px", "left"],
                    ["Description", "180px", "left"],
                    ["Tax Code", "80px", "center"],
                    ["Amount Excl GST (S$)", "120px", "right"],
                    ["GST Paid (S$)", "100px", "right"],
                    ["GST Claimable (S$)", "110px", "right"],
                    ["Total (S$)", "100px", "right"],
                    ["Actions", "90px", "center"],
                  ].map(([h, w, align]) => (
                    <th key={h} style={{ ...T.th, width: w, textAlign: align }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                    <td style={{ ...T.td, textAlign: "center", color: "#64748b", fontWeight: 600 }}>{row.rowNo}</td>
                    <td style={T.td}>{inp(row, idx, "billDate", "date", "110px")}</td>
                    <td style={T.td}>{inp(row, idx, "supplier", "text", "150px")}</td>
                    <td style={T.td}>{inp(row, idx, "supplierGstNo", "text", "120px")}</td>
                    <td style={T.td}>{inp(row, idx, "billNo", "text", "90px")}</td>
                    <td style={T.td}>{inp(row, idx, "description", "text", "170px")}</td>
                    <td style={{ ...T.td, textAlign: "center" }}>
                      <select
                        value={row.taxCode || ""}
                        onChange={e => updateRow(idx, "taxCode", e.target.value)}
                        onBlur={() => handleCellBlur(rows[idx])}
                        style={{ ...T.input, width: 70, textAlign: "center" }}
                      >
                        <option value="">—</option>
                        {TAX_CODES.map(c => <option key={c} value={c}>{c}</option>)}
                      </select>
                    </td>
                    <td style={T.td}>{inp(row, idx, "amountExclGst", "number", "110px", "right")}</td>
                    <td style={T.td}>{inp(row, idx, "gstPaid", "number", "90px", "right")}</td>
                    {/* GST Claimable — read-only, auto-calc */}
                    <td style={{ ...T.td, textAlign: "right", color: parseFloat(row.gstClaimable) > 0 ? "#10b981" : "#475569", fontWeight: 600 }}>
                      {fmt(row.gstClaimable)}
                    </td>
                    <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: parseFloat(row.total) > 0 ? "#38bdf8" : "#475569" }}>
                      {fmt(row.total)}
                    </td>
                    <td style={{ ...T.td, textAlign: "center", whiteSpace: "nowrap" }}>
                      <button
                        style={{ ...T.btn("#2563eb"), padding: "3px 8px", fontSize: 10, marginRight: 4 }}
                        onClick={() => saveRow(row)}
                        disabled={saving === row.id}
                        title="Save row"
                      >
                        {saving === row.id ? "..." : "💾"}
                      </button>
                      <button
                        style={{ ...T.btn("#7c3aed"), padding: "3px 8px", fontSize: 10 }}
                        onClick={() => handlePrintSingleBill(row)}
                        title="Print this purchase bill"
                      >
                        🖨️
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              {/* Totals footer */}
              <tfoot>
                <tr style={{ background: "#002060" }}>
                  <td colSpan={7} style={{ padding: "8px 10px", color: "#fff", fontWeight: 700, fontSize: 12 }}>TOTAL</td>
                  <td style={{ padding: "8px 8px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.amountExclGst)}</td>
                  <td style={{ padding: "8px 8px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.gstPaid)}</td>
                  <td style={{ padding: "8px 8px", textAlign: "right", color: "#fbbf24", fontWeight: 700 }}>{fmt(totals.gstClaimable)}</td>
                  <td style={{ padding: "8px 8px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.total)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Summary cards */}
          <div style={{ display: "flex", gap: 12, marginTop: 16, flexWrap: "wrap" }}>
            {[
              ["Total Amount Excl GST", totals.amountExclGst, "#38bdf8"],
              ["Total GST Paid", totals.gstPaid, "#f59e0b"],
              ["Total GST Claimable", totals.gstClaimable, "#10b981"],
              ["Grand Total", totals.total, "#a78bfa"],
            ].map(([label, val, color]) => (
              <div key={label} style={{ ...T.card, padding: "12px 20px", flex: 1, minWidth: 160 }}>
                <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{label}</div>
                <div style={{ fontSize: 18, fontWeight: 800, color }}>${fmt(val)}</div>
              </div>
            ))}
          </div>

          <div style={{ fontSize: 10, color: "#475569", marginTop: 10, fontStyle: "italic" }}>
            GST Claimable is auto-calculated: TX and IM tax codes only. BL, NR, EP, ZP = $0.00 claimable. Save on blur (click away) or use 💾 button per row.
          </div>
        </>
      )}
    </div>
  );
};

export default PurchaseBills;
