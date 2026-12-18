import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import {
  FaReceipt,
  FaPlus,
  FaSyncAlt,
  FaPrint,
  FaSearch,
  FaFileInvoiceDollar,
  FaCoins,
  FaCheckCircle,
  FaTimes,
  FaArrowRight,
  FaInfoCircle,
  FaPaperclip,
  FaExternalLinkAlt,
  FaUpload,
  FaClock,
} from "react-icons/fa";
import { Eye, Pencil, Printer, Trash2 } from "lucide-react";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../utils/sessionDraft";

const COMPANY_STAMP_CSS = `
  .pqm-stamp-block { display: inline-flex; flex-direction: column; align-items: flex-start; page-break-inside: avoid; break-inside: avoid; }
  .pqm-stamp-heading { font-weight: 700; font-size: 9pt; color: #000000 !important; margin-bottom: 4px; text-align: left; white-space: nowrap; }
  .pqm-stamp-img-wrap { width: 195px; display: flex; align-items: center; justify-content: center; margin: 2px 0 4px 0; }
  .company-stamp { width: 66px; height: 66px; object-fit: contain; mix-blend-mode: multiply; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .pqm-stamp-legend { font-size: 7.8pt; color: #666666 !important; text-align: left; white-space: nowrap; }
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

const DOC_PRINT_SCRIPT = `
  <script>
    function initPrintDoc() {
      setTimeout(function() { try { window.focus(); } catch (err) {} window.print(); }, 350);
    }
    if (document.readyState === 'complete') initPrintDoc(); else window.onload = initPrintDoc;
  </script>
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
    let printFrame = document.getElementById('print-clean-iframe');
    if (printFrame) printFrame.parentNode.removeChild(printFrame);
    printFrame = document.createElement('iframe');
    printFrame.id = 'print-clean-iframe';
    Object.assign(printFrame.style, { position: 'fixed', top: '0', left: '0', width: '800px', height: '1000px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-9999' });
    document.body.appendChild(printFrame);
    const frameDoc = printFrame.contentWindow.document;
    frameDoc.open(); frameDoc.write(printContent); frameDoc.close();
    if (docTitle) { try { frameDoc.title = docTitle; } catch (e) {} }
    if (!/window\.print\s*\(/i.test(printContent)) {
      setTimeout(() => { try { printFrame.contentWindow.focus(); printFrame.contentWindow.print(); } catch (e) {} }, 350);
    }
  } catch (err) {
    const printWin = window.open('', '_blank');
    if (printWin) { printWin.document.open(); printWin.document.write(printContent); printWin.document.close(); }
  }
};

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const CATEGORIES = [
  "Dormitory Rental",
  "Office Rental",
  "Building Materials",
  "Electrical Materials",
  "Air-Conditioning (AC) Materials",
  "Timber & Wooden Materials",
  "Hardware Supplies",
  "Crane Lorry Rental",
  "Tipper Lorry Rental",
  "Scaffolding Rental",
  "Scissor Lift Rental",
  "Boom Lift Rental",
  "Excavator Rental",
  "Excavator Repairs",
  "Repairs & Maintenance",
  "Diesel Fuel",
  "MOM Worker Levy",
  "CPF Contributions",
  "Insurance",
  "Medical Expenses",
  "Loan Repayment",
  "Utilities",
  "Subcontractor / Services",
  "Tools & Equipment",
  "IT & Software",
  "Other",
];

const PAYMENT_STATUSES = ["Paid", "Unpaid", "Partial"];

const fmt = (n) =>
  (parseFloat(n) || 0).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatDate = (d) => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return d;
  }
};

const derivePeriodFromDate = (dateStr) => {
  if (!dateStr) return "";
  try {
    const dt = new Date(`${dateStr}T00:00:00`);
    if (isNaN(dt.getTime())) return "";
    return dt.toLocaleDateString("en-US", { month: "short", year: "numeric" });
  } catch {
    return "";
  }
};

