// QuotationApproval.jsx - Quotation Approval Module
import React, { useState, useEffect } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import {
  FaClipboardCheck,
  FaCheckCircle,
  FaTimesCircle,
  FaClock,
  FaSearch,
  FaSyncAlt,
  FaEye,
  FaPrint,
  FaFilter,
  FaTimes,
  FaUserCheck,
  FaBan,
  FaFileInvoiceDollar,
  FaTrashAlt,
  FaEdit,
} from "react-icons/fa";
import { Eye, Printer, CheckCircle, Ban, FileText, Pencil, Trash2 } from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";
import { formatTermLineHtml } from "./TermsConditionsEditor";

const COMPANY_STAMP_CSS = `
  .sig-title { font-weight: bold; font-size: 8.5pt; color: #000; display: block; margin-bottom: 4px; }
  .sig-space { height: 70px; position: relative; margin-bottom: 4px; background: #ffffff; display: flex; align-items: center; justify-content: center; text-align: center; }
  .sig-block:first-child .sig-title { margin-bottom: 3px; }
  .sig-block:first-child .sig-space { width: 195px; max-width: 100%; height: 68px; margin-bottom: 2px; }
  .sig-block:first-child .sig-legend { margin-top: 2px; }
  .company-stamp { width: 66px; height: 66px; object-fit: contain; z-index: 2; mix-blend-mode: multiply; pointer-events: none; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .sig-line { border-bottom: 1.2px solid #000; width: 100%; margin-bottom: 4px; clear: both; }
  .sig-legend { font-size: 7.5pt; color: #666; }
  @page { size: A4 portrait; margin: 0; }
  body { position: relative; margin: 0; padding: 8mm 12mm 14mm 12mm !important; box-sizing: border-box; }
  .doc-footer { position: fixed; bottom: 4mm; left: 0; right: 0; width: 100%; max-width: 780px; margin: 0 auto; text-align: center; background: transparent; padding: 4px 0; z-index: 9999; page-break-inside: avoid; }
  .doc-footer-pages { font-family: Arial, Helvetica, sans-serif; font-size: 10.5px; color: #565656 !important; line-height: 1.2; text-align: center; }
`;

const renderCompanyStampHeading = (title = "For PowerQ Max Engineering Pte Ltd") => `
  <div class="sig-title">${title}</div>
`;

const renderCompanyStamp = () => `
  <img src="${COMPANY_STAMP_BASE64}" alt="PowerQ Max Company Stamp" class="company-stamp" />
`;

const renderDocumentFooterHtml = (currentPage = 1, totalPages = 1) => `
  <div class="doc-footer">
    <div class="doc-footer-pages">Page <span class="page-current">${currentPage}</span> of <span class="page-total">${totalPages}</span></div>
  </div>
`;

