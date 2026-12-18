import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { API, fmt, T, Alert, normalizeContractWorks, calcClaimRow, sumClaimRows, DEFAULT_INVOICE_PAYMENT } from "./boqUtils";
import { COMPANY_STAMP_BASE64 } from "../../assets/invoiceLogos";
import { FaSave, FaPlus, FaTrash, FaFilePdf, FaEye, FaPrint } from "react-icons/fa";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../../utils/sessionDraft";

const EMPTY_ROW = () => ({
  item: "",
  description: "",
  unit: "LOT",
  qty: 1,
  rate: 0,
  prevQty: 0,
  prevPct: 0,
  thisClaimQty: 0,
  thisClaimPct: 0,
  toDateQty: 0,
  toDatePct: 0,
});

const parseRows = (raw, fallback = []) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch (_) {}
  }
  return fallback;
};

const MonthlyClaimSheet = ({ project, claim: initialClaim, onClaimUpdated, onExportPDF, onPrintClaim, onViewClaim, exporting }) => {
  const [claim, setClaim]     = useState(initialClaim);
  const [partA, setPartA]     = useState([EMPTY_ROW()]);
  const [partB, setPartB]     = useState([EMPTY_ROW()]);
  const [saving, setSaving]   = useState(false);
  const [err, setErr]         = useState("");
  const [ok, setOk]           = useState("");
  const lastSyncedRef         = useRef({ id: null, cw: null, vo: null });

  useEffect(() => {
    if (
      initialClaim &&
      lastSyncedRef.current.id === initialClaim.id &&
      lastSyncedRef.current.cw === initialClaim.contractWorks &&
      lastSyncedRef.current.vo === initialClaim.variationOrders
    ) {
      setClaim(initialClaim);
      return;
    }
    setClaim(initialClaim);
    if (initialClaim) {
      const draft = loadSessionDraft(`boq_monthly_${project.id}`);
      if (draft && draft.claimId === initialClaim.id && Array.isArray(draft.partA) && Array.isArray(draft.partB)) {
        setPartA(draft.partA);
        setPartB(draft.partB);
        const cwDraft = JSON.stringify(draft.partA);
        const voDraft = JSON.stringify(draft.partB);
        lastSyncedRef.current = { id: initialClaim.id, cw: cwDraft, vo: voDraft };
        onClaimUpdated?.({ ...initialClaim, contractWorks: cwDraft, variationOrders: voDraft });
        return;
      }
      const a = parseRows(initialClaim.contractWorks, [EMPTY_ROW()]);
      const b = parseRows(initialClaim.variationOrders, [EMPTY_ROW()]);
      const normalizedA = (initialClaim.claimNo || 1) > 1 ? a : normalizeContractWorks(a);
      const nextA = normalizedA.length ? normalizedA : [EMPTY_ROW()];
      const nextB = b.length ? b : [EMPTY_ROW()];
      setPartA(nextA);
      setPartB(nextB);

      const cw = JSON.stringify(nextA);
      const vo = JSON.stringify(nextB);
      lastSyncedRef.current = { id: initialClaim.id, cw, vo };
      if (cw !== initialClaim.contractWorks) {
        onClaimUpdated?.({ ...initialClaim, contractWorks: cw, variationOrders: vo });
      }
    }
  }, [initialClaim]); // eslint-disable-line react-hooks/exhaustive-deps

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else { setOk(msg); setTimeout(() => setOk(""), 3000); }
  };

  if (!claim) {
    return (
      <div style={{ ...T.card, padding: 40, textAlign: "center", color: "#94a3b8" }}>
        Please create or select a claim in the <b>Setup (Page 1)</b> tab first.
      </div>
    );
  }

  const syncWorksToParent = (nextA, nextB, saveDraft = false) => {
    if (!claim) return;
    const cw = JSON.stringify(nextA);
    const vo = JSON.stringify(nextB);
    lastSyncedRef.current = { id: claim.id, cw, vo };
    if (saveDraft) {
      saveSessionDraft(`boq_monthly_${project.id}`, { claimId: claim.id, partA: nextA, partB: nextB });
    }
    onClaimUpdated?.({ ...claim, contractWorks: cw, variationOrders: vo });
  };

  const updateRow = (setter, isPartA, idx, field, val) => {
    setter(prev => {
      const next = [...prev];
      const cur = { ...next[idx], [field]: val };
      const contractQty = parseFloat(cur.qty) || 0;
      const curCalc = calcClaimRow(next[idx]);
      const basePrevQty = field === "prevQty"
        ? (parseFloat(val) || 0)
        : field === "prevPct"
          ? Number((contractQty * ((parseFloat(val) || 0) / 100)).toFixed(4))
          : curCalc.prevQty;
      const baseThisQty = curCalc.thisClaimQty;

      if (field === "prevQty") {
        cur.prevPct = contractQty > 0 ? Number(((basePrevQty / contractQty) * 100).toFixed(2)) : 0;
        const tdQty = Number((basePrevQty + baseThisQty).toFixed(4));
        cur.toDateQty = tdQty;
        cur.toDatePct = contractQty > 0 ? Number(((tdQty / contractQty) * 100).toFixed(2)) : 0;
      } else if (field === "prevPct") {
        cur.prevQty = basePrevQty;
        const tdQty = Number((basePrevQty + baseThisQty).toFixed(4));
        cur.toDateQty = tdQty;
        cur.toDatePct = contractQty > 0 ? Number(((tdQty / contractQty) * 100).toFixed(2)) : 0;
      } else if (field === "thisClaimQty") {
        const tQty = parseFloat(val) || 0;
        cur.thisClaimPct = contractQty > 0 ? Number(((tQty / contractQty) * 100).toFixed(2)) : 0;
        const tdQty = Number((basePrevQty + tQty).toFixed(4));
        cur.toDateQty = tdQty;
        cur.toDatePct = contractQty > 0 ? Number(((tdQty / contractQty) * 100).toFixed(2)) : 0;
      } else if (field === "thisClaimPct") {
        const tPct = parseFloat(val) || 0;
        const tQty = Number((contractQty * (tPct / 100)).toFixed(4));
        cur.thisClaimQty = tQty;
        const tdQty = Number((basePrevQty + tQty).toFixed(4));
        cur.toDateQty = tdQty;
        cur.toDatePct = contractQty > 0 ? Number(((tdQty / contractQty) * 100).toFixed(2)) : 0;
      } else if (field === "toDateQty") {
        const tdQty = parseFloat(val) || 0;
        cur.toDatePct = contractQty > 0 ? Number(((tdQty / contractQty) * 100).toFixed(2)) : 0;
        const tQty = Number((tdQty - basePrevQty).toFixed(4));
        cur.thisClaimQty = tQty;
        cur.thisClaimPct = contractQty > 0 ? Number(((tQty / contractQty) * 100).toFixed(2)) : 0;
      } else if (field === "toDatePct") {
        const tdPct = parseFloat(val) || 0;
        const tdQty = Number((contractQty * (tdPct / 100)).toFixed(4));
        cur.toDateQty = tdQty;
        const tQty = Number((tdQty - basePrevQty).toFixed(4));
        cur.thisClaimQty = tQty;
        cur.thisClaimPct = contractQty > 0 ? Number(((tQty / contractQty) * 100).toFixed(2)) : 0;
      } else if (field === "qty") {
        const pPct = parseFloat(cur.prevPct) || 0;
        const tPct = parseFloat(curCalc.thisClaimPct) || 0;
        const pQty = Number((contractQty * (pPct / 100)).toFixed(4));
        const tQty = Number((contractQty * (tPct / 100)).toFixed(4));
        cur.prevQty = pQty;
        cur.thisClaimQty = tQty;
        cur.toDateQty = Number((pQty + tQty).toFixed(4));
        cur.toDatePct = contractQty > 0 ? Number(((cur.toDateQty / contractQty) * 100).toFixed(2)) : 0;
      }

      next[idx] = cur;
      syncWorksToParent(isPartA ? next : partA, isPartA ? partB : next, true);
      return next;
    });
  };

  const addRow = (setter, isPartA) => setter(prev => {
    const next = [...prev, EMPTY_ROW()];
    syncWorksToParent(isPartA ? next : partA, isPartA ? partB : next, true);
    return next;
  });
  const removeRow = (setter, isPartA, idx) => setter(prev => {
    const next = prev.length > 1 ? prev.filter((_, i) => i !== idx) : [EMPTY_ROW()];
    syncWorksToParent(isPartA ? next : partA, isPartA ? partB : next, true);
    return next;
  });

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        ...claim,
        contractWorks: JSON.stringify(partA),
        variationOrders: JSON.stringify(partB),
      };
      const r = await axios.put(`${API}/api/boq/claims/${claim.id}`, payload);
      if (r.data?.claim) {
        lastSyncedRef.current = {
          id: r.data.claim.id,
          cw: r.data.claim.contractWorks,
          vo: r.data.claim.variationOrders,
        };
        setClaim(r.data.claim);
        onClaimUpdated?.(r.data.claim);
      }
      clearSessionDraft(`boq_monthly_${project.id}`);
      notify("Monthly Claim saved & synced to Claim Register");
    } catch (ex) {
      notify(ex.response?.data?.error || "Save failed", true);
    } finally {
      setSaving(false);
    }
  };

  // Totals & Summary
  const subA = sumClaimRows(partA);
  const subB = sumClaimRows(partB);

  const grossContract  = subA.contract + subB.contract;
  const grossPrev      = subA.prevAmt + subB.prevAmt;
  const grossToDate    = subA.toDateAmt + subB.toDateAmt;
  const grossThisClaim = subA.thisClaim + subB.thisClaim;

  const retPct      = parseFloat(claim.retentionPct) || 0;
  const retLimitPct = parseFloat(claim.retentionLimitPct) || 0;
  const maxRet      = retLimitPct > 0 ? grossContract * (retLimitPct / 100) : Infinity;

  const calcRet = (gross) => -Math.min(gross * (retPct / 100), maxRet);
  const retPrev      = calcRet(grossPrev);
  const retToDate    = calcRet(grossToDate);
  const retThisClaim = retToDate - retPrev;

  const netPrev      = grossPrev + retPrev;
  const netToDate    = grossToDate + retToDate;
  const netThisClaim = grossThisClaim + retThisClaim;

  const gstRate      = claim.gstRegistered ? (parseFloat(claim.gstPct) || 0) : 0;
  const gstThisClaim = claim.gstRegistered ? Math.max(netThisClaim, 0) * (gstRate / 100) : 0;
  const amountDue    = netThisClaim + gstThisClaim;

  const addrLine = [project.clientAddress, project.clientAddress2].filter(Boolean).join(", ");
  const telEmail = [project.clientTel, project.clientEmail].filter(Boolean).join(" / ");
  const attnLine = [project.clientAttn, project.clientDesignation].filter(Boolean).join(" — ");
  const quotPo   = [claim.approvedQuotationRef, claim.poLoaNo].filter(Boolean).join(" / ");

  const cellTd = { ...T.td, padding: "7px 5px" };
  const cellTh = { ...T.th, padding: "8px 5px" };

  const cellInp = (val, onChange, type = "text", align = "left", minW = 64, extraStyle = {}) => (
    <input
      type={type}
      className={type === "number" ? "pc-num-input" : undefined}
      value={val ?? ""}
      onChange={e => onChange(e.target.value)}
      style={{
        ...T.input,
        width: "100%",
        minWidth: minW,
        padding: "5px 6px",
        fontSize: 12,
        textAlign: align,
        ...extraStyle,
      }}
    />
  );

  const renderSectionTable = (title, rows, setter, isPartA, subLabel, subTotals) => (
    <div style={{ ...T.card, marginBottom: 18 }}>
      <style>{`
        .pc-num-input::-webkit-inner-spin-button,
        .pc-num-input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
        .pc-num-input { -moz-appearance: textfield; }
      `}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#111827", borderBottom: "1px solid #334155", color: "#f8fafc", padding: "11px 16px" }}>
        <span style={{ fontSize: 12.5, fontWeight: 700 }}>{title}</span>
        <button type="button" style={{ ...T.btn("#2563eb"), padding: "5px 12px", fontSize: 11.5 }} onClick={() => addRow(setter, isPartA)}>
          <FaPlus /> Add Row
        </button>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", minWidth: 1320, borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr>
              <th rowSpan={2} style={{ ...cellTh, minWidth: 64 }}>Item</th>
              <th rowSpan={2} style={{ ...cellTh, minWidth: 200 }}>Description</th>
              <th rowSpan={2} style={{ ...cellTh, minWidth: 60, textAlign: "center" }}>Unit</th>
              <th rowSpan={2} style={{ ...cellTh, minWidth: 78, textAlign: "right" }}>Qty</th>
              <th rowSpan={2} style={{ ...cellTh, minWidth: 82, textAlign: "right" }}>Rate (S$)</th>
              <th rowSpan={2} style={{ ...cellTh, minWidth: 100, textAlign: "right" }}>Contract Amount (S$)</th>
              <th colSpan={3} style={{ ...cellTh, textAlign: "center", color: "#38bdf8" }}>Cumulative To Date</th>
              <th colSpan={3} style={{ ...cellTh, textAlign: "center" }}>Previous Claim</th>
              <th colSpan={3} style={{ ...cellTh, textAlign: "center", color: "#34d399" }}>This Claim</th>
              <th rowSpan={2} style={{ ...cellTh, width: 34, textAlign: "center" }}></th>
            </tr>
            <tr>
              <th style={{ ...cellTh, minWidth: 68, textAlign: "right", color: "#38bdf8" }}>Qty</th>
              <th style={{ ...cellTh, minWidth: 62, textAlign: "right", color: "#38bdf8" }}>%</th>
              <th style={{ ...cellTh, minWidth: 92, textAlign: "right", color: "#38bdf8" }}>Amount (S$)</th>
              <th style={{ ...cellTh, minWidth: 68, textAlign: "right" }}>Qty</th>
              <th style={{ ...cellTh, minWidth: 62, textAlign: "right" }}>%</th>
              <th style={{ ...cellTh, minWidth: 88, textAlign: "right" }}>Amount (S$)</th>
              <th style={{ ...cellTh, minWidth: 68, textAlign: "right", color: "#34d399" }}>Qty</th>
              <th style={{ ...cellTh, minWidth: 62, textAlign: "right", color: "#34d399" }}>%</th>
              <th style={{ ...cellTh, minWidth: 92, textAlign: "right", color: "#34d399" }}>Amount (S$)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => {
              const c = calcClaimRow(r);
              const dispPrevQty = r.prevQty !== undefined ? r.prevQty : c.prevQty;
              const dispThisQty = r.thisClaimQty !== undefined ? r.thisClaimQty : c.thisClaimQty;
              const dispThisPct = r.thisClaimPct !== undefined ? r.thisClaimPct : c.thisClaimPct;
              const dispToDateQty = r.toDateQty !== undefined ? r.toDateQty : c.toDateQty;
              const dispToDatePct = r.toDatePct !== undefined ? r.toDatePct : c.toDatePct;
              return (
                <tr key={idx} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                  <td style={cellTd}>{cellInp(r.item, v => updateRow(setter, isPartA, idx, "item", v), "text", "left", 56)}</td>
                  <td style={cellTd}>{cellInp(r.description, v => updateRow(setter, isPartA, idx, "description", v), "text", "left", 190)}</td>
                  <td style={cellTd}>{cellInp(r.unit, v => updateRow(setter, isPartA, idx, "unit", v), "text", "center", 52)}</td>
                  <td style={cellTd}>{cellInp(r.qty, v => updateRow(setter, isPartA, idx, "qty", v), "number", "right", 72)}</td>
                  <td style={cellTd}>{cellInp(r.rate, v => updateRow(setter, isPartA, idx, "rate", v), "number", "right", 76)}</td>
                  <td style={{ ...cellTd, textAlign: "right", fontWeight: 600, color: "#cbd5e1", whiteSpace: "nowrap" }}>{fmt(c.contract)}</td>
                  <td style={cellTd}>{cellInp(dispToDateQty, v => updateRow(setter, isPartA, idx, "toDateQty", v), "number", "right", 64, { borderColor: "#0284c7" })}</td>
                  <td style={cellTd}>{cellInp(dispToDatePct, v => updateRow(setter, isPartA, idx, "toDatePct", v), "number", "right", 58, { borderColor: "#0284c7" })}</td>
                  <td style={{ ...cellTd, textAlign: "right", fontWeight: 700, color: "#38bdf8", whiteSpace: "nowrap" }}>{fmt(c.toDateAmt)}</td>
                  <td style={cellTd}>{cellInp(dispPrevQty, v => updateRow(setter, isPartA, idx, "prevQty", v), "number", "right", 64)}</td>
                  <td style={cellTd}>{cellInp(r.prevPct !== undefined ? r.prevPct : c.prevPct, v => updateRow(setter, isPartA, idx, "prevPct", v), "number", "right", 58)}</td>
                  <td style={{ ...cellTd, textAlign: "right", color: "#94a3b8", whiteSpace: "nowrap" }}>{fmt(c.prevAmt)}</td>
                  <td style={cellTd}>{cellInp(dispThisQty, v => updateRow(setter, isPartA, idx, "thisClaimQty", v), "number", "right", 64, { borderColor: "#059669" })}</td>
                  <td style={cellTd}>{cellInp(dispThisPct, v => updateRow(setter, isPartA, idx, "thisClaimPct", v), "number", "right", 58, { borderColor: "#059669" })}</td>
                  <td style={{ ...cellTd, textAlign: "right", fontWeight: 700, color: "#10b981", whiteSpace: "nowrap" }}>{fmt(c.thisClaim)}</td>
                  <td style={{ ...cellTd, textAlign: "center" }}>
                    <button
                      type="button"
                      onClick={() => removeRow(setter, isPartA, idx)}
                      style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
                      title="Remove row"
                    >
                      <FaTrash />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ background: "#111827", color: "#f8fafc", fontWeight: 700, borderTop: "1px solid #334155" }}>
              <td colSpan={5} style={{ padding: "10px 12px" }}>{subLabel}</td>
              <td style={{ padding: "10px 8px", textAlign: "right" }}>{fmt(subTotals.contract)}</td>
              <td></td>
              <td></td>
              <td style={{ padding: "10px 8px", textAlign: "right", color: "#38bdf8" }}>{fmt(subTotals.toDateAmt)}</td>
              <td></td>
              <td></td>
              <td style={{ padding: "10px 8px", textAlign: "right", color: "#94a3b8" }}>{fmt(subTotals.prevAmt)}</td>
              <td></td>
              <td></td>
              <td style={{ padding: "10px 8px", textAlign: "right", color: "#34d399", fontWeight: 800 }}>{fmt(subTotals.thisClaim)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );

  return (
    <div>
      {/* Toolbar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>Pages 2–4 of 5 — Monthly Claim</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>{project.projectName} · {claim.claimReference || claim.claimNumber}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={T.btn("#10b981")} onClick={save} disabled={saving}>
            <FaSave /> {saving ? "Saving..." : "Save Monthly Claim"}
          </button>
          <button
            type="button"
            style={T.btn("#334155")}
            onClick={() => onViewClaim?.({ ...claim, contractWorks: JSON.stringify(partA), variationOrders: JSON.stringify(partB) })}
          >
            <FaEye /> View
          </button>
          <button
            type="button"
            style={T.btn("#7c3aed")}
            onClick={() => onPrintClaim?.({ ...claim, contractWorks: JSON.stringify(partA), variationOrders: JSON.stringify(partB) })}
          >
            <FaPrint /> Print
          </button>
          <button
            type="button"
            style={T.btn("#dc2626")}
            onClick={() => onExportPDF?.({ ...claim, contractWorks: JSON.stringify(partA), variationOrders: JSON.stringify(partB) })}
            disabled={exporting}
          >
            <FaFilePdf /> {exporting ? "Generating..." : "Export 5-Page PDF"}
          </button>
        </div>
      </div>

      <Alert msg={err} type="error" />
      <Alert msg={ok}  type="success" />

      {/* Live Claim KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 14, marginBottom: 16 }}>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Contract + VO</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#f8fafc", marginTop: 4 }}>{fmt(grossContract)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Previous Cumulative</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#94a3b8", marginTop: 4 }}>{fmt(grossPrev)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Gross This Claim</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#38bdf8", marginTop: 4 }}>{fmt(grossThisClaim)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px", border: "1px solid rgba(16,185,129,0.35)" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Amount Due (incl. GST)</div>
          <div style={{ fontSize: 20, fontWeight: 900, color: "#34d399", marginTop: 4 }}>{fmt(amountDue)}</div>
        </div>
      </div>

      {/* Info block */}
      <div style={{ ...T.card, marginBottom: 18 }}>
        <div style={{ background: "#111827", borderBottom: "1px solid #334155", padding: "11px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#f8fafc" }}>CLIENT & CLAIM HEADER</span>
          <span style={{ fontSize: 11, color: "#64748b" }}>POWERQ MAX ENGINEERING PTE LTD</span>
        </div>
        <div style={{ padding: 16 }}>
          <div className="pq-grid-stack" style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 16, fontSize: 12.5 }}>
            <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", rowGap: 7 }}>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Client</span>
              <span style={{ color: "#f8fafc", fontWeight: 700 }}>{project.clientName || "—"}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Address</span>
              <span>{addrLine || "—"}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Tel / Email</span>
              <span>{telEmail || "—"}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Attention</span>
              <span>{attnLine || "—"}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Project</span>
              <span style={{ color: "#38bdf8", fontWeight: 600 }}>{project.projectName || "—"}</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", rowGap: 7 }}>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Claim Ref</span>
              <span style={{ color: "#38bdf8", fontWeight: 700 }}>{claim.claimReference || claim.claimNumber || "—"}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Claim Date</span>
              <span>{claim.claimDate || "—"}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Period</span>
              <span>{claim.claimMonth || claim.startMonth || (claim.claimDate ? String(claim.claimDate).slice(0, 7) : "—")}</span>
              <span style={{ color: "#94a3b8", fontWeight: 600 }}>Quotation / PO</span>
              <span>{quotPo || "—"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Section A */}
      {renderSectionTable(
        "A  CONTRACT WORKS (as per approved quotation)",
        partA,
        setPartA,
        true,
        "SUBTOTAL A — CONTRACT WORKS",
        subA
      )}

      {/* Section B */}
      {renderSectionTable(
        "B  APPROVED VARIATION ORDERS (enter VO ref. in Item column)",
        partB,
        setPartB,
        false,
        "SUBTOTAL B — VARIATION ORDERS",
        subB
      )}

      {/* CLAIM SUMMARY */}
      <div style={{ ...T.card, marginBottom: 18 }}>
        <div style={{ background: "#111827", borderBottom: "1px solid #334155", color: "#f8fafc", padding: "11px 16px", fontSize: 12.5, fontWeight: 700 }}>
          CLAIM SUMMARY
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              <th style={T.th}>Description</th>
              <th style={{ ...T.th, textAlign: "right" }}>Contract (S$)</th>
              <th style={{ ...T.th, textAlign: "right" }}>Previous (S$)</th>
              <th style={{ ...T.th, textAlign: "right" }}>To Date (S$)</th>
              <th style={{ ...T.th, textAlign: "right" }}>This Claim (S$)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={T.td}>1. Contract works (A)</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subA.contract)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subA.prevAmt)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subA.toDateAmt)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subA.thisClaim)}</td>
            </tr>
            <tr>
              <td style={T.td}>2. Variation orders (B)</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subB.contract)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subB.prevAmt)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subB.toDateAmt)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(subB.thisClaim)}</td>
            </tr>
            <tr style={{ background: "rgba(255,255,255,0.03)", fontWeight: 700 }}>
              <td style={T.td}>3. Gross value of work done (1 + 2)</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(grossContract)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(grossPrev)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(grossToDate)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(grossThisClaim)}</td>
            </tr>
            <tr>
              <td style={T.td}>4. Less retention ({retPct}%, limit {retLimitPct}% of contract sum)</td>
              <td style={{ ...T.td, textAlign: "right" }}>—</td>
              <td style={{ ...T.td, textAlign: "right", color: "#f59e0b" }}>{fmt(retPrev)}</td>
              <td style={{ ...T.td, textAlign: "right", color: "#f59e0b" }}>{fmt(retToDate)}</td>
              <td style={{ ...T.td, textAlign: "right", color: "#f59e0b" }}>{fmt(retThisClaim)}</td>
            </tr>
            <tr style={{ background: "rgba(255,255,255,0.03)", fontWeight: 700 }}>
              <td style={T.td}>5. Net value of work done (3 + 4)</td>
              <td style={{ ...T.td, textAlign: "right" }}>—</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(netPrev)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(netToDate)}</td>
              <td style={{ ...T.td, textAlign: "right" }}>{fmt(netThisClaim)}</td>
            </tr>
            <tr>
              <td colSpan={4} style={T.td}>
                {claim.gstRegistered
                  ? `6. GST (${gstRate}%)`
                  : "6. GST — not applicable (not GST registered)"}
              </td>
              <td style={{ ...T.td, textAlign: "right" }}>{claim.gstRegistered ? fmt(gstThisClaim) : "—"}</td>
            </tr>
            <tr style={{ background: "rgba(16,185,129,0.12)", borderTop: "1px solid rgba(16,185,129,0.35)", color: "#f8fafc", fontWeight: 800, fontSize: 14 }}>
              <td colSpan={4} style={{ padding: "12px 12px" }}>AMOUNT DUE THIS CLAIM (S$)</td>
              <td style={{ padding: "12px 12px", textAlign: "right", color: "#34d399" }}>{fmt(amountDue)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Payment & SOP Act & Signatures */}
      <div style={{ ...T.card, padding: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#93c5fd", marginBottom: 6 }}>Payment</div>
        <div style={{ fontSize: 11, color: "#cbd5e1", marginBottom: 8 }}>
          Payment Terms: <b>{claim.paymentTermsDays || 30} days</b> &nbsp;|&nbsp;
          Bank: <b>{claim.bankName || DEFAULT_INVOICE_PAYMENT.bankName}</b> &nbsp;|&nbsp;
          Account No.: <b>{claim.accountNo || DEFAULT_INVOICE_PAYMENT.accountNo}</b> &nbsp;|&nbsp;
          PayNow (UEN): <b>{claim.paynowUen || DEFAULT_INVOICE_PAYMENT.paynowUen}</b>
        </div>
        <div style={{ fontSize: 11, color: "#94a3b8", fontStyle: "italic", marginBottom: 16 }}>
          This is a payment claim made under the Building and Construction Industry Security of Payment Act 2004.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 16 }}>
          <div style={{ border: "1px solid #334155", borderRadius: 6, padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#000000", background: "#ffffff", padding: "8px 10px", borderRadius: 6 }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>For PowerQ Max Engineering Pte Ltd</div>
              <div style={{ width: 195, height: 66, display: "flex", alignItems: "center", justifyContent: "center", margin: "2px 0 4px 0" }}>
                <img
                  src={COMPANY_STAMP_BASE64}
                  alt="PowerQ Max Company Stamp"
                  style={{ width: 64, height: 64, objectFit: "contain", mixBlendMode: "multiply", display: "block" }}
                />
              </div>
              <div style={{ fontSize: 10.5, fontWeight: 400, color: "#666666" }}>
                This is a computer-generated document. No signature is required.
              </div>
            </div>
            <div style={{ fontSize: 11, color: "#94a3b8", lineHeight: 1.6, marginTop: 8 }}>
              <div>
                Name: {claim.signatoryName || "_________________________"}{claim.signatoryDesignation ? ` (${claim.signatoryDesignation})` : ""}
              </div>
              <div>Date: {claim.claimDate || "_____________"}</div>
            </div>
          </div>
          <div style={{ border: "1px solid #334155", borderRadius: 6, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", marginBottom: 8 }}>
              Agreed & Confirmed by:
            </div>
            <div style={{ height: 68, marginBottom: 4 }} />
            <div style={{ borderBottom: "1px solid #475569", marginBottom: 4 }} />
            <div style={{ fontSize: 10, color: "#64748b", marginBottom: 8 }}>Signature / Company Stamp</div>
            <div style={{ fontSize: 11, color: "#94a3b8", display: "grid", gap: 6 }}>
              <div>Company: <span style={{ color: "#e2e8f0" }}>{project.clientName || "_____________"}</span></div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 8 }}>
                <input
                  type="text"
                  placeholder="Confirmed by (Name)"
                  value={claim.confirmedByName || ""}
                  onChange={e => {
                    const next = { ...claim, confirmedByName: e.target.value };
                    setClaim(next);
                    onClaimUpdated?.(next);
                  }}
                  style={{ ...T.input, padding: "4px 6px", fontSize: 11 }}
                />
                <input
                  type="date"
                  value={claim.confirmedDate || ""}
                  onChange={e => {
                    const next = { ...claim, confirmedDate: e.target.value };
                    setClaim(next);
                    onClaimUpdated?.(next);
                  }}
                  style={{ ...T.input, padding: "4px 6px", fontSize: 11 }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Save & Print Actions */}
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 16, flexWrap: "wrap" }}>
        <Alert msg={err} type="error" />
        <Alert msg={ok}  type="success" />
        <button type="button" style={{ ...T.btn("#10b981"), padding: "9px 18px", fontSize: 13 }} onClick={save} disabled={saving}>
          <FaSave /> {saving ? "Saving..." : "Save Monthly Claim"}
        </button>
        <button
          type="button"
          style={{ ...T.btn("#dc2626"), padding: "9px 18px", fontSize: 13 }}
          onClick={() => onExportPDF?.({ ...claim, contractWorks: JSON.stringify(partA), variationOrders: JSON.stringify(partB) })}
          disabled={exporting}
        >
          <FaFilePdf /> {exporting ? "Generating..." : "Export 5-Page PDF"}
        </button>
      </div>
    </div>
  );
};

export default MonthlyClaimSheet;
