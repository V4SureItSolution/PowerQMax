import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import Invoice from "./Invoice";
import PurchaseBills from "./PurchaseBills";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5001";

const fmt = (n) =>
  (parseFloat(n) || 0).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtD = (d) => {
  if (!d) return "-";
  try { return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); }
  catch { return d; }
};

const S = {
  page:  { padding: 24, backgroundColor: "#0f172a", minHeight: "100vh", color: "#e2e8f0", fontFamily: "Inter, system-ui, sans-serif" },
  card:  { backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: 10, overflow: "hidden" },
  th:    { padding: "8px 10px", backgroundColor: "#111827", color: "#94a3b8", fontSize: 10, fontWeight: 600, textTransform: "uppercase", borderBottom: "1px solid #334155", whiteSpace: "nowrap" },
  td:    { padding: "5px 10px", borderBottom: "1px solid #1e293b", color: "#e2e8f0", fontSize: 11 },
  input: { backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: 6, padding: "6px 10px", color: "#fff", fontSize: 13, outline: "none" },
  btn:   (bg) => ({ padding: "7px 16px", borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: "pointer", border: "none", backgroundColor: bg, color: "#fff" }),
  tab:   (a) => ({ padding: "7px 18px", borderRadius: 8, border: a ? "1px solid #3b82f6" : "1px solid #334155", backgroundColor: a ? "#2563eb" : "#1e293b", color: a ? "#fff" : "#94a3b8", cursor: "pointer", fontSize: 12, fontWeight: 600 }),
};

const TABS = ["Sales Register", "Purchase Register", "F5 Summary", "GST Invoices", "Purchase Bill"];