const DOC_PRINT_SCRIPT = `
  <script>
    function initPrintDoc() {
      try {
        var container = document.querySelector('.invoice-container, .po-container, .do-container, .quotation-container') || document.body;
        var totalPages = Math.max(1, Math.ceil((container.scrollHeight || document.body.scrollHeight) / 1040));
        var totalEls = document.querySelectorAll('.page-total');
        for (var i = 0; i < totalEls.length; i++) totalEls[i].textContent = totalPages;
      } catch (e) {}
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

const DEFAULT_QUOTATION_TERMS = `1. Validity and price: This quotation is valid for 30 days. All prices are in SGD; PowerQ Max Engineering Pte Ltd is not GST-registered, so no GST is charged.
2. Scope and exclusions: Only the works and materials stated here are included. Variation works, works after office hours or on weekends and public holidays, and any work at height above 3.5m (including scaffolding or lifting equipment) are charged separately.
3. Site and timing: The customer shall provide safe access, power supply and any building approvals required. Completion dates depend on site readiness, access and material availability.
4. Payment and warranty: Payment is due on completion of works, or as agreed in writing before work starts. Warranty is as agreed in writing and excludes misuse, power surges, acts of nature and third-party alterations.
5. Acceptance: Acceptance of this quotation, by signature, purchase order or written confirmation, means agreement to these terms. Cancellation after acceptance is charged for work done and materials ordered.`;

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const formatSGD = (amount) => {
  const num = parseFloat(amount) || 0;
  return `$${num.toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatDate = (dateStr) => {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString("en-SG", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
};

const QuotationApproval = () => {
  const navigate = useNavigate();
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("pending"); // Default to pending approvals

  // Modals
  const [selectedQuotation, setSelectedQuotation] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [approverName, setApproverName] = useState("Manager");
  const [showEditStatusModal, setShowEditStatusModal] = useState(false);
  const [editApprovalStatus, setEditApprovalStatus] = useState("pending");
  const [editRejectionReason, setEditRejectionReason] = useState("");

  let user = {};
  try {
    user = JSON.parse(localStorage.getItem("user") || "{}");
  } catch {
    user = {};
  }
  const currentUserName = user.full_name || user.name || "Manager";

  useEffect(() => {
    setApproverName(currentUserName);
    fetchQuotations();
  }, []);

  const fetchQuotations = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await axios.get(`${API_BASE_URL}/api/quotation?per_page=1000`);
      let list = [];
      if (res.data?.items && Array.isArray(res.data.items)) {
        list = res.data.items;
      } else if (Array.isArray(res.data)) {
        list = res.data;
      }
      setQuotations(list);
    } catch (err) {
      console.error("Error fetching quotations:", err);
      setError("Failed to load quotations for approval");
    } finally {
      setLoading(false);
    }
  };

  // Create Invoice from Approved Quotation
  const handleCreateInvoice = (q) => {
    navigate("/invoice", {
      state: {
        fromQuotation: true,
        prefill: {
          customerName: q.customerName || "",
          customerPhone: q.customerPhone || "",
          customerEmail: q.customerEmail || "",
          customerAddress: q.customerAddress || "",
          attn: q.attn || "",
          yourPoNo: q.quotationNumber || "",
          notes: q.notes || "",
          items: (q.items || []).map((it) => ({
            name: it.productName || it.name || "",
            price: parseFloat(it.price) || 0,
            quantity: parseInt(it.quantity) || 1,
            unit: it.unit || "nos",
            gst: parseFloat(it.gst) || 0,
          })),
        },
      },
    });
  };

  // Approve Quotation
  const handleApprove = async (q) => {
    if (!window.confirm(`Approve Quotation ${q.quotationNumber} for ${q.customerName}?`)) {
      return;
    }

    try {
      const res = await axios.post(`${API_BASE_URL}/api/quotation/${q.id}/approve`, {
        approvedBy: approverName,
      });

      if (res.data?.success) {
        setSuccess(`✅ Quotation ${q.quotationNumber} approved successfully!`);
        setTimeout(() => setSuccess(""), 3500);
        fetchQuotations();
        if (showDetailModal) setShowDetailModal(false);
      }
    } catch (err) {
      console.error("Approve quotation error:", err);
      const msg =
        err.response?.data?.error ||
        err.response?.data?.message ||
        (err.response ? `Request failed (${err.response.status})` : err.message) ||
        "Failed to approve quotation";
      setError(msg);
      setTimeout(() => setError(""), 5000);
    }
  };

  // Open Reject Modal
  const openRejectModal = (q) => {
    setSelectedQuotation(q);
    setRejectionReason("");
    setShowRejectModal(true);
  };

  // Confirm Reject
  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!selectedQuotation) return;

    try {
      const res = await axios.post(`${API_BASE_URL}/api/quotation/${selectedQuotation.id}/reject`, {
        approvedBy: approverName,
        rejectionReason: rejectionReason.trim() || "Rejected by approver",
      });

      if (res.data?.success) {
        setSuccess(`Quotation ${selectedQuotation.quotationNumber} has been rejected.`);
        setTimeout(() => setSuccess(""), 3500);
        setShowRejectModal(false);
        if (showDetailModal) setShowDetailModal(false);
        fetchQuotations();
      }
    } catch (err) {
      console.error("Reject quotation error:", err);
      const msg =
        err.response?.data?.error ||
        err.response?.data?.message ||
        (err.response ? `Request failed (${err.response.status})` : err.message) ||
        "Failed to reject quotation";
      setError(msg);
      setTimeout(() => setError(""), 5000);
    }
  };

  // Delete Quotation
  const handleDeleteQuotation = async (q) => {
    if (!window.confirm(`Delete Quotation ${q.quotationNumber}? This cannot be undone.`)) return;
    try {
      await axios.delete(`${API_BASE_URL}/api/quotation/${q.id}`);
      setSuccess(`Quotation ${q.quotationNumber} deleted successfully.`);
      setTimeout(() => setSuccess(""), 3000);
      if (showDetailModal) setShowDetailModal(false);
      fetchQuotations();
    } catch (err) {
      setError(err.response?.data?.error || "Failed to delete quotation");
      setTimeout(() => setError(""), 3000);
    }
  };

  // View Details
  const handleViewDetails = (q) => {
    setSelectedQuotation(q);
    setShowDetailModal(true);
  };

  // Print Quotation (Exact same template as Quotation module)
  const handlePrintQuotation = (quotation) => {
    const formatDisplayDate = (dateString) => {
      if (!dateString) return '';
      try {
        const d = new Date(dateString);
        if (isNaN(d.getTime())) return dateString;
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        return `${day}/${month}/${year}`;
      } catch (e) {
        return dateString;
      }
    };

    const items = quotation.items || [];
    let rowsHtml = '';
    if (items.length === 0) {
      rowsHtml = `<tr><td colspan="6" style="text-align: center; padding: 12px; color: #64748b;">No items</td></tr>`;
    } else {
      for (let i = 0; i < items.length; i++) {
        const rowNo = i + 1;
        const item = items[i];
        const desc = (item.product_name || item.productName || item.name || '') + (item.product_model || item.productModel || item.model ? ` (${item.product_model || item.productModel || item.model})` : '');
        const qty = item.quantity !== undefined ? item.quantity : '';
        const unit = item.unit || 'nos';
        const price = (typeof item.price === 'number' ? item.price : parseFloat(item.price) || 0).toFixed(2);
        const amount = (typeof item.total === 'number' ? item.total : (parseFloat(item.price) || 0) * (item.quantity || 1)).toFixed(2);
        rowsHtml += `
          <tr>
            <td class="col-no">${rowNo}</td>
            <td class="col-desc">${desc}</td>
            <td class="col-qty">${qty}</td>
            <td class="col-unit">${unit}</td>
            <td class="col-price">$${price}</td>
            <td class="col-amount">$${amount}</td>
          </tr>
        `;
      }
    }

    const totalAmount = (typeof quotation.total === 'number' ? quotation.total : parseFloat(quotation.total) || 0).toFixed(2);

    const printContent = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>PowerQmax_Quotation</title>
        <style>
          * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          @page {
            size: A4 portrait;
            margin: 0;
          }
          body {
            font-family: Arial, Helvetica, sans-serif;
            position: relative;
            margin: 0;
            padding: 8mm 12mm 14mm 12mm !important;
            box-sizing: border-box;
            color: #000;
            background: #fff;
            font-size: 11px;
            line-height: 1.25;
          }
          .invoice-container {
            width: 100%;
            max-width: 780px;
            margin: 0 auto;
          }
          .header-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
            margin-bottom: 4px;
          }
          .header-left {
            width: 125px;
            vertical-align: middle;
            text-align: left;
          }
          .header-left img {
            width: 110px;
            height: auto;
            display: block;
          }
          .header-center {
            text-align: center;
            vertical-align: middle;
            padding: 0 4px;
          }
          .header-right {
            width: 125px;
            vertical-align: middle;
            text-align: right;
          }
          .header-right img {
            width: 68px;
            height: auto;
            display: inline-block;
          }
          .company-name {
            color: #0b2f6b;
            font-size: 13.5pt;
            font-weight: 800;
            letter-spacing: 0.3px;
            margin-bottom: 2px;
            text-transform: uppercase;
          }
          .company-tags {
            color: #0284c7;
            font-size: 8.5pt;
            font-weight: 600;
            margin-bottom: 3px;
          }
          .company-tags span {
            margin: 0 1px;
          }
          .company-info {
            color: #555;
            font-size: 8pt;
            line-height: 1.35;
          }
          .company-info strong {
            color: #333;
          }
          .divider-container {
            margin: 6px 0 10px 0;
            width: 100%;
          }
          .divider-thick {
            height: 2.5px;
            background-color: #0b2f6b;
            width: 100%;
          }
          .divider-gap {
            height: 2px;
          }
          .divider-thin {
            height: 1px;
            background-color: #38bdf8;
            width: 100%;
          }
          .doc-title {
            text-align: center;
            color: #0b2f6b;
            font-size: 15pt;
            font-weight: 800;
            letter-spacing: 1.5px;
            margin-bottom: 12px;
            text-transform: uppercase;
          }
          .meta-wrapper {
            display: flex;
            justify-content: space-between;
            margin-bottom: 12px;
            width: 100%;
          }
          .meta-table {
            border-collapse: collapse;
          }
          .meta-left {
            width: 58%;
          }
          .meta-left .meta-label {
            width: 65px;
          }
          .meta-right {
            width: 40%;
          }
          .meta-right .meta-label {
            width: 95px;
          }
          .meta-label {
            color: #0b2f6b;
            font-weight: bold;
            font-size: 8.5pt;
            padding: 2px 4px 2px 0;
            vertical-align: middle;
            white-space: nowrap;
          }
          .meta-val {
            background-color: #ffffff !important;
            font-size: 8.5pt;
            padding: 2px 6px;
            color: #000;
            height: 18px;
            vertical-align: middle;
          }
          .items-table {
            width: 100%;
            border-collapse: collapse;
            table-layout: fixed;
          }
          .items-table th {
            background-color: #0b2f6b !important;
            color: #ffffff !important;
            font-weight: bold;
            font-size: 8.5pt;
            padding: 4px 2px;
            border: 1px solid #9ca3af;
            text-align: center;
            vertical-align: middle;
          }
          .items-table td {
            font-size: 8.5pt;
            padding: 2.5px 5px;
            border: 1px solid #9ca3af;
            height: 18px;
            line-height: 1.2;
          }
          .col-no {
            width: 6%;
            text-align: center;
            background-color: #ffffff !important;
          }
          .col-desc {
            width: 46%;
            text-align: left;
            background-color: #ffffff !important;
            white-space: pre-wrap;
            word-break: break-word;
          }
          .col-qty {
            width: 7%;
            text-align: center;
            background-color: #ffffff !important;
          }
          .col-unit {
            width: 7%;
            text-align: center;
            background-color: #ffffff !important;
          }
          .col-price {
            width: 17%;
            text-align: right;
            background-color: #ffffff !important;
          }
          .col-amount {
            width: 17%;
            text-align: right;
            background-color: #ffffff !important;
          }
          .bottom-bar {
            width: 100%;
            border-collapse: collapse;
            margin-top: 0;
            table-layout: fixed;
          }
          .gst-note-cell {
            width: 66%;
            font-style: italic;
            font-size: 8pt;
            color: #666;
            vertical-align: top;
            padding-top: 4px;
            padding-left: 2px;
            text-align: left;
          }
          .total-label-cell {
            width: 17%;
            background-color: #0b2f6b !important;
            color: #ffffff !important;
            font-weight: bold;
            text-align: center;
            font-size: 8.5pt;
            padding: 4px 6px;
            border-left: 1px solid #0b2f6b;
            border-right: 1px solid #0b2f6b;
            border-bottom: 1px solid #0b2f6b;
          }
          .total-value-cell {
            width: 17%;
            background-color: #ffffff !important;
            color: #000;
            font-weight: bold;
            text-align: right;
            font-size: 8.5pt;
            padding: 4px 5px;
            border-right: 1px solid #9ca3af;
            border-bottom: 1px solid #9ca3af;
            border-left: 1px solid #9ca3af;
          }
          .section-heading {
            color: #0b2f6b;
            font-size: 8.5pt;
            font-weight: bold;
            margin-top: 12px;
            margin-bottom: 4px;
            text-transform: uppercase;
          }
          .terms-ol {
            margin: 2px 0 0 0;
            padding-left: 14px;
            font-size: 7.5pt;
            line-height: 1.4;
            color: #000;
          }
          .terms-ol li {
            margin-bottom: 2.5px;
            padding-left: 2px;
          }
          .signatures-container {
            display: flex;
            justify-content: space-between;
            margin-top: 14px;
            margin-bottom: 8px;
            page-break-inside: avoid;
          }
          .sig-block {
            width: 44%;
            position: relative;
          }
          ${COMPANY_STAMP_CSS}
        </style>
      </head>
      <body>
        <div class="invoice-container">
          <!-- Top Header -->
          <table class="header-table">
            <tr>
              <td class="header-left">
                <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max Logo" />
              </td>
              <td class="header-center">
                <div class="company-name">POWERQ MAX ENGINEERING PTE LTD</div>
                <div class="company-tags">
                  <span>Electrical</span> &bull;
                  <span>BMS</span> &bull;
                  <span>ELV &amp; Security</span> &bull;
                  <span>Fire Alarm</span> &bull;
                  <span>Renovation</span> &bull;
                  <span>IT</span>
                </div>
                <div class="company-info">Company Registration No. (UEN): 202649167W</div>
                <div class="company-info">10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</div>
                <div class="company-info"><strong>Tel:</strong> +65 9860 4001 &nbsp;|&nbsp; <strong>Email:</strong> powerqmaxengineering@gmail.com</div>
              </td>
              <td class="header-right">
                <img src="${BCA_LOGO_BASE64}" alt="BCA Registered Contractor" />
              </td>
            </tr>
          </table>

          <!-- Double line divider -->
          <div class="divider-container">
            <div class="divider-thick"></div>
            <div class="divider-gap"></div>
            <div class="divider-thin"></div>
          </div>

          <!-- Document Title -->
          <div class="doc-title">QUOTATION</div>

          <!-- Metadata Section -->
          <div class="meta-wrapper">
            <table class="meta-table meta-left">
              <tr>
                <td class="meta-label">To:</td>
                <td class="meta-val">${quotation.customerName || quotation.customer_name || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Attn:</td>
                <td class="meta-val">${quotation.attn || ''}</td>
              </tr>
              ${quotation.designation ? `<tr>
                <td class="meta-label">Designation:</td>
                <td class="meta-val">${quotation.designation}</td>
              </tr>` : ''}
              <tr>
                <td class="meta-label" style="vertical-align: top; padding-top: 3px;">Address:</td>
                <td class="meta-val" style="vertical-align: top; line-height: 1.3;">${(quotation.customerAddress || quotation.customer_address || '').replace(/\r?\n/g, '<br/>')}</td>
              </tr>
              <tr>
                <td class="meta-label">Tel:</td>
                <td class="meta-val">${quotation.customerPhone || quotation.customer_phone || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Email:</td>
                <td class="meta-val">${quotation.customerEmail || quotation.customer_email || ''}</td>
              </tr>
            </table>

            <table class="meta-table meta-right">
              <tr>
                <td class="meta-label">Quotation No.:</td>
                <td class="meta-val">${quotation.quotationNumber || quotation.quotation_number || 'PQM-QT-0001'}</td>
              </tr>
              <tr>
                <td class="meta-label">Date:</td>
                <td class="meta-val">${formatDisplayDate(quotation.quotationDate || quotation.quotation_date)}</td>
              </tr>
              <tr>
                <td class="meta-label">Valid Until:</td>
                <td class="meta-val">${formatDisplayDate(quotation.validUntil || quotation.valid_until)}</td>
              </tr>
              <tr>
                <td class="meta-label">Project:</td>
                <td class="meta-val">${quotation.project || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Prepared by:</td>
                <td class="meta-val">${quotation.preparedBy || quotation.prepared_by || ''}</td>
              </tr>
            </table>
          </div>

          <!-- Items Table -->
          <table class="items-table">
            <thead>
              <tr>
                <th style="width: 6%;">No.</th>
                <th style="width: 46%;">Description</th>
                <th style="width: 7%;">Qty</th>
                <th style="width: 7%;">Unit</th>
                <th style="width: 17%;">Unit Price<br/>(SGD)</th>
                <th style="width: 17%;">Amount (SGD)</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <!-- GST Notice & Total -->
          <table class="bottom-bar">
            <tr>
              <td class="gst-note-cell">Not GST-registered &ndash; no GST charged.</td>
              <td class="total-label-cell">TOTAL</td>
              <td class="total-value-cell">$${totalAmount}</td>
            </tr>
          </table>

          <!-- Terms & Conditions -->
          <div class="section-heading">TERMS &amp; CONDITIONS</div>
          <ol class="terms-ol">
            ${(quotation.notes || DEFAULT_QUOTATION_TERMS)
              .split('\n')
              .map(formatTermLineHtml)
              .filter(Boolean)
              .join('')}
          </ol>

          <!-- Signatures -->
          <div class="signatures-container">
            <div class="sig-block">
              ${renderCompanyStampHeading("For PowerQ Max Engineering Pte Ltd")}
              <div class="sig-space">
                ${renderCompanyStamp()}
              </div>
              <div class="sig-legend">This is a computer-generated document. No signature is required.</div>
            </div>
            <div class="sig-block">
              <div class="sig-title">Accepted by Customer</div>
              <div class="sig-space"></div>
              <div class="sig-line"></div>
              <div class="sig-legend">Name / Signature / Company Stamp / Date</div>
            </div>
          </div>
        </div>

        ${renderDocumentFooterHtml()}

        ${DOC_PRINT_SCRIPT}
      </body>
      </html>
    `;

    printDocumentHtml(printContent, "PowerQmax_Quotation");
  };

  // Open Edit Status Modal
  const openEditStatusModal = (q) => {
    setSelectedQuotation(q);
    setEditApprovalStatus((q.approvalStatus || "pending").toLowerCase());
    setEditRejectionReason(q.rejectionReason || "");
    setShowEditStatusModal(true);
  };

  // Save Edited Approval Status
  const handleSaveEditStatus = async (e) => {
    e.preventDefault();
    if (!selectedQuotation) return;
    try {
      const res = await axios.put(
        `${API_BASE_URL}/api/quotation/${selectedQuotation.id}/approval-status`,
        {
          approvalStatus: editApprovalStatus,
          approvedBy: approverName,
          rejectionReason:
            editApprovalStatus === "rejected"
              ? editRejectionReason.trim() || "Rejected by approver"
              : "",
        }
      );
      if (res.data?.success) {
        setSuccess(
          `✅ Quotation ${selectedQuotation.quotationNumber} status updated to ${editApprovalStatus}.`
        );
        setTimeout(() => setSuccess(""), 3500);
        setShowEditStatusModal(false);
        if (showDetailModal) setShowDetailModal(false);
        fetchQuotations();
      }
    } catch (err) {
      console.error("Edit approval status error:", err);
      const msg =
        err.response?.data?.error ||
        err.response?.data?.message ||
        (err.response ? `Request failed (${err.response.status})` : err.message) ||
        "Failed to update quotation status";
      setError(msg);
      setTimeout(() => setError(""), 5000);
    }
  };

  // Filtered quotations
  const filteredList = quotations.filter((q) => {
    const s = searchTerm.toLowerCase();
    const matchesSearch =
      (q.quotationNumber && q.quotationNumber.toLowerCase().includes(s)) ||
      (q.customerName && q.customerName.toLowerCase().includes(s)) ||
      (q.customerPhone && q.customerPhone.toLowerCase().includes(s));

    if (!matchesSearch) return false;

    const approvalStatus = (q.approvalStatus || "pending").toLowerCase();
    if (statusFilter === "all") return true;
    if (statusFilter === "pending") return approvalStatus === "pending";
    if (statusFilter === "approved") return approvalStatus === "approved";
    if (statusFilter === "rejected") return approvalStatus === "rejected";

    return true;
  });

  // KPI Calculations
  const pendingList = quotations.filter((q) => (q.approvalStatus || "pending").toLowerCase() === "pending");
  const approvedList = quotations.filter((q) => (q.approvalStatus || "").toLowerCase() === "approved");
  const rejectedList = quotations.filter((q) => (q.approvalStatus || "").toLowerCase() === "rejected");
  const pendingTotalValue = pendingList.reduce((sum, q) => sum + (parseFloat(q.total) || 0), 0);

  const styles = {
    container: {
      padding: "24px",
      backgroundColor: "#0f172a",
      minHeight: "100vh",
      fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      color: "#e2e8f0",
    },
    header: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "24px",
      flexWrap: "wrap",
      gap: "16px",
    },
    title: {
      fontSize: "24px",
      fontWeight: "700",
      color: "#ffffff",
      margin: 0,
      display: "flex",
      alignItems: "center",
      gap: "10px",
    },
    subtitle: {
      color: "#94a3b8",
      fontSize: "13px",
      marginTop: "4px",
    },
    kpiGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
      gap: "16px",
      marginBottom: "24px",
    },
    kpiCard: {
      backgroundColor: "#1e293b",
      borderRadius: "12px",
      padding: "18px 20px",
      border: "1px solid #334155",
      display: "flex",
      alignItems: "center",
      gap: "16px",
    },
    kpiIcon: (color) => ({
      fontSize: "24px",
      padding: "12px",
      borderRadius: "10px",
      backgroundColor: "rgba(255, 255, 255, 0.05)",
      color: color,
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    }),
    controlsRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: "14px",
      marginBottom: "20px",
      flexWrap: "wrap",
    },
    searchBox: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      backgroundColor: "#1e293b",
      padding: "8px 14px",
      borderRadius: "8px",
      border: "1px solid #334155",
      width: "320px",
      maxWidth: "100%",
    },
    searchInput: {
      background: "transparent",
      border: "none",
      color: "#ffffff",
      fontSize: "13px",
      outline: "none",
      width: "100%",
    },
    filterTabs: {
      display: "flex",
      gap: "6px",
    },
    filterTab: (active) => ({
      padding: "6px 14px",
      borderRadius: "8px",
      border: active ? "1px solid #3b82f6" : "1px solid #334155",
      backgroundColor: active ? "#2563eb" : "#1e293b",
      color: active ? "#ffffff" : "#94a3b8",
      cursor: "pointer",
      fontSize: "12px",
      fontWeight: "500",
      transition: "all 0.15s",
    }),
    card: {
      backgroundColor: "#1e293b",
      border: "1px solid #334155",
      borderRadius: "12px",
      overflow: "hidden",
      boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "left",
      fontSize: "13px",
    },
    th: {
      padding: "12px 14px",
      backgroundColor: "#111827",
      color: "#94a3b8",
      fontSize: "11px",
      fontWeight: "600",
      textTransform: "uppercase",
      borderBottom: "1px solid #334155",
    },
    td: {
      padding: "12px 14px",
      borderBottom: "1px solid #334155",
      color: "#e2e8f0",
    },
    badge: (status) => {
      const s = (status || "pending").toLowerCase();
      const isApproved = s === "approved";
      const isRejected = s === "rejected";
      return {
        padding: "3px 10px",
        borderRadius: "12px",
        fontSize: "11px",
        fontWeight: "600",
        textTransform: "capitalize",
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        backgroundColor: isApproved
          ? "rgba(16,185,129,0.15)"
          : isRejected
          ? "rgba(239,68,68,0.15)"
          : "rgba(245,158,11,0.15)",
        color: isApproved ? "#10b981" : isRejected ? "#ef4444" : "#f59e0b",
        border: `1px solid ${
          isApproved
            ? "rgba(16,185,129,0.3)"
            : isRejected
            ? "rgba(239,68,68,0.3)"
            : "rgba(245,158,11,0.3)"
        }`,
      };
    },
    btnAction: {
      padding: "6px 12px",
      borderRadius: "6px",
      fontSize: "12px",
      fontWeight: "600",
      cursor: "pointer",
      border: "none",
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
    },
    modalOverlay: {
      position: "fixed",
      inset: 0,
      backgroundColor: "rgba(0,0,0,0.75)",
      backdropFilter: "blur(4px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 9999,
      padding: "16px",
    },
    modalCard: {
      backgroundColor: "#1e293b",
      border: "1px solid #475569",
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
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>
            <FaClipboardCheck color="#3b82f6" /> Quotation Approval Module
          </h2>
          <p style={styles.subtitle}>
            Review customer quotations, approve terms & pricing, or reject with notes
          </p>
        </div>
        <button
          onClick={fetchQuotations}
          style={{
            ...styles.btnAction,
            backgroundColor: "#334155",
            color: "#ffffff",
            padding: "8px 14px",
          }}
          title="Refresh List"
        >
          <FaSyncAlt /> Refresh
        </button>
      </div>

      {/* Alerts */}
      {error && (
        <div
          style={{
            backgroundColor: "rgba(239,68,68,0.15)",
            border: "1px solid rgba(239,68,68,0.3)",
            color: "#f87171",
            padding: "12px 16px",
            borderRadius: "8px",
            marginBottom: "16px",
          }}
        >
          {error}
        </div>
      )}
      {success && (
        <div
          style={{
            backgroundColor: "rgba(16,185,129,0.15)",
            border: "1px solid rgba(16,185,129,0.3)",
            color: "#34d399",
            padding: "12px 16px",
            borderRadius: "8px",
            marginBottom: "16px",
          }}
        >
          {success}
        </div>
      )}

      {/* KPI Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiIcon("#f59e0b")}>
            <FaClock />
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>
              Pending Approvals
            </div>
            <div style={{ fontSize: "22px", fontWeight: "700", color: "#f59e0b" }}>
              {pendingList.length}
            </div>
            <div style={{ fontSize: "11px", color: "#94a3b8" }}>
              Value: {formatSGD(pendingTotalValue)}
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIcon("#10b981")}>
            <FaCheckCircle />
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>
              Approved Quotations
            </div>
            <div style={{ fontSize: "22px", fontWeight: "700", color: "#10b981" }}>
              {approvedList.length}
            </div>
            <div style={{ fontSize: "11px", color: "#10b981" }}>Ready for invoicing</div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIcon("#ef4444")}>
            <FaBan />
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>
              Rejected
            </div>
            <div style={{ fontSize: "22px", fontWeight: "700", color: "#ef4444" }}>
              {rejectedList.length}
            </div>
            <div style={{ fontSize: "11px", color: "#94a3b8" }}>Requires revision</div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIcon("#3b82f6")}>
            <FaClipboardCheck />
          </div>
          <div>
            <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>
              Total Quotations
            </div>
            <div style={{ fontSize: "22px", fontWeight: "700", color: "#ffffff" }}>
              {quotations.length}
            </div>
            <div style={{ fontSize: "11px", color: "#94a3b8" }}>All time records</div>
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div style={styles.controlsRow}>
        <div style={styles.searchBox}>
          <FaSearch color="#64748b" />
          <input
            type="text"
            placeholder="Search quotation #, customer, phone..."
            style={styles.searchInput}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={styles.filterTabs}>
          {[
            { id: "pending", label: `Pending (${pendingList.length})` },
            { id: "approved", label: `Approved (${approvedList.length})` },
            { id: "rejected", label: `Rejected (${rejectedList.length})` },
            { id: "all", label: "All Quotations" },
          ].map((tab) => (
            <button
              key={tab.id}
              style={styles.filterTab(statusFilter === tab.id)}
              onClick={() => setStatusFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quotations Table */}
      <div style={styles.card}>
        {loading ? (
          <div style={{ padding: "60px", textAlign: "center", color: "#94a3b8" }}>
            Loading quotations...
          </div>
        ) : filteredList.length > 0 ? (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Quotation #</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Date & Validity</th>
                <th style={styles.th}>Prepared By</th>
                <th style={styles.th}>Approval Status</th>
                <th style={styles.th}>Decision Info</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Total (SGD)</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Approval Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredList.map((q) => {
                const status = (q.approvalStatus || "pending").toLowerCase();
                const isPending = status === "pending";

                return (
                  <tr key={q.id}>
                    <td style={styles.td}>
                      <span style={{ fontWeight: "600", color: "#38bdf8" }}>
                        {q.quotationNumber}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <div style={{ fontWeight: "600", color: "#ffffff" }}>{q.customerName}</div>
                      {q.customerPhone && (
                        <div style={{ fontSize: "11px", color: "#94a3b8" }}>{q.customerPhone}</div>
                      )}
                    </td>
                    <td style={styles.td}>
                      <div>{formatDate(q.quotationDate)}</div>
                      <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                        Valid: {formatDate(q.validUntil)}
                      </div>
                    </td>
                    <td style={styles.td}>
                      <span style={{ color: "#cbd5e1" }}>{q.preparedBy || "Staff"}</span>
                    </td>
                    <td style={styles.td}>
                      <span style={styles.badge(q.approvalStatus)}>
                        {status === "approved" && <FaCheckCircle size={10} />}
                        {status === "rejected" && <FaTimesCircle size={10} />}
                        {status === "pending" && <FaClock size={10} />}
                        {q.approvalStatus || "Pending"}
                      </span>
                    </td>
                    <td style={styles.td}>
                      {q.approvedBy && (
                        <div style={{ fontSize: "12px", color: "#cbd5e1" }}>
                          By: <strong>{q.approvedBy}</strong>
                        </div>
                      )}
                      {q.rejectionReason && (
                        <div style={{ fontSize: "11px", color: "#f87171", maxWidth: "160px" }}>
                          Reason: {q.rejectionReason}
                        </div>
                      )}
                      {!q.approvedBy && !q.rejectionReason && (
                        <span style={{ color: "#64748b", fontSize: "12px" }}>Awaiting Review</span>
                      )}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                      {formatSGD(q.total)}
                    </td>
                    <td style={{ ...styles.td, textAlign: "right" }}>
                      <ActionGroup align="right">
                        <ActionBtn
                          variant="view"
                          onClick={() => handleViewDetails(q)}
                          title="View Details"
                        >
                          <Eye size={15} />
                        </ActionBtn>
                        <ActionBtn
                          variant="print"
                          onClick={() => handlePrintQuotation(q)}
                          title="Print Quotation"
                        >
                          <Printer size={15} />
                        </ActionBtn>

                        {isPending && (
                          <>
                            <ActionBtn
                              variant="approve"
                              onClick={() => handleApprove(q)}
                              title="Approve this quotation"
                            >
                              <CheckCircle size={15} />
                            </ActionBtn>
                            <ActionBtn
                              variant="reject"
                              onClick={() => openRejectModal(q)}
                              title="Reject this quotation"
                            >
                              <Ban size={15} />
                            </ActionBtn>
                          </>
                        )}

                        {status === "approved" && (
                          <ActionBtn
                            variant="invoice"
                            onClick={() => handleCreateInvoice(q)}
                            title="Create Invoice from this Quotation"
                          >
                            <FileText size={15} />
                          </ActionBtn>
                        )}
                        <ActionBtn
                          variant="edit"
                          onClick={() => openEditStatusModal(q)}
                          title="Edit Approval Status"
                        >
                          <Pencil size={15} />
                        </ActionBtn>
                        <ActionBtn
                          variant="delete"
                          onClick={() => handleDeleteQuotation(q)}
                          title="Delete Quotation"
                        >
                          <Trash2 size={15} />
                        </ActionBtn>
                      </ActionGroup>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div style={{ padding: "60px", textAlign: "center", color: "#94a3b8" }}>
            No quotations found for this filter.
          </div>
        )}
      </div>

      {/* Edit Status Modal */}
      {showEditStatusModal && selectedQuotation && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "460px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "16px", color: "#60a5fa", display: "flex", alignItems: "center", gap: "8px" }}>
                <FaEdit /> Edit Status: {selectedQuotation.quotationNumber}
              </h3>
              <button
                onClick={() => setShowEditStatusModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveEditStatus}>
              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#cbd5e1", marginBottom: "6px" }}>
                  Approval Status
                </label>
                <select
                  value={editApprovalStatus}
                  onChange={(e) => setEditApprovalStatus(e.target.value)}
                  style={{
                    width: "100%",
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    color: "#ffffff",
                    fontSize: "13px",
                    boxSizing: "border-box",
                  }}
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {editApprovalStatus !== "pending" && (
                <div style={{ marginBottom: "14px" }}>
                  <label style={{ display: "block", fontSize: "12px", color: "#cbd5e1", marginBottom: "6px" }}>
                    Approver Name
                  </label>
                  <input
                    type="text"
                    value={approverName}
                    onChange={(e) => setApproverName(e.target.value)}
                    style={{
                      width: "100%",
                      backgroundColor: "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: "8px",
                      padding: "8px 12px",
                      color: "#ffffff",
                      fontSize: "13px",
                      boxSizing: "border-box",
                    }}
                  />
                </div>
              )}

              {editApprovalStatus === "rejected" && (
                <div style={{ marginBottom: "16px" }}>
                  <label style={{ display: "block", fontSize: "12px", color: "#cbd5e1", marginBottom: "6px" }}>
                    Reason for Rejection *
                  </label>
                  <textarea
                    required
                    placeholder="Enter rejection reason..."
                    value={editRejectionReason}
                    onChange={(e) => setEditRejectionReason(e.target.value)}
                    style={{
                      width: "100%",
                      minHeight: "80px",
                      backgroundColor: "#0f172a",
                      border: "1px solid #334155",
                      borderRadius: "8px",
                      padding: "8px 12px",
                      color: "#ffffff",
                      fontSize: "13px",
                      boxSizing: "border-box",
                      resize: "vertical",
                    }}
                  />
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "16px" }}>
                <button
                  type="button"
                  onClick={() => setShowEditStatusModal(false)}
                  style={{
                    backgroundColor: "#334155",
                    color: "#e2e8f0",
                    border: "none",
                    borderRadius: "8px",
                    padding: "8px 16px",
                    cursor: "pointer",
                    fontSize: "13px",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    backgroundColor: "#2563eb",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: "8px",
                    padding: "8px 16px",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  Save Status
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {showRejectModal && selectedQuotation && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "480px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "16px", color: "#f87171", display: "flex", alignItems: "center", gap: "8px" }}>
                <FaBan /> Reject Quotation: {selectedQuotation.quotationNumber}
              </h3>
              <button
                onClick={() => setShowRejectModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleConfirmReject}>
              <div style={{ marginBottom: "14px" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#cbd5e1", marginBottom: "6px" }}>
                  Approver Name
                </label>
                <input
                  type="text"
                  style={{
                    width: "100%",
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    color: "#ffffff",
                    fontSize: "13px",
                    boxSizing: "border-box",
                  }}
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                />
              </div>

              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#cbd5e1", marginBottom: "6px" }}>
                  Reason for Rejection *
                </label>
                <textarea
                  required
                  placeholder="e.g. Price too low, customer requested revision, scope changed..."
                  style={{
                    width: "100%",
                    minHeight: "80px",
                    backgroundColor: "#0f172a",
                    border: "1px solid #334155",
                    borderRadius: "8px",
                    padding: "8px 12px",
                    color: "#ffffff",
                    fontSize: "13px",
                    boxSizing: "border-box",
                    resize: "vertical",
                  }}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
                <button
                  type="button"
                  onClick={() => setShowRejectModal(false)}
                  style={{
                    backgroundColor: "#334155",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 16px",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontSize: "13px",
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    backgroundColor: "#dc2626",
                    color: "#ffffff",
                    border: "none",
                    padding: "8px 18px",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quotation Details Modal */}
      {showDetailModal && selectedQuotation && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "17px", color: "#ffffff", display: "flex", alignItems: "center", gap: "8px" }}>
                <FaClipboardCheck color="#3b82f6" /> Quotation: {selectedQuotation.quotationNumber}
              </h3>
              <button
                onClick={() => setShowDetailModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            {/* Meta summary */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", backgroundColor: "#0f172a", padding: "14px", borderRadius: "10px", border: "1px solid #334155", marginBottom: "16px", fontSize: "12px" }}>
              <div>
                <div><strong style={{ color: "#94a3b8" }}>Customer:</strong> {selectedQuotation.customerName}</div>
                {selectedQuotation.attn && <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Attn:</strong> {selectedQuotation.attn}</div>}
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Phone:</strong> {selectedQuotation.customerPhone}</div>
                {selectedQuotation.customerEmail && <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Email:</strong> {selectedQuotation.customerEmail}</div>}
              </div>
              <div>
                <div><strong style={{ color: "#94a3b8" }}>Date:</strong> {formatDate(selectedQuotation.quotationDate)}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Valid Until:</strong> {formatDate(selectedQuotation.validUntil)}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Prepared By:</strong> {selectedQuotation.preparedBy || "Staff"}</div>
                <div style={{ marginTop: "4px" }}>
                  <strong style={{ color: "#94a3b8" }}>Approval Status:</strong>{" "}
                  <span style={styles.badge(selectedQuotation.approvalStatus)}>
                    {selectedQuotation.approvalStatus || "Pending"}
                  </span>
                </div>
              </div>
            </div>

            {/* Items Table */}
            <div style={{ border: "1px solid #334155", borderRadius: "8px", overflow: "hidden", marginBottom: "16px" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Item Description</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Qty</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Sell Price (SGD)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedQuotation.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td style={styles.td}>
                        <div style={{ fontWeight: "600", color: "#ffffff" }}>
                          {it.productName || it.name || "Item"}
                        </div>
                        {it.productModel && (
                          <div style={{ fontSize: "11px", color: "#94a3b8" }}>{it.productModel}</div>
                        )}
                      </td>
                      <td style={{ ...styles.td, textAlign: "center" }}>
                        {it.quantity} {it.unit || "nos"}
                      </td>
                      <td style={{ ...styles.td, textAlign: "right" }}>
                        {formatSGD(it.price)}
                      </td>
                      <td style={{ ...styles.td, textAlign: "right", fontWeight: "600" }}>
                        {formatSGD(it.total || it.price * it.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Summary */}
            <div style={{ backgroundColor: "#0f172a", padding: "14px", borderRadius: "8px", border: "1px solid #334155", fontSize: "13px", marginBottom: "18px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: "#94a3b8" }}>
                <span>Subtotal:</span>
                <span>{formatSGD(selectedQuotation.subtotal)}</span>
              </div>
              {selectedQuotation.discount > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: "#f87171" }}>
                  <span>Discount ({selectedQuotation.discountType === "percentage" ? `${selectedQuotation.discountRate}%` : "Fixed"}):</span>
                  <span>-{formatSGD(selectedQuotation.discount)}</span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "8px", borderTop: "1px solid #334155", fontSize: "16px", fontWeight: "700", color: "#38bdf8" }}>
                <span>Total Amount:</span>
                <span>{formatSGD(selectedQuotation.total)}</span>
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                {selectedQuotation.rejectionReason && (
                  <span style={{ fontSize: "12px", color: "#f87171" }}>
                    Rejected reason: {selectedQuotation.rejectionReason}
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: "10px" }}>
                {(selectedQuotation.approvalStatus || "pending").toLowerCase() === "pending" && (
                  <>
                    <button
                      style={{ ...styles.btnAction, backgroundColor: "#10b981", color: "#fff", padding: "8px 16px" }}
                      onClick={() => handleApprove(selectedQuotation)}
                    >
                      <FaCheckCircle /> Approve
                    </button>
                    <button
                      style={{ ...styles.btnAction, backgroundColor: "#dc2626", color: "#fff", padding: "8px 16px" }}
                      onClick={() => openRejectModal(selectedQuotation)}
                    >
                      <FaBan /> Reject
                    </button>
                  </>
                )}
                {(selectedQuotation.approvalStatus || "").toLowerCase() === "approved" && (
                  <button
                    style={{ ...styles.btnAction, backgroundColor: "#7c3aed", color: "#fff", padding: "8px 16px" }}
                    onClick={() => handleCreateInvoice(selectedQuotation)}
                  >
                    <FaFileInvoiceDollar /> Create Invoice
                  </button>
                )}
                <button
                  style={{ ...styles.btnAction, backgroundColor: "#0284c7", color: "#fff", padding: "8px 16px" }}
                  onClick={() => handlePrintQuotation(selectedQuotation)}
                >
                  <FaPrint /> Print
                </button>
                <button
                  style={{ ...styles.btnAction, backgroundColor: "#2563eb", color: "#fff", padding: "8px 16px" }}
                  onClick={() => openEditStatusModal(selectedQuotation)}
                >
                  <FaEdit /> Edit Status
                </button>
                <button
                  style={{ ...styles.btnAction, backgroundColor: "#dc2626", color: "#fff", padding: "8px 16px" }}
                  onClick={() => handleDeleteQuotation(selectedQuotation)}
                >
                  <FaTrashAlt /> Delete
                </button>
                <button
                  style={{ ...styles.btnAction, backgroundColor: "#334155", color: "#fff", padding: "8px 16px" }}
                  onClick={() => setShowDetailModal(false)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default QuotationApproval;