const formatDateDMY = (d) => {
  if (!d) return "—";
  const s = String(d).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  try {
    const dt = new Date(s);
    if (isNaN(dt.getTime())) return s;
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${dt.getFullYear()}`;
  } catch {
    return s;
  }
};

const deriveMonthIso = (d) => {
  if (!d) return "";
  const s = String(d).trim();
  const isoMatch = s.match(/^(\d{4})-(\d{2})/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}`;
  try {
    const dt = new Date(s);
    if (isNaN(dt.getTime())) return "";
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
  } catch {
    return "";
  }
};

const formatMonthDisplay = (ym) => {
  if (!ym) return "All Months";
  const m = String(ym).match(/^(\d{4})-(\d{2})/);
  if (!m) return ym;
  try {
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    return dt.toLocaleDateString("en-SG", { month: "long", year: "numeric" });
  } catch {
    return ym;
  }
};

const escHtml = (val) =>
  String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const isImageFile = (nameOrPath = "") => /\.(png|jpe?g|gif|webp)$/i.test(nameOrPath);

const CompanyPurchaseBills = () => {
  const navigate = useNavigate();
  const todayIso = new Date().toISOString().split("T")[0];

  const [bills, setBills] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [stats, setStats] = useState({
    count: 0,
    amountExclGst: 0,
    gstPaid: 0,
    gstClaimable: 0,
    total: 0,
    unpaidCount: 0,
    unpaidAmount: 0,
  });
  const [gstRate, setGstRate] = useState(9.0);
  const [suppliers, setSuppliers] = useState([]);
  const [projectOptions, setProjectOptions] = useState([]);

  const [filterPeriod, setFilterPeriod] = useState("All");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const [initialDraft] = useState(() => loadSessionDraft("company_purchase_bills"));
  const [showFormModal, setShowFormModal] = useState(() => Boolean(initialDraft?.showFormModal));
  const [showViewModal, setShowViewModal] = useState(false);
  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState(false);
  const [printPreviewBill, setPrintPreviewBill] = useState(null);
  const [printMonth, setPrintMonth] = useState(() => todayIso.slice(0, 7));
  const [editingBill, setEditingBill] = useState(() => initialDraft?.editingBill || null);
  const [selectedBill, setSelectedBill] = useState(null);

  const emptySubBill = useCallback(
    (overrides = {}) => ({
      billNo: "",
      billDate: overrides.billDate || todayIso,
      vendorName: overrides.vendorName || "",
      vendorGstNo: overrides.vendorGstNo || "",
      category: overrides.category || "Building Materials",
      description: "",
      taxCode: overrides.taxCode || "TX",
      amountExclGst: "",
      gstPaid: "",
      manualGst: false,
    }),
    [todayIso]
  );

  const emptyForm = {
    billDate: todayIso,
    dueDate: "",
    periodLabel: derivePeriodFromDate(todayIso),
    billNo: "",
    vendorName: "",
    vendorGstNo: "",
    category: "Building Materials",
    description: "",
    taxCode: "TX",
    amountExclGst: "",
    gstPaid: "",
    paymentStatus: "Paid",
    paymentMethod: "Bank Transfer",
    attachmentPath: "",
    attachmentName: "",
    projectNo: "",
    notes: "",
    items: [emptySubBill()],
  };
  const [formData, setFormData] = useState(() => initialDraft?.formData || emptyForm);

  // Persist unsaved Company Purchase Bills draft across module switches
  useEffect(() => {
    if (showFormModal) {
      saveSessionDraft("company_purchase_bills", {
        showFormModal: true,
        editingBill: editingBill ? { id: editingBill.id, billNo: editingBill.billNo } : null,
        formData,
      });
    } else {
      clearSessionDraft("company_purchase_bills");
    }
  }, [showFormModal, editingBill, formData]);

  const notify = (msg, isErr = false) => {
    if (isErr) {
      setErr(msg);
      setTimeout(() => setErr(""), 4500);
    } else {
      setOk(msg);
      setTimeout(() => setOk(""), 3500);
    }
  };

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/api/company-purchase-bills`, {
        params: {
          period: filterPeriod,
          category: filterCategory,
          status: filterStatus,
          search,
        },
      });
      setBills(res.data?.bills || []);
      setPeriods(res.data?.periods || []);
      if (res.data?.stats) setStats(res.data.stats);
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to load company purchase bills", true);
    } finally {
      setLoading(false);
    }
  }, [filterPeriod, filterCategory, filterStatus, search]);

  useEffect(() => {
    loadBills();
  }, [loadBills]);

  useEffect(() => {
    axios
      .get(`${API}/api/gst/rate`)
      .then((r) => {
        if (r.data?.gstRate !== undefined) setGstRate(parseFloat(r.data.gstRate) || 9.0);
      })
      .catch(() => {});

    axios
      .get(`${API}/api/suppliers`)
      .then((r) => {
        const list = Array.isArray(r.data) ? r.data : r.data?.suppliers || [];
        setSuppliers(list);
      })
      .catch(() => {});

    axios
      .get(`${API}/api/project-expenses`)
      .then((r) => setProjectOptions(r.data?.projects || []))
      .catch(() => {});
  }, []);

  const autoCalcGst = useCallback(
    (exclVal) => {
      const num = parseFloat(exclVal);
      if (isNaN(num) || exclVal === "") return "";
      return ((num * gstRate) / 100).toFixed(2);
    },
    [gstRate]
  );

  const itemTotals = React.useMemo(() => {
    const rows = Array.isArray(formData.items) ? formData.items : [];
    let excl = 0;
    let gstPaid = 0;
    rows.forEach((it) => {
      const e = parseFloat(it.amountExclGst) || 0;
      const g = parseFloat(it.gstPaid) || 0;
      excl += e;
      gstPaid += g;
    });
    return {
      count: rows.length,
      excl,
      gstPaid,
      claimable: gstPaid,
      total: excl + gstPaid,
    };
  }, [formData.items]);

  const formExcl = (formData.items || []).length > 0 ? itemTotals.excl : (parseFloat(formData.amountExclGst) || 0);
  const formGstPaid = (formData.items || []).length > 0 ? itemTotals.gstPaid : (parseFloat(formData.gstPaid) || 0);
  const formGstClaimable = (formData.items || []).length > 0 ? itemTotals.claimable : formGstPaid;
  const formTotal = formExcl + formGstPaid;

  const handleOpenAdd = () => {
    setEditingBill(null);
    setFormData({
      ...emptyForm,
      items: [emptySubBill()],
    });
    setShowFormModal(true);
  };

  const handleOpenEdit = (bill) => {
    setEditingBill(bill);
    const existingItems = Array.isArray(bill.items) && bill.items.length > 0
      ? bill.items.map((it) => ({
          billNo: it.billNo || "",
          billDate: it.billDate || bill.billDate || todayIso,
          vendorName: it.vendorName || bill.vendorName || bill.supplier || "",
          vendorGstNo: it.vendorGstNo || bill.vendorGstNo || "",
          category: it.category || bill.category || "Utilities",
          description: it.description || "",
          taxCode: it.taxCode || bill.taxCode || "TX",
          amountExclGst: it.amountExclGst ?? "",
          gstPaid: it.gstPaid ?? "",
          manualGst: (parseFloat(it.gstPaid) || 0) > 0,
        }))
      : [
          {
            billNo: bill.billNo || "",
            billDate: bill.billDate || todayIso,
            vendorName: bill.vendorName || bill.supplier || "",
            vendorGstNo: bill.vendorGstNo || "",
            category: bill.category || "Building Materials",
            description: bill.description || "",
            taxCode: bill.taxCode || "TX",
            amountExclGst: bill.amountExclGst ?? "",
            gstPaid: bill.gstPaid ?? "",
            manualGst: (parseFloat(bill.gstPaid) || 0) > 0,
          },
        ];
    setFormData({
      billDate: bill.billDate || todayIso,
      dueDate: bill.dueDate || "",
      periodLabel: bill.periodLabel || derivePeriodFromDate(bill.billDate || todayIso),
      billNo: bill.billNo || "",
      vendorName: bill.vendorName || bill.supplier || "",
      vendorGstNo: bill.vendorGstNo || "",
      category: bill.category || "Building Materials",
      description: bill.description || "",
      taxCode: bill.taxCode || "TX",
      amountExclGst: bill.amountExclGst ?? "",
      gstPaid: bill.gstPaid ?? "",
      paymentStatus: bill.paymentStatus || "Paid",
      paymentMethod: bill.paymentMethod || "Bank Transfer",
      attachmentPath: bill.attachmentPath || "",
      attachmentName: bill.attachmentName || "",
      projectNo: bill.projectNo || "",
      notes: bill.notes || "",
      items: existingItems,
    });
    setShowFormModal(true);
  };

  const addSubBillRow = () => {
    setFormData((prev) => ({
      ...prev,
      items: [
        ...(prev.items || []),
        emptySubBill({
          billDate: (prev.items && prev.items[0]?.billDate) || prev.billDate || todayIso,
          vendorName: (prev.items && prev.items[0]?.vendorName) || prev.vendorName || "",
          vendorGstNo: (prev.items && prev.items[0]?.vendorGstNo) || prev.vendorGstNo || "",
          category: (prev.items && prev.items[0]?.category) || prev.category || "Utilities",
          taxCode: (prev.items && prev.items[0]?.taxCode) || prev.taxCode || "TX",
        }),
      ],
    }));
  };

  const removeSubBillRow = (idx) => {
    setFormData((prev) => {
      const next = (prev.items || []).filter((_, i) => i !== idx);
      return {
        ...prev,
        items: next.length > 0 ? next : [emptySubBill({ billDate: todayIso })],
      };
    });
  };

  const updateSubBillField = (idx, field, val) => {
    setFormData((prev) => ({
      ...prev,
      items: (prev.items || []).map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, [field]: val };
        if (field === "amountExclGst") {
          if (!next.manualGst) {
            next.gstPaid = autoCalcGst(val);
          }
        } else if (field === "gstPaid") {
          next.manualGst = val !== "";
          if (val === "") next.gstPaid = autoCalcGst(next.amountExclGst);
        } else if (field === "vendorName") {
          const lower = String(val || "").trim().toLowerCase();
          const matched = suppliers.find(
            (s) =>
              (s.company || s.company_name || "").trim().toLowerCase() === lower ||
              (s.name || "").trim().toLowerCase() === lower
          );
          if (matched?.gst_number || matched?.gstNumber || matched?.uen) {
            next.vendorGstNo = matched.gst_number || matched.gstNumber || matched.uen;
          }
        }
        return next;
      }),
    }));
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await axios.post(`${API}/api/company-purchase-bills/upload`, fd, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      if (res.data?.success) {
        setFormData((prev) => ({
          ...prev,
          attachmentPath: res.data.filePath || "",
          attachmentName: res.data.fileName || file.name,
        }));
        notify(`Attached "${res.data.fileName || file.name}"`);
      }
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to upload bill document", true);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveBill = async (e) => {
    e.preventDefault();
    const validItems = (formData.items || [])
      .filter(
        (it) =>
          (it.billNo || "").trim() ||
          (it.vendorName || "").trim() ||
          (it.description || "").trim() ||
          (parseFloat(it.amountExclGst) || 0) !== 0 ||
          (parseFloat(it.gstPaid) || 0) !== 0
      )
      .map((it) => ({
        billNo: (it.billNo || "").trim(),
        billDate: it.billDate || formData.billDate || todayIso,
        vendorName: (it.vendorName || formData.vendorName || "").trim(),
        vendorGstNo: (it.vendorGstNo || formData.vendorGstNo || "").trim(),
        category: it.category || formData.category || "General",
        description: (it.description || "").trim(),
        taxCode: it.taxCode || "TX",
        amountExclGst: parseFloat(it.amountExclGst) || 0,
        gstPaid: parseFloat(it.gstPaid) || 0,
      }));

    const resolvedVendor =
      (validItems.find((it) => it.vendorName)?.vendorName || "") ||
      formData.vendorName.trim();

    if (!resolvedVendor) {
      notify("Please enter Vendor / Provider in at least one bill row", true);
      return;
    }
    if (validItems.length === 0) {
      notify("Please enter at least one bill row with amount or details", true);
      return;
    }

    setSaving(true);
    try {
      const uniqueCodes = [...new Set(validItems.map((it) => it.taxCode))];
      const summaryCode = uniqueCodes.length === 1 ? uniqueCodes[0] : "MIXED";
      const summaryDate = validItems[0]?.billDate || formData.billDate || todayIso;
      const summaryGstNo = validItems.find((it) => it.vendorGstNo)?.vendorGstNo || formData.vendorGstNo.trim();
      const uniqueCats = [...new Set(validItems.map((it) => it.category).filter(Boolean))];
      const summaryCat = uniqueCats.length === 1 ? uniqueCats[0] : (uniqueCats[0] || "General");
      const summaryBillNo = validItems.map((it) => it.billNo).filter(Boolean).slice(0, 3).join(", ");
      const summaryDesc = validItems.map((it) => it.description).filter(Boolean).slice(0, 3).join("; ");

      const payload = {
        billDate: summaryDate,
        dueDate: formData.dueDate || null,
        periodLabel: derivePeriodFromDate(summaryDate) || (formData.periodLabel || "").trim(),
        billNo: summaryBillNo,
        vendorName: resolvedVendor,
        vendorGstNo: summaryGstNo,
        category: summaryCat,
        description: summaryDesc,
        taxCode: summaryCode,
        amountExclGst: formExcl,
        gstPaid: formGstPaid,
        paymentStatus: formData.paymentStatus || "Paid",
        paymentMethod: formData.paymentMethod || "Bank Transfer",
        attachmentPath: formData.attachmentPath || "",
        attachmentName: formData.attachmentName || "",
        projectNo: (formData.projectNo || "").trim(),
        notes: formData.notes.trim(),
        items: validItems,
      };

      if (editingBill) {
        await axios.put(`${API}/api/company-purchase-bills/${editingBill.id}`, payload);
        notify("Purchase Bill updated — synced with GST Submission!");
      } else {
        await axios.post(`${API}/api/company-purchase-bills`, payload);
        notify("Purchase Bill saved — claimable GST synced with GST Submission!");
      }
      setShowFormModal(false);
      await loadBills();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to save purchase bill", true);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBill = async (bill) => {
    const label = bill.billNo || bill.vendorName || `#${bill.id}`;
    if (!window.confirm(`Delete Purchase Bill ${label}?`)) return;
    try {
      await axios.delete(`${API}/api/company-purchase-bills/${bill.id}`);
      notify(`Purchase Bill ${label} deleted`);
      if (selectedBill && selectedBill.id === bill.id) setShowViewModal(false);
      await loadBills();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to delete purchase bill", true);
    }
  };

  const resolvePrintRowsForBillAndMonth = useCallback(
    (bill, monthIso) => {
      const toFlatRows = (b) => {
        const subItems = Array.isArray(b?.items) && b.items.length > 0 ? b.items : null;
        if (subItems) {
          return subItems.map((it) => {
            const excl = parseFloat(it.amountExclGst) || 0;
            const gst = parseFloat(it.gstPaid) || 0;
            const tot = it.total !== undefined ? parseFloat(it.total) || 0 : excl + gst;
            return {
              billDate: it.billDate || b.billDate,
              billNo: it.billNo || "—",
              vendorName: it.vendorName || b.vendorName || "—",
              category: it.category || b.category || "—",
              description: it.description || "—",
              amountExclGst: excl,
              gstPaid: gst,
              total: tot,
            };
          });
        }
        return [
          {
            billDate: b.billDate,
            billNo: b.billNo || `#${b.id}`,
            vendorName: b.vendorName || "—",
            category: b.category || "General",
            description: b.description || "—",
            amountExclGst: parseFloat(b.amountExclGst) || 0,
            gstPaid: parseFloat(b.gstPaid) || 0,
            total: parseFloat(b.total) || 0,
          },
        ];
      };

      const targetMonth = monthIso || "";
      const billBaseMonth = deriveMonthIso(bill?.billDate);

      if (!targetMonth || (bill && billBaseMonth === targetMonth)) {
        return toFlatRows(bill);
      }

      const matchingBills = bills.filter((b) => {
        if (deriveMonthIso(b.billDate) === targetMonth) return true;
        if (Array.isArray(b.items)) {
          return b.items.some((it) => deriveMonthIso(it.billDate || b.billDate) === targetMonth);
        }
        return false;
      });

      const flattened = matchingBills.flatMap(toFlatRows).filter((row) => {
        const rowMonth = deriveMonthIso(row.billDate);
        return !rowMonth || rowMonth === targetMonth;
      });
      return flattened;
    },
    [bills]
  );

  const openPrintPreview = (bill) => {
    setPrintPreviewBill(bill);
    setPrintMonth(deriveMonthIso(bill?.billDate) || todayIso.slice(0, 7));
    setShowPrintPreviewModal(true);
  };

  const handlePrintSingleBill = (bill, monthOverride = null) => {
    const selectedYm = monthOverride !== null ? monthOverride : deriveMonthIso(bill?.billDate);
    const monthLabel = formatMonthDisplay(selectedYm);
    const rows = resolvePrintRowsForBillAndMonth(bill, selectedYm);
    const totalPrice = rows.reduce((s, r) => s + (parseFloat(r.amountExclGst) || 0), 0);
    const totalGstPaid = rows.reduce((s, r) => s + (parseFloat(r.gstPaid) || 0), 0);
    const totalAmount = rows.reduce((s, r) => s + (parseFloat(r.total) || 0), 0);
    const itemRowsHtml =
      rows.length > 0
        ? rows
            .map(
              (r, idx) => `<tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td>${escHtml(formatDateDMY(r.billDate))}</td>
              <td><strong>${escHtml(r.billNo || "—")}</strong></td>
              <td>${escHtml(r.vendorName || "—")}</td>
              <td>${escHtml(r.category || "—")}</td>
              <td>${escHtml(r.description || "—")}</td>
              <td style="text-align:right;">$${fmt(r.amountExclGst)}</td>
              <td style="text-align:right;">$${fmt(r.gstPaid)}</td>
              <td style="text-align:right;font-weight:700;">$${fmt(r.total)}</td>
            </tr>`
            )
            .join("")
        : `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:16px;">No purchase bills recorded for ${escHtml(monthLabel)}</td></tr>`;

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
      <title>Purchase_Bill_${escHtml(bill?.billNo || selectedYm || bill?.id || "")}</title>
      <style>
        ${COMPANY_STAMP_CSS}
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        @page { size: A4 portrait; margin: 0; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; margin: 0; padding: 10mm 12mm 14mm 12mm !important; font-size: 10pt; }
        .hdr-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .hdr-left { width: 110px; vertical-align: middle; }
        .hdr-left img { width: 96px; height: auto; }
        .hdr-mid { text-align: center; vertical-align: middle; padding: 0 8px; }
        .hdr-right { width: 110px; text-align: right; vertical-align: middle; }
        .hdr-right img { width: 58px; height: auto; }
        .co-name { color: #0b2f6b; font-size: 13pt; font-weight: 800; text-transform: uppercase; }
        .co-tags { color: #0284c7; font-size: 8.2pt; font-weight: 600; margin: 2px 0; }
        .co-info { color: #475569; font-size: 8pt; line-height: 1.35; }
        .divider { border-top: 3px solid #0b2f6b; border-bottom: 1px solid #38bdf8; height: 5px; margin: 8px 0 12px; }
        .title { text-align: center; color: #0b2f6b; font-size: 13pt; font-weight: 800; letter-spacing: 1px; margin-bottom: 4px; }
        .month-sub { text-align: center; color: #1e293b; font-size: 9.5pt; font-weight: 700; margin-bottom: 12px; }
        table.amt { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        table.amt th, table.amt td { border: 1px solid #9db4d4; padding: 8px 10px; }
        table.amt thead th { background: #0b2f6b; color: #fff; font-size: 9pt; }
        table.amt tfoot td { background: #0b2f6b; color: #fff; font-weight: 800; font-size: 10pt; }
        .sign-row { display: flex; justify-content: flex-end; align-items: flex-end; margin-top: 24px; border-top: 1px dashed #9db4d4; padding-top: 10px; }
      </style></head><body>
      <table class="hdr-table"><tr>
        <td class="hdr-left"><img src="${POWERQ_LOGO_BASE64}" alt="Logo" /></td>
        <td class="hdr-mid">
          <div class="co-name">POWERQ MAX ENGINEERING PTE LTD</div>
          <div class="co-tags">Electrical &bull; BMS &bull; ELV &amp; Security &bull; Fire Alarm &bull; Renovation &bull; IT</div>
          <div class="co-info">UEN: 202649167W | 10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</div>
          <div class="co-info">Tel: +65 9860 4001 | Email: powerqmaxengineering@gmail.com</div>
        </td>
        <td class="hdr-right"><img src="${BCA_LOGO_BASE64}" alt="BCA" /></td>
      </tr></table>
      <div class="divider"></div>
      <div class="title">COMPANY PURCHASE BILL</div>
      <div class="month-sub">Month: ${escHtml(monthLabel)}</div>
      <table class="amt">
        <thead><tr>
          <th style="width:28px;text-align:center;">No.</th>
          <th>Date of Purchase</th>
          <th>Bill No.</th>
          <th>Vendor</th>
          <th>Category</th>
          <th>Description</th>
          <th style="text-align:right;">Price</th>
          <th style="text-align:right;">GST</th>
          <th style="text-align:right;">Subtotal (SGD)</th>
        </tr></thead>
        <tbody>${itemRowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="6">TOTAL PURCHASE BILL (${rows.length} ${rows.length === 1 ? "Bill" : "Bills"})</td>
          <td style="text-align:right;">$${fmt(totalPrice)}</td>
          <td style="text-align:right;">$${fmt(totalGstPaid)}</td>
          <td style="text-align:right;color:#fde047;">$${fmt(totalAmount)}</td>
        </tr></tfoot>
      </table>
      <div class="sign-row">
        <div>${renderCompanyStampBlock()}</div>
      </div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_Purchase_Bill_${bill?.billNo || selectedYm || bill?.id || ""}`);
  };

  const handlePrintRegister = () => {
    if (bills.length === 0) {
      notify("No company purchase bills to print", true);
      return;
    }
    const rowsHtml = bills
      .map(
        (b, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${escHtml(formatDateDMY(b.billDate))}</td>
        <td>${escHtml(b.billNo || "—")}</td>
        <td>${escHtml(b.vendorName || "—")}</td>
        <td>${escHtml(b.category || "—")}</td>
        <td>${escHtml(b.description || "—")}</td>
        <td>${escHtml(b.paymentStatus || "Paid")}</td>
        <td style="text-align:right;">$${fmt(b.amountExclGst)}</td>
        <td style="text-align:right;">$${fmt(b.gstPaid)}</td>
        <td style="text-align:right;font-weight:700;">$${fmt(b.total)}</td>
      </tr>`
      )
      .join("");

    const periodTitle = filterPeriod === "All" ? "All Periods" : filterPeriod;
    const html = `<!DOCTYPE html><html><head><title>Company Purchase Bills - ${escHtml(periodTitle)}</title>
      <style>
        ${COMPANY_STAMP_CSS}
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        @page { size: A4 portrait; margin: 0; }
        body { font-family: Arial, sans-serif; margin: 0; padding: 10mm 12mm 14mm 12mm !important; color: #1e293b; font-size: 11px; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 10px; margin-bottom: 12px; }
        .hdr img { height: 52px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 17px; }
        .hdr-mid p { margin: 2px 0; font-size: 10.5px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 6px; font-weight: bold; font-size: 12.5px; margin-bottom: 10px; }
        table { width: 100%; border-collapse: collapse; font-size: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
        th { background: #1e3a8a; color: #fff; }
        tfoot td { background: #0b2f6b; color: #fff; font-weight: bold; }
        .stamp-wrap { margin-top: 20px; display: flex; justify-content: flex-end; }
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
      <div class="title-bar">COMPANY PURCHASE BILLS REGISTER — ${escHtml(periodTitle)}</div>
      <table>
        <thead><tr>
          <th style="text-align:center;">No.</th><th>Date of Purchase</th><th>Bill #</th><th>Vendor</th><th>Category</th>
          <th>Description</th><th>Status</th>
          <th style="text-align:right;">Price</th>
          <th style="text-align:right;">GST</th>
          <th style="text-align:right;">Subtotal</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="7">TOTAL (${bills.length} Bills)</td>
          <td style="text-align:right;">$${fmt(stats.amountExclGst)}</td>
          <td style="text-align:right;">$${fmt(stats.gstPaid)}</td>
          <td style="text-align:right;">$${fmt(stats.total)}</td>
        </tr></tfoot>
      </table>
      <div class="stamp-wrap">${renderCompanyStampBlock()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_PurchaseBills_${periodTitle}`);
  };

  const styles = {
    container: {
      padding: "24px",
      minHeight: "100vh",
      backgroundColor: "#0f172a",
      color: "#f8fafc",
      fontFamily: "system-ui, -apple-system, sans-serif",
    },
    headerRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "20px",
      flexWrap: "wrap",
      gap: "14px",
    },
    title: {
      fontSize: "26px",
      fontWeight: "700",
      color: "#ffffff",
      display: "flex",
      alignItems: "center",
      gap: "12px",
      margin: 0,
    },
    btnPrimary: {
      backgroundColor: "#2563eb",
      color: "#ffffff",
      padding: "10px 18px",
      borderRadius: "8px",
      border: "none",
      fontWeight: "600",
      fontSize: "13px",
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
      cursor: "pointer",
    },
    btnSecondary: {
      backgroundColor: "#334155",
      color: "#ffffff",
      padding: "9px 15px",
      borderRadius: "8px",
      border: "none",
      fontWeight: "600",
      fontSize: "13px",
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
      cursor: "pointer",
    },
    statsGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
      gap: "16px",
      marginBottom: "20px",
    },
    statCard: {
      backgroundColor: "#1e293b",
      borderRadius: "12px",
      padding: "18px 20px",
      border: "1px solid #334155",
      display: "flex",
      alignItems: "center",
      gap: "14px",
    },
    statIconBox: {
      width: "46px",
      height: "46px",
      borderRadius: "10px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "20px",
      flexShrink: 0,
    },
    filterBar: {
      backgroundColor: "#1e293b",
      padding: "14px 18px",
      borderRadius: "12px",
      border: "1px solid #334155",
      display: "flex",
      flexWrap: "wrap",
      gap: "12px",
      alignItems: "center",
      marginBottom: "18px",
    },
    input: {
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      borderRadius: "8px",
      padding: "9px 12px",
      color: "#ffffff",
      fontSize: "13px",
      outline: "none",
      boxSizing: "border-box",
    },
    tableContainer: {
      backgroundColor: "#1e293b",
      borderRadius: "12px",
      border: "1px solid #334155",
      overflowX: "auto",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "left",
      fontSize: "13px",
    },
    th: {
      backgroundColor: "#111827",
      color: "#94a3b8",
      padding: "12px 14px",
      fontWeight: "600",
      textTransform: "uppercase",
      fontSize: "11px",
      letterSpacing: "0.5px",
      borderBottom: "1px solid #334155",
      whiteSpace: "nowrap",
    },
    td: {
      padding: "13px 14px",
      borderBottom: "1px solid #334155",
      color: "#e2e8f0",
    },
    modalOverlay: {
      position: "fixed",
      inset: 0,
      backgroundColor: "rgba(0,0,0,0.72)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 10000,
      padding: "76px 20px 24px",
    },
    modalCard: {
      backgroundColor: "#1e293b",
      border: "1px solid #334155",
      borderRadius: "14px",
      padding: "24px",
      width: "100%",
      maxWidth: "820px",
      maxHeight: "calc(100vh - 104px)",
      overflowY: "auto",
    },
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.headerRow}>
        <div>
          <h1 style={styles.title}>
            <FaReceipt color="#38bdf8" /> Purchase Bills
          </h1>
          <p style={{ color: "#94a3b8", fontSize: "13.5px", margin: "4px 0 0 0" }}>
            Company operating, utility, rent &amp; supplier bills — synced automatically with GST Submission Input Tax
          </p>
        </div>

        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button style={styles.btnSecondary} onClick={loadBills} title="Refresh">
            <FaSyncAlt />
          </button>
          <button
            style={{ ...styles.btnSecondary, backgroundColor: "#7c3aed" }}
            onClick={handlePrintRegister}
          >
            <FaPrint /> Print Register
          </button>
          <button
            style={{ ...styles.btnSecondary, backgroundColor: "#0f766e" }}
            onClick={() => navigate("/gst-return")}
          >
            GST Submission <FaArrowRight size={11} />
          </button>
          <button style={styles.btnPrimary} onClick={handleOpenAdd}>
            <FaPlus /> Add Purchase Bill
          </button>
        </div>
      </div>

      {/* Info Banner */}
      <div
        style={{
          backgroundColor: "rgba(56, 189, 248, 0.08)",
          border: "1px solid rgba(56, 189, 248, 0.28)",
          borderRadius: "10px",
          padding: "11px 16px",
          marginBottom: "18px",
          display: "flex",
          alignItems: "center",
          gap: "10px",
          fontSize: "12.5px",
          color: "#cbd5e1",
        }}
      >
        <FaInfoCircle color="#38bdf8" size={16} />
        <span>
          Record company bills (utilities, rent, hardware, services, subscriptions) with optional PDF/image attachment.
          Recorded GST automatically flows into <strong>GST Submission (Box 5 &amp; Box 7)</strong>.
        </span>
      </div>

      {/* Notifications */}
      {err && (
        <div style={{ background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.35)", color: "#f87171", padding: "10px 16px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>
          {err}
        </div>
      )}
      {ok && (
        <div style={{ background: "rgba(16,185,129,0.15)", border: "1px solid rgba(16,185,129,0.35)", color: "#34d399", padding: "10px 16px", borderRadius: 8, marginBottom: 14, fontSize: 13 }}>
          {ok}
        </div>
      )}

      {/* KPI Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(56,189,248,0.15)", color: "#38bdf8" }}>
            <FaFileInvoiceDollar />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Total Bills ({stats.count})</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#ffffff", marginTop: "2px" }}>
              ${fmt(stats.amountExclGst)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Total Price</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(245,158,11,0.15)", color: "#fbbf24" }}>
            <FaCoins />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>GST</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#fbbf24", marginTop: "2px" }}>
              ${fmt(stats.gstPaid)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Across all recorded bills</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(16,185,129,0.15)", color: "#10b981" }}>
            <FaCheckCircle />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Claimable Input Tax</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#10b981", marginTop: "2px" }}>
              ${fmt(stats.gstClaimable)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>TX &amp; IM codes (IRAS Box 7)</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(239,68,68,0.15)", color: "#f87171" }}>
            <FaClock />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Unpaid / Partial ({stats.unpaidCount})</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#f87171", marginTop: "2px" }}>
              ${fmt(stats.unpaidAmount)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Subtotal: ${fmt(stats.total)}</div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div style={styles.filterBar}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: "1 1 220px" }}>
          <FaSearch color="#64748b" />
          <input
            type="text"
            placeholder="Search bill #, vendor, category, description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...styles.input, width: "100%" }}
          />
        </div>

        <select value={filterPeriod} onChange={(e) => setFilterPeriod(e.target.value)} style={styles.input}>
          <option value="All">All Periods</option>
          {periods.map((p) => (
            <option key={p} value={p}>{p}</option>
          ))}
        </select>

        <select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)} style={styles.input}>
          <option value="">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} style={styles.input}>
          <option value="">All Statuses</option>
          {PAYMENT_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Bill Date</th>
              <th style={styles.th}>Bill No.</th>
              <th style={styles.th}>Vendor / Provider</th>
              <th style={styles.th}>Category</th>
              <th style={styles.th}>Description</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Price ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>GST ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Subtotal ($)</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Bill File</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#94a3b8" }}>
                  Loading company purchase bills...
                </td>
              </tr>
            ) : bills.length === 0 ? (
              <tr>
                <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "40px", color: "#64748b" }}>
                  No company purchase bills recorded yet. Click &ldquo;+ Add Purchase Bill&rdquo; to record one.
                </td>
              </tr>
            ) : (
              bills.map((bill) => {
                const statusColor =
                  bill.paymentStatus === "Paid"
                    ? { bg: "rgba(16,185,129,0.16)", fg: "#34d399" }
                    : bill.paymentStatus === "Partial"
                    ? { bg: "rgba(245,158,11,0.16)", fg: "#fbbf24" }
                    : { bg: "rgba(239,68,68,0.16)", fg: "#f87171" };
                return (
                  <tr key={bill.id}>
                    <td style={styles.td}>{formatDate(bill.billDate)}</td>
                    <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>
                      <div>{bill.billNo || "—"}</div>
                      {Array.isArray(bill.items) && bill.items.length > 1 && (
                        <div style={{ fontSize: "10.5px", fontWeight: "600", color: "#34d399" }}>
                          {bill.items.length} bills included
                        </div>
                      )}
                    </td>
                    <td style={styles.td}>
                      <div style={{ fontWeight: "600", color: "#ffffff" }}>{bill.vendorName || "—"}</div>
                      {bill.vendorGstNo && (
                        <div style={{ fontSize: "11px", color: "#94a3b8" }}>GST/UEN: {bill.vendorGstNo}</div>
                      )}
                    </td>
                    <td style={{ ...styles.td, color: "#cbd5e1" }}>{bill.category || "General"}</td>
                    <td style={{ ...styles.td, color: "#94a3b8", maxWidth: "220px" }}>{bill.description || "—"}</td>
                    <td style={{ ...styles.td, textAlign: "right" }}>${fmt(bill.amountExclGst)}</td>
                    <td style={{ ...styles.td, textAlign: "right", color: "#fbbf24" }}>${fmt(bill.gstPaid)}</td>
                    <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>${fmt(bill.total)}</td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: "12px",
                          fontSize: "11px",
                          fontWeight: "700",
                          backgroundColor: statusColor.bg,
                          color: statusColor.fg,
                        }}
                      >
                        {bill.paymentStatus || "Paid"}
                      </span>
                    </td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      {bill.attachmentPath ? (
                        <a
                          href={`${API}${bill.attachmentPath}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: "#38bdf8", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "4px", fontSize: "12px" }}
                          title={bill.attachmentName || "Open Attached Bill"}
                        >
                          <FaPaperclip /> View
                        </a>
                      ) : (
                        <span style={{ color: "#475569", fontSize: "12px" }}>—</span>
                      )}
                    </td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <ActionGroup align="center">
                        <ActionBtn
                          variant="view"
                          onClick={() => {
                            setSelectedBill(bill);
                            setShowViewModal(true);
                          }}
                          title="View Details"
                        >
                          <Eye size={15} />
                        </ActionBtn>
                        <ActionBtn variant="edit" onClick={() => handleOpenEdit(bill)} title="Edit Bill">
                          <Pencil size={15} />
                        </ActionBtn>
                        <ActionBtn variant="print" onClick={() => openPrintPreview(bill)} title="Print Purchase Bill">
                          <Printer size={15} />
                        </ActionBtn>
                        <ActionBtn variant="delete" onClick={() => handleDeleteBill(bill)} title="Delete Bill">
                          <Trash2 size={15} />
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

      {/* Add / Edit Modal */}
      {showFormModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "980px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid #334155" }}>
              <h2 style={{ fontSize: "19px", fontWeight: "800", color: "#ffffff", margin: 0 }}>
                {editingBill ? "Edit Purchase Bill" : "New Company Purchase Bill"}
              </h2>
              <button
                type="button"
                onClick={() => setShowFormModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveBill}>
              <datalist id="company-bill-vendors">
                <option value="SP Group" />
                <option value="PUB Singapore" />
                <option value="Singtel" />
                <option value="StarHub" />
                {suppliers.map((s) => (
                  <option key={s.id} value={s.company || s.company_name || s.name || ""} />
                ))}
              </datalist>
              <datalist id="company-bill-projects">
                {projectOptions.map((p) => (
                  <option key={p.id} value={p.projectNo}>
                    {p.projectName}
                  </option>
                ))}
              </datalist>

              <div style={{ marginBottom: "12px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: "10px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>
                    Project No. (Optional — tags bill to Project Expenses)
                  </label>
                  <input
                    type="text"
                    list="company-bill-projects"
                    value={formData.projectNo || ""}
                    onChange={(e) => setFormData((prev) => ({ ...prev, projectNo: e.target.value }))}
                    style={{ ...styles.input, width: "100%", padding: "8px 10px", fontSize: "12.5px" }}
                    placeholder="e.g. PQM-PRJ-0001"
                  />
                </div>
              </div>

              {/* Multiple Bills inside this Purchase Bill */}
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px", marginBottom: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "10px" }}>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: "700", color: "#f8fafc" }}>
                      Bills Included in This Purchase Bill ({(formData.items || []).length})
                    </div>
                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                      Add one or more bills below — each bill includes Date of Purchase, Bill No., Vendor, Category &amp; GST amount.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={addSubBillRow}
                    style={{
                      backgroundColor: "#059669",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: "8px",
                      padding: "7px 12px",
                      fontSize: "12px",
                      fontWeight: "600",
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <FaPlus size={11} /> Add More Bill
                  </button>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "10px" }}>
                  {(formData.items || []).map((it, idx) => {
                    const rowExcl = parseFloat(it.amountExclGst) || 0;
                    const rowGst = parseFloat(it.gstPaid) || 0;
                    const rowTotal = rowExcl + rowGst;
                    return (
                      <div
                        key={idx}
                        style={{
                          background: "#1e293b",
                          border: "1px solid #334155",
                          borderRadius: "8px",
                          padding: "10px 12px",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                          <span style={{ fontSize: "11.5px", fontWeight: "700", color: "#38bdf8" }}>
                            Bill #{idx + 1}
                          </span>
                          <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "11.5px" }}>
                            <span style={{ color: "#60a5fa", fontWeight: "700" }}>
                              Subtotal: ${fmt(rowTotal)}
                            </span>
                            {(formData.items || []).length > 1 && (
                              <button
                                type="button"
                                onClick={() => removeSubBillRow(idx)}
                                title="Remove this bill row"
                                style={{
                                  background: "rgba(239,68,68,0.15)",
                                  border: "1px solid rgba(239,68,68,0.35)",
                                  color: "#f87171",
                                  borderRadius: "6px",
                                  padding: "3px 7px",
                                  cursor: "pointer",
                                  display: "inline-flex",
                                  alignItems: "center",
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: "8px" }}>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Date of Purchase *</label>
                            <input
                              type="date"
                              required
                              value={it.billDate || ""}
                              onChange={(e) => updateSubBillField(idx, "billDate", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                            />
                          </div>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Bill / Inv No.</label>
                            <input
                              type="text"
                              value={it.billNo}
                              onChange={(e) => updateSubBillField(idx, "billNo", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                              placeholder="e.g. SP-1042"
                            />
                          </div>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Vendor / Provider</label>
                            <input
                              type="text"
                              list="company-bill-vendors"
                              value={it.vendorName}
                              onChange={(e) => updateSubBillField(idx, "vendorName", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                              placeholder={formData.vendorName || "Vendor"}
                            />
                          </div>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Category</label>
                            <select
                              value={it.category}
                              onChange={(e) => updateSubBillField(idx, "category", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                            >
                              {CATEGORIES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Description</label>
                            <input
                              type="text"
                              value={it.description}
                              onChange={(e) => updateSubBillField(idx, "description", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                              placeholder="Item / bill details"
                            />
                          </div>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Price ($)</label>
                            <input
                              type="number"
                              step="0.01"
                              value={it.amountExclGst}
                              onChange={(e) => updateSubBillField(idx, "amountExclGst", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                              placeholder="0.00"
                            />
                          </div>
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "3px" }}>
                              <label style={{ fontSize: "10.5px", color: "#94a3b8" }}>GST ($)</label>
                              <button
                                type="button"
                                onClick={() => {
                                  const auto = autoCalcGst(it.amountExclGst);
                                  setFormData((prev) => ({
                                    ...prev,
                                    items: (prev.items || []).map((row, rIdx) =>
                                      rIdx === idx ? { ...row, gstPaid: auto, manualGst: false } : row
                                    ),
                                  }));
                                }}
                                style={{
                                  background: "rgba(56,189,248,0.14)",
                                  color: "#38bdf8",
                                  border: "1px solid rgba(56,189,248,0.35)",
                                  borderRadius: "4px",
                                  padding: "0px 5px",
                                  fontSize: "9.5px",
                                  fontWeight: "600",
                                  cursor: "pointer",
                                }}
                              >
                                {gstRate}%
                              </button>
                            </div>
                            <input
                              type="number"
                              step="0.01"
                              value={it.gstPaid}
                              onChange={(e) => updateSubBillField(idx, "gstPaid", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                              placeholder="0.00"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", fontSize: "12.5px", paddingTop: "8px", borderTop: "1px solid #1e293b" }}>
                  <span style={{ color: "#94a3b8" }}>
                    Price: <strong style={{ color: "#e2e8f0" }}>${fmt(formExcl)}</strong>
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    GST: <strong style={{ color: "#fbbf24" }}>${fmt(formGstPaid)}</strong>
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    Claimable (Box 7): <strong style={{ color: formGstClaimable > 0 ? "#34d399" : "#64748b" }}>${fmt(formGstClaimable)}</strong>
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    Subtotal: <strong style={{ color: "#60a5fa", fontSize: "14px" }}>${fmt(formTotal)}</strong>
                  </span>
                </div>
              </div>

              {/* Attachment & Notes */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: "12px", marginBottom: "18px" }}>
                <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "12px" }}>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "6px" }}>
                    Attach Company Bill (PDF / Image)
                  </label>
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "8px",
                      backgroundColor: "#1e293b",
                      border: "1px dashed #475569",
                      borderRadius: "8px",
                      padding: "8px 12px",
                      fontSize: "12px",
                      color: "#38bdf8",
                      cursor: "pointer",
                    }}
                  >
                    <FaUpload /> {uploading ? "Uploading..." : formData.attachmentName ? "Replace File" : "Choose File"}
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xlsx,.csv"
                      onChange={handleFileUpload}
                      style={{ display: "none" }}
                    />
                  </label>
                  {formData.attachmentName && (
                    <div style={{ marginTop: "8px", fontSize: "12px", color: "#34d399", display: "flex", alignItems: "center", gap: "8px" }}>
                      <FaPaperclip />
                      <span>{formData.attachmentName}</span>
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, attachmentPath: "", attachmentName: "" }))}
                        style={{ background: "none", border: "none", color: "#f87171", cursor: "pointer", fontSize: "11px" }}
                      >
                        Remove
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Notes</label>
                  <textarea
                    rows={3}
                    value={formData.notes}
                    onChange={(e) => setFormData((prev) => ({ ...prev, notes: e.target.value }))}
                    style={{ ...styles.input, width: "100%", resize: "vertical" }}
                    placeholder="Optional internal remarks or payment reference..."
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button type="button" onClick={() => setShowFormModal(false)} style={styles.btnSecondary}>
                  Cancel
                </button>
                <button type="submit" disabled={saving || uploading} style={styles.btnPrimary}>
                  {saving ? "Saving..." : editingBill ? "Update Purchase Bill" : "Save Purchase Bill"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal */}
      {showViewModal && selectedBill && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "700px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid #334155" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "700", color: "#ffffff", margin: 0 }}>
                Purchase Bill — {selectedBill.billNo || `#${selectedBill.id}`}
              </h2>
              <button
                type="button"
                onClick={() => setShowViewModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px", marginBottom: "16px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", fontSize: "13px" }}>
              <span>Price: <strong>${fmt(selectedBill.amountExclGst)}</strong></span>
              <span>GST: <strong style={{ color: "#fbbf24" }}>${fmt(selectedBill.gstPaid)}</strong></span>
              <span>Subtotal: <strong style={{ color: "#38bdf8" }}>${fmt(selectedBill.total)}</strong></span>
            </div>

            {Array.isArray(selectedBill.items) && selectedBill.items.length > 0 && (
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", overflowX: "auto", marginBottom: "16px" }}>
                <div style={{ padding: "8px 12px", fontSize: "12px", fontWeight: "700", color: "#38bdf8", borderBottom: "1px solid #1e293b" }}>
                  Bills Included ({selectedBill.items.length})
                </div>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                  <thead>
                    <tr style={{ background: "#111827", color: "#94a3b8" }}>
                      <th style={{ padding: "7px 10px", textAlign: "center" }}>#</th>
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Date of Purchase</th>
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Bill No.</th>
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Vendor</th>
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Description</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>Price</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>GST</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedBill.items.map((it, idx) => (
                      <tr key={idx} style={{ borderTop: "1px solid #1e293b" }}>
                        <td style={{ padding: "7px 10px", textAlign: "center", color: "#64748b" }}>{idx + 1}</td>
                        <td style={{ padding: "7px 10px", color: "#cbd5e1", whiteSpace: "nowrap" }}>{formatDateDMY(it.billDate || selectedBill.billDate)}</td>
                        <td style={{ padding: "7px 10px", color: "#38bdf8", fontWeight: "600" }}>{it.billNo || "—"}</td>
                        <td style={{ padding: "7px 10px" }}>{it.vendorName || selectedBill.vendorName || "—"}</td>
                        <td style={{ padding: "7px 10px", color: "#94a3b8" }}>{it.description || "—"}</td>
                        <td style={{ padding: "7px 10px", textAlign: "right" }}>${fmt(it.amountExclGst)}</td>
                        <td style={{ padding: "7px 10px", textAlign: "right", color: "#fbbf24" }}>${fmt(it.gstPaid)}</td>
                        <td style={{ padding: "7px 10px", textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>${fmt(it.total ?? ((parseFloat(it.amountExclGst) || 0) + (parseFloat(it.gstPaid) || 0)))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {selectedBill.attachmentPath && (
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "12px", marginBottom: "16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span style={{ fontSize: "12.5px", color: "#cbd5e1" }}>
                    <FaPaperclip /> {selectedBill.attachmentName || "Attached Bill Document"}
                  </span>
                  <a
                    href={`${API}${selectedBill.attachmentPath}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: "#38bdf8", fontSize: "12.5px", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: "5px" }}
                  >
                    Open File <FaExternalLinkAlt size={11} />
                  </a>
                </div>
                {isImageFile(selectedBill.attachmentPath) && (
                  <img
                    src={`${API}${selectedBill.attachmentPath}`}
                    alt="Attached Bill"
                    style={{ maxWidth: "100%", maxHeight: "280px", borderRadius: "8px", border: "1px solid #334155" }}
                  />
                )}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button type="button" style={styles.btnSecondary} onClick={() => setShowViewModal(false)}>
                Close
              </button>
              <button
                type="button"
                style={{ ...styles.btnPrimary, backgroundColor: "#7c3aed" }}
                onClick={() => {
                  setShowViewModal(false);
                  openPrintPreview(selectedBill);
                }}
              >
                <FaPrint /> Print Purchase Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Page Preview Modal with Month Selector below title */}
      {showPrintPreviewModal && printPreviewBill && (() => {
        const previewRows = resolvePrintRowsForBillAndMonth(printPreviewBill, printMonth);
        const previewPrice = previewRows.reduce((s, r) => s + (parseFloat(r.amountExclGst) || 0), 0);
        const previewGst = previewRows.reduce((s, r) => s + (parseFloat(r.gstPaid) || 0), 0);
        const previewTotal = previewRows.reduce((s, r) => s + (parseFloat(r.total) || 0), 0);
        return (
          <div style={styles.modalOverlay}>
            <div style={{ ...styles.modalCard, maxWidth: "880px", backgroundColor: "#ffffff", color: "#0f172a" }}>
              {/* Top Action Bar */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", paddingBottom: "12px", marginBottom: "16px", borderBottom: "1px solid #cbd5e1" }}>
                <div style={{ fontSize: "14px", fontWeight: "700", color: "#0b2f6b" }}>
                  Print Preview — Company Purchase Bill
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <button
                    type="button"
                    onClick={() => handlePrintSingleBill(printPreviewBill, printMonth)}
                    style={{ ...styles.btnPrimary, backgroundColor: "#0b2f6b" }}
                  >
                    <FaPrint /> Print / Save PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowPrintPreviewModal(false)}
                    style={{ ...styles.btnSecondary, backgroundColor: "#475569" }}
                  >
                    Close
                  </button>
                </div>
              </div>

              {/* Letterhead */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" }}>
                <img src={POWERQ_LOGO_BASE64} alt="PowerQ Max Logo" style={{ width: "96px", height: "auto" }} />
                <div style={{ textAlign: "center", flex: 1 }}>
                  <div style={{ color: "#0b2f6b", fontSize: "16px", fontWeight: "800", textTransform: "uppercase" }}>
                    POWERQ MAX ENGINEERING PTE LTD
                  </div>
                  <div style={{ color: "#0284c7", fontSize: "11px", fontWeight: "600", margin: "2px 0" }}>
                    Electrical &bull; BMS &bull; ELV &amp; Security &bull; Fire Alarm &bull; Renovation &bull; IT
                  </div>
                  <div style={{ color: "#475569", fontSize: "11px" }}>
                    UEN: 202649167W | 10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787
                  </div>
                  <div style={{ color: "#475569", fontSize: "11px" }}>
                    Tel: +65 9860 4001 | Email: powerqmaxengineering@gmail.com
                  </div>
                </div>
                <img src={BCA_LOGO_BASE64} alt="BCA Registered Contractor" style={{ width: "58px", height: "auto" }} />
              </div>

              <div style={{ borderTop: "3px solid #0b2f6b", borderBottom: "1px solid #38bdf8", height: "5px", margin: "10px 0 12px" }} />

              {/* Title + Month Selector right below title */}
              <div style={{ textAlign: "center", color: "#0b2f6b", fontSize: "17px", fontWeight: "800", letterSpacing: "1px", marginBottom: "8px" }}>
                COMPANY PURCHASE BILL
              </div>
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: "10px", marginBottom: "14px", flexWrap: "wrap" }}>
                <label htmlFor="pb-print-month" style={{ fontSize: "12.5px", fontWeight: "700", color: "#1e293b" }}>
                  Select Month:
                </label>
                <input
                  id="pb-print-month"
                  type="month"
                  value={printMonth}
                  onChange={(e) => setPrintMonth(e.target.value)}
                  style={{
                    border: "1px solid #94a3b8",
                    borderRadius: "6px",
                    padding: "5px 10px",
                    fontSize: "12.5px",
                    fontWeight: "600",
                    color: "#0b2f6b",
                    backgroundColor: "#f8fafc",
                  }}
                />
                <span style={{ fontSize: "12.5px", fontWeight: "700", color: "#475569" }}>
                  ({formatMonthDisplay(printMonth)})
                </span>
              </div>

              {/* Preview Table */}
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12.5px" }}>
                  <thead>
                    <tr style={{ backgroundColor: "#0b2f6b", color: "#ffffff" }}>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "center", width: "36px" }}>No.</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "left" }}>Date of Purchase</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "left" }}>Bill No.</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "left" }}>Vendor</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "left" }}>Category</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "left" }}>Description</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "right" }}>Price</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "right" }}>GST</th>
                      <th style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "right" }}>Subtotal (SGD)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {previewRows.length === 0 ? (
                      <tr>
                        <td colSpan="9" style={{ border: "1px solid #9db4d4", padding: "18px", textAlign: "center", color: "#64748b" }}>
                          No purchase bills recorded for {formatMonthDisplay(printMonth)}.
                        </td>
                      </tr>
                    ) : (
                      previewRows.map((r, idx) => (
                        <tr key={idx}>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px", textAlign: "center" }}>{idx + 1}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px", whiteSpace: "nowrap" }}>{formatDateDMY(r.billDate)}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px", fontWeight: "700" }}>{r.billNo || "—"}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px" }}>{r.vendorName || "—"}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px" }}>{r.category || "—"}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px" }}>{r.description || "—"}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px", textAlign: "right" }}>${fmt(r.amountExclGst)}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px", textAlign: "right" }}>${fmt(r.gstPaid)}</td>
                          <td style={{ border: "1px solid #9db4d4", padding: "7px 10px", textAlign: "right", fontWeight: "700" }}>${fmt(r.total)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr style={{ backgroundColor: "#0b2f6b", color: "#ffffff", fontWeight: "800" }}>
                      <td colSpan="6" style={{ border: "1px solid #9db4d4", padding: "8px 10px" }}>
                        TOTAL PURCHASE BILL ({previewRows.length} {previewRows.length === 1 ? "Bill" : "Bills"})
                      </td>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "right" }}>${fmt(previewPrice)}</td>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "right" }}>${fmt(previewGst)}</td>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 10px", textAlign: "right", color: "#fde047" }}>${fmt(previewTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Company Stamp Footer */}
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "20px", borderTop: "1px dashed #9db4d4", paddingTop: "12px" }}>
                <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "flex-start" }}>
                  <div style={{ fontWeight: "700", fontSize: "12px", color: "#000000", marginBottom: "4px" }}>
                    For PowerQ Max Engineering Pte Ltd
                  </div>
                  <div style={{ width: "195px", display: "flex", justifyContent: "center", margin: "2px 0 4px" }}>
                    <img src={COMPANY_STAMP_BASE64} alt="PowerQ Max Company Stamp" style={{ width: "66px", height: "66px", objectFit: "contain", mixBlendMode: "multiply" }} />
                  </div>
                  <div style={{ fontSize: "10.5px", color: "#666666" }}>
                    This is a computer-generated document. No signature is required.
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default CompanyPurchaseBills;
