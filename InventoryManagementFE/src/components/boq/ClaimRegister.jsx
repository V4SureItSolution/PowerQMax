import React, { useState, useEffect } from "react";
import axios from "axios";
import { API, fmt, T, Alert, calcContractWorksSum } from "./boqUtils";
import { FaSave, FaSyncAlt, FaFilePdf, FaEye, FaPrint } from "react-icons/fa";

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
  const [err, setErr]         = useState("");
  const [ok, setOk]           = useState("");

  useEffect(() => { load(); }, [project.id]);

  const load = async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/api/boq/projects/${project.id}/register`);
      setRows(r.data || []);
    } catch { setErr("Failed to load register"); }
    finally { setLoading(false); }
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

      {/* Company header strip */}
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
        <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6 }}>MONTHLY CLAIM REGISTER — CLAIMED, CERTIFIED & PAID</div>
      </div>
      <div style={{ background: "#eef2fa", padding: "6px 16px", fontSize: 11, color: "#333", borderBottom: "2px solid #002060", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <span>Project: <b>{project.projectName}</b></span>
        <span>Client: <b>{project.clientName}</b></span>
        <span>Contract Sum (S$): <b>{fmt(contractSum)}</b></span>
      </div>

      <div style={{ ...T.card, borderRadius: "0 0 12px 12px", overflowX: "auto" }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>Loading...</div>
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
                <tr key={row.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                  <TD>{row.rowNo}</TD>
                  <TD><span style={{ color: "#94a3b8" }}>{row.monthLabel}</span></TD>
                  <TD>{inp(row.claimRef, v => updateRow(idx, "claimRef", v), "text", 100)}</TD>
                  <TD right>{inp(row.amountExclGst, v => updateRow(idx, "amountExclGst", v), "number", 90)}</TD>
                  <TD right>{inp(row.gstAmount, v => updateRow(idx, "gstAmount", v), "number", 75)}</TD>
                  <TD right>{inp(row.totalClaimed, v => updateRow(idx, "totalClaimed", v), "number", 90)}</TD>
                  <TD right>{inp(row.amountCertified, v => updateRow(idx, "amountCertified", v), "number", 100)}</TD>
                  <TD>{inp(row.dateCertified, v => updateRow(idx, "dateCertified", v), "date", 120)}</TD>
                  <TD right>{inp(row.amountPaid, v => updateRow(idx, "amountPaid", v), "number", 90)}</TD>
                  <TD>{inp(row.datePaid, v => updateRow(idx, "datePaid", v), "date", 120)}</TD>
                  <TD right bold color={(parseFloat(row.outstanding) || 0) > 0 ? "#f59e0b" : "#10b981"}>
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
              <tr style={{ background: "#002060" }}>
                <td colSpan={3} style={{ padding: "8px 10px", color: "#fff", fontWeight: 700, fontSize: 12 }}>TOTAL</td>
                <td style={{ padding: "8px 6px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.amountExclGst)}</td>
                <td style={{ padding: "8px 6px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.gstAmount)}</td>
                <td style={{ padding: "8px 6px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.totalClaimed)}</td>
                <td style={{ padding: "8px 6px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.amountCertified)}</td>
                <td colSpan={2} style={{ padding: "8px 6px", color: "#fff" }}></td>
                <td style={{ padding: "8px 6px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(totals.amountPaid)}</td>
                <td style={{ padding: "8px 6px" }}></td>
                <td style={{ padding: "8px 6px", textAlign: "right", color: "#fbbf24", fontWeight: 700 }}>{fmt(totals.outstanding)}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>
      <div style={{ fontSize: 10, color: "#94a3b8", marginTop: 8, fontStyle: "italic" }}>
        Displays the current month and any claimed months from your project start month. Enter or adjust each month's claim, certified, and paid amounts and click Save.
      </div>
    </div>
  );
};

export default ClaimRegister;