const GSTReturn = () => {
  const [tab, setTab]           = useState(0);
  const [periods, setPeriods]   = useState([]);
  const [period, setPeriod]     = useState("");
  const [gstRate, setGstRate]   = useState(9.0);
  const [editRate, setEditRate] = useState(false);
  const [rateInput, setRateInput] = useState("9");
  const [salesRows, setSalesRows]   = useState([]);
  const [purchRows, setPurchRows]   = useState([]);
  const [f5, setF5]             = useState(null);
  const [loading, setLoading]   = useState(false);
  const [err, setErr]           = useState("");
  const [ok, setOk]             = useState("");

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else       { setOk(msg);  setTimeout(() => setOk(""),  3000); }
  };

  // Load GST rate + periods on mount
  const loadPeriods = useCallback(() => {
    axios.get(`${API}/api/gst/periods`).then(r => {
      const list = r.data || [];
      setPeriods(list);
      setPeriod(prev => (prev && list.includes(prev) ? prev : (list[0] || "")));
    }).catch(() => notify("Failed to load periods", true));
  }, []);

  useEffect(() => {
    axios.get(`${API}/api/gst/rate`).then(r => {
      setGstRate(r.data.gstRate);
      setRateInput(String(r.data.gstRate));
    }).catch(() => {});
    loadPeriods();
  }, [loadPeriods]);

  const loadData = useCallback(async () => {
    if (!period) return;
    setLoading(true);
    try {
      const [sr, pr, f5r] = await Promise.all([
        axios.get(`${API}/api/gst/sales-register?period=${encodeURIComponent(period)}`),
        axios.get(`${API}/api/gst/purchase-register?period=${encodeURIComponent(period)}`),
        axios.get(`${API}/api/gst/f5-summary?period=${encodeURIComponent(period)}`),
      ]);
      setSalesRows(sr.data.rows || []);
      setPurchRows(pr.data.rows || []);
      setF5(f5r.data);
    } catch { notify("Failed to load data", true); }
    finally { setLoading(false); }
  }, [period]);

  useEffect(() => { loadData(); }, [loadData]);

  const saveRate = async () => {
    try {
      await axios.put(`${API}/api/gst/rate`, { gstRate: parseFloat(rateInput) });
      setGstRate(parseFloat(rateInput));
      setEditRate(false);
      notify("GST rate updated");
      loadData();
    } catch { notify("Failed to update rate", true); }
  };

  // Totals
  const salesTotals = salesRows.reduce((a, r) => ({
    excl: a.excl + (r.amountExclGst || 0),
    gst:  a.gst  + (r.gst || 0),
    total: a.total + (r.total || 0),
  }), { excl: 0, gst: 0, total: 0 });

  const purchTotals = purchRows.reduce((a, r) => ({
    excl:      a.excl      + (parseFloat(r.amountExclGst) || 0),
    gstPaid:   a.gstPaid   + (parseFloat(r.gstPaid)       || 0),
    claimable: a.claimable + (parseFloat(r.gstClaimable)  || 0),
    total:     a.total     + (parseFloat(r.total)         || 0),
  }), { excl: 0, gstPaid: 0, claimable: 0, total: 0 });

  const TH = ({ children, right, center }) => (
    <th style={{ ...S.th, textAlign: right ? "right" : center ? "center" : "left" }}>{children}</th>
  );
  const TD = ({ children, right, center, bold, color }) => (
    <td style={{ ...S.td, textAlign: right ? "right" : center ? "center" : "left", fontWeight: bold ? 700 : 400, color: color || "inherit" }}>{children}</td>
  );

  const CompanyHeader = ({ title }) => (
    <>
      <div style={{ background: "#002060", color: "#fff", textAlign: "center", padding: "10px 16px", borderRadius: "8px 8px 0 0" }}>
        <div style={{ fontSize: 15, fontWeight: 800 }}>POWERQ MAX ENGINEERING PTE LTD</div>
        <div style={{ fontSize: 10, color: "#b0c8f0", marginTop: 2 }}>
          10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 &nbsp;|&nbsp; Tel: +65 9860 4001 &nbsp;|&nbsp; Email: powerqmaxengineering@gmail.com
        </div>
        <div style={{ fontSize: 10, color: "#b0c8f0" }}>UEN: 202649167W &nbsp;|&nbsp; BCA Registered Contractor</div>
      </div>
      <div style={{ background: "#1a3a6e", color: "#fff", textAlign: "center", padding: "6px 16px", fontSize: 13, fontWeight: 700 }}>
        {title} — {period}
      </div>
      <div style={{ background: "#eef2fa", textAlign: "center", padding: "4px 8px", fontSize: 10, color: "#333", borderBottom: "2px solid #002060" }}>
        GST Rate: <b>{gstRate}%</b> &nbsp;|&nbsp; Enter credit notes as negative amounts.
      </div>
    </>
  );

  return (
    <div style={S.page}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, flexWrap: "wrap", gap: 12 }}>
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#fff" }}>GST Return</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>Sales Register · Purchase Register · F5 Summary · GST Invoices · Purchase Bill</div>
        </div>
        {/* GST Rate setting */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, background: "#1e293b", border: "1px solid #334155", borderRadius: 8, padding: "8px 14px" }}>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>GST Rate:</span>
          {editRate ? (
            <>
              <input value={rateInput} onChange={e => setRateInput(e.target.value)}
                style={{ ...S.input, width: 60, fontSize: 13 }} type="number" step="0.1" />
              <span style={{ fontSize: 12, color: "#94a3b8" }}>%</span>
              <button style={S.btn("#10b981")} onClick={saveRate}>Save</button>
              <button style={S.btn("#334155")} onClick={() => { setEditRate(false); setRateInput(String(gstRate)); }}>Cancel</button>
            </>
          ) : (
            <>
              <span style={{ fontSize: 16, fontWeight: 800, color: "#38bdf8" }}>{gstRate}%</span>
              <button style={S.btn("#334155")} onClick={() => setEditRate(true)}>Edit</button>
            </>
          )}
        </div>
      </div>

      {/* Alerts */}
      {err && <div style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)", color: "#f87171", padding: "10px 16px", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{err}</div>}
      {ok  && <div style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", padding: "10px 16px", borderRadius: 8, marginBottom: 12, fontSize: 13 }}>{ok}</div>}

      {/* Period selector */}
      {tab < 3 && (
        <div style={{ display: "flex", gap: 10, marginBottom: 16, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ fontSize: 12, color: "#94a3b8" }}>Period:</label>
          <select value={period} onChange={e => setPeriod(e.target.value)} style={{ ...S.input, width: 160 }}>
            <option value="">— Select —</option>
            {periods.map(p => <option key={p} value={p}>{p}</option>)}
          </select>
          <button style={S.btn("#334155")} onClick={() => { loadPeriods(); loadData(); }}>↻ Refresh</button>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display: "flex", gap: 6, marginBottom: 20, flexWrap: "wrap" }}>
        {TABS.map((t, i) => (
          <button key={t} style={S.tab(tab === i)} onClick={() => setTab(i)}>{t}</button>
        ))}
      </div>

      {tab === 3 ? (
        <div style={{ margin: "0 -24px -24px -24px" }}>
          <Invoice paidOnly={true} />
        </div>
      ) : tab === 4 ? (
        <div style={{ margin: "0 -24px -24px -24px" }}>
          <PurchaseBills />
        </div>
      ) : loading ? (
        <div style={{ ...S.card, padding: 40, textAlign: "center", color: "#94a3b8" }}>Loading...</div>
      ) : !period ? (
        <div style={{ ...S.card, padding: 40, textAlign: "center", color: "#94a3b8" }}>Select a period to view GST data.</div>
      ) : (
        <>
          {/* ── TAB 0: SALES REGISTER ── */}
          {tab === 0 && (
            <div style={S.card}>
              <CompanyHeader title="SALES INVOICES REGISTER (PAID INVOICES - OUTPUT TAX)" />
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <TH>No.</TH>
                      <TH>Invoice Date</TH>
                      <TH>Invoice No.</TH>
                      <TH>Customer</TH>
                      <TH>Project / PO</TH>
                      <TH center>Tax Code</TH>
                      <TH right>Amount Excl GST (S$)</TH>
                      <TH right>GST (S$)</TH>
                      <TH right>Total (S$)</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {salesRows.length === 0 ? (
                      <tr><td colSpan={9} style={{ ...S.td, textAlign: "center", color: "#475569", padding: 24 }}>No paid invoices found for this period.</td></tr>
                    ) : salesRows.map((r, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                        <TD color="#64748b">{i + 1}</TD>
                        <TD>{fmtD(r.invoiceDate)}</TD>
                        <TD color="#38bdf8">{r.invoiceNo}</TD>
                        <TD>{r.customer}</TD>
                        <TD color="#94a3b8">{r.project || "-"}</TD>
                        <TD center>
                          <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: 10, fontWeight: 700,
                            background: r.taxCode === "SR" ? "rgba(16,185,129,0.15)" : "rgba(100,116,139,0.15)",
                            color: r.taxCode === "SR" ? "#10b981" : "#94a3b8" }}>
                            {r.taxCode}
                          </span>
                        </TD>
                        <TD right>{fmt(r.amountExclGst)}</TD>
                        <TD right color={r.gst > 0 ? "#f59e0b" : "#475569"}>{fmt(r.gst)}</TD>
                        <TD right bold color="#38bdf8">{fmt(r.total)}</TD>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#002060" }}>
                      <td colSpan={6} style={{ padding: "8px 10px", color: "#fff", fontWeight: 700 }}>TOTAL</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(salesTotals.excl)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#fbbf24", fontWeight: 700 }}>{fmt(salesTotals.gst)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(salesTotals.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div style={{ padding: "8px 14px", fontSize: 10, color: "#475569", fontStyle: "italic" }}>
                Tax codes: SR standard-rated · ZR zero-rated · ES exempt · OS out-of-scope. Credit notes appear as negative amounts.
              </div>
            </div>
          )}

          {/* ── TAB 1: PURCHASE REGISTER ── */}
          {tab === 1 && (
            <div style={S.card}>
              <CompanyHeader title="PURCHASE BILLS REGISTER (INPUT TAX)" />
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <TH>No.</TH>
                      <TH>Bill Date</TH>
                      <TH>Bill No.</TH>
                      <TH>Supplier</TH>
                      <TH>Description</TH>
                      <TH center>Tax Code</TH>
                      <TH right>Amount Excl GST (S$)</TH>
                      <TH right>GST Paid (S$)</TH>
                      <TH right>GST Claimable (S$)</TH>
                      <TH right>Total (S$)</TH>
                    </tr>
                  </thead>
                  <tbody>
                    {purchRows.length === 0 ? (
                      <tr><td colSpan={10} style={{ ...S.td, textAlign: "center", color: "#475569", padding: 24 }}>No purchase bills found for this period.</td></tr>
                    ) : purchRows.map((r, i) => (
                      <tr key={i} style={{ background: i % 2 === 0 ? "transparent" : "rgba(255,255,255,0.02)" }}>
                        <TD color="#64748b">{r.rowNo}</TD>
                        <TD>{fmtD(r.billDate)}</TD>
                        <TD color="#38bdf8">{r.billNo}</TD>
                        <TD>{r.supplier}</TD>
                        <TD color="#94a3b8">{r.description}</TD>
                        <TD center>
                          <span style={{ padding: "2px 8px", borderRadius: 10, fontSize: 10, fontWeight: 700,
                            background: ["TX","IM"].includes(r.taxCode) ? "rgba(16,185,129,0.15)" : "rgba(100,116,139,0.15)",
                            color: ["TX","IM"].includes(r.taxCode) ? "#10b981" : "#94a3b8" }}>
                            {r.taxCode || "—"}
                          </span>
                        </TD>
                        <TD right>{fmt(r.amountExclGst)}</TD>
                        <TD right color="#f59e0b">{fmt(r.gstPaid)}</TD>
                        <TD right color={parseFloat(r.gstClaimable) > 0 ? "#10b981" : "#475569"} bold>{fmt(r.gstClaimable)}</TD>
                        <TD right bold color="#38bdf8">{fmt(r.total)}</TD>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#002060" }}>
                      <td colSpan={6} style={{ padding: "8px 10px", color: "#fff", fontWeight: 700 }}>TOTAL</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(purchTotals.excl)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#fbbf24", fontWeight: 700 }}>{fmt(purchTotals.gstPaid)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#34d399", fontWeight: 700 }}>{fmt(purchTotals.claimable)}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", color: "#fff", fontWeight: 700 }}>{fmt(purchTotals.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
              <div style={{ padding: "8px 14px", fontSize: 10, color: "#475569", fontStyle: "italic" }}>
                Tax codes: TX standard-rated · ZP zero-rated · IM imports · BL blocked · NR non-GST reg · EP exempt. GST Claimable: TX and IM only.
              </div>
            </div>
          )}

          {/* ── TAB 2: F5 SUMMARY ── */}
          {tab === 2 && f5 && (
            <div>
              <div style={{ ...S.card, marginBottom: 16 }}>
                <div style={{ background: "#002060", color: "#fff", textAlign: "center", padding: "10px 16px", borderRadius: "8px 8px 0 0" }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>POWERQ MAX ENGINEERING PTE LTD</div>
                  <div style={{ fontSize: 10, color: "#b0c8f0" }}>UEN: 202649167W</div>
                </div>
                <div style={{ background: "#1a3a6e", color: "#fff", textAlign: "center", padding: "6px 16px", fontSize: 13, fontWeight: 700 }}>
                  GST F5 RETURN — {period} &nbsp;|&nbsp; GST Rate: {f5.gstRate}%
                </div>
                <div style={{ padding: 20 }}>
                  {/* Output Tax section */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#93c5fd", marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.5 }}>
                      OUTPUT TAX (Sales)
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      {[
                        ["Box 1", "Standard-Rated Supplies", f5.box1_stdRatedSupplies, "#10b981"],
                        ["Box 2", "Zero-Rated Supplies", f5.box2_zeroRatedSupplies, "#94a3b8"],
                        ["Box 3", "Exempt Supplies", f5.box3_exemptSupplies, "#94a3b8"],
                        ["Box 4", "Total Supplies (1+2+3)", f5.box4_totalSupplies, "#38bdf8"],
                        ["Box 6", "Output Tax Due", f5.box6_outputTax, "#f59e0b"],
                      ].map(([box, label, val, color]) => (
                        <div key={box} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700 }}>{box}</div>
                            <div style={{ fontSize: 12, color: "#e2e8f0" }}>{label}</div>
                          </div>
                          <div style={{ fontSize: 18, fontWeight: 800, color }}>${fmt(val)}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Input Tax section */}
                  <div style={{ marginBottom: 20 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#fca5a5", marginBottom: 10, textTransform: "uppercase", letterSpacing: 0.5 }}>
                      INPUT TAX (Purchases)
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      {[
                        ["Box 5", "Taxable Purchases", f5.box5_taxablePurchases, "#38bdf8"],
                        ["Box 7", "Input Tax Claimable", f5.box7_inputTax, "#10b981"],
                      ].map(([box, label, val, color]) => (
                        <div key={box} style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <div>
                            <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700 }}>{box}</div>
                            <div style={{ fontSize: 12, color: "#e2e8f0" }}>{label}</div>
                          </div>
                          <div style={{ fontSize: 18, fontWeight: 800, color }}>${fmt(val)}</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Net GST */}
                  <div style={{
                    background: f5.box8_netGst >= 0 ? "rgba(239,68,68,0.1)" : "rgba(16,185,129,0.1)",
                    border: `2px solid ${f5.box8_netGst >= 0 ? "#ef4444" : "#10b981"}`,
                    borderRadius: 10, padding: "16px 20px",
                    display: "flex", justifyContent: "space-between", alignItems: "center"
                  }}>
                    <div>
                      <div style={{ fontSize: 10, color: "#64748b", fontWeight: 700 }}>BOX 8</div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#fff" }}>
                        Net GST {f5.box8_netGst >= 0 ? "Payable to IRAS" : "Refundable from IRAS"}
                      </div>
                      <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 2 }}>
                        Output Tax (Box 6) − Input Tax (Box 7) = ${fmt(f5.box6_outputTax)} − ${fmt(f5.box7_inputTax)}
                      </div>
                    </div>
                    <div style={{ fontSize: 28, fontWeight: 900, color: f5.box8_netGst >= 0 ? "#f87171" : "#34d399" }}>
                      ${fmt(Math.abs(f5.box8_netGst))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick summary cards */}
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {[
                  ["Output Tax", f5.box6_outputTax, "#f59e0b"],
                  ["Input Tax Claimable", f5.box7_inputTax, "#10b981"],
                  ["Net GST " + (f5.box8_netGst >= 0 ? "Payable" : "Refund"), Math.abs(f5.box8_netGst), f5.box8_netGst >= 0 ? "#f87171" : "#34d399"],
                ].map(([label, val, color]) => (
                  <div key={label} style={{ ...S.card, padding: "14px 20px", flex: 1, minWidth: 160 }}>
                    <div style={{ fontSize: 11, color: "#94a3b8", marginBottom: 4 }}>{label}</div>
                    <div style={{ fontSize: 20, fontWeight: 800, color }}>${fmt(val)}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default GSTReturn;
