import React, { useState, useEffect } from "react";
import axios from "axios";
import { API, fmt, fmtDate, today, T, Badge, Alert } from "./boqUtils";
import { COMPANY_STAMP_BASE64 } from "../../assets/invoiceLogos";
import { FaSyncAlt, FaPaperPlane, FaCheckCircle, FaBan, FaSave } from "react-icons/fa";
import { Eye, Send, Trash2, CheckCircle, Ban, FileText } from "lucide-react";
import { ActionGroup, ActionBtn } from "../ActionMenu";

const pct = (qty, contractQty) =>
  contractQty > 0 ? ((qty / contractQty) * 100).toFixed(1) + "%" : "0%";

const TH = ({ children, right, center }) => (
  <th style={{ ...T.th, fontSize: 10, padding: "7px 8px", textAlign: right ? "right" : center ? "center" : "left" }}>{children}</th>
);

const TD = ({ children, right, center, bold, color, colSpan }) => (
  <td colSpan={colSpan} style={{ ...T.td, fontSize: 11, padding: "6px 8px",
    textAlign: right ? "right" : center ? "center" : "left",
    fontWeight: bold ? 700 : 400, color: color || "inherit" }}>{children}</td>
);

const ProgressClaimList = ({ project, onViewSummary }) => {
  const [claims, setClaims]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr]         = useState("");
  const [ok, setOk]           = useState("");
  const [editClaim, setEditClaim] = useState(null);
  const [sections, setSections]   = useState([]);
  const [variations, setVariations] = useState([]);
  const [saving, setSaving]   = useState(false);
  const [rejectModal, setRejectModal] = useState(null);
  const [rejectReason, setRejectReason] = useState("");

  const user  = JSON.parse(localStorage.getItem("user") || "{}");
  const actor = user.full_name || user.name || "Manager";

  useEffect(() => { load(); }, [project.id]);

  const load = async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/api/boq/projects/${project.id}/claims`);
      setClaims(r.data || []);
    } catch { setErr("Failed to load claims"); }
    finally { setLoading(false); }
  };

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else       { setOk(msg);  setTimeout(() => setOk(""),  3000); }
  };

  const openEdit = async (cid) => {
    try {
      const [cr, sr, vr] = await Promise.all([
        axios.get(`${API}/api/boq/claims/${cid}`),
        axios.get(`${API}/api/boq/projects/${project.id}/sections`),
        axios.get(`${API}/api/boq/projects/${project.id}/variations`),
      ]);
      setEditClaim(cr.data);
      setSections(sr.data || []);
      setVariations(vr.data || []);
    } catch { notify("Failed to load claim", true); }
  };

  const saveClaim = async () => {
    setSaving(true);
    try {
      const r = await axios.put(`${API}/api/boq/claims/${editClaim.id}`, {
        claimDate: editClaim.claimDate,
        periodFrom: editClaim.periodFrom,
        periodTo: editClaim.periodTo,
        retentionPct: editClaim.retentionPct,
        gstPct: editClaim.gstPct,
        notes: editClaim.notes,
        claimItems: editClaim.claimItems.map(i => ({ id: i.id, currentQty: i.currentQty })),
      });
      setEditClaim(r.data.claim);
      notify("Claim saved"); load();
    } catch (ex) { notify(ex.response?.data?.error || "Save failed", true); }
    finally { setSaving(false); }
  };

  const submit = async (cid) => {
    try {
      await axios.post(`${API}/api/boq/claims/${cid}/submit`, { actor });
      notify("Submitted"); load();
      if (editClaim?.id === cid) setEditClaim(null);
    } catch (ex) { notify(ex.response?.data?.error || "Submit failed", true); }
  };

  const approve = async (cid) => {
    if (!window.confirm("Approve this claim?")) return;
    try {
      await axios.post(`${API}/api/boq/claims/${cid}/approve`, { approvedBy: actor });
      notify("Approved"); load();
      if (editClaim?.id === cid) setEditClaim(null);
    } catch (ex) { notify(ex.response?.data?.error || "Approve failed", true); }
  };

  const confirmReject = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API}/api/boq/claims/${rejectModal}/reject`, { approvedBy: actor, rejectionReason: rejectReason });
      notify("Rejected"); setRejectModal(null); load();
      if (editClaim?.id === rejectModal) setEditClaim(null);
    } catch (ex) { notify(ex.response?.data?.error || "Reject failed", true); }
  };

  const deleteClaim = async (cid) => {
    if (!window.confirm("Delete this draft claim?")) return;
    try {
      await axios.delete(`${API}/api/boq/claims/${cid}`);
      notify("Deleted"); load();
    } catch (ex) { notify(ex.response?.data?.error || "Delete failed", true); }
  };

  // itemId here is the claim item id (pc_items.id), NOT the boq item id
  const updateItemQty = (claimItemId, val) => {
    setEditClaim(prev => ({
      ...prev,
      claimItems: prev.claimItems.map(i => {
        if (i.id !== claimItemId) return i;
        const currentQty = parseFloat(val) || 0;
        const cumQty = (i.prevQty || 0) + currentQty;
        return {
          ...i, currentQty,
          cumulativeQty: cumQty,
          balanceQty: (i.contractQty || 0) - cumQty,
          completionPct: i.contractQty ? (cumQty / i.contractQty * 100) : 0,
          currentAmount: currentQty * (i.rate || 0),
          cumulativeAmount: cumQty * (i.rate || 0),
          prevAmount: (i.prevQty || 0) * (i.rate || 0),
        };
      }),
    }));
  };

  // ── Claim Editor ─────────────────────────────────────────────────────────
  if (editClaim) {
    const items = editClaim.claimItems || [];
    const ciMap = {};
    items.forEach(i => { ciMap[i.boqItemId] = i; });

    // Section A totals
    const secAItems = sections.flatMap(s => s.items || []);
    const contractSumA = secAItems.reduce((a, i) => a + (i.amount || 0), 0);
    const prevCumA     = secAItems.reduce((a, i) => a + ((ciMap[i.id]?.prevAmount) || 0), 0);
    const cumToDateA   = secAItems.reduce((a, i) => a + ((ciMap[i.id]?.cumulativeAmount) || 0), 0);
    const thisClaimA   = secAItems.reduce((a, i) => a + ((ciMap[i.id]?.currentAmount) || 0), 0);

    // Section B (VOs)
    const approvedVOs  = variations.filter(v => v.approvalStatus === "approved");
    const contractSumB = approvedVOs.reduce((a, v) => a + (v.addAmount || 0) - (v.omitAmount || 0), 0);

    // Claim Summary
    const grossValue   = thisClaimA;
    const retPct       = editClaim.retentionPct || 0;
    const retLimitPct  = editClaim.retentionLimitPct || 0;
    const retLimit     = contractSumA * retLimitPct / 100;
    const retRaw       = grossValue * retPct / 100;
    const retention    = retLimit > 0 ? Math.min(retRaw, retLimit) : retRaw;
    const netValue     = grossValue - retention;
    const gstAmt       = editClaim.gstRegistered !== false ? netValue * (editClaim.gstPct || 0) / 100 : 0;
    const amountDue    = netValue + gstAmt;

    const canEdit = editClaim.status === "draft" || editClaim.status === "rejected";

    return (
      <div>
        {/* Toolbar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "#fff" }}>
              Monthly Claim — {editClaim.claimNumber}
            </div>
            <div style={{ fontSize: 12, color: "#94a3b8" }}>
              {project.projectName} · <Badge status={editClaim.status} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={T.btn("#334155")} onClick={() => setEditClaim(null)}>← Back</button>
            {canEdit && <button style={T.btn("#2563eb")} onClick={saveClaim} disabled={saving}><FaSave /> {saving ? "Saving..." : "Save"}</button>}
            {canEdit && <button style={T.btn("#0891b2")} onClick={() => submit(editClaim.id)}><FaPaperPlane /> Submit</button>}
            {(editClaim.status === "draft" || editClaim.status === "submitted") && (
              <>
                <button style={T.btn("#10b981")} onClick={() => approve(editClaim.id)}><FaCheckCircle /> Approve</button>
                <button style={T.btn("#dc2626")} onClick={() => { setRejectModal(editClaim.id); setRejectReason(""); }}><FaBan /> Reject</button>
              </>
            )}
            {editClaim.status === "approved" && (
              <button style={T.btn("#7c3aed")} onClick={() => onViewSummary(editClaim)}>Payment Summary / PDF</button>
            )}
          </div>
        </div>

        <Alert msg={err} type="error" />
        <Alert msg={ok}  type="success" />

        {/* Company header */}
        <div style={{ background: "#002060", color: "#fff", textAlign: "center", padding: "8px 16px", borderRadius: "6px 6px 0 0" }}>
          <div style={{ fontSize: 14, fontWeight: 800 }}>POWERQ MAX ENGINEERING PTE LTD</div>
          <div style={{ fontSize: 10, color: "#b0c8f0" }}>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | Tel: +65 9860 4001 | UEN: 202649167W | BCA Registered Contractor</div>
        </div>
        <div style={{ background: "#eef2fa", textAlign: "center", padding: "4px 8px", fontSize: 11, color: "#333", borderBottom: "2px solid #002060", marginBottom: 12 }}>
          PROGRESS CLAIM
        </div>

        {/* Claim info row */}
        <div style={{ display: "flex", gap: 12, marginBottom: 12 }}>
          <div style={{ flex: "0 0 55%", ...T.card, padding: "10px 14px", fontSize: 11 }}>
            <div><b>Client:</b> {project.clientName}</div>
            <div><b>Address:</b> {project.clientAddress}</div>
            <div><b>Tel/Email:</b> {project.clientTel} {project.clientEmail}</div>
            <div><b>Attention:</b> {project.clientAttn}</div>
          </div>
          <div style={{ flex: 1, ...T.card, padding: "10px 14px", fontSize: 11 }}>
            {[
              ["Claim Ref", editClaim.claimReference || editClaim.claimNumber],
              ["Claim Date", fmtDate(editClaim.claimDate)],
              ["Period", `${fmtDate(editClaim.periodFrom)} – ${fmtDate(editClaim.periodTo)}`],
              ["Quotation / PO", editClaim.approvedQuotationRef || editClaim.poLoaNo || "-"],
              ["Project", project.projectName],
            ].map(([k, v]) => (
              <div key={k} style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px solid #334155", padding: "2px 0" }}>
                <span style={{ color: "#94a3b8", fontWeight: 600 }}>{k}:</span>
                <span>{v || "-"}</span>
              </div>
            ))}
          </div>
        </div>

        {/* SECTION A — CONTRACT WORKS */}
        <div style={{ background: "#002060", color: "#fff", padding: "5px 12px", fontWeight: 700, fontSize: 12, marginBottom: 0 }}>
          A &nbsp; CONTRACT WORKS (as per approved quotation)
        </div>
        <div style={{ ...T.card, overflowX: "auto", marginBottom: 0, borderRadius: "0 0 0 0" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "#111827" }}>
                <TH>Item</TH>
                <TH>Description</TH>
                <TH center>Unit</TH>
                <TH right>Qty</TH>
                <TH right>Rate (S$)</TH>
                <TH right>Contract Amt (S$)</TH>
                <TH center>Prev Cum %</TH>
                <TH right>Prev Cum Amt (S$)</TH>
                <TH center>Cum To Date %</TH>
                <TH right>Cum To Date Amt (S$)</TH>
                <TH right>This Claim (S$)</TH>
              </tr>
            </thead>
            <tbody>
              {sections.map(sec => (
                <React.Fragment key={sec.id}>
                  <tr>
                    <td colSpan={11} style={{ background: "#1e3a5f", color: "#93c5fd", fontWeight: 700, padding: "5px 10px", fontSize: 11 }}>
                      {sec.title}
                    </td>
                  </tr>
                  {(sec.items || []).map((item, idx) => {
                    // ciMap is keyed by boqItemId — ci is the claim item (pc_items row)
                    const ci = ciMap[item.id] || {};
                    const prevPct = pct(ci.prevQty || 0, item.contractQty);
                    const cumPct  = pct(ci.cumulativeQty || 0, item.contractQty);
                    const thisAmt = ci.currentAmount || 0;
                    return (
                      <tr key={item.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                        <TD color="#94a3b8">{item.itemNumber}</TD>
                        <TD>{item.description}</TD>
                        <TD center color="#94a3b8">{item.unit}</TD>
                        <TD right>{item.contractQty}</TD>
                        <TD right>${(item.rate || 0).toFixed(2)}</TD>
                        <TD right>${(item.amount || 0).toFixed(2)}</TD>
                        <TD center color="#94a3b8">{prevPct}</TD>
                        <TD right color="#94a3b8">${(ci.prevAmount || 0).toFixed(2)}</TD>
                        <TD center color="#38bdf8">{cumPct}</TD>
                        <TD right color="#38bdf8">${(ci.cumulativeAmount || 0).toFixed(2)}</TD>
                        <TD right>
                          {canEdit && ci.id ? (
                            <input
                              type="number" min="0"
                              style={{ ...T.input, width: 90, textAlign: "right", padding: "3px 6px" }}
                              value={ci.currentQty ?? ""}
                              onChange={e => updateItemQty(ci.id, e.target.value)}
                            />
                          ) : (
                            <span style={{ color: thisAmt > 0 ? "#10b981" : "#94a3b8", fontWeight: 700 }}>
                              ${thisAmt.toFixed(2)}
                            </span>
                          )}
                        </TD>
                      </tr>
                    );
                  })}
                </React.Fragment>
              ))}
              {/* Subtotal A */}
              <tr style={{ background: "#1e293b", borderTop: "2px solid #334155" }}>
                <td colSpan={5} style={{ padding: "7px 10px", fontWeight: 700, color: "#fff", fontSize: 11 }}>SUBTOTAL A — CONTRACT WORKS</td>
                <TD right bold>${contractSumA.toFixed(2)}</TD>
                <TD center>—</TD>
                <TD right bold color="#94a3b8">${prevCumA.toFixed(2)}</TD>
                <TD center>—</TD>
                <TD right bold color="#38bdf8">${cumToDateA.toFixed(2)}</TD>
                <TD right bold color="#10b981">${thisClaimA.toFixed(2)}</TD>
              </tr>
            </tbody>
          </table>
        </div>

        {/* SECTION B — VARIATION ORDERS */}
        <div style={{ background: "#1a3a6e", color: "#fff", padding: "5px 12px", fontWeight: 700, fontSize: 12, marginTop: 12, marginBottom: 0 }}>
          B &nbsp; APPROVED VARIATION ORDERS
        </div>
        <div style={{ ...T.card, overflowX: "auto", marginBottom: 12, borderRadius: "0 0 8px 8px" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "#111827" }}>
                <TH>VO Ref</TH>
                <TH>Description</TH>
                <TH center>Unit</TH>
                <TH right>Qty</TH>
                <TH right>Rate (S$)</TH>
                <TH right>Contract Amt (S$)</TH>
                <TH center>Prev Cum %</TH>
                <TH right>Prev Cum Amt (S$)</TH>
                <TH center>Cum To Date %</TH>
                <TH right>Cum To Date Amt (S$)</TH>
                <TH right>This Claim (S$)</TH>
              </tr>
            </thead>
            <tbody>
              {approvedVOs.length === 0 ? (
                <tr><td colSpan={11} style={{ ...T.td, textAlign: "center", color: "#475569", padding: 16 }}>No approved variation orders</td></tr>
              ) : approvedVOs.map((v, idx) => (
                <tr key={v.id} style={{ background: idx % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                  <TD color="#f59e0b">{v.voNumber}</TD>
                  <TD>{v.addDescription || v.omitDescription || "-"}</TD>
                  <TD center>LOT</TD>
                  <TD right>{v.addQty || 1}</TD>
                  <TD right>${(v.addRate || 0).toFixed(2)}</TD>
                  <TD right>${((v.addAmount || 0) - (v.omitAmount || 0)).toFixed(2)}</TD>
                  <TD center color="#94a3b8">0%</TD>
                  <TD right color="#94a3b8">$0.00</TD>
                  <TD center color="#38bdf8">0%</TD>
                  <TD right color="#38bdf8">$0.00</TD>
                  <TD right color="#94a3b8">$0.00</TD>
                </tr>
              ))}
              <tr style={{ background: "#1e293b", borderTop: "2px solid #334155" }}>
                <td colSpan={5} style={{ padding: "7px 10px", fontWeight: 700, color: "#fff", fontSize: 11 }}>SUBTOTAL B — VARIATION ORDERS</td>
                <TD right bold>${contractSumB.toFixed(2)}</TD>
                <TD center>—</TD>
                <TD right bold color="#94a3b8">$0.00</TD>
                <TD center>—</TD>
                <TD right bold color="#38bdf8">$0.00</TD>
                <TD right bold color="#94a3b8">$0.00</TD>
              </tr>
            </tbody>
          </table>
        </div>

        {/* CLAIM SUMMARY */}
        <div style={{ background: "#002060", color: "#fff", padding: "5px 12px", fontWeight: 700, fontSize: 12, marginBottom: 0 }}>
          CLAIM SUMMARY
        </div>
        <div style={{ ...T.card, padding: 0, marginBottom: 16, borderRadius: "0 0 8px 8px", overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "#111827" }}>
                <TH></TH>
                <TH right>Contract (S$)</TH>
                <TH right>Previous (S$)</TH>
                <TH right>To Date (S$)</TH>
                <TH right>This Claim (S$)</TH>
              </tr>
            </thead>
            <tbody>
              <tr>
                <TD>Contract works (A)</TD>
                <TD right>${contractSumA.toFixed(2)}</TD>
                <TD right color="#94a3b8">${prevCumA.toFixed(2)}</TD>
                <TD right color="#38bdf8">${cumToDateA.toFixed(2)}</TD>
                <TD right bold color="#10b981">${thisClaimA.toFixed(2)}</TD>
              </tr>
              <tr>
                <TD>Variation orders (B)</TD>
                <TD right>${contractSumB.toFixed(2)}</TD>
                <TD right color="#94a3b8">$0.00</TD>
                <TD right color="#38bdf8">$0.00</TD>
                <TD right bold color="#94a3b8">$0.00</TD>
              </tr>
              <tr style={{ background: "#1e293b" }}>
                <TD bold>Gross value of work done (A + B)</TD>
                <TD right bold>${(contractSumA + contractSumB).toFixed(2)}</TD>
                <TD right bold color="#94a3b8">${prevCumA.toFixed(2)}</TD>
                <TD right bold color="#38bdf8">${cumToDateA.toFixed(2)}</TD>
                <TD right bold color="#10b981">${grossValue.toFixed(2)}</TD>
              </tr>
              <tr>
                <TD color="#f59e0b">Less retention ({retPct}%, limit {retLimitPct}% of contract sum)</TD>
                <TD></TD>
                <TD></TD>
                <TD></TD>
                <TD right color="#f59e0b">({fmt(retention)})</TD>
              </tr>
              <tr style={{ background: "#1e293b" }}>
                <TD bold>Net value of work done</TD>
                <TD></TD>
                <TD></TD>
                <TD></TD>
                <TD right bold color="#38bdf8">${netValue.toFixed(2)}</TD>
              </tr>
              <tr>
                <TD color="#94a3b8">
                  {editClaim.gstRegistered !== false
                    ? `GST @ ${editClaim.gstPct || 9}%`
                    : "GST — not applicable (not GST registered)"}
                </TD>
                <TD></TD><TD></TD><TD></TD>
                <TD right color="#94a3b8">{editClaim.gstRegistered !== false ? `$${gstAmt.toFixed(2)}` : "-"}</TD>
              </tr>
              <tr style={{ background: "#002060" }}>
                <td colSpan={4} style={{ padding: "8px 10px", color: "#fff", fontWeight: 800, fontSize: 13 }}>AMOUNT DUE THIS CLAIM (S$)</td>
                <td style={{ padding: "8px 10px", textAlign: "right", color: "#fbbf24", fontWeight: 800, fontSize: 14 }}>${amountDue.toFixed(2)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* SOP Act footer + signatures */}
        <div style={{ ...T.card, padding: 16, marginBottom: 16 }}>
          <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 12, fontStyle: "italic" }}>
            <b style={{ color: "#e2e8f0" }}>Payment:</b> This is a payment claim made under the Building and Construction Industry Security of Payment Act 2004.
          </div>
          <div style={{ display: "flex", gap: 16 }}>
            {["Submitted by: POWERQ MAX ENGINEERING PTE LTD", "Agreed & Confirmed by:"].map(title => (
              <div key={title} style={{ flex: 1, border: "1px solid #334155", borderRadius: 6, padding: "12px 14px" }}>
                {title.includes("POWERQ") ? (
                  <div style={{ background: "#ffffff", color: "#000000", padding: "8px 10px", borderRadius: 6 }}>
                    <div style={{ fontWeight: 700, fontSize: 11.5, marginBottom: 4 }}>For PowerQ Max Engineering Pte Ltd</div>
                    <div style={{ width: 195, height: 66, display: "flex", alignItems: "center", justifyContent: "center", margin: "2px 0 4px 0" }}>
                      <img
                        src={COMPANY_STAMP_BASE64}
                        alt="PowerQ Max Company Stamp"
                        style={{ width: 64, height: 64, objectFit: "contain", mixBlendMode: "multiply", display: "block" }}
                      />
                    </div>
                    <div style={{ fontSize: 10, color: "#666666" }}>
                      This is a computer-generated document. No signature is required.
                    </div>
                  </div>
                ) : (
                  <>
                    <div style={{ fontWeight: 700, color: "#93c5fd", fontSize: 11, marginBottom: 8 }}>{title}</div>
                    <div style={{ height: 68, display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 4 }} />
                    <div style={{ borderBottom: "1px solid #475569", marginBottom: 4 }} />
                    <div style={{ fontSize: 10, color: "#64748b" }}>Signature / Company Stamp</div>
                    <div style={{ marginTop: 8, fontSize: 11, color: "#94a3b8" }}>
                      Name: _________________ &nbsp; Date: _________________
                    </div>
                  </>
                )}
                {title.includes("POWERQ") && editClaim.signatoryName && (
                  <div style={{ fontSize: 11, color: "#e2e8f0", marginTop: 8 }}>
                    {editClaim.signatoryName} — {editClaim.signatoryDesignation}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Reject modal */}
        {rejectModal && (
          <div style={T.overlay}>
            <div style={{ ...T.modal, maxWidth: 420 }}>
              <h3 style={{ margin: "0 0 16px", color: "#f87171" }}>Reject Claim</h3>
              <form onSubmit={confirmReject}>
                <label style={T.label}>Reason *</label>
                <textarea required rows={3} style={{ ...T.input, resize: "vertical", marginBottom: 16 }}
                  value={rejectReason} onChange={e => setRejectReason(e.target.value)} />
                <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                  <button type="button" onClick={() => setRejectModal(null)} style={T.btn("#334155")}>Cancel</button>
                  <button type="submit" style={T.btn("#dc2626")}>Confirm Reject</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── Claims list ───────────────────────────────────────────────────────────
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#fff" }}>Monthly Claims</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>{project.projectName}</div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={T.btn("#334155")} onClick={load}><FaSyncAlt /></button>
        </div>
      </div>

      <Alert msg={err} type="error" />
      <Alert msg={ok}  type="success" />

      <div style={{ fontSize: 12, color: "#64748b", marginBottom: 12 }}>
        Create claims from the <b style={{ color: "#93c5fd" }}>Setup</b> tab. Open a claim below to enter progress quantities.
      </div>

      <div style={T.card}>
        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>Loading...</div>
        ) : claims.length === 0 ? (
          <div style={{ padding: 40, textAlign: "center", color: "#94a3b8" }}>No claims yet. Go to Setup tab to create a new claim.</div>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                {["Claim #", "Claim Ref", "Date", "This Claim", "Cumulative", "Retention", "GST", "Payable", "Status", "Actions"].map(h => (
                  <th key={h} style={T.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {claims.map(c => (
                <tr key={c.id}>
                  <td style={T.td}><span style={{ color: "#38bdf8", fontWeight: 600 }}>{c.claimNumber}</span></td>
                  <td style={{ ...T.td, color: "#94a3b8", fontSize: 11 }}>{c.claimReference || "-"}</td>
                  <td style={T.td}>{fmtDate(c.claimDate)}</td>
                  <td style={{ ...T.td, fontWeight: 700 }}>{fmt(c.currentClaimAmount)}</td>
                  <td style={T.td}>{fmt(c.cumulativeClaimAmount)}</td>
                  <td style={{ ...T.td, color: "#f59e0b" }}>{fmt(c.retentionAmount)}</td>
                  <td style={{ ...T.td, color: "#38bdf8" }}>{fmt(c.gstAmount)}</td>
                  <td style={{ ...T.td, fontWeight: 700, color: "#10b981" }}>{fmt(c.finalPayable)}</td>
                  <td style={T.td}><Badge status={c.status} /></td>
                  <td style={T.td}>
                    <ActionGroup>
                      <ActionBtn variant="view" onClick={() => openEdit(c.id)} title="Open Claim"><Eye size={15} /></ActionBtn>
                      {(c.status === "draft" || c.status === "rejected") && (
                        <>
                          <ActionBtn variant="edit" onClick={() => submit(c.id)} title="Submit"><Send size={15} /></ActionBtn>
                          <ActionBtn variant="delete" onClick={() => deleteClaim(c.id)} title="Delete"><Trash2 size={15} /></ActionBtn>
                        </>
                      )}
                      {(c.status === "draft" || c.status === "submitted") && (
                        <>
                          <ActionBtn variant="approve" onClick={() => approve(c.id)} title="Approve"><CheckCircle size={15} /></ActionBtn>
                          <ActionBtn variant="reject" onClick={() => { setRejectModal(c.id); setRejectReason(""); }} title="Reject"><Ban size={15} /></ActionBtn>
                        </>
                      )}
                      {c.status === "approved" && (
                        <ActionBtn variant="invoice" onClick={() => onViewSummary(c)} title="Payment Summary"><FileText size={15} /></ActionBtn>
                      )}
                    </ActionGroup>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {rejectModal && (
        <div style={T.overlay}>
          <div style={{ ...T.modal, maxWidth: 420 }}>
            <h3 style={{ margin: "0 0 16px", color: "#f87171" }}>Reject Claim</h3>
            <form onSubmit={confirmReject}>
              <label style={T.label}>Reason *</label>
              <textarea required rows={3} style={{ ...T.input, resize: "vertical", marginBottom: 16 }}
                value={rejectReason} onChange={e => setRejectReason(e.target.value)} />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
                <button type="button" onClick={() => setRejectModal(null)} style={T.btn("#334155")}>Cancel</button>
                <button type="submit" style={T.btn("#dc2626")}>Confirm Reject</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProgressClaimList;
