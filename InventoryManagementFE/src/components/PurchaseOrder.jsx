import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import {
  FaReceipt,
  FaPlus,
  FaSearch,
  FaPrint,
  FaSyncAlt,
  FaTimes,
  FaCheckCircle,
  FaFileInvoiceDollar,
  FaCoins,
  FaArrowRight,
  FaInfoCircle,
} from "react-icons/fa";
import { Eye, Pencil, Printer, Trash2 } from "lucide-react";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import TermsConditionsEditor, { formatTermLineHtml } from "./TermsConditionsEditor";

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
  { code: "TX", label: "TX — Standard-Rated (GST Claimable)", claimable: true, hasGst: true },
  { code: "IM", label: "IM — Imports (GST Claimable)", claimable: true, hasGst: true },
  { code: "ZP", label: "ZP — Zero-Rated (0% GST)", claimable: false, hasGst: false },
  { code: "BL", label: "BL — Blocked Input Tax (Not Claimable)", claimable: false, hasGst: true },
  { code: "NR", label: "NR — Non-GST Supplier (0% GST)", claimable: false, hasGst: false },
  { code: "EP", label: "EP — Exempt Purchases (0% GST)", claimable: false, hasGst: false },
];

const GST_CLAIMABLE = new Set(["TX", "IM"]);

const UNIT_SUGGESTIONS = ["length", "pcs", "pkt", "bottle", "box", "nos", "m", "m2", "lot", "set", "kg", "day"];

const DEFAULT_TEMPLATE_NOTES = `1. Acceptance and price: Prices are fixed in SGD, including delivery to site. Supply of goods or start of work constitutes acceptance of this Purchase Order.
2. Quality: Goods and services must comply with this PO. Defective or non-conforming items will be rejected and returned at the supplier's cost.
3. Delivery: Delivery or completion must be on the agreed date, with a delivery order quoting this PO number. PowerQ Max may cancel, without charge, for unnotified delay.
4. Payment: Payment within 30 days of a valid invoice quoting this PO number, supported by a signed delivery order or work completion report.
5. Safety and warranty: Supplier shall comply with all WSH/MOM site safety rules, insure its workers, and warrant all items for a minimum of 12 months.`;

const fmt = (n) =>
  (parseFloat(n) || 0).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtQty = (n) => {
  const num = parseFloat(n) || 0;
  return Number.isInteger(num)
    ? num.toLocaleString("en-SG")
    : num.toLocaleString("en-SG", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

const formatDateDMY = (d) => {
  if (!d) return "—";
  try {
    const dt = new Date(`${String(d).slice(0, 10)}T00:00:00`);
    if (isNaN(dt.getTime())) return d;
    const dd = String(dt.getDate()).padStart(2, "0");
    const mm = String(dt.getMonth() + 1).padStart(2, "0");
    const yyyy = dt.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  } catch {
    return d;
  }
};

const formatDate = (d) => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  } catch {
    return d;
  }
};

const derivePeriodFromDate = (dateStr) => {
  if (!dateStr) {
    return new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" });
  }
  const dt = new Date(`${dateStr}T00:00:00`);
  if (isNaN(dt.getTime())) return "";
  return dt.toLocaleDateString("en-US", { month: "short", year: "numeric" });
};

const createEmptyItem = () => ({
  description: "",
  qty: "",
  unit: "pcs",
  unitPrice: "",
});

const createEmptySection = (index = 0) => ({
  code: String.fromCharCode(65 + (index % 26)),
  title: "",
  summaryLabel: "",
  items: [createEmptyItem()],
});

const computeSectionsMeta = (sections = []) => {
  let grandTotal = 0;
  let totalItems = 0;
  const computedSections = (Array.isArray(sections) ? sections : []).map((sec, sIdx) => {
    const items = (Array.isArray(sec.items) ? sec.items : []).map((it) => {
      const qty = parseFloat(it.qty) || 0;
      const unitPrice = parseFloat(it.unitPrice) || 0;
      const amount = Math.round(qty * unitPrice * 100) / 100;
      return { ...it, amount };
    });
    const nonEmptyCount = items.filter(
      (it) => (it.description || "").trim() || (parseFloat(it.qty) || 0) > 0 || (parseFloat(it.unitPrice) || 0) > 0
    ).length;
    const subtotal = Math.round(items.reduce((s, it) => s + it.amount, 0) * 100) / 100;
    grandTotal += subtotal;
    totalItems += nonEmptyCount;
    return {
      ...sec,
      code: (sec.code || String.fromCharCode(65 + (sIdx % 26))).trim(),
      subtotal,
      itemCount: nonEmptyCount,
      items,
    };
  });
  return {
    sections: computedSections,
    grandTotal: Math.round(grandTotal * 100) / 100,
    totalItems,
  };
};

