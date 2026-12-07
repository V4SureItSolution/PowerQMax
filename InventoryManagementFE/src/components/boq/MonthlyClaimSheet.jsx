import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { API, fmt, T, Alert, normalizeContractWorks } from "./boqUtils";
import { COMPANY_STAMP_BASE64 } from "../../assets/invoiceLogos";
import { FaSave, FaPlus, FaTrash, FaFilePdf, FaEye, FaPrint } from "react-icons/fa";

const EMPTY_ROW = () => ({
  item: "",
  description: "",
  unit: "LOT",
  qty: 1,
  rate: 0,
  prevPct: 0,
  toDatePct: 100,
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

const calcRow = (r) => {
  const qty        = parseFloat(r.qty) || 0;
  const rate       = parseFloat(r.rate) || 0;
  const contract   = qty * rate;
  const prevPct    = parseFloat(r.prevPct) || 0;
  const toDatePct  = parseFloat(r.toDatePct) || 0;
  const prevAmt    = contract * (prevPct / 100);
  const toDateAmt  = contract * (toDatePct / 100);
  const thisClaim  = toDateAmt - prevAmt;
  return { contract, prevPct, prevAmt, toDatePct, toDateAmt, thisClaim };
};

const sumRows = (rows) =>
  rows.reduce(
    (acc, r) => {
      const c = calcRow(r);
      return {
        contract:  acc.contract + c.contract,
        prevAmt:   acc.prevAmt + c.prevAmt,
        toDateAmt: acc.toDateAmt + c.toDateAmt,
        thisClaim: acc.thisClaim + c.thisClaim,
      };
    },
    { contract: 0, prevAmt: 0, toDateAmt: 0, thisClaim: 0 }
  );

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
      const a = parseRows(initialClaim.contractWorks, [EMPTY_ROW()]);
      const b = parseRows(initialClaim.variationOrders, [EMPTY_ROW()]);
      const normalizedA = normalizeContractWorks(a);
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

  const syncWorksToParent = (nextA, nextB) => {
    if (!claim) return;
    const cw = JSON.stringify(nextA);
    const vo = JSON.stringify(nextB);
    lastSyncedRef.current = { id: claim.id, cw, vo };
    onClaimUpdated?.({ ...claim, contractWorks: cw, variationOrders: vo });
  };

  const updateRow = (setter, isPartA, idx, field, val) => {
    setter(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      syncWorksToParent(isPartA ? next : partA, isPartA ? partB : next);
      return next;
    });
  };

  const addRow = (setter, isPartA) => setter(prev => {
    const next = [...prev, EMPTY_ROW()];
    syncWorksToParent(isPartA ? next : partA, isPartA ? partB : next);
    return next;
  });
  const removeRow = (setter, isPartA, idx) => setter(prev => {
    const next = prev.length > 1 ? prev.filter((_, i) => i !== idx) : [EMPTY_ROW()];
    syncWorksToParent(isPartA ? next : partA, isPartA ? partB : next);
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
      notify("Monthly Claim saved & synced to Claim Register");
    } catch (ex) {
      notify(ex.response?.data?.error || "Save failed", true);
    } finally {
      setSaving(false);
    }
  };

  // Totals & Summary
  const subA = sumRows(partA);
  const subB = sumRows(partB);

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

  const cellInp = (val, onChange, type = "text", align = "left", w = "100%") => (
    <input
      type={type}
      value={val ?? ""}
      onChange={e => onChange(e.target.value)}
      style={{
        ...T.input,
        width: w,
        padding: "4px 6px",
        fontSize: 11,
        textAlign: align,
      }}
    />
  );

  const renderSectionTable = (title, rows, setter, isPartA, subLabel, subTotals) => (
    <div style={{ ...T.card, marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#1a3a6e", color: "#fff", padding: "6px 12px" }}>
        <span style={{ fontSize: 12, fontWeight: 700 }}>{title}</span>
        <button type="button" style={{ ...T.btn("#2563eb"), padding: "4px 10px", fontSize: 11 }} onClick={() => addRow(setter, isPartA)}>
          <FaPlus /> Add Row
        </button>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
          <thead>
            <tr>
              <th rowSpan={2} style={{ ...T.th, width: 70 }}>Item</th>
              <th rowSpan={2} style={{ ...T.th, minWidth: 180 }}>Description</th>
              <th rowSpan={2} style={{ ...T.th, width: 65, textAlign: "center" }}>Unit</th>
              <th rowSpan={2} style={{ ...T.th, width: 70, textAlign: "right" }}>Qty</th>
              <th rowSpan={2} style={{ ...T.th, width: 85, textAlign: "right" }}>Rate (S$)</th>
              <th rowSpan={2} style={{ ...T.th, width: 100, textAlign: "right" }}>Contract Amount (S$)</th>
              <th colSpan={2} style={{ ...T.th, textAlign: "center" }}>Previous Cumulative</th>
              <th colSpan={2} style={{ ...T.th, textAlign: "center" }}>Cumulative To Date</th>
              <th rowSpan={2} style={{ ...T.th, width: 100, textAlign: "right" }}>This Claim (S$)</th>
              <th rowSpan={2} style={{ ...T.th, width: 36, textAlign: "center" }}></th>
            </tr>
            <tr>
              <th style={{ ...T.th, width: 65, textAlign: "right" }}>%</th>
              <th style={{ ...T.th, width: 90, textAlign: "right" }}>Amount (S$)</th>
              <th style={{ ...T.th, width: 65, textAlign: "right" }}>%</th>
              <th style={{ ...T.th, width: 90, textAlign: "right" }}>Amount (S$)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => {
              const c = calcRow(r);
              return (
                <tr key={idx} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                  <td style={T.td}>{cellInp(r.item, v => updateRow(setter, isPartA, idx, "item", v))}</td>
                  <td style={T.td}>{cellInp(r.description, v => updateRow(setter, isPartA, idx, "description", v))}</td>
                  <td style={T.td}>{cellInp(r.unit, v => updateRow(setter, isPartA, idx, "unit", v), "text", "center")}</td>
                  <td style={T.td}>{cellInp(r.qty, v => updateRow(setter, isPartA, idx, "qty", v), "number", "right")}</td>
                  <td style={T.td}>{cellInp(r.rate, v => updateRow(setter, isPartA, idx, "rate", v), "number", "right")}</td>
                  <td style={{ ...T.td, textAlign: "right", fontWeight: 600, color: "#cbd5e1" }}>{fmt(c.contract)}</td>
                  <td style={T.td}>{cellInp(r.prevPct, v => updateRow(setter, isPartA, idx, "prevPct", v), "number", "right")}</td>
                  <td style={{ ...T.td, textAlign: "right", color: "#94a3b8" }}>{fmt(c.prevAmt)}</td>
                  <td style={T.td}>{cellInp(r.toDatePct, v => updateRow(setter, isPartA, idx, "toDatePct", v), "number", "right")}</td>
                  <td style={{ ...T.td, textAlign: "right", color: "#38bdf8" }}>{fmt(c.toDateAmt)}</td>
                  <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981" }}>{fmt(c.thisClaim)}</td>
                  <td style={{ ...T.td, textAlign: "center" }}>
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
            <tr style={{ background: "#002060", color: "#fff", fontWeight: 700 }}>
              <td colSpan={5} style={{ padding: "8px 10px" }}>{subLabel}</td>
              <td style={{ padding: "8px 6px", textAlign: "right" }}>{fmt(subTotals.contract)}</td>
              <td></td>
              <td style={{ padding: "8px 6px", textAlign: "right" }}>{fmt(subTotals.prevAmt)}</td>
              <td></td>
              <td style={{ padding: "8px 6px", textAlign: "right" }}>{fmt(subTotals.toDateAmt)}</td>
              <td style={{ padding: "8px 6px", textAlign: "right", color: "#fbbf24" }}>{fmt(subTotals.thisClaim)}</td>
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

      {/* Company header */}
      <div style={{ background: "#002060", color: "#fff", textAlign: "center", padding: "12px 16px", borderRadius: "8px 8px 0 0" }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>POWERQ MAX ENGINEERING PTE LTD</div>
        <div style={{ fontSize: 11, color: "#cbd5e1", marginTop: 2 }}>
          10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787
        </div>
        <div style={{ fontSize: 10, color: "#b0c8f0", marginTop: 2 }}>
          Tel: +65 9860 4001 &nbsp;|&nbsp; Email: powerqmaxengineering@gmail.com
        </div>
        <div style={{ fontSize: 10, color: "#b0c8f0", marginTop: 1 }}>
          UEN: 202649167W &nbsp;|&nbsp; BCA Registered Contractor
        </div>
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 8, letterSpacing: 1 }}>PROGRESS CLAIM</div>
      </div>

      {/* Info block */}
      <div style={{ ...T.card, borderRadius: "0 0 8px 8px", padding: 14, marginBottom: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 16, fontSize: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "110px 1fr", rowGap: 6 }}>
            <span style={{ color: "#94a3b8", fontWeight: 600 }}>Client</span>
            <span style={{ color: "#fff", fontWeight: 600 }}>{project.clientName || "—"}</span>
            <span style={{ color: "#94a3b8", fontWeight: 600 }}>Address</span>
            <span>{addrLine || "—"}</span>
            <span style={{ color: "#94a3b8", fontWeight: 600 }}>Tel / Email</span>
            <span>{telEmail || "—"}</span>
            <span style={{ color: "#94a3b8", fontWeight: 600 }}>Attention</span>
            <span>{attnLine || "—"}</span>
            <span style={{ color: "#94a3b8", fontWeight: 600 }}>Project</span>
            <span style={{ color: "#38bdf8", fontWeight: 600 }}>{project.projectName || "—"}</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "120px 1fr", rowGap: 6 }}>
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
      <div style={{ ...T.card, marginBottom: 16 }}>
        <div style={{ background: "#002060", color: "#fff", padding: "7px 14px", fontSize: 12, fontWeight: 700 }}>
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
            <tr style={{ background: "#002060", color: "#fff", fontWeight: 800, fontSize: 13 }}>
              <td colSpan={4} style={{ padding: "10px 10px" }}>AMOUNT DUE THIS CLAIM (S$)</td>
              <td style={{ padding: "10px 10px", textAlign: "right", color: "#fbbf24" }}>{fmt(amountDue)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Payment & SOP Act & Signatures */}
      <div style={{ ...T.card, padding: 16 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#93c5fd", marginBottom: 6 }}>Payment</div>
        <div style={{ fontSize: 11, color: "#cbd5e1", marginBottom: 8 }}>
          Payment Terms: <b>{claim.paymentTermsDays || 30} days</b> &nbsp;|&nbsp;
          Bank: <b>{claim.bankName || "—"}</b> &nbsp;|&nbsp;
          Account No.: <b>{claim.accountNo || "—"}</b> &nbsp;|&nbsp;
          PayNow (UEN): <b>{claim.paynowUen || "202649167W"}</b>
        </div>
        <div style={{ fontSize: 11, color: "#94a3b8", fontStyle: "italic", marginBottom: 16 }}>
          This is a payment claim made under the Building and Construction Industry Security of Payment Act 2004.
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          <div style={{ border: "1px solid #334155", borderRadius: 6, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", marginBottom: 8 }}>
              Submitted by: POWERQ MAX ENGINEERING PTE LTD
            </div>
            <div style={{ height: 68, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 4 }}>
              <div style={{ background: "#ffffff", borderRadius: "50%", padding: 3, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                <img
                  src={COMPANY_STAMP_BASE64}
                  alt="PowerQ Max Company Stamp"
                  style={{ width: 60, height: 60, objectFit: "contain", display: "block" }}
                />
              </div>
            </div>
            <div style={{ borderBottom: "1px solid #475569", marginBottom: 4 }} />
            <div style={{ fontSize: 10, color: "#64748b", marginBottom: 8 }}>Signature / Company Stamp</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              Name: {claim.signatoryName || "_________________________"} &nbsp;&nbsp; Date: {claim.claimDate || "_____________"}
            </div>
          </div>
          <div style={{ border: "1px solid #334155", borderRadius: 6, padding: 12 }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: "#93c5fd", marginBottom: 8 }}>
              Agreed & Confirmed by:
            </div>
            <div style={{ height: 68, marginBottom: 4 }} />
            <div style={{ borderBottom: "1px solid #475569", marginBottom: 4 }} />
            <div style={{ fontSize: 10, color: "#64748b", marginBottom: 8 }}>Signature / Company Stamp</div>
            <div style={{ fontSize: 11, color: "#94a3b8" }}>
              Name: ___________________ &nbsp;&nbsp; Company: {project.clientName || "_____________"} &nbsp;&nbsp; Date: _____________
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
