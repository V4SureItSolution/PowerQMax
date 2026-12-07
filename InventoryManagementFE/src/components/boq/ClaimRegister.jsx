import React, { useState, useEffect } from "react";
import axios from "axios";
import { API, fmt, T, Alert, calcContractWorksSum, filterRegisterRowsForClaim } from "./boqUtils";
import { FaSave, FaSyncAlt, FaFilePdf, FaEye, FaPrint, FaPlus } from "react-icons/fa";

const TH = ({ children, w }) => (
  <th style={{ ...T.th, fontSize: 10, padding: "8px 6px", whiteSpace: "nowrap", width: w }}>{children}</th>
);

const TD = ({ children, right, bold, color }) => (
  <td style={{ ...T.td, fontSize: 11, padding: "6px 6px", textAlign: right ? "right" : "left",
    fontWeight: bold ? 700 : 400, color: color || "inherit" }}>{children}</td>
);

const ClaimRegister = ({ project, claim, onExportPDF, onPrintClaim, onViewClaim, exporting }) => {
  const [rows, setRows]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(null);
  const [adding, setAdding]   = useState(false);
  const [err, setErr]         = useState("");
  const [ok, setOk]           = useState("");

  useEffect(() => { load(); }, [project.id, claim?.id, claim?.startMonth, claim?.durationMonths]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = async () => {
    setLoading(true);
    try {
      const qs = claim?.id ? `?claim_id=${claim.id}` : "";
      const r = await axios.get(`${API}/api/boq/projects/${project.id}/register${qs}`);
      setRows(filterRegisterRowsForClaim(r.data || [], claim));
    } catch { setErr("Failed to load register"); }
    finally { setLoading(false); }
  };

  const addRow = async () => {
    setAdding(true);
    try {
      const r = await axios.post(`${API}/api/boq/projects/${project.id}/register/rows`, {});
      if (r.data?.entry) {
        setRows(prev => [...prev, r.data.entry]);
        notify(`Row ${r.data.entry.rowNo} added`);
      } else {
        await load();
      }
    } catch (ex) { notify(ex.response?.data?.error || "Failed to add row", true); }
    finally { setAdding(false); }
  };

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else { setOk(msg); setTimeout(() => setOk(""), 3000); }
  };

  const updateRow = (idx, field, val) => {
    setRows(prev => {
      const next = [...prev];
      next[idx] = { ...next[idx], [field]: val };
      // Auto-calc outstanding
      const total = parseFloat(next[idx].totalClaimed) || 0;
      const paid  = parseFloat(next[idx].amountPaid)   || 0;
      next[idx].outstanding = (total - paid).toFixed(2);
      return next;
    });
  };

  const saveRow = async (row) => {
    setSaving(row.id);
    try {
      await axios.put(`${API}/api/boq/register/${row.id}`, row);
      notify("Saved");
    } catch (ex) { notify(ex.response?.data?.error || "Save failed", true); }
    finally { setSaving(null); }
  };

  const totals = rows.reduce((acc, r) => ({
    amountExclGst:   acc.amountExclGst   + (parseFloat(r.amountExclGst)   || 0),
    gstAmount:       acc.gstAmount       + (parseFloat(r.gstAmount)       || 0),
    totalClaimed:    acc.totalClaimed    + (parseFloat(r.totalClaimed)    || 0),
    amountCertified: acc.amountCertified + (parseFloat(r.amountCertified) || 0),
    amountPaid:      acc.amountPaid      + (parseFloat(r.amountPaid)      || 0),
    outstanding:     acc.outstanding     + (parseFloat(r.outstanding)     || 0),
  }), { amountExclGst: 0, gstAmount: 0, totalClaimed: 0, amountCertified: 0, amountPaid: 0, outstanding: 0 });

  const inp = (val, onChange, type = "text", width = 90) => (
    <input type={type} value={val ?? ""} onChange={e => onChange(e.target.value)}
      style={{ ...T.input, width, padding: "4px 6px", fontSize: 11, textAlign: type === "number" ? "right" : "left" }} />
  );

  const contractSum = project.originalContractSum || claim?.originalContractSum || calcContractWorksSum(claim);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>Page 5 of 5 — Claim Register</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>{project.projectName} — Monthly Claimed, Certified & Paid</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" style={T.btn("#334155")} onClick={load}><FaSyncAlt /></button>
          {claim && (
            <>
              <button type="button" style={T.btn("#334155")} onClick={() => onViewClaim?.(claim, rows)}>
                <FaEye /> View
              </button>
              <button type="button" style={T.btn("#7c3aed")} onClick={() => onPrintClaim?.(claim, rows)}>
                <FaPrint /> Print
              </button>
              <button type="button" style={T.btn("#dc2626")} onClick={() => onExportPDF?.(claim, rows)} disabled={exporting}>
                <FaFilePdf /> {exporting ? "Generating..." : "Export 5-Page PDF"}
              </button>
            </>
          )}
        </div>
      </div>

      <Alert msg={err} type="error" />
      <Alert msg={ok}  type="success" />

      {/* Register KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 14, marginBottom: 16 }}>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Contract Sum</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#f8fafc", marginTop: 4 }}>{fmt(contractSum)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Claimed</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#38bdf8", marginTop: 4 }}>{fmt(totals.totalClaimed)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Certified</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#a78bfa", marginTop: 4 }}>{fmt(totals.amountCertified)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Paid</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#34d399", marginTop: 4 }}>{fmt(totals.amountPaid)}</div>
        </div>
        <div style={{ ...T.card, padding: "14px 16px", border: "1px solid rgba(245,158,11,0.35)" }}>
          <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Outstanding</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: "#fbbf24", marginTop: 4 }}>{fmt(totals.outstanding)}</div>
        </div>
      </div>

      {/* Header strip matching Page 5 PDF */}
      <div style={{ ...T.card, overflow: "hidden" }}>
        <div style={{ background: "#1b365d", borderBottom: "1px solid #334155", padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#f8fafc" }}>MONTHLY CLAIM REGISTER — CLAIMED, CERTIFIED &amp; PAID</span>
          <button type="button" style={{ ...T.btn("#2563eb"), padding: "5px 12px", fontSize: 11.5 }} onClick={addRow} disabled={adding}>
            <FaPlus /> {adding ? "Adding..." : "Add Row"}
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr auto", gap: 12, padding: "10px 16px", background: "#0f172a", borderBottom: "1px solid #334155", fontSize: 12, color: "#94a3b8" }}>
          <div>Project: <b style={{ color: "#f8fafc" }}>{project.projectName}</b></div>
          <div>Client: <b style={{ color: "#f8fafc" }}>{project.clientName}</b></div>
          <div>Contract Sum (S$): <b style={{ color: "#34d399" }}>{fmt(contractSum)}</b></div>
        </div>

        <div style={{ overflowX: "auto" }}>
          {loading ? (
            <div style={{ padding: 48, textAlign: "center", color: "#94a3b8" }}>Loading register...</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
              <thead>
                <tr>
                  <TH w={30}>No.</TH>
                  <TH w={80}>Month</TH>
                  <TH w={110}>Claim Ref</TH>
                  <TH w={100}>Amount Claimed excl. GST (S$)</TH>
                  <TH w={80}>GST (S$)</TH>
                  <TH w={100}>Total Claimed (S$)</TH>
                  <TH w={110}>Amount Certified (S$)</TH>
                  <TH w={90}>Date Certified</TH>
                  <TH w={100}>Amount Paid (S$)</TH>
                  <TH w={90}>Date Paid</TH>
                  <TH w={100}>Outstanding (S$)</TH>
                  <TH w={120}>Remarks</TH>
                  <TH w={60}>Save</TH>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={row.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.015)" }}>
                    <TD>{row.rowNo}</TD>
                    <TD>{inp(row.monthLabel, v => updateRow(idx, "monthLabel", v), "text", 85)}</TD>
                    <TD>{inp(row.claimRef, v => updateRow(idx, "claimRef", v), "text", 100)}</TD>
                    <TD right>{inp(row.amountExclGst, v => updateRow(idx, "amountExclGst", v), "number", 90)}</TD>
                    <TD right>{inp(row.gstAmount, v => updateRow(idx, "gstAmount", v), "number", 75)}</TD>
                    <TD right>{inp(row.totalClaimed, v => updateRow(idx, "totalClaimed", v), "number", 90)}</TD>
                    <TD right>{inp(row.amountCertified, v => updateRow(idx, "amountCertified", v), "number", 100)}</TD>
                    <TD>{inp(row.dateCertified, v => updateRow(idx, "dateCertified", v), "date", 120)}</TD>
                    <TD right>{inp(row.amountPaid, v => updateRow(idx, "amountPaid", v), "number", 90)}</TD>
                    <TD>{inp(row.datePaid, v => updateRow(idx, "datePaid", v), "date", 120)}</TD>
                    <TD right bold color={(parseFloat(row.outstanding) || 0) > 0 ? "#fbbf24" : "#34d399"}>
                      {fmt(row.outstanding || 0)}
                    </TD>
                    <TD>{inp(row.remarks, v => updateRow(idx, "remarks", v), "text", 110)}</TD>
                    <TD>
                      <button type="button" style={T.btn("#2563eb")} onClick={() => saveRow(row)} disabled={saving === row.id}>
                        <FaSave /> {saving === row.id ? "..." : ""}
                      </button>
                    </TD>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#111827", borderTop: "1px solid #334155" }}>
                  <td colSpan={3} style={{ padding: "10px 8px", color: "#f8fafc", fontWeight: 700, fontSize: 12 }}>TOTAL</td>
                  <td style={{ padding: "10px 6px", textAlign: "right", color: "#f8fafc", fontWeight: 700 }}>{fmt(totals.amountExclGst)}</td>
                  <td style={{ padding: "10px 6px", textAlign: "right", color: "#f8fafc", fontWeight: 700 }}>{fmt(totals.gstAmount)}</td>
                  <td style={{ padding: "10px 6px", textAlign: "right", color: "#38bdf8", fontWeight: 800 }}>{fmt(totals.totalClaimed)}</td>
                  <td style={{ padding: "10px 6px", textAlign: "right", color: "#a78bfa", fontWeight: 700 }}>{fmt(totals.amountCertified)}</td>
                  <td style={{ padding: "10px 6px" }}></td>
                  <td style={{ padding: "10px 6px", textAlign: "right", color: "#34d399", fontWeight: 800 }}>{fmt(totals.amountPaid)}</td>
                  <td style={{ padding: "10px 6px" }}></td>
                  <td style={{ padding: "10px 6px", textAlign: "right", color: "#fbbf24", fontWeight: 800 }}>{fmt(totals.outstanding)}</td>
                  <td colSpan={2}></td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
      <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 8, fontStyle: "italic" }}>
        Months follow the project start month and duration on the Setup sheet. Enter each month's claim amount (from the Monthly Claim), then the certified and paid amounts as they come in.
      </div>
    </div>
  );
};

export default ClaimRegister;
