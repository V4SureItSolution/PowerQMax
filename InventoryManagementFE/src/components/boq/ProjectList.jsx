import React, { useState, useEffect, useRef, useMemo } from "react";
import axios from "axios";
import {
  API,
  fmt,
  fmtDate,
  today,
  T,
  Badge,
  Alert,
  fetchQuotationSuggestions,
  fetchQuotationByNumber,
  mapQuotationToProgressClaim,
} from "./boqUtils";
import { FaPlus, FaSyncAlt, FaTimes, FaMagic } from "react-icons/fa";
import { Eye, Pencil, Trash2, Search, FolderKanban, Wallet, CheckCircle, Activity, Info } from "lucide-react";
import { ActionGroup, ActionBtn } from "../ActionMenu";
import { SgPhoneInput } from "../../utils/sgPhone";

const EMPTY = {
  projectNumber: "", projectName: "", clientName: "", clientAddress: "", clientAddress2: "",
  clientTel: "", clientEmail: "", clientAttn: "", clientDesignation: "",
  companyName: "", companyAddress: "", projectDate: today(),
  projectDescription: "", notes: "",
};

const ProjectList = ({ onSelectProject }) => {
  const [projects, setProjects] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [err, setErr]           = useState("");
  const [ok, setOk]             = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId]     = useState(null);
  const [form, setForm]         = useState(EMPTY);
  const [saving, setSaving]     = useState(false);
  const [quotations, setQuotations] = useState([]);
  const [quoteLookup, setQuoteLookup] = useState("");
  const [matchedQuote, setMatchedQuote] = useState(null);
  const [lookingUpQuote, setLookingUpQuote] = useState(false);
  const [quoteStatusMsg, setQuoteStatusMsg] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const lastQuoteRef = useRef("");

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (statusFilter !== "all" && (p.status || "active").toLowerCase() !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hit =
          (p.projectNumber || "").toLowerCase().includes(q) ||
          (p.projectName || "").toLowerCase().includes(q) ||
          (p.clientName || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [projects, searchTerm, statusFilter]);

  const kpiStats = useMemo(() => {
    const totalCount = projects.length;
    const totalValue = projects.reduce((s, p) => s + (parseFloat(p.originalContractSum) || 0), 0);
    const activeCount = projects.filter((p) => (p.status || "active").toLowerCase() === "active").length;
    const completedCount = projects.filter((p) => (p.status || "").toLowerCase() === "completed").length;
    return { totalCount, totalValue, activeCount, completedCount };
  }, [projects]);

  useEffect(() => {
    load();
    fetchQuotationSuggestions().then(setQuotations).catch(() => {});
  }, []);

  const load = async () => {
    setLoading(true);
    try {
      const r = await axios.get(`${API}/api/boq/projects`);
      setProjects(r.data || []);
    } catch { setErr("Failed to load projects"); }
    finally { setLoading(false); }
  };

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else { setOk(msg); setTimeout(() => setOk(""), 3000); }
  };

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY);
    setQuoteLookup("");
    setMatchedQuote(null);
    setQuoteStatusMsg("");
    lastQuoteRef.current = "";
    setShowForm(true);
  };
  const openEdit   = (p) => {
    setEditId(p.id);
    setQuoteLookup("");
    setMatchedQuote(null);
    setQuoteStatusMsg("");
    lastQuoteRef.current = "";
    setForm({
      projectNumber: p.projectNumber || "",
      projectName:   p.projectName   || "",
      clientName:    p.clientName    || "",
      clientAddress: p.clientAddress || "",
      clientAddress2: p.clientAddress2 || "",
      clientTel:     p.clientTel     || "",
      clientEmail:   p.clientEmail   || "",
      clientAttn:    p.clientAttn    || "",
      clientDesignation: p.clientDesignation || "",
      companyName:   p.companyName   || "",
      companyAddress:p.companyAddress|| "",
      projectDate:   p.projectDate   ? p.projectDate.split("T")[0] : today(),
      projectDescription: p.projectDescription || "",
      notes:         p.notes         || "",
    });
    setShowForm(true);
  };

  const applyQuoteInModal = async (rawNumber, { silentNotFound = false } = {}) => {
    const cleaned = (rawNumber || "").trim();
    if (!cleaned) return null;

    const exactLocal = quotations.find(
      (q) => (q.quotationNumber || q.quotation_number || "").toLowerCase() === cleaned.toLowerCase()
    );

    setLookingUpQuote(true);
    setQuoteStatusMsg("");
    try {
      const qData = exactLocal && Array.isArray(exactLocal.items) && exactLocal.items.length > 0
        ? exactLocal
        : await fetchQuotationByNumber(cleaned);
      if (!qData) return null;

      const mapped = mapQuotationToProgressClaim(qData, 1);
      if (!mapped) return null;

      lastQuoteRef.current = mapped.quotationNumber.toLowerCase();
      setMatchedQuote(mapped);
      setQuoteLookup(mapped.quotationNumber);
      setForm(prev => ({
        ...prev,
        projectName: mapped.projectPatch.projectName || prev.projectName,
        clientName: mapped.projectPatch.clientName || prev.clientName,
        clientAddress: mapped.projectPatch.clientAddress || prev.clientAddress,
        clientAddress2: mapped.projectPatch.clientAddress2 || prev.clientAddress2,
        clientTel: mapped.projectPatch.clientTel || prev.clientTel,
        clientEmail: mapped.projectPatch.clientEmail || prev.clientEmail,
        clientAttn: mapped.projectPatch.clientAttn || prev.clientAttn,
        clientDesignation: mapped.projectPatch.clientDesignation || prev.clientDesignation,
        projectDate: mapped.projectPatch.projectDate || prev.projectDate,
        notes: prev.notes || mapped.projectPatch.notes,
      }));
      setQuoteStatusMsg(`Loaded ${mapped.itemCount} item(s) from ${mapped.quotationNumber}`);
      return mapped;
    } catch (ex) {
      setMatchedQuote(null);
      if (!silentNotFound) {
        setQuoteStatusMsg(ex.response?.data?.error || `Quotation "${cleaned}" not found`);
      }
      return null;
    } finally {
      setLookingUpQuote(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.projectName.trim()) return notify("Project name is required", true);
    if (!form.clientName.trim())  return notify("Client name is required", true);
    setSaving(true);
    try {
      if (editId) {
        await axios.put(`${API}/api/boq/projects/${editId}`, form);
        notify("Project updated");
      } else {
        const projRes = await axios.post(`${API}/api/boq/projects`, form);
        const createdProj = projRes.data?.project;
        let mapped = matchedQuote;
        if (!mapped && quoteLookup.trim()) {
          mapped = await applyQuoteInModal(quoteLookup, { silentNotFound: true });
        }
        if (createdProj && mapped) {
          await axios.post(`${API}/api/boq/projects/${createdProj.id}/claims`, {
            claimDate: today(),
            claimNo: 1,
            retentionPct: 0,
            retentionLimitPct: 0,
            gstRegistered: false,
            gstPct: 9,
            durationMonths: 24,
            paymentTermsDays: 30,
            ...mapped.claimPatch,
          });
          notify(`Project & Claim #1 autofilled from ${mapped.quotationNumber}`);
        } else {
          notify("Project created");
        }
      }
      setShowForm(false);
      load();
    } catch (ex) { notify(ex.response?.data?.error || "Save failed", true); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this project and all its BOQ/claims?")) return;
    try {
      await axios.delete(`${API}/api/boq/projects/${id}`);
      notify("Project deleted");
      load();
    } catch (ex) { notify(ex.response?.data?.error || "Delete failed", true); }
  };

  const F = (label, key, type = "text", extra = {}) => (
    <div style={{ marginBottom: 12 }}>
      <label style={T.label}>{label}</label>
      {type === "textarea"
        ? <textarea rows={2} style={{ ...T.input, resize: "vertical" }}
            value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} {...extra} />
        : <input type={type} style={T.input}
            value={form[key]} onChange={e => setForm({ ...form, [key]: e.target.value })} {...extra} />
      }
    </div>
  );

  return (
    <div>
      {/* Workflow Info Banner */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", padding: "11px 16px", borderRadius: 10, background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.28)", color: "#bae6fd", fontSize: 12.5, marginBottom: 18 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Info size={16} color="#38bdf8" style={{ flexShrink: 0 }} />
          <span><strong>Progress Claim Flow:</strong> Create a project (or enter a Quotation No. to autofill), set commercial terms in Setup, value work in Monthly Claim, and track payments in Claim Register.</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button style={{ ...T.btn("#1e293b", "#cbd5e1"), border: "1px solid #334155" }} onClick={load}><FaSyncAlt /> Refresh</button>
          <button style={T.btn("#2563eb")} onClick={openCreate}><FaPlus /> New Project</button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14, marginBottom: 18 }}>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(59,130,246,0.14)", color: "#60a5fa", display: "flex", alignItems: "center", justifyContent: "center" }}><FolderKanban size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Projects</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#f8fafc", marginTop: 2 }}>{kpiStats.totalCount}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>{filteredProjects.length} shown</div>
          </div>
        </div>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(56,189,248,0.14)", color: "#38bdf8", display: "flex", alignItems: "center", justifyContent: "center" }}><Wallet size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Total Contract Value</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#38bdf8", marginTop: 2 }}>{fmt(kpiStats.totalValue)}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Across all projects</div>
          </div>
        </div>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(16,185,129,0.14)", color: "#34d399", display: "flex", alignItems: "center", justifyContent: "center" }}><Activity size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Active Projects</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#34d399", marginTop: 2 }}>{kpiStats.activeCount}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Ongoing monthly claims</div>
          </div>
        </div>
        <div style={{ ...T.card, padding: "16px 18px", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 46, height: 46, borderRadius: 12, background: "rgba(167,139,250,0.14)", color: "#a78bfa", display: "flex", alignItems: "center", justifyContent: "center" }}><CheckCircle size={21} /></div>
          <div>
            <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>Completed</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#a78bfa", marginTop: 2 }}>{kpiStats.completedCount}</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Closed accounts</div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ ...T.card, padding: "14px 16px", marginBottom: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div style={{ position: "relative", flex: "1 1 260px", minWidth: 220 }}>
          <Search size={15} color="#64748b" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)" }} />
          <input
            style={{ ...T.input, paddingLeft: 36 }}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search by Project #, Project Name, Client..."
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 600 }}>Status:</span>
          <select style={{ ...T.input, width: 150 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      <Alert msg={err} type="error" />
      <Alert msg={ok}  type="success" />

      <div style={T.card}>
        {loading ? (
          <div style={{ padding: 48, textAlign: "center", color: "#94a3b8" }}>Loading projects...</div>
        ) : filteredProjects.length === 0 ? (
          <div style={{ padding: 48, textAlign: "center", color: "#94a3b8" }}>No projects match your filter.</div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr>
                  {["Project #", "Project Name", "Client", "Date", "Contract Sum", "Status", "Actions"].map(h => (
                    <th key={h} style={{ ...T.th, textAlign: h === "Contract Sum" ? "right" : h === "Actions" ? "center" : "left" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredProjects.map(p => (
                  <tr key={p.id}>
                    <td style={T.td}><span style={{ color: "#38bdf8", fontWeight: 700 }}>{p.projectNumber}</span></td>
                    <td style={T.td}><span style={{ fontWeight: 600, color: "#f8fafc" }}>{p.projectName}</span></td>
                    <td style={T.td}>{p.clientName}</td>
                    <td style={{ ...T.td, color: "#94a3b8" }}>{fmtDate(p.projectDate)}</td>
                    <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#34d399" }}>{fmt(p.originalContractSum)}</td>
                    <td style={T.td}><Badge status={p.status} /></td>
                    <td style={{ ...T.td, textAlign: "center" }}>
                      <ActionGroup align="center">
                        <ActionBtn variant="view" onClick={() => onSelectProject(p)} title="Open Progress Claim"><Eye size={15} /></ActionBtn>
                        <ActionBtn variant="edit" onClick={() => openEdit(p)} title="Edit Project"><Pencil size={15} /></ActionBtn>
                        <ActionBtn variant="delete" onClick={() => handleDelete(p.id)} title="Delete Project"><Trash2 size={15} /></ActionBtn>
                      </ActionGroup>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showForm && (
        <div style={T.overlay}>
          <div style={T.modal}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
              <h3 style={{ margin: 0, color: "#fff", fontSize: 16 }}>{editId ? "Edit Project" : "New Project"}</h3>
              <button onClick={() => setShowForm(false)} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: 18 }}><FaTimes /></button>
            </div>
            <form onSubmit={handleSave}>
              {!editId && (
                <div style={{ marginBottom: 14, padding: 12, borderRadius: 8, backgroundColor: "#0f172a", border: "1px solid #334155" }}>
                  <label style={T.label}>Quotation Number (Optional — Autofill Details & Items)</label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      type="text"
                      list="pq-project-quotations"
                      placeholder="e.g. PQM-QT-0001"
                      style={T.input}
                      value={quoteLookup}
                      onChange={(e) => {
                        const val = e.target.value;
                        setQuoteLookup(val);
                        const trimmed = val.trim().toLowerCase();
                        if (!trimmed) {
                          lastQuoteRef.current = "";
                          setMatchedQuote(null);
                          setQuoteStatusMsg("");
                          return;
                        }
                        const hit = quotations.find(
                          (q) => (q.quotationNumber || q.quotation_number || "").toLowerCase() === trimmed
                        );
                        if (hit && lastQuoteRef.current !== trimmed) {
                          applyQuoteInModal(val, { silentNotFound: true });
                        }
                      }}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && lastQuoteRef.current !== val.toLowerCase()) {
                          applyQuoteInModal(val, { silentNotFound: true });
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          applyQuoteInModal(e.currentTarget.value);
                        }
                      }}
                    />
                    <button
                      type="button"
                      style={{ ...T.btn("#2563eb"), whiteSpace: "nowrap" }}
                      onClick={() => applyQuoteInModal(quoteLookup)}
                      disabled={lookingUpQuote || !quoteLookup.trim()}
                    >
                      <FaMagic /> {lookingUpQuote ? "..." : "Autofill"}
                    </button>
                  </div>
                  <datalist id="pq-project-quotations">
                    {quotations.map((q) => (
                      <option key={q.id} value={q.quotationNumber}>
                        {q.quotationNumber} — {q.customerName}{q.project ? ` (${q.project})` : ""}
                      </option>
                    ))}
                  </datalist>
                  {quoteStatusMsg && (
                    <div style={{ marginTop: 6, fontSize: 11, color: matchedQuote ? "#34d399" : "#f87171" }}>
                      {quoteStatusMsg}
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
                {F("Project Number", "projectNumber")}
                {F("Project Date", "projectDate", "date")}
                {F("Project Name *", "projectName")}
                {F("Client Name *", "clientName")}
              </div>
              {F("Project Description (for PDF header)", "projectDescription", "textarea")}
              {F("Client Address Line 1", "clientAddress", "textarea")}
              {F("Client Address Line 2", "clientAddress2")}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
                <div style={{ marginBottom: 12 }}>
                  <label style={T.label}>Client Tel (+65)</label>
                  <SgPhoneInput
                    value={form.clientTel}
                    onChange={(val) => setForm({ ...form, clientTel: val })}
                    placeholder="8-digit Tel"
                  />
                </div>
                {F("Client Email", "clientEmail")}
                {F("Client Attn (Contact Person)", "clientAttn")}
                {F("Client Designation", "clientDesignation")}
                {F("Company Name", "companyName")}
              </div>
              {F("Company Address", "companyAddress", "textarea")}
              {F("Notes", "notes", "textarea")}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 8 }}>
                <button type="button" onClick={() => setShowForm(false)} style={T.btn("#334155")}>Cancel</button>
                <button type="submit" disabled={saving} style={T.btn("#2563eb")}>{saving ? "Saving..." : editId ? "Update" : "Create Project"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectList;
