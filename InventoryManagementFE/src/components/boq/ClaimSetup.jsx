import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import {
  API,
  T,
  Alert,
  today,
  DEFAULT_INVOICE_PAYMENT,
  fetchInvoiceBankDetails,
  fetchQuotationSuggestions,
  fetchQuotationByNumber,
  mapQuotationToProgressClaim,
  rollForwardClaimRows,
} from "./boqUtils";
import { FaSave, FaPlus, FaFilePdf, FaMagic, FaEye, FaPrint, FaTrash } from "react-icons/fa";
import { SgPhoneInput, isValidSgPhone } from "../../utils/sgPhone";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../../utils/sessionDraft";

const FIELD = ({ label, children }) => (
  <div>
    <label style={T.label}>{label}</label>
    {children}
  </div>
);

const G = ({ children, cols = 3 }) => (
  <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(100%, ${cols >= 3 ? 210 : 240}px), 1fr))`, gap: 14 }}>
    {children}
  </div>
);

const Section = ({ title, action, children }) => (
  <div style={{ ...T.card, marginBottom: 18 }}>
    <div style={{ background: "#111827", color: "#f8fafc", padding: "12px 16px", borderBottom: "1px solid #334155", fontSize: 12.5, fontWeight: 700, letterSpacing: 0.4, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
      <span>{title}</span>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        {action}
        <span style={{ fontSize: 10.5, color: "#64748b", fontWeight: 600 }}>PROGRESS CLAIM SETUP</span>
      </div>
    </div>
    <div style={{ padding: 16 }}>
      {children}
    </div>
  </div>
);

const ClaimSetup = ({ project, selectedClaimId, onProjectUpdated, onClaimChanged, onExportPDF, onPrintClaim, onViewClaim, exporting }) => {
  const [claims, setClaims]     = useState([]);
  const [selId, setSelId]       = useState(null);
  const [form, setForm]         = useState(null);
  const [projForm, setProjForm] = useState({
    projectName:       project.projectName || "",
    clientName:        project.clientName || "",
    clientAddress:     project.clientAddress || "",
    clientAddress2:    project.clientAddress2 || "",
    clientTel:         project.clientTel || "",
    clientEmail:       project.clientEmail || "",
    clientAttn:        project.clientAttn || "",
    clientDesignation: project.clientDesignation || "",
  });
  const [saving, setSaving]     = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [invoiceBankDefaults, setInvoiceBankDefaults] = useState(DEFAULT_INVOICE_PAYMENT);
  const [quotations, setQuotations] = useState([]);
  const [err, setErr]           = useState("");
  const [ok, setOk]             = useState("");
  const lastAppliedRef          = useRef("");

  useEffect(() => {
    fetchQuotationSuggestions()
      .then(setQuotations)
      .catch(() => {});
    fetchInvoiceBankDetails()
      .then((bank) => {
        setInvoiceBankDefaults(bank);
        setForm((prev) => {
          if (!prev) return prev;
          const patched = {
            ...prev,
            bankName: prev.bankName || bank.bankName,
            accountNo: prev.accountNo || bank.accountNo,
            paynowUen: prev.paynowUen || bank.paynowUen,
          };
          return patched;
        });
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    setProjForm({
      projectName:       project.projectName || "",
      clientName:        project.clientName || "",
      clientAddress:     project.clientAddress || "",
      clientAddress2:    project.clientAddress2 || "",
      clientTel:         project.clientTel || "",
      clientEmail:       project.clientEmail || "",
      clientAttn:        project.clientAttn || "",
      clientDesignation: project.clientDesignation || "",
    });
  }, [project]);

  useEffect(() => {
    setSelId(selectedClaimId || null);
    setForm(null);
    loadClaims(selectedClaimId || null, true);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadClaims = async (preferredId = selId, forceSelect = false) => {
    try {
      const r = await axios.get(`${API}/api/boq/projects/${project.id}/claims`);
      const list = r.data || [];
      setClaims(list);
      if (list.length > 0) {
        const target = list.find(c => c.id === preferredId) || list[0];
        if (forceSelect || !preferredId || target.id !== preferredId || !form) {
          selectClaim(target.id);
        }
      } else {
        setSelId(null);
        setForm(null);
        onClaimChanged?.(null);
      }
    } catch { setErr("Failed to load claims"); }
  };

  const selectClaim = async (id) => {
    try {
      const r = await axios.get(`${API}/api/boq/claims/${id}`);
      const loaded = {
        ...r.data,
        bankName: r.data?.bankName || invoiceBankDefaults.bankName,
        accountNo: r.data?.accountNo || invoiceBankDefaults.accountNo,
        paynowUen: r.data?.paynowUen || invoiceBankDefaults.paynowUen,
      };
      const draft = loadSessionDraft(`boq_setup_${project.id}`);
      const hasDraftForClaim = draft && draft.claimId === id;
      const restoredForm = hasDraftForClaim && draft.form ? draft.form : loaded;
      if (hasDraftForClaim && draft.projForm) {
        setProjForm(draft.projForm);
      }
      setSelId(id);
      setForm(restoredForm);
      lastAppliedRef.current = (restoredForm.approvedQuotationRef || "").toLowerCase();
      onClaimChanged?.(restoredForm);
    } catch { setErr("Failed to load claim"); }
  };

  const notify = (msg, isErr = false) => {
    if (isErr) { setErr(msg); setTimeout(() => setErr(""), 4000); }
    else { setOk(msg); setTimeout(() => setOk(""), 3000); }
  };

  const set = (key, val) => setForm(p => {
    const next = { ...p, [key]: val };
    if (key === "claimNo" || key === "approvedQuotationRef") {
      const no = key === "claimNo" ? val : next.claimNo;
      const ref = next.approvedQuotationRef || project.projectNumber;
      next.claimReference = `PC-${ref}-${String(no || 1).padStart(2, "0")}`;
    }
    if (next?.id) {
      saveSessionDraft(`boq_setup_${project.id}`, { claimId: next.id, form: next, projForm });
    }
    return next;
  });

  const setP = (key, val) => setProjForm(p => {
    const nextProj = { ...p, [key]: val };
    if (form?.id) {
      saveSessionDraft(`boq_setup_${project.id}`, { claimId: form.id, form, projForm: nextProj });
    }
    return nextProj;
  });

  const applyQuotationAutofill = async (rawNumber, { silentNotFound = false } = {}) => {
    const cleaned = (rawNumber || "").trim();
    if (!cleaned || !form) return;

    const exactLocal = quotations.find(
      (q) => (q.quotationNumber || q.quotation_number || "").toLowerCase() === cleaned.toLowerCase()
    );

    setLookingUp(true);
    try {
      const qData = exactLocal && Array.isArray(exactLocal.items) && exactLocal.items.length > 0
        ? exactLocal
        : await fetchQuotationByNumber(cleaned);
      if (!qData) return;

      const mapped = mapQuotationToProgressClaim(qData, form.claimNo || 1);
      if (!mapped) return;

      lastAppliedRef.current = mapped.quotationNumber.toLowerCase();

      const nextProjForm = {
        ...projForm,
        projectName: mapped.projectPatch.projectName || projForm.projectName,
        clientName: mapped.projectPatch.clientName || projForm.clientName,
        clientAddress: mapped.projectPatch.clientAddress || projForm.clientAddress,
        clientAddress2: mapped.projectPatch.clientAddress2 || projForm.clientAddress2,
        clientTel: mapped.projectPatch.clientTel || projForm.clientTel,
        clientEmail: mapped.projectPatch.clientEmail || projForm.clientEmail,
        clientAttn: mapped.projectPatch.clientAttn || projForm.clientAttn,
        clientDesignation: mapped.projectPatch.clientDesignation || projForm.clientDesignation,
      };

      const nextClaimForm = {
        ...form,
        approvedQuotationRef: mapped.claimPatch.approvedQuotationRef,
        quotationApprovedDate: mapped.claimPatch.quotationApprovedDate || form.quotationApprovedDate,
        claimReference: mapped.claimPatch.claimReference || form.claimReference,
        startMonth: form.startMonth || mapped.claimPatch.startMonth,
        ...(mapped.claimPatch.gstRegistered !== undefined
          ? { gstRegistered: mapped.claimPatch.gstRegistered, gstPct: mapped.claimPatch.gstPct }
          : {}),
        ...(mapped.claimPatch.contractWorks
          ? { contractWorks: mapped.claimPatch.contractWorks }
          : {}),
        notes: form.notes || mapped.claimPatch.notes,
      };

      setProjForm(nextProjForm);
      setForm(nextClaimForm);
      onProjectUpdated?.({ ...project, ...nextProjForm });
      onClaimChanged?.(nextClaimForm);

      if (nextClaimForm.id && (nextClaimForm.status === "draft" || nextClaimForm.status === "rejected" || !nextClaimForm.status)) {
        try {
          const [projRes, claimRes] = await Promise.all([
            axios.put(`${API}/api/boq/projects/${project.id}`, nextProjForm),
            axios.put(`${API}/api/boq/claims/${nextClaimForm.id}`, nextClaimForm),
          ]);
          if (projRes.data?.project) onProjectUpdated?.(projRes.data.project);
          if (claimRes.data?.claim) {
            setForm(claimRes.data.claim);
            onClaimChanged?.(claimRes.data.claim);
          }
        } catch (_) {
          // Keep autofilled values in local state even if backend save fails
        }
      }

      notify(
        `Autofilled details & ${mapped.itemCount} item(s) from Quotation ${mapped.quotationNumber}`
      );
    } catch (ex) {
      if (!silentNotFound) {
        notify(ex.response?.data?.error || `Quotation "${cleaned}" not found`, true);
      }
    } finally {
      setLookingUp(false);
    }
  };

  const handleQuotationRefChange = (val) => {
    set("approvedQuotationRef", val);
    const trimmed = val.trim().toLowerCase();
    if (!trimmed) {
      lastAppliedRef.current = "";
      return;
    }
    const matched = quotations.find(
      (q) => (q.quotationNumber || q.quotation_number || "").toLowerCase() === trimmed
    );
    if (matched && lastAppliedRef.current !== trimmed) {
      applyQuotationAutofill(val, { silentNotFound: true });
    }
  };

  const save = async () => {
    if (!form) return;
    if (projForm.clientTel && !isValidSgPhone(projForm.clientTel)) {
      notify("Client Tel must be an 8-digit Singapore number (+65)", true);
      return;
    }
    setSaving(true);
    try {
      const [projRes, claimRes] = await Promise.all([
        axios.put(`${API}/api/boq/projects/${project.id}`, projForm),
        axios.put(`${API}/api/boq/claims/${form.id}`, form),
      ]);
      if (projRes.data?.project) onProjectUpdated?.(projRes.data.project);
      const savedClaim = claimRes.data?.claim || form;
      if (claimRes.data?.claim) {
        setSelId(savedClaim.id);
        setForm(savedClaim);
        onClaimChanged?.(savedClaim);
      }
      clearSessionDraft(`boq_setup_${project.id}`);
      notify("Setup saved");
      await loadClaims(savedClaim?.id || form.id, false);
    } catch (ex) { notify(ex.response?.data?.error || "Save failed", true); }
    finally { setSaving(false); }
  };

  const createNew = async () => {
    setCreating(true);
    try {
      const prevClaim = form || (claims.length > 0 ? claims[claims.length - 1] : null);
      const claimNo = Math.max(...claims.map((c) => Number(c.claimNo) || 0), 0) + 1;
      const refBase = prevClaim?.approvedQuotationRef || project.projectNumber;
      const ref = `PC-${refBase}-${String(claimNo).padStart(2, "0")}`;

      const payload = prevClaim
        ? {
            claimNo,
            claimMonth: "",
            claimDate: today(),
            claimReference: ref,
            approvedQuotationRef: prevClaim.approvedQuotationRef || "",
            quotationApprovedDate: prevClaim.quotationApprovedDate || "",
            poLoaNo: prevClaim.poLoaNo || "",
            startMonth: prevClaim.startMonth || "",
            durationMonths: parseInt(prevClaim.durationMonths, 10) || 12,
            retentionPct: parseFloat(prevClaim.retentionPct) || 0,
            retentionLimitPct: parseFloat(prevClaim.retentionLimitPct) || 0,
            gstRegistered: Boolean(prevClaim.gstRegistered),
            gstPct: parseFloat(prevClaim.gstPct) || 9,
            paymentTermsDays: parseInt(prevClaim.paymentTermsDays, 10) || 30,
            bankName: prevClaim.bankName || invoiceBankDefaults.bankName,
            accountNo: prevClaim.accountNo || invoiceBankDefaults.accountNo,
            paynowUen: prevClaim.paynowUen || invoiceBankDefaults.paynowUen,
            signatoryName: prevClaim.signatoryName || "",
            signatoryDesignation: prevClaim.signatoryDesignation || "",
            notes: prevClaim.notes || "",
            contractWorks: rollForwardClaimRows(prevClaim.contractWorks),
            variationOrders: rollForwardClaimRows(prevClaim.variationOrders),
          }
        : {
            claimDate: today(),
            claimNo,
            claimMonth: "",
            claimReference: ref,
            retentionPct: 0,
            retentionLimitPct: 0,
            gstRegistered: false,
            gstPct: 9,
            durationMonths: 24,
            paymentTermsDays: 30,
            bankName: invoiceBankDefaults.bankName,
            accountNo: invoiceBankDefaults.accountNo,
            paynowUen: invoiceBankDefaults.paynowUen,
          };

      const r = await axios.post(`${API}/api/boq/projects/${project.id}/claims`, payload);
      await loadClaims(r.data.claim.id);
      selectClaim(r.data.claim.id);
      notify(
        prevClaim
          ? `Claim #${claimNo} created with setup & previous cumulative carried forward — enter Claim No., Claim Month & Claim Date.`
          : "New claim created"
      );
    } catch (ex) { notify(ex.response?.data?.error || "Create failed", true); }
    finally { setCreating(false); }
  };

  const deleteSelectedClaim = async () => {
    if (!form?.id) return;
    const label = form.claimReference || form.claimNumber || `Claim #${form.claimNo || ""}`;
    if (!window.confirm(`Delete progress claim "${label}"? This cannot be undone.`)) return;
    setDeleting(true);
    try {
      await axios.delete(`${API}/api/boq/claims/${form.id}`);
      clearSessionDraft(`boq_setup_${project.id}`);
      notify(`Deleted claim "${label}"`);
      setForm(null);
      setSelId(null);
      await loadClaims(null);
    } catch (ex) {
      notify(ex.response?.data?.error || "Delete failed", true);
    } finally {
      setDeleting(false);
    }
  };

  const inp = (key, type = "text") => (
    <input type={type} style={T.input} value={form?.[key] ?? ""}
      onChange={e => set(key, e.target.value)} />
  );

  const pinp = (key, type = "text") => (
    <input type={type} style={T.input} value={projForm?.[key] ?? ""}
      onChange={e => setP(key, e.target.value)} />
  );

  const sel = (key, options, parser = (v) => v) => (
    <select style={{ ...T.input }} value={String(form?.[key] ?? "")} onChange={e => set(key, parser(e.target.value))}>
      {options.map(o => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
    </select>
  );

  return (
    <div>
      {/* Toolbar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>Page 1 of 5 — Setup</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>{projForm.projectName || project.projectName}</div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" style={T.btn("#2563eb")} onClick={createNew} disabled={creating}>
            <FaPlus /> {creating ? "Creating..." : "New Claim"}
          </button>
          {form && (
            <>
              <button type="button" style={T.btn("#10b981")} onClick={save} disabled={saving}>
                <FaSave /> {saving ? "Saving..." : "Save Setup"}
              </button>
              <button type="button" style={T.btn("#334155")} onClick={() => onViewClaim?.(form)}>
                <FaEye /> View
              </button>
              <button type="button" style={T.btn("#7c3aed")} onClick={() => onPrintClaim?.(form)}>
                <FaPrint /> Print
              </button>
              <button type="button" style={T.btn("#dc2626")} onClick={() => onExportPDF?.(form)} disabled={exporting}>
                <FaFilePdf /> {exporting ? "Generating..." : "Export 5-Page PDF"}
              </button>
              <button type="button" style={T.btn("#991b1b")} onClick={deleteSelectedClaim} disabled={deleting} title="Delete current claim">
                <FaTrash /> {deleting ? "Deleting..." : "Delete Claim"}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Claim selector */}
      {claims.length > 0 && (
        <div style={{ marginBottom: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
          {claims.map(c => (
            <button type="button" key={c.id} style={T.tab(selId === c.id)} onClick={() => selectClaim(c.id)}>
              {c.claimReference || c.claimNumber}
            </button>
          ))}
        </div>
      )}

      <Alert msg={err} type="error" />
      <Alert msg={ok}  type="success" />

      {!form ? (
        <div style={{ ...T.card, padding: 40, textAlign: "center", color: "#94a3b8" }}>
          No claims yet. Click "New Claim" to create the first progress claim.
        </div>
      ) : (
        <>
          {/* Setup Summary Strip */}
          <div style={{ ...T.card, padding: "14px 18px", marginBottom: 18, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#f8fafc" }}>POWERQ MAX ENGINEERING PTE LTD</div>
              <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                Progress Claim Setup · {projForm.projectName || project.projectName}
              </div>
            </div>
            <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ padding: "4px 12px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: "rgba(56,189,248,0.14)", color: "#38bdf8", border: "1px solid rgba(56,189,248,0.3)" }}>
                Ref: {form.claimReference || "Auto"}
              </span>
              {form.approvedQuotationRef && (
                <span style={{ padding: "4px 12px", borderRadius: 999, fontSize: 11.5, fontWeight: 700, background: "rgba(16,185,129,0.14)", color: "#34d399", border: "1px solid rgba(16,185,129,0.3)" }}>
                  Quote: {form.approvedQuotationRef}
                </span>
              )}
            </div>
          </div>

          {/* CLIENT / MAIN CONTRACTOR */}
          <Section title="CLIENT / MAIN CONTRACTOR">
            <G cols={2}>
              <FIELD label="Company name">{pinp("clientName")}</FIELD>
              <FIELD label="Address line 1">{pinp("clientAddress")}</FIELD>
              <FIELD label="Address line 2">{pinp("clientAddress2")}</FIELD>
              <FIELD label="Tel (+65)">
                <SgPhoneInput
                  value={projForm?.clientTel ?? ""}
                  onChange={(val) => setP("clientTel", val)}
                  placeholder="8-digit Tel"
                />
              </FIELD>
              <FIELD label="Email">{pinp("clientEmail", "email")}</FIELD>
              <FIELD label="Attention (name)">{pinp("clientAttn")}</FIELD>
              <FIELD label="Designation">{pinp("clientDesignation")}</FIELD>
            </G>
          </Section>

          {/* PROJECT & APPROVED QUOTATION */}
          <Section title="PROJECT & APPROVED QUOTATION">
            <G cols={3}>
              <FIELD label="Project title">{pinp("projectName")}</FIELD>
              <FIELD label="Approved quotation ref.">
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    type="text"
                    list="pq-setup-quotations"
                    placeholder="e.g. PQM-QT-0001"
                    style={T.input}
                    value={form?.approvedQuotationRef ?? ""}
                    onChange={e => handleQuotationRefChange(e.target.value)}
                    onBlur={e => {
                      const val = e.target.value.trim();
                      if (val && lastAppliedRef.current !== val.toLowerCase()) {
                        applyQuotationAutofill(val, { silentNotFound: true });
                      }
                    }}
                    onKeyDown={e => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyQuotationAutofill(e.currentTarget.value);
                      }
                    }}
                  />
                  <button
                    type="button"
                    style={{ ...T.btn("#2563eb"), padding: "7px 10px", whiteSpace: "nowrap" }}
                    onClick={() => applyQuotationAutofill(form?.approvedQuotationRef)}
                    disabled={lookingUp || !(form?.approvedQuotationRef || "").trim()}
                    title="Autofill details from Quotation"
                  >
                    <FaMagic /> {lookingUp ? "..." : "Autofill"}
                  </button>
                </div>
                <datalist id="pq-setup-quotations">
                  {quotations.map(q => (
                    <option key={q.id} value={q.quotationNumber}>
                      {q.quotationNumber} — {q.customerName}{q.project ? ` (${q.project})` : ""}
                    </option>
                  ))}
                </datalist>
              </FIELD>
              <FIELD label="Quotation approved date">{inp("quotationApprovedDate", "date")}</FIELD>
              <FIELD label="Client PO / LOA no.">{inp("poLoaNo")}</FIELD>
              <FIELD label="Project start month">{inp("startMonth", "month")}</FIELD>
              <FIELD label="Project duration (months)">
                <input
                  type="number"
                  min="1"
                  max="120"
                  placeholder="Enter months (e.g. 6, 12, 24)"
                  style={T.input}
                  value={form?.durationMonths ?? ""}
                  onChange={e => set("durationMonths", e.target.value)}
                />
              </FIELD>
            </G>
          </Section>

          {/* THIS CLAIM */}
          <Section title="THIS CLAIM">
            <G cols={4}>
              <FIELD label="Claim no.">{inp("claimNo", "number")}</FIELD>
              <FIELD label="Claim month">{inp("claimMonth", "month")}</FIELD>
              <FIELD label="Claim date">{inp("claimDate", "date")}</FIELD>
              <FIELD label="Claim reference (automatic)">
                <input style={{ ...T.input, background: "#0f172a", color: "#38bdf8", fontWeight: 700 }}
                  value={form.claimReference || ""} readOnly />
              </FIELD>
            </G>
          </Section>

          {/* COMMERCIAL TERMS */}
          <Section title="COMMERCIAL TERMS">
            <G cols={3}>
              <FIELD label="Retention (% of work done)">{inp("retentionPct", "number")}</FIELD>
              <FIELD label="Retention limit (% of contract sum)">{inp("retentionLimitPct", "number")}</FIELD>
              <FIELD label="GST registered? (Yes / No)">
                {sel("gstRegistered", [
                  { value: true, label: "Yes" },
                  { value: false, label: "No" },
                ], (v) => v === "true")}
              </FIELD>
              <FIELD label="GST rate (%)">{inp("gstPct", "number")}</FIELD>
              <FIELD label="Payment terms (days)">{inp("paymentTermsDays", "number")}</FIELD>
              <FIELD label="Bank">{inp("bankName")}</FIELD>
              <FIELD label="Account no.">{inp("accountNo")}</FIELD>
              <FIELD label="PayNow (UEN)">{inp("paynowUen")}</FIELD>
              <FIELD label="Signatory name">{inp("signatoryName")}</FIELD>
              <FIELD label="Signatory designation">{inp("signatoryDesignation")}</FIELD>
            </G>
          </Section>
        </>
      )}
    </div>
  );
};

export default ClaimSetup;
