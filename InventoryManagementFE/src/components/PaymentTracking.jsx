import React, { useState, useEffect, useMemo, useRef } from "react";
import axios from "axios";
import {
  FaPlus,
  FaReceipt,
  FaCalendarDay,
  FaCalendarAlt,
  FaSearch,
  FaFilter,
  FaDownload,
  FaEdit,
  FaTrash,
  FaTimes,
  FaCheck,
  FaTruck,
  FaMoneyBillWave,
  FaCreditCard,
  FaFilePdf,
  FaImage,
  FaPaperclip,
  FaUndo,
  FaInfoCircle,
  FaExternalLinkAlt,
  FaChartPie
} from "react-icons/fa";

const BASE_URL = "http://localhost:5000";

const api = axios.create({
  baseURL: `${BASE_URL}/api`,
  withCredentials: true,
});

const DEFAULT_CATEGORIES = [
  "Office Supplies",
  "Food & Refreshments",
  "Travel & Transport",
  "Utilities & Bills",
  "Maintenance & Repairs",
  "Fuel & Vehicle",
  "Tools & Hardware",
  "Miscellaneous"
];

const CATEGORY_COLORS = {
  "Office Supplies": { bg: "rgba(59, 130, 246, 0.15)", text: "#60a5fa", border: "#2563eb" },
  "Food & Refreshments": { bg: "rgba(249, 115, 22, 0.15)", text: "#fb923c", border: "#ea580c" },
  "Travel & Transport": { bg: "rgba(16, 185, 129, 0.15)", text: "#34d399", border: "#059669" },
  "Utilities & Bills": { bg: "rgba(139, 92, 246, 0.15)", text: "#a78bfa", border: "#7c3aed" },
  "Maintenance & Repairs": { bg: "rgba(6, 182, 212, 0.15)", text: "#22d3ee", border: "#0891b2" },
  "Fuel & Vehicle": { bg: "rgba(239, 68, 68, 0.15)", text: "#f87171", border: "#dc2626" },
  "Tools & Hardware": { bg: "rgba(234, 179, 8, 0.15)", text: "#facc15", border: "#ca8a04" },
  "Miscellaneous": { bg: "rgba(100, 116, 139, 0.15)", text: "#94a3b8", border: "#475569" },
};

const getCategoryStyle = (cat) => {
  return CATEGORY_COLORS[cat] || { bg: "rgba(148, 163, 184, 0.15)", text: "#cbd5e1", border: "#475569" };
};