const resolveBillSections = (bill) => {
  if (Array.isArray(bill?.sections) && bill.sections.length > 0) {
    return computeSectionsMeta(bill.sections);
  }
  const amt = parseFloat(bill?.amountExclGst) || 0;
  const desc = (bill?.description || bill?.projectSubtitle || "").trim();
  if (!desc && amt === 0) {
    return computeSectionsMeta([]);
  }
  return computeSectionsMeta([
    {
      code: "A",
      title: desc || "PURCHASE ITEMS",
      summaryLabel: desc || "Purchase items",
      items: [
        {
          description: desc || "Purchase supply",
          qty: 1,
          unit: "lot",
          unitPrice: amt,
          amount: amt,
        },
      ],
    },
  ]);
};

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const PurchaseBills = () => {
  const navigate = useNavigate();

  const [bills, setBills] = useState([]);
  const [periods, setPeriods] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [gstRate, setGstRate] = useState(9.0);
  const [stats, setStats] = useState({
    count: 0,
    amountExclGst: 0,
    gstPaid: 0,
    gstClaimable: 0,
    total: 0,
  });

  // Filters
  const [search, setSearch] = useState("");
  const [filterPeriod, setFilterPeriod] = useState("All");
  const [filterTaxCode, setFilterTaxCode] = useState("ALL");

  // UI state
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  // Modals
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingBill, setEditingBill] = useState(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);

  const todayIso = useMemo(() => new Date().toISOString().split("T")[0], []);

  const initialForm = useMemo(
    () => ({
      billDate: todayIso,
      periodLabel: derivePeriodFromDate(todayIso),
      billNo: "",
      title: "MATERIAL LIST & PRICE",
      projectSubtitle: "",
      supplier: "",
      supplierGstNo: "",
      description: "",
      taxCode: "TX",
      amountExclGst: "",
      gstPaid: "",
      notes: DEFAULT_TEMPLATE_NOTES,
      sections: [createEmptySection(0)],
    }),
    [todayIso]
  );

  const [formData, setFormData] = useState(initialForm);
  const [manualPeriodOverride, setManualPeriodOverride] = useState(false);
  const [manualGstOverride, setManualGstOverride] = useState(false);

  const notify = (msg, isErr = false) => {
    if (isErr) {
      setErr(msg);
      setTimeout(() => setErr(""), 4000);
    } else {
      setOk(msg);
      setTimeout(() => setOk(""), 3500);
    }
  };

  const loadBills = useCallback(async () => {
    setLoading(true);
    try {
      const res = await axios.get(`${API}/api/purchase-bills/list`, {
        params: {
          period: filterPeriod,
          tax_code: filterTaxCode,
          search,
        },
      });
      if (res.data?.success) {
        setBills(res.data.bills || []);
        setPeriods(res.data.periods || []);
        setStats(
          res.data.stats || {
            count: 0,
            amountExclGst: 0,
            gstPaid: 0,
            gstClaimable: 0,
            total: 0,
          }
        );
        return;
      }
    } catch (ex) {
      // If backend hasn't been restarted yet (/purchase-bills/list returns 404), fall back to legacy /purchase-bills endpoints
      if (ex?.response?.status === 404) {
        try {
          const pRes = await axios.get(`${API}/api/purchase-bills`);
          const legacyPeriods = Array.isArray(pRes.data) ? pRes.data : [];
          setPeriods(legacyPeriods);
          const periodsToLoad =
            filterPeriod && filterPeriod !== "All"
              ? [filterPeriod]
              : legacyPeriods;
          const rowResponses = await Promise.all(
            periodsToLoad.map((p) =>
              axios.get(`${API}/api/purchase-bills`, { params: { period: p } }).catch(() => ({ data: [] }))
            )
          );
          let rows = rowResponses
            .flatMap((r) => (Array.isArray(r.data) ? r.data : []))
            .filter(
              (r) =>
                r.billDate ||
                (r.supplier || "").trim() ||
                (r.billNo || "").trim() ||
                (parseFloat(r.amountExclGst) || 0) !== 0 ||
                (parseFloat(r.gstPaid) || 0) !== 0
            );
          if (filterTaxCode && filterTaxCode !== "ALL") {
            rows = rows.filter((b) => (b.taxCode || "").toUpperCase() === filterTaxCode);
          }
          if (search.trim()) {
            const q = search.trim().toLowerCase();
            rows = rows.filter(
              (b) =>
                (b.billNo || "").toLowerCase().includes(q) ||
                (b.supplier || "").toLowerCase().includes(q) ||
                (b.supplierGstNo || "").toLowerCase().includes(q) ||
                (b.description || "").toLowerCase().includes(q) ||
                (b.periodLabel || "").toLowerCase().includes(q)
            );
          }
          setBills(rows);
          setStats({
            count: rows.length,
            amountExclGst: rows.reduce((s, b) => s + (parseFloat(b.amountExclGst) || 0), 0),
            gstPaid: rows.reduce((s, b) => s + (parseFloat(b.gstPaid) || 0), 0),
            gstClaimable: rows.reduce((s, b) => s + (parseFloat(b.gstClaimable) || 0), 0),
            total: rows.reduce((s, b) => s + (parseFloat(b.total) || 0), 0),
          });
          notify("Backend restart required (python run.py) to enable new Purchase Bills endpoints — loaded legacy rows.", true);
          return;
        } catch (fallbackEx) {
          const msg = fallbackEx?.response?.data?.error || fallbackEx?.message || "Failed to load purchase bills";
          notify(`Failed to load purchase bills: ${msg}`, true);
          return;
        }
      }
      const detail =
        ex?.response?.data?.error ||
        ex?.response?.data?.message ||
        (ex?.response?.status ? `HTTP ${ex.response.status}` : ex?.message);
      notify(`Failed to load purchase bills${detail ? `: ${detail}` : ""}`, true);
    } finally {
      setLoading(false);
    }
  }, [filterPeriod, filterTaxCode, search]);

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

  // Live computed sections + totals inside Add/Edit modal
  const sectionsMeta = useMemo(() => computeSectionsMeta(formData.sections), [formData.sections]);
  const hasSectionAmounts = sectionsMeta.totalItems > 0;
  const formExcl = hasSectionAmounts
    ? sectionsMeta.grandTotal
    : (parseFloat(formData.amountExclGst) || 0);
  const formGstPaid = parseFloat(formData.gstPaid) || 0;
  const formGstClaimable = GST_CLAIMABLE.has(formData.taxCode) ? formGstPaid : 0;
  const formTotal = formExcl + formGstPaid;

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

  const syncSectionAmountsToTotals = (nextSections) => {
    const meta = computeSectionsMeta(nextSections);
    setFormData((prev) => {
      const nextExcl = meta.totalItems > 0 ? meta.grandTotal.toFixed(2) : prev.amountExclGst;
      return {
        ...prev,
        sections: nextSections,
        amountExclGst: nextExcl,
        gstPaid: manualGstOverride ? prev.gstPaid : autoCalcGst(nextExcl, prev.taxCode),
      };
    });
  };

  const addSection = () => {
    const next = [...(formData.sections || []), createEmptySection((formData.sections || []).length)];
    syncSectionAmountsToTotals(next);
  };

  const removeSection = (sIdx) => {
    const next = (formData.sections || []).filter((_, i) => i !== sIdx).map((sec, idx) => ({
      ...sec,
      code: String.fromCharCode(65 + (idx % 26)),
    }));
    syncSectionAmountsToTotals(next.length > 0 ? next : [createEmptySection(0)]);
  };

  const updateSectionField = (sIdx, field, val) => {
    const next = (formData.sections || []).map((sec, i) => (i === sIdx ? { ...sec, [field]: val } : sec));
    setFormData((prev) => ({ ...prev, sections: next }));
  };

  const addItemToSection = (sIdx) => {
    const next = (formData.sections || []).map((sec, i) =>
      i === sIdx ? { ...sec, items: [...(sec.items || []), createEmptyItem()] } : sec
    );
    setFormData((prev) => ({ ...prev, sections: next }));
  };

  const removeItemFromSection = (sIdx, iIdx) => {
    const next = (formData.sections || []).map((sec, i) => {
      if (i !== sIdx) return sec;
      const filtered = (sec.items || []).filter((_, j) => j !== iIdx);
      return { ...sec, items: filtered.length > 0 ? filtered : [createEmptyItem()] };
    });
    syncSectionAmountsToTotals(next);
  };

  const updateSectionItem = (sIdx, iIdx, field, val) => {
    const next = (formData.sections || []).map((sec, i) => {
      if (i !== sIdx) return sec;
      const items = (sec.items || []).map((it, j) => (j === iIdx ? { ...it, [field]: val } : it));
      return { ...sec, items };
    });
    syncSectionAmountsToTotals(next);
  };

  const handleOpenAdd = () => {
    setEditingBill(null);
    setManualPeriodOverride(false);
    setManualGstOverride(false);
    setFormData(initialForm);
    setShowFormModal(true);
  };

  const handleOpenEdit = (bill) => {
    setEditingBill(bill);
    setManualPeriodOverride(true);
    setManualGstOverride((parseFloat(bill.gstPaid) || 0) > 0);
    const resolved = resolveBillSections(bill);
    setFormData({
      billDate: bill.billDate || todayIso,
      periodLabel: bill.periodLabel || derivePeriodFromDate(bill.billDate || todayIso),
      billNo: bill.billNo || "",
      title: bill.title || "MATERIAL LIST & PRICE",
      projectSubtitle: bill.projectSubtitle || bill.description || "",
      supplier: bill.supplier || "",
      supplierGstNo: bill.supplierGstNo || "",
      description: bill.description || "",
      taxCode: bill.taxCode || "TX",
      amountExclGst: bill.amountExclGst ?? "",
      gstPaid: bill.gstPaid ?? "",
      notes: bill.notes || DEFAULT_TEMPLATE_NOTES,
      sections: resolved.sections.length > 0 ? resolved.sections : [createEmptySection(0)],
    });
    setShowFormModal(true);
  };

  const handleSupplierChange = (val) => {
    const matched = suppliers.find(
      (s) => (s.name || s.company_name || "").trim().toLowerCase() === val.trim().toLowerCase()
    );
    setFormData((prev) => ({
      ...prev,
      supplier: val,
      supplierGstNo:
        matched?.gst_number || matched?.gstNumber || matched?.uen || prev.supplierGstNo,
    }));
  };

  const handleSaveBill = async (e) => {
    e.preventDefault();
    const meta = computeSectionsMeta(formData.sections);
    if (!formData.supplier.trim() && !formData.billNo.trim() && !formData.projectSubtitle.trim() && meta.totalItems === 0) {
      notify("Please enter Project / Subtitle, Supplier, or Bill No.", true);
      return;
    }
    setSaving(true);
    try {
      const cleanedSections = (formData.sections || [])
        .map((sec, sIdx) => ({
          code: (sec.code || String.fromCharCode(65 + (sIdx % 26))).trim(),
          title: (sec.title || "").trim(),
          summaryLabel: (sec.summaryLabel || "").trim(),
          items: (sec.items || [])
            .filter((it) => (it.description || "").trim() || (parseFloat(it.qty) || 0) > 0 || (parseFloat(it.unitPrice) || 0) > 0)
            .map((it) => ({
              description: (it.description || "").trim(),
              qty: parseFloat(it.qty) || 0,
              unit: (it.unit || "pcs").trim(),
              unitPrice: parseFloat(it.unitPrice) || 0,
            })),
        }))
        .filter((sec) => sec.title || sec.items.length > 0);

      const finalExcl = cleanedSections.length > 0 ? meta.grandTotal : (parseFloat(formData.amountExclGst) || 0);
      const summaryDesc =
        formData.description.trim() ||
        formData.projectSubtitle.trim() ||
        cleanedSections.map((s) => `${s.code}. ${s.summaryLabel || s.title}`).filter(Boolean).join(", ");

      const payload = {
        billDate: formData.billDate,
        periodLabel: formData.periodLabel.trim() || derivePeriodFromDate(formData.billDate),
        billNo: formData.billNo.trim(),
        title: (formData.title || "MATERIAL LIST & PRICE").trim(),
        projectSubtitle: formData.projectSubtitle.trim(),
        supplier: formData.supplier.trim(),
        supplierGstNo: formData.supplierGstNo.trim(),
        description: summaryDesc,
        sections: cleanedSections,
        notes: formData.notes.trim(),
        taxCode: formData.taxCode || "TX",
        amountExclGst: finalExcl,
        gstPaid: parseFloat(formData.gstPaid) || 0,
      };

      if (editingBill) {
        await axios.put(`${API}/api/purchase-bills/${editingBill.id}`, payload);
        notify("Purchase Order updated — GST Input Tax synced!");
      } else {
        await axios.post(`${API}/api/purchase-bills`, payload);
        notify("Purchase Order saved — Input Tax added to GST Submission!");
      }
      setShowFormModal(false);
      await loadBills();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to save Purchase Order", true);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBill = async (bill) => {
    const label = bill.billNo || bill.supplier || `#${bill.id}`;
    if (!window.confirm(`Delete Purchase Order ${label}?`)) return;
    try {
      await axios.delete(`${API}/api/purchase-bills/${bill.id}`);
      notify(`Purchase Order ${label} deleted`);
      if (selectedBill && selectedBill.id === bill.id) setShowViewModal(false);
      loadBills();
    } catch (ex) {
      notify(ex.response?.data?.error || "Failed to delete Purchase Order", true);
    }
  };

  const handlePrintRegister = () => {
    if (bills.length === 0) {
      notify("No purchase orders to print", true);
      return;
    }
    const rowsHtml = bills
      .map(
        (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${r.billDate || "-"}</td>
        <td>${r.supplier || "-"}</td>
        <td>${r.supplierGstNo || "-"}</td>
        <td>${r.billNo || "-"}</td>
        <td>${r.description || "-"}</td>
        <td style="text-align:center;">${r.taxCode || "-"}</td>
        <td style="text-align:right;">$${fmt(r.amountExclGst)}</td>
        <td style="text-align:right;">$${fmt(r.gstPaid)}</td>
        <td style="text-align:right;">$${fmt(r.gstClaimable)}</td>
        <td style="text-align:right;font-weight:bold;">$${fmt(r.total)}</td>
      </tr>
    `
      )
      .join("");

    const periodTitle = filterPeriod === "All" ? "All Periods" : filterPeriod;
    const html = `<!DOCTYPE html><html><head><title>Purchase Order Register - ${periodTitle}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #1e293b; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 12px; margin-bottom: 14px; }
        .hdr img { height: 54px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 18px; }
        .hdr-mid p { margin: 2px 0; font-size: 11px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 6px; font-weight: bold; font-size: 13px; margin-bottom: 12px; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #1e3a8a; color: #fff; }
        tfoot td { background: #0b2f6b; color: #fff; font-weight: bold; }
        .stamp-wrap { margin-top: 24px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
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
      <div class="title-bar">PURCHASE ORDER REGISTER (INPUT TAX) — ${periodTitle}</div>
      <table>
        <thead><tr>
          <th style="text-align:center;">No.</th><th>Bill Date</th><th>Supplier</th><th>GST Reg No</th>
          <th>Bill No</th><th>Description</th><th style="text-align:center;">Tax Code</th>
          <th style="text-align:right;">Excl GST</th><th style="text-align:right;">GST Paid</th>
          <th style="text-align:right;">Claimable</th><th style="text-align:right;">Total</th>
        </tr></thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot><tr>
          <td colspan="7">TOTAL</td>
          <td style="text-align:right;">$${fmt(stats.amountExclGst)}</td>
          <td style="text-align:right;">$${fmt(stats.gstPaid)}</td>
          <td style="text-align:right;">$${fmt(stats.gstClaimable)}</td>
          <td style="text-align:right;">$${fmt(stats.total)}</td>
        </tr></tfoot>
      </table>
      <div class="stamp-wrap">${renderCompanyStampBlock()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_PurchaseOrder_${periodTitle}`);
  };

  const handlePrintSingleBill = (row) => {
    const meta = resolveBillSections(row);
    const grandExcl = meta.totalItems > 0 ? meta.grandTotal : (parseFloat(row.amountExclGst) || 0);
    const docTitle = escapeHtml(row.title || "MATERIAL LIST & PRICE");
    const subParts = [
      (row.projectSubtitle || row.description || "").trim(),
      row.billDate ? `Date: ${formatDateDMY(row.billDate)}` : "",
    ].filter(Boolean);
    const subtitleLine = escapeHtml(subParts.join("  ·  "));

    const sectionsHtml = meta.sections
      .map((sec) => {
        const secHead = `
          <tr class="sec-row">
            <td colspan="4">${escapeHtml(sec.code)}. ${escapeHtml(sec.title || "SECTION")}</td>
            <td style="text-align:right;">Subtotal</td>
            <td style="text-align:right;">${fmt(sec.subtotal)}</td>
          </tr>
        `;
        const itemsHtml = sec.items
          .map(
            (it, idx) => `
          <tr>
            <td style="text-align:center;">${idx + 1}</td>
            <td>${escapeHtml(it.description)}</td>
            <td style="text-align:right;">${fmtQty(it.qty)}</td>
            <td style="text-align:center;">${escapeHtml(it.unit)}</td>
            <td style="text-align:right;">${fmt(it.unitPrice)}</td>
            <td style="text-align:right;">${fmt(it.amount)}</td>
          </tr>
        `
          )
          .join("");
        return secHead + itemsHtml;
      })
      .join("");

    const summaryRowsHtml = meta.sections
      .map(
        (sec) => `
        <tr>
          <td>${escapeHtml(sec.summaryLabel || sec.title || `Section ${sec.code}`)}</td>
          <td style="text-align:center;">${sec.itemCount}</td>
          <td style="text-align:right;">${fmt(sec.subtotal)}</td>
        </tr>
      `
      )
      .join("");

    const notesLines = String(row.notes || DEFAULT_TEMPLATE_NOTES)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const html = `<!DOCTYPE html><html><head><title>${docTitle} - ${escapeHtml(row.billNo || row.id)}</title>
      <style>
        @page { size: A4 portrait; margin: 7mm 10mm; }
        * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 2px 6px; color: #111827; font-size: 9px; line-height: 1.22; background: #fff; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #2b5b9e; padding-bottom: 5px; margin-bottom: 6px; }
        .hdr img { height: 40px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 10px; }
        .hdr-mid h2 { margin: 0; color: #1f4e8c; font-size: 15px; letter-spacing: 0.3px; font-weight: 800; }
        .hdr-mid .tagline { margin: 1px 0; font-size: 8.5px; color: #2b5b9e; font-weight: 700; }
        .hdr-mid p { margin: 0.5px 0; font-size: 8px; color: #475569; }
        .doc-title { text-align: center; color: #1f4e8c; font-size: 14.5px; font-weight: 800; margin: 2px 0 1px; letter-spacing: 0.4px; }
        .doc-sub { text-align: center; color: #475569; font-size: 8.8px; margin-bottom: 6px; }
        table.main { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
        table.main th, table.main td { border: 1px solid #c5cdd9; padding: 2.3px 5px; font-size: 8.4px; line-height: 1.2; }
        table.main th { background: #1f3c73; color: #fff; font-weight: 700; text-align: left; border-color: #1f3c73; }
        tr.sec-row td { background: #d9e1f2; color: #1f3c73; font-weight: 800; border-color: #c5cdd9; }
        tr.total-row td.note-cell { border: none; font-style: italic; color: #475569; padding-left: 0; font-size: 8.2px; }
        tr.total-row td.tot-lbl { background: #1f3c73; color: #fff; font-weight: 800; text-align: center; font-size: 9.5px; border-color: #1f3c73; }
        tr.total-row td.tot-val { background: #1f3c73; color: #fff; font-weight: 800; text-align: right; font-size: 9.5px; border-color: #1f3c73; }
        .sec-heading { color: #1f4e8c; font-size: 10px; font-weight: 800; margin: 6px 0 3px; letter-spacing: 0.3px; }
        table.summary { width: 100%; border-collapse: collapse; margin-bottom: 6px; }
        table.summary th, table.summary td { border: 1px solid #c5cdd9; padding: 2.5px 6px; font-size: 8.4px; }
        table.summary th { background: #1f3c73; color: #fff; font-weight: 700; text-align: left; border-color: #1f3c73; }
        table.summary tfoot td { background: #eef2f8; font-weight: 800; color: #111827; }
        .bottom-row { display: flex; justify-content: space-between; align-items: flex-end; gap: 14px; margin-top: 4px; page-break-inside: avoid; }
        .notes-box { flex: 1; }
        .notes-list { margin: 2px 0 0; padding-left: 0; list-style: none; font-size: 8.2px; color: #334155; line-height: 1.28; }
        .notes-list li { margin-bottom: 1.5px; }
        .stamp-wrap { flex-shrink: 0; transform: scale(0.78); transform-origin: bottom right; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="hdr">
        <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" />
        <div class="hdr-mid">
          <h2>POWERQ MAX ENGINEERING PTE LTD</h2>
          <div class="tagline">Electrical • BMS • ELV &amp; Security • Fire Alarm • Renovation • IT</div>
          <p>Company Registration No. (UEN): 202649167W</p>
          <p>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</p>
          <p>Tel: +65 9860 4001 | Email: powerqmaxengineering@gmail.com</p>
        </div>
        <img src="${BCA_LOGO_BASE64}" alt="BCA" />
      </div>
      <div class="doc-title">${docTitle}</div>
      ${subtitleLine ? `<div class="doc-sub">${subtitleLine}</div>` : ""}
      <table class="main">
        <thead>
          <tr>
            <th style="width:30px;text-align:center;">No.</th>
            <th>Item &amp; Specification</th>
            <th style="width:52px;text-align:right;">Qty</th>
            <th style="width:52px;text-align:center;">Unit</th>
            <th style="width:76px;text-align:right;">Unit Price (S$)</th>
            <th style="width:82px;text-align:right;">Amount (S$)</th>
          </tr>
        </thead>
        <tbody>${sectionsHtml}</tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="4" class="note-cell">Prices exclude GST and delivery.</td>
            <td class="tot-lbl">TOTAL</td>
            <td class="tot-val">$${fmt(grandExcl)}</td>
          </tr>
        </tfoot>
      </table>
      <div class="sec-heading">SUMMARY</div>
      <table class="summary">
        <thead>
          <tr>
            <th>Section</th>
            <th style="width:96px;text-align:center;">No. of items</th>
            <th style="width:110px;text-align:right;">Amount (S$)</th>
          </tr>
        </thead>
        <tbody>${summaryRowsHtml}</tbody>
        <tfoot>
          <tr>
            <td>TOTAL (excluding GST)</td>
            <td style="text-align:center;">${meta.totalItems}</td>
            <td style="text-align:right;">$${fmt(grandExcl)}</td>
          </tr>
          ${(parseFloat(row.gstPaid) || 0) > 0 ? `
          <tr>
            <td>Add: GST (${escapeHtml(row.taxCode || "TX")} — Claimable: $${fmt(row.gstClaimable)})</td>
            <td style="text-align:center;">—</td>
            <td style="text-align:right;">$${fmt(row.gstPaid)}</td>
          </tr>
          <tr>
            <td>TOTAL (including GST)</td>
            <td style="text-align:center;">${meta.totalItems}</td>
            <td style="text-align:right;">$${fmt(row.total)}</td>
          </tr>
          ` : ""}
        </tfoot>
      </table>
      <div class="bottom-row">
        <div class="notes-box">
          ${notesLines.length > 0 ? `
            <div class="sec-heading" style="margin-top:0;">TERMS &amp; CONDITIONS</div>
            <ol class="notes-list" style="padding-left:16px;">
              ${notesLines.map(formatTermLineHtml).filter(Boolean).join("")}
            </ol>
          ` : ""}
        </div>
        <div class="stamp-wrap">${renderCompanyStampBlock()}</div>
      </div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_PurchaseOrder_${row.billNo || row.id}`);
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
      padding: "10px 16px",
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
      backgroundColor: "rgba(0,0,0,0.75)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 9999,
      padding: "20px",
    },
    modalCard: {
      backgroundColor: "#1e293b",
      border: "1px solid #334155",
      borderRadius: "14px",
      width: "100%",
      maxWidth: "700px",
      maxHeight: "90vh",
      overflowY: "auto",
      padding: "24px",
      boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
    },
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.headerRow}>
        <div>
          <h1 style={styles.title}>
            <FaReceipt color="#38bdf8" /> Purchase Order (Input Tax)
          </h1>
          <p style={{ color: "#94a3b8", fontSize: "13.5px", margin: "4px 0 0 0" }}>
            Record supplier purchase orders &amp; GST paid — TX and IM orders automatically claim Input Tax in GST Submission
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
            <FaPlus /> Add Purchase Order
          </button>
        </div>
      </div>

      {/* How Purchase Orders Work Banner */}
      <div
        style={{
          backgroundColor: "rgba(56, 189, 248, 0.08)",
          border: "1px solid rgba(56, 189, 248, 0.28)",
          borderRadius: "10px",
          padding: "11px 16px",
          marginBottom: "18px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "10px",
          fontSize: "12.5px",
          color: "#cbd5e1",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <FaInfoCircle color="#38bdf8" size={16} />
          <span>
            <strong>Workflow:</strong> Add supplier purchase orders with tax code <strong>TX</strong> or <strong>IM</strong> (auto-calculates {gstRate}% GST).
            Claimable Input Tax automatically flows into <strong>GST Submission (F5 Box 5 &amp; Box 7)</strong> for the period.
          </span>
        </div>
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
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Total GST Paid</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#fbbf24", marginTop: "2px" }}>
              ${fmt(stats.gstPaid)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Paid to Suppliers</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(16,185,129,0.15)", color: "#10b981" }}>
            <FaCheckCircle />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>GST Claimable (F5 Box 7)</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#10b981", marginTop: "2px" }}>
              ${fmt(stats.gstClaimable)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>TX &amp; IM Input Tax</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(168,85,247,0.15)", color: "#a855f7" }}>
            <FaReceipt />
          </div>
          <div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Grand Total</div>
            <div style={{ fontSize: "21px", fontWeight: "700", color: "#c084fc", marginTop: "2px" }}>
              ${fmt(stats.total)}
            </div>
            <div style={{ fontSize: "11px", color: "#64748b" }}>Inclusive of GST</div>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div style={styles.filterBar}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1, minWidth: "220px" }}>
          <FaSearch color="#64748b" />
          <input
            type="text"
            placeholder="Search by supplier, bill #, GST reg no., description..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...styles.input, width: "100%" }}
          />
        </div>

        <select
          value={filterPeriod}
          onChange={(e) => setFilterPeriod(e.target.value)}
          style={{ ...styles.input, width: "170px", cursor: "pointer" }}
        >
          <option value="All">All Periods</option>
          {periods.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={filterTaxCode}
          onChange={(e) => setFilterTaxCode(e.target.value)}
          style={{ ...styles.input, width: "170px", cursor: "pointer" }}
        >
          <option value="ALL">All Tax Codes</option>
          {TAX_CODE_OPTIONS.map((t) => (
            <option key={t.code} value={t.code}>
              {t.code} ({t.claimable ? "Claimable" : "0% / Blocked"})
            </option>
          ))}
        </select>
      </div>

      {/* Bills Table */}
      <div style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Bill Date</th>
              <th style={styles.th}>Bill #</th>
              <th style={styles.th}>Supplier</th>
              <th style={styles.th}>Description</th>
              <th style={styles.th}>Period</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Tax Code</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Excl. GST ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>GST Paid ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Claimable ($)</th>
              <th style={{ ...styles.th, textAlign: "right" }}>Total ($)</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#94a3b8" }}>
                  Loading purchase orders...
                </td>
              </tr>
            ) : bills.length === 0 ? (
              <tr>
                <td colSpan="11" style={{ ...styles.td, textAlign: "center", padding: "40px", color: "#64748b" }}>
                  No purchase orders recorded yet. Click &ldquo;+ Add Purchase Order&rdquo; to record a supplier entry.
                </td>
              </tr>
            ) : (
              bills.map((bill) => {
                const isClaimable = GST_CLAIMABLE.has(bill.taxCode);
                return (
                  <tr key={bill.id}>
                    <td style={styles.td}>{formatDate(bill.billDate)}</td>
                    <td style={{ ...styles.td, fontWeight: "700", color: "#38bdf8" }}>
                      {bill.billNo || "—"}
                    </td>
                    <td style={styles.td}>
                      <div style={{ fontWeight: "600", color: "#ffffff" }}>{bill.supplier || "—"}</div>
                      {bill.supplierGstNo && (
                        <div style={{ fontSize: "11px", color: "#94a3b8" }}>GST Reg: {bill.supplierGstNo}</div>
                      )}
                    </td>
                    <td style={{ ...styles.td, color: "#cbd5e1", maxWidth: "240px" }}>
                      {bill.description || "—"}
                    </td>
                    <td style={styles.td}>
                      <span style={{ fontSize: "12px", color: "#94a3b8" }}>{bill.periodLabel || "—"}</span>
                    </td>
                    <td style={{ ...styles.td, textAlign: "center" }}>
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: "12px",
                          fontSize: "11px",
                          fontWeight: "700",
                          backgroundColor: isClaimable ? "rgba(16,185,129,0.16)" : "rgba(148,163,184,0.16)",
                          color: isClaimable ? "#34d399" : "#94a3b8",
                          border: `1px solid ${isClaimable ? "rgba(16,185,129,0.35)" : "rgba(148,163,184,0.3)"}`,
                        }}
                      >
                        {bill.taxCode || "—"}
                      </span>
                    </td>
                    <td style={{ ...styles.td, textAlign: "right" }}>${fmt(bill.amountExclGst)}</td>
                    <td style={{ ...styles.td, textAlign: "right", color: "#fbbf24" }}>${fmt(bill.gstPaid)}</td>
                    <td style={{ ...styles.td, textAlign: "right", color: isClaimable ? "#34d399" : "#64748b", fontWeight: "600" }}>
                      ${fmt(bill.gstClaimable)}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#60a5fa" }}>
                      ${fmt(bill.total)}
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
                        <ActionBtn variant="edit" onClick={() => handleOpenEdit(bill)} title="Edit Purchase Order">
                          <Pencil size={15} />
                        </ActionBtn>
                        <ActionBtn variant="print" onClick={() => handlePrintSingleBill(bill)} title="Print Voucher">
                          <Printer size={15} />
                        </ActionBtn>
                        <ActionBtn variant="delete" onClick={() => handleDeleteBill(bill)} title="Delete Purchase Order">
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

      {/* Add / Edit Purchase Bill Modal (Material List & Price Template) */}
      {showFormModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "1060px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px", paddingBottom: "12px", borderBottom: "1px solid #334155" }}>
              <div>
                <h2 style={{ fontSize: "19px", fontWeight: "800", color: "#ffffff", margin: 0 }}>
                  {editingBill ? "Edit Purchase Order — Material List & Price" : "New Purchase Order — Material List & Price"}
                </h2>
                <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "3px" }}>
                  Organize items into Sections A, B, C... with live Subtotals, Summary &amp; GST Input Tax calculation
                </div>
              </div>
              <button
                onClick={() => setShowFormModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveBill}>
              {/* Document & Supplier Metadata */}
              <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", padding: "14px", marginBottom: "16px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Document Title
                    </label>
                    <input
                      type="text"
                      value={formData.title}
                      onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                      style={{ ...styles.input, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Project / Material List Subtitle
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Fire Alarm Containment - all trunking, conduit and fittings in RED"
                      value={formData.projectSubtitle}
                      onChange={(e) => setFormData((prev) => ({ ...prev, projectSubtitle: e.target.value }))}
                      style={{ ...styles.input, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Date *
                    </label>
                    <input
                      type="date"
                      value={formData.billDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFormData((prev) => ({
                          ...prev,
                          billDate: val,
                          periodLabel: manualPeriodOverride ? prev.periodLabel : derivePeriodFromDate(val),
                        }));
                      }}
                      style={{ ...styles.input, width: "100%" }}
                      required
                    />
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: "12px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Supplier Name
                    </label>
                    <input
                      type="text"
                      list="pb-suppliers-list"
                      placeholder="Type or select supplier"
                      value={formData.supplier}
                      onChange={(e) => handleSupplierChange(e.target.value)}
                      style={{ ...styles.input, width: "100%" }}
                    />
                    <datalist id="pb-suppliers-list">
                      {suppliers.map((s) => (
                        <option key={s.id} value={s.name || s.company_name || ""} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Supplier GST Reg. No.
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. M90123456A"
                      value={formData.supplierGstNo}
                      onChange={(e) => setFormData((prev) => ({ ...prev, supplierGstNo: e.target.value }))}
                      style={{ ...styles.input, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Supplier Bill / Inv No.
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. SUP-INV-1042"
                      value={formData.billNo}
                      onChange={(e) => setFormData((prev) => ({ ...prev, billNo: e.target.value }))}
                      style={{ ...styles.input, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      GST Period Label
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Nov 2026"
                      value={formData.periodLabel}
                      onChange={(e) => {
                        setManualPeriodOverride(true);
                        setFormData((prev) => ({ ...prev, periodLabel: e.target.value }));
                      }}
                      style={{ ...styles.input, width: "100%" }}
                    />
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "700", textTransform: "uppercase" }}>
                      Tax Code
                    </label>
                    <select
                      value={formData.taxCode}
                      onChange={(e) => {
                        const code = e.target.value;
                        setManualGstOverride(false);
                        setFormData((prev) => ({
                          ...prev,
                          taxCode: code,
                          gstPaid: autoCalcGst(hasSectionAmounts ? sectionsMeta.grandTotal : prev.amountExclGst, code),
                        }));
                      }}
                      style={{ ...styles.input, width: "100%", cursor: "pointer" }}
                    >
                      {TAX_CODE_OPTIONS.map((t) => (
                        <option key={t.code} value={t.code}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Sections Builder */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                <div style={{ fontSize: "13px", fontWeight: "700", color: "#38bdf8" }}>
                  SECTIONS &amp; LINE ITEMS ({sectionsMeta.totalItems} items · Subtotal Excl. GST: ${fmt(formExcl)})
                </div>
                <button type="button" onClick={addSection} style={{ ...styles.btnPrimary, padding: "7px 14px", fontSize: "12px" }}>
                  <FaPlus /> Add Section
                </button>
              </div>

              <datalist id="pb-unit-suggestions">
                {UNIT_SUGGESTIONS.map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>

              {(formData.sections || []).map((sec, sIdx) => {
                const secComputed = sectionsMeta.sections[sIdx] || { subtotal: 0, itemCount: 0, items: [] };
                return (
                  <div
                    key={sIdx}
                    style={{
                      background: "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: "10px",
                      marginBottom: "14px",
                      overflow: "hidden",
                    }}
                  >
                    {/* Section Header */}
                    <div
                      style={{
                        background: "#111827",
                        padding: "10px 12px",
                        borderBottom: "1px solid #334155",
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        flexWrap: "wrap",
                      }}
                    >
                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: "6px",
                          background: "rgba(56,189,248,0.18)",
                          color: "#38bdf8",
                          fontWeight: "800",
                          fontSize: "13px",
                        }}
                      >
                        {sec.code}.
                      </span>
                      <input
                        type="text"
                        placeholder="Section heading (e.g. 50 x 50mm TRUNKING - SPINNE, epoxy powder coated RED)"
                        value={sec.title || ""}
                        onChange={(e) => updateSectionField(sIdx, "title", e.target.value)}
                        style={{ ...styles.input, flex: "2 1 260px", padding: "6px 10px", fontWeight: "700" }}
                      />
                      <input
                        type="text"
                        placeholder="Short summary label (optional)"
                        value={sec.summaryLabel || ""}
                        onChange={(e) => updateSectionField(sIdx, "summaryLabel", e.target.value)}
                        style={{ ...styles.input, flex: "1 1 180px", padding: "6px 10px", fontSize: "12px" }}
                      />
                      <span style={{ fontSize: "12.5px", fontWeight: "700", color: "#34d399", minWidth: "120px", textAlign: "right" }}>
                        Subtotal: ${fmt(secComputed.subtotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => addItemToSection(sIdx)}
                        style={{ ...styles.btnSecondary, padding: "6px 10px", fontSize: "11.5px", backgroundColor: "#1d4ed8" }}
                      >
                        <FaPlus /> Item
                      </button>
                      {(formData.sections || []).length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSection(sIdx)}
                          style={{ ...styles.btnSecondary, padding: "6px 9px", backgroundColor: "rgba(239,68,68,0.18)", color: "#f87171" }}
                          title="Remove Section"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {/* Section Items Table */}
                    <div style={{ overflowX: "auto" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                        <thead>
                          <tr style={{ background: "#1e293b", color: "#94a3b8", fontSize: "10.5px", textTransform: "uppercase" }}>
                            <th style={{ padding: "7px 8px", width: "42px", textAlign: "center" }}>No.</th>
                            <th style={{ padding: "7px 8px", textAlign: "left" }}>Item &amp; Specification</th>
                            <th style={{ padding: "7px 8px", width: "86px", textAlign: "right" }}>Qty</th>
                            <th style={{ padding: "7px 8px", width: "92px", textAlign: "center" }}>Unit</th>
                            <th style={{ padding: "7px 8px", width: "115px", textAlign: "right" }}>Unit Price (S$)</th>
                            <th style={{ padding: "7px 8px", width: "115px", textAlign: "right" }}>Amount (S$)</th>
                            <th style={{ padding: "7px 8px", width: "40px" }}></th>
                          </tr>
                        </thead>
                        <tbody>
                          {(sec.items || []).map((it, iIdx) => {
                            const rowAmt = (parseFloat(it.qty) || 0) * (parseFloat(it.unitPrice) || 0);
                            return (
                              <tr key={iIdx} style={{ borderTop: "1px solid #1e293b" }}>
                                <td style={{ padding: "5px 8px", textAlign: "center", color: "#64748b", fontWeight: "600" }}>
                                  {iIdx + 1}
                                </td>
                                <td style={{ padding: "5px 6px" }}>
                                  <input
                                    type="text"
                                    placeholder="Item description & specification"
                                    value={it.description || ""}
                                    onChange={(e) => updateSectionItem(sIdx, iIdx, "description", e.target.value)}
                                    style={{ ...styles.input, width: "100%", padding: "6px 8px", fontSize: "12px" }}
                                  />
                                </td>
                                <td style={{ padding: "5px 6px" }}>
                                  <input
                                    type="number"
                                    step="any"
                                    min="0"
                                    placeholder="0"
                                    value={it.qty ?? ""}
                                    onChange={(e) => updateSectionItem(sIdx, iIdx, "qty", e.target.value)}
                                    style={{ ...styles.input, width: "100%", padding: "6px 8px", fontSize: "12px", textAlign: "right" }}
                                  />
                                </td>
                                <td style={{ padding: "5px 6px" }}>
                                  <input
                                    type="text"
                                    list="pb-unit-suggestions"
                                    placeholder="pcs"
                                    value={it.unit ?? ""}
                                    onChange={(e) => updateSectionItem(sIdx, iIdx, "unit", e.target.value)}
                                    style={{ ...styles.input, width: "100%", padding: "6px 8px", fontSize: "12px", textAlign: "center" }}
                                  />
                                </td>
                                <td style={{ padding: "5px 6px" }}>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    placeholder="0.00"
                                    value={it.unitPrice ?? ""}
                                    onChange={(e) => updateSectionItem(sIdx, iIdx, "unitPrice", e.target.value)}
                                    style={{ ...styles.input, width: "100%", padding: "6px 8px", fontSize: "12px", textAlign: "right" }}
                                  />
                                </td>
                                <td style={{ padding: "5px 10px", textAlign: "right", fontWeight: "700", color: "#e2e8f0" }}>
                                  ${fmt(rowAmt)}
                                </td>
                                <td style={{ padding: "5px 6px", textAlign: "center" }}>
                                  <button
                                    type="button"
                                    onClick={() => removeItemFromSection(sIdx, iIdx)}
                                    style={{ background: "none", border: "none", color: "#ef4444", cursor: "pointer" }}
                                    title="Remove item"
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}

              {/* Summary + Notes + GST Box */}
              <div className="pq-grid-stack" style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: "14px", marginBottom: "16px" }}>
                {/* Live Summary Table */}
                <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: "10px", overflow: "hidden" }}>
                  <div style={{ background: "#111827", padding: "9px 12px", fontSize: "12px", fontWeight: "700", color: "#38bdf8", borderBottom: "1px solid #334155" }}>
                    SUMMARY
                  </div>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                    <thead>
                      <tr style={{ color: "#94a3b8", borderBottom: "1px solid #1e293b" }}>
                        <th style={{ padding: "7px 10px", textAlign: "left" }}>Section</th>
                        <th style={{ padding: "7px 10px", textAlign: "center" }}>No. of items</th>
                        <th style={{ padding: "7px 10px", textAlign: "right" }}>Amount (S$)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sectionsMeta.sections.map((sec, idx) => (
                        <tr key={idx} style={{ borderBottom: "1px solid #1e293b" }}>
                          <td style={{ padding: "6px 10px", color: "#cbd5e1" }}>
                            {sec.summaryLabel || sec.title || `Section ${sec.code}`}
                          </td>
                          <td style={{ padding: "6px 10px", textAlign: "center", color: "#94a3b8" }}>{sec.itemCount}</td>
                          <td style={{ padding: "6px 10px", textAlign: "right", fontWeight: "600" }}>${fmt(sec.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ background: "#111827", fontWeight: "800" }}>
                        <td style={{ padding: "8px 10px", color: "#fff" }}>TOTAL (excluding GST)</td>
                        <td style={{ padding: "8px 10px", textAlign: "center", color: "#fff" }}>{sectionsMeta.totalItems}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", color: "#34d399" }}>${fmt(formExcl)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Terms & Conditions & GST Totals */}
                <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                  <TermsConditionsEditor
                    value={formData.notes}
                    onChange={(val) => setFormData((prev) => ({ ...prev, notes: val }))}
                    title="Terms & Conditions"
                  />

                  <div style={{ background: "#0f172a", borderRadius: "10px", padding: "12px", border: "1px solid #334155" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 160px), 1fr))", gap: "10px", marginBottom: "10px" }}>
                      <div>
                        <label style={{ display: "block", fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>
                          Total Excl. GST (SGD $)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          value={hasSectionAmounts ? formExcl.toFixed(2) : formData.amountExclGst}
                          readOnly={hasSectionAmounts}
                          onChange={(e) => {
                            const val = e.target.value;
                            setFormData((prev) => ({
                              ...prev,
                              amountExclGst: val,
                              gstPaid: manualGstOverride ? prev.gstPaid : autoCalcGst(val, prev.taxCode),
                            }));
                          }}
                          style={{ ...styles.input, width: "100%", opacity: hasSectionAmounts ? 0.85 : 1 }}
                        />
                      </div>
                      <div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "4px" }}>
                          <label style={{ fontSize: "11px", color: "#94a3b8" }}>
                            GST Paid (SGD $)
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setManualGstOverride(false);
                              setFormData((prev) => ({
                                ...prev,
                                gstPaid: autoCalcGst(hasSectionAmounts ? formExcl : prev.amountExclGst, prev.taxCode),
                              }));
                            }}
                            style={{
                              background: "rgba(56,189,248,0.14)",
                              color: "#38bdf8",
                              border: "1px solid rgba(56,189,248,0.35)",
                              borderRadius: "4px",
                              padding: "1px 6px",
                              fontSize: "10px",
                              fontWeight: "600",
                              cursor: "pointer",
                            }}
                            title={`Auto-calculate ${gstRate}% GST`}
                          >
                            Auto ({gstRate}%)
                          </button>
                        </div>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={formData.gstPaid}
                          onChange={(e) => {
                            const val = e.target.value;
                            setManualGstOverride(val !== "");
                            setFormData((prev) => ({
                              ...prev,
                              gstPaid: val === "" ? autoCalcGst(hasSectionAmounts ? formExcl : prev.amountExclGst, prev.taxCode) : val,
                            }));
                          }}
                          style={{ ...styles.input, width: "100%" }}
                        />
                      </div>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", paddingTop: "6px", borderTop: "1px solid #1e293b" }}>
                      <span style={{ color: "#94a3b8" }}>
                        GST Claimable: <strong style={{ color: GST_CLAIMABLE.has(formData.taxCode) ? "#34d399" : "#64748b" }}>${fmt(formGstClaimable)}</strong>
                      </span>
                      <span style={{ color: "#94a3b8" }}>
                        Grand Total: <strong style={{ color: "#60a5fa", fontSize: "14px" }}>${fmt(formTotal)}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button type="button" onClick={() => setShowFormModal(false)} style={styles.btnSecondary}>
                  Cancel
                </button>
                <button type="submit" disabled={saving} style={styles.btnPrimary}>
                  {saving ? "Saving..." : editingBill ? "Update Purchase Order" : "Save Purchase Order"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Modal — Material List & Price Document Preview */}
      {showViewModal && selectedBill && (() => {
        const viewMeta = resolveBillSections(selectedBill);
        const viewExcl = viewMeta.totalItems > 0 ? viewMeta.grandTotal : (parseFloat(selectedBill.amountExclGst) || 0);
        const viewNotes = String(selectedBill.notes || DEFAULT_TEMPLATE_NOTES)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        return (
          <div style={styles.modalOverlay}>
            <div style={{ ...styles.modalCard, maxWidth: "920px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                <h2 style={{ fontSize: "17px", fontWeight: "700", color: "#ffffff", margin: 0 }}>
                  {selectedBill.title || "MATERIAL LIST & PRICE"} — {selectedBill.billNo || `#${selectedBill.id}`}
                </h2>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    style={{ ...styles.btnSecondary, backgroundColor: "#0f766e", padding: "7px 14px", fontSize: "12px" }}
                    onClick={() => {
                      setShowViewModal(false);
                      handleOpenEdit(selectedBill);
                    }}
                  >
                    Edit
                  </button>
                  <button
                    style={{ ...styles.btnSecondary, backgroundColor: "#7c3aed", padding: "7px 14px", fontSize: "12px" }}
                    onClick={() => handlePrintSingleBill(selectedBill)}
                  >
                    <FaPrint /> Print PDF Template
                  </button>
                  <button
                    onClick={() => setShowViewModal(false)}
                    style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
                  >
                    <FaTimes />
                  </button>
                </div>
              </div>

              {/* White A4 Template Preview */}
              <style>{`
                .pq-po-doc-preview tbody tr:hover,
                .pq-po-doc-preview tbody tr:hover td {
                  background-color: transparent !important;
                  color: #111827 !important;
                }
                .pq-po-doc-preview tbody tr.pq-sec-hdr:hover,
                .pq-po-doc-preview tbody tr.pq-sec-hdr:hover td {
                  background-color: #d9e1f2 !important;
                  color: #1f3c73 !important;
                }
              `}</style>
              <div className="pq-po-doc-preview" style={{ background: "#ffffff", color: "#111827", borderRadius: "8px", padding: "16px 20px", fontSize: "9.5px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2px solid #2b5b9e", paddingBottom: "7px", marginBottom: "8px" }}>
                  <img src={POWERQ_LOGO_BASE64} alt="PowerQ Max" style={{ height: "42px", objectFit: "contain" }} />
                  <div style={{ textAlign: "center", flex: 1, padding: "0 10px" }}>
                    <div style={{ color: "#1f4e8c", fontSize: "15px", fontWeight: "800" }}>POWERQ MAX ENGINEERING PTE LTD</div>
                    <div style={{ color: "#2b5b9e", fontSize: "9px", fontWeight: "700" }}>
                      Electrical • BMS • ELV &amp; Security • Fire Alarm • Renovation • IT
                    </div>
                    <div style={{ fontSize: "8.5px", color: "#475569" }}>Company Registration No. (UEN): 202649167W</div>
                    <div style={{ fontSize: "8.5px", color: "#475569" }}>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</div>
                    <div style={{ fontSize: "8.5px", color: "#475569" }}>Tel: +65 9860 4001 | Email: powerqmaxengineering@gmail.com</div>
                  </div>
                  <img src={BCA_LOGO_BASE64} alt="BCA" style={{ height: "42px", objectFit: "contain" }} />
                </div>

                <div style={{ textAlign: "center", color: "#1f4e8c", fontSize: "14.5px", fontWeight: "800", marginBottom: "2px" }}>
                  {selectedBill.title || "MATERIAL LIST & PRICE"}
                </div>
                <div style={{ textAlign: "center", color: "#475569", fontSize: "9.5px", marginBottom: "8px" }}>
                  {[selectedBill.projectSubtitle || selectedBill.description, selectedBill.billDate ? `Date: ${formatDateDMY(selectedBill.billDate)}` : ""].filter(Boolean).join(" · ")}
                </div>

                <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "10px", fontSize: "9.2px" }}>
                  <thead>
                    <tr style={{ background: "#1f3c73", color: "#fff" }}>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 5px", width: "32px", textAlign: "center" }}>No.</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 6px", textAlign: "left" }}>Item &amp; Specification</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 5px", width: "54px", textAlign: "right" }}>Qty</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 5px", width: "54px", textAlign: "center" }}>Unit</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 6px", width: "78px", textAlign: "right" }}>Unit Price (S$)</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 6px", width: "84px", textAlign: "right" }}>Amount (S$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {viewMeta.sections.map((sec, sIdx) => (
                      <React.Fragment key={sIdx}>
                        <tr className="pq-sec-hdr" style={{ background: "#d9e1f2", color: "#1f3c73", fontWeight: "800" }}>
                          <td colSpan="4" style={{ border: "1px solid #c5cdd9", padding: "3.5px 6px" }}>
                            {sec.code}. {sec.title || "SECTION"}
                          </td>
                          <td style={{ border: "1px solid #c5cdd9", padding: "3.5px 6px", textAlign: "right" }}>Subtotal</td>
                          <td style={{ border: "1px solid #c5cdd9", padding: "3.5px 6px", textAlign: "right" }}>{fmt(sec.subtotal)}</td>
                        </tr>
                        {sec.items.map((it, iIdx) => (
                          <tr key={iIdx}>
                            <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "center" }}>{iIdx + 1}</td>
                            <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px" }}>{it.description}</td>
                            <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "right" }}>{fmtQty(it.qty)}</td>
                            <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "center" }}>{it.unit}</td>
                            <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "right" }}>{fmt(it.unitPrice)}</td>
                            <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "right" }}>{fmt(it.amount)}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan="4" style={{ padding: "4px 0", fontStyle: "italic", color: "#475569", fontSize: "9px" }}>
                        Prices exclude GST and delivery.
                      </td>
                      <td style={{ background: "#1f3c73", color: "#fff", fontWeight: "800", textAlign: "center", padding: "4px 6px", border: "1px solid #1f3c73" }}>
                        TOTAL
                      </td>
                      <td style={{ background: "#1f3c73", color: "#fff", fontWeight: "800", textAlign: "right", padding: "4px 6px", border: "1px solid #1f3c73" }}>
                        ${fmt(viewExcl)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                <div style={{ color: "#1f4e8c", fontSize: "10.5px", fontWeight: "800", marginBottom: "4px" }}>SUMMARY</div>
                <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: "8px", fontSize: "9.2px" }}>
                  <thead>
                    <tr style={{ background: "#1f3c73", color: "#fff" }}>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 6px", textAlign: "left" }}>Section</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 6px", width: "96px", textAlign: "center" }}>No. of items</th>
                      <th style={{ border: "1px solid #1f3c73", padding: "4px 6px", width: "110px", textAlign: "right" }}>Amount (S$)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {viewMeta.sections.map((sec, idx) => (
                      <tr key={idx}>
                        <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px" }}>
                          {sec.summaryLabel || sec.title || `Section ${sec.code}`}
                        </td>
                        <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "center" }}>{sec.itemCount}</td>
                        <td style={{ border: "1px solid #c5cdd9", padding: "3px 6px", textAlign: "right" }}>{fmt(sec.subtotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#eef2f8", fontWeight: "800" }}>
                      <td style={{ border: "1px solid #c5cdd9", padding: "4px 6px" }}>TOTAL (excluding GST)</td>
                      <td style={{ border: "1px solid #c5cdd9", padding: "4px 6px", textAlign: "center" }}>{viewMeta.totalItems}</td>
                      <td style={{ border: "1px solid #c5cdd9", padding: "4px 6px", textAlign: "right" }}>${fmt(viewExcl)}</td>
                    </tr>
                  </tfoot>
                </table>

                {viewNotes.length > 0 && (
                  <div>
                    <div style={{ color: "#1f4e8c", fontSize: "10.5px", fontWeight: "800", marginBottom: "3px" }}>TERMS &amp; CONDITIONS</div>
                    <ol style={{ margin: "2px 0", paddingLeft: "16px", fontSize: "9px", color: "#334155" }}>
                      {viewNotes.map((ln, idx) => (
                        <li key={idx} style={{ marginBottom: "1.5px" }}>{ln.replace(/^\d+\.\s*/, "")}</li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default PurchaseBills;
