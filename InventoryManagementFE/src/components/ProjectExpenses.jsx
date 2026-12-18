import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import {
  FaCoins,
  FaPlus,
  FaSyncAlt,
  FaPrint,
  FaSearch,
  FaExclamationTriangle,
  FaCheckCircle,
  FaTimes,
  FaUpload,
  FaPaperclip,
  FaExternalLinkAlt,
  FaUsers,
  FaTools,
  FaTruck,
  FaBoxOpen,
  FaHandshake,
  FaFileInvoiceDollar,
  FaDownload,
  FaInfoCircle,
} from "react-icons/fa";
import { Pencil, Trash2 } from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../utils/sessionDraft";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const COMPANY_STAMP_CSS = `
  .pqm-stamp-block { display: inline-flex; flex-direction: column; align-items: flex-start; page-break-inside: avoid; break-inside: avoid; }
  .pqm-stamp-heading { font-weight: 700; font-size: 9pt; color: #000000 !important; margin-bottom: 4px; text-align: left; white-space: nowrap; }
  .pqm-stamp-img-wrap { width: 195px; display: flex; align-items: center; justify-content: center; margin: 2px 0 4px 0; }
  .company-stamp { width: 66px; height: 66px; object-fit: contain; mix-blend-mode: multiply; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .pqm-stamp-legend { font-size: 7.8pt; color: #666666 !important; text-align: left; white-space: nowrap; }
  @page { size: A4 portrait; margin: 0; }
  body { position: relative; margin: 0; padding: 8mm 12mm 14mm 12mm !important; box-sizing: border-box; }
`;

const renderCompanyStampBlock = (
  title = "For PowerQ Max Engineering Pte Ltd",
  legend = "This is a computer-generated document. No signature is required."
) => `
  <div class="pqm-stamp-block">
    <div class="pqm-stamp-heading">${title}</div>
    <div class="pqm-stamp-img-wrap">
      <img src="${COMPANY_STAMP_BASE64}" alt="PowerQ Max Company Stamp" class="company-stamp" />
    </div>
    <div class="pqm-stamp-legend">${legend}</div>
  </div>
`;

const printDocumentHtml = (printContent, documentTitle) => {
  let docTitle = documentTitle;
  if (!docTitle && printContent) {
    const match = printContent.match(/<title>([^<]+)<\/title>/i);
    if (match && match[1]) docTitle = match[1].trim();
  }
  if (docTitle && printContent && /<title>[^<]*<\/title>/i.test(printContent)) {
    printContent = printContent.replace(/<title>[^<]*<\/title>/i, `<title>${docTitle}</title>`);
  }
  try {
    let printFrame = document.getElementById("print-clean-iframe");
    if (printFrame) printFrame.parentNode.removeChild(printFrame);
    printFrame = document.createElement("iframe");
    printFrame.id = "print-clean-iframe";
    Object.assign(printFrame.style, {
      position: "fixed",
      top: "0",
      left: "0",
      width: "800px",
      height: "1000px",
      border: "0",
      opacity: "0",
      pointerEvents: "none",
      zIndex: "-9999",
    });
    document.body.appendChild(printFrame);
    const frameDoc = printFrame.contentWindow.document;
    frameDoc.open();
    frameDoc.write(printContent);
    frameDoc.close();
    if (docTitle) {
      try {
        frameDoc.title = docTitle;
      } catch (e) {}
    }
    setTimeout(() => {
      try {
        printFrame.contentWindow.focus();
        printFrame.contentWindow.print();
      } catch (e) {}
    }, 350);
  } catch (err) {
    const printWin = window.open("", "_blank");
    if (printWin) {
      printWin.document.open();
      printWin.document.write(printContent);
      printWin.document.close();
    }
  }
};

const COST_TYPE_DEFS = [
  {
    key: "materials",
    num: 1,
    label: "Materials",
    subtitle: "Cables, DB, breakers, lights — supplier bills tagged to this project",
    footerLabel: "Supplier bills total",
    budgetField: "budgetMaterials",
    accent: "#3b82f6",
    bgTint: "rgba(59, 130, 246, 0.12)",
    icon: FaBoxOpen,
  },
  {
    key: "labour",
    num: 2,
    label: "Labour",
    subtitle: "Own workers' time on site",
    footerLabel: "Work completion × daily rate",
    budgetField: "budgetLabour",
    accent: "#a855f7",
    bgTint: "rgba(168, 85, 247, 0.12)",
    icon: FaUsers,
  },
  {
    key: "subcontractor",
    num: 3,
    label: "Subcontractor",
    subtitle: "Work given to another company",
    footerLabel: "Subcon invoice",
    budgetField: "budgetSubcontractor",
    accent: "#f59e0b",
    bgTint: "rgba(245, 158, 11, 0.12)",
    icon: FaHandshake,
  },
  {
    key: "equipment",
    num: 4,
    label: "Equipment Rental",
    subtitle: "Scissor lift, tools (e.g. work above 3.5m)",
    footerLabel: "Days × rental rate",
    budgetField: "budgetEquipment",
    accent: "#ec4899",
    bgTint: "rgba(236, 72, 153, 0.12)",
    icon: FaTools,
  },
  {
    key: "transport",
    num: 5,
    label: "Transport",
    subtitle: "Lorry, petrol, parking, ERP",
    footerLabel: "Claims & receipts",
    budgetField: "budgetTransport",
    accent: "#14b8a6",
    bgTint: "rgba(20, 184, 166, 0.12)",
    icon: FaTruck,
  },
  {
    key: "others",
    num: 6,
    label: "Others",
    subtitle: "Permits, PE / LEW fee, disposal, misc.",
    footerLabel: "Receipts",
    budgetField: "budgetOthers",
    accent: "#94a3b8",
    bgTint: "rgba(148, 163, 184, 0.12)",
    icon: FaFileInvoiceDollar,
  },
];

const COST_TYPE_BY_KEY = COST_TYPE_DEFS.reduce((acc, d) => {
  acc[d.key] = d;
  return acc;
}, {});

const fmt = (n) =>
  (parseFloat(n) || 0).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const fmtDmy = (isoDate) => {
  if (!isoDate) return "—";
  const s = String(isoDate).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  try {
    const dt = new Date(isoDate);
    if (Number.isNaN(dt.getTime())) return s;
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${dt.getFullYear()}`;
  } catch {
    return s;
  }
};

const escHtml = (val) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const ProjectExpenses = () => {
  const todayIso = new Date().toISOString().split("T")[0];

  const [initialDraft] = useState(() => loadSessionDraft("project_expenses"));
  const [projects, setProjects] = useState([]);
  const [selectedProjectId, setSelectedProjectId] = useState(() => initialDraft?.selectedProjectId || null);
  const [activeProject, setActiveProject] = useState(null);
  const [gstRate, setGstRate] = useState(9.0);
  const [gstRegistered, setGstRegistered] = useState(true);
  const [overall, setOverall] = useState({
    projectCount: 0,
    totalContractValue: 0,
    totalCost: 0,
    totalProfit: 0,
    profitMargin: 0,
    alertProjectCount: 0,
  });

  const [sources, setSources] = useState({
    boqProjects: [],
    quotations: [],
    workCompletions: [],
    companyBills: [],
    purchaseOrders: [],
    staffClaims: [],
    employees: [],
  });

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [costTypeFilter, setCostTypeFilter] = useState("all");
  const [entrySearch, setEntrySearch] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  // Project create/edit modal
  const [showProjectModal, setShowProjectModal] = useState(() => Boolean(initialDraft?.showProjectModal));
  const [editingProject, setEditingProject] = useState(() => initialDraft?.editingProject || null);
  const emptyProjectForm = {
    projectNo: "",
    projectName: "",
    clientName: "",
    quotationNo: "",
    workCompletionNo: "",
    contractValue: "",
    budgetMaterials: "",
    budgetLabour: "",
    budgetSubcontractor: "",
    budgetEquipment: "",
    budgetTransport: "",
    budgetOthers: "",
    alertThreshold: "90",
    status: "active",
    notes: "",
  };
  const [projectForm, setProjectForm] = useState(() => initialDraft?.projectForm || emptyProjectForm);

  // Expense item add/edit modal
  const [showItemModal, setShowItemModal] = useState(() => Boolean(initialDraft?.showItemModal));
  const [editingItem, setEditingItem] = useState(() => initialDraft?.editingItem || null);
  const emptyItemForm = useMemo(
    () => ({
      projectNo: "",
      costType: "materials",
      expenseDate: todayIso,
      vendorOrWorker: "",
      referenceNo: "",
      description: "",
      workersCount: "1",
      daysOrQty: "1",
      unitRate: "",
      amountExclGst: "",
      gstAmount: "0",
      notes: "",
      existingReceiptPath: "",
      existingReceiptName: "",
      clearReceipt: false,
    }),
    [todayIso]
  );
  const [itemForm, setItemForm] = useState(() => initialDraft?.itemForm || emptyItemForm);
  const [receiptFile, setReceiptFile] = useState(null);

  // Import / Sync modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importTab, setImportTab] = useState("bills"); // bills | pos | claims | wc
  const [selectedImportKeys, setSelectedImportKeys] = useState({});
  const [wcForm, setWcForm] = useState({
    wcId: "",
    workersCount: "2",
    daysOrQty: "1",
    unitRate: "150",
    vendorOrWorker: "Site Workers",
    expenseDate: todayIso,
    description: "",
  });

  // Persist form drafts across module switches
  useEffect(() => {
    if (showProjectModal || showItemModal) {
      saveSessionDraft("project_expenses", {
        selectedProjectId,
        showProjectModal,
        editingProject,
        projectForm,
        showItemModal,
        editingItem,
        itemForm,
      });
    } else {
      clearSessionDraft("project_expenses");
    }
  }, [
    selectedProjectId,
    showProjectModal,
    editingProject,
    projectForm,
    showItemModal,
    editingItem,
    itemForm,
  ]);

  const loadProjects = useCallback(async (preferredId = null) => {
    setLoading(true);
    setErr("");
    try {
      const res = await axios.get(`${API}/api/project-expenses`, {
        params: { search, status: statusFilter },
      });
      const list = Array.isArray(res.data?.projects) ? res.data.projects : [];
      setProjects(list);
      if (res.data?.gstRate !== undefined) setGstRate(Number(res.data.gstRate));
      if (res.data?.gstRegistered !== undefined) setGstRegistered(Boolean(res.data.gstRegistered));
      if (res.data?.overall) setOverall(res.data.overall);

      const targetId = preferredId || selectedProjectId;
      const chosen = list.find((p) => p.id === targetId) || list[0] || null;
      if (chosen) {
        setSelectedProjectId(chosen.id);
        const detailRes = await axios.get(`${API}/api/project-expenses/${chosen.id}`);
        setActiveProject(detailRes.data);
      } else {
        setActiveProject(null);
      }
    } catch (e) {
      setErr(e?.response?.data?.error || "Failed to load project expenses.");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, selectedProjectId]);

  const loadSources = useCallback(async () => {
    try {
      const res = await axios.get(`${API}/api/project-expenses/sources`);
      if (res.data) {
        setSources({
          boqProjects: res.data.boqProjects || [],
          quotations: res.data.quotations || [],
          workCompletions: res.data.workCompletions || [],
          companyBills: res.data.companyBills || [],
          purchaseOrders: res.data.purchaseOrders || [],
          staffClaims: res.data.staffClaims || [],
          employees: res.data.employees || [],
        });
        if (res.data.gstRate !== undefined) setGstRate(Number(res.data.gstRate));
        if (res.data.gstRegistered !== undefined) setGstRegistered(Boolean(res.data.gstRegistered));
      }
    } catch (_) {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  const selectProject = async (projId) => {
    setSelectedProjectId(projId);
    setCostTypeFilter("all");
    try {
      const res = await axios.get(`${API}/api/project-expenses/${projId}`);
      setActiveProject(res.data);
    } catch (e) {
      setErr(e?.response?.data?.error || "Failed to load project details.");
    }
  };

  const refreshActiveProject = async (projId = activeProject?.id) => {
    await loadProjects(projId);
    await loadSources();
  };

  // ── Project CRUD ──
  const openNewProjectModal = () => {
    setEditingProject(null);
    setProjectForm(emptyProjectForm);
    setErr("");
    setShowProjectModal(true);
  };

  const openEditProjectModal = (proj = activeProject) => {
    if (!proj) return;
    setEditingProject(proj);
    setProjectForm({
      projectNo: proj.projectNo || "",
      projectName: proj.projectName || "",
      clientName: proj.clientName || "",
      quotationNo: proj.quotationNo || "",
      workCompletionNo: proj.workCompletionNo || "",
      contractValue: String(proj.contractValue ?? ""),
      budgetMaterials: String(proj.budgetMaterials ?? ""),
      budgetLabour: String(proj.budgetLabour ?? ""),
      budgetSubcontractor: String(proj.budgetSubcontractor ?? ""),
      budgetEquipment: String(proj.budgetEquipment ?? ""),
      budgetTransport: String(proj.budgetTransport ?? ""),
      budgetOthers: String(proj.budgetOthers ?? ""),
      alertThreshold: String(proj.alertThreshold ?? "90"),
      status: proj.status || "active",
      notes: proj.notes || "",
    });
    setErr("");
    setShowProjectModal(true);
  };

  const applyBoqProjectPreset = (boqNo) => {
    const found = sources.boqProjects.find((p) => p.projectNo === boqNo);
    if (!found) return;
    setProjectForm((prev) => ({
      ...prev,
      projectNo: found.projectNo || prev.projectNo,
      projectName: found.projectName || prev.projectName,
      clientName: found.clientName || prev.clientName,
      contractValue: found.contractValue > 0 ? String(found.contractValue) : prev.contractValue,
    }));
  };

  const applyQuotationPreset = (qtNo) => {
    const found = sources.quotations.find((q) => q.quotationNumber === qtNo);
    if (!found) return;
    setProjectForm((prev) => ({
      ...prev,
      quotationNo: found.quotationNumber || "",
      projectName: found.projectName || prev.projectName,
      clientName: found.clientName || prev.clientName,
      contractValue: String(found.subtotal || found.total || prev.contractValue || ""),
    }));
  };

  const saveProject = async (e) => {
    e.preventDefault();
    if (!projectForm.projectName.trim()) {
      setErr("Project Name is required.");
      return;
    }
    setSaving(true);
    setErr("");
    try {
      const payload = {
        ...projectForm,
        contractValue: parseFloat(projectForm.contractValue) || 0,
        budgetMaterials: parseFloat(projectForm.budgetMaterials) || 0,
        budgetLabour: parseFloat(projectForm.budgetLabour) || 0,
        budgetSubcontractor: parseFloat(projectForm.budgetSubcontractor) || 0,
        budgetEquipment: parseFloat(projectForm.budgetEquipment) || 0,
        budgetTransport: parseFloat(projectForm.budgetTransport) || 0,
        budgetOthers: parseFloat(projectForm.budgetOthers) || 0,
        alertThreshold: projectForm.alertThreshold === "" ? 90 : parseFloat(projectForm.alertThreshold),
      };
      let savedProj;
      if (editingProject) {
        const res = await axios.put(`${API}/api/project-expenses/${editingProject.id}`, payload);
        savedProj = res.data?.project;
        setOk(`Updated project ${savedProj?.projectNo || ""}`);
      } else {
        const res = await axios.post(`${API}/api/project-expenses`, payload);
        savedProj = res.data?.project;
        setOk(`Created project ${savedProj?.projectNo || ""}`);
      }
      setShowProjectModal(false);
      setEditingProject(null);
      clearSessionDraft("project_expenses");
      await refreshActiveProject(savedProj?.id);
    } catch (e2) {
      setErr(e2?.response?.data?.error || "Failed to save project.");
    } finally {
      setSaving(false);
    }
  };

  const deleteProject = async (proj = activeProject) => {
    if (!proj) return;
    if (!window.confirm(`Delete project "${proj.projectName} (${proj.projectNo})" and all its recorded expenses?`)) {
      return;
    }
    setErr("");
    try {
      await axios.delete(`${API}/api/project-expenses/${proj.id}`);
      setOk(`Deleted project ${proj.projectNo}`);
      setSelectedProjectId(null);
      await refreshActiveProject(null);
    } catch (e) {
      setErr(e?.response?.data?.error || "Failed to delete project.");
    }
  };

  // ── Expense Item CRUD ──
  const openAddItemModal = (presetCostType = "materials") => {
    if (!activeProject) return;
    setEditingItem(null);
    setReceiptFile(null);
    setItemForm({
      ...emptyItemForm,
      projectNo: activeProject.projectNo || "",
      costType: presetCostType,
      expenseDate: todayIso,
      workersCount: presetCostType === "labour" ? "1" : "1",
      daysOrQty: "1",
      unitRate: "",
      amountExclGst: "",
      gstAmount: "0",
    });
    setErr("");
    setShowItemModal(true);
  };

  const openEditItemModal = (item) => {
    setEditingItem(item);
    setReceiptFile(null);
    setItemForm({
      projectNo: item.projectNo || activeProject?.projectNo || "",
      costType: item.costType || "materials",
      expenseDate: (item.expenseDate || todayIso).slice(0, 10),
      vendorOrWorker: item.vendorOrWorker || "",
      referenceNo: item.referenceNo || "",
      description: item.description || "",
      workersCount: String(item.workersCount ?? 1),
      daysOrQty: String(item.daysOrQty ?? 1),
      unitRate: item.unitRate ? String(item.unitRate) : "",
      amountExclGst: String(item.amountExclGst ?? ""),
      gstAmount: String(item.gstAmount ?? 0),
      notes: item.notes || "",
      existingReceiptPath: item.receiptPath || "",
      existingReceiptName: item.receiptName || "",
      clearReceipt: false,
    });
    setErr("");
    setShowItemModal(true);
  };

  const updateCalcField = (field, value) => {
    setItemForm((prev) => {
      const next = { ...prev, [field]: value };
      const w = parseFloat(next.workersCount) || 0;
      const d = parseFloat(next.daysOrQty) || 0;
      const r = parseFloat(next.unitRate) || 0;
      if ((next.costType === "labour" || next.costType === "equipment") && r > 0 && d > 0) {
        const mult = next.costType === "labour" ? (w > 0 ? w : 1) : 1;
        next.amountExclGst = (mult * d * r).toFixed(2);
      }
      return next;
    });
  };

  const saveItem = async (e) => {
    e.preventDefault();
    if (!activeProject) return;
    setSaving(true);
    setErr("");
    try {
      const fd = new FormData();
      fd.append("projectNo", itemForm.projectNo || activeProject.projectNo);
      fd.append("costType", itemForm.costType);
      fd.append("expenseDate", itemForm.expenseDate || todayIso);
      fd.append("vendorOrWorker", itemForm.vendorOrWorker);
      fd.append("referenceNo", itemForm.referenceNo);
      fd.append("description", itemForm.description);
      fd.append("workersCount", itemForm.workersCount || "1");
      fd.append("daysOrQty", itemForm.daysOrQty || "1");
      fd.append("unitRate", itemForm.unitRate || "0");
      fd.append("amountExclGst", itemForm.amountExclGst || "0");
      fd.append("gstAmount", itemForm.gstAmount || "0");
      fd.append("notes", itemForm.notes);
      if (itemForm.clearReceipt) fd.append("clearReceipt", "true");
      if (receiptFile) fd.append("receipt", receiptFile);

      if (editingItem) {
        const res = await axios.put(
          `${API}/api/project-expenses/${activeProject.id}/items/${editingItem.id}`,
          fd,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
        setActiveProject(res.data.project);
        setOk("Expense entry updated.");
      } else {
        const res = await axios.post(
          `${API}/api/project-expenses/${activeProject.id}/items`,
          fd,
          { headers: { "Content-Type": "multipart/form-data" } }
        );
        setActiveProject(res.data.project);
        setOk("Expense entry recorded.");
      }
      setShowItemModal(false);
      setEditingItem(null);
      setReceiptFile(null);
      clearSessionDraft("project_expenses");
      await loadProjects(activeProject.id);
    } catch (e2) {
      setErr(e2?.response?.data?.error || "Failed to save expense entry.");
    } finally {
      setSaving(false);
    }
  };

  const deleteItem = async (item) => {
    if (!activeProject) return;
    if (!window.confirm(`Delete this ${item.costTypeLabel} entry ($${fmt(item.effectiveCost)})?`)) return;
    try {
      const res = await axios.delete(`${API}/api/project-expenses/${activeProject.id}/items/${item.id}`);
      setActiveProject(res.data.project);
      setOk("Expense entry removed.");
      await loadProjects(activeProject.id);
    } catch (e) {
      setErr(e?.response?.data?.error || "Failed to delete expense item.");
    }
  };

  // ── Import / Sync from Purchase Bills, POs, Staff Claims, Work Completions ──
  const importedSourceSet = useMemo(() => {
    const s = new Set();
    (activeProject?.items || []).forEach((it) => {
      if (it.sourceModule && it.sourceId != null) {
        s.add(`${it.sourceModule}:${it.sourceId}`);
      }
    });
    return s;
  }, [activeProject]);

  const toggleImportRow = (key) => {
    setSelectedImportKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleConfirmImport = async () => {
    if (!activeProject) return;
    const payloadItems = [];

    if (importTab === "bills") {
      sources.companyBills.forEach((b) => {
        const k = `company_bill:${b.id}`;
        if (selectedImportKeys[k]) {
          payloadItems.push({
            sourceModule: "company_bill",
            sourceId: b.id,
            costType: b.suggestedCostType || "materials",
            expenseDate: b.billDate || todayIso,
            vendorOrWorker: b.vendorName,
            referenceNo: b.billNo,
            description: b.description || b.category,
            amountExclGst: b.amountExclGst,
            gstAmount: b.gstPaid,
          });
        }
      });
    } else if (importTab === "pos") {
      sources.purchaseOrders.forEach((po) => {
        const k = `purchase_order:${po.id}`;
        if (selectedImportKeys[k]) {
          const gstDiff = Math.max(0, (po.total || 0) - (po.subtotal || 0));
          payloadItems.push({
            sourceModule: "purchase_order",
            sourceId: po.id,
            costType: "materials",
            expenseDate: po.poDate || todayIso,
            vendorOrWorker: po.supplierName,
            referenceNo: po.poNumber,
            description: po.yourQuoteRef ? `PO (${po.yourQuoteRef})` : `Purchase Order ${po.poNumber}`,
            amountExclGst: po.subtotal || po.total || 0,
            gstAmount: gstDiff,
          });
        }
      });
    } else if (importTab === "claims") {
      sources.staffClaims.forEach((ln) => {
        const k = `staff_claim:${ln.id}`;
        if (selectedImportKeys[k]) {
          payloadItems.push({
            sourceModule: "staff_claim",
            sourceId: ln.id,
            costType: ln.suggestedCostType || "transport",
            expenseDate: ln.date || todayIso,
            vendorOrWorker: ln.employeeName,
            referenceNo: ln.receiptNo || ln.claimRef,
            description: ln.description || ln.category,
            amountExclGst: ln.amount || 0,
            gstAmount: 0,
          });
        }
      });
    } else if (importTab === "wc") {
      const wc = sources.workCompletions.find((w) => String(w.id) === String(wcForm.wcId));
      const men = parseFloat(wcForm.workersCount) || 1;
      const days = parseFloat(wcForm.daysOrQty) || 1;
      const rate = parseFloat(wcForm.unitRate) || 0;
      const amt = Math.round(men * days * rate * 100) / 100;
      if (!wc) {
        setErr("Select a Work Completion Report first.");
        return;
      }
      if (rate <= 0) {
        setErr("Enter a daily rate greater than 0.");
        return;
      }
      payloadItems.push({
        sourceModule: "work_completion",
        sourceId: wc.id,
        costType: "labour",
        expenseDate: wcForm.expenseDate || wc.doDate || todayIso,
        vendorOrWorker: wcForm.vendorOrWorker || "Site Workers",
        referenceNo: wc.doNumber,
        description: wcForm.description || `Site labour per ${wc.doNumber} (${men} men × ${days} days × $${rate})`,
        workersCount: men,
        daysOrQty: days,
        unitRate: rate,
        amountExclGst: amt,
        gstAmount: 0,
      });
    }

    if (payloadItems.length === 0) {
      setErr("Select at least one record to import.");
      return;
    }

    setSaving(true);
    setErr("");
    try {
      const res = await axios.post(
        `${API}/api/project-expenses/${activeProject.id}/import-items`,
        { items: payloadItems }
      );
      setActiveProject(res.data.project);
      setSelectedImportKeys({});
      setShowImportModal(false);
      setOk(`Imported ${res.data.added || 0} item(s)${res.data.skipped ? `, skipped ${res.data.skipped} duplicate(s)` : ""}.`);
      await loadProjects(activeProject.id);
    } catch (e) {
      setErr(e?.response?.data?.error || "Failed to import items.");
    } finally {
      setSaving(false);
    }
  };

  // Sync bills already tagged with activeProject.projectNo
  const handleQuickSyncTaggedBills = async () => {
    if (!activeProject) return;
    const pNo = (activeProject.projectNo || "").trim().toLowerCase();
    const matchedBills = sources.companyBills.filter(
      (b) => (b.projectNo || "").trim().toLowerCase() === pNo && !importedSourceSet.has(`company_bill:${b.id}`)
    );
    const matchedClaims = sources.staffClaims.filter(
      (ln) => (ln.project || "").trim().toLowerCase() === pNo && !importedSourceSet.has(`staff_claim:${ln.id}`)
    );
    const payloadItems = [
      ...matchedBills.map((b) => ({
        sourceModule: "company_bill",
        sourceId: b.id,
        costType: b.suggestedCostType || "materials",
        expenseDate: b.billDate || todayIso,
        vendorOrWorker: b.vendorName,
        referenceNo: b.billNo,
        description: b.description || b.category,
        amountExclGst: b.amountExclGst,
        gstAmount: b.gstPaid,
      })),
      ...matchedClaims.map((ln) => ({
        sourceModule: "staff_claim",
        sourceId: ln.id,
        costType: ln.suggestedCostType || "transport",
        expenseDate: ln.date || todayIso,
        vendorOrWorker: ln.employeeName,
        referenceNo: ln.receiptNo || ln.claimRef,
        description: ln.description || ln.category,
        amountExclGst: ln.amount || 0,
        gstAmount: 0,
      })),
    ];
    if (payloadItems.length === 0) {
      setShowImportModal(true);
      return;
    }
    setSaving(true);
    try {
      const res = await axios.post(
        `${API}/api/project-expenses/${activeProject.id}/import-items`,
        { items: payloadItems }
      );
      setActiveProject(res.data.project);
      setOk(`Synced ${res.data.added || 0} tagged bill/claim record(s) into ${activeProject.projectNo}.`);
      await loadProjects(activeProject.id);
    } catch (e) {
      setErr(e?.response?.data?.error || "Failed to sync tagged records.");
    } finally {
      setSaving(false);
    }
  };

  // Filtered expense items for active project
  const filteredItems = useMemo(() => {
    const items = activeProject?.items || [];
    return items.filter((it) => {
      if (costTypeFilter !== "all" && it.costType !== costTypeFilter) return false;
      if (entrySearch.trim()) {
        const s = entrySearch.trim().toLowerCase();
        const hay = `${it.vendorOrWorker} ${it.referenceNo} ${it.description} ${it.projectNo} ${it.costTypeLabel}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [activeProject, costTypeFilter, entrySearch]);

  // Helper to build a helpful breakdown summary inside cards (e.g. "3 men × 10 days × $150")
  const getCostCardFootnote = (def) => {
    const items = (activeProject?.items || []).filter((i) => i.costType === def.key);
    const cnt = activeProject?.summary?.counts?.[def.key] || 0;
    if (def.key === "labour" && items.length === 1 && items[0].unitRate > 0) {
      const i = items[0];
      return `${i.workersCount} men × ${i.daysOrQty} days × $${fmt(i.unitRate)}`;
    }
    if (def.key === "equipment" && items.length === 1 && items[0].unitRate > 0) {
      const i = items[0];
      return `${i.daysOrQty} days × $${fmt(i.unitRate)}`;
    }
    return cnt > 0 ? `${def.footerLabel} (${cnt})` : def.footerLabel;
  };

  // ── Print Project Cost & Profitability Report ──
  const handlePrintReport = () => {
    if (!activeProject) return;
    const sum = activeProject.summary || {};
    const items = activeProject.items || [];
    const equipPlusOthersBudget =
      (sum.budgets?.equipment || 0) + (sum.budgets?.transport || 0) + (sum.budgets?.others || 0);
    const equipPlusOthersActual =
      (sum.actuals?.equipment || 0) + (sum.actuals?.transport || 0) + (sum.actuals?.others || 0);

    const bvaRowsHtml = (sum.budgetVsActual || [])
      .map((row) => {
        const diffText =
          row.difference > 0
            ? `+$${fmt(row.difference)} over`
            : row.difference < 0 && row.budget > 0
            ? `-$${fmt(Math.abs(row.difference))} saved`
            : `$${fmt(row.difference)}`;
        const diffColor = row.difference > 0 ? "#b91c1c" : row.difference < 0 && row.budget > 0 ? "#15803d" : "#334155";
        return `
          <tr>
            <td><strong>${escHtml(row.label)}</strong></td>
            <td style="text-align:right;">$${fmt(row.budget)}</td>
            <td style="text-align:right;">$${fmt(row.actual)}</td>
            <td style="text-align:right;">${row.budget > 0 ? `${row.pctUsed}%` : "—"}</td>
            <td style="text-align:right; font-weight:700; color:${diffColor};">${diffText}</td>
          </tr>
        `;
      })
      .join("");

    const itemRowsHtml = items
      .map(
        (it, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${fmtDmy(it.expenseDate)}</td>
            <td>${escHtml(it.costTypeLabel)}</td>
            <td>${escHtml(it.vendorOrWorker || "—")}</td>
            <td>${escHtml(it.referenceNo || "—")}</td>
            <td>${escHtml(it.description || "—")}${
          (it.costType === "labour" || it.costType === "equipment") && it.unitRate > 0
            ? `<div style="font-size:8pt;color:#475569;">(${it.costType === "labour" ? `${it.workersCount} men × ` : ""}${it.daysOrQty} days × $${fmt(it.unitRate)})</div>`
            : ""
        }</td>
            <td style="text-align:right;">$${fmt(it.amountExclGst)}</td>
            <td style="text-align:right;">$${fmt(it.gstAmount)}</td>
            <td style="text-align:right; font-weight:700;">$${fmt(it.effectiveCost)}</td>
          </tr>
        `
      )
      .join("");

    const totalDiff = (sum.totalCost || 0) - (sum.totalBudget || 0);
    const totalDiffLabel =
      sum.totalBudget > 0 && Math.abs(totalDiff) < 0.01
        ? "On budget ✓"
        : totalDiff > 0
        ? `+$${fmt(totalDiff)} over`
        : sum.totalBudget > 0
        ? `-$${fmt(Math.abs(totalDiff))} saved`
        : `$${fmt(totalDiff)}`;

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>PowerQmax_Project_Expenses_${escHtml(activeProject.projectNo)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; font-size: 9.5pt; background: #fff; }
    ${COMPANY_STAMP_CSS}
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b3b75; padding-bottom: 8px; margin-bottom: 10px; }
    .hdr-mid { text-align: center; flex: 1; padding: 0 10px; }
    .hdr-mid h1 { margin: 0; font-size: 14pt; color: #0b3b75; letter-spacing: 0.4px; }
    .hdr-mid p { margin: 2px 0; font-size: 8pt; color: #475569; }
    .title-bar { text-align: center; font-size: 12pt; font-weight: 800; color: #0b3b75; letter-spacing: 0.6px; margin: 6px 0 10px; text-transform: uppercase; }
    .meta-grid { width: 100%; border-collapse: collapse; margin-bottom: 10px; font-size: 8.8pt; }
    .meta-grid td { border: 1px solid #cbd5e1; padding: 4px 8px; }
    .meta-lbl { background: #eff6ff; font-weight: 700; color: #1e3a8a; width: 17%; }
    .formula-box { display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 6px; padding: 10px 14px; margin-bottom: 12px; }
    .f-card { flex: 1; text-align: center; border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 8px; background: #fff; }
    .f-lbl { font-size: 7.8pt; font-weight: 700; color: #475569; text-transform: uppercase; }
    .f-val { font-size: 13pt; font-weight: 800; margin-top: 2px; }
    .f-op { font-size: 15pt; font-weight: 800; color: #64748b; }
    .sec-h { font-size: 9.8pt; font-weight: 800; color: #0b3b75; margin: 10px 0 5px; text-transform: uppercase; }
    .cost-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 8px; }
    .cost-card { border: 1px solid #cbd5e1; border-radius: 5px; padding: 7px 9px; background: #fff; }
    .cost-card-title { font-weight: 700; font-size: 9pt; color: #0f172a; }
    .cost-card-sub { font-size: 7.5pt; color: #64748b; margin: 2px 0 4px; }
    .cost-card-val { font-weight: 800; font-size: 10.5pt; color: #0b3b75; text-align: right; }
    .tbl { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 8.5pt; }
    .tbl th { background: #0b3b75; color: #fff; padding: 6px 7px; text-align: left; border: 1px solid #0b3b75; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .tbl td { border: 1px solid #cbd5e1; padding: 5px 7px; vertical-align: top; }
    .tbl tfoot td { background: #0b3b75; color: #fff; font-weight: 700; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .footer-sign { display: flex; justify-content: flex-end; margin-top: 16px; }
  </style>
</head>
<body>
  <div class="hdr">
    <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" style="height:52px;object-fit:contain;" />
    <div class="hdr-mid">
      <h1>POWERQ MAX ENGINEERING PTE LTD</h1>
      <p style="color:#0284c7;font-weight:700;">Electrical &bull; BMS &bull; ELV &amp; Security &bull; Fire Alarm &bull; Renovation &bull; IT</p>
      <p>UEN: 202649167W | 10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</p>
      <p>Tel: +65 9860 4001 | Email: powerqmaxengineering@gmail.com</p>
    </div>
    <img src="${BCA_LOGO_BASE64}" alt="BCA" style="height:48px;object-fit:contain;" />
  </div>

  <div class="title-bar">Project Expenses &amp; Profitability Report</div>

  <table class="meta-grid">
    <tr>
      <td class="meta-lbl">Project No.</td><td><strong>${escHtml(activeProject.projectNo)}</strong></td>
      <td class="meta-lbl">Project Name</td><td><strong>${escHtml(activeProject.projectName)}</strong></td>
    </tr>
    <tr>
      <td class="meta-lbl">Client Name</td><td>${escHtml(activeProject.clientName || "—")}</td>
      <td class="meta-lbl">Quotation / WC Ref</td><td>${escHtml(activeProject.quotationNo || "—")} / ${escHtml(activeProject.workCompletionNo || "—")}</td>
    </tr>
    <tr>
      <td class="meta-lbl">GST Rule</td><td colspan="3">${gstRegistered ? "GST Registered — Project costs calculated excluding claimable GST" : "Not GST Registered — GST paid is included in project cost"}</td>
    </tr>
  </table>

  <div class="formula-box">
    <div class="f-card" style="border-color:#2563eb;">
      <div class="f-lbl">Contract Value (Before GST)</div>
      <div class="f-val" style="color:#1d4ed8;">$${fmt(sum.contractValue)}</div>
    </div>
    <div class="f-op">&minus;</div>
    <div class="f-card" style="border-color:#d97706;">
      <div class="f-lbl">Total Cost (1+2+3+4+5+6)</div>
      <div class="f-val" style="color:#b45309;">$${fmt(sum.totalCost)}</div>
    </div>
    <div class="f-op">=</div>
    <div class="f-card" style="border-color:${(sum.profit || 0) >= 0 ? "#16a34a" : "#dc2626"};">
      <div class="f-lbl">Profit (Margin %)</div>
      <div class="f-val" style="color:${(sum.profit || 0) >= 0 ? "#15803d" : "#b91c1c"};">$${fmt(sum.profit)} (${sum.profitMargin || 0}%)</div>
    </div>
  </div>

  <div class="sec-h">The 6 Types of Project Cost</div>
  <div class="cost-grid">
    ${COST_TYPE_DEFS.map(
      (d) => `
      <div class="cost-card" style="border-left: 3.5px solid ${d.accent};">
        <div class="cost-card-title">${d.num}. ${escHtml(d.label)}</div>
        <div class="cost-card-sub">${escHtml(d.subtitle)}</div>
        <div class="cost-card-val">$${fmt(sum.actuals?.[d.key] || 0)}</div>
      </div>`
    ).join("")}
  </div>

  <div class="sec-h">Budget vs Actual</div>
  <table class="tbl">
    <thead>
      <tr>
        <th>Cost Type</th>
        <th style="text-align:right;">Budget (Quote)</th>
        <th style="text-align:right;">Actual</th>
        <th style="text-align:right;">Used %</th>
        <th style="text-align:right;">Difference</th>
      </tr>
    </thead>
    <tbody>
      ${bvaRowsHtml}
      <tr style="background:#f8fafc;">
        <td><em>Equipment + Transport + Others (Grouped)</em></td>
        <td style="text-align:right;">$${fmt(equipPlusOthersBudget)}</td>
        <td style="text-align:right;">$${fmt(equipPlusOthersActual)}</td>
        <td style="text-align:right;">${equipPlusOthersBudget > 0 ? `${((equipPlusOthersActual / equipPlusOthersBudget) * 100).toFixed(1)}%` : "—"}</td>
        <td style="text-align:right;">$${fmt(equipPlusOthersActual - equipPlusOthersBudget)}</td>
      </tr>
    </tbody>
    <tfoot>
      <tr>
        <td>Total</td>
        <td style="text-align:right;">$${fmt(sum.totalBudget)}</td>
        <td style="text-align:right;">$${fmt(sum.totalCost)}</td>
        <td style="text-align:right;">${sum.totalBudget > 0 ? `${sum.totalPctUsed}%` : "—"}</td>
        <td style="text-align:right;">${totalDiffLabel}</td>
      </tr>
    </tfoot>
  </table>

  <div class="sec-h">Recorded Expense Entries (${items.length})</div>
  <table class="tbl">
    <thead>
      <tr>
        <th style="width:32px;text-align:center;">No.</th>
        <th>Date</th>
        <th>Cost Type</th>
        <th>Vendor / Worker</th>
        <th>Ref No.</th>
        <th>Description</th>
        <th style="text-align:right;">Excl. GST</th>
        <th style="text-align:right;">GST</th>
        <th style="text-align:right;">Project Cost</th>
      </tr>
    </thead>
    <tbody>
      ${
        itemRowsHtml ||
        `<tr><td colspan="9" style="text-align:center;padding:12px;color:#64748b;">No expense entries recorded for this project yet.</td></tr>`
      }
    </tbody>
    <tfoot>
      <tr>
        <td colspan="8" style="text-align:right;">TOTAL PROJECT COST</td>
        <td style="text-align:right;">$${fmt(sum.totalCost)}</td>
      </tr>
    </tfoot>
  </table>

  <div class="footer-sign">
    ${renderCompanyStampBlock()}
  </div>
</body>
</html>`;

    printDocumentHtml(html, `PowerQmax_Project_Expenses_${activeProject.projectNo}`);
  };

  // Computed previews inside modals
  const modalEffectiveCost = useMemo(() => {
    const excl = parseFloat(itemForm.amountExclGst) || 0;
    const gst = parseFloat(itemForm.gstAmount) || 0;
    return gstRegistered ? excl : excl + gst;
  }, [itemForm.amountExclGst, itemForm.gstAmount, gstRegistered]);

  const modalTotalBudget = useMemo(() => {
    return (
      (parseFloat(projectForm.budgetMaterials) || 0) +
      (parseFloat(projectForm.budgetLabour) || 0) +
      (parseFloat(projectForm.budgetSubcontractor) || 0) +
      (parseFloat(projectForm.budgetEquipment) || 0) +
      (parseFloat(projectForm.budgetTransport) || 0) +
      (parseFloat(projectForm.budgetOthers) || 0)
    );
  }, [projectForm]);

  const sum = activeProject?.summary || {
    contractValue: 0,
    totalCost: 0,
    totalBudget: 0,
    budgetDiff: 0,
    profit: 0,
    profitMargin: 0,
    actuals: {},
    budgets: {},
    counts: {},
    budgetVsActual: [],
    alerts: [],
    totalPctUsed: 0,
  };

  const taggedBillMatches = useMemo(() => {
    if (!activeProject) return 0;
    const pNo = (activeProject.projectNo || "").trim().toLowerCase();
    const billCnt = sources.companyBills.filter(
      (b) => (b.projectNo || "").trim().toLowerCase() === pNo && !importedSourceSet.has(`company_bill:${b.id}`)
    ).length;
    const claimCnt = sources.staffClaims.filter(
      (ln) => (ln.project || "").trim().toLowerCase() === pNo && !importedSourceSet.has(`staff_claim:${ln.id}`)
    ).length;
    return billCnt + claimCnt;
  }, [activeProject, sources, importedSourceSet]);

  return (
    <div style={styles.page}>
      {/* Top Toolbar */}
      <div style={styles.topHeader}>
        <div>
          <h1 style={styles.pageTitle}>
            <FaCoins style={{ color: "#38bdf8" }} /> Project Expenses
          </h1>
          <p style={styles.pageSub}>
            Track all 6 project cost types, compare Budget vs Actual, and monitor project profit &amp; margin
          </p>
        </div>
        <div style={styles.headerActions}>
          <button type="button" onClick={() => refreshActiveProject()} style={styles.btnSecondary}>
            <FaSyncAlt /> Refresh
          </button>
          {activeProject && (
            <>
              <button
                type="button"
                onClick={handleQuickSyncTaggedBills}
                style={{
                  ...styles.btnSecondary,
                  borderColor: taggedBillMatches > 0 ? "#10b981" : "#334155",
                  color: taggedBillMatches > 0 ? "#34d399" : "#e2e8f0",
                }}
              >
                <FaDownload />{" "}
                {taggedBillMatches > 0 ? `Sync Tagged (${taggedBillMatches})` : "Import Bills / Claims"}
              </button>
              <button type="button" onClick={() => openEditProjectModal(activeProject)} style={styles.btnSecondary}>
                <Pencil size={14} /> Edit Project &amp; Budgets
              </button>
              <button type="button" onClick={handlePrintReport} style={styles.btnSecondary}>
                <FaPrint /> Print Report
              </button>
              <button type="button" onClick={() => openAddItemModal("materials")} style={styles.btnSuccess}>
                <FaPlus /> Record Expense
              </button>
            </>
          )}
          <button type="button" onClick={openNewProjectModal} style={styles.btnPrimary}>
            <FaPlus /> New Project
          </button>
        </div>
      </div>

      {/* Feedback alerts */}
      {err && (
        <div style={styles.alertError}>
          <span>{err}</span>
          <button type="button" onClick={() => setErr("")} style={styles.closeIconBtn}>
            <FaTimes />
          </button>
        </div>
      )}
      {ok && (
        <div style={styles.alertOk}>
          <span>{ok}</span>
          <button type="button" onClick={() => setOk("")} style={styles.closeIconBtn}>
            <FaTimes />
          </button>
        </div>
      )}

      {/* Portfolio KPI Summary + Project Filter & Selector */}
      <div style={styles.selectorPanel}>
        <div style={styles.selectorControls}>
          <div style={styles.searchWrap}>
            <FaSearch style={{ color: "#64748b" }} />
            <input
              type="text"
              placeholder="Search project no., name, client..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={styles.searchInput}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={styles.selectSmall}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="completed">Completed</option>
            <option value="on_hold">On Hold</option>
          </select>
          <div style={styles.portfolioMiniStats}>
            <span>Projects: <strong>{overall.projectCount}</strong></span>
            <span>Contract Total: <strong style={{ color: "#60a5fa" }}>${fmt(overall.totalContractValue)}</strong></span>
            <span>Cost Total: <strong style={{ color: "#fbbf24" }}>${fmt(overall.totalCost)}</strong></span>
            <span>
              Net Profit:{" "}
              <strong style={{ color: overall.totalProfit >= 0 ? "#34d399" : "#f87171" }}>
                ${fmt(overall.totalProfit)} ({overall.profitMargin}%)
              </strong>
            </span>
          </div>
        </div>

        {/* Project Switcher Tabs */}
        {projects.length > 0 && (
          <div style={styles.projectTabs}>
            {projects.map((p) => {
              const isSelected = activeProject?.id === p.id;
              const hasAlerts = (p.summary?.alerts || []).length > 0;
              const prof = p.summary?.profit || 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectProject(p.id)}
                  style={{
                    ...styles.projectPill,
                    borderColor: isSelected ? "#38bdf8" : hasAlerts ? "#f59e0b" : "#334155",
                    background: isSelected ? "rgba(56, 189, 248, 0.16)" : "#0f172a",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                    <span style={{ fontWeight: "700", fontSize: "12px", color: "#38bdf8" }}>{p.projectNo}</span>
                    {hasAlerts && <FaExclamationTriangle size={11} color="#f59e0b" title="Budget alert" />}
                  </div>
                  <div style={{ fontSize: "12.5px", fontWeight: "600", color: "#f8fafc", textAlign: "left" }}>
                    {p.projectName}
                  </div>
                  <div style={{ fontSize: "11px", color: prof >= 0 ? "#34d399" : "#f87171", textAlign: "left" }}>
                    Profit: ${fmt(prof)} ({p.summary?.profitMargin || 0}%)
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State if no projects */}
      {!loading && !activeProject && (
        <div style={styles.emptyCard}>
          <FaCoins size={38} color="#38bdf8" style={{ marginBottom: "10px" }} />
          <h3 style={{ margin: "0 0 6px", color: "#f8fafc" }}>No Project Expense Trackers Yet</h3>
          <p style={{ margin: "0 0 16px", color: "#94a3b8", fontSize: "13.5px" }}>
            Create your first project to track Materials, Labour, Subcontractor, Equipment Rental, Transport &amp; Others against your Contract Value and Quote Budget.
          </p>
          <button type="button" onClick={openNewProjectModal} style={styles.btnPrimary}>
            <FaPlus /> Create Project Tracker
          </button>
        </div>
      )}

      {/* Active Project Workspace */}
      {activeProject && (
        <>
          {/* Title Banner + Formula Section ("Project Expenses — Did We Make Profit?") */}
          <div style={styles.mainCard}>
            <div style={styles.projectHeroHeader}>
              <div>
                <h2 style={styles.heroTitle}>
                  Project Expenses — <span style={{ color: "#38bdf8" }}>Did We Make Profit?</span>
                </h2>
                <p style={styles.heroSub}>
                  Project: <strong>{activeProject.projectName}</strong> ({activeProject.projectNo})
                  {activeProject.clientName ? ` · Client: ${activeProject.clientName}` : ""}
                  {activeProject.quotationNo ? ` · Quote: ${activeProject.quotationNo}` : ""}
                  {activeProject.workCompletionNo ? ` · WC: ${activeProject.workCompletionNo}` : ""}
                </p>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <span
                  style={{
                    ...styles.badgePill,
                    background: gstRegistered ? "rgba(16, 185, 129, 0.16)" : "rgba(245, 158, 11, 0.16)",
                    color: gstRegistered ? "#34d399" : "#fbbf24",
                    borderColor: gstRegistered ? "rgba(16, 185, 129, 0.4)" : "rgba(245, 158, 11, 0.4)",
                  }}
                >
                  {gstRegistered
                    ? `GST Registered (${gstRate}%): Costs Exclude GST`
                    : "Not GST Registered: GST Paid Included in Cost"}
                </span>
                <button
                  type="button"
                  onClick={() => deleteProject(activeProject)}
                  style={styles.btnDangerOutline}
                  title="Delete Project"
                >
                  <Trash2 size={13} /> Delete Project
                </button>
              </div>
            </div>

            {/* Overspending Alerts Banner */}
            {(sum.alerts || []).length > 0 && (
              <div style={styles.overspendBanner}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: "700", marginBottom: "6px" }}>
                  <FaExclamationTriangle /> Overspending Alerts (Threshold: {activeProject.alertThreshold || 90}%)
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "12.5px" }}>
                  {sum.alerts.map((a, idx) => (
                    <div key={idx} style={{ color: a.level === "danger" ? "#fca5a5" : "#fde68a" }}>
                      • {a.message}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* THE ONE FORMULA YOU NEED */}
            <div style={styles.formulaSection}>
              <div style={styles.formulaTitle}>THE ONE FORMULA YOU NEED</div>
              <div style={styles.formulaRow}>
                <div style={{ ...styles.formulaBox, borderColor: "#3b82f6", background: "rgba(59, 130, 246, 0.10)" }}>
                  <div style={{ ...styles.formulaBoxHead, color: "#60a5fa" }}>CONTRACT VALUE</div>
                  <div style={styles.formulaBoxNote}>customer pays (before GST)</div>
                  <div style={{ ...styles.formulaBoxAmount, color: "#93c5fd" }}>${fmt(sum.contractValue)}</div>
                </div>

                <div style={styles.formulaOp}>−</div>

                <div style={{ ...styles.formulaBox, borderColor: "#f59e0b", background: "rgba(245, 158, 11, 0.10)" }}>
                  <div style={{ ...styles.formulaBoxHead, color: "#fbbf24" }}>TOTAL COST</div>
                  <div style={styles.formulaBoxNote}>all project expenses</div>
                  <div style={{ ...styles.formulaBoxAmount, color: "#fcd34d" }}>${fmt(sum.totalCost)}</div>
                </div>

                <div style={styles.formulaOp}>=</div>

                <div
                  style={{
                    ...styles.formulaBox,
                    borderColor: (sum.profit || 0) >= 0 ? "#10b981" : "#ef4444",
                    background:
                      (sum.profit || 0) >= 0 ? "rgba(16, 185, 129, 0.10)" : "rgba(239, 68, 68, 0.12)",
                  }}
                >
                  <div
                    style={{
                      ...styles.formulaBoxHead,
                      color: (sum.profit || 0) >= 0 ? "#34d399" : "#f87171",
                    }}
                  >
                    {(sum.profit || 0) >= 0 ? "PROFIT" : "LOSS"}
                  </div>
                  <div style={styles.formulaBoxNote}>Margin = Profit ÷ Contract × 100</div>
                  <div
                    style={{
                      ...styles.formulaBoxAmount,
                      color: (sum.profit || 0) >= 0 ? "#6ee7b7" : "#fca5a5",
                    }}
                  >
                    ${fmt(sum.profit)}{" "}
                    <span style={{ fontSize: "15px", fontWeight: "700" }}>({sum.profitMargin || 0}%)</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: The 6 types of project cost */}
          <div style={styles.sectionBlock}>
            <div style={styles.sectionHeaderRow}>
              <h3 style={styles.sectionHeading}>The 6 types of project cost</h3>
              {costTypeFilter !== "all" && (
                <button
                  type="button"
                  onClick={() => setCostTypeFilter("all")}
                  style={styles.clearFilterBtn}
                >
                  Showing {COST_TYPE_BY_KEY[costTypeFilter]?.label} only — Click to show all
                </button>
              )}
            </div>

            <div style={styles.costGrid}>
              {COST_TYPE_DEFS.map((def) => {
                const Icon = def.icon;
                const amount = sum.actuals?.[def.key] || 0;
                const active = costTypeFilter === def.key;
                return (
                  <div
                    key={def.key}
                    onClick={() => setCostTypeFilter((prev) => (prev === def.key ? "all" : def.key))}
                    style={{
                      ...styles.costCard,
                      borderLeft: `4px solid ${def.accent}`,
                      borderColor: active ? def.accent : "#334155",
                      boxShadow: active ? `0 0 0 1px ${def.accent}` : "none",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "8px" }}>
                      <div>
                        <div style={styles.costCardTitle}>
                          <Icon size={13} style={{ color: def.accent }} />
                          <span>
                            {def.num}. {def.label}
                          </span>
                        </div>
                        <div style={styles.costCardSub}>{def.subtitle}</div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAddItemModal(def.key);
                        }}
                        style={{ ...styles.quickAddBtn, borderColor: def.accent, color: def.accent }}
                        title={`Add ${def.label} entry`}
                      >
                        <FaPlus size={10} /> Add
                      </button>
                    </div>

                    <div style={styles.costCardFooter}>
                      <span style={{ color: "#cbd5e1", fontSize: "12px", fontWeight: "600" }}>
                        {getCostCardFootnote(def)}
                      </span>
                      <span style={{ color: "#f8fafc", fontSize: "15px", fontWeight: "800" }}>
                        ${fmt(amount)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* TOTAL COST = 1 + 2 + 3 + 4 + 5 + 6 bar */}
            <div style={styles.totalCostBar}>
              <span>TOTAL COST = 1 + 2 + 3 + 4 + 5 + 6</span>
              <span style={{ color: "#fbbf24", fontSize: "17px", fontWeight: "800" }}>
                ${fmt(sum.totalCost)}
              </span>
            </div>
          </div>

          {/* Section 3: Budget vs Actual — catch overspending early */}
          <div style={styles.mainCard}>
            <div style={styles.sectionHeaderRow}>
              <h3 style={{ ...styles.sectionHeading, margin: 0 }}>
                Budget vs Actual — catch overspending early
              </h3>
              <button
                type="button"
                onClick={() => openEditProjectModal(activeProject)}
                style={styles.btnSecondarySmall}
              >
                <Pencil size={12} /> Set Quote Budgets
              </button>
            </div>

            <div style={{ overflowX: "auto", marginTop: "12px" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>COST TYPE</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>BUDGET (QUOTE)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>ACTUAL</th>
                    <th style={{ ...styles.th, width: "170px" }}>UTILIZATION</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>DIFFERENCE</th>
                  </tr>
                </thead>
                <tbody>
                  {(sum.budgetVsActual || []).map((row) => {
                    const threshold = activeProject.alertThreshold || 90;
                    const barColor =
                      row.isOver
                        ? "#ef4444"
                        : row.isWarning
                        ? "#f59e0b"
                        : row.budget > 0
                        ? "#10b981"
                        : "#64748b";
                    const diffLabel =
                      row.difference > 0
                        ? `+$${fmt(row.difference)} over`
                        : row.difference < 0 && row.budget > 0
                        ? `-$${fmt(Math.abs(row.difference))} saved`
                        : "$0.00";
                    const diffColor =
                      row.difference > 0
                        ? "#f87171"
                        : row.difference < 0 && row.budget > 0
                        ? "#34d399"
                        : "#cbd5e1";

                    return (
                      <tr key={row.costType} style={styles.tr}>
                        <td style={styles.td}>
                          <span style={{ fontWeight: "600", color: "#f8fafc" }}>{row.label}</span>
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#cbd5e1" }}>
                          ${fmt(row.budget)}
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#f8fafc" }}>
                          ${fmt(row.actual)}
                        </td>
                        <td style={styles.td}>
                          {row.budget > 0 ? (
                            <div>
                              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "11px", marginBottom: "3px" }}>
                                <span style={{ color: barColor, fontWeight: "700" }}>{row.pctUsed}%</span>
                                {row.isOver ? (
                                  <span style={{ color: "#f87171" }}>Over budget</span>
                                ) : row.isWarning ? (
                                  <span style={{ color: "#fbbf24" }}>≥{threshold}% alert</span>
                                ) : (
                                  <span style={{ color: "#94a3b8" }}>OK</span>
                                )}
                              </div>
                              <div style={styles.progressTrack}>
                                <div
                                  style={{
                                    ...styles.progressFill,
                                    width: `${Math.min(100, row.pctUsed)}%`,
                                    background: barColor,
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: "#64748b", fontSize: "11.5px" }}>No budget set</span>
                          )}
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: diffColor }}>
                          {diffLabel}
                        </td>
                      </tr>
                    );
                  })}

                  {/* Combined summary row like the reference image: Equipment + Transport + Others */}
                  {(() => {
                    const gBudget =
                      (sum.budgets?.equipment || 0) + (sum.budgets?.transport || 0) + (sum.budgets?.others || 0);
                    const gActual =
                      (sum.actuals?.equipment || 0) + (sum.actuals?.transport || 0) + (sum.actuals?.others || 0);
                    const gDiff = gActual - gBudget;
                    const gPct = gBudget > 0 ? ((gActual / gBudget) * 100).toFixed(1) : null;
                    return (
                      <tr style={{ ...styles.tr, background: "rgba(30, 41, 59, 0.45)" }}>
                        <td style={{ ...styles.td, color: "#94a3b8", fontStyle: "italic" }}>
                          Equipment + Transport + Others (Combined)
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#94a3b8" }}>${fmt(gBudget)}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#cbd5e1" }}>${fmt(gActual)}</td>
                        <td style={{ ...styles.td, color: "#94a3b8", fontSize: "11.5px" }}>
                          {gPct !== null ? `${gPct}%` : "—"}
                        </td>
                        <td
                          style={{
                            ...styles.td,
                            textAlign: "right",
                            fontWeight: "600",
                            color: gDiff > 0 ? "#f87171" : gDiff < 0 && gBudget > 0 ? "#34d399" : "#94a3b8",
                          }}
                        >
                          {gDiff > 0
                            ? `+$${fmt(gDiff)} over`
                            : gDiff < 0 && gBudget > 0
                            ? `-$${fmt(Math.abs(gDiff))} saved`
                            : "$0.00"}
                        </td>
                      </tr>
                    );
                  })()}
                </tbody>
                <tfoot>
                  <tr style={{ background: "#0b2447" }}>
                    <td style={{ ...styles.td, fontWeight: "800", color: "#ffffff" }}>Total</td>
                    <td style={{ ...styles.td, textAlign: "right", fontWeight: "800", color: "#ffffff" }}>
                      ${fmt(sum.totalBudget)}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right", fontWeight: "800", color: "#fbbf24" }}>
                      ${fmt(sum.totalCost)}
                    </td>
                    <td style={{ ...styles.td, fontWeight: "700", color: "#e2e8f0" }}>
                      {sum.totalBudget > 0 ? `${sum.totalPctUsed}% used` : "—"}
                    </td>
                    <td
                      style={{
                        ...styles.td,
                        textAlign: "right",
                        fontWeight: "800",
                        color:
                          sum.totalBudget > 0 && Math.abs(sum.budgetDiff) < 0.01
                            ? "#34d399"
                            : sum.budgetDiff > 0
                            ? "#f87171"
                            : "#34d399",
                      }}
                    >
                      {sum.totalBudget > 0 && Math.abs(sum.budgetDiff) < 0.01
                        ? "On budget ✓"
                        : sum.budgetDiff > 0
                        ? `+$${fmt(sum.budgetDiff)} over`
                        : sum.totalBudget > 0
                        ? `-$${fmt(Math.abs(sum.budgetDiff))} saved`
                        : "$0.00"}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Section 4: Expense Entries Ledger */}
          <div style={styles.mainCard}>
            <div style={styles.ledgerToolbar}>
              <div>
                <h3 style={{ ...styles.sectionHeading, margin: 0 }}>
                  Expense Entries ({filteredItems.length})
                </h3>
                <p style={{ margin: "2px 0 0", fontSize: "12px", color: "#94a3b8" }}>
                  Every bill, receipt, labour timesheet &amp; claim tagged to {activeProject.projectNo}
                </p>
              </div>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                <div style={styles.searchWrap}>
                  <FaSearch style={{ color: "#64748b" }} />
                  <input
                    type="text"
                    placeholder="Filter vendor, ref, description..."
                    value={entrySearch}
                    onChange={(e) => setEntrySearch(e.target.value)}
                    style={styles.searchInput}
                  />
                </div>
                <button type="button" onClick={() => setShowImportModal(true)} style={styles.btnSecondary}>
                  <FaDownload /> Import from Bills / Claims / WC
                </button>
                <button type="button" onClick={() => openAddItemModal(costTypeFilter === "all" ? "materials" : costTypeFilter)} style={styles.btnPrimary}>
                  <FaPlus /> Record Expense
                </button>
              </div>
            </div>

            {/* Filter pills */}
            <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", margin: "12px 0" }}>
              <button
                type="button"
                onClick={() => setCostTypeFilter("all")}
                style={{
                  ...styles.filterChip,
                  background: costTypeFilter === "all" ? "#38bdf8" : "#0f172a",
                  color: costTypeFilter === "all" ? "#0f172a" : "#cbd5e1",
                }}
              >
                All ({(activeProject.items || []).length})
              </button>
              {COST_TYPE_DEFS.map((d) => (
                <button
                  key={d.key}
                  type="button"
                  onClick={() => setCostTypeFilter(d.key)}
                  style={{
                    ...styles.filterChip,
                    background: costTypeFilter === d.key ? d.accent : "#0f172a",
                    color: costTypeFilter === d.key ? "#ffffff" : "#cbd5e1",
                    borderColor: costTypeFilter === d.key ? d.accent : "#334155",
                  }}
                >
                  {d.num}. {d.label} ({sum.counts?.[d.key] || 0})
                </button>
              ))}
            </div>

            <div style={{ overflowX: "auto" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>No.</th>
                    <th style={styles.th}>Date</th>
                    <th style={styles.th}>Project No.</th>
                    <th style={styles.th}>Cost Type</th>
                    <th style={styles.th}>Vendor / Worker</th>
                    <th style={styles.th}>Ref No.</th>
                    <th style={styles.th}>Description / Calc</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Before GST</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>GST</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Project Cost</th>
                    <th style={styles.th}>Receipt</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td colSpan="12" style={{ ...styles.td, textAlign: "center", padding: "26px", color: "#94a3b8" }}>
                        No expense entries found. Click <strong>Record Expense</strong> or <strong>Import from Bills / Claims / WC</strong> above.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((it, idx) => {
                      const def = COST_TYPE_BY_KEY[it.costType] || COST_TYPE_DEFS[5];
                      return (
                        <tr key={it.id} style={styles.tr}>
                          <td style={styles.td}>{idx + 1}</td>
                          <td style={styles.td}>{fmtDmy(it.expenseDate)}</td>
                          <td style={styles.td}>
                            <span style={{ color: "#38bdf8", fontWeight: "600", fontSize: "12px" }}>
                              {it.projectNo || activeProject.projectNo}
                            </span>
                          </td>
                          <td style={styles.td}>
                            <span
                              style={{
                                display: "inline-block",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                fontSize: "11.5px",
                                fontWeight: "700",
                                background: def.bgTint,
                                color: def.accent,
                                border: `1px solid ${def.accent}`,
                              }}
                            >
                              {def.num}. {def.label}
                            </span>
                          </td>
                          <td style={styles.td}>{it.vendorOrWorker || "—"}</td>
                          <td style={styles.td}>
                            <div>{it.referenceNo || "—"}</div>
                            {it.sourceModule && it.sourceModule !== "manual" && (
                              <span style={{ fontSize: "10px", color: "#94a3b8" }}>
                                synced: {it.sourceModule.replace("_", " ")}
                              </span>
                            )}
                          </td>
                          <td style={styles.td}>
                            <div>{it.description || "—"}</div>
                            {(it.costType === "labour" || it.costType === "equipment") && it.unitRate > 0 && (
                              <div style={{ fontSize: "11px", color: "#38bdf8" }}>
                                {it.costType === "labour" ? `${it.workersCount} men × ` : ""}
                                {it.daysOrQty} days × ${fmt(it.unitRate)}
                              </div>
                            )}
                          </td>
                          <td style={{ ...styles.td, textAlign: "right" }}>${fmt(it.amountExclGst)}</td>
                          <td style={{ ...styles.td, textAlign: "right", color: "#94a3b8" }}>
                            ${fmt(it.gstAmount)}
                          </td>
                          <td style={{ ...styles.td, textAlign: "right", fontWeight: "800", color: "#fbbf24" }}>
                            ${fmt(it.effectiveCost)}
                          </td>
                          <td style={styles.td}>
                            {it.receiptPath ? (
                              <a
                                href={`${API}${it.receiptPath}`}
                                target="_blank"
                                rel="noreferrer"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  color: "#34d399",
                                  fontSize: "12px",
                                  textDecoration: "none",
                                  fontWeight: "600",
                                }}
                              >
                                <FaPaperclip size={11} /> View <FaExternalLinkAlt size={9} />
                              </a>
                            ) : (
                              <span style={{ color: "#64748b", fontSize: "11.5px" }}>None</span>
                            )}
                          </td>
                          <td style={{ ...styles.td, textAlign: "center" }}>
                            <ActionGroup>
                              <ActionBtn
                                variant="edit"
                                onClick={() => openEditItemModal(it)}
                                title="Edit Expense"
                              >
                                <Pencil size={14} />
                              </ActionBtn>
                              <ActionBtn
                                variant="delete"
                                onClick={() => deleteItem(it)}
                                title="Delete Expense"
                              >
                                <Trash2 size={14} />
                              </ActionBtn>
                            </ActionGroup>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 5: Simple rules for the software (matches image bottom section) */}
          <div style={styles.rulesGrid}>
            <div style={styles.ruleCard}>
              <h4 style={styles.ruleTitle}>How to record</h4>
              <ol style={styles.ruleList}>
                <li>
                  Every bill, receipt and claim must pick a <strong>Project No.</strong>
                </li>
                <li>
                  <strong>Labour</strong> = days on <strong>work completion report</strong> × daily rate
                </li>
                <li>
                  Attach <strong>photo of receipt</strong> for each expense
                </li>
              </ol>
            </div>
            <div style={styles.ruleCard}>
              <h4 style={styles.ruleTitle}>Watch out</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", fontSize: "13px", color: "#cbd5e1" }}>
                <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <FaInfoCircle color={gstRegistered ? "#34d399" : "#f59e0b"} style={{ marginTop: "3px", flexShrink: 0 }} />
                  <span>
                    Use amounts <strong>before GST</strong> once GST-registered (GST is claimed back). Not registered now → GST paid is a cost.{" "}
                    <strong style={{ color: gstRegistered ? "#34d399" : "#fbbf24" }}>
                      (Current: {gstRegistered ? "GST Registered" : "Not GST Registered"})
                    </strong>
                  </span>
                </div>
                <div style={{ display: "flex", gap: "10px", alignItems: "flex-start" }}>
                  <FaExclamationTriangle color="#f87171" style={{ marginTop: "3px", flexShrink: 0 }} />
                  <span>
                    Alert when actual cost goes above budget (currently set at{" "}
                    <strong>{activeProject.alertThreshold || 90}%</strong>).
                  </span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ── MODAL 1: New / Edit Project & Quote Budgets ── */}
      {showProjectModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalBox, maxWidth: "780px" }}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: "#f8fafc" }}>
                {editingProject ? `Edit Project (${editingProject.projectNo})` : "New Project Expense Tracker"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowProjectModal(false);
                  setEditingProject(null);
                }}
                style={styles.closeIconBtn}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={saveProject} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              {/* Quick autofill from BOQ Project or Quotation */}
              {!editingProject && (sources.boqProjects.length > 0 || sources.quotations.length > 0) && (
                <div style={styles.presetBox}>
                  <div style={{ fontSize: "12px", fontWeight: "700", color: "#38bdf8", marginBottom: "8px" }}>
                    Quick Link Existing Project / Quotation (Optional)
                  </div>
                  <div style={styles.twoColGrid}>
                    <div>
                      <label style={styles.label}>Load from Progress Claim Project</label>
                      <select
                        defaultValue=""
                        onChange={(e) => applyBoqProjectPreset(e.target.value)}
                        style={styles.input}
                      >
                        <option value="">-- Select BOQ Project --</option>
                        {sources.boqProjects.map((p) => (
                          <option key={p.id} value={p.projectNo}>
                            {p.projectNo} — {p.projectName} (${fmt(p.contractValue)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={styles.label}>Load from Quotation</label>
                      <select
                        defaultValue=""
                        onChange={(e) => applyQuotationPreset(e.target.value)}
                        style={styles.input}
                      >
                        <option value="">-- Select Quotation --</option>
                        {sources.quotations.map((q) => (
                          <option key={q.id} value={q.quotationNumber}>
                            {q.quotationNumber} — {q.projectName || q.clientName} (${fmt(q.subtotal || q.total)})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}

              <div style={styles.threeColGrid}>
                <div>
                  <label style={styles.label}>Project No. (auto if blank)</label>
                  <input
                    type="text"
                    value={projectForm.projectNo}
                    onChange={(e) => setProjectForm({ ...projectForm, projectNo: e.target.value })}
                    placeholder="e.g. PQM-PRJ-0001"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Project Name *</label>
                  <input
                    type="text"
                    required
                    value={projectForm.projectName}
                    onChange={(e) => setProjectForm({ ...projectForm, projectName: e.target.value })}
                    placeholder="e.g. Electrical upgrading works"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Client Name</label>
                  <input
                    type="text"
                    value={projectForm.clientName}
                    onChange={(e) => setProjectForm({ ...projectForm, clientName: e.target.value })}
                    placeholder="Client / Main contractor"
                    style={styles.input}
                  />
                </div>
              </div>

              <div style={styles.fourColGrid}>
                <div>
                  <label style={styles.label}>Contract Value (Before GST) $</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={projectForm.contractValue}
                    onChange={(e) => setProjectForm({ ...projectForm, contractValue: e.target.value })}
                    placeholder="e.g. 20000"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Quotation No.</label>
                  <input
                    type="text"
                    value={projectForm.quotationNo}
                    onChange={(e) => setProjectForm({ ...projectForm, quotationNo: e.target.value })}
                    placeholder="e.g. PQM-QT-0001"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Work Completion No.</label>
                  <input
                    type="text"
                    value={projectForm.workCompletionNo}
                    onChange={(e) => setProjectForm({ ...projectForm, workCompletionNo: e.target.value })}
                    placeholder="e.g. PQM-WC-0001"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Status</label>
                  <select
                    value={projectForm.status}
                    onChange={(e) => setProjectForm({ ...projectForm, status: e.target.value })}
                    style={styles.input}
                  >
                    <option value="active">Active</option>
                    <option value="completed">Completed</option>
                    <option value="on_hold">On Hold</option>
                  </select>
                </div>
              </div>

              {/* Quote Budgets for the 6 Cost Types */}
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                  <span style={{ fontSize: "13px", fontWeight: "700", color: "#38bdf8" }}>
                    Budget (Quote) by Cost Type — Catch Overspending Early
                  </span>
                  <span style={{ fontSize: "12px", color: "#cbd5e1" }}>
                    Total Budget: <strong style={{ color: "#fbbf24" }}>${fmt(modalTotalBudget)}</strong>
                  </span>
                </div>
                <div style={styles.threeColGrid}>
                  <div>
                    <label style={styles.label}>1. Materials Budget ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={projectForm.budgetMaterials}
                      onChange={(e) => setProjectForm({ ...projectForm, budgetMaterials: e.target.value })}
                      style={styles.input}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label style={styles.label}>2. Labour Budget ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={projectForm.budgetLabour}
                      onChange={(e) => setProjectForm({ ...projectForm, budgetLabour: e.target.value })}
                      style={styles.input}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label style={styles.label}>3. Subcontractor Budget ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={projectForm.budgetSubcontractor}
                      onChange={(e) => setProjectForm({ ...projectForm, budgetSubcontractor: e.target.value })}
                      style={styles.input}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label style={styles.label}>4. Equipment Rental Budget ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={projectForm.budgetEquipment}
                      onChange={(e) => setProjectForm({ ...projectForm, budgetEquipment: e.target.value })}
                      style={styles.input}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label style={styles.label}>5. Transport Budget ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={projectForm.budgetTransport}
                      onChange={(e) => setProjectForm({ ...projectForm, budgetTransport: e.target.value })}
                      style={styles.input}
                      placeholder="0.00"
                    />
                  </div>
                  <div>
                    <label style={styles.label}>6. Others Budget ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={projectForm.budgetOthers}
                      onChange={(e) => setProjectForm({ ...projectForm, budgetOthers: e.target.value })}
                      style={styles.input}
                      placeholder="0.00"
                    />
                  </div>
                </div>

                <div style={{ marginTop: "10px", display: "grid", gridTemplateColumns: "1fr 2fr", gap: "10px" }}>
                  <div>
                    <label style={styles.label}>Alert Threshold (% of budget)</label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={projectForm.alertThreshold}
                      onChange={(e) => setProjectForm({ ...projectForm, alertThreshold: e.target.value })}
                      style={styles.input}
                    />
                  </div>
                  <div>
                    <label style={styles.label}>Notes</label>
                    <input
                      type="text"
                      value={projectForm.notes}
                      onChange={(e) => setProjectForm({ ...projectForm, notes: e.target.value })}
                      placeholder="Scope notes or assumptions..."
                      style={styles.input}
                    />
                  </div>
                </div>
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => {
                    setShowProjectModal(false);
                    setEditingProject(null);
                  }}
                  style={styles.btnSecondary}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} style={styles.btnPrimary}>
                  <FaCheckCircle /> {saving ? "Saving..." : editingProject ? "Update Project" : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL 2: Add / Edit Expense Entry ── */}
      {showItemModal && activeProject && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalBox, maxWidth: "700px" }}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: "#f8fafc" }}>
                {editingItem ? "Update Project Expense" : `Record Project Expense (${activeProject.projectNo})`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowItemModal(false);
                  setEditingItem(null);
                }}
                style={styles.closeIconBtn}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={saveItem} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={styles.threeColGrid}>
                <div>
                  <label style={styles.label}>Project No. *</label>
                  <input
                    type="text"
                    required
                    value={itemForm.projectNo}
                    onChange={(e) => setItemForm({ ...itemForm, projectNo: e.target.value })}
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Cost Type *</label>
                  <select
                    value={itemForm.costType}
                    onChange={(e) => setItemForm({ ...itemForm, costType: e.target.value })}
                    style={styles.input}
                  >
                    {COST_TYPE_DEFS.map((d) => (
                      <option key={d.key} value={d.key}>
                        {d.num}. {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={styles.label}>Expense Date *</label>
                  <input
                    type="date"
                    required
                    value={itemForm.expenseDate}
                    onChange={(e) => setItemForm({ ...itemForm, expenseDate: e.target.value })}
                    style={styles.input}
                  />
                </div>
              </div>

              {/* Dynamic Calculator for Labour (men × days × daily rate) or Equipment (days × rate) */}
              {(itemForm.costType === "labour" || itemForm.costType === "equipment") && (
                <div style={styles.presetBox}>
                  <div style={{ fontSize: "12px", fontWeight: "700", color: "#c084fc", marginBottom: "8px" }}>
                    {itemForm.costType === "labour"
                      ? "Labour Formula: Workers (Men) × Days on Work Completion Report × Daily Rate"
                      : "Equipment Rental Formula: Days × Rental Rate"}
                  </div>
                  {itemForm.costType === "labour" && (sources.workCompletions.length > 0 || sources.employees.length > 0) && (
                    <div style={{ ...styles.twoColGrid, marginBottom: "8px" }}>
                      {sources.workCompletions.length > 0 && (
                        <div>
                          <label style={styles.label}>Link Work Completion Report (Optional)</label>
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const wc = sources.workCompletions.find((w) => String(w.id) === e.target.value);
                              if (wc) {
                                setItemForm((prev) => ({
                                  ...prev,
                                  referenceNo: wc.doNumber,
                                  expenseDate: wc.doDate || prev.expenseDate,
                                  description: prev.description || `Site labour for ${wc.doNumber}`,
                                }));
                              }
                            }}
                            style={styles.input}
                          >
                            <option value="">-- Select Work Completion --</option>
                            {sources.workCompletions.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.doNumber} — {w.customerName} ({fmtDmy(w.doDate)})
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {sources.employees.length > 0 && (
                        <div>
                          <label style={styles.label}>Pick Employee Daily Rate (Optional)</label>
                          <select
                            defaultValue=""
                            onChange={(e) => {
                              const emp = sources.employees.find((x) => String(x.id) === e.target.value);
                              if (emp) {
                                setItemForm((prev) => {
                                  const rate = emp.estimatedDailyRate || 0;
                                  const next = {
                                    ...prev,
                                    vendorOrWorker: emp.fullName,
                                    unitRate: rate ? String(rate) : prev.unitRate,
                                  };
                                  const w = parseFloat(next.workersCount) || 1;
                                  const d = parseFloat(next.daysOrQty) || 1;
                                  if (rate > 0 && d > 0) {
                                    next.amountExclGst = (w * d * rate).toFixed(2);
                                  }
                                  return next;
                                });
                              }
                            }}
                            style={styles.input}
                          >
                            <option value="">-- Select Employee --</option>
                            {sources.employees.map((emp) => (
                              <option key={emp.id} value={emp.id}>
                                {emp.fullName} (~${fmt(emp.estimatedDailyRate)}/day)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}

                  <div style={itemForm.costType === "labour" ? styles.threeColGrid : styles.twoColGrid}>
                    {itemForm.costType === "labour" && (
                      <div>
                        <label style={styles.label}>Workers (Men)</label>
                        <input
                          type="number"
                          step="1"
                          min="1"
                          value={itemForm.workersCount}
                          onChange={(e) => updateCalcField("workersCount", e.target.value)}
                          style={styles.input}
                        />
                      </div>
                    )}
                    <div>
                      <label style={styles.label}>Days / Qty</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={itemForm.daysOrQty}
                        onChange={(e) => updateCalcField("daysOrQty", e.target.value)}
                        style={styles.input}
                      />
                    </div>
                    <div>
                      <label style={styles.label}>Daily / Unit Rate ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={itemForm.unitRate}
                        onChange={(e) => updateCalcField("unitRate", e.target.value)}
                        placeholder="e.g. 150"
                        style={styles.input}
                      />
                    </div>
                  </div>
                </div>
              )}

              <div style={styles.twoColGrid}>
                <div>
                  <label style={styles.label}>
                    {itemForm.costType === "labour"
                      ? "Worker / Team"
                      : itemForm.costType === "subcontractor"
                      ? "Subcontractor Company"
                      : "Vendor / Payee"}
                  </label>
                  <input
                    type="text"
                    value={itemForm.vendorOrWorker}
                    onChange={(e) => setItemForm({ ...itemForm, vendorOrWorker: e.target.value })}
                    placeholder="Supplier, subcontractor, or worker name"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Bill / Invoice / Receipt / WC Ref</label>
                  <input
                    type="text"
                    value={itemForm.referenceNo}
                    onChange={(e) => setItemForm({ ...itemForm, referenceNo: e.target.value })}
                    placeholder="e.g. INV-1024 / PQM-WC-0001"
                    style={styles.input}
                  />
                </div>
              </div>

              <div>
                <label style={styles.label}>Description</label>
                <input
                  type="text"
                  value={itemForm.description}
                  onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                  placeholder={COST_TYPE_BY_KEY[itemForm.costType]?.subtitle || "Expense description"}
                  style={styles.input}
                />
              </div>

              <div style={styles.threeColGrid}>
                <div>
                  <label style={styles.label}>Amount Before GST ($) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={itemForm.amountExclGst}
                    onChange={(e) => setItemForm({ ...itemForm, amountExclGst: e.target.value })}
                    placeholder="0.00"
                    style={styles.input}
                  />
                </div>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <label style={styles.label}>GST Paid ($)</label>
                    <button
                      type="button"
                      onClick={() =>
                        setItemForm((prev) => ({
                          ...prev,
                          gstAmount: (((parseFloat(prev.amountExclGst) || 0) * gstRate) / 100).toFixed(2),
                        }))
                      }
                      style={{
                        background: "none",
                        border: "none",
                        color: "#38bdf8",
                        fontSize: "11px",
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      Auto {gstRate}%
                    </button>
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemForm.gstAmount}
                    onChange={(e) => setItemForm({ ...itemForm, gstAmount: e.target.value })}
                    placeholder="0.00"
                    style={styles.input}
                  />
                </div>
                <div>
                  <label style={styles.label}>Counted Project Cost ($)</label>
                  <div style={styles.readonlyCostBox}>
                    <strong>${fmt(modalEffectiveCost)}</strong>
                    <span style={{ fontSize: "10.5px", color: "#94a3b8" }}>
                      {gstRegistered ? "Excl. GST (GST claimed)" : "Incl. GST (Non-GST reg.)"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Receipt photo upload */}
              <div style={{ background: "#0f172a", border: "1px dashed #334155", borderRadius: "8px", padding: "10px 12px" }}>
                <label style={{ ...styles.label, marginBottom: "6px", display: "flex", alignItems: "center", gap: "6px" }}>
                  <FaUpload color="#38bdf8" /> Attach Photo / PDF of Receipt
                </label>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                  style={{ color: "#cbd5e1", fontSize: "12.5px" }}
                />
                {!receiptFile && itemForm.existingReceiptPath && !itemForm.clearReceipt && (
                  <div style={{ marginTop: "6px", fontSize: "12px", display: "flex", alignItems: "center", gap: "10px" }}>
                    <a
                      href={`${API}${itemForm.existingReceiptPath}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: "#34d399" }}
                    >
                      Current: {itemForm.existingReceiptName || "Receipt"}
                    </a>
                    <button
                      type="button"
                      onClick={() => setItemForm({ ...itemForm, clearReceipt: true })}
                      style={{ background: "none", border: "none", color: "#f87171", fontSize: "11.5px", cursor: "pointer" }}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  onClick={() => {
                    setShowItemModal(false);
                    setEditingItem(null);
                  }}
                  style={styles.btnSecondary}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} style={styles.btnPrimary}>
                  <FaCheckCircle /> {saving ? "Saving..." : editingItem ? "Update Expense" : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── MODAL 3: Import / Sync from Purchase Bills, POs, Staff Claims, Work Completions ── */}
      {showImportModal && activeProject && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalBox, maxWidth: "840px" }}>
            <div style={styles.modalHeader}>
              <h3 style={{ margin: 0, color: "#f8fafc" }}>
                Import Expenses into {activeProject.projectNo} ({activeProject.projectName})
              </h3>
              <button type="button" onClick={() => setShowImportModal(false)} style={styles.closeIconBtn}>
                <FaTimes />
              </button>
            </div>

            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "12px" }}>
              {[
                { id: "bills", label: `Purchase Bills (${sources.companyBills.length})` },
                { id: "pos", label: `Purchase Orders (${sources.purchaseOrders.length})` },
                { id: "claims", label: `Staff Claims (${sources.staffClaims.length})` },
                { id: "wc", label: `Work Completion → Labour (${sources.workCompletions.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setImportTab(t.id)}
                  style={{
                    ...styles.filterChip,
                    background: importTab === t.id ? "#38bdf8" : "#0f172a",
                    color: importTab === t.id ? "#0f172a" : "#cbd5e1",
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div style={{ maxHeight: "380px", overflowY: "auto", border: "1px solid #334155", borderRadius: "8px" }}>
              {importTab === "bills" && (
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Select</th>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Bill No.</th>
                      <th style={styles.th}>Vendor</th>
                      <th style={styles.th}>Category / Type</th>
                      <th style={styles.th}>Project Tag</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Before GST</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>GST</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.companyBills.length === 0 ? (
                      <tr>
                        <td colSpan="8" style={{ ...styles.td, textAlign: "center", padding: "20px", color: "#94a3b8" }}>
                          No Purchase Bills available.
                        </td>
                      </tr>
                    ) : (
                      sources.companyBills.map((b) => {
                        const key = `company_bill:${b.id}`;
                        const alreadyImported = importedSourceSet.has(key);
                        const matchesProj =
                          (b.projectNo || "").trim().toLowerCase() === (activeProject.projectNo || "").trim().toLowerCase();
                        return (
                          <tr key={b.id} style={styles.tr}>
                            <td style={styles.td}>
                              {alreadyImported ? (
                                <span style={{ fontSize: "11px", color: "#34d399" }}>Imported</span>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedImportKeys[key])}
                                  onChange={() => toggleImportRow(key)}
                                />
                              )}
                            </td>
                            <td style={styles.td}>{fmtDmy(b.billDate)}</td>
                            <td style={styles.td}>{b.billNo || "—"}</td>
                            <td style={styles.td}>{b.vendorName}</td>
                            <td style={styles.td}>
                              {b.category}{" "}
                              <span style={{ fontSize: "11px", color: "#38bdf8" }}>→ {COST_TYPE_BY_KEY[b.suggestedCostType]?.label}</span>
                            </td>
                            <td style={styles.td}>
                              {b.projectNo ? (
                                <span style={{ color: matchesProj ? "#34d399" : "#94a3b8", fontWeight: "700" }}>
                                  {b.projectNo}
                                </span>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td style={{ ...styles.td, textAlign: "right" }}>${fmt(b.amountExclGst)}</td>
                            <td style={{ ...styles.td, textAlign: "right" }}>${fmt(b.gstPaid)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}

              {importTab === "pos" && (
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Select</th>
                      <th style={styles.th}>PO Date</th>
                      <th style={styles.th}>PO No.</th>
                      <th style={styles.th}>Supplier</th>
                      <th style={styles.th}>Quote Ref</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.purchaseOrders.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ ...styles.td, textAlign: "center", padding: "20px", color: "#94a3b8" }}>
                          No Purchase Orders available.
                        </td>
                      </tr>
                    ) : (
                      sources.purchaseOrders.map((po) => {
                        const key = `purchase_order:${po.id}`;
                        const alreadyImported = importedSourceSet.has(key);
                        return (
                          <tr key={po.id} style={styles.tr}>
                            <td style={styles.td}>
                              {alreadyImported ? (
                                <span style={{ fontSize: "11px", color: "#34d399" }}>Imported</span>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedImportKeys[key])}
                                  onChange={() => toggleImportRow(key)}
                                />
                              )}
                            </td>
                            <td style={styles.td}>{fmtDmy(po.poDate)}</td>
                            <td style={styles.td}>{po.poNumber}</td>
                            <td style={styles.td}>{po.supplierName}</td>
                            <td style={styles.td}>{po.yourQuoteRef || "—"}</td>
                            <td style={{ ...styles.td, textAlign: "right" }}>${fmt(po.subtotal || po.total)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}

              {importTab === "claims" && (
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Select</th>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Employee</th>
                      <th style={styles.th}>Claim / Receipt</th>
                      <th style={styles.th}>Project</th>
                      <th style={styles.th}>Category</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.staffClaims.length === 0 ? (
                      <tr>
                        <td colSpan="7" style={{ ...styles.td, textAlign: "center", padding: "20px", color: "#94a3b8" }}>
                          No Staff Claim lines available.
                        </td>
                      </tr>
                    ) : (
                      sources.staffClaims.map((ln) => {
                        const key = `staff_claim:${ln.id}`;
                        const alreadyImported = importedSourceSet.has(key);
                        return (
                          <tr key={ln.id} style={styles.tr}>
                            <td style={styles.td}>
                              {alreadyImported ? (
                                <span style={{ fontSize: "11px", color: "#34d399" }}>Imported</span>
                              ) : (
                                <input
                                  type="checkbox"
                                  checked={Boolean(selectedImportKeys[key])}
                                  onChange={() => toggleImportRow(key)}
                                />
                              )}
                            </td>
                            <td style={styles.td}>{fmtDmy(ln.date)}</td>
                            <td style={styles.td}>{ln.employeeName}</td>
                            <td style={styles.td}>{ln.receiptNo || ln.claimRef}</td>
                            <td style={styles.td}>{ln.project || "—"}</td>
                            <td style={styles.td}>
                              {ln.category}{" "}
                              <span style={{ fontSize: "11px", color: "#38bdf8" }}>→ {COST_TYPE_BY_KEY[ln.suggestedCostType]?.label}</span>
                            </td>
                            <td style={{ ...styles.td, textAlign: "right" }}>${fmt(ln.amount)}</td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              )}

              {importTab === "wc" && (
                <div style={{ padding: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
                  <div style={{ fontSize: "12.5px", color: "#cbd5e1" }}>
                    Calculate site <strong>Labour = Days on Work Completion Report × Workers × Daily Rate</strong>
                  </div>
                  <div style={styles.twoColGrid}>
                    <div>
                      <label style={styles.label}>Work Completion Report *</label>
                      <select
                        value={wcForm.wcId}
                        onChange={(e) => setWcForm({ ...wcForm, wcId: e.target.value })}
                        style={styles.input}
                      >
                        <option value="">-- Select Work Completion Report --</option>
                        {sources.workCompletions.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.doNumber} — {w.customerName} ({fmtDmy(w.doDate)})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label style={styles.label}>Date</label>
                      <input
                        type="date"
                        value={wcForm.expenseDate}
                        onChange={(e) => setWcForm({ ...wcForm, expenseDate: e.target.value })}
                        style={styles.input}
                      />
                    </div>
                  </div>
                  <div style={styles.threeColGrid}>
                    <div>
                      <label style={styles.label}>Workers (Men)</label>
                      <input
                        type="number"
                        min="1"
                        value={wcForm.workersCount}
                        onChange={(e) => setWcForm({ ...wcForm, workersCount: e.target.value })}
                        style={styles.input}
                      />
                    </div>
                    <div>
                      <label style={styles.label}>Days</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0.5"
                        value={wcForm.daysOrQty}
                        onChange={(e) => setWcForm({ ...wcForm, daysOrQty: e.target.value })}
                        style={styles.input}
                      />
                    </div>
                    <div>
                      <label style={styles.label}>Daily Rate ($)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={wcForm.unitRate}
                        onChange={(e) => setWcForm({ ...wcForm, unitRate: e.target.value })}
                        style={styles.input}
                      />
                    </div>
                  </div>
                  <div style={{ fontSize: "13px", color: "#34d399", fontWeight: "700" }}>
                    Calculated Labour Cost: $
                    {fmt((parseFloat(wcForm.workersCount) || 1) * (parseFloat(wcForm.daysOrQty) || 0) * (parseFloat(wcForm.unitRate) || 0))}
                  </div>
                </div>
              )}
            </div>

            <div style={styles.modalFooter}>
              <button type="button" onClick={() => setShowImportModal(false)} style={styles.btnSecondary}>
                Cancel
              </button>
              <button type="button" disabled={saving} onClick={handleConfirmImport} style={styles.btnPrimary}>
                <FaCheckCircle /> {saving ? "Importing..." : "Import Selected"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const styles = {
  page: {
    color: "#f8fafc",
    fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    maxWidth: "1360px",
    margin: "0 auto",
    paddingBottom: "30px",
  },
  topHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "16px",
  },
  pageTitle: {
    margin: 0,
    fontSize: "24px",
    fontWeight: "800",
    display: "flex",
    alignItems: "center",
    gap: "10px",
    color: "#f8fafc",
  },
  pageSub: {
    margin: "4px 0 0",
    fontSize: "13px",
    color: "#94a3b8",
  },
  headerActions: {
    display: "flex",
    gap: "8px",
    flexWrap: "wrap",
    alignItems: "center",
  },
  btnPrimary: {
    background: "#2563eb",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "9px 14px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  },
  btnSuccess: {
    background: "#059669",
    color: "#ffffff",
    border: "none",
    borderRadius: "8px",
    padding: "9px 14px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  },
  btnSecondary: {
    background: "#1e293b",
    color: "#e2e8f0",
    border: "1px solid #334155",
    borderRadius: "8px",
    padding: "8px 13px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  },
  btnSecondarySmall: {
    background: "#0f172a",
    color: "#38bdf8",
    border: "1px solid #334155",
    borderRadius: "7px",
    padding: "6px 11px",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
  },
  btnDangerOutline: {
    background: "rgba(239, 68, 68, 0.12)",
    color: "#fca5a5",
    border: "1px solid rgba(239, 68, 68, 0.35)",
    borderRadius: "8px",
    padding: "6px 11px",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "5px",
  },
  alertError: {
    background: "rgba(239, 68, 68, 0.15)",
    border: "1px solid rgba(239, 68, 68, 0.45)",
    color: "#fca5a5",
    borderRadius: "8px",
    padding: "10px 14px",
    marginBottom: "14px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: "13px",
  },
  alertOk: {
    background: "rgba(16, 185, 129, 0.15)",
    border: "1px solid rgba(16, 185, 129, 0.45)",
    color: "#6ee7b7",
    borderRadius: "8px",
    padding: "10px 14px",
    marginBottom: "14px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontSize: "13px",
  },
  closeIconBtn: {
    background: "none",
    border: "none",
    color: "#94a3b8",
    cursor: "pointer",
    fontSize: "15px",
    padding: "4px",
  },
  selectorPanel: {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "12px",
    padding: "12px 14px",
    marginBottom: "16px",
  },
  selectorControls: {
    display: "flex",
    gap: "10px",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
  },
  searchWrap: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    background: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "8px",
    padding: "7px 10px",
    minWidth: "220px",
    flex: "0 1 280px",
  },
  searchInput: {
    background: "transparent",
    border: "none",
    outline: "none",
    color: "#f8fafc",
    fontSize: "13px",
    width: "100%",
  },
  selectSmall: {
    background: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "8px",
    color: "#f8fafc",
    padding: "8px 10px",
    fontSize: "13px",
  },
  portfolioMiniStats: {
    display: "flex",
    gap: "14px",
    flexWrap: "wrap",
    fontSize: "12.5px",
    color: "#94a3b8",
  },
  projectTabs: {
    display: "flex",
    gap: "8px",
    overflowX: "auto",
    marginTop: "12px",
    paddingBottom: "2px",
  },
  projectPill: {
    border: "1px solid #334155",
    borderRadius: "10px",
    padding: "8px 12px",
    minWidth: "185px",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    gap: "3px",
    transition: "all 0.15s ease",
  },
  emptyCard: {
    background: "#1e293b",
    border: "1px dashed #334155",
    borderRadius: "12px",
    padding: "46px 20px",
    textAlign: "center",
  },
  mainCard: {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "12px",
    padding: "16px 18px",
    marginBottom: "16px",
  },
  projectHeroHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: "10px",
    marginBottom: "14px",
  },
  heroTitle: {
    margin: 0,
    fontSize: "20px",
    fontWeight: "800",
    color: "#f8fafc",
  },
  heroSub: {
    margin: "4px 0 0",
    fontSize: "13px",
    color: "#94a3b8",
  },
  badgePill: {
    border: "1px solid",
    borderRadius: "999px",
    padding: "4px 10px",
    fontSize: "11.5px",
    fontWeight: "700",
  },
  overspendBanner: {
    background: "rgba(239, 68, 68, 0.12)",
    border: "1px solid rgba(245, 158, 11, 0.55)",
    color: "#fde68a",
    borderRadius: "10px",
    padding: "10px 14px",
    marginBottom: "14px",
  },
  formulaSection: {
    background: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "12px",
    padding: "14px",
  },
  formulaTitle: {
    textAlign: "center",
    fontSize: "11.5px",
    fontWeight: "700",
    letterSpacing: "1px",
    color: "#94a3b8",
    marginBottom: "10px",
  },
  formulaRow: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    flexWrap: "wrap",
    justifyContent: "center",
  },
  formulaBox: {
    flex: "1 1 220px",
    border: "1.5px solid",
    borderRadius: "10px",
    padding: "12px 14px",
    textAlign: "center",
  },
  formulaBoxHead: {
    fontSize: "12px",
    fontWeight: "800",
    letterSpacing: "0.5px",
  },
  formulaBoxNote: {
    fontSize: "11.5px",
    color: "#94a3b8",
    marginTop: "2px",
  },
  formulaBoxAmount: {
    fontSize: "24px",
    fontWeight: "900",
    marginTop: "6px",
  },
  formulaOp: {
    fontSize: "24px",
    fontWeight: "800",
    color: "#64748b",
    padding: "0 4px",
  },
  sectionBlock: {
    marginBottom: "16px",
  },
  sectionHeaderRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "8px",
    marginBottom: "10px",
  },
  sectionHeading: {
    margin: 0,
    fontSize: "16px",
    fontWeight: "700",
    color: "#f8fafc",
  },
  clearFilterBtn: {
    background: "rgba(56, 189, 248, 0.15)",
    border: "1px solid #38bdf8",
    color: "#38bdf8",
    borderRadius: "999px",
    padding: "4px 10px",
    fontSize: "12px",
    cursor: "pointer",
  },
  costGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
    gap: "12px",
  },
  costCard: {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "10px",
    padding: "13px 14px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: "12px",
  },
  costCardTitle: {
    fontSize: "14px",
    fontWeight: "700",
    color: "#f8fafc",
    display: "flex",
    alignItems: "center",
    gap: "7px",
  },
  costCardSub: {
    fontSize: "12px",
    color: "#94a3b8",
    marginTop: "3px",
  },
  quickAddBtn: {
    background: "transparent",
    border: "1px solid",
    borderRadius: "6px",
    padding: "4px 8px",
    fontSize: "11px",
    fontWeight: "700",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "4px",
    flexShrink: 0,
  },
  costCardFooter: {
    background: "#0f172a",
    borderRadius: "7px",
    padding: "8px 10px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  totalCostBar: {
    marginTop: "10px",
    background: "#0b2447",
    border: "1px solid #1e40af",
    borderRadius: "10px",
    padding: "12px 18px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    fontWeight: "800",
    fontSize: "14px",
    color: "#f8fafc",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "13px",
  },
  th: {
    background: "#0b2447",
    color: "#e2e8f0",
    padding: "10px 10px",
    textAlign: "left",
    fontSize: "11.5px",
    fontWeight: "700",
    letterSpacing: "0.4px",
    borderBottom: "1px solid #334155",
    whiteSpace: "nowrap",
  },
  tr: {
    borderBottom: "1px solid #334155",
  },
  td: {
    padding: "9px 10px",
    color: "#e2e8f0",
    verticalAlign: "middle",
  },
  progressTrack: {
    width: "100%",
    height: "6px",
    background: "#0f172a",
    borderRadius: "999px",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: "999px",
  },
  ledgerToolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "10px",
  },
  filterChip: {
    border: "1px solid #334155",
    borderRadius: "999px",
    padding: "5px 11px",
    fontSize: "12px",
    fontWeight: "600",
    cursor: "pointer",
  },
  rulesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
    gap: "12px",
  },
  ruleCard: {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "10px",
    padding: "14px 16px",
  },
  ruleTitle: {
    margin: "0 0 8px",
    fontSize: "14.5px",
    fontWeight: "700",
    color: "#f8fafc",
  },
  ruleList: {
    margin: 0,
    paddingLeft: "18px",
    fontSize: "13px",
    color: "#cbd5e1",
    lineHeight: "1.65",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0, 0, 0, 0.7)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "16px",
    zIndex: 3500,
  },
  modalBox: {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "12px",
    padding: "18px 20px",
    width: "100%",
    maxHeight: "90vh",
    overflowY: "auto",
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "14px",
    paddingBottom: "10px",
    borderBottom: "1px solid #334155",
  },
  modalFooter: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    marginTop: "6px",
    paddingTop: "10px",
    borderTop: "1px solid #334155",
  },
  presetBox: {
    background: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "8px",
    padding: "10px 12px",
  },
  label: {
    display: "block",
    fontSize: "11.5px",
    fontWeight: "600",
    color: "#94a3b8",
    marginBottom: "4px",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    background: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "7px",
    color: "#f8fafc",
    padding: "8px 10px",
    fontSize: "13px",
    outline: "none",
  },
  readonlyCostBox: {
    background: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "7px",
    padding: "6px 10px",
    display: "flex",
    flexDirection: "column",
    color: "#fbbf24",
    fontSize: "14px",
  },
  twoColGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
    gap: "10px",
  },
  threeColGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 175px), 1fr))",
    gap: "10px",
  },
  fourColGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
    gap: "10px",
  },
};

export default ProjectExpenses;
