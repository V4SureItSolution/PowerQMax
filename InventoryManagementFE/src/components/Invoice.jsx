import React, { useState, useEffect, useRef } from "react";
import axios from "axios";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";
import { Eye, Pencil, Printer, Trash2, FilePlus, CheckCircle, Receipt, Plus, RefreshCw, Clock, Wallet, Info } from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { SgPhoneInput, isValidSgPhone } from "../utils/sgPhone";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../utils/sessionDraft";
import TermsConditionsEditor, { formatTermLineHtml } from "./TermsConditionsEditor";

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

const DEFAULT_INVOICE_TERMS = `1. Payment due: Payment is due upon completion of works, or by the due date stated on this invoice.
2. Payment method: By bank transfer or PayNow (UEN: 202649167W) only, quoting the invoice number as reference. Cheques are not accepted. Bank charges are borne by the payer.
3. Ownership: Goods supplied and works performed remain the property of PowerQ Max Engineering Pte Ltd until payment is received in full.
4. Discrepancies: Any discrepancy must be notified in writing within 7 days of the invoice date, failing which the invoice is deemed accepted.
5. Late payment: Overdue amounts may incur a late payment charge and collection costs, and PowerQ Max may suspend further works until payment is made.`;

const InvoicePage = ({ paidOnly = false }) => {
  // Create axios instance with credentials
  const api = axios.create({
    baseURL: `${process.env.REACT_APP_API_URL || 'http://127.0.0.1:5000'}/api`,
    withCredentials: true,
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json'
    },
    timeout: 10000
  });

  // Add request interceptor for debugging
  api.interceptors.request.use(request => {
    console.log('Starting Request:', request.method.toUpperCase(), request.url);
    return request;
  });

  // Add response interceptor for error handling
  api.interceptors.response.use(
    response => {
      console.log('Response:', response.status);
      return response;
    },
    error => {
      console.log('Response Error:', error.message);
      if (error.response) {
        if (error.response.status === 401) {
          setIsAuthenticated(false);
          setError('Session expired. Please login again.');
          setTimeout(() => {
            window.location.href = '/login';
          }, 2000);
        }
      }
      return Promise.reject(error);
    }
  );

  // Company details
  const companyDetails = {
    name: "POWERQ MAX ENGINEERING PTE LTD",
    services: "Electrical • BMS • ELV & Security • Fire Alarm • Renovation • IT",
    uen: "202649167W",
    address: "10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787",
    phone: "+65 9860 4001",
    email: "powerqmaxengineering@gmail.com"
  };

  // State for invoices list
  const [invoices, setInvoices] = useState([]);
  const [filteredInvoices, setFilteredInvoices] = useState([]);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [pagination, setPagination] = useState({
    page: 1,
    per_page: 10,
    total: 0,
    pages: 1
  });
  const [viewingInvoice, setViewingInvoice] = useState(null);
  const [showViewModal, setShowViewModal] = useState(false);
  const [dashboardStats, setDashboardStats] = useState(null);

  // Search and filter states
  const [searchTerm, setSearchTerm] = useState('');
  const [dateRange, setDateRange] = useState({
    start: '',
    end: ''
  });
  const [filterStatus, setFilterStatus] = useState('all'); // all, paid, unpaid, partial
  const [sortBy, setSortBy] = useState('newest'); // newest, oldest, highest, lowest

  // Modal state (with sessionStorage draft restore)
  const [initialDraft] = useState(() => loadSessionDraft("invoice"));
  const [showModal, setShowModal] = useState(() => Boolean(initialDraft?.showModal));
  const [modalStep, setModalStep] = useState(() => initialDraft?.modalStep ?? 1);

  // Form data
  const [customer, setCustomer] = useState(() => initialDraft?.customer || { name: "", phone: "", email: "", address: "", gstin: "", attn: "" });
  const [yourPoNo, setYourPoNo] = useState(() => initialDraft?.yourPoNo || "");
  const [ourDoNo, setOurDoNo] = useState(() => initialDraft?.ourDoNo || "");
  const [accountName, setAccountName] = useState(() => initialDraft?.accountName || "PowerQ Max Engineering Pte Ltd");
  const [paynowUen, setPaynowUen] = useState(() => initialDraft?.paynowUen || "202649167W");
  const [bankName, setBankName] = useState(() => initialDraft?.bankName || "Oversea-Chinese Banking Corporation Limited (OCBC)");
  const [accountNo, setAccountNo] = useState(() => initialDraft?.accountNo || "702-421991-001");
  const [bankCode, setBankCode] = useState(() => initialDraft?.bankCode || "7339");
  const [branchCode, setBranchCode] = useState(() => initialDraft?.branchCode || "702");
  const [swiftCode, setSwiftCode] = useState(() => initialDraft?.swiftCode || "OCBCSGSG");
  const [bankAddress, setBankAddress] = useState(() => initialDraft?.bankAddress || "OCBC Bank\n65 Chulia Street,\nOCBC Centre,\nSingapore 049513");
  const [intermediaryBank, setIntermediaryBank] = useState(() => initialDraft?.intermediaryBank || "Intermediary Bank JP Morgan Chase Bank, New York, USA (for Telegraphic Transfer in USD)");
  const [intermediarySwiftCode, setIntermediarySwiftCode] = useState(() => initialDraft?.intermediarySwiftCode || "CHASUS33");
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState([]);
  const [items, setItems] = useState(() => Array.isArray(initialDraft?.items) ? initialDraft.items : []);
  const [manualItem, setManualItem] = useState(() => initialDraft?.manualItem || {
    name: "",
    price: "",
    quantity: 1,
    unit: "nos",
    gst: 0
  });
  const [discount, setDiscount] = useState(() => initialDraft?.discount ?? 0);
  const [discountType, setDiscountType] = useState(() => initialDraft?.discountType || "fixed");
  const [loading, setLoading] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [invoiceDate, setInvoiceDate] = useState(() => initialDraft?.invoiceDate || new Date().toISOString().split('T')[0]);
  const [dueDate, setDueDate] = useState(() => initialDraft?.dueDate || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
  const [notes, setNotes] = useState(() => initialDraft?.notes ?? DEFAULT_INVOICE_TERMS);
  const [customerErrors, setCustomerErrors] = useState({});
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [savedInvoice, setSavedInvoice] = useState(null);

  // Payment details
  const [paymentMethod, setPaymentMethod] = useState(() => initialDraft?.paymentMethod || 'cash');
  const [paymentStatus, setPaymentStatus] = useState(() => initialDraft?.paymentStatus || 'unpaid');
  const [isInterState, setIsInterState] = useState(() => Boolean(initialDraft?.isInterState));
  const [editingInvoiceId, setEditingInvoiceId] = useState(() => initialDraft?.editingInvoiceId ?? null);
  const [globalGstRate, setGlobalGstRate] = useState(9);
  const [globalGstRegistered, setGlobalGstRegistered] = useState(true);
  const [applyGst, setApplyGst] = useState(() => initialDraft?.applyGst ?? true);

  // Refs
  const searchRef = useRef(null);
  const modalRef = useRef(null);
  const viewModalRef = useRef(null);

  // Approved Quotations state
  const [approvedQuotations, setApprovedQuotations] = useState([]);
  const [approvedQuotationsLoading, setApprovedQuotationsLoading] = useState(false);
  const [showApprovedSection, setShowApprovedSection] = useState(true);

  // Fetch approved quotations (excluding ones already converted to an invoice)
  const fetchApprovedQuotations = async () => {
    setApprovedQuotationsLoading(true);
    try {
      const [quotRes, invRes] = await Promise.all([
        api.get('/quotation?per_page=1000'),
        api.get('/invoice?per_page=1000'),
      ]);
      const all = quotRes.data?.items || [];
      const allInvoices = invRes.data?.items || [];
      const convertedQuoteNumbers = new Set(
        allInvoices
          .filter((inv) => (inv.status || '').toLowerCase() !== 'cancelled')
          .map((inv) => (inv.yourPoNo || inv.your_po_no || '').trim().toLowerCase())
          .filter(Boolean)
      );
      const approved = all.filter((q) => {
        const isApproved =
          (q.approvalStatus || q.approval_status || '').toLowerCase() === 'approved';
        const qNum = (q.quotationNumber || q.quotation_number || '').trim().toLowerCase();
        return isApproved && (!qNum || !convertedQuoteNumbers.has(qNum));
      });
      setApprovedQuotations(approved);
    } catch (err) {
      console.error('Error fetching approved quotations:', err);
    } finally {
      setApprovedQuotationsLoading(false);
    }
  };

  // Convert approved quotation to invoice (pre-fill modal)
  const handleConvertQuotationToInvoice = (q) => {
    resetForm();
    setCustomer({
      name: q.customerName || q.customer_name || '',
      phone: q.customerPhone || q.customer_phone || '',
      email: q.customerEmail || q.customer_email || '',
      address: q.customerAddress || q.customer_address || '',
      gstin: q.customerGstin || q.customer_gstin || '',
      attn: q.attn || '',
    });
    setYourPoNo(q.quotationNumber || q.quotation_number || '');
    setNotes(DEFAULT_INVOICE_TERMS);
    const shouldApplyGst = globalGstRegistered;
    setApplyGst(shouldApplyGst);
    setManualItem({ name: "", price: "", quantity: 1, unit: "nos", gst: shouldApplyGst ? globalGstRate : 0 });
    const loadedItems = (q.items || []).map((it, idx) => {
      const itRate = parseFloat(it.gst || it.gst_rate) || 0;
      return {
        id: idx,
        productId: it.productId || it.product_id || null,
        name: it.productName || it.product_name || it.name || '',
        price: parseFloat(it.price) || 0,
        quantity: parseInt(it.quantity) || 1,
        unit: it.unit || 'nos',
        gst: itRate > 0 ? itRate : (shouldApplyGst ? globalGstRate : 0),
        total: (parseFloat(it.price) || 0) * (parseInt(it.quantity) || 1),
      };
    });
    setItems(loadedItems);
    setModalStep(1);
    setShowModal(true);
  };

  useEffect(() => {
    api.get('/gst/rate')
      .then((res) => {
        const rate = res.data?.gstRate !== undefined ? parseFloat(res.data.gstRate) : 9;
        const reg = res.data?.gstRegistered !== undefined ? Boolean(res.data.gstRegistered) : true;
        const cleanRate = isNaN(rate) ? 9 : rate;
        setGlobalGstRate(cleanRate);
        setGlobalGstRegistered(reg);
        setApplyGst(reg);
        setManualItem((prev) => ({ ...prev, gst: reg ? cleanRate : 0 }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetchApprovedQuotations();
    }
  }, [isAuthenticated]);

  // Helper function to safely format date
  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    try {
      const date = new Date(dateString);
      if (isNaN(date.getTime())) return 'Invalid Date';
      return date.toLocaleDateString('en-SG');
    } catch (error) {
      return 'Invalid Date';
    }
  };

  // Helper function to safely parse number
  const safeNumber = (value, defaultValue = 0) => {
    if (value === null || value === undefined) return defaultValue;
    const num = Number(value);
    return isNaN(num) ? defaultValue : num;
  };

  // Check authentication on mount
  useEffect(() => {
    const user = localStorage.getItem('user');
    if (!user) {
      setIsAuthenticated(false);
      setError('Please login first');
      setTimeout(() => {
        window.location.href = '/login';
      }, 2000);
    } else {
      testBackendConnection();
    }
  }, []);

  // Persist unsaved invoice draft across module switches
  useEffect(() => {
    if (showModal) {
      saveSessionDraft("invoice", {
        showModal: true,
        editingInvoiceId,
        modalStep,
        customer,
        yourPoNo,
        ourDoNo,
        accountName,
        paynowUen,
        bankName,
        accountNo,
        bankCode,
        branchCode,
        swiftCode,
        bankAddress,
        intermediaryBank,
        intermediarySwiftCode,
        items,
        manualItem,
        discount,
        discountType,
        invoiceDate,
        dueDate,
        notes,
        paymentMethod,
        paymentStatus,
        isInterState,
        applyGst,
      });
    } else {
      clearSessionDraft("invoice");
    }
  }, [
    showModal, editingInvoiceId, modalStep, customer, yourPoNo, ourDoNo,
    accountName, paynowUen, bankName, accountNo, bankCode, branchCode, swiftCode,
    bankAddress, intermediaryBank, intermediarySwiftCode, items, manualItem,
    discount, discountType, invoiceDate, dueDate, notes, paymentMethod,
    paymentStatus, isInterState, applyGst,
  ]);

  // Fetch invoices when page changes
  useEffect(() => {
    if (isAuthenticated) {
      fetchInvoices();
    }
  }, [pagination.page]);

  // Apply filters
  useEffect(() => {
    if (invoices.length > 0) {
      applyFilters();
    }
  }, [invoices, searchTerm, dateRange, filterStatus, sortBy]);

  // Handle click outside to close modal
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (modalRef.current && !modalRef.current.contains(event.target)) {
        if (items.length > 0 || customer.name || customer.phone) {
          if (window.confirm("Are you sure you want to close? Your progress will be lost.")) {
            resetForm();
            setShowModal(false);
          }
        } else {
          setShowModal(false);
          resetForm();
        }
      }

      if (viewModalRef.current && !viewModalRef.current.contains(event.target) && showViewModal) {
        setShowViewModal(false);
        setViewingInvoice(null);
      }
    };

    if (showModal || showViewModal) {
      document.addEventListener("mousedown", handleClickOutside);
    }
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showModal, showViewModal, items, customer]);

  // Handle click outside to close dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setProducts([]);
        setSearchError("");
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // SEARCH PRODUCT with debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      if (search.length >= 2) {
        fetchProducts();
      } else {
        setProducts([]);
        setSearchError("");
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  // Test backend connection
  const testBackendConnection = async () => {
    try {
      console.log('Testing backend connection...');
      const response = await api.get('/invoice?page=1&per_page=1');
      console.log('Backend connection successful:', response.data);
      fetchInvoices();
      fetchDashboardStats();
    } catch (err) {
      console.error('Backend connection failed:', err);
      setError('Cannot connect to backend server. Please make sure it\'s running on port 5000.');
    }
  };

  // Fetch invoices from backend
  const fetchInvoices = async () => {
    if (!isAuthenticated) return;

    setInvoicesLoading(true);
    setError('');

    try {
      const url = `/invoice?page=${pagination.page}&per_page=${pagination.per_page}${paidOnly ? '&payment_status=paid' : ''}`;
      const response = await api.get(url);

      if (response.data && response.data.success) {
        setInvoices(response.data.items || []);
        setFilteredInvoices(response.data.items || []);
        setPagination({
          page: response.data.page || 1,
          per_page: response.data.per_page || 10,
          total: response.data.total || 0,
          pages: response.data.pages || 1
        });
      } else {
        setError(response.data?.error || 'Failed to load invoices');
      }
    } catch (err) {
      console.error('Error fetching invoices:', err);
      setError(err.response?.data?.error || err.message || 'Failed to load invoices');
    } finally {
      setInvoicesLoading(false);
    }
  };

  // Apply filters to invoices
  const applyFilters = () => {
    let filtered = [...invoices];

    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase().trim();
      filtered = filtered.filter(inv =>
        (inv.invoice_number?.toLowerCase().includes(term)) ||
        (inv.customer_name?.toLowerCase().includes(term)) ||
        (inv.customer_phone?.toLowerCase().includes(term)) ||
        (inv.customer_email?.toLowerCase().includes(term))
      );
    }

    // Date range filter
    if (dateRange.start && dateRange.end) {
      const start = new Date(dateRange.start);
      start.setHours(0, 0, 0, 0);
      const end = new Date(dateRange.end);
      end.setHours(23, 59, 59, 999);

      filtered = filtered.filter(inv => {
        const invDate = new Date(inv.invoice_date);
        return invDate >= start && invDate <= end;
      });
    }

    // Status filter
    if (paidOnly) {
      filtered = filtered.filter(inv =>
        (inv.payment_status || inv.paymentStatus || '').toLowerCase() === 'paid'
      );
    } else if (filterStatus !== 'all') {
      filtered = filtered.filter(inv =>
        (inv.payment_status || inv.paymentStatus) === filterStatus
      );
    }

    // Sorting
    filtered.sort((a, b) => {
      switch (sortBy) {
        case 'newest':
          return new Date(b.invoice_date) - new Date(a.invoice_date);
        case 'oldest':
          return new Date(a.invoice_date) - new Date(b.invoice_date);
        case 'highest':
          return (b.total || 0) - (a.total || 0);
        case 'lowest':
          return (a.total || 0) - (b.total || 0);
        default:
          return 0;
      }
    });

    setFilteredInvoices(filtered);
  };

  // Reset filters
  const resetFilters = () => {
    setSearchTerm('');
    setDateRange({ start: '', end: '' });
    setFilterStatus('all');
    setSortBy('newest');
    setFilteredInvoices(invoices);
  };

  // Fetch dashboard stats
  const fetchDashboardStats = async () => {
    try {
      const response = await api.get('/invoice/stats/dashboard');
      if (response.data && response.data.success) {
        setDashboardStats(response.data.stats);
      }
    } catch (err) {
      console.error('Error fetching dashboard stats:', err);
    }
  };

  const fetchProducts = async () => {
    if (!isAuthenticated) return;

    setSearchLoading(true);
    setSearchError("");

    try {
      const response = await api.get(`/billing/search-products?q=${encodeURIComponent(search)}`);

      if (Array.isArray(response.data)) {
        setProducts(response.data);
        if (response.data.length === 0) {
          setSearchError("No products found matching your search");
        }
      } else if (response.data.items && Array.isArray(response.data.items)) {
        setProducts(response.data.items);
        if (response.data.items.length === 0) {
          setSearchError("No products found matching your search");
        }
      } else {
        setSearchError("Received unexpected data format from server");
        setProducts([]);
      }
    } catch (err) {
      console.error('Search error:', err);
      setSearchError('Failed to search products');
      setProducts([]);
    } finally {
      setSearchLoading(false);
    }
  };

  // Fetch single invoice details
  const fetchInvoiceDetails = async (id) => {
    try {
      const response = await api.get(`/invoice/${id}`);
      if (response.data && response.data.success) {
        setViewingInvoice(response.data.invoice);
        setShowViewModal(true);
      }
    } catch (err) {
      console.error('Error fetching invoice details:', err);
      setError('Failed to load invoice details');
      setTimeout(() => setError(''), 3000);
    }
  };

  // Update payment status
  const updatePaymentStatus = async (id, status, method = null) => {
    try {
      const response = await api.patch(`/invoice/${id}/payment`, {
        paymentStatus: status,
        paymentMethod: method
      });

      if (response.data && response.data.success) {
        setSuccess('Payment status updated successfully');
        fetchInvoices();
        fetchDashboardStats();
        if (viewingInvoice) {
          fetchInvoiceDetails(id);
        }
        setTimeout(() => setSuccess(''), 3000);
      }
    } catch (err) {
      console.error('Error updating payment status:', err);
      setError('Failed to update payment status');
      setTimeout(() => setError(''), 3000);
    }
  };

  // Delete invoice
  const handleDeleteInvoice = async (id, invoiceNumber) => {
    const confirmMsg = invoiceNumber
      ? `Are you sure you want to delete invoice "${invoiceNumber}"? This action cannot be undone.`
      : "Are you sure you want to delete this invoice? This action cannot be undone.";

    if (!window.confirm(confirmMsg)) return;

    try {
      const response = await api.delete(`/invoice/${id}`);
      if (response.data && response.data.success) {
        setSuccess(`Invoice ${invoiceNumber || ''} deleted successfully`);
        setTimeout(() => setSuccess(''), 3000);
        if (showViewModal && viewingInvoice?.id === id) {
          setShowViewModal(false);
          setViewingInvoice(null);
        }
        fetchInvoices();
        fetchDashboardStats();
      } else {
        setError(response.data?.error || 'Failed to delete invoice');
        setTimeout(() => setError(''), 4000);
      }
    } catch (err) {
      console.error('Error deleting invoice:', err);
      setError(err.response?.data?.error || 'Failed to delete invoice');
      setTimeout(() => setError(''), 4000);
    }
  };

  // Validate customer form
  const validateCustomerForm = () => {
    const errors = {};
    if (!customer.name.trim()) errors.name = "Customer name is required";
    if (!customer.phone.trim()) errors.phone = "Tel is required";
    else if (!isValidSgPhone(customer.phone, { required: true })) errors.phone = "Tel must be 8 digits (+65)";

    if (customer.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email)) {
      errors.email = "Invalid email format";
    }

    setCustomerErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Handle next step
  const handleNextStep = () => {
    if (modalStep === 1 && validateCustomerForm()) {
      setModalStep(2);
    } else if (modalStep === 2 && items.length > 0) {
      setModalStep(3);
    }
  };

  // Handle back step
  const handleBackStep = () => {
    setModalStep(modalStep - 1);
  };

  // Reset form
  const resetForm = () => {
    setCustomer({ name: "", phone: "", email: "", address: "", gstin: "", attn: "" });
    setYourPoNo("");
    setOurDoNo("");
    setAccountName("PowerQ Max Engineering Pte Ltd");
    setPaynowUen("202649167W");
    setBankName("Oversea-Chinese Banking Corporation Limited (OCBC)");
    setAccountNo("702-421991-001");
    setBankCode("7339");
    setBranchCode("702");
    setSwiftCode("OCBCSGSG");
    setBankAddress("OCBC Bank\n65 Chulia Street,\nOCBC Centre,\nSingapore 049513");
    setIntermediaryBank("Intermediary Bank JP Morgan Chase Bank, New York, USA (for Telegraphic Transfer in USD)");
    setIntermediarySwiftCode("CHASUS33");
    setItems([]);
    setApplyGst(globalGstRegistered);
    setManualItem({ name: "", price: "", quantity: 1, unit: "nos", gst: globalGstRegistered ? globalGstRate : 0 });
    setDiscount(0);
    setDiscountType("fixed");
    setNotes(DEFAULT_INVOICE_TERMS);
    setInvoiceDate(new Date().toISOString().split('T')[0]);
    setDueDate(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]);
    setPaymentMethod('cash');
    setPaymentStatus('unpaid');
    setIsInterState(false);
    setModalStep(1);
    setCustomerErrors({});
    setSearch("");
    setProducts([]);
    setSearchError("");
    setError('');
    setSuccess('');
    setSavedInvoice(null);
    setEditingInvoiceId(null);
  };

  // EDIT INVOICE HANDLER
  const handleEditInvoice = async (invoice) => {
    setEditingInvoiceId(invoice.id);
    setError("");
    setSuccess("");

    let inv = invoice;
    try {
      const res = await api.get(`/invoice/${invoice.id}`);
      if (res.data?.invoice) {
        inv = res.data.invoice;
      }
    } catch (e) {
      console.warn("Could not fetch detailed invoice, using table data", e);
    }

    setCustomer({
      name: inv.customerName || inv.customer_name || "",
      phone: inv.customerPhone || inv.customer_phone || "",
      email: inv.customerEmail || inv.customer_email || "",
      address: inv.customerAddress || inv.customer_address || "",
      gstin: inv.customerGstin || inv.customer_gstin || "",
      attn: inv.attn || "",
    });

    setYourPoNo(inv.yourPoNo || inv.your_po_no || "");
    setOurDoNo(inv.ourDoNo || inv.our_do_no || "");
    setAccountName(inv.accountName || inv.account_name || "PowerQ Max Engineering Pte Ltd");
    setPaynowUen(inv.paynowUen || inv.paynow_uen || "202649167W");
    setBankName(inv.bankName || inv.bank_name || "Oversea-Chinese Banking Corporation Limited (OCBC)");
    setAccountNo(inv.accountNo || inv.account_no || "702-421991-001");
    setBankCode(inv.bankCode || inv.bank_code || "7339");
    setBranchCode(inv.branchCode || inv.branch_code || "702");
    setSwiftCode(inv.swiftCode || inv.swift_code || "OCBCSGSG");
    setBankAddress(inv.bankAddress || inv.bank_address || "OCBC Bank\n65 Chulia Street,\nOCBC Centre,\nSingapore 049513");
    setIntermediaryBank(inv.intermediaryBank || inv.intermediary_bank || "Intermediary Bank JP Morgan Chase Bank, New York, USA (for Telegraphic Transfer in USD)");
    setIntermediarySwiftCode(inv.intermediarySwiftCode || inv.intermediary_swift_code || "CHASUS33");

    const formatDateYMD = (val) => {
      if (!val) return "";
      try {
        const d = new Date(val);
        return isNaN(d.getTime()) ? val : d.toISOString().split("T")[0];
      } catch {
        return val;
      }
    };

    setInvoiceDate(formatDateYMD(inv.invoiceDate || inv.invoice_date) || new Date().toISOString().split("T")[0]);
    setDueDate(formatDateYMD(inv.dueDate || inv.due_date) || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]);
    setPaymentMethod(inv.paymentMethod || inv.payment_method || "cash");
    setPaymentStatus(inv.paymentStatus || inv.payment_status || "unpaid");
    setIsInterState(safeNumber(inv.igstTotal || inv.igst_total) > 0);
    setDiscount(inv.discountRate !== undefined ? inv.discountRate : (inv.discount || 0));
    setDiscountType(inv.discountType || inv.discount_type || "fixed");
    setNotes(inv.notes || DEFAULT_INVOICE_TERMS);

    const loadedItems = (inv.items || []).map((it, idx) => ({
      id: it.id || idx,
      productId: it.productId || it.product_id || null,
      name: it.productName || it.product_name || it.name || "",
      model: it.productModel || it.product_model || it.model || "",
      price: parseFloat(it.price) || 0,
      quantity: parseInt(it.quantity) || 1,
      unit: it.unit || "nos",
      gst: parseFloat(it.gst !== undefined ? it.gst : it.gst_rate) || 0,
      total: (parseFloat(it.price) || 0) * (parseInt(it.quantity) || 1),
    }));

    const hasGst =
      loadedItems.some((it) => (it.gst || 0) > 0) ||
      safeNumber(inv.cgstTotal || inv.cgst_total) +
        safeNumber(inv.sgstTotal || inv.sgst_total) +
        safeNumber(inv.igstTotal || inv.igst_total) >
        0;
    setApplyGst(hasGst);
    setManualItem({ name: "", price: "", quantity: 1, unit: "nos", gst: hasGst ? globalGstRate : 0 });
    setItems(loadedItems);
    setModalStep(1);
    setShowViewModal(false);
    setShowModal(true);
  };

  // ADD MANUAL ITEM
  const addManualItem = () => {
    if (!manualItem.name.trim()) {
      setError("Please enter item name / description");
      setTimeout(() => setError(""), 2500);
      return;
    }
    const price = parseFloat(manualItem.price);
    if (isNaN(price) || price < 0) {
      setError("Please enter a valid sell price");
      setTimeout(() => setError(""), 2500);
      return;
    }
    const qty = parseInt(manualItem.quantity) || 1;
    setItems([
      ...items,
      {
        name: manualItem.name.trim(),
        price: price,
        quantity: qty,
        unit: manualItem.unit || "nos",
        gst: parseFloat(manualItem.gst) || 0,
        total: price * qty
      }
    ]);
    setManualItem({ name: "", price: "", quantity: 1, unit: "nos", gst: applyGst ? globalGstRate : 0 });
    setSuccess("Item added to invoice");
    setTimeout(() => setSuccess(""), 2000);
  };

  // CHANGE SELL PRICE INLINE
  const changePrice = (index, newPrice) => {
    const updated = [...items];
    updated[index].price = Math.max(0, parseFloat(newPrice) || 0);
    setItems(updated);
  };

  // CHANGE ITEM NAME INLINE
  const changeItemName = (index, newName) => {
    const updated = [...items];
    updated[index].name = newName;
    setItems(updated);
  };

  // ADD PRODUCT
  const addProduct = (product) => {
    const existing = items.find((i) => i.productId === product.id);
    if (existing) {
      setItems(
        items.map((i) =>
          i.productId === product.id
            ? { ...i, quantity: i.quantity + 1 }
            : i
        )
      );
      setSuccess(`${product.name} quantity increased`);
    } else {
      setItems([...items, {
        productId: product.id,
        name: product.name,
        model: product.model || '',
        price: product.sellPrice || product.price || 0,
        mrp: product.mrp || product.sellPrice || product.price || 0,
        quantity: 1,
        unit: product.unit || 'nos',
        hsnCode: product.hsnCode || "",
        gst: applyGst ? (parseFloat(product.gst) || globalGstRate) : 0
      }]);
      setSuccess(`${product.name} added to invoice`);
    }
    setSearch("");
    setProducts([]);
    setSearchError("");

    setTimeout(() => setSuccess(''), 2000);
  };

  // CHANGE QTY
  const changeQty = (index, qty) => {
    const updated = [...items];
    updated[index].quantity = qty;
    setItems(updated);
  };

  // CHANGE UNIT
  const changeUnit = (index, unit) => {
    const updated = [...items];
    updated[index].unit = unit;
    setItems(updated);
  };

  // CHANGE ITEM GST %
  const changeGst = (index, newGst) => {
    const updated = [...items];
    const parsed = Math.max(0, Math.min(100, parseFloat(newGst) || 0));
    updated[index].gst = parsed;
    setItems(updated);
    if (parsed > 0) setApplyGst(true);
  };

  // TOGGLE GST ACROSS WHOLE INVOICE
  const handleToggleInvoiceGst = (enabled) => {
    setApplyGst(enabled);
    const rate = enabled ? globalGstRate : 0;
    setManualItem((prev) => ({ ...prev, gst: rate }));
    setItems((prev) => prev.map((it) => ({ ...it, gst: rate })));
  };

  // REMOVE PRODUCT
  const removeItem = (index) => {
    const updated = [...items];
    const removedItem = updated[index];
    updated.splice(index, 1);
    setItems(updated);
    setSuccess(`${removedItem.name} removed from invoice`);
    setTimeout(() => setSuccess(''), 2000);
  };

  // CALCULATIONS
  const subtotal = items.reduce((sum, item) => sum + ((parseFloat(item.price) || 0) * (parseInt(item.quantity) || 0)), 0);

  const calculateDiscount = () => {
    if (discountType === "percentage") {
      return (subtotal * discount) / 100;
    }
    return discount;
  };

  const discountAmount = calculateDiscount();
  const taxableAmount = subtotal - discountAmount;

  // Calculate GST (Additive Singapore GST on net taxable amount)
  const calculateGST = () => {
    const gstDetails = {};
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;
    const discountRatio = subtotal > 0 ? Math.max(0, taxableAmount / subtotal) : 1;

    items.forEach(item => {
      const gstRate = parseFloat(item.gst) || 0;
      const itemBase = (parseFloat(item.price) || 0) * (parseInt(item.quantity) || 0);
      const taxableValue = itemBase * discountRatio;
      const gstAmount = gstRate > 0 ? (taxableValue * gstRate) / 100 : 0;

      if (!gstDetails[gstRate]) {
        gstDetails[gstRate] = {
          taxable: 0,
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 0
        };
      }

      if (gstRate > 0) {
        if (isInterState) {
          gstDetails[gstRate].igst += gstAmount;
          igstTotal += gstAmount;
        } else {
          gstDetails[gstRate].cgst += gstAmount / 2;
          gstDetails[gstRate].sgst += gstAmount / 2;
          cgstTotal += gstAmount / 2;
          sgstTotal += gstAmount / 2;
        }
        gstDetails[gstRate].taxable += taxableValue;
      } else {
        gstDetails[gstRate].taxable += taxableValue;
      }
      gstDetails[gstRate].total += taxableValue + gstAmount;
    });

    return { gstDetails, cgstTotal, sgstTotal, igstTotal };
  };

  const { gstDetails, cgstTotal, sgstTotal, igstTotal } = calculateGST();
  const total = taxableAmount + cgstTotal + sgstTotal + igstTotal;

  // SAVE INVOICE
  const saveInvoice = async () => {
    if (!isAuthenticated) {
      setError('Please login first');
      return;
    }

    if (items.length === 0) {
      setError("Add products first");
      setTimeout(() => setError(''), 3000);
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    const payload = {
      customerName: customer.name.trim(),
      customerPhone: customer.phone.replace(/\D/g, ''),
      customerEmail: customer.email.trim() || '',
      customerAddress: customer.address.trim() || '',
      customerGstin: customer.gstin ? customer.gstin.trim().toUpperCase() : '',
      attn: (customer.attn || '').trim(),
      yourPoNo: yourPoNo.trim(),
      ourDoNo: ourDoNo.trim(),
      accountName: accountName.trim(),
      paynowUen: paynowUen.trim(),
      bankName: bankName.trim(),
      accountNo: accountNo.trim(),
      bankCode: bankCode.trim(),
      branchCode: branchCode.trim(),
      swiftCode: swiftCode.trim(),
      bankAddress: bankAddress.trim(),
      intermediaryBank: intermediaryBank.trim(),
      intermediarySwiftCode: intermediarySwiftCode.trim(),
      invoiceDate,
      dueDate,
      discountType,
      discountRate: discount,
      notes: notes.trim() || '',
      paymentMethod,
      paymentStatus,
      isInterState,
      items: items.map((item) => ({
        productId: item.productId || null,
        productName: (item.name || '').trim(),
        name: (item.name || '').trim(),
        model: item.model || '',
        quantity: Math.max(1, parseInt(item.quantity) || 1),
        unit: item.unit || 'nos',
        price: parseFloat(item.price) || 0,
        hsnCode: item.hsnCode || '',
        gst: parseFloat(item.gst) || 0
      }))
    };

    try {
      let res;
      if (editingInvoiceId) {
        res = await api.put(`/invoice/${editingInvoiceId}`, payload);
        if (res.data && res.data.success) {
          setSavedInvoice(res.data.invoice);
          setSuccess(`✅ Invoice Updated Successfully!`);

          fetchInvoices();
          fetchDashboardStats();
          fetchApprovedQuotations();

          setTimeout(() => {
            const invNum = res.data.invoice?.invoice_number || res.data.invoice?.invoiceNumber || '';
            if (window.confirm(`Invoice ${invNum} updated successfully!\n\nDo you want to print it?`)) {
              handlePrintInvoice(res.data.invoice);
            }

            resetForm();
            setShowModal(false);
            setSuccess('');
          }, 1500);
        } else {
          setError(res.data?.error || 'Failed to update invoice');
        }
      } else {
        res = await api.post('/invoice', payload);

        if (res.data && res.data.success) {
          setSavedInvoice(res.data.invoice);
          setSuccess(`✅ Invoice Created Successfully!\nInvoice Number: ${res.data.invoiceNumber}`);

          fetchInvoices();
          fetchDashboardStats();
          fetchApprovedQuotations();

          setTimeout(() => {
            if (window.confirm(`Invoice ${res.data.invoiceNumber} saved successfully!\n\nDo you want to print it?`)) {
              handlePrintInvoice(res.data.invoice);
            }

            resetForm();
            setShowModal(false);
            setSuccess('');
          }, 2000);
        } else {
          setError(res.data?.error || 'Failed to save invoice');
        }
      }

    } catch (err) {
      console.error("Error creating invoice:", err);

      let errorMessage = "Failed to save invoice. ";

      if (err.response) {
        if (err.response.status === 401) {
          errorMessage = "Session expired. Please login again.";
        } else if (err.response.status === 400) {
          errorMessage = err.response.data?.error || "Invalid data. Please check your inputs.";
        } else if (err.response.status === 500) {
          errorMessage = "Server error. Please try again later.";
        } else {
          errorMessage = err.response.data?.message || `Error (Status: ${err.response.status})`;
        }
      } else if (err.request) {
        errorMessage = "No response from server. Please check your connection.";
      } else {
        errorMessage = "Error setting up request. Please try again.";
      }

      setError(errorMessage);
      setTimeout(() => setError(''), 5000);
    } finally {
      setLoading(false);
    }
  };

  const handleMarkInvoicePaid = async (inv) => {
    if (!inv || !inv.id) return;
    try {
      const res = await api.patch(`/invoice/${inv.id}/payment`, {
        paymentStatus: "paid",
        paymentMethod: inv.payment_method || inv.paymentMethod || "Bank Transfer",
      });
      if (res.data?.success) {
        const invNum = inv.invoice_number || inv.invoiceNumber || `#${inv.id}`;
        setSuccess(`Invoice ${invNum} marked as Paid — now included in GST Submission!`);
        setTimeout(() => setSuccess(""), 4000);
        if (viewingInvoice && viewingInvoice.id === inv.id && res.data.invoice) {
          setViewingInvoice(res.data.invoice);
        }
        await fetchInvoices();
        fetchDashboardStats();
      }
    } catch (err) {
      setError(err.response?.data?.error || "Failed to mark invoice as paid");
      setTimeout(() => setError(""), 4000);
    }
  };

  // Function to convert number to words
  const numberToWords = (num) => {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];

    const convertLessThanThousand = (n) => {
      if (n === 0) return '';
      if (n < 10) return ones[n];
      if (n < 20) return teens[n - 10];
      if (n < 100) return tens[Math.floor(n / 10)] + ' ' + ones[n % 10];
      return ones[Math.floor(n / 100)] + ' Hundred ' + convertLessThanThousand(n % 100);
    };

    let amount = Math.floor(num);
    const paise = Math.round((num - amount) * 100);

    let words = '';
    if (amount >= 10000000) {
      words += convertLessThanThousand(Math.floor(amount / 10000000)) + ' Crore ';
      amount %= 10000000;
    }
    if (amount >= 100000) {
      words += convertLessThanThousand(Math.floor(amount / 100000)) + ' Lakh ';
      amount %= 100000;
    }
    if (amount >= 1000) {
      words += convertLessThanThousand(Math.floor(amount / 1000)) + ' Thousand ';
      amount %= 1000;
    }
    words += convertLessThanThousand(amount);

    if (paise > 0) {
      words += ' and ' + convertLessThanThousand(paise) + ' Paise';
    }

    return words.trim() || 'Zero Rupees';
  };

  // Function to print invoice
  const handlePrintInvoice = (invoice) => {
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

    const items = invoice.items || [];
    let rowsHtml = '';
    for (let i = 0; i < items.length; i++) {
      const rowNo = i + 1;
      const item = items[i];
      const desc = (item.product_name || item.productName || item.name || '') + (item.product_model || item.model ? ` (${item.product_model || item.model})` : '');
      const qty = item.quantity !== undefined ? item.quantity : '';
      const unit = item.unit || 'nos';
      const price = safeNumber(item.price).toFixed(2);
      const amount = safeNumber(item.total || (item.price * item.quantity)).toFixed(2);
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

    const invSubtotal = safeNumber(invoice.subtotal);
    const invDiscount = safeNumber(invoice.discount);
    const invTaxable = Math.max(0, invSubtotal - invDiscount);
    const invGstTotal =
      safeNumber(invoice.cgst_total || invoice.cgstTotal) +
      safeNumber(invoice.sgst_total || invoice.sgstTotal) +
      safeNumber(invoice.igst_total || invoice.igstTotal);
    const invItemRate = items.find((it) => safeNumber(it.gst_rate || it.gst) > 0);
    const printGstRate = invItemRate
      ? safeNumber(invItemRate.gst_rate || invItemRate.gst)
      : (invTaxable > 0 && invGstTotal > 0 ? Math.round((invGstTotal / invTaxable) * 1000) / 10 : globalGstRate);
    const totalAmount = safeNumber(invoice.total).toFixed(2);

    const printContent = `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="UTF-8">
        <title>PowerQmax_Invoice</title>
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
          /* Header */
          .header-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 2px;
          }
          .header-left {
            width: 130px;
            vertical-align: middle;
            text-align: left;
          }
          .header-left img {
            width: 115px;
            height: auto;
            display: block;
          }
          .header-center {
            text-align: center;
            vertical-align: middle;
            padding: 0 10px;
          }
          .header-right {
            width: 90px;
            vertical-align: middle;
            text-align: right;
          }
          .header-right img {
            width: 58px;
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
          /* Divider */
          .divider-container {
            margin-top: 8px;
            margin-bottom: 12px;
          }
          .divider-thick {
            height: 2.5px;
            background-color: #022362;
          }
          .divider-gap {
            height: 2px;
          }
          .divider-thin {
            height: 1.5px;
            background-color: #46a8e5;
          }
          /* Document Title */
          .doc-title {
            text-align: center;
            color: #0b2f6b;
            font-size: 15pt;
            font-weight: 800;
            letter-spacing: 1.5px;
            margin-bottom: 12px;
            text-transform: uppercase;
          }
          /* Details Box */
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
          /* Items Table */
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
          /* Total & GST notice bar */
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
          /* Payment details */
          .section-heading {
            color: #0b2f6b;
            font-size: 8.5pt;
            font-weight: bold;
            margin-top: 6px;
            margin-bottom: 3px;
            text-transform: uppercase;
          }
          /* Payment Details matching Uploaded Image 2 */
          .payment-block {
            margin-top: 6px;
            margin-bottom: 6px;
            page-break-inside: avoid;
          }
          .pay-details-table {
            width: 100%;
            border-collapse: collapse;
            font-size: 8.5pt;
            margin-top: 2px;
            margin-bottom: 2px;
          }
          .pay-details-table td {
            padding: 2px 4px;
            vertical-align: middle;
            border: none;
            line-height: 1.35;
          }
          .pay-details-label {
            font-weight: bold;
            color: #000000;
            width: 155px;
            white-space: nowrap;
          }
          .pay-details-val {
            color: #000000;
          }
          .pay-details-val-highlight {
            background-color: #ffffff !important;
            color: #000000;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .payment-subtext {
            font-size: 7.5pt;
            font-style: italic;
            color: #555555;
            margin-top: 4px;
            margin-bottom: 4px;
          }
          /* Terms */
          .terms-ol {
            margin: 2px 0 0 0;
            padding-left: 14px;
            font-size: 7.5pt;
            line-height: 1.35;
            color: #000;
          }
          .terms-ol li {
            margin-bottom: 2px;
          }
          /* Signatures */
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
          <div class="doc-title">${invGstTotal > 0 ? 'TAX INVOICE' : 'INVOICE'}</div>

          <!-- Metadata Section -->
          <div class="meta-wrapper">
            <table class="meta-table meta-left">
              <tr>
                <td class="meta-label">To:</td>
                <td class="meta-val">${invoice.customer_name || invoice.customerName || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Attn:</td>
                <td class="meta-val">${invoice.attn || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Address:</td>
                <td class="meta-val">${invoice.customer_address || invoice.customerAddress || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Tel:</td>
                <td class="meta-val">${invoice.customer_phone || invoice.customerPhone || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Email:</td>
                <td class="meta-val">${invoice.customer_email || invoice.customerEmail || ''}</td>
              </tr>
            </table>

            <table class="meta-table meta-right">
              <tr>
                <td class="meta-label">Invoice No.:</td>
                <td class="meta-val">${invoice.invoice_number || invoice.invoiceNumber || 'PQM-INV-0001'}</td>
              </tr>
              <tr>
                <td class="meta-label">Date:</td>
                <td class="meta-val">${formatDisplayDate(invoice.invoice_date || invoice.invoiceDate)}</td>
              </tr>
              <tr>
                <td class="meta-label">Your PO No.:</td>
                <td class="meta-val">${invoice.your_po_no || invoice.yourPoNo || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Our DO No.:</td>
                <td class="meta-val">${invoice.our_do_no || invoice.ourDoNo || ''}</td>
              </tr>
              <tr>
                <td class="meta-label">Due Date:</td>
                <td class="meta-val">${formatDisplayDate(invoice.due_date || invoice.dueDate)}</td>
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

          <!-- GST Notice & Total Due -->
          <table class="bottom-bar">
            ${invGstTotal > 0 ? `
            <tr>
              <td class="gst-note-cell">Subtotal (Excl. GST): $${invSubtotal.toFixed(2)}${invDiscount > 0 ? ` &nbsp;|&nbsp; Discount: -$${invDiscount.toFixed(2)}` : ''} &nbsp;|&nbsp; Taxable: $${invTaxable.toFixed(2)}</td>
              <td class="total-label-cell">GST (${printGstRate}%)</td>
              <td class="total-value-cell">$${invGstTotal.toFixed(2)}</td>
            </tr>
            <tr>
              <td class="gst-note-cell">GST-registered tax invoice (GST ${printGstRate}% included).</td>
              <td class="total-label-cell">TOTAL DUE</td>
              <td class="total-value-cell">$${totalAmount}</td>
            </tr>` : `
            <tr>
              <td class="gst-note-cell">${invDiscount > 0 ? `Subtotal: $${invSubtotal.toFixed(2)} | Discount: -$${invDiscount.toFixed(2)} &ndash; ` : ''}Not GST-registered &ndash; no GST charged.</td>
              <td class="total-label-cell">TOTAL DUE</td>
              <td class="total-value-cell">$${totalAmount}</td>
            </tr>`}
          </table>

          <!-- Payment Details (Hard-coded - no modification) -->
          <div class="payment-block">
            <div class="section-heading">PAYMENT DETAILS</div>
            <table class="pay-details-table">
              <tr>
                <td class="pay-details-label">Account Name:</td>
                <td class="pay-details-val">PowerQ Max Engineering Pte Ltd</td>
              </tr>
              <tr>
                <td class="pay-details-label">Bank:</td>
                <td class="pay-details-val pay-details-val-highlight">Oversea-Chinese Banking Corporation Limited (OCBC)</td>
              </tr>
              <tr>
                <td class="pay-details-label">Account No.:</td>
                <td class="pay-details-val pay-details-val-highlight">702-421991-001</td>
              </tr>
              <tr>
                <td class="pay-details-label">Bank / Branch Code:</td>
                <td class="pay-details-val pay-details-val-highlight">7339 / 702</td>
              </tr>
              <tr>
                <td class="pay-details-label">SWIFT Code:</td>
                <td class="pay-details-val pay-details-val-highlight">OCBCSGSG</td>
              </tr>
              <tr>
                <td class="pay-details-label">PayNow (UEN):</td>
                <td class="pay-details-val">202649167W</td>
              </tr>
            </table>
            <div class="payment-subtext">Please quote the invoice number as your payment reference.</div>
          </div>

          <!-- Terms & Conditions -->
          <div class="section-heading">TERMS &amp; CONDITIONS</div>
          <ol class="terms-ol">
            ${(invoice.notes || DEFAULT_INVOICE_TERMS)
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
              <div class="sig-title">Received by Customer</div>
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

    printDocumentHtml(printContent, invGstTotal > 0 ? "PowerQmax_Tax_Invoice" : "PowerQmax_Invoice");
  };

  // Show login required message if not authenticated
  if (!isAuthenticated) {
    return (
      <div style={styles.container}>
        <div style={styles.header}>
          <h2 style={styles.title}>Invoices</h2>
        </div>
        <div style={styles.authMessage}>
          <h3>🔒 Authentication Required</h3>
          <p style={{ color: '#dc3545', margin: '20px 0' }}>{error || 'Please login to access invoices'}</p>
          <button
            style={styles.createButton}
            onClick={() => window.location.href = '/login'}
          >
            Go to Login
          </button>
        </div>
      </div>
    );
  }

  const invStats = (() => {
    const rows = Array.isArray(invoices) ? invoices : [];
    const totalCount = pagination.total || rows.length;
    const totalBilled = rows.reduce((s, inv) => s + safeNumber(inv.total), 0);
    const paidRows = rows.filter((inv) => (inv.payment_status || inv.paymentStatus || "").toLowerCase() === "paid");
    const paidAmount = paidRows.reduce((s, inv) => s + safeNumber(inv.total), 0);
    const unpaidRows = rows.filter((inv) => (inv.payment_status || inv.paymentStatus || "").toLowerCase() !== "paid");
    const unpaidAmount = unpaidRows.reduce((s, inv) => s + safeNumber(inv.total), 0);
    return {
      totalCount,
      totalBilled,
      paidCount: paidRows.length,
      paidAmount,
      unpaidCount: unpaidRows.length,
      unpaidAmount,
    };
  })();

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: "44px",
            height: "44px",
            borderRadius: "12px",
            background: "linear-gradient(135deg, #2563eb, #0f766e)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#ffffff",
            boxShadow: "0 6px 18px rgba(37,99,235,0.3)",
          }}>
            <Receipt size={22} />
          </div>
          <div>
            <h2 style={styles.title}>{paidOnly ? "Paid Invoices" : "Invoices"}</h2>
            <p style={{ margin: "3px 0 0", fontSize: "13px", color: "#94a3b8" }}>
              Issue tax invoices, record payments &amp; sync paid GST into GST Submission
            </p>
          </div>
        </div>
        <button
          style={styles.createButton}
          onClick={() => {
            resetForm();
            setShowModal(true);
          }}
        >
          <Plus size={16} /> New Invoice
        </button>
      </div>

      {/* Workflow Banner */}
      <div style={{
        display: "flex",
        alignItems: "center",
        gap: "10px",
        padding: "10px 14px",
        borderRadius: "10px",
        background: "rgba(56,189,248,0.08)",
        border: "1px solid rgba(56,189,248,0.28)",
        color: "#bae6fd",
        fontSize: "12.5px",
        marginBottom: "18px",
      }}>
        <Info size={16} color="#38bdf8" style={{ flexShrink: 0 }} />
        <span>
          <strong>GST Sync Workflow:</strong> Unpaid/Partial invoices wait until collected. Click the green <strong>Mark Paid</strong> action button — once Paid, the invoice automatically enters <strong>GST Submission (Sales Output Tax)</strong>.
        </span>
      </div>

      {/* KPI Summary Cards */}
      <div style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
        gap: "14px",
        marginBottom: "18px",
      }}>
        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, backgroundColor: "rgba(59,130,246,0.14)", color: "#60a5fa" }}>
            <Receipt size={20} />
          </div>
          <div>
            <div style={styles.kpiLabel}>Total Invoices</div>
            <div style={styles.kpiVal}>{invStats.totalCount}</div>
            <div style={styles.kpiSub}>{filteredInvoices.length} displayed</div>
          </div>
        </div>
        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, backgroundColor: "rgba(56,189,248,0.14)", color: "#38bdf8" }}>
            <Wallet size={20} />
          </div>
          <div>
            <div style={styles.kpiLabel}>Total Billed</div>
            <div style={{ ...styles.kpiVal, color: "#38bdf8" }}>${invStats.totalBilled.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div style={styles.kpiSub}>Inclusive of GST</div>
          </div>
        </div>
        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, backgroundColor: "rgba(16,185,129,0.14)", color: "#34d399" }}>
            <CheckCircle size={20} />
          </div>
          <div>
            <div style={styles.kpiLabel}>Paid (In GST Return)</div>
            <div style={{ ...styles.kpiVal, color: "#34d399" }}>${invStats.paidAmount.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div style={styles.kpiSub}>{invStats.paidCount} settled</div>
          </div>
        </div>
        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, backgroundColor: "rgba(245,158,11,0.14)", color: "#fbbf24" }}>
            <Clock size={20} />
          </div>
          <div>
            <div style={styles.kpiLabel}>Unpaid / Pending</div>
            <div style={{ ...styles.kpiVal, color: "#fbbf24" }}>${invStats.unpaidAmount.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
            <div style={styles.kpiSub}>{invStats.unpaidCount} awaiting payment</div>
          </div>
        </div>
      </div>

      {/* Error/Success Messages */}
      {error && (
        <div style={{ ...styles.alert, ...styles.alertError, marginBottom: '20px', whiteSpace: 'pre-wrap' }}>
          ⚠️ {error}
        </div>
      )}

      {success && (
        <div style={{ ...styles.alert, ...styles.alertSuccess, marginBottom: '20px', whiteSpace: 'pre-wrap' }}>
          ✅ {success}
        </div>
      )}

      {/* ===== APPROVED QUOTATIONS SECTION ===== */}
      {approvedQuotations.length > 0 && (
        <div style={{
          backgroundColor: "#1e293b",
          border: "1px solid rgba(124,58,237,0.4)",
          borderRadius: "10px",
          marginBottom: "24px",
          overflow: "hidden",
        }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "14px 20px",
              background: "rgba(124,58,237,0.15)",
              borderBottom: showApprovedSection ? "1px solid rgba(124,58,237,0.3)" : "none",
              cursor: "pointer",
            }}
            onClick={() => setShowApprovedSection((v) => !v)}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <CheckCircle size={16} color="#a78bfa" />
              <span style={{ fontWeight: "700", color: "#c4b5fd", fontSize: "13.5px" }}>
                Approved Quotations — Ready to Convert to Invoice
              </span>
              <span style={{
                background: "#7c3aed",
                color: "#fff",
                borderRadius: "12px",
                padding: "2px 10px",
                fontSize: "12px",
                fontWeight: "700",
              }}>
                {approvedQuotations.length}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <button
                onClick={(e) => { e.stopPropagation(); fetchApprovedQuotations(); }}
                style={{
                  background: "rgba(124,58,237,0.22)",
                  border: "1px solid rgba(124,58,237,0.45)",
                  color: "#c4b5fd",
                  borderRadius: "6px",
                  padding: "5px 10px",
                  fontSize: "12px",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  cursor: "pointer",
                }}
              >
                <RefreshCw size={12} /> Refresh
              </button>
              <span style={{ color: "#a78bfa", fontSize: "18px" }}>
                {showApprovedSection ? "▲" : "▼"}
              </span>
            </div>
          </div>

          {showApprovedSection && (
            <div style={{ overflowX: "auto" }}>
              {approvedQuotationsLoading ? (
                <div style={{ padding: "20px", textAlign: "center", color: "#94a3b8" }}>Loading...</div>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ background: "#0f172a" }}>
                      {["Quotation #", "Customer", "Phone", "Date", "Valid Until", "Total (SGD)", "Approved By", "Action"].map((h) => (
                        <th key={h} style={{
                          padding: "10px 14px",
                          color: "#94a3b8",
                          fontWeight: "600",
                          fontSize: "11px",
                          textTransform: "uppercase",
                          borderBottom: "1px solid #334155",
                          textAlign: "left",
                        }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {approvedQuotations.map((q) => (
                      <tr key={q.id} style={{ borderBottom: "1px solid #334155" }}>
                        <td style={{ padding: "10px 14px", color: "#a78bfa", fontWeight: "700" }}>
                          {q.quotationNumber || q.quotation_number}
                        </td>
                        <td style={{ padding: "10px 14px", color: "#fff", fontWeight: "600" }}>
                          {q.customerName || q.customer_name}
                          {q.attn && <div style={{ fontSize: "11px", color: "#94a3b8" }}>Attn: {q.attn}</div>}
                        </td>
                        <td style={{ padding: "10px 14px", color: "#cbd5e1" }}>
                          {q.customerPhone || q.customer_phone}
                        </td>
                        <td style={{ padding: "10px 14px", color: "#cbd5e1" }}>
                          {q.quotationDate || q.quotation_date
                            ? new Date(q.quotationDate || q.quotation_date).toLocaleDateString('en-SG')
                            : '-'}
                        </td>
                        <td style={{ padding: "10px 14px", color: "#cbd5e1" }}>
                          {q.validUntil || q.valid_until
                            ? new Date(q.validUntil || q.valid_until).toLocaleDateString('en-SG')
                            : '-'}
                        </td>
                        <td style={{ padding: "10px 14px", color: "#22c55e", fontWeight: "700" }}>
                          ${safeNumber(q.total).toFixed(2)}
                        </td>
                        <td style={{ padding: "10px 14px", color: "#10b981" }}>
                          {q.approvedBy || q.approved_by || 'Manager'}
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <ActionGroup>
                            <ActionBtn
                              variant="invoice"
                              title="Create Invoice from Quotation"
                              onClick={() => handleConvertQuotationToInvoice(q)}
                            >
                              <FilePlus size={15} />
                            </ActionBtn>
                          </ActionGroup>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </div>
      )}

      {/* Search and Filter Bar */}
      <div style={styles.filterBar}>
        <div style={styles.searchBox}>
          <input
            type="text"
            style={styles.searchInput}
            placeholder="Search by invoice #, customer name, phone, email..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              style={styles.clearSearch}
              onClick={() => setSearchTerm('')}
            >
              ×
            </button>
          )}
        </div>

        <input
          type="date"
          style={styles.filterInput}
          value={dateRange.start}
          onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })}
          placeholder="From Date"
        />

        <input
          type="date"
          style={styles.filterInput}
          value={dateRange.end}
          onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })}
          placeholder="To Date"
        />

        <select
          style={styles.filterSelect}
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
        >
          <option value="all">All Status</option>
          <option value="paid">Paid</option>
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partial</option>
        </select>

        <select
          style={styles.filterSelect}
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="highest">Highest Amount</option>
          <option value="lowest">Lowest Amount</option>
        </select>

        <button
          style={styles.resetButton}
          onClick={resetFilters}
        >
          Reset Filters
        </button>
      </div>

      {/* Results count */}
      {!invoicesLoading && (
        <div style={styles.resultsCount}>
          Showing {filteredInvoices.length} of {invoices.length} invoices
          {filteredInvoices.length !== invoices.length && (
            <span> (filtered)</span>
          )}
        </div>
      )}

      {/* Invoices Table */}
      <div style={styles.listTableContainer}>
        {invoicesLoading ? (
          <div style={styles.loadingState}>Loading invoices...</div>
        ) : filteredInvoices.length === 0 ? (
          <div style={styles.emptyState}>
            <p>No invoices found. Click &ldquo;New Invoice&rdquo; to get started.</p>
          </div>
        ) : (
          <>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.listTh}>Invoice #</th>
                  <th style={styles.listTh}>Date</th>
                  <th style={styles.listTh}>Customer</th>
                  <th style={styles.listTh}>Phone</th>
                  <th style={styles.listTh}>Due Date</th>
                  <th style={{ ...styles.listTh, textAlign: "right" }}>Total ($)</th>
                  <th style={styles.listTh}>Payment</th>
                  <th style={{ ...styles.listTh, textAlign: "center" }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredInvoices.map((invoice) => (
                  <tr key={invoice.id}>
                    <td style={{ ...styles.td, padding: "12px 14px", color: "#38bdf8", fontWeight: "700" }}>{invoice.invoice_number || invoice.invoiceNumber}</td>
                    <td style={{ ...styles.td, padding: "12px 14px", color: "#cbd5e1" }}>{formatDate(invoice.invoice_date || invoice.invoiceDate)}</td>
                    <td style={{ ...styles.td, padding: "12px 14px", fontWeight: "600", color: "#f8fafc" }}>{invoice.customer_name || invoice.customerName}</td>
                    <td style={{ ...styles.td, padding: "12px 14px", color: "#94a3b8" }}>{invoice.customer_phone || invoice.customerPhone}</td>
                    <td style={{ ...styles.td, padding: "12px 14px", color: "#cbd5e1" }}>{formatDate(invoice.due_date || invoice.dueDate)}</td>
                    <td style={{ ...styles.td, padding: "12px 14px", textAlign: "right", fontWeight: "700", color: "#34d399" }}>${safeNumber(invoice.total).toFixed(2)}</td>
                    <td style={styles.td}>
                      <span style={{
                        ...styles.statusBadge,
                        backgroundColor: (invoice.payment_status || invoice.paymentStatus) === 'paid' ? '#10b981' :
                          (invoice.payment_status || invoice.paymentStatus) === 'partial' ? '#f59e0b' : '#ef4444'
                      }}>
                        {invoice.payment_status || invoice.paymentStatus || 'unpaid'}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <ActionGroup>
                        <ActionBtn
                          variant="view"
                          title="View Details"
                          onClick={() => fetchInvoiceDetails(invoice.id)}
                        >
                          <Eye size={15} />
                        </ActionBtn>
                        {(invoice.payment_status || invoice.paymentStatus || '').toLowerCase() !== 'paid' && (
                          <ActionBtn
                            variant="approve"
                            title="Mark as Paid (Send to GST Submission)"
                            onClick={() => handleMarkInvoicePaid(invoice)}
                          >
                            <CheckCircle size={15} />
                          </ActionBtn>
                        )}
                        <ActionBtn
                          variant="edit"
                          title="Edit Invoice"
                          onClick={() => handleEditInvoice(invoice)}
                        >
                          <Pencil size={15} />
                        </ActionBtn>
                        <ActionBtn
                          variant="print"
                          title="Print Invoice"
                          onClick={() => handlePrintInvoice(invoice)}
                        >
                          <Printer size={15} />
                        </ActionBtn>
                        <ActionBtn
                          variant="delete"
                          title="Delete Invoice"
                          onClick={() => handleDeleteInvoice(invoice.id, invoice.invoice_number || invoice.invoiceNumber)}
                        >
                          <Trash2 size={15} />
                        </ActionBtn>
                      </ActionGroup>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {pagination.pages > 1 && (
              <div style={styles.pagination}>
                <button
                  style={styles.pageButton}
                  onClick={() => setPagination({ ...pagination, page: pagination.page - 1 })}
                  disabled={pagination.page === 1}
                >
                  Previous
                </button>
                <span style={styles.pageInfo}>
                  Page {pagination.page} of {pagination.pages}
                </span>
                <button
                  style={styles.pageButton}
                  onClick={() => setPagination({ ...pagination, page: pagination.page + 1 })}
                  disabled={pagination.page === pagination.pages}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* View Invoice Modal */}
      {showViewModal && viewingInvoice && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modal, maxWidth: '1000px' }} ref={viewModalRef}>
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>
                Invoice Details - {viewingInvoice.invoice_number || viewingInvoice.invoiceNumber}
              </h3>
              <button
                style={styles.closeButton}
                onClick={() => {
                  setShowViewModal(false);
                  setViewingInvoice(null);
                }}
              >
                ×
              </button>
            </div>

            <div style={styles.modalContent}>
              {/* Company Header */}
              <div style={styles.viewCompanyHeader}>
                <h3 style={{ color: '#3b82f6', margin: 0 }}>{companyDetails.name}</h3>
                <p style={{ margin: '5px 0', color: '#94a3b8' }}>{companyDetails.address}</p>
                <p style={{ margin: 0, color: '#94a3b8' }}>Phone: {companyDetails.phone} | Email: {companyDetails.email}</p>
              </div>

              {/* Status Update Section */}
              <div style={styles.statusUpdateSection}>
                <h4 style={styles.viewSectionTitle}>Update Payment Status</h4>
                <div style={styles.statusUpdateRow}>
                  <div style={styles.statusUpdateField}>
                    <label style={styles.label}>Payment Status</label>
                    <select
                      style={styles.statusSelect}
                      value={viewingInvoice.payment_status || viewingInvoice.paymentStatus || 'unpaid'}
                      onChange={(e) => updatePaymentStatus(viewingInvoice.id, e.target.value, viewingInvoice.payment_method || viewingInvoice.paymentMethod)}
                    >
                      <option value="paid">Paid</option>
                      <option value="unpaid">Unpaid</option>
                      <option value="partial">Partial</option>
                    </select>
                  </div>
                  <div style={styles.statusUpdateField}>
                    <label style={styles.label}>Payment Method</label>
                    <select
                      style={styles.statusSelect}
                      value={viewingInvoice.payment_method || viewingInvoice.paymentMethod || 'cash'}
                      onChange={(e) => updatePaymentStatus(viewingInvoice.id, viewingInvoice.payment_status || viewingInvoice.paymentStatus, e.target.value)}
                    >
                      <option value="cash">Cash</option>
                      <option value="paynow">PayNow</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="online">Online</option>
                    </select>
                  </div>
                </div>
              </div>

              <div style={styles.viewTwoColumn}>
                <div style={styles.viewColumn}>
                  <div style={styles.viewSection}>
                    <h4 style={styles.viewSectionTitle}>Bill To:</h4>
                    <div style={styles.viewCard}>
                      <p><strong>{viewingInvoice.customer_name || viewingInvoice.customerName}</strong></p>
                      {viewingInvoice.attn && <p><strong>Attn:</strong> {viewingInvoice.attn}</p>}
                      <p>Phone: {viewingInvoice.customer_phone || viewingInvoice.customerPhone}</p>
                      {(viewingInvoice.customer_email || viewingInvoice.customerEmail) && <p>Email: {viewingInvoice.customer_email || viewingInvoice.customerEmail}</p>}
                      {(viewingInvoice.customer_address || viewingInvoice.customerAddress) && <p>Address: {viewingInvoice.customer_address || viewingInvoice.customerAddress}</p>}
                      {(viewingInvoice.customer_gstin || viewingInvoice.customerGstin) && <p>GSTIN: {viewingInvoice.customer_gstin || viewingInvoice.customerGstin}</p>}
                    </div>
                  </div>
                </div>

                <div style={styles.viewColumn}>
                  <div style={styles.viewSection}>
                    <h4 style={styles.viewSectionTitle}>Invoice Details:</h4>
                    <div style={styles.viewCard}>
                      <p><strong>Invoice No:</strong> {viewingInvoice.invoice_number || viewingInvoice.invoiceNumber}</p>
                      <p><strong>Date:</strong> {formatDate(viewingInvoice.invoice_date || viewingInvoice.invoiceDate)}</p>
                      <p><strong>Due Date:</strong> {formatDate(viewingInvoice.due_date || viewingInvoice.dueDate)}</p>
                      {(viewingInvoice.your_po_no || viewingInvoice.yourPoNo) && <p><strong>Your PO No:</strong> {viewingInvoice.your_po_no || viewingInvoice.yourPoNo}</p>}
                      {(viewingInvoice.our_do_no || viewingInvoice.ourDoNo) && <p><strong>Our DO No:</strong> {viewingInvoice.our_do_no || viewingInvoice.ourDoNo}</p>}
                      <p><strong>Payment Method:</strong> {(viewingInvoice.payment_method || viewingInvoice.paymentMethod || 'cash').toUpperCase()}</p>
                      <p><strong>Transaction Type:</strong> {safeNumber(viewingInvoice.igst_total || viewingInvoice.igstTotal) > 0 ? 'Inter-State (IGST)' : 'Intra-State (CGST+SGST)'}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Payment & Banking Information */}
              <div style={styles.viewSection}>
                <h4 style={styles.viewSectionTitle}>Payment &amp; Banking Details</h4>
                <div style={{ ...styles.viewCard, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px' }}>
                  <div>
                    <h5 style={{ color: '#38bdf8', fontSize: '13px', margin: '0 0 8px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Account &amp; Payment
                    </h5>
                    <p style={{ margin: '4px 0' }}><strong>Account Name:</strong> {viewingInvoice.account_name || viewingInvoice.accountName || 'PowerQ Max Engineering Pte Ltd'}</p>
                    <p style={{ margin: '4px 0' }}><strong>Account No.:</strong> <span style={{ background: '#0f172a', padding: '2px 6px', borderRadius: '4px', border: '1px solid #334155' }}>{viewingInvoice.account_no || viewingInvoice.accountNo || '-'}</span></p>
                    <p style={{ margin: '4px 0' }}><strong>PayNow (UEN):</strong> {viewingInvoice.paynow_uen || viewingInvoice.paynowUen || '202649167W'}</p>
                    <p style={{ margin: '4px 0' }}><strong>Payment Method:</strong> {(viewingInvoice.payment_method || viewingInvoice.paymentMethod || 'cash').toUpperCase()}</p>
                    <p style={{ margin: '4px 0' }}><strong>Payment Status:</strong> <span style={{ textTransform: 'capitalize' }}>{viewingInvoice.payment_status || viewingInvoice.paymentStatus || 'unpaid'}</span></p>
                  </div>
                  <div>
                    <h5 style={{ color: '#38bdf8', fontSize: '13px', margin: '0 0 8px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Beneficiary Bank (OCBC Singapore)
                    </h5>
                    <p style={{ margin: '4px 0' }}><strong>Bank:</strong> {viewingInvoice.bank_name || viewingInvoice.bankName || 'Oversea-Chinese Banking Corporation Limited Singapore'}</p>
                    <p style={{ margin: '4px 0' }}><strong>Bank Code:</strong> {viewingInvoice.bank_code || viewingInvoice.bankCode || '7339'}</p>
                    <p style={{ margin: '4px 0' }}><strong>Branch Code:</strong> {viewingInvoice.branch_code || viewingInvoice.branchCode || 'First 3 digits of your account number'}</p>
                    <p style={{ margin: '4px 0' }}><strong>SWIFT BIC Code:</strong> {viewingInvoice.swift_code || viewingInvoice.swiftCode || 'OCBCSGSG'}</p>
                    <p style={{ margin: '4px 0', whiteSpace: 'pre-line' }}><strong>Bank Address:</strong> {viewingInvoice.bank_address || viewingInvoice.bankAddress || 'OCBC Bank, 65 Chulia Street, OCBC Centre, Singapore 049513'}</p>
                  </div>
                  <div>
                    <h5 style={{ color: '#38bdf8', fontSize: '13px', margin: '0 0 8px 0', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                      Intermediary Bank (USD Telegraphic Transfer)
                    </h5>
                    <p style={{ margin: '4px 0' }}><strong>Intermediary Bank:</strong> {viewingInvoice.intermediary_bank || viewingInvoice.intermediaryBank || 'JP Morgan Chase Bank, New York, USA'}</p>
                    <p style={{ margin: '4px 0' }}><strong>Intermediary SWIFT:</strong> {viewingInvoice.intermediary_swift_code || viewingInvoice.intermediarySwiftCode || 'CHASUS33'}</p>
                  </div>
                </div>
              </div>

              <div style={styles.viewSection}>
                <h4 style={styles.viewSectionTitle}>Items</h4>
                <div style={styles.tableContainer}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        <th style={styles.th}>Product</th>
                        <th style={styles.th}>HSN</th>
                        <th style={styles.th}>Price</th>
                        <th style={styles.th}>Qty</th>
                        <th style={styles.th}>Unit</th>
                        <th style={styles.th}>GST%</th>
                        <th style={styles.th}>CGST</th>
                        <th style={styles.th}>SGST</th>
                        <th style={styles.th}>IGST</th>
                        <th style={styles.th}>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewingInvoice.items?.map((item, index) => (
                        <tr key={index}>
                          <td style={styles.td}>
                            <div>{item.product_name || item.productName}</div>
                            {(item.product_model || item.productModel) && <small style={styles.modelText}>{item.product_model || item.productModel}</small>}
                          </td>
                          <td style={styles.td}>{item.hsn_code || item.hsnCode || '-'}</td>
                          <td style={styles.td}>${safeNumber(item.price).toFixed(2)}</td>
                          <td style={styles.td}>{item.quantity}</td>
                          <td style={styles.td}>{item.unit || 'nos'}</td>
                          <td style={styles.td}>{safeNumber(item.gst_rate || item.gst)}%</td>
                          <td style={styles.td}>${safeNumber(item.cgst).toFixed(2)}</td>
                          <td style={styles.td}>${safeNumber(item.sgst).toFixed(2)}</td>
                          <td style={styles.td}>${safeNumber(item.igst).toFixed(2)}</td>
                          <td style={styles.td}>${safeNumber(item.total).toFixed(2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div style={styles.viewSummary}>
                <div style={styles.viewSummaryItem}><strong>Subtotal:</strong> ${safeNumber(viewingInvoice.subtotal).toFixed(2)}</div>
                {safeNumber(viewingInvoice.discount) > 0 && (
                  <div style={styles.viewSummaryItem}><strong>Discount:</strong> -${safeNumber(viewingInvoice.discount).toFixed(2)}</div>
                )}
                <div style={styles.viewSummaryItem}><strong>Taxable Amount:</strong> ${(safeNumber(viewingInvoice.subtotal) - safeNumber(viewingInvoice.discount)).toFixed(2)}</div>
                {(safeNumber(viewingInvoice.cgst_total || viewingInvoice.cgstTotal) + safeNumber(viewingInvoice.sgst_total || viewingInvoice.sgstTotal) + safeNumber(viewingInvoice.igst_total || viewingInvoice.igstTotal)) > 0 && (
                  <div style={styles.viewSummaryItem}>
                    <strong>GST:</strong> ${(safeNumber(viewingInvoice.cgst_total || viewingInvoice.cgstTotal) + safeNumber(viewingInvoice.sgst_total || viewingInvoice.sgstTotal) + safeNumber(viewingInvoice.igst_total || viewingInvoice.igstTotal)).toFixed(2)}
                  </div>
                )}
                <div style={{ ...styles.viewSummaryItem, ...styles.viewTotal }}>
                  <strong>Total:</strong> ${safeNumber(viewingInvoice.total).toFixed(2)}
                </div>
                <div style={styles.viewAmountWords}>
                  <strong>Amount in Words:</strong> {numberToWords(safeNumber(viewingInvoice.total))} Only
                </div>
              </div>

              {viewingInvoice.notes && (
                <div style={styles.viewSection}>
                  <h4 style={styles.viewSectionTitle}>Terms & Conditions</h4>
                  <div style={styles.viewCard}>
                    <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{viewingInvoice.notes}</p>
                  </div>
                </div>
              )}

              <div style={styles.viewActions}>
                {(viewingInvoice.payment_status || viewingInvoice.paymentStatus || '').toLowerCase() !== 'paid' && (
                  <button
                    style={{
                      ...styles.viewButton,
                      backgroundColor: "rgba(16, 185, 129, 0.2)",
                      color: "#34d399",
                      border: "1px solid rgba(16, 185, 129, 0.4)",
                      padding: "6px 14px",
                      fontSize: "13px"
                    }}
                    onClick={() => handleMarkInvoicePaid(viewingInvoice)}
                  >
                    Mark as Paid (Send to GST)
                  </button>
                )}
                <button
                  style={{
                    ...styles.viewButton,
                    backgroundColor: "rgba(59, 130, 246, 0.2)",
                    color: "#60a5fa",
                    border: "1px solid rgba(59, 130, 246, 0.4)",
                    padding: "6px 14px",
                    fontSize: "13px"
                  }}
                  onClick={() => handleEditInvoice(viewingInvoice)}
                >
                  ✏️ Edit Invoice
                </button>
                <button
                  style={styles.printButton}
                  onClick={() => handlePrintInvoice(viewingInvoice)}
                >
                  🖨️ Print Invoice
                </button>
                <button
                  style={{
                    ...styles.viewButton,
                    backgroundColor: "rgba(239, 68, 68, 0.2)",
                    color: "#f87171",
                    border: "1px solid rgba(239, 68, 68, 0.4)",
                    padding: "6px 14px",
                    fontSize: "13px"
                  }}
                  onClick={() => handleDeleteInvoice(viewingInvoice.id, viewingInvoice.invoice_number || viewingInvoice.invoiceNumber)}
                >
                  🗑️ Delete Invoice
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create Invoice Modal */}
      {showModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modal} ref={modalRef}>
            {/* Modal Header */}
            <div style={styles.modalHeader}>
              <h3 style={styles.modalTitle}>
                {editingInvoiceId ? "Edit Invoice - " : ""}
                {modalStep === 1 ? "Customer Details" :
                  modalStep === 2 ? "Add Products" :
                    "Payment & Summary"}
              </h3>
              <div style={styles.stepIndicator}>
                Step {modalStep} of 3
              </div>
              <button
                style={styles.closeButton}
                onClick={() => {
                  if (items.length > 0 || customer.name || customer.phone) {
                    if (window.confirm("Are you sure you want to close? Your progress will be lost.")) {
                      resetForm();
                      setShowModal(false);
                    }
                  } else {
                    resetForm();
                    setShowModal(false);
                  }
                }}
              >
                ×
              </button>
            </div>

            {/* Modal Content */}
            <div style={styles.modalContent}>
              {error && (
                <div style={{ ...styles.alert, ...styles.alertError, marginBottom: '20px' }}>
                  ⚠️ {error}
                </div>
              )}

              {success && (
                <div style={{ ...styles.alert, ...styles.alertSuccess, marginBottom: '20px' }}>
                  ✅ {success}
                </div>
              )}

              {/* Step 1: Customer Details */}
              {modalStep === 1 && (
                <div style={styles.stepContent}>
                  <div style={styles.formGrid}>
                    <div style={styles.formField}>
                      <label style={styles.label}>Customer Name *</label>
                      <input
                        style={{ ...styles.input, borderColor: customerErrors.name ? '#ef4444' : '#334155' }}
                        value={customer.name}
                        onChange={(e) => setCustomer({ ...customer, name: e.target.value })}
                        placeholder="Enter customer / company name"
                      />
                      {customerErrors.name && (
                        <span style={styles.errorText}>{customerErrors.name}</span>
                      )}
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>Attn (Contact Person)</label>
                      <input
                        style={styles.input}
                        value={customer.attn || ''}
                        onChange={(e) => setCustomer({ ...customer, attn: e.target.value })}
                        placeholder="e.g. Mr. John Tan"
                      />
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>Tel (+65) *</label>
                      <SgPhoneInput
                        value={customer.phone}
                        onChange={(val) => setCustomer({ ...customer, phone: val })}
                        placeholder="8 digits (e.g. 98604001)"
                        style={{ borderColor: customerErrors.phone ? '#ef4444' : '#334155' }}
                      />
                      {customerErrors.phone && (
                        <span style={styles.errorText}>{customerErrors.phone}</span>
                      )}
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>Email</label>
                      <input
                        style={{ ...styles.input, borderColor: customerErrors.email ? '#ef4444' : '#334155' }}
                        type="email"
                        value={customer.email}
                        onChange={(e) => setCustomer({ ...customer, email: e.target.value })}
                        placeholder="email@example.com"
                      />
                      {customerErrors.email && (
                        <span style={styles.errorText}>{customerErrors.email}</span>
                      )}
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>Address</label>
                      <input
                        style={styles.input}
                        value={customer.address}
                        onChange={(e) => setCustomer({ ...customer, address: e.target.value })}
                        placeholder="Enter address"
                      />
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>Your PO No.</label>
                      <input
                        style={styles.input}
                        value={yourPoNo}
                        onChange={(e) => setYourPoNo(e.target.value)}
                        placeholder="Customer Purchase Order No."
                      />
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>Our DO No.</label>
                      <input
                        style={styles.input}
                        value={ourDoNo}
                        onChange={(e) => setOurDoNo(e.target.value)}
                        placeholder="Delivery Order No."
                      />
                    </div>

                    <div style={styles.formField}>
                      <label style={styles.label}>UEN / GSTIN (Optional)</label>
                      <input
                        style={styles.input}
                        value={customer.gstin}
                        onChange={(e) => setCustomer({ ...customer, gstin: e.target.value.toUpperCase() })}
                        placeholder="Registration / Tax ID"
                      />
                    </div>
                  </div>

                  <div style={styles.dateSection}>
                    <div style={styles.dateField}>
                      <label style={styles.label}>Invoice Date</label>
                      <input
                        type="date"
                        style={styles.dateInput}
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                      />
                    </div>
                    <div style={styles.dateField}>
                      <label style={styles.label}>Due Date</label>
                      <input
                        type="date"
                        style={styles.dateInput}
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        min={invoiceDate}
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Step 2: Add Products / Items Manually */}
              {modalStep === 2 && (
                <div style={styles.stepContent}>
                  {/* Manual Item Entry (Changeable Sell Price) */}
                  <div style={{
                    backgroundColor: "#1e293b",
                    padding: "16px",
                    borderRadius: "10px",
                    border: "1px solid #334155",
                    marginBottom: "16px"
                  }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                      <div style={{ fontSize: "13px", fontWeight: "600", color: "#38bdf8" }}>
                        ➕ Add Item Manually (Changeable Sell Price)
                      </div>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "12px", color: applyGst ? "#34d399" : "#94a3b8", cursor: "pointer", backgroundColor: "#0f172a", padding: "5px 10px", borderRadius: "6px", border: `1px solid ${applyGst ? "#10b981" : "#334155"}` }}>
                        <input
                          type="checkbox"
                          checked={applyGst}
                          onChange={(e) => handleToggleInvoiceGst(e.target.checked)}
                        />
                        Charge GST ({globalGstRate}%) on Invoice
                      </label>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "3fr 1.1fr 0.8fr 0.8fr 0.8fr", gap: "12px", width: "100%", boxSizing: "border-box" }}>
                      <div>
                        <label style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>Item Name / Description *</label>
                        <textarea
                          rows={2}
                          style={{
                            ...styles.input,
                            width: "100%",
                            boxSizing: "border-box",
                            minHeight: "38px",
                            padding: "6px 8px",
                            resize: "vertical",
                            lineHeight: "1.4",
                            wordBreak: "break-word",
                            whiteSpace: "pre-wrap"
                          }}
                          placeholder="e.g. Electrical Installation & Wiring"
                          value={manualItem.name}
                          onChange={(e) => setManualItem({ ...manualItem, name: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>Sell Price (SGD $) *</label>
                        <input
                          type="number"
                          step="0.01"
                          style={{ ...styles.input, width: "100%", boxSizing: "border-box" }}
                          placeholder="0.00"
                          value={manualItem.price}
                          onChange={(e) => setManualItem({ ...manualItem, price: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>Qty</label>
                        <input
                          type="number"
                          min="0"
                          style={{ ...styles.input, width: "100%", boxSizing: "border-box" }}
                          value={manualItem.quantity}
                          onChange={(e) => setManualItem({ ...manualItem, quantity: e.target.value })}
                          onBlur={(e) => {
                            const v = parseInt(e.target.value);
                            setManualItem({ ...manualItem, quantity: isNaN(v) || v < 1 ? 1 : v });
                          }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>Unit</label>
                        <input
                          style={{ ...styles.input, width: "100%", boxSizing: "border-box" }}
                          placeholder="nos"
                          value={manualItem.unit}
                          onChange={(e) => setManualItem({ ...manualItem, unit: e.target.value })}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: "11px", color: "#94a3b8", display: "block", marginBottom: "4px" }}>GST %</label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          style={{ ...styles.input, width: "100%", boxSizing: "border-box" }}
                          value={manualItem.gst}
                          onChange={(e) => setManualItem({ ...manualItem, gst: e.target.value })}
                        />
                      </div>
                    </div>

                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "12px" }}>
                      <button
                        type="button"
                        onClick={addManualItem}
                        style={{
                          backgroundColor: "#2563eb",
                          color: "#fff",
                          border: "none",
                          padding: "8px 16px",
                          borderRadius: "6px",
                          cursor: "pointer",
                          fontSize: "12px",
                          fontWeight: "600",
                        }}
                      >
                        + Add to Invoice
                      </button>
                    </div>
                  </div>

                  {/* Products Table */}
                  {items.length > 0 && (
                    <div style={styles.tableContainer}>
                      <table style={styles.table}>
                        <thead>
                          <tr>
                            <th style={styles.th}>Product / Item Name</th>
                            <th style={styles.th}>Unit</th>
                            <th style={styles.th}>Sell Price (SGD)</th>
                            <th style={styles.th}>Qty</th>
                            <th style={styles.th}>GST%</th>
                            <th style={styles.th}>Total</th>
                            <th style={styles.th}>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item, index) => (
                            <tr key={index}>
                              <td style={styles.td}>
                                <textarea
                                  rows={2}
                                  style={{
                                    ...styles.input,
                                    width: "100%",
                                    boxSizing: "border-box",
                                    padding: '6px 8px',
                                    fontSize: '12px',
                                    resize: "vertical",
                                    lineHeight: "1.4",
                                    wordBreak: "break-word",
                                    whiteSpace: "pre-wrap"
                                  }}
                                  value={item.name}
                                  onChange={(e) => changeItemName(index, e.target.value)}
                                />
                                {item.model && <small style={styles.modelText}>{item.model}</small>}
                              </td>
                              <td style={styles.td}>
                                <input
                                  style={{ ...styles.qtyInput, width: '60px' }}
                                  value={item.unit || 'nos'}
                                  onChange={(e) => changeUnit(index, e.target.value)}
                                  placeholder="nos"
                                />
                              </td>
                              <td style={styles.td}>
                                <input
                                  type="number"
                                  step="0.01"
                                  style={{ ...styles.qtyInput, width: '90px', textAlign: 'right' }}
                                  value={item.price}
                                  onChange={(e) => changePrice(index, e.target.value)}
                                  title="Changeable sell price"
                                />
                              </td>
                              <td style={styles.td}>
                                <input
                                  type="number"
                                  style={styles.qtyInput}
                                  value={item.quantity}
                                  min="0"
                                  onChange={(e) => changeQty(index, e.target.value)}
                                  onBlur={(e) => {
                                    const v = parseInt(e.target.value);
                                    changeQty(index, isNaN(v) || v < 1 ? 1 : v);
                                  }}
                                />
                              </td>
                              <td style={styles.td}>
                                <input
                                  type="number"
                                  step="0.1"
                                  min="0"
                                  max="100"
                                  style={{ ...styles.qtyInput, width: '64px', textAlign: 'right' }}
                                  value={item.gst ?? 0}
                                  onChange={(e) => changeGst(index, e.target.value)}
                                  title="GST Rate (%)"
                                />
                              </td>
                              <td style={styles.td}>${((parseFloat(item.price) || 0) * (parseInt(item.quantity) || 0)).toFixed(2)}</td>
                              <td style={styles.td}>
                                <button style={styles.deleteBtn} onClick={() => removeItem(index)}>
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {items.length === 0 && (
                    <div style={styles.emptyState}>
                      <p>No products added yet. Enter item details above to add items to invoice.</p>
                    </div>
                  )}
                </div>
              )}

              {/* Step 3: Payment & Summary */}
              {modalStep === 3 && (
                <div style={styles.stepContent}>
                  {/* Payment & Banking Details Container */}
                  <div style={styles.paymentSection}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <h4 style={{ ...styles.sectionTitle, margin: 0 }}>Payment &amp; Banking Details</h4>
                      <span style={{ fontSize: '12px', color: '#94a3b8', background: '#1e293b', padding: '4px 10px', borderRadius: '4px', border: '1px solid #334155' }}>
                        Configured for OCBC Singapore &amp; Intermediary Bank
                      </span>
                    </div>

                    {/* Card 1: Payment & Account Information */}
                    <div style={styles.bankCard}>
                      <div style={styles.bankCardHeader}>
                        <span style={styles.bankCardBadge}>1</span>
                        <h5 style={styles.bankCardTitle}>Payment &amp; Account Settings</h5>
                      </div>
                      <div style={styles.bankCardGrid}>
                        <div style={styles.formField}>
                          <label style={styles.label}>Payment Method</label>
                          <select
                            style={styles.select}
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value)}
                          >
                            <option value="cash">Cash</option>
                            <option value="paynow">PayNow</option>
                            <option value="bank_transfer">Bank Transfer</option>
                            <option value="online">Online</option>
                          </select>
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>Payment Status</label>
                          <select
                            style={styles.select}
                            value={paymentStatus}
                            onChange={(e) => setPaymentStatus(e.target.value)}
                          >
                            <option value="unpaid">Unpaid</option>
                            <option value="paid">Paid</option>
                            <option value="partial">Partial</option>
                          </select>
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>Account Name</label>
                          <input
                            style={styles.input}
                            value={accountName}
                            onChange={(e) => setAccountName(e.target.value)}
                            placeholder="PowerQ Max Engineering Pte Ltd"
                          />
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>Account Number</label>
                          <input
                            style={styles.input}
                            value={accountNo}
                            onChange={(e) => setAccountNo(e.target.value)}
                            placeholder="Enter bank account number"
                          />
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>PayNow (UEN)</label>
                          <input
                            style={styles.input}
                            value={paynowUen}
                            onChange={(e) => setPaynowUen(e.target.value)}
                            placeholder="202649167W"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Card 2: Beneficiary Bank Information (OCBC Singapore) */}
                    <div style={{ ...styles.bankCard, marginTop: '16px' }}>
                      <div style={styles.bankCardHeader}>
                        <span style={styles.bankCardBadge}>2</span>
                        <h5 style={styles.bankCardTitle}>Beneficiary Bank Information (OCBC Singapore)</h5>
                      </div>
                      <div style={styles.bankCardGrid}>
                        <div style={{ ...styles.formField, gridColumn: 'span 2' }}>
                          <label style={styles.label}>Bank Name</label>
                          <input
                            style={styles.input}
                            value={bankName}
                            onChange={(e) => setBankName(e.target.value)}
                            placeholder="Oversea-Chinese Banking Corporation Limited Singapore"
                          />
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>OCBC Bank Code</label>
                          <input
                            style={styles.input}
                            value={bankCode}
                            onChange={(e) => setBankCode(e.target.value)}
                            placeholder="7339"
                          />
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>OCBC Branch Code</label>
                          <input
                            style={styles.input}
                            value={branchCode}
                            onChange={(e) => setBranchCode(e.target.value)}
                            placeholder="First 3 digits of your account number"
                          />
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>SWIFT / BIC Code</label>
                          <input
                            style={styles.input}
                            value={swiftCode}
                            onChange={(e) => setSwiftCode(e.target.value)}
                            placeholder="OCBCSGSG"
                          />
                        </div>

                        <div style={{ ...styles.formField, gridColumn: 'span 2' }}>
                          <label style={styles.label}>OCBC Bank Address</label>
                          <textarea
                            style={{ ...styles.input, minHeight: '60px', resize: 'vertical' }}
                            value={bankAddress}
                            onChange={(e) => setBankAddress(e.target.value)}
                            placeholder="OCBC Bank, 65 Chulia Street, OCBC Centre, Singapore 049513"
                            rows={3}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Card 3: Intermediary Bank Information (for TT in USD) */}
                    <div style={{ ...styles.bankCard, marginTop: '16px' }}>
                      <div style={styles.bankCardHeader}>
                        <span style={styles.bankCardBadge}>3</span>
                        <h5 style={styles.bankCardTitle}>Intermediary Bank (for Telegraphic Transfer in USD)</h5>
                      </div>
                      <div style={styles.bankCardGrid}>
                        <div style={styles.formField}>
                          <label style={styles.label}>Intermediary Bank</label>
                          <input
                            style={styles.input}
                            value={intermediaryBank}
                            onChange={(e) => setIntermediaryBank(e.target.value)}
                            placeholder="JP Morgan Chase Bank, New York, USA (for Telegraphic Transfer in USD)"
                          />
                        </div>

                        <div style={styles.formField}>
                          <label style={styles.label}>Intermediary SWIFT BIC Code</label>
                          <input
                            style={styles.input}
                            value={intermediarySwiftCode}
                            onChange={(e) => setIntermediarySwiftCode(e.target.value)}
                            placeholder="CHASUS33"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Transaction Type */}
                  <div style={styles.transactionSection}>
                    <h4 style={styles.sectionTitle}>GST Application</h4>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px", padding: "10px 14px", backgroundColor: "#0f172a", border: "1px solid #334155", borderRadius: "8px" }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: "8px", fontSize: "13px", color: applyGst ? "#34d399" : "#cbd5e1", fontWeight: "600", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={applyGst}
                          onChange={(e) => handleToggleInvoiceGst(e.target.checked)}
                        />
                        Apply {globalGstRate}% GST to this Invoice
                      </label>
                      <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                        {applyGst ? "Tax Code: SR (Standard-Rated)" : "Tax Code: ZR (Zero-Rated / No GST)"}
                      </span>
                    </div>
                  </div>

                  {/* Summary */}
                  {items.length > 0 && (
                    <div style={styles.summarySection}>
                      <h4 style={styles.summaryTitle}>Summary</h4>

                      <div style={styles.summaryRow}>
                        <span>Subtotal:</span>
                        <span>${subtotal.toFixed(2)}</span>
                      </div>

                      <div style={styles.discountRow}>
                        <select
                          style={styles.discountTypeSelect}
                          value={discountType}
                          onChange={(e) => {
                            setDiscountType(e.target.value);
                            setDiscount(0);
                          }}
                        >
                          <option value="fixed">Fixed ($)</option>
                          <option value="percentage">Percentage (%)</option>
                        </select>
                        <input
                          type="number"
                          style={styles.discountInput}
                          placeholder={discountType === "fixed" ? "Discount amount" : "Discount %"}
                          value={discount}
                          min="0"
                          max={discountType === "percentage" ? "100" : subtotal}
                          step={discountType === "fixed" ? "1" : "0.1"}
                          onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                        />
                      </div>

                      {discountAmount > 0 && (
                        <div style={styles.summaryRow}>
                          <span>Discount:</span>
                          <span style={styles.discountAmount}>-${discountAmount.toFixed(2)}</span>
                        </div>
                      )}

                      <div style={styles.summaryRow}>
                        <span>Taxable Amount:</span>
                        <span>${taxableAmount.toFixed(2)}</span>
                      </div>

                      {Object.keys(gstDetails).length > 0 && (
                        <>
                          <hr style={styles.divider} />
                          <h5 style={styles.gstTitle}>GST Breakdown</h5>
                          {Object.entries(gstDetails).map(([rate, details]) => (
                            parseFloat(rate) > 0 ? (
                              <div key={rate} style={styles.gstRow}>
                                <span>GST @{rate}%:</span>
                                <span style={{ color: '#fbbf24', fontWeight: '600' }}>
                                  ${(details.cgst + details.sgst + details.igst).toFixed(2)}
                                </span>
                              </div>
                            ) : null
                          ))}
                        </>
                      )}

                      <div style={styles.totalRow}>
                        <span>Total:</span>
                        <span style={styles.totalAmount}>${total.toFixed(2)}</span>
                      </div>

                      <div style={styles.amountWords}>
                        <strong>Amount in Words:</strong> {numberToWords(total)} Only
                      </div>
                    </div>
                  )}

                  {/* Terms & Conditions */}
                  <div style={styles.notesSection}>
                    <TermsConditionsEditor
                      value={notes}
                      onChange={setNotes}
                      title="Terms & Conditions"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div style={styles.modalFooter}>
              {modalStep > 1 && (
                <button
                  style={styles.backButton}
                  onClick={handleBackStep}
                >
                  Back
                </button>
              )}

              {modalStep < 3 ? (
                <button
                  style={styles.nextButton}
                  onClick={handleNextStep}
                  disabled={modalStep === 2 && items.length === 0}
                >
                  Next
                </button>
              ) : (
                <button
                  style={styles.saveButton}
                  onClick={saveInvoice}
                  disabled={loading || items.length === 0}
                >
                  {loading
                    ? (editingInvoiceId ? "Updating..." : "Creating...")
                    : (editingInvoiceId ? "Update Invoice" : "Save Invoice")}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const styles = {
  container: {
    padding: "24px 28px",
    color: "#f8fafc",
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    backgroundColor: "#0f172a",
    minHeight: "100vh",
    boxSizing: "border-box",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: "18px",
    flexWrap: "wrap",
    gap: "12px",
  },
  title: {
    fontSize: "24px",
    fontWeight: "800",
    color: "#f8fafc",
    margin: 0,
  },
  kpiCard: {
    backgroundColor: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "12px",
    padding: "16px 18px",
    display: "flex",
    alignItems: "center",
    gap: "14px",
  },
  kpiIcon: {
    width: "44px",
    height: "44px",
    borderRadius: "12px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  kpiLabel: {
    fontSize: "11px",
    color: "#94a3b8",
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: "0.4px",
  },
  kpiVal: {
    fontSize: "21px",
    fontWeight: "800",
    color: "#f8fafc",
    marginTop: "2px",
  },
  kpiSub: {
    fontSize: "11px",
    color: "#64748b",
  },
  listTableContainer: {
    backgroundColor: "#1e293b",
    borderRadius: "12px",
    border: "1px solid #334155",
    overflowX: "auto",
  },
  listTh: {
    padding: "12px 14px",
    backgroundColor: "#111827",
    color: "#94a3b8",
    fontSize: "11px",
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: "0.45px",
    borderBottom: "1px solid #334155",
    textAlign: "left",
    whiteSpace: "nowrap",
  },
  authMessage: {
    background: "#1e293b",
    padding: "40px",
    borderRadius: "12px",
    textAlign: "center",
    maxWidth: "400px",
    margin: "100px auto",
  },
  createButton: {
    background: "#2563eb",
    color: "#fff",
    padding: "10px 18px",
    border: "none",
    borderRadius: "8px",
    fontSize: "13px",
    fontWeight: "600",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
  },
  filterBar: {
    display: "grid",
    gridTemplateColumns: "2fr 1fr 1fr 1fr 1fr auto",
    gap: "12px",
    marginBottom: "16px",
    padding: "14px 16px",
    backgroundColor: "#1e293b",
    borderRadius: "12px",
    border: "1px solid #334155",
  },
  searchBox: {
    position: "relative",
  },
  searchInput: {
    width: "100%",
    padding: "10px 12px",
    paddingRight: "35px",
    backgroundColor: "#0f172a",
    border: "1px solid #334155",
    color: "#fff",
    borderRadius: "6px",
    fontSize: "14px",
    outline: "none",
    transition: "border-color 0.2s",
    boxSizing: "border-box",
    ":focus": {
      borderColor: "#3b82f6",
    },
  },
  clearSearch: {
    position: "absolute",
    right: "8px",
    top: "50%",
    transform: "translateY(-50%)",
    background: "none",
    border: "none",
    color: "#94a3b8",
    fontSize: "20px",
    cursor: "pointer",
    padding: "0 4px",
    ":hover": {
      color: "#fff",
    },
  },
  filterInput: {
    padding: "10px",
    backgroundColor: "#0f172a",
    border: "1px solid #334155",
    color: "#fff",
    borderRadius: "6px",
    fontSize: "14px",
    outline: "none",
  },
  filterSelect: {
    padding: "10px",
    backgroundColor: "#0f172a",
    border: "1px solid #334155",
    color: "#fff",
    borderRadius: "6px",
    fontSize: "14px",
    outline: "none",
    cursor: "pointer",
  },
  resetButton: {
    padding: "10px 16px",
    backgroundColor: "#475569",
    border: "none",
    color: "#fff",
    borderRadius: "6px",
    fontSize: "14px",
    fontWeight: "500",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#64748b",
    },
  },
  resultsCount: {
    marginBottom: "12px",
    color: "#94a3b8",
    fontSize: "14px",
  },
  modalOverlay: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0, 0, 0, 0.75)",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 9999,
    padding: "20px",
  },
  modal: {
    background: "#1e293b",
    borderRadius: "12px",
    width: "100%",
    maxWidth: "1000px",
    maxHeight: "90vh",
    overflow: "hidden",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.3)",
  },
  modalHeader: {
    padding: "20px 24px",
    borderBottom: "1px solid #334155",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    fontSize: "20px",
    fontWeight: "600",
    color: "#fff",
    margin: 0,
  },
  stepIndicator: {
    color: "#94a3b8",
    fontSize: "14px",
  },
  closeButton: {
    background: "none",
    border: "none",
    color: "#94a3b8",
    fontSize: "24px",
    cursor: "pointer",
    padding: "0 8px",
    ":hover": {
      color: "#fff",
    },
  },
  modalContent: {
    padding: "24px",
    overflowY: "auto",
    flex: 1,
  },
  modalFooter: {
    padding: "20px 24px",
    borderTop: "1px solid #334155",
    display: "flex",
    justifyContent: "flex-end",
    gap: "12px",
  },
  stepContent: {
    display: "flex",
    flexDirection: "column",
    gap: "24px",
  },
  formGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
    gap: "16px",
  },
  formField: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  label: {
    color: "#e2e8f0",
    fontSize: "14px",
    fontWeight: "500",
  },
  input: {
    padding: "10px 12px",
    borderRadius: "6px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    fontSize: "14px",
    outline: "none",
    transition: "border-color 0.2s",
    ":focus": {
      borderColor: "#3b82f6",
    },
  },
  select: {
    padding: "10px 12px",
    borderRadius: "6px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    fontSize: "14px",
    outline: "none",
  },
  alert: {
    padding: '12px',
    borderRadius: '5px',
    fontWeight: 'bold',
  },
  alertError: {
    background: '#f8d7da',
    color: '#721c24',
    border: '1px solid #f5c6cb',
  },
  alertSuccess: {
    background: '#d4edda',
    color: '#155724',
    border: '1px solid #c3e6cb',
  },
  errorText: {
    color: "#ef4444",
    fontSize: "12px",
    marginTop: "4px",
  },
  dateSection: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))",
    gap: "16px",
    marginTop: "8px",
  },
  dateField: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  dateInput: {
    padding: "10px 12px",
    borderRadius: "6px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    fontSize: "14px",
  },
  searchWrapper: {
    position: "relative",
  },
  searchContainer: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    marginBottom: "8px",
  },
  loadingText: {
    color: "#94a3b8",
    fontSize: "14px",
  },
  searchError: {
    color: "#ef4444",
    fontSize: "14px",
    padding: "8px 12px",
    backgroundColor: "rgba(239, 68, 68, 0.1)",
    borderRadius: "6px",
    marginBottom: "8px",
  },
  dropdown: {
    position: "absolute",
    background: "#1e293b",
    color: "#fff",
    width: "100%",
    marginTop: "4px",
    borderRadius: "6px",
    border: "1px solid #334155",
    maxHeight: "300px",
    overflowY: "auto",
    zIndex: 1001,
    boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.5)",
  },
  dropdownItem: {
    padding: "12px 16px",
    cursor: "pointer",
    borderBottom: "1px solid #334155",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#2d3a4f",
    },
  },
  productInfo: {
    display: "flex",
    flexDirection: "column",
  },
  productModel: {
    fontSize: "12px",
    color: "#94a3b8",
    marginLeft: "4px",
  },
  productType: {
    fontSize: "12px",
    color: "#94a3b8",
  },
  productPrice: {
    fontWeight: "600",
    color: "#22c55e",
    display: "flex",
    alignItems: "center",
    gap: "8px",
  },
  stockInfo: {
    fontSize: "12px",
    marginLeft: "8px",
  },
  tableContainer: {
    overflowX: "auto",
    marginTop: "16px",
    maxHeight: "400px",
    overflowY: "auto",
    border: "1px solid #334155",
    borderRadius: "6px",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: "14px",
  },
  th: {
    textAlign: "left",
    padding: "12px 8px",
    borderBottom: "2px solid #334155",
    color: "#94a3b8",
    fontWeight: "600",
    position: "sticky",
    top: 0,
    backgroundColor: "#1e293b",
  },
  td: {
    padding: "12px 8px",
    borderBottom: "1px solid #334155",
  },
  modelText: {
    color: "#94a3b8",
    fontSize: "12px",
  },
  qtyInput: {
    width: "60px",
    padding: "6px",
    borderRadius: "4px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    textAlign: "center",
  },
  deleteBtn: {
    background: "#ef4444",
    color: "#fff",
    border: "none",
    padding: "6px 12px",
    cursor: "pointer",
    borderRadius: "4px",
    fontSize: "12px",
    fontWeight: "500",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#dc2626",
    },
  },
  paymentSection: {
    background: "#0f172a",
    padding: "20px",
    borderRadius: "8px",
    border: "1px solid #334155",
  },
  sectionTitle: {
    color: "#e2e8f0",
    fontSize: "16px",
    fontWeight: "600",
    marginBottom: "16px",
  },
  paymentGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: "16px",
  },
  bankCard: {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: "8px",
    padding: "16px",
  },
  bankCardHeader: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    marginBottom: "14px",
  },
  bankCardBadge: {
    background: "#0284c7",
    color: "#ffffff",
    width: "22px",
    height: "22px",
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: "12px",
    fontWeight: "bold",
  },
  bankCardTitle: {
    color: "#e2e8f0",
    fontSize: "14px",
    fontWeight: "600",
    margin: 0,
  },
  bankCardGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: "14px",
  },
  transactionSection: {
    background: "#0f172a",
    padding: "20px",
    borderRadius: "8px",
  },
  transactionToggle: {
    display: "flex",
    gap: "24px",
  },
  radioLabel: {
    display: "flex",
    alignItems: "center",
    gap: "8px",
    color: "#e2e8f0",
    fontSize: "14px",
    cursor: "pointer",
  },
  summarySection: {
    background: "#0f172a",
    padding: "16px",
    borderRadius: "8px",
    marginTop: "16px",
  },
  summaryTitle: {
    color: "#e2e8f0",
    fontSize: "16px",
    fontWeight: "600",
    marginBottom: "12px",
  },
  summaryRow: {
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "8px",
    color: "#e2e8f0",
  },
  discountRow: {
    display: "flex",
    gap: "8px",
    marginBottom: "8px",
  },
  discountTypeSelect: {
    padding: "8px",
    borderRadius: "4px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    fontSize: "14px",
    flex: 1,
  },
  discountInput: {
    padding: "8px",
    borderRadius: "4px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    fontSize: "14px",
    flex: 2,
  },
  discountAmount: {
    color: "#ef4444",
  },
  totalRow: {
    display: "flex",
    justifyContent: "space-between",
    marginTop: "12px",
    paddingTop: "12px",
    borderTop: "2px solid #334155",
    fontSize: "16px",
    fontWeight: "600",
    color: "#fff",
  },
  totalAmount: {
    color: "#22c55e",
  },
  divider: {
    border: "none",
    borderTop: "1px solid #334155",
    margin: "12px 0",
  },
  gstTitle: {
    color: "#e2e8f0",
    fontSize: "14px",
    fontWeight: "600",
    marginBottom: "8px",
  },
  gstRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: "13px",
    color: "#94a3b8",
    marginBottom: "4px",
  },
  notesSection: {
    display: "flex",
    flexDirection: "column",
    gap: "8px",
    marginTop: "16px",
  },
  notesInput: {
    padding: "12px",
    borderRadius: "6px",
    border: "1px solid #334155",
    backgroundColor: "#0f172a",
    color: "#fff",
    fontSize: "14px",
    resize: "vertical",
    outline: "none",
    ":focus": {
      borderColor: "#3b82f6",
    },
  },
  emptyState: {
    textAlign: "center",
    padding: "40px",
    color: "#94a3b8",
    backgroundColor: "#0f172a",
    borderRadius: "8px",
  },
  loadingState: {
    textAlign: "center",
    padding: "40px",
    color: "#94a3b8",
  },
  nextButton: {
    background: "#3b82f6",
    color: "#fff",
    padding: "10px 24px",
    border: "none",
    borderRadius: "6px",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#2563eb",
    },
    ":disabled": {
      backgroundColor: "#64748b",
      cursor: "not-allowed",
    },
  },
  backButton: {
    background: "#64748b",
    color: "#fff",
    padding: "10px 24px",
    border: "none",
    borderRadius: "6px",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#475569",
    },
  },
  saveButton: {
    background: "#22c55e",
    color: "#fff",
    padding: "10px 24px",
    border: "none",
    borderRadius: "6px",
    fontSize: "14px",
    fontWeight: "600",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":disabled": {
      backgroundColor: "#94a3b8",
      cursor: "not-allowed",
    },
    ":hover:not(:disabled)": {
      backgroundColor: "#16a34a",
    },
  },
  actionButtons: {
    display: "flex",
    gap: "6px",
    flexWrap: "wrap",
  },
  viewButton: {
    background: "#3b82f6",
    color: "#fff",
    border: "none",
    padding: "4px 8px",
    borderRadius: "4px",
    fontSize: "12px",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#2563eb",
    },
  },
  printButton: {
    background: "#64748b",
    color: "#fff",
    border: "none",
    padding: "8px 16px",
    borderRadius: "4px",
    fontSize: "14px",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":hover": {
      backgroundColor: "#475569",
    },
  },
  pagination: {
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    gap: "20px",
    marginTop: "20px",
    padding: "10px",
  },
  pageButton: {
    background: "#334155",
    color: "#fff",
    border: "none",
    padding: "8px 16px",
    borderRadius: "4px",
    fontSize: "14px",
    cursor: "pointer",
    transition: "background-color 0.2s",
    ":disabled": {
      backgroundColor: "#1e293b",
      color: "#64748b",
      cursor: "not-allowed",
    },
    ":hover:not(:disabled)": {
      backgroundColor: "#475569",
    },
  },
  pageInfo: {
    color: "#94a3b8",
    fontSize: "14px",
  },
  statusBadge: {
    padding: "4px 8px",
    borderRadius: "4px",
    fontSize: "12px",
    fontWeight: "500",
    color: "#fff",
    display: "inline-block",
  },
  viewCompanyHeader: {
    textAlign: "center",
    marginBottom: "24px",
    padding: "16px",
    background: "#0f172a",
    borderRadius: "8px",
    border: "1px solid #334155",
  },
  viewTwoColumn: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "20px",
    marginBottom: "24px",
  },
  viewColumn: {
    width: "100%",
  },
  viewSection: {
    marginBottom: "20px",
  },
  viewSectionTitle: {
    color: "#e2e8f0",
    fontSize: "16px",
    fontWeight: "600",
    marginBottom: "10px",
  },
  viewCard: {
    background: "#0f172a",
    padding: "16px",
    borderRadius: "8px",
    border: "1px solid #334155",
  },
  viewSummary: {
    background: "#0f172a",
    padding: "20px",
    borderRadius: "8px",
    marginBottom: "20px",
    border: "1px solid #334155",
  },
  viewSummaryItem: {
    display: "flex",
    justifyContent: "space-between",
    marginBottom: "8px",
    color: "#e2e8f0",
  },
  viewTotal: {
    marginTop: "12px",
    paddingTop: "12px",
    borderTop: "2px solid #334155",
    fontSize: "18px",
    fontWeight: "600",
    color: "#22c55e",
  },
  viewAmountWords: {
    marginTop: "12px",
    paddingTop: "8px",
    color: "#94a3b8",
    fontSize: "14px",
    fontStyle: "italic",
  },
  viewActions: {
    display: "flex",
    justifyContent: "flex-end",
    gap: "10px",
    marginTop: "20px",
  },
  statusUpdateSection: {
    background: "#0f172a",
    padding: "16px",
    borderRadius: "8px",
    marginBottom: "20px",
    border: "1px solid #334155",
  },
  statusUpdateRow: {
    display: "grid",
    gridTemplateColumns: "repeat(2, 1fr)",
    gap: "16px",
  },
  statusUpdateField: {
    display: "flex",
    flexDirection: "column",
    gap: "4px",
  },
  statusSelect: {
    padding: "8px",
    borderRadius: "4px",
    border: "1px solid #334155",
    backgroundColor: "#1e293b",
    color: "#fff",
    fontSize: "14px",
    outline: "none",
  },
  amountWords: {
    marginTop: "8px",
    color: "#94a3b8",
    fontSize: "14px",
    fontStyle: "italic",
  },
};

export default InvoicePage;