const PaymentTracking = () => {
  // Navigation tabs: "expenses" (default) or "suppliers"
  const [activeTab, setActiveTab] = useState("expenses");

  // ==========================================
  // EXPENSES STATE
  // ==========================================
  const [expenses, setExpenses] = useState([]);
  const [expenseSummary, setExpenseSummary] = useState({
    today_total: 0,
    today_count: 0,
    month_total: 0,
    month_count: 0,
    overall_total: 0,
    overall_count: 0,
    category_summary: []
  });
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [loadingExpenses, setLoadingExpenses] = useState(false);
  const [expenseError, setExpenseError] = useState("");
  const [expenseSuccess, setExpenseSuccess] = useState("");

  // Filters state
  const [filterType, setFilterType] = useState("all"); // "all", "daily", "monthly", "custom"
  const [selectedDay, setSelectedDay] = useState(() => new Date().toISOString().split("T")[0]);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [customRange, setCustomRange] = useState({ from: "", to: "" });
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedMethod, setSelectedMethod] = useState("all");
  const [expenseSearch, setExpenseSearch] = useState("");

  // Pagination for expenses
  const [expensePage, setExpensePage] = useState(1);
  const [expenseItemsPerPage] = useState(10);

  // Add / Edit Expense Modal state
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [isEditingExpense, setIsEditingExpense] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState(null);
  const [expenseFormData, setExpenseFormData] = useState({
    amount: "",
    description: "",
    expense_date: new Date().toISOString().split("T")[0],
    category: "Office Supplies",
    payment_method: "Cash",
    reference_number: "",
    notes: ""
  });
  const [selectedBillFile, setSelectedBillFile] = useState(null);
  const [existingBillAttachment, setExistingBillAttachment] = useState(null);
  const [existingBillOriginalName, setExistingBillOriginalName] = useState(null);
  const [removeExistingBill, setRemoveExistingBill] = useState(false);
  const [isSubmittingExpense, setIsSubmittingExpense] = useState(false);
  const fileInputRef = useRef(null);

  // Bill Viewer Modal state
  const [viewingBillExpense, setViewingBillExpense] = useState(null);

  // ==========================================
  // EXISTING SUPPLIER PAYMENT TRACKING STATE
  // ==========================================
  const [suppliers, setSuppliers] = useState([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(false);
  const [supplierError, setSupplierError] = useState(null);
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [showSupplierPaymentPopup, setShowSupplierPaymentPopup] = useState(false);
  const [showSupplierDetailsPopup, setShowSupplierDetailsPopup] = useState(false);
  const [supplierPaymentForm, setSupplierPaymentForm] = useState({
    amount: "",
    payment_method: "Cash",
    reference_number: "",
    notes: ""
  });
  const [supplierSearchTerm, setSupplierSearchTerm] = useState("");
  const [supplierStatusFilter, setSupplierStatusFilter] = useState("all");
  const [supplierPage, setSupplierPage] = useState(1);
  const [supplierItemsPerPage] = useState(10);

  // Check auth and initial fetch
  useEffect(() => {
    checkAuthAndInit();
  }, []);

  const checkAuthAndInit = async () => {
    try {
      const res = await api.get("/check-session");
      if (res.data && res.data.authenticated) {
        fetchExpenses();
        fetchExpenseSummary();
        fetchCategories();
        fetchSuppliers();
      } else {
        window.location.href = "/login";
      }
    } catch (err) {
      console.warn("Session check fallback to direct fetch:", err);
      fetchExpenses();
      fetchExpenseSummary();
      fetchCategories();
      fetchSuppliers();
    }
  };

  // ==========================================
  // EXPENSE API CALLS
  // ==========================================
  const fetchExpenses = async () => {
    try {
      setLoadingExpenses(true);
      setExpenseError("");

      const params = {
        filter_type: filterType,
        search: expenseSearch,
        category: selectedCategory,
        payment_method: selectedMethod
      };

      if (filterType === "daily") {
        params.date = selectedDay;
      } else if (filterType === "monthly") {
        params.month = selectedMonth;
      } else if (filterType === "custom") {
        if (customRange.from) params.from_date = customRange.from;
        if (customRange.to) params.to_date = customRange.to;
      }

      const res = await api.get("/expenses", { params });
      if (res.data && res.data.success) {
        setExpenses(res.data.expenses || []);
      }
    } catch (err) {
      console.error("Error fetching expenses:", err);
      setExpenseError("Failed to load expenses");
    } finally {
      setLoadingExpenses(false);
    }
  };

  const fetchExpenseSummary = async () => {
    try {
      const res = await api.get("/expenses/summary");
      if (res.data && res.data.success) {
        setExpenseSummary(res.data.summary);
      }
    } catch (err) {
      console.error("Error fetching expense summary:", err);
    }
  };

  const fetchCategories = async () => {
    try {
      const res = await api.get("/expenses/categories");
      if (res.data && res.data.success && res.data.categories) {
        setCategories(res.data.categories);
      }
    } catch (err) {
      console.error("Error fetching categories:", err);
    }
  };

  // Re-fetch expenses when filters change
  useEffect(() => {
    fetchExpenses();
    setExpensePage(1);
  }, [filterType, selectedDay, selectedMonth, customRange.from, customRange.to, selectedCategory, selectedMethod]);

  // Debounced search
  useEffect(() => {
    const timer = setTimeout(() => {
      fetchExpenses();
      setExpensePage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [expenseSearch]);

  const showNotification = (msg, isSuccess = true) => {
    if (isSuccess) {
      setExpenseSuccess(msg);
      setTimeout(() => setExpenseSuccess(""), 4000);
    } else {
      setExpenseError(msg);
      setTimeout(() => setExpenseError(""), 5000);
    }
  };

  // Open Add Expense modal
  const handleOpenAddExpense = () => {
    setIsEditingExpense(false);
    setEditingExpenseId(null);
    setExpenseFormData({
      amount: "",
      description: "",
      expense_date: new Date().toISOString().split("T")[0],
      category: "Office Supplies",
      payment_method: "Cash",
      reference_number: "",
      notes: ""
    });
    setSelectedBillFile(null);
    setExistingBillAttachment(null);
    setExistingBillOriginalName(null);
    setRemoveExistingBill(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setShowExpenseModal(true);
  };

  // Open Edit Expense modal
  const handleOpenEditExpense = (expense) => {
    setIsEditingExpense(true);
    setEditingExpenseId(expense.id);
    setExpenseFormData({
      amount: expense.amount || "",
      description: expense.description || "",
      expense_date: expense.expense_date || new Date().toISOString().split("T")[0],
      category: expense.category || "Office Supplies",
      payment_method: expense.payment_method || "Cash",
      reference_number: expense.reference_number || "",
      notes: expense.notes || ""
    });
    setSelectedBillFile(null);
    setExistingBillAttachment(expense.bill_attachment);
    setExistingBillOriginalName(expense.bill_original_name || expense.bill_attachment);
    setRemoveExistingBill(false);
    if (fileInputRef.current) fileInputRef.current.value = "";
    setShowExpenseModal(true);
  };

  // Handle Save (Create or Update) Expense
  const handleSubmitExpense = async (e) => {
    e.preventDefault();
    if (!expenseFormData.description.trim()) {
      showNotification("Please enter an expense description", false);
      return;
    }
    const parsedAmount = parseFloat(expenseFormData.amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      showNotification("Please enter a valid amount greater than 0", false);
      return;
    }

    try {
      setIsSubmittingExpense(true);
      const formData = new FormData();
      formData.append("amount", parsedAmount);
      formData.append("description", expenseFormData.description.trim());
      formData.append("expense_date", expenseFormData.expense_date);
      formData.append("category", expenseFormData.category);
      formData.append("payment_method", expenseFormData.payment_method);
      formData.append("reference_number", expenseFormData.reference_number.trim());
      formData.append("notes", expenseFormData.notes.trim());

      if (selectedBillFile) {
        formData.append("file", selectedBillFile);
      }
      if (removeExistingBill) {
        formData.append("remove_bill", "true");
      }

      if (isEditingExpense && editingExpenseId) {
        const res = await api.put(`/expenses/${editingExpenseId}`, formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });
        if (res.data && res.data.success) {
          showNotification("Expense updated successfully!");
          setShowExpenseModal(false);
          fetchExpenses();
          fetchExpenseSummary();
          fetchCategories();
        }
      } else {
        const res = await api.post("/expenses", formData, {
          headers: { "Content-Type": "multipart/form-data" }
        });
        if (res.data && res.data.success) {
          showNotification("Expense added successfully!");
          setShowExpenseModal(false);
          fetchExpenses();
          fetchExpenseSummary();
          fetchCategories();
        }
      }
    } catch (err) {
      console.error("Error saving expense:", err);
      showNotification(err.response?.data?.error || "Failed to save expense", false);
    } finally {
      setIsSubmittingExpense(false);
    }
  };

  // Delete Expense
  const handleDeleteExpense = async (expense) => {
    if (!window.confirm(`Are you sure you want to delete this expense: "${expense.description}" ($${expense.amount})?`)) {
      return;
    }
    try {
      setLoadingExpenses(true);
      const res = await api.delete(`/expenses/${expense.id}`);
      if (res.data && res.data.success) {
        showNotification("Expense deleted successfully!");
        fetchExpenses();
        fetchExpenseSummary();
      }
    } catch (err) {
      console.error("Error deleting expense:", err);
      showNotification(err.response?.data?.error || "Failed to delete expense", false);
    } finally {
      setLoadingExpenses(false);
    }
  };

  // Reset Filters
  const handleResetFilters = () => {
    setFilterType("all");
    setSelectedDay(new Date().toISOString().split("T")[0]);
    const d = new Date();
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    setCustomRange({ from: "", to: "" });
    setSelectedCategory("all");
    setSelectedMethod("all");
    setExpenseSearch("");
    setExpensePage(1);
  };

  // Pagination for expenses
  const paginatedExpenses = useMemo(() => {
    const startIndex = (expensePage - 1) * expenseItemsPerPage;
    return expenses.slice(startIndex, startIndex + expenseItemsPerPage);
  }, [expenses, expensePage, expenseItemsPerPage]);

  const totalExpensePages = Math.ceil(expenses.length / expenseItemsPerPage) || 1;

  // Filtered total sum
  const filteredTotalAmount = useMemo(() => {
    return expenses.reduce((sum, e) => sum + (parseFloat(e.amount) || 0), 0);
  }, [expenses]);

  // ==========================================
  // SUPPLIER PAYMENTS LOGIC (EXISTING)
  // ==========================================
  const fetchSuppliers = async () => {
    try {
      setLoadingSuppliers(true);
      const res = await api.get("/suppliers-with-items");
      if (res.data && res.data.success) {
        const suppliersWithPayments = await Promise.all(
          res.data.suppliers.map(async (supplier) => {
            try {
              const paymentRes = await api.get(`/suppliers/${supplier.id}/payments`);
              const paymentData = paymentRes.data;
              const totalPurchase = (supplier.items || []).reduce(
                (sum, item) => sum + (item.quantity || 0) * (item.buy_price || 0),
                0
              );
              const totalPaid = paymentData.success
                ? paymentData.payments.reduce((sum, p) => sum + (parseFloat(p.amount) || 0), 0)
                : 0;
              const remainingBalance = totalPurchase - totalPaid;

              return {
                ...supplier,
                payments: paymentData.success ? paymentData.payments : [],
                total_purchase: totalPurchase,
                total_paid: totalPaid,
                remaining_balance: remainingBalance,
                payment_status: remainingBalance <= 0 ? "Paid" : totalPaid > 0 ? "Pending" : "Unpaid"
              };
            } catch (err) {
              return {
                ...supplier,
                payments: [],
                total_purchase: 0,
                total_paid: 0,
                remaining_balance: 0,
                payment_status: "Unpaid"
              };
            }
          })
        );
        setSuppliers(suppliersWithPayments);
      }
    } catch (err) {
      setSupplierError(err.message || "Failed to fetch suppliers");
    } finally {
      setLoadingSuppliers(false);
    }
  };

  const handleRecordSupplierPayment = async (e) => {
    e.preventDefault();
    if (!selectedSupplier || !supplierPaymentForm.amount) {
      alert("Please enter an amount");
      return;
    }
    try {
      setLoadingSuppliers(true);
      const res = await api.post(`/suppliers/${selectedSupplier.id}/payments`, {
        amount: parseFloat(supplierPaymentForm.amount),
        payment_method: supplierPaymentForm.payment_method,
        reference_number: supplierPaymentForm.reference_number || null,
        notes: supplierPaymentForm.notes || null
      });
      if (res.data && res.data.success) {
        await fetchSuppliers();
        setShowSupplierPaymentPopup(false);
        setSupplierPaymentForm({
          amount: "",
          payment_method: "Cash",
          reference_number: "",
          notes: ""
        });
        alert("Payment recorded successfully!");
      }
    } catch (err) {
      alert("Failed to record payment: " + (err.response?.data?.error || err.message));
    } finally {
      setLoadingSuppliers(false);
    }
  };

  const handleDeleteSupplierPayment = async (paymentId) => {
    if (window.confirm("Are you sure you want to delete this payment record?")) {
      try {
        setLoadingSuppliers(true);
        const res = await api.delete(`/payments/${paymentId}`);
        if (res.data && res.data.success) {
          await fetchSuppliers();
          alert("Payment deleted successfully!");
        }
      } catch (err) {
        alert("Failed to delete payment: " + (err.response?.data?.error || err.message));
      } finally {
        setLoadingSuppliers(false);
      }
    }
  };

  const filteredSuppliers = useMemo(() => {
    let list = suppliers;
    if (supplierSearchTerm) {
      const term = supplierSearchTerm.toLowerCase();
      list = list.filter(
        (s) =>
          s.name?.toLowerCase().includes(term) ||
          s.company?.toLowerCase().includes(term) ||
          s.email?.toLowerCase().includes(term)
      );
    }
    if (supplierStatusFilter !== "all") {
      list = list.filter((s) => s.payment_status?.toLowerCase() === supplierStatusFilter.toLowerCase());
    }
    return list;
  }, [suppliers, supplierSearchTerm, supplierStatusFilter]);

  const paginatedSuppliers = useMemo(() => {
    const startIndex = (supplierPage - 1) * supplierItemsPerPage;
    return filteredSuppliers.slice(startIndex, startIndex + supplierItemsPerPage);
  }, [filteredSuppliers, supplierPage, supplierItemsPerPage]);

  const totalSupplierPages = Math.ceil(filteredSuppliers.length / supplierItemsPerPage) || 1;

  // Format currency in SGD
  const formatSGD = (amount) => {
    return new Intl.NumberFormat("en-SG", {
      style: "currency",
      currency: "SGD",
      minimumFractionDigits: 2,
    }).format(amount || 0);
  };

  // Format date readable
  const formatDateStr = (dateStr) => {
    if (!dateStr) return "—";
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    } catch {
      return dateStr;
    }
  };

  // Helper to check if file is an image
  const isImageFile = (filename) => {
    if (!filename) return false;
    const ext = filename.split(".").pop().toLowerCase();
    return ["png", "jpg", "jpeg", "webp", "gif"].includes(ext);
  };

  const isPdfFile = (filename) => {
    if (!filename) return false;
    return filename.split(".").pop().toLowerCase() === "pdf";
  };

  // ==========================================
  // STYLES
  // ==========================================
  const styles = {
    container: {
      padding: "24px",
      backgroundColor: "#0f172a",
      minHeight: "100vh",
      color: "#e2e8f0",
      fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    },
    tabNav: {
      display: "flex",
      gap: "12px",
      borderBottom: "1px solid #334155",
      paddingBottom: "12px",
      marginBottom: "24px",
    },
    tabBtn: (isActive) => ({
      padding: "10px 20px",
      borderRadius: "8px",
      border: isActive ? "1px solid #38bdf8" : "1px solid transparent",
      background: isActive ? "rgba(56, 189, 248, 0.15)" : "transparent",
      color: isActive ? "#38bdf8" : "#94a3b8",
      fontWeight: isActive ? "600" : "500",
      fontSize: "14px",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: "8px",
      transition: "all 0.2s ease",
    }),
    headerRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "flex-start",
      flexWrap: "wrap",
      gap: "16px",
      marginBottom: "24px",
    },
    title: {
      fontSize: "26px",
      fontWeight: "700",
      margin: 0,
      color: "#f8fafc",
      display: "flex",
      alignItems: "center",
      gap: "10px",
    },
    subtitle: {
      color: "#94a3b8",
      fontSize: "13.5px",
      marginTop: "6px",
      lineHeight: "1.4",
    },
    primaryBtn: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      backgroundColor: "#2563eb",
      color: "#fff",
      border: "none",
      padding: "10px 20px",
      borderRadius: "8px",
      fontSize: "14px",
      fontWeight: "600",
      cursor: "pointer",
      boxShadow: "0 4px 12px rgba(37, 99, 235, 0.3)",
      transition: "all 0.2s ease",
    },
    summaryGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
      gap: "16px",
      marginBottom: "24px",
    },
    summaryCard: (accentColor = "#38bdf8") => ({
      backgroundColor: "#1e293b",
      borderRadius: "14px",
      padding: "18px 20px",
      border: "1px solid #334155",
      borderLeft: `4px solid ${accentColor}`,
      boxShadow: "0 4px 16px rgba(0, 0, 0, 0.2)",
    }),
    summaryLabel: {
      color: "#94a3b8",
      fontSize: "12px",
      fontWeight: "600",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      display: "flex",
      alignItems: "center",
      gap: "6px",
      marginBottom: "8px",
    },
    summaryAmount: (accentColor = "#f8fafc") => ({
      fontSize: "26px",
      fontWeight: "700",
      color: accentColor,
      letterSpacing: "-0.5px",
      lineHeight: "1.2",
    }),
    summarySubtext: {
      color: "#64748b",
      fontSize: "12px",
      marginTop: "6px",
    },
    categoryBox: {
      backgroundColor: "#1e293b",
      borderRadius: "14px",
      padding: "16px 20px",
      border: "1px solid #334155",
      marginBottom: "24px",
    },
    categoryPillsWrap: {
      display: "flex",
      flexWrap: "wrap",
      gap: "8px",
      marginTop: "10px",
    },
    categoryPill: (style, isSelected = false) => ({
      padding: "5px 12px",
      borderRadius: "20px",
      backgroundColor: style.bg,
      color: style.text,
      border: `1px solid ${isSelected ? "#38bdf8" : style.border}`,
      fontSize: "12px",
      fontWeight: "600",
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      transition: "all 0.15s ease",
    }),
    filterContainer: {
      backgroundColor: "#1e293b",
      borderRadius: "14px",
      padding: "16px 20px",
      border: "1px solid #334155",
      marginBottom: "20px",
      display: "flex",
      flexDirection: "column",
      gap: "14px",
    },
    filterTabsRow: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      flexWrap: "wrap",
    },
    filterPeriodBtn: (isActive) => ({
      padding: "7px 14px",
      borderRadius: "6px",
      fontSize: "13px",
      fontWeight: "500",
      cursor: "pointer",
      border: isActive ? "1px solid #38bdf8" : "1px solid #334155",
      backgroundColor: isActive ? "#0284c7" : "#0f172a",
      color: isActive ? "#ffffff" : "#94a3b8",
      display: "flex",
      alignItems: "center",
      gap: "6px",
      transition: "all 0.15s ease",
    }),
    filterInputRow: {
      display: "flex",
      alignItems: "center",
      gap: "12px",
      flexWrap: "wrap",
    },
    searchInput: {
      flex: "1",
      minWidth: "220px",
      padding: "9px 14px",
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      color: "#f8fafc",
      borderRadius: "6px",
      fontSize: "13.5px",
    },
    selectInput: {
      padding: "9px 14px",
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      color: "#f8fafc",
      borderRadius: "6px",
      fontSize: "13.5px",
      minWidth: "160px",
      cursor: "pointer",
    },
    datePicker: {
      padding: "8px 12px",
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      color: "#f8fafc",
      borderRadius: "6px",
      fontSize: "13px",
      colorScheme: "dark",
    },
    resetBtn: {
      padding: "8px 14px",
      backgroundColor: "transparent",
      border: "1px solid #475569",
      color: "#94a3b8",
      borderRadius: "6px",
      fontSize: "13px",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: "6px",
    },
    tableCard: {
      backgroundColor: "#1e293b",
      borderRadius: "14px",
      border: "1px solid #334155",
      overflow: "hidden",
      boxShadow: "0 4px 20px rgba(0, 0, 0, 0.25)",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "left",
      fontSize: "13.5px",
    },
    th: {
      backgroundColor: "#0f172a",
      padding: "13px 16px",
      color: "#94a3b8",
      fontWeight: "600",
      fontSize: "12px",
      textTransform: "uppercase",
      letterSpacing: "0.4px",
      borderBottom: "1px solid #334155",
    },
    td: {
      padding: "13px 16px",
      borderBottom: "1px solid #334155",
      color: "#e2e8f0",
      verticalAlign: "middle",
    },
    billBadge: (hasBill) => ({
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      padding: "4px 10px",
      borderRadius: "6px",
      fontSize: "12px",
      fontWeight: "500",
      cursor: hasBill ? "pointer" : "default",
      backgroundColor: hasBill ? "rgba(16, 185, 129, 0.15)" : "transparent",
      color: hasBill ? "#34d399" : "#64748b",
      border: hasBill ? "1px solid rgba(16, 185, 129, 0.4)" : "1px dashed #334155",
      transition: "all 0.15s ease",
    }),
    actionBtn: (color = "#38bdf8") => ({
      padding: "6px 10px",
      borderRadius: "6px",
      border: "none",
      backgroundColor: "rgba(255, 255, 255, 0.06)",
      color: color,
      cursor: "pointer",
      marginRight: "6px",
      fontSize: "13px",
      transition: "all 0.15s ease",
    }),
    modalOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0, 0, 0, 0.75)",
      backdropFilter: "blur(4px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 9999,
      padding: "16px",
    },
    modalContent: {
      backgroundColor: "#1e293b",
      border: "1px solid #334155",
      borderRadius: "16px",
      width: "100%",
      maxWidth: "540px",
      maxHeight: "90vh",
      overflowY: "auto",
      boxShadow: "0 20px 40px rgba(0, 0, 0, 0.5)",
      padding: "26px",
    },
    modalHeader: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "20px",
      borderBottom: "1px solid #334155",
      paddingBottom: "14px",
    },
    modalTitle: {
      fontSize: "19px",
      fontWeight: "700",
      color: "#f8fafc",
      margin: 0,
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },
    closeBtn: {
      background: "transparent",
      border: "none",
      color: "#94a3b8",
      fontSize: "18px",
      cursor: "pointer",
      padding: "4px",
      borderRadius: "6px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    },
    formGroup: {
      marginBottom: "16px",
    },
    formLabel: {
      display: "block",
      fontSize: "12.5px",
      fontWeight: "600",
      color: "#94a3b8",
      marginBottom: "6px",
      textTransform: "uppercase",
      letterSpacing: "0.3px",
    },
    formInput: {
      width: "100%",
      padding: "10px 14px",
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      borderRadius: "8px",
      color: "#f8fafc",
      fontSize: "14px",
      boxSizing: "border-box",
    },
    fileUploadBox: {
      border: "2px dashed #475569",
      borderRadius: "8px",
      padding: "16px",
      textAlign: "center",
      backgroundColor: "#0f172a",
      cursor: "pointer",
      transition: "all 0.2s ease",
    },
    modalFooter: {
      display: "flex",
      justifyContent: "flex-end",
      gap: "10px",
      marginTop: "24px",
      paddingTop: "16px",
      borderTop: "1px solid #334155",
    },
    cancelBtn: {
      padding: "9px 18px",
      backgroundColor: "transparent",
      border: "1px solid #475569",
      color: "#94a3b8",
      borderRadius: "8px",
      fontSize: "13.5px",
      fontWeight: "500",
      cursor: "pointer",
    },
    submitBtn: {
      padding: "9px 22px",
      backgroundColor: "#2563eb",
      border: "none",
      color: "#ffffff",
      borderRadius: "8px",
      fontSize: "13.5px",
      fontWeight: "600",
      cursor: "pointer",
      boxShadow: "0 4px 12px rgba(37, 99, 235, 0.3)",
    },
    alertSuccess: {
      backgroundColor: "rgba(16, 185, 129, 0.15)",
      border: "1px solid #10b981",
      color: "#34d399",
      padding: "12px 16px",
      borderRadius: "8px",
      marginBottom: "20px",
      fontSize: "13.5px",
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },
    alertError: {
      backgroundColor: "rgba(239, 68, 68, 0.15)",
      border: "1px solid #ef4444",
      color: "#f87171",
      padding: "12px 16px",
      borderRadius: "8px",
      marginBottom: "20px",
      fontSize: "13.5px",
      display: "flex",
      alignItems: "center",
      gap: "8px",
    },
    paginationRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      padding: "14px 18px",
      borderTop: "1px solid #334155",
      backgroundColor: "#1e293b",
      fontSize: "13px",
      color: "#94a3b8",
    },
    pageBtn: (disabled, active) => ({
      padding: "6px 12px",
      borderRadius: "6px",
      border: "1px solid #334155",
      backgroundColor: active ? "#2563eb" : "#0f172a",
      color: active ? "#ffffff" : disabled ? "#475569" : "#e2e8f0",
      cursor: disabled ? "not-allowed" : "pointer",
      fontSize: "12.5px",
      fontWeight: active ? "600" : "500",
      margin: "0 3px",
    }),
  };

  return (
    <div style={styles.container}>
      {/* Top Tabs */}
      <div style={styles.tabNav}>
        <button
          style={styles.tabBtn(activeTab === "expenses")}
          onClick={() => setActiveTab("expenses")}
        >
          <FaReceipt /> Daily Expenses &amp; Spending
        </button>
        <button
          style={styles.tabBtn(activeTab === "suppliers")}
          onClick={() => setActiveTab("suppliers")}
        >
          <FaTruck /> Supplier Payments
        </button>
      </div>

      {/* Alert Notifications */}
      {expenseSuccess && (
        <div style={styles.alertSuccess}>
          <FaCheck /> {expenseSuccess}
        </div>
      )}
      {expenseError && activeTab === "expenses" && (
        <div style={styles.alertError}>
          <FaInfoCircle /> {expenseError}
        </div>
      )}
      {supplierError && activeTab === "suppliers" && (
        <div style={styles.alertError}>
          <FaInfoCircle /> {supplierError}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 1: DAILY EXPENSES & SPENDING                           */}
      {/* ========================================================= */}
      {activeTab === "expenses" && (
        <div>
          {/* Header Row */}
          <div style={styles.headerRow}>
            <div>
              <h1 style={styles.title}>
                <FaMoneyBillWave style={{ color: "#38bdf8" }} />
                Daily Expense &amp; Spending Tracking
              </h1>
              <div style={styles.subtitle}>
                Manually record small day-to-day business expenses, attach bills/receipts, and monitor cash outflow.
              </div>
            </div>
            <button
              style={styles.primaryBtn}
              onClick={handleOpenAddExpense}
              title="Add a new expense entry"
            >
              <FaPlus /> Add Small Expense
            </button>
          </div>

          {/* Expense Summary Cards */}
          <div style={styles.summaryGrid}>
            <div style={styles.summaryCard("#38bdf8")}>
              <div style={styles.summaryLabel}>
                <FaCalendarDay style={{ color: "#38bdf8" }} /> Today's Expenses
              </div>
              <div style={styles.summaryAmount("#38bdf8")}>
                {formatSGD(expenseSummary.today_total)}
              </div>
              <div style={styles.summarySubtext}>
                {expenseSummary.today_count} {expenseSummary.today_count === 1 ? "expense" : "expenses"} today
              </div>
            </div>

            <div style={styles.summaryCard("#10b981")}>
              <div style={styles.summaryLabel}>
                <FaCalendarAlt style={{ color: "#10b981" }} /> This Month's Expenses
              </div>
              <div style={styles.summaryAmount("#10b981")}>
                {formatSGD(expenseSummary.month_total)}
              </div>
              <div style={styles.summarySubtext}>
                {expenseSummary.month_count} expenses in {new Date().toLocaleString("en-US", { month: "short", year: "numeric" })}
              </div>
            </div>

            <div style={styles.summaryCard("#f59e0b")}>
              <div style={styles.summaryLabel}>
                <FaMoneyBillWave style={{ color: "#f59e0b" }} /> Overall Spending
              </div>
              <div style={styles.summaryAmount("#f59e0b")}>
                {formatSGD(expenseSummary.overall_total)}
              </div>
              <div style={styles.summarySubtext}>
                {expenseSummary.overall_count} total recorded expenses
              </div>
            </div>

            <div style={styles.summaryCard("#a855f7")}>
              <div style={styles.summaryLabel}>
                <FaFilter style={{ color: "#a855f7" }} /> Filtered Total
              </div>
              <div style={styles.summaryAmount("#c084fc")}>
                {formatSGD(filteredTotalAmount)}
              </div>
              <div style={styles.summarySubtext}>
                {expenses.length} expenses match active filters
              </div>
            </div>
          </div>

          {/* Category-wise Breakdown Bar */}
          {expenseSummary.category_summary && expenseSummary.category_summary.length > 0 && (
            <div style={styles.categoryBox}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontSize: "13px", fontWeight: "600", color: "#f8fafc", display: "flex", alignItems: "center", gap: "6px" }}>
                  <FaChartPie style={{ color: "#38bdf8" }} /> Category-wise Spending Breakdown
                </div>
                <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                  Click a category below to filter
                </div>
              </div>

              <div style={styles.categoryPillsWrap}>
                {expenseSummary.category_summary.map((catItem) => {
                  const style = getCategoryStyle(catItem.category);
                  const isSelected = selectedCategory === catItem.category;
                  return (
                    <div
                      key={catItem.category}
                      style={styles.categoryPill(style, isSelected)}
                      onClick={() => setSelectedCategory(isSelected ? "all" : catItem.category)}
                      title={`Filter by ${catItem.category}`}
                    >
                      <span>{catItem.category}</span>
                      <strong style={{ color: style.text }}>{formatSGD(catItem.total)}</strong>
                      <span style={{ fontSize: "11px", opacity: 0.8 }}>({catItem.percentage}%)</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Filters & Search Toolbar */}
          <div style={styles.filterContainer}>
            {/* Period Tabs */}
            <div style={styles.filterTabsRow}>
              <span style={{ fontSize: "12.5px", fontWeight: "600", color: "#94a3b8", marginRight: "4px" }}>
                Period:
              </span>
              <button
                style={styles.filterPeriodBtn(filterType === "all")}
                onClick={() => setFilterType("all")}
              >
                All Time
              </button>
              <button
                style={styles.filterPeriodBtn(filterType === "daily")}
                onClick={() => setFilterType("daily")}
              >
                <FaCalendarDay /> Daily
              </button>
              <button
                style={styles.filterPeriodBtn(filterType === "monthly")}
                onClick={() => setFilterType("monthly")}
              >
                <FaCalendarAlt /> Monthly
              </button>
              <button
                style={styles.filterPeriodBtn(filterType === "custom")}
                onClick={() => setFilterType("custom")}
              >
                <FaFilter /> Custom Range
              </button>

              {/* Dynamic period picker controls */}
              {filterType === "daily" && (
                <input
                  type="date"
                  value={selectedDay}
                  onChange={(e) => setSelectedDay(e.target.value)}
                  style={styles.datePicker}
                  title="Select specific date"
                />
              )}
              {filterType === "monthly" && (
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  style={styles.datePicker}
                  title="Select month"
                />
              )}
              {filterType === "custom" && (
                <div style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="date"
                    value={customRange.from}
                    onChange={(e) => setCustomRange((prev) => ({ ...prev, from: e.target.value }))}
                    style={styles.datePicker}
                    placeholder="From Date"
                    title="From Date"
                  />
                  <span style={{ color: "#64748b" }}>to</span>
                  <input
                    type="date"
                    value={customRange.to}
                    onChange={(e) => setCustomRange((prev) => ({ ...prev, to: e.target.value }))}
                    style={styles.datePicker}
                    placeholder="To Date"
                    title="To Date"
                  />
                </div>
              )}
            </div>

            {/* Category, Method, Search Row */}
            <div style={styles.filterInputRow}>
              <div style={{ display: "flex", alignItems: "center", flex: "1", minWidth: "220px", position: "relative" }}>
                <FaSearch style={{ position: "absolute", left: "12px", color: "#64748b" }} />
                <input
                  type="text"
                  placeholder="Search description, reference, notes..."
                  value={expenseSearch}
                  onChange={(e) => setExpenseSearch(e.target.value)}
                  style={{ ...styles.searchInput, paddingLeft: "36px" }}
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                style={styles.selectInput}
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={selectedMethod}
                onChange={(e) => setSelectedMethod(e.target.value)}
                style={styles.selectInput}
              >
                <option value="all">All Payment Methods</option>
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Credit Card">Credit Card</option>
                <option value="Debit Card">Debit Card</option>
                <option value="Cheque">Cheque</option>
                <option value="UPI">UPI / PayNow</option>
              </select>

              {(filterType !== "all" || selectedCategory !== "all" || selectedMethod !== "all" || expenseSearch) && (
                <button style={styles.resetBtn} onClick={handleResetFilters}>
                  <FaUndo /> Reset
                </button>
              )}
            </div>
          </div>

          {/* Payment History / Expense Table */}
          <div style={styles.tableCard}>
            <div style={{ overflowX: "auto" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Date</th>
                    <th style={styles.th}>Expense Description</th>
                    <th style={styles.th}>Category</th>
                    <th style={styles.th}>Amount</th>
                    <th style={styles.th}>Payment Method</th>
                    <th style={styles.th}>Bill / Receipt Proof</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingExpenses ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: "center", padding: "40px", color: "#94a3b8" }}>
                        Loading expenses...
                      </td>
                    </tr>
                  ) : paginatedExpenses.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: "center", padding: "50px 20px", color: "#94a3b8" }}>
                        <FaReceipt style={{ fontSize: "32px", color: "#475569", marginBottom: "12px", display: "block", margin: "0 auto 10px" }} />
                        <div style={{ fontSize: "15px", fontWeight: "600", color: "#cbd5e1" }}>No expense entries found</div>
                        <div style={{ fontSize: "13px", marginTop: "4px" }}>
                          {expenseSearch || selectedCategory !== "all" || filterType !== "all"
                            ? "Try adjusting your filters or search terms."
                            : "Click '+ Add Small Expense' above to record your first day-to-day expense."}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    paginatedExpenses.map((expense) => {
                      const catStyle = getCategoryStyle(expense.category);
                      const hasBill = Boolean(expense.bill_attachment);
                      return (
                        <tr key={expense.id} style={{ transition: "background-color 0.15s" }}>
                          <td style={{ ...styles.td, whiteSpace: "nowrap" }}>
                            <div style={{ fontWeight: "600", color: "#f8fafc" }}>
                              {formatDateStr(expense.expense_date)}
                            </div>
                            <div style={{ fontSize: "11px", color: "#64748b" }}>
                              {expense.expense_date}
                            </div>
                          </td>

                          <td style={{ ...styles.td, maxWidth: "300px" }}>
                            <div style={{ fontWeight: "600", color: "#f8fafc" }}>
                              {expense.description}
                            </div>
                            {expense.notes && (
                              <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "2px" }}>
                                {expense.notes}
                              </div>
                            )}
                            {expense.reference_number && (
                              <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                Ref: {expense.reference_number}
                              </div>
                            )}
                          </td>

                          <td style={styles.td}>
                            <span
                              style={{
                                padding: "4px 10px",
                                borderRadius: "14px",
                                backgroundColor: catStyle.bg,
                                color: catStyle.text,
                                border: `1px solid ${catStyle.border}`,
                                fontSize: "12px",
                                fontWeight: "600",
                                display: "inline-block",
                              }}
                            >
                              {expense.category || "Miscellaneous"}
                            </span>
                          </td>

                          <td style={styles.td}>
                            <span style={{ fontSize: "15px", fontWeight: "700", color: "#38bdf8" }}>
                              {formatSGD(expense.amount)}
                            </span>
                          </td>

                          <td style={styles.td}>
                            <span
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "5px",
                                padding: "3px 8px",
                                borderRadius: "4px",
                                backgroundColor: "#0f172a",
                                border: "1px solid #334155",
                                fontSize: "12px",
                                color: "#cbd5e1",
                              }}
                            >
                              <FaCreditCard style={{ color: "#94a3b8", fontSize: "11px" }} />
                              {expense.payment_method || "Cash"}
                            </span>
                          </td>

                          <td style={styles.td}>
                            {hasBill ? (
                              <button
                                style={styles.billBadge(true)}
                                onClick={() => setViewingBillExpense(expense)}
                                title="Click to view or download attached bill/receipt"
                              >
                                {isPdfFile(expense.bill_attachment) ? (
                                  <FaFilePdf style={{ color: "#f87171" }} />
                                ) : (
                                  <FaImage style={{ color: "#38bdf8" }} />
                                )}
                                <span>View Bill</span>
                              </button>
                            ) : (
                              <span style={styles.billBadge(false)}>
                                <FaPaperclip style={{ opacity: 0.5 }} /> No Bill
                              </span>
                            )}
                          </td>

                          <td style={{ ...styles.td, textAlign: "right", whiteSpace: "nowrap" }}>
                            <button
                              style={styles.actionBtn("#38bdf8")}
                              onClick={() => handleOpenEditExpense(expense)}
                              title="Edit expense entry"
                            >
                              <FaEdit />
                            </button>
                            <button
                              style={styles.actionBtn("#ef4444")}
                              onClick={() => handleDeleteExpense(expense)}
                              title="Delete expense entry"
                            >
                              <FaTrash />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            {expenses.length > 0 && (
              <div style={styles.paginationRow}>
                <div>
                  Showing {Math.min((expensePage - 1) * expenseItemsPerPage + 1, expenses.length)} to{" "}
                  {Math.min(expensePage * expenseItemsPerPage, expenses.length)} of {expenses.length} entries
                </div>

                <div style={{ display: "flex", alignItems: "center" }}>
                  <button
                    style={styles.pageBtn(expensePage <= 1, false)}
                    disabled={expensePage <= 1}
                    onClick={() => setExpensePage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>

                  {[...Array(totalExpensePages)].map((_, i) => {
                    const pageNum = i + 1;
                    if (
                      pageNum === 1 ||
                      pageNum === totalExpensePages ||
                      (pageNum >= expensePage - 1 && pageNum <= expensePage + 1)
                    ) {
                      return (
                        <button
                          key={pageNum}
                          style={styles.pageBtn(false, pageNum === expensePage)}
                          onClick={() => setExpensePage(pageNum)}
                        >
                          {pageNum}
                        </button>
                      );
                    }
                    if (pageNum === expensePage - 2 || pageNum === expensePage + 2) {
                      return <span key={pageNum} style={{ padding: "0 4px", color: "#64748b" }}>...</span>;
                    }
                    return null;
                  })}

                  <button
                    style={styles.pageBtn(expensePage >= totalExpensePages, false)}
                    disabled={expensePage >= totalExpensePages}
                    onClick={() => setExpensePage((p) => Math.min(totalExpensePages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: SUPPLIER PAYMENTS (EXISTING FUNCTIONALITY)          */}
      {/* ========================================================= */}
      {activeTab === "suppliers" && (
        <div>
          {/* Header */}
          <div style={styles.headerRow}>
            <div>
              <h1 style={styles.title}>
                <FaTruck style={{ color: "#38bdf8" }} />
                Supplier Payment Tracking
              </h1>
              <div style={styles.subtitle}>
                Track supplier purchases, payment records, remaining balances, and supplier accounts.
              </div>
            </div>
          </div>

          {/* Supplier Summary Cards */}
          <div style={styles.summaryGrid}>
            <div style={styles.summaryCard("#38bdf8")}>
              <div style={styles.summaryLabel}>Total Purchase Amount</div>
              <div style={styles.summaryAmount("#38bdf8")}>
                {formatSGD(
                  suppliers.reduce((sum, s) => sum + (s.total_purchase || 0), 0)
                )}
              </div>
            </div>
            <div style={styles.summaryCard("#10b981")}>
              <div style={styles.summaryLabel}>Total Paid Amount</div>
              <div style={styles.summaryAmount("#10b981")}>
                {formatSGD(
                  suppliers.reduce((sum, s) => sum + (s.total_paid || 0), 0)
                )}
              </div>
            </div>
            <div style={styles.summaryCard("#f59e0b")}>
              <div style={styles.summaryLabel}>Total Remaining Balance</div>
              <div style={styles.summaryAmount("#f59e0b")}>
                {formatSGD(
                  suppliers.reduce((sum, s) => sum + (s.remaining_balance || 0), 0)
                )}
              </div>
            </div>
            <div style={styles.summaryCard("#a855f7")}>
              <div style={styles.summaryLabel}>Suppliers Count</div>
              <div style={styles.summaryAmount("#c084fc")}>{suppliers.length}</div>
            </div>
          </div>

          {/* Supplier Search and Filter */}
          <div style={styles.filterContainer}>
            <div style={styles.filterInputRow}>
              <input
                type="text"
                style={styles.searchInput}
                placeholder="Search by supplier name, company, or email..."
                value={supplierSearchTerm}
                onChange={(e) => {
                  setSupplierSearchTerm(e.target.value);
                  setSupplierPage(1);
                }}
              />
              <select
                style={styles.selectInput}
                value={supplierStatusFilter}
                onChange={(e) => {
                  setSupplierStatusFilter(e.target.value);
                  setSupplierPage(1);
                }}
              >
                <option value="all">All Status</option>
                <option value="paid">Paid</option>
                <option value="pending">Pending</option>
                <option value="unpaid">Unpaid</option>
              </select>
            </div>
          </div>

          {/* Suppliers Table */}
          <div style={styles.tableCard}>
            <div style={{ overflowX: "auto" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Supplier Name</th>
                    <th style={styles.th}>Company</th>
                    <th style={styles.th}>Total Purchase</th>
                    <th style={styles.th}>Paid Amount</th>
                    <th style={styles.th}>Remaining</th>
                    <th style={styles.th}>Status</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingSuppliers && suppliers.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: "center", padding: "40px", color: "#94a3b8" }}>
                        Loading suppliers...
                      </td>
                    </tr>
                  ) : paginatedSuppliers.length === 0 ? (
                    <tr>
                      <td colSpan="7" style={{ textAlign: "center", padding: "40px", color: "#94a3b8" }}>
                        No suppliers found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedSuppliers.map((supplier) => (
                      <tr key={supplier.id}>
                        <td style={styles.td}>
                          <strong>{supplier.name || "—"}</strong>
                        </td>
                        <td style={styles.td}>{supplier.company || "—"}</td>
                        <td style={styles.td}>{formatSGD(supplier.total_purchase)}</td>
                        <td style={styles.td}>{formatSGD(supplier.total_paid)}</td>
                        <td style={styles.td}>
                          <span
                            style={{
                              color: supplier.remaining_balance > 0 ? "#f59e0b" : "#10b981",
                              fontWeight: "600",
                            }}
                          >
                            {formatSGD(supplier.remaining_balance)}
                          </span>
                        </td>
                        <td style={styles.td}>
                          <span
                            style={{
                              padding: "4px 10px",
                              borderRadius: "14px",
                              fontSize: "12px",
                              fontWeight: "600",
                              backgroundColor:
                                supplier.payment_status === "Paid"
                                  ? "rgba(16, 185, 129, 0.2)"
                                  : supplier.payment_status === "Pending"
                                  ? "rgba(245, 158, 11, 0.2)"
                                  : "rgba(239, 68, 68, 0.2)",
                              color:
                                supplier.payment_status === "Paid"
                                  ? "#10b981"
                                  : supplier.payment_status === "Pending"
                                  ? "#f59e0b"
                                  : "#ef4444",
                              border: `1px solid ${
                                supplier.payment_status === "Paid"
                                  ? "#10b981"
                                  : supplier.payment_status === "Pending"
                                  ? "#f59e0b"
                                  : "#ef4444"
                              }`,
                            }}
                          >
                            {supplier.payment_status}
                          </span>
                        </td>
                        <td style={{ ...styles.td, textAlign: "right", whiteSpace: "nowrap" }}>
                          <button
                            onClick={() => {
                              setSelectedSupplier(supplier);
                              setShowSupplierPaymentPopup(true);
                            }}
                            style={{ ...styles.actionBtn("#10b981"), fontWeight: "600" }}
                          >
                            Record Payment
                          </button>
                          <button
                            onClick={() => {
                              setSelectedSupplier(supplier);
                              setShowSupplierDetailsPopup(true);
                            }}
                            style={{ ...styles.actionBtn("#38bdf8") }}
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {filteredSuppliers.length > 0 && (
              <div style={styles.paginationRow}>
                <div>
                  Showing {(supplierPage - 1) * supplierItemsPerPage + 1} to{" "}
                  {Math.min(supplierPage * supplierItemsPerPage, filteredSuppliers.length)} of {filteredSuppliers.length} suppliers
                </div>
                <div style={{ display: "flex", alignItems: "center" }}>
                  <button
                    style={styles.pageBtn(supplierPage <= 1, false)}
                    disabled={supplierPage <= 1}
                    onClick={() => setSupplierPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    style={styles.pageBtn(supplierPage >= totalSupplierPages, false)}
                    disabled={supplierPage >= totalSupplierPages}
                    onClick={() => setSupplierPage((p) => Math.min(totalSupplierPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 1: ADD / EDIT EXPENSE                               */}
      {/* ========================================================= */}
      {showExpenseModal && (
        <div style={styles.modalOverlay} onClick={() => !isSubmittingExpense && setShowExpenseModal(false)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <h2 style={styles.modalTitle}>
                <FaReceipt style={{ color: "#38bdf8" }} />
                {isEditingExpense ? "Edit Expense Entry" : "Add Small Expense"}
              </h2>
              <button
                style={styles.closeBtn}
                onClick={() => setShowExpenseModal(false)}
                disabled={isSubmittingExpense}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSubmitExpense}>
              {/* Amount */}
              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Amount (SGD) *</label>
                <div style={{ position: "relative" }}>
                  <span
                    style={{
                      position: "absolute",
                      left: "14px",
                      top: "50%",
                      transform: "translateY(-50%)",
                      color: "#38bdf8",
                      fontWeight: "700",
                      fontSize: "16px",
                    }}
                  >
                    $
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={expenseFormData.amount}
                    onChange={(e) => setExpenseFormData({ ...expenseFormData, amount: e.target.value })}
                    style={{ ...styles.formInput, paddingLeft: "32px", fontSize: "16px", fontWeight: "700" }}
                    disabled={isSubmittingExpense}
                    autoFocus
                  />
                </div>
              </div>

              {/* Description */}
              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Expense Description *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Office stationery, coffee for meeting, taxi to site..."
                  value={expenseFormData.description}
                  onChange={(e) => setExpenseFormData({ ...expenseFormData, description: e.target.value })}
                  style={styles.formInput}
                  disabled={isSubmittingExpense}
                />
              </div>

              {/* Date & Category in 2 columns */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "16px" }}>
                <div>
                  <label style={styles.formLabel}>Expense Date *</label>
                  <input
                    type="date"
                    required
                    value={expenseFormData.expense_date}
                    onChange={(e) => setExpenseFormData({ ...expenseFormData, expense_date: e.target.value })}
                    style={styles.formInput}
                    disabled={isSubmittingExpense}
                  />
                </div>

                <div>
                  <label style={styles.formLabel}>Category *</label>
                  <select
                    value={expenseFormData.category}
                    onChange={(e) => setExpenseFormData({ ...expenseFormData, category: e.target.value })}
                    style={styles.formInput}
                    disabled={isSubmittingExpense}
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Payment Method & Reference */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "16px" }}>
                <div>
                  <label style={styles.formLabel}>Payment Method *</label>
                  <select
                    value={expenseFormData.payment_method}
                    onChange={(e) => setExpenseFormData({ ...expenseFormData, payment_method: e.target.value })}
                    style={styles.formInput}
                    disabled={isSubmittingExpense}
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Credit Card">Credit Card</option>
                    <option value="Debit Card">Debit Card</option>
                    <option value="Cheque">Cheque</option>
                    <option value="UPI">UPI / PayNow</option>
                  </select>
                </div>

                <div>
                  <label style={styles.formLabel}>Reference / Receipt No.</label>
                  <input
                    type="text"
                    placeholder="e.g. REC-1024, Ref #..."
                    value={expenseFormData.reference_number}
                    onChange={(e) => setExpenseFormData({ ...expenseFormData, reference_number: e.target.value })}
                    style={styles.formInput}
                    disabled={isSubmittingExpense}
                  />
                </div>
              </div>

              {/* Bill / Receipt Upload */}
              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Bill / Receipt Proof (Upload)</label>

                {/* Existing attachment if editing */}
                {isEditingExpense && existingBillAttachment && !removeExistingBill && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "8px 12px",
                      backgroundColor: "rgba(16, 185, 129, 0.1)",
                      border: "1px solid rgba(16, 185, 129, 0.3)",
                      borderRadius: "6px",
                      marginBottom: "10px",
                      fontSize: "13px",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "#34d399" }}>
                      <FaPaperclip />
                      <span style={{ maxWidth: "300px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {existingBillOriginalName || existingBillAttachment}
                      </span>
                    </div>
                    <button
                      type="button"
                      style={{ background: "transparent", border: "none", color: "#ef4444", cursor: "pointer", fontSize: "12px" }}
                      onClick={() => setRemoveExistingBill(true)}
                    >
                      Remove
                    </button>
                  </div>
                )}

                {/* File picker input */}
                <input
                  type="file"
                  ref={fileInputRef}
                  style={{ display: "none" }}
                  accept=".png,.jpg,.jpeg,.webp,.pdf,.doc,.docx,.xlsx,.txt"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      setSelectedBillFile(e.target.files[0]);
                      setRemoveExistingBill(false);
                    }
                  }}
                />

                <div
                  style={styles.fileUploadBox}
                  onClick={() => fileInputRef.current && fileInputRef.current.click()}
                >
                  {selectedBillFile ? (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "8px", color: "#38bdf8" }}>
                      {isPdfFile(selectedBillFile.name) ? <FaFilePdf /> : <FaImage />}
                      <span style={{ fontWeight: "600" }}>{selectedBillFile.name}</span>
                      <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                        ({(selectedBillFile.size / 1024).toFixed(1)} KB)
                      </span>
                      <FaTimes
                        style={{ color: "#ef4444", marginLeft: "8px", cursor: "pointer" }}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelectedBillFile(null);
                          if (fileInputRef.current) fileInputRef.current.value = "";
                        }}
                      />
                    </div>
                  ) : (
                    <div>
                      <FaPaperclip style={{ fontSize: "20px", color: "#64748b", marginBottom: "6px" }} />
                      <div style={{ fontSize: "13px", color: "#cbd5e1" }}>
                        Click to upload receipt, bill image, or PDF proof
                      </div>
                      <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                        Supports JPG, PNG, WEBP, PDF, DOCX (Max 16MB)
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Notes */}
              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Notes (Optional)</label>
                <textarea
                  rows="2"
                  placeholder="Additional remarks or comments..."
                  value={expenseFormData.notes}
                  onChange={(e) => setExpenseFormData({ ...expenseFormData, notes: e.target.value })}
                  style={{ ...styles.formInput, resize: "vertical" }}
                  disabled={isSubmittingExpense}
                />
              </div>

              {/* Modal Actions */}
              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.cancelBtn}
                  onClick={() => setShowExpenseModal(false)}
                  disabled={isSubmittingExpense}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={styles.submitBtn}
                  disabled={isSubmittingExpense}
                >
                  {isSubmittingExpense
                    ? "Saving..."
                    : isEditingExpense
                    ? "Update Expense"
                    : "Save Expense"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 2: BILL VIEWER & DOWNLOAD MODAL                    */}
      {/* ========================================================= */}
      {viewingBillExpense && (
        <div style={styles.modalOverlay} onClick={() => setViewingBillExpense(null)}>
          <div style={{ ...styles.modalContent, maxWidth: "750px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h2 style={styles.modalTitle}>
                  <FaPaperclip style={{ color: "#10b981" }} />
                  Attached Bill / Receipt Proof
                </h2>
                <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
                  {viewingBillExpense.description} ({formatSGD(viewingBillExpense.amount)}) —{" "}
                  {formatDateStr(viewingBillExpense.expense_date)}
                </div>
              </div>
              <button style={styles.closeBtn} onClick={() => setViewingBillExpense(null)}>
                <FaTimes />
              </button>
            </div>

            {/* Bill Preview Area */}
            <div
              style={{
                backgroundColor: "#0b1120",
                borderRadius: "10px",
                border: "1px solid #334155",
                padding: "16px",
                textAlign: "center",
                minHeight: "260px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {isImageFile(viewingBillExpense.bill_attachment) ? (
                <img
                  src={`${BASE_URL}/uploads/${viewingBillExpense.bill_attachment}`}
                  alt="Receipt Preview"
                  style={{
                    maxWidth: "100%",
                    maxHeight: "450px",
                    objectFit: "contain",
                    borderRadius: "8px",
                    boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
                  }}
                  onError={(e) => {
                    // Fallback to /api/expenses/bill/
                    e.target.onerror = null;
                    e.target.src = `${BASE_URL}/api/expenses/bill/${viewingBillExpense.bill_attachment}`;
                  }}
                />
              ) : isPdfFile(viewingBillExpense.bill_attachment) ? (
                <div style={{ width: "100%", height: "450px" }}>
                  <iframe
                    src={`${BASE_URL}/uploads/${viewingBillExpense.bill_attachment}`}
                    title="PDF Bill Preview"
                    style={{ width: "100%", height: "100%", border: "none", borderRadius: "8px" }}
                  />
                </div>
              ) : (
                <div style={{ padding: "40px" }}>
                  <FaPaperclip style={{ fontSize: "48px", color: "#38bdf8", marginBottom: "12px" }} />
                  <div style={{ fontSize: "16px", fontWeight: "600", color: "#f8fafc" }}>
                    {viewingBillExpense.bill_original_name || viewingBillExpense.bill_attachment}
                  </div>
                  <div style={{ fontSize: "13px", color: "#94a3b8", marginTop: "6px" }}>
                    Document file attached to this expense
                  </div>
                </div>
              )}
            </div>

            {/* Details & Download Bar */}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginTop: "18px",
                paddingTop: "14px",
                borderTop: "1px solid #334155",
                flexWrap: "wrap",
                gap: "10px",
              }}
            >
              <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                Filename: <strong>{viewingBillExpense.bill_original_name || viewingBillExpense.bill_attachment}</strong>
              </div>

              <div style={{ display: "flex", gap: "10px" }}>
                <a
                  href={`${BASE_URL}/uploads/${viewingBillExpense.bill_attachment}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 16px",
                    borderRadius: "6px",
                    backgroundColor: "#0284c7",
                    color: "#ffffff",
                    textDecoration: "none",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  <FaExternalLinkAlt /> Open in New Tab
                </a>
                <a
                  href={`${BASE_URL}/api/expenses/bill/${viewingBillExpense.bill_attachment}?download=1`}
                  download
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    padding: "8px 16px",
                    borderRadius: "6px",
                    backgroundColor: "#10b981",
                    color: "#ffffff",
                    textDecoration: "none",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  <FaDownload /> Download Bill
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 3: SUPPLIER RECORD PAYMENT POPUP (EXISTING)         */}
      {/* ========================================================= */}
      {showSupplierPaymentPopup && selectedSupplier && (
        <div style={styles.modalOverlay} onClick={() => setShowSupplierPaymentPopup(false)}>
          <div style={styles.modalContent} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h2 style={styles.modalTitle}>Record Supplier Payment</h2>
                <div style={{ color: "#94a3b8", marginTop: "4px", fontSize: "13px" }}>
                  {selectedSupplier.name} ({selectedSupplier.company})
                </div>
                <div style={{ color: "#f59e0b", marginTop: "2px", fontSize: "13px", fontWeight: "600" }}>
                  Remaining Balance: {formatSGD(selectedSupplier.remaining_balance)}
                </div>
              </div>
              <button style={styles.closeBtn} onClick={() => setShowSupplierPaymentPopup(false)}>
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleRecordSupplierPayment}>
              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Amount (SGD) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="Enter payment amount"
                  value={supplierPaymentForm.amount}
                  onChange={(e) => setSupplierPaymentForm({ ...supplierPaymentForm, amount: e.target.value })}
                  style={styles.formInput}
                />
              </div>

              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Payment Method</label>
                <select
                  value={supplierPaymentForm.payment_method}
                  onChange={(e) => setSupplierPaymentForm({ ...supplierPaymentForm, payment_method: e.target.value })}
                  style={styles.formInput}
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Credit Card">Credit Card</option>
                  <option value="UPI">UPI / PayNow</option>
                </select>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Reference Number</label>
                <input
                  type="text"
                  placeholder="Cheque number, transaction ID..."
                  value={supplierPaymentForm.reference_number}
                  onChange={(e) => setSupplierPaymentForm({ ...supplierPaymentForm, reference_number: e.target.value })}
                  style={styles.formInput}
                />
              </div>

              <div style={styles.formGroup}>
                <label style={styles.formLabel}>Notes</label>
                <textarea
                  rows="2"
                  placeholder="Additional notes..."
                  value={supplierPaymentForm.notes}
                  onChange={(e) => setSupplierPaymentForm({ ...supplierPaymentForm, notes: e.target.value })}
                  style={{ ...styles.formInput, resize: "vertical" }}
                />
              </div>

              <div style={styles.modalFooter}>
                <button
                  type="button"
                  style={styles.cancelBtn}
                  onClick={() => setShowSupplierPaymentPopup(false)}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.submitBtn}>
                  Record Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL 4: SUPPLIER DETAILS POPUP (EXISTING)                */}
      {/* ========================================================= */}
      {showSupplierDetailsPopup && selectedSupplier && (
        <div style={styles.modalOverlay} onClick={() => setShowSupplierDetailsPopup(false)}>
          <div style={{ ...styles.modalContent, maxWidth: "800px" }} onClick={(e) => e.stopPropagation()}>
            <div style={styles.modalHeader}>
              <div>
                <h2 style={styles.modalTitle}>{selectedSupplier.name} - Details</h2>
                <div style={{ color: "#94a3b8", fontSize: "13px", marginTop: "4px" }}>
                  {selectedSupplier.company} | {selectedSupplier.phone || "No phone"} | {selectedSupplier.email || "No email"}
                </div>
              </div>
              <button style={styles.closeBtn} onClick={() => setShowSupplierDetailsPopup(false)}>
                <FaTimes />
              </button>
            </div>

            {/* Summary */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "12px", marginBottom: "20px" }}>
              <div style={{ padding: "12px", backgroundColor: "#0f172a", borderRadius: "8px", border: "1px solid #334155" }}>
                <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>Total Purchase</div>
                <div style={{ fontSize: "18px", fontWeight: "700", color: "#f8fafc", marginTop: "4px" }}>
                  {formatSGD(selectedSupplier.total_purchase)}
                </div>
              </div>
              <div style={{ padding: "12px", backgroundColor: "#0f172a", borderRadius: "8px", border: "1px solid #334155" }}>
                <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>Total Paid</div>
                <div style={{ fontSize: "18px", fontWeight: "700", color: "#10b981", marginTop: "4px" }}>
                  {formatSGD(selectedSupplier.total_paid)}
                </div>
              </div>
              <div style={{ padding: "12px", backgroundColor: "#0f172a", borderRadius: "8px", border: "1px solid #334155" }}>
                <div style={{ fontSize: "11px", color: "#94a3b8", textTransform: "uppercase" }}>Remaining</div>
                <div style={{ fontSize: "18px", fontWeight: "700", color: "#f59e0b", marginTop: "4px" }}>
                  {formatSGD(selectedSupplier.remaining_balance)}
                </div>
              </div>
            </div>

            {/* Payment History */}
            <div style={{ marginBottom: "20px" }}>
              <h3 style={{ fontSize: "15px", fontWeight: "600", color: "#f8fafc", marginBottom: "10px" }}>
                Payment History
              </h3>
              <div style={{ maxHeight: "200px", overflowY: "auto", border: "1px solid #334155", borderRadius: "8px" }}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Amount</th>
                      <th style={styles.th}>Method</th>
                      <th style={styles.th}>Reference</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedSupplier.payments && selectedSupplier.payments.length > 0 ? (
                      selectedSupplier.payments.map((p) => (
                        <tr key={p.id}>
                          <td style={styles.td}>{formatDateStr(p.payment_date)}</td>
                          <td style={styles.td}><strong>{formatSGD(p.amount)}</strong></td>
                          <td style={styles.td}>{p.payment_method}</td>
                          <td style={styles.td}>{p.reference_number || "—"}</td>
                          <td style={{ ...styles.td, textAlign: "right" }}>
                            <button
                              onClick={() => handleDeleteSupplierPayment(p.id)}
                              style={styles.actionBtn("#ef4444")}
                              title="Delete payment"
                            >
                              <FaTrash />
                            </button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="5" style={{ textAlign: "center", padding: "20px", color: "#94a3b8" }}>
                          No payment records found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={styles.modalFooter}>
              <button
                type="button"
                style={styles.submitBtn}
                onClick={() => setShowSupplierDetailsPopup(false)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentTracking;
