import React, { useState, useEffect, useCallback } from "react";
import {
  FaShoppingCart,
  FaMoneyBillWave,
  FaChartLine,
  FaSpinner,
  FaCalendarDay,
  FaCalendarWeek,
  FaCalendarAlt,
  FaReceipt,
  FaArrowRight,
  FaCreditCard,
  FaCheckCircle,
  FaTimes,
} from "react-icons/fa";
import axios from "axios";
import { useNavigate } from "react-router-dom";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const Dashboard = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [revenuePreset, setRevenuePreset] = useState("all");
  const [revenueDateFrom, setRevenueDateFrom] = useState("");
  const [revenueDateTo, setRevenueDateTo] = useState("");
  const [stats, setStats] = useState({
    billing: {
      today: { bills: 0, sales: 0, average: 0 },
      thisWeek: { bills: 0, sales: 0 },
      thisMonth: { bills: 0, sales: 0 },
      pendingItems: 0,
      pendingInvoicesCount: 0,
      pendingInvoicesTotal: 0,
      totalPayments: 0,
      revenueCount: 0,
    },
    paymentMethods: [],
    recentBills: [],
  });

  const applyRevenuePreset = (preset) => {
    setRevenuePreset(preset);
    if (preset === "all") {
      setRevenueDateFrom("");
      setRevenueDateTo("");
      return;
    }
    if (preset === "custom") return;

    const sgTodayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
    const [ty, tm, td] = sgTodayStr.split("-").map(Number);
    const sgToday = new Date(Date.UTC(ty, tm - 1, td));

    if (preset === "today") {
      setRevenueDateFrom(sgTodayStr);
      setRevenueDateTo(sgTodayStr);
    } else if (preset === "this_week") {
      const dow = (sgToday.getUTCDay() + 6) % 7;
      const start = new Date(sgToday);
      start.setUTCDate(sgToday.getUTCDate() - dow);
      setRevenueDateFrom(start.toISOString().slice(0, 10));
      setRevenueDateTo(sgTodayStr);
    } else if (preset === "this_month") {
      setRevenueDateFrom(`${sgTodayStr.slice(0, 7)}-01`);
      setRevenueDateTo(sgTodayStr);
    } else if (preset === "last_month") {
      const firstThisMonth = new Date(Date.UTC(ty, tm - 1, 1));
      const lastPrevMonth = new Date(firstThisMonth.getTime() - 86400000);
      const firstPrevMonth = new Date(Date.UTC(lastPrevMonth.getUTCFullYear(), lastPrevMonth.getUTCMonth(), 1));
      setRevenueDateFrom(firstPrevMonth.toISOString().slice(0, 10));
      setRevenueDateTo(lastPrevMonth.toISOString().slice(0, 10));
    } else if (preset === "this_year") {
      setRevenueDateFrom(`${ty}-01-01`);
      setRevenueDateTo(sgTodayStr);
    }
  };

  const normalizeMethodKey = (raw) => {
    const val = String(raw || "cash")
      .trim()
      .toLowerCase()
      .replace(/-/g, "_")
      .replace(/\s+/g, "_");
    if (val.includes("paynow") || val === "pay_now") return "paynow";
    if (val.includes("bank") || val.includes("transfer") || val.includes("giro")) return "bank_transfer";
    if (val.includes("cash")) return "cash";
    return val || "cash";
  };

  const formatMethodLabel = (raw) => {
    const k = normalizeMethodKey(raw);
    if (k === "bank_transfer") return "Bank Transfer";
    if (k === "paynow") return "PayNow";
    if (k === "cash") return "Cash";
    return raw || "Cash";
  };

  const fetchDashboardData = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const effFrom =
        revenueDateFrom && revenueDateTo && revenueDateFrom > revenueDateTo ? revenueDateTo : revenueDateFrom;
      const effTo =
        revenueDateFrom && revenueDateTo && revenueDateFrom > revenueDateTo ? revenueDateFrom : revenueDateTo;
      const hasDateFilter = Boolean(effFrom || effTo);

      const dashboardParams = {};
      if (effFrom) dashboardParams.date_from = effFrom;
      if (effTo) dashboardParams.date_to = effTo;

      const [invStatsRes, billingStatsRes, invoicesRes] = await Promise.allSettled([
        axios.get(`${API_BASE_URL}/api/invoice/stats/dashboard`, { params: dashboardParams }),
        axios.get(`${API_BASE_URL}/api/billing/statistics`),
        axios.get(`${API_BASE_URL}/api/invoice?page=1&per_page=500`),
      ]);

      const invStats = invStatsRes.status === "fulfilled" ? invStatsRes.value.data || {} : {};
      const billingStats = billingStatsRes.status === "fulfilled" ? billingStatsRes.value.data || {} : {};
      const rawInvData = invoicesRes.status === "fulfilled" ? invoicesRes.value.data : null;

      const allInvoices = Array.isArray(rawInvData?.items)
        ? rawInvData.items
        : Array.isArray(rawInvData?.invoices)
        ? rawInvData.invoices
        : Array.isArray(rawInvData)
        ? rawInvData
        : [];

      const recentBills = allInvoices.slice(0, 6);

      // Prefer synced backend /api/invoice/stats/dashboard when available (and honors date filter);
      // otherwise compute client-side from /api/invoice items + /api/billing/statistics.
      const backendSupportsDateFilter = !hasDateFilter || invStats.filteredByDate === true;
      if (
        backendSupportsDateFilter &&
        invStats.today &&
        invStats.thisWeek &&
        invStats.thisMonth &&
        Array.isArray(invStats.paymentMethods)
      ) {
        const totalPayments =
          typeof invStats.totalRevenue === "number"
            ? invStats.totalRevenue
            : invStats.paymentMethods.reduce((sum, m) => sum + (m.total || 0), 0);
        const revCount =
          typeof invStats.revenueCount === "number"
            ? invStats.revenueCount
            : invStats.paymentMethods.reduce((sum, m) => sum + (Number(m.count) || 0), 0);

        setStats({
          billing: {
            today: invStats.today,
            thisWeek: invStats.thisWeek,
            thisMonth: invStats.thisMonth,
            pendingItems: billingStats.pendingItems || 0,
            pendingInvoicesCount: invStats.stats?.pendingInvoices?.count || 0,
            pendingInvoicesTotal: invStats.stats?.pendingInvoices?.total || 0,
            totalPayments,
            revenueCount: revCount,
          },
          paymentMethods: invStats.paymentMethods,
          recentBills,
        });
      } else {
        const sgTodayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
        const [ty, tm, td] = sgTodayStr.split("-").map(Number);
        const sgTodayDate = new Date(Date.UTC(ty, tm - 1, td));
        const dayOfWeek = (sgTodayDate.getUTCDay() + 6) % 7; // Mon = 0 .. Sun = 6
        const sgWeekStart = new Date(sgTodayDate);
        sgWeekStart.setUTCDate(sgTodayDate.getUTCDate() - dayOfWeek);
        const sgWeekStartStr = sgWeekStart.toISOString().slice(0, 10);
        const sgMonthPrefix = sgTodayStr.slice(0, 7);

        let invTodayCount = 0;
        let invTodaySales = 0;
        let invWeekCount = 0;
        let invWeekSales = 0;
        let invMonthCount = 0;
        let invMonthSales = 0;
        let unpaidCount = 0;
        let unpaidTotal = 0;

        const pmMap = {
          cash: { method: "cash", count: 0, total: 0 },
          paynow: { method: "paynow", count: 0, total: 0 },
          bank_transfer: { method: "bank_transfer", count: 0, total: 0 },
        };

        const inRevRange = (dStr) => {
          if (!hasDateFilter) return true;
          if (!dStr) return false;
          if (effFrom && dStr < effFrom) return false;
          if (effTo && dStr > effTo) return false;
          return true;
        };

        // Seed from Bill paymentMethods only when not date-filtering client-side
        if (!hasDateFilter) {
          (billingStats.paymentMethods || []).forEach((m) => {
            const k = normalizeMethodKey(m.method);
            if (!pmMap[k]) pmMap[k] = { method: k, count: 0, total: 0 };
            pmMap[k].count += Number(m.count) || 0;
            pmMap[k].total += Number(m.total) || 0;
          });
        }

        allInvoices.forEach((inv) => {
          if ((inv.status || "").toLowerCase() === "cancelled") return;
          const total = parseFloat(inv.total) || 0;
          const rawDate = inv.invoice_date || inv.invoiceDate || inv.created_at || inv.createdAt || "";
          const dateStr = String(rawDate).slice(0, 10);
          const rawPayDate = inv.payment_date || inv.paymentDate || rawDate;
          const payDateStr = String(rawPayDate).slice(0, 10);

          if (dateStr === sgTodayStr) {
            invTodayCount += 1;
            invTodaySales += total;
          }
          if (dateStr && dateStr >= sgWeekStartStr && dateStr <= sgTodayStr) {
            invWeekCount += 1;
            invWeekSales += total;
          }
          if (dateStr.startsWith(sgMonthPrefix)) {
            invMonthCount += 1;
            invMonthSales += total;
          }

          const pStatus = (inv.payment_status || inv.paymentStatus || "unpaid").toLowerCase();
          if (pStatus === "paid") {
            if (inRevRange(payDateStr)) {
              const k = normalizeMethodKey(inv.payment_method || inv.paymentMethod);
              if (!pmMap[k]) pmMap[k] = { method: k, count: 0, total: 0 };
              pmMap[k].count += 1;
              pmMap[k].total += total;
            }
          } else {
            unpaidCount += 1;
            unpaidTotal += total;
          }
        });

        const todayBills = invStats.today?.bills ?? ((billingStats.today?.bills || 0) + invTodayCount);
        const todaySales = invStats.today?.sales ?? ((billingStats.today?.sales || 0) + invTodaySales);
        const weekBills = invStats.thisWeek?.bills ?? ((billingStats.thisWeek?.bills || 0) + invWeekCount);
        const weekSales = invStats.thisWeek?.sales ?? ((billingStats.thisWeek?.sales || 0) + invWeekSales);
        const monthBills = invStats.thisMonth?.bills ?? ((billingStats.thisMonth?.bills || 0) + invMonthCount);
        const monthSales = invStats.thisMonth?.sales ?? ((billingStats.thisMonth?.sales || 0) + invMonthSales);

        const paymentMethods = Object.values(pmMap);
        const totalPayments = paymentMethods.reduce((s, m) => s + (m.total || 0), 0);
        const revCount = paymentMethods.reduce((s, m) => s + (Number(m.count) || 0), 0);

        setStats({
          billing: {
            today: {
              bills: todayBills,
              sales: todaySales,
              average: todayBills > 0 ? todaySales / todayBills : 0,
            },
            thisWeek: { bills: weekBills, sales: weekSales },
            thisMonth: { bills: monthBills, sales: monthSales },
            pendingItems: billingStats.pendingItems || 0,
            pendingInvoicesCount: invStats.stats?.pendingInvoices?.count ?? unpaidCount,
            pendingInvoicesTotal: invStats.stats?.pendingInvoices?.total ?? unpaidTotal,
            totalPayments,
            revenueCount: revCount,
          },
          paymentMethods,
          recentBills,
        });
      }

      if (invStatsRes.status === "rejected" && billingStatsRes.status === "rejected" && invoicesRes.status === "rejected") {
        setError("Failed to load sales data. Please try again.");
      }
    } catch (err) {
      console.error("Error fetching dashboard data:", err);
      setError("Failed to load sales data. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [revenueDateFrom, revenueDateTo]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const formatCurrency = (amount) => {
    return new Intl.NumberFormat("en-SG", {
      style: "currency",
      currency: "SGD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount || 0);
  };

  const formatDate = (dateString) => {
    if (!dateString) return "-";
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString("en-SG", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return dateString;
    }
  };

  const styles = {
    container: {
      padding: "clamp(12px, 2.5vw, 24px)",
      backgroundColor: "#0f172a",
      minHeight: "100vh",
      fontFamily: "Inter, system-ui, -apple-system, sans-serif",
      color: "#e2e8f0",
    },
    header: {
      marginBottom: "28px",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      flexWrap: "wrap",
      gap: "16px",
    },
    title: {
      margin: 0,
      color: "#ffffff",
      fontSize: "26px",
      fontWeight: "700",
      letterSpacing: "-0.5px",
    },
    subtitle: {
      color: "#94a3b8",
      marginTop: "4px",
      fontSize: "14px",
    },
    refreshButton: {
      backgroundColor: "#2563eb",
      color: "white",
      border: "none",
      padding: "10px 18px",
      borderRadius: "8px",
      cursor: "pointer",
      fontSize: "14px",
      fontWeight: "500",
      display: "flex",
      alignItems: "center",
      gap: "8px",
      transition: "background-color 0.2s",
    },
    cards: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
      gap: "20px",
      marginBottom: "28px",
    },
    card: {
      backgroundColor: "#1e293b",
      padding: "22px",
      borderRadius: "14px",
      boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
      display: "flex",
      alignItems: "center",
      gap: "16px",
      border: "1px solid #334155",
      transition: "transform 0.2s, box-shadow 0.2s",
    },
    icon: {
      fontSize: "28px",
      padding: "12px",
      borderRadius: "12px",
      backgroundColor: "rgba(255,255,255,0.06)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    },
    cardContent: {
      flex: 1,
    },
    cardLabel: {
      color: "#94a3b8",
      fontSize: "13px",
      fontWeight: "500",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      marginBottom: "4px",
    },
    cardValue: {
      color: "#ffffff",
      fontSize: "22px",
      fontWeight: "700",
      margin: 0,
    },
    cardSmallValue: {
      color: "#94a3b8",
      fontSize: "12px",
      marginTop: "4px",
    },
    grid2: {
      display: "grid",
      gridTemplateColumns: "2fr 1fr",
      gap: "24px",
      marginBottom: "24px",
    },
    tableContainer: {
      backgroundColor: "#1e293b",
      padding: "22px",
      borderRadius: "14px",
      boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
      border: "1px solid #334155",
    },
    tableHeader: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: "16px",
    },
    tableTitle: {
      fontSize: "17px",
      fontWeight: "600",
      color: "#ffffff",
      margin: 0,
      display: "flex",
      alignItems: "center",
      gap: "10px",
    },
    viewAllLink: {
      color: "#3b82f6",
      fontSize: "13px",
      cursor: "pointer",
      textDecoration: "none",
      display: "flex",
      alignItems: "center",
      gap: "6px",
      padding: "6px 14px",
      backgroundColor: "rgba(59, 130, 246, 0.12)",
      borderRadius: "20px",
      fontWeight: "500",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
    },
    th: {
      padding: "12px 14px",
      borderBottom: "1px solid #334155",
      textAlign: "left",
      color: "#94a3b8",
      fontWeight: "500",
      fontSize: "12px",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
    },
    td: {
      padding: "12px 14px",
      borderBottom: "1px solid #334155",
      textAlign: "left",
      fontSize: "14px",
    },
    statusBadge: {
      padding: "3px 10px",
      borderRadius: "12px",
      fontSize: "11px",
      fontWeight: "600",
      textTransform: "capitalize",
      display: "inline-block",
    },
    paidBadge: {
      backgroundColor: "rgba(16, 185, 129, 0.15)",
      color: "#10b981",
      border: "1px solid rgba(16, 185, 129, 0.3)",
    },
    pendingBadge: {
      backgroundColor: "rgba(245, 158, 11, 0.15)",
      color: "#f59e0b",
      border: "1px solid rgba(245, 158, 11, 0.3)",
    },
    partialBadge: {
      backgroundColor: "rgba(59, 130, 246, 0.15)",
      color: "#3b82f6",
      border: "1px solid rgba(59, 130, 246, 0.3)",
    },
    loadingContainer: {
      display: "flex",
      justifyContent: "center",
      alignItems: "center",
      height: "400px",
      flexDirection: "column",
      gap: "16px",
    },
    errorContainer: {
      backgroundColor: "rgba(239, 68, 68, 0.15)",
      color: "#ef4444",
      padding: "14px 18px",
      borderRadius: "8px",
      marginBottom: "20px",
      border: "1px solid rgba(239, 68, 68, 0.3)",
      display: "flex",
      alignItems: "center",
      gap: "10px",
    },
    paymentGrid: {
      display: "flex",
      flexDirection: "column",
      gap: "12px",
      marginTop: "12px",
    },
    paymentCard: {
      backgroundColor: "#0f172a",
      padding: "14px 16px",
      borderRadius: "10px",
      border: "1px solid #334155",
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
    },
    paymentMethod: {
      color: "#e2e8f0",
      fontSize: "14px",
      fontWeight: "500",
      textTransform: "capitalize",
      display: "flex",
      alignItems: "center",
      gap: "10px",
    },
    paymentAmount: {
      fontSize: "16px",
      fontWeight: "700",
      color: "#ffffff",
      textAlign: "right",
    },
    paymentCount: {
      color: "#94a3b8",
      fontSize: "11px",
      marginTop: "2px",
      textAlign: "right",
    },
  };

  if (loading) {
    return (
      <div style={styles.container}>
        <div style={styles.loadingContainer}>
          <FaSpinner style={{ fontSize: "36px", color: "#3b82f6" }} className="animate-spin" />
          <p style={{ color: "#94a3b8" }}>Loading sales dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Sales Dashboard</h2>
          <p style={styles.subtitle}>
            Overview of sales revenue and transactions (SGD $)
          </p>
        </div>
        <button style={styles.refreshButton} onClick={fetchDashboardData}>
          <FaChartLine /> Refresh Sales Data
        </button>
      </div>

      {/* Total Revenue Date Filter */}
      <div
        style={{
          backgroundColor: "#1e293b",
          border: "1px solid #334155",
          borderRadius: "12px",
          padding: "11px 16px",
          marginBottom: "20px",
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "10px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", fontWeight: "600", color: "#10b981" }}>
          <FaCalendarAlt /> Total Revenue Received Filter:
        </div>

        <select
          aria-label="Revenue Date Range Preset"
          value={revenuePreset}
          onChange={(e) => applyRevenuePreset(e.target.value)}
          style={{
            backgroundColor: "#0f172a",
            border: "1px solid #334155",
            borderRadius: "8px",
            padding: "8px 12px",
            color: "#ffffff",
            fontSize: "13px",
            cursor: "pointer",
            outline: "none",
          }}
        >
          <option value="all">All Time</option>
          <option value="today">Today</option>
          <option value="this_week">This Week</option>
          <option value="this_month">This Month</option>
          <option value="last_month">Last Month</option>
          <option value="this_year">This Year</option>
          <option value="custom">Custom Date Range</option>
        </select>

        <div style={{ display: "inline-flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          <span style={{ fontSize: "12px", color: "#94a3b8" }}>From</span>
          <input
            aria-label="Revenue From Date"
            type="date"
            value={revenueDateFrom}
            onChange={(e) => {
              setRevenuePreset("custom");
              setRevenueDateFrom(e.target.value);
            }}
            style={{
              backgroundColor: "#0f172a",
              border: "1px solid #334155",
              borderRadius: "8px",
              padding: "7px 10px",
              color: "#ffffff",
              fontSize: "13px",
              outline: "none",
            }}
          />
          <span style={{ fontSize: "12px", color: "#94a3b8" }}>To</span>
          <input
            aria-label="Revenue To Date"
            type="date"
            value={revenueDateTo}
            onChange={(e) => {
              setRevenuePreset("custom");
              setRevenueDateTo(e.target.value);
            }}
            style={{
              backgroundColor: "#0f172a",
              border: "1px solid #334155",
              borderRadius: "8px",
              padding: "7px 10px",
              color: "#ffffff",
              fontSize: "13px",
              outline: "none",
            }}
          />
        </div>

        {(revenueDateFrom || revenueDateTo) && (
          <button
            type="button"
            onClick={() => applyRevenuePreset("all")}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "5px",
              padding: "7px 12px",
              borderRadius: "8px",
              border: "1px solid rgba(248,113,113,0.4)",
              backgroundColor: "rgba(239,68,68,0.12)",
              color: "#f87171",
              fontSize: "12px",
              fontWeight: "600",
              cursor: "pointer",
            }}
          >
            <FaTimes size={11} /> Clear Date Filter
          </button>
        )}
      </div>

      {/* Error Message */}
      {error && (
        <div style={styles.errorContainer}>
          <span>{error}</span>
        </div>
      )}

      {/* Top 4 Sales Cards */}
      <div style={styles.cards}>
        {/* Today's Sales */}
        <div style={styles.card}>
          <div style={{ ...styles.icon, color: "#3b82f6" }}>
            <FaCalendarDay />
          </div>
          <div style={styles.cardContent}>
            <div style={styles.cardLabel}>Today's Sales</div>
            <div style={styles.cardValue}>
              {formatCurrency(stats.billing.today.sales)}
            </div>
            <div style={styles.cardSmallValue}>
              {stats.billing.today.bills} bills · Avg: {formatCurrency(stats.billing.today.average)}
            </div>
          </div>
        </div>

        {/* This Week's Sales */}
        <div style={styles.card}>
          <div style={{ ...styles.icon, color: "#f59e0b" }}>
            <FaCalendarWeek />
          </div>
          <div style={styles.cardContent}>
            <div style={styles.cardLabel}>This Week's Sales</div>
            <div style={styles.cardValue}>
              {formatCurrency(stats.billing.thisWeek.sales)}
            </div>
            <div style={styles.cardSmallValue}>
              {stats.billing.thisWeek.bills} bills recorded this week
            </div>
          </div>
        </div>

        {/* This Month's Sales */}
        <div style={styles.card}>
          <div style={{ ...styles.icon, color: "#8b5cf6" }}>
            <FaCalendarAlt />
          </div>
          <div style={styles.cardContent}>
            <div style={styles.cardLabel}>This Month's Sales</div>
            <div style={styles.cardValue}>
              {formatCurrency(stats.billing.thisMonth.sales)}
            </div>
            <div style={styles.cardSmallValue}>
              {stats.billing.thisMonth.bills} bills recorded this month
            </div>
          </div>
        </div>

        {/* Total Payments / Revenue */}
        <div style={styles.card}>
          <div style={{ ...styles.icon, color: "#10b981" }}>
            <FaMoneyBillWave />
          </div>
          <div style={styles.cardContent}>
            <div style={styles.cardLabel}>Total Revenue Received</div>
            <div style={styles.cardValue}>
              {formatCurrency(stats.billing.totalPayments || 0)}
            </div>
            <div style={styles.cardSmallValue}>
              {revenueDateFrom || revenueDateTo
                ? `${revenueDateFrom ? formatDate(revenueDateFrom) : "Start"} – ${revenueDateTo ? formatDate(revenueDateTo) : "Now"} (${stats.billing.revenueCount || 0} paid)`
                : stats.billing.pendingInvoicesCount > 0
                ? `${stats.billing.pendingInvoicesCount} unpaid (${formatCurrency(stats.billing.pendingInvoicesTotal)})`
                : stats.billing.pendingItems > 0
                ? `${stats.billing.pendingItems} items pending delivery`
                : "All payments & collections"}
            </div>
          </div>
        </div>
      </div>

      {/* Main Content Grid: Recent Sales & Payment Methods Breakdown */}
      <div className="pq-grid-stack" style={styles.grid2}>
        {/* Recent Invoices */}
        <div style={styles.tableContainer}>
          <div style={styles.tableHeader}>
            <h3 style={styles.tableTitle}>
              <FaReceipt color="#3b82f6" />
              Recent Invoices
            </h3>
            <span
              style={styles.viewAllLink}
              onClick={() => navigate("/invoice")}
            >
              View All Invoices <FaArrowRight size={12} />
            </span>
          </div>
          <div className="pq-table-scroll">
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Invoice #</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Date</th>
                <th style={styles.th}>Payment</th>
                <th style={styles.th}>Status</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Total (SGD)</th>
              </tr>
            </thead>
            <tbody>
              {stats.recentBills.length > 0 ? (
                stats.recentBills.map((inv) => {
                  const status = (inv.paymentStatus || inv.payment_status || inv.status || "pending").toLowerCase();
                  const badgeStyle =
                    status === "paid"
                      ? styles.paidBadge
                      : status === "partial"
                      ? styles.partialBadge
                      : styles.pendingBadge;

                  return (
                    <tr key={inv.id}>
                      <td style={styles.td}>
                        <span style={{ fontWeight: "600", color: "#38bdf8" }}>
                          {inv.invoiceNumber || inv.invoice_number}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <div style={{ fontWeight: "500" }}>
                          {inv.customerName || inv.customer_name || "Walk-in Customer"}
                        </div>
                        {(inv.customerPhone || inv.customer_phone) && (
                          <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                            {inv.customerPhone || inv.customer_phone}
                          </div>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: "#94a3b8", fontSize: "13px" }}>
                          {formatDate(inv.invoiceDate || inv.invoice_date || inv.createdAt || inv.created_at)}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: "#cbd5e1" }}>
                          {formatMethodLabel(inv.paymentMethod || inv.payment_method || "Cash")}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ ...styles.statusBadge, ...badgeStyle }}>
                          {inv.paymentStatus || inv.payment_status || inv.status || "Pending"}
                        </span>
                      </td>
                      <td style={{ ...styles.td, textAlign: "right" }}>
                        <span style={{ fontWeight: "700", color: "#ffffff" }}>
                          {formatCurrency(inv.total)}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan="6"
                    style={{ ...styles.td, textAlign: "center", padding: "40px" }}
                  >
                    <FaShoppingCart
                      size={32}
                      style={{ opacity: 0.4, marginBottom: "12px", color: "#64748b" }}
                    />
                    <div style={{ color: "#94a3b8" }}>No recent invoices found</div>
                    <div style={{ fontSize: "12px", color: "#64748b", marginTop: "4px" }}>
                      Create a new invoice to record sales
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          </div>
        </div>

        {/* Payment Methods Breakdown */}
        <div style={styles.tableContainer}>
          <div style={styles.tableHeader}>
            <h3 style={styles.tableTitle}>
              <FaCreditCard color="#10b981" />
              Payment Methods Breakdown
            </h3>
          </div>

          {(() => {
            const methodConfig = [
              { key: "cash", label: "Cash", color: "#10b981" },
              { key: "paynow", label: "PayNow", color: "#8b5cf6" },
              { key: "bank_transfer", label: "Bank Transfer", color: "#06b6d4" },
            ];
            const dataMap = {};
            stats.paymentMethods.forEach((m) => {
              dataMap[normalizeMethodKey(m.method)] = m;
            });
            return (
              <div style={styles.paymentGrid}>
                {methodConfig.map((cfg) => {
                  const m = dataMap[cfg.key];
                  return (
                    <div key={cfg.key} style={styles.paymentCard}>
                      <div style={styles.paymentMethod}>
                        <span
                          style={{
                            width: "10px",
                            height: "10px",
                            borderRadius: "50%",
                            backgroundColor: cfg.color,
                            display: "inline-block",
                          }}
                        />
                        <span>{cfg.label}</span>
                      </div>
                      <div>
                        <div style={styles.paymentAmount}>
                          {formatCurrency(m?.total || 0)}
                        </div>
                        <div style={styles.paymentCount}>
                          {m?.count || 0} {(m?.count || 0) === 1 ? "sale" : "sales"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {/* Grand Total Card */}
          <div
            style={{
              marginTop: "20px",
              padding: "16px",
              backgroundColor: "#0f172a",
              borderRadius: "10px",
              border: "1px solid #334155",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <span style={{ color: "#94a3b8", fontSize: "13px" }}>
                Total Revenue
              </span>
              <span
                style={{
                  fontSize: "18px",
                  fontWeight: "700",
                  color: "#10b981",
                }}
              >
                {formatCurrency(stats.billing.totalPayments || 0)}
              </span>
            </div>
            <div
              style={{
                fontSize: "11px",
                color: "#64748b",
                marginTop: "4px",
                display: "flex",
                alignItems: "center",
                gap: "4px",
              }}
            >
              <FaCheckCircle size={10} color="#10b981" />{" "}
              {revenueDateFrom || revenueDateTo
                ? `Filtered: ${revenueDateFrom ? formatDate(revenueDateFrom) : "Start"} – ${revenueDateTo ? formatDate(revenueDateTo) : "Now"}`
                : "Cumulative sales collected"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
