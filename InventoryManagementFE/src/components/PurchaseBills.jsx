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
      try { if (document.title && window.parent && window.parent !== window) window.parent.document.title = document.title; } catch (e) {}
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
  const originalTitle = document.title || "PowerQMax";
  let titleRestored = false;
  const restoreTitle = () => {
    if (titleRestored) return;
    titleRestored = true;
    document.title = originalTitle;
    window.removeEventListener('afterprint', restoreTitle);
    const existingFrame = document.getElementById('print-clean-iframe');
    if (existingFrame && existingFrame.contentWindow) {
      try { existingFrame.contentWindow.removeEventListener('afterprint', restoreTitle); } catch (e) {}
    }
  };
  if (docTitle) {
    document.title = docTitle;
    window.addEventListener('afterprint', restoreTitle);
    setTimeout(restoreTitle, 60000);
  }
  try {
    let printFrame = document.getElementById('print-clean-iframe');
    if (printFrame) printFrame.parentNode.removeChild(printFrame);
    printFrame = document.createElement('iframe');
    printFrame.id = 'print-clean-iframe';
    Object.assign(printFrame.style, { position: 'fixed', top: '0', left: '0', width: '800px', height: '1000px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-9999' });
    document.body.appendChild(printFrame);
    if (docTitle && printFrame.contentWindow) {
      try { printFrame.contentWindow.addEventListener('afterprint', restoreTitle); } catch (e) {}
    }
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

const TAX_CODE_OPTIONS = [
  { code: "TX", label: "TX — Standard-Rated Purchases (Claimable Input Tax)", hasGst: true, claimable: true },
  { code: "IM", label: "IM — Import of Goods (Claimable Input Tax)", hasGst: true, claimable: true },
  { code: "BL", label: "BL — Disallowed / Blocked Input Tax (Not Claimable)", hasGst: true, claimable: false },
  { code: "ZP", label: "ZP — Zero-Rated Purchases (0%)", hasGst: false, claimable: false },
  { code: "NR", label: "NR — Non-GST Registered Supplier (0%)", hasGst: false, claimable: false },
  { code: "EP", label: "EP — Exempt Purchases (0%)", hasGst: false, claimable: false },
];

const CATEGORIES = [
  "Utilities",
  "Rent & Premises",
  "Materials & Hardware",
  "Subcontractor / Services",
  "Transport & Fuel",
  "Tools & Equipment",
  "IT & Software",
  "Office & Admin",
  "Other",
];

const PAYMENT_METHODS = ["Bank Transfer", "PayNow", "Cash", "GIRO", "Credit Card"];
const PAYMENT_STATUSES = ["Paid", "Unpaid", "Partial"];
const GST_CLAIMABLE = new Set(["TX", "IM"]);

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

  const [filterPeriod, setFilterPeriod] = useState("All");
  const [filterTaxCode, setFilterTaxCode] = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  const [showFormModal, setShowFormModal] = useState(false);
  const [showViewModal, setShowViewModal] = useState(false);
  const [editingBill, setEditingBill] = useState(null);
  const [selectedBill, setSelectedBill] = useState(null);

  const emptySubBill = useCallback(
    (overrides = {}) => ({
      billNo: "",
      billDate: overrides.billDate || todayIso,
      vendorName: overrides.vendorName || "",
      vendorGstNo: overrides.vendorGstNo || "",
      category: overrides.category || "Utilities",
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
    category: "Utilities",
    description: "",
    taxCode: "TX",
    amountExclGst: "",
    gstPaid: "",
    paymentStatus: "Paid",
    paymentMethod: "Bank Transfer",
    attachmentPath: "",
    attachmentName: "",
    notes: "",
    items: [emptySubBill()],
  };
  const [formData, setFormData] = useState(emptyForm);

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
          taxCode: filterTaxCode,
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
  }, [filterPeriod, filterTaxCode, filterCategory, filterStatus, search]);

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
  }, []);

  const autoCalcGst = useCallback(
    (exclVal, taxCode) => {
      const opt = TAX_CODE_OPTIONS.find((t) => t.code === taxCode);
      if (!opt || !opt.hasGst) return "0.00";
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
    let claimable = 0;
    rows.forEach((it) => {
      const e = parseFloat(it.amountExclGst) || 0;
      const g = parseFloat(it.gstPaid) || 0;
      excl += e;
      gstPaid += g;
      if (GST_CLAIMABLE.has((it.taxCode || "TX").toUpperCase())) {
        claimable += g;
      }
    });
    return {
      count: rows.length,
      excl,
      gstPaid,
      claimable,
      total: excl + gstPaid,
    };
  }, [formData.items]);

  const formExcl = (formData.items || []).length > 0 ? itemTotals.excl : (parseFloat(formData.amountExclGst) || 0);
  const formGstPaid = (formData.items || []).length > 0 ? itemTotals.gstPaid : (parseFloat(formData.gstPaid) || 0);
  const formGstClaimable = (formData.items || []).length > 0 ? itemTotals.claimable : (GST_CLAIMABLE.has(formData.taxCode) ? formGstPaid : 0);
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
            category: bill.category || "Utilities",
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
      category: bill.category || "Utilities",
      description: bill.description || "",
      taxCode: bill.taxCode || "TX",
      amountExclGst: bill.amountExclGst ?? "",
      gstPaid: bill.gstPaid ?? "",
      paymentStatus: bill.paymentStatus || "Paid",
      paymentMethod: bill.paymentMethod || "Bank Transfer",
      attachmentPath: bill.attachmentPath || "",
      attachmentName: bill.attachmentName || "",
      notes: bill.notes || "",
      items: existingItems,
    });
    setShowFormModal(true);
  };

  const handleVendorChange = (val) => {
    const lower = val.trim().toLowerCase();
    const matched = suppliers.find(
      (s) =>
        (s.company || s.company_name || "").trim().toLowerCase() === lower ||
        (s.name || "").trim().toLowerCase() === lower
    );
    const gstNo = matched?.gst_number || matched?.gstNumber || matched?.uen || "";
    setFormData((prev) => ({
      ...prev,
      vendorName: val,
      vendorGstNo: gstNo || prev.vendorGstNo,
      items: (prev.items || []).map((it, idx) =>
        idx === 0 && !it.vendorName
          ? { ...it, vendorName: val, vendorGstNo: gstNo || it.vendorGstNo }
          : it
      ),
    }));
  };

  const addSubBillRow = () => {
    setFormData((prev) => ({
      ...prev,
      items: [
        ...(prev.items || []),
        emptySubBill({
          billDate: prev.billDate || todayIso,
          vendorName: prev.vendorName || "",
          vendorGstNo: prev.vendorGstNo || "",
          category: prev.category || "Utilities",
          taxCode: prev.taxCode || "TX",
        }),
      ],
    }));
  };

  const removeSubBillRow = (idx) => {
    setFormData((prev) => {
      const next = (prev.items || []).filter((_, i) => i !== idx);
      return {
        ...prev,
        items: next.length > 0 ? next : [emptySubBill({ billDate: prev.billDate, vendorName: prev.vendorName, category: prev.category })],
      };
    });
  };

  const updateSubBillField = (idx, field, val) => {
    setFormData((prev) => ({
      ...prev,
      items: (prev.items || []).map((it, i) => {
        if (i !== idx) return it;
        const next = { ...it, [field]: val };
        if (field === "taxCode") {
          next.manualGst = false;
          next.gstPaid = autoCalcGst(next.amountExclGst, val);
        } else if (field === "amountExclGst") {
          if (!next.manualGst) {
            next.gstPaid = autoCalcGst(val, next.taxCode);
          }
        } else if (field === "gstPaid") {
          next.manualGst = val !== "";
          if (val === "") next.gstPaid = autoCalcGst(next.amountExclGst, next.taxCode);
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
          (it.description || "").trim() ||
          (parseFloat(it.amountExclGst) || 0) !== 0 ||
          (parseFloat(it.gstPaid) || 0) !== 0
      )
      .map((it) => ({
        billNo: (it.billNo || "").trim(),
        billDate: it.billDate || formData.billDate,
        vendorName: (it.vendorName || formData.vendorName || "").trim(),
        vendorGstNo: (it.vendorGstNo || formData.vendorGstNo || "").trim(),
        category: it.category || formData.category || "General",
        description: (it.description || "").trim(),
        taxCode: it.taxCode || "TX",
        amountExclGst: parseFloat(it.amountExclGst) || 0,
        gstPaid: parseFloat(it.gstPaid) || 0,
      }));

    const resolvedVendor =
      formData.vendorName.trim() ||
      (validItems.find((it) => it.vendorName)?.vendorName || "");

    if (!resolvedVendor) {
      notify("Please enter Vendor / Provider name", true);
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
      const summaryBillNo =
        formData.billNo.trim() ||
        validItems.map((it) => it.billNo).filter(Boolean).slice(0, 3).join(", ");
      const summaryDesc =
        formData.description.trim() ||
        validItems.map((it) => it.description).filter(Boolean).slice(0, 3).join("; ");

      const payload = {
        billDate: formData.billDate,
        dueDate: formData.dueDate || null,
        periodLabel: (formData.periodLabel || "").trim() || derivePeriodFromDate(formData.billDate),
        billNo: summaryBillNo,
        vendorName: resolvedVendor,
        vendorGstNo: formData.vendorGstNo.trim(),
        category: formData.category || "General",
        description: summaryDesc,
        taxCode: summaryCode,
        amountExclGst: formExcl,
        gstPaid: formGstPaid,
        paymentStatus: formData.paymentStatus || "Paid",
        paymentMethod: formData.paymentMethod || "Bank Transfer",
        attachmentPath: formData.attachmentPath || "",
        attachmentName: formData.attachmentName || "",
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

  const handlePrintSingleBill = (bill) => {
    const isClaimable = GST_CLAIMABLE.has(bill.taxCode);
    const subItems = Array.isArray(bill.items) && bill.items.length > 0 ? bill.items : null;
    const itemRowsHtml = subItems
      ? subItems
          .map((it, idx) => {
            const itClaim = GST_CLAIMABLE.has(it.taxCode);
            const itGstClaim = it.gstClaimable !== undefined ? it.gstClaimable : (itClaim ? it.gstPaid : 0);
            const itTotal = it.total !== undefined ? it.total : (parseFloat(it.amountExclGst) || 0) + (parseFloat(it.gstPaid) || 0);
            return `<tr>
              <td style="text-align:center;">${idx + 1}</td>
              <td><strong>${escHtml(it.billNo || "—")}</strong></td>
              <td>${escHtml(it.vendorName || bill.vendorName || "—")}</td>
              <td>${escHtml(it.category || bill.category || "—")}</td>
              <td>${escHtml(it.description || "—")}</td>
              <td style="text-align:center;"><strong>${escHtml(it.taxCode || "TX")}</strong></td>
              <td style="text-align:right;">$${fmt(it.amountExclGst)}</td>
              <td style="text-align:right;">$${fmt(it.gstPaid)}</td>
              <td style="text-align:right;font-weight:700;color:${itClaim ? "#047857" : "#475569"};">$${fmt(itGstClaim)}</td>
              <td style="text-align:right;font-weight:700;">$${fmt(itTotal)}</td>
            </tr>`;
          })
          .join("")
      : `<tr>
          <td style="text-align:center;">1</td>
          <td><strong>${escHtml(bill.billNo || `#${bill.id}`)}</strong></td>
          <td>${escHtml(bill.vendorName || "—")}</td>
          <td>${escHtml(bill.category || "General")}</td>
          <td>${escHtml(bill.description || "—")}</td>
          <td style="text-align:center;"><strong>${escHtml(bill.taxCode || "TX")}</strong></td>
          <td style="text-align:right;">$${fmt(bill.amountExclGst)}</td>
          <td style="text-align:right;">$${fmt(bill.gstPaid)}</td>
          <td style="text-align:right;font-weight:700;color:${isClaimable ? "#047857" : "#475569"};">$${fmt(bill.gstClaimable)}</td>
          <td style="text-align:right;font-weight:700;">$${fmt(bill.total)}</td>
        </tr>`;
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
      <title>Purchase_Bill_${escHtml(bill.billNo || bill.id)}</title>
      <style>
        ${COMPANY_STAMP_CSS}
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; margin: 0; font-size: 10pt; }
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
        .title { text-align: center; color: #0b2f6b; font-size: 13pt; font-weight: 800; letter-spacing: 1px; margin-bottom: 12px; }
        table.det { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        table.det th, table.det td { border: 1px solid #9db4d4; padding: 7px 10px; font-size: 9.2pt; }
        table.det th { background: #e8f0fc; color: #0b2f6b; text-align: left; width: 22%; }
        table.amt { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
        table.amt th, table.amt td { border: 1px solid #9db4d4; padding: 8px 10px; }
        table.amt thead th { background: #0b2f6b; color: #fff; font-size: 9pt; }
        table.amt tfoot td { background: #0b2f6b; color: #fff; font-weight: 800; font-size: 10pt; }
        .sign-row { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 24px; border-top: 1px dashed #9db4d4; padding-top: 10px; }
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
      <table class="det">
        <tr><th>Bill No.</th><td>${escHtml(bill.billNo || `#${bill.id}`)}</td><th>Bill Date</th><td>${escHtml(formatDate(bill.billDate))}</td></tr>
        <tr><th>Vendor / Provider</th><td>${escHtml(bill.vendorName || "—")}</td><th>Due Date</th><td>${escHtml(formatDate(bill.dueDate))}</td></tr>
        <tr><th>Vendor GST / UEN</th><td>${escHtml(bill.vendorGstNo || "—")}</td><th>Period</th><td>${escHtml(bill.periodLabel || "—")}</td></tr>
        <tr><th>Category</th><td>${escHtml(bill.category || "General")}</td><th>Payment Status</th><td>${escHtml(bill.paymentStatus)} (${escHtml(bill.paymentMethod)})</td></tr>
        <tr><th>Description</th><td colspan="3">${escHtml(bill.description || "—")}</td></tr>
        ${bill.notes ? `<tr><th>Notes</th><td colspan="3">${escHtml(bill.notes)}</td></tr>` : ""}
      </table>
      <table class="amt">
        <thead><tr>
          <th style="width:28px;text-align:center;">No.</th>
          <th>Bill No.</th>
          <th>Vendor</th>
          <th>Category</th>
          <th>Description</th>
          <th style="text-align:center;">Code</th>
          <th style="text-align:right;">Excl. GST</th>
          <th style="text-align:right;">GST Paid</th>
          <th style="text-align:right;">Claimable</th>
          <th style="text-align:right;">Total (SGD)</th>
        </tr></thead>
        <tbody>${itemRowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="6">TOTAL PURCHASE BILL (${subItems ? `${subItems.length} Bills` : "1 Bill"})</td>
          <td style="text-align:right;">$${fmt(bill.amountExclGst)}</td>
          <td style="text-align:right;">$${fmt(bill.gstPaid)}</td>
          <td style="text-align:right;">$${fmt(bill.gstClaimable)}</td>
          <td style="text-align:right;color:#fde047;">$${fmt(bill.total)}</td>
        </tr></tfoot>
      </table>
      <div class="sign-row">
        <div style="font-size:8.5pt;color:#475569;">Recorded for POWERQ MAX ENGINEERING PTE LTD company purchase &amp; IRAS GST F5 records.</div>
        <div>${renderCompanyStampBlock()}</div>
      </div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_Purchase_Bill_${bill.billNo || bill.id}`);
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
        <td>${escHtml(formatDate(b.billDate))}</td>
        <td>${escHtml(b.billNo || "—")}</td>
        <td>${escHtml(b.vendorName || "—")}</td>
        <td>${escHtml(b.category || "—")}</td>
        <td>${escHtml(b.description || "—")}</td>
        <td style="text-align:center;">${escHtml(b.taxCode || "-")}</td>
        <td>${escHtml(b.paymentStatus || "Paid")}</td>
        <td style="text-align:right;">$${fmt(b.amountExclGst)}</td>
        <td style="text-align:right;">$${fmt(b.gstPaid)}</td>
        <td style="text-align:right;">$${fmt(b.gstClaimable)}</td>
        <td style="text-align:right;font-weight:700;">$${fmt(b.total)}</td>
      </tr>`
      )
      .join("");

    const periodTitle = filterPeriod === "All" ? "All Periods" : filterPeriod;
    const html = `<!DOCTYPE html><html><head><title>Company Purchase Bills - ${escHtml(periodTitle)}</title>
      <style>
        ${COMPANY_STAMP_CSS}
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { font-family: Arial, sans-serif; padding: 18px; color: #1e293b; font-size: 11px; }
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
          <th style="text-align:center;">No.</th><th>Date</th><th>Bill #</th><th>Vendor</th><th>Category</th>
          <th>Description</th><th style="text-align:center;">Code</th><th>Status</th>
          <th style="text-align:right;">Excl GST</th><th style="text-align:right;">GST Paid</th>
          <th style="text-align:right;">Claimable</th><th style="text-align:right;">Total</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="8">TOTAL (${bills.length} Bills)</td>
          <td style="text-align:right;">$${fmt(stats.amountExclGst)}</td>
          <td style="text-align:right;">$${fmt(stats.gstPaid)}</td>
          <td style="text-align:right;">$${fmt(stats.gstClaimable)}</td>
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
            Company operating, utility, rent &amp; supplier bills — TX/IM bills flow into GST Submission Input Tax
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
          Bills marked <strong>TX</strong> or <strong>IM</strong> automatically claim {gstRate}% Input Tax in <strong>GST Submission (Box 5 &amp; Box 7)</strong>.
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
            <div style={{ fontSize: "11px", color: "#64748b" }}>Amount Excl. GST</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(245,158,11,0.15)", color: "#fbbf24" }}>
            <FaCoins />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>GST Paid</div>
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
            <div style={{ fontSize: "11px", color: "#64748b" }}>Total Incl. GST: ${fmt(stats.total)}</div>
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

        <select value={filterTaxCode} onChange={(e) => setFilterTaxCode(e.target.value)} style={styles.input}>
          <option value="">All Tax Codes</option>
          {TAX_CODE_OPTIONS.map((t) => (
            <option key={t.code} value={t.code}>{t.code}</option>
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
              <th style={{ ...styles.th, textAlign: "center" }}>Tax Code</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>GST Paid ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Status</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Bill File</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="12" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#94a3b8" }}>
                  Loading company purchase bills...
                </td>
              </tr>
            ) : bills.length === 0 ? (
              <tr>
                <td colSpan="12" style={{ ...styles.td, textAlign: "center", padding: "40px", color: "#64748b" }}>
                  No company purchase bills recorded yet. Click &ldquo;+ Add Purchase Bill&rdquo; to record one.
                </td>
              </tr>
            ) : (
              bills.map((bill) => {
                const isClaimable = GST_CLAIMABLE.has(bill.taxCode);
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
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: "12px",
                          fontSize: "11px",
                          fontWeight: "700",
                          backgroundColor: isClaimable ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)",
                          color: isClaimable ? "#34d399" : "#94a3b8",
                        }}
                      >
                        {bill.taxCode || "TX"}
                      </span>
                    </td>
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
                        <ActionBtn variant="print" onClick={() => handlePrintSingleBill(bill)} title="Print Purchase Bill">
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
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px", marginBottom: "14px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Bill Date *</label>
                  <input
                    type="date"
                    value={formData.billDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        billDate: val,
                        periodLabel: derivePeriodFromDate(val) || prev.periodLabel,
                      }));
                    }}
                    style={{ ...styles.input, width: "100%" }}
                    required
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Due Date</label>
                  <input
                    type="date"
                    value={formData.dueDate}
                    onChange={(e) => setFormData((prev) => ({ ...prev, dueDate: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Period (e.g. Dec 2026)</label>
                  <input
                    type="text"
                    value={formData.periodLabel}
                    onChange={(e) => setFormData((prev) => ({ ...prev, periodLabel: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                    placeholder="Dec 2026"
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Bill / Invoice No.</label>
                  <input
                    type="text"
                    value={formData.billNo}
                    onChange={(e) => setFormData((prev) => ({ ...prev, billNo: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                    placeholder="e.g. SP-2026-1042"
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Vendor / Provider *</label>
                  <input
                    type="text"
                    list="company-bill-vendors"
                    value={formData.vendorName}
                    onChange={(e) => handleVendorChange(e.target.value)}
                    style={{ ...styles.input, width: "100%" }}
                    placeholder="e.g. SP Group, Landlord, Supplier"
                    required
                  />
                  <datalist id="company-bill-vendors">
                    <option value="SP Group" />
                    <option value="PUB Singapore" />
                    <option value="Singtel" />
                    <option value="StarHub" />
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.company || s.company_name || s.name || ""} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Vendor GST Reg / UEN</label>
                  <input
                    type="text"
                    value={formData.vendorGstNo}
                    onChange={(e) => setFormData((prev) => ({ ...prev, vendorGstNo: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                    placeholder="Optional"
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Category</label>
                  <select
                    value={formData.category}
                    onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Payment Status</label>
                  <select
                    value={formData.paymentStatus}
                    onChange={(e) => setFormData((prev) => ({ ...prev, paymentStatus: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                  >
                    {PAYMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Payment Method</label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) => setFormData((prev) => ({ ...prev, paymentMethod: e.target.value }))}
                    style={{ ...styles.input, width: "100%" }}
                  >
                    {PAYMENT_METHODS.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>Description</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  style={{ ...styles.input, width: "100%" }}
                  placeholder="e.g. Monthly office electricity & water bill / hardware purchase"
                />
              </div>

              {/* Multiple Bills inside this Purchase Bill */}
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px", marginBottom: "14px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", flexWrap: "wrap", marginBottom: "10px" }}>
                  <div>
                    <div style={{ fontSize: "13px", fontWeight: "700", color: "#f8fafc" }}>
                      Bills Included in This Purchase Bill ({(formData.items || []).length})
                    </div>
                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                      Add one or more bills below — each bill supports its own Bill No., Vendor, Category, Tax Code &amp; GST amount.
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
                    const rowClaim = GST_CLAIMABLE.has(it.taxCode) ? rowGst : 0;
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
                            <span style={{ color: GST_CLAIMABLE.has(it.taxCode) ? "#34d399" : "#64748b" }}>
                              Claimable: <strong>${fmt(rowClaim)}</strong>
                            </span>
                            <span style={{ color: "#60a5fa", fontWeight: "700" }}>
                              Total: ${fmt(rowTotal)}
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
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Tax Code</label>
                            <select
                              value={it.taxCode}
                              onChange={(e) => updateSubBillField(idx, "taxCode", e.target.value)}
                              style={{ ...styles.input, width: "100%", padding: "7px 9px", fontSize: "12px" }}
                            >
                              {TAX_CODE_OPTIONS.map((t) => (
                                <option key={t.code} value={t.code}>{t.code} — {t.code === "TX" || t.code === "IM" ? "Claimable" : t.code === "BL" ? "Blocked" : "0%"}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label style={{ display: "block", fontSize: "10.5px", color: "#94a3b8", marginBottom: "3px" }}>Excl. GST ($)</label>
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
                              <label style={{ fontSize: "10.5px", color: "#94a3b8" }}>GST Paid ($)</label>
                              <button
                                type="button"
                                onClick={() => {
                                  const auto = autoCalcGst(it.amountExclGst, it.taxCode);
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
                    Excl. GST: <strong style={{ color: "#e2e8f0" }}>${fmt(formExcl)}</strong>
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    GST Paid: <strong style={{ color: "#fbbf24" }}>${fmt(formGstPaid)}</strong>
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    Claimable (Box 7): <strong style={{ color: formGstClaimable > 0 ? "#34d399" : "#64748b" }}>${fmt(formGstClaimable)}</strong>
                  </span>
                  <span style={{ color: "#94a3b8" }}>
                    Grand Total: <strong style={{ color: "#60a5fa", fontSize: "14px" }}>${fmt(formTotal)}</strong>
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

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: "12px", marginBottom: "16px", fontSize: "13px" }}>
              <div><strong style={{ color: "#94a3b8" }}>Vendor:</strong> {selectedBill.vendorName}</div>
              <div><strong style={{ color: "#94a3b8" }}>Bill Date:</strong> {formatDate(selectedBill.billDate)}</div>
              <div><strong style={{ color: "#94a3b8" }}>Vendor GST/UEN:</strong> {selectedBill.vendorGstNo || "—"}</div>
              <div><strong style={{ color: "#94a3b8" }}>Period:</strong> {selectedBill.periodLabel || "—"}</div>
              <div><strong style={{ color: "#94a3b8" }}>Category:</strong> {selectedBill.category || "General"}</div>
              <div><strong style={{ color: "#94a3b8" }}>Payment:</strong> {selectedBill.paymentStatus} ({selectedBill.paymentMethod})</div>
              <div style={{ gridColumn: "1 / -1" }}><strong style={{ color: "#94a3b8" }}>Description:</strong> {selectedBill.description || "—"}</div>
              {selectedBill.notes && (
                <div style={{ gridColumn: "1 / -1" }}><strong style={{ color: "#94a3b8" }}>Notes:</strong> {selectedBill.notes}</div>
              )}
            </div>

            <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px", marginBottom: "16px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", fontSize: "13px" }}>
              <span>Tax Code: <strong>{selectedBill.taxCode}</strong></span>
              <span>Excl. GST: <strong>${fmt(selectedBill.amountExclGst)}</strong></span>
              <span>GST Paid: <strong style={{ color: "#fbbf24" }}>${fmt(selectedBill.gstPaid)}</strong></span>
              <span>Claimable: <strong style={{ color: "#34d399" }}>${fmt(selectedBill.gstClaimable)}</strong></span>
              <span>Total: <strong style={{ color: "#38bdf8" }}>${fmt(selectedBill.total)}</strong></span>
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
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Bill No.</th>
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Vendor</th>
                      <th style={{ padding: "7px 10px", textAlign: "left" }}>Description</th>
                      <th style={{ padding: "7px 10px", textAlign: "center" }}>Code</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>Excl. GST</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>GST</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedBill.items.map((it, idx) => (
                      <tr key={idx} style={{ borderTop: "1px solid #1e293b" }}>
                        <td style={{ padding: "7px 10px", textAlign: "center", color: "#64748b" }}>{idx + 1}</td>
                        <td style={{ padding: "7px 10px", color: "#38bdf8", fontWeight: "600" }}>{it.billNo || "—"}</td>
                        <td style={{ padding: "7px 10px" }}>{it.vendorName || selectedBill.vendorName || "—"}</td>
                        <td style={{ padding: "7px 10px", color: "#94a3b8" }}>{it.description || "—"}</td>
                        <td style={{ padding: "7px 10px", textAlign: "center" }}>{it.taxCode || "TX"}</td>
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
                onClick={() => handlePrintSingleBill(selectedBill)}
              >
                <FaPrint /> Print Purchase Bill
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CompanyPurchaseBills;
