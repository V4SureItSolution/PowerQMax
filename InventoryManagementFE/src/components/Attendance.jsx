import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  FaCalendarCheck,
  FaCalendarDay,
  FaChevronLeft,
  FaChevronRight,
  FaUserTimes,
  FaCheckCircle,
  FaClock,
  FaSearch,
  FaEdit,
  FaTimes,
  FaSpinner,
  FaCalendarPlus,
  FaTrash,
  FaCalendarAlt,
} from "react-icons/fa";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5001";

const getSgDateString = (d = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(d);

const getSgClockString = (d = new Date()) =>
  new Intl.DateTimeFormat("en-SG", {
    timeZone: "Asia/Singapore",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(d);

const Attendance = () => {
  const [loading, setLoading] = useState(true);
  const [sgClock, setSgClock] = useState(getSgClockString());
  const [rosterData, setRosterData] = useState({
    date: getSgDateString(),
    office_hours: "08:00 AM - 05:00 PM",
    is_sunday: false,
    is_holiday: false,
    holiday_type: null,
    holiday_name: null,
    total_employees: 0,
    present_count: 0,
    absent_count: 0,
    leave_count: 0,
    holiday_count: 0,
    roster: [],
  });

  const [selectedDate, setSelectedDate] = useState(getSgDateString());
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");

  // Modal State for marking Absent / Leave / Overtime
  const [showModal, setShowModal] = useState(false);
  const [modalEmployee, setModalEmployee] = useState(null);
  const [modalStatus, setModalStatus] = useState("absent");
  const [modalNotes, setModalNotes] = useState("");
  const [modalOvertime, setModalOvertime] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  // Government Holiday Management Modal State
  const [showHolidayModal, setShowHolidayModal] = useState(false);
  const [holidays, setHolidays] = useState([]);
  const [holidayDate, setHolidayDate] = useState(getSgDateString());
  const [holidayName, setHolidayName] = useState("");
  const [holidaySubmitting, setHolidaySubmitting] = useState(false);

  // Singapore Holiday & Sunday Calendar Modal State
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(getSgDateString().slice(0, 7));

  const token = localStorage.getItem("token");
  const api = axios.create({
    baseURL: API_BASE_URL,
    headers: {
      "Content-Type": "application/json",
      Authorization: token ? `Bearer ${token}` : "",
    },
  });

  const showNotification = (msg, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    const timer = setInterval(() => setSgClock(getSgClockString()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    fetchDailyRoster(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    fetchHolidays();
  }, []);

  const fetchHolidays = async () => {
    try {
      const res = await api.get("/api/attendance/holidays");
      if (res.data?.success) {
        setHolidays(res.data.holidays || []);
      }
    } catch (err) {
      console.error("Error fetching holidays:", err);
    }
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    if (!holidayDate || !holidayName.trim()) {
      showNotification("Please enter both holiday date and name", true);
      return;
    }
    setHolidaySubmitting(true);
    try {
      const res = await api.post("/api/attendance/holidays", {
        date: holidayDate,
        name: holidayName.trim(),
      });
      if (res.data?.success) {
        showNotification(res.data.message || "Government holiday added");
        setHolidayName("");
        fetchHolidays();
        fetchDailyRoster(selectedDate);
      }
    } catch (err) {
      showNotification(err.response?.data?.error || "Failed to add holiday", true);
    } finally {
      setHolidaySubmitting(false);
    }
  };

  const handleDeleteHoliday = async (id) => {
    try {
      const res = await api.delete(`/api/attendance/holidays/${id}`);
      if (res.data?.success) {
        showNotification("Government holiday removed");
        fetchHolidays();
        fetchDailyRoster(selectedDate);
      }
    } catch (err) {
      showNotification(err.response?.data?.error || "Failed to delete holiday", true);
    }
  };

  const fetchDailyRoster = async (date) => {
    setLoading(true);
    try {
      const res = await api.get(`/api/attendance/daily-roster?date=${date}`);
      if (res.data?.success) {
        setRosterData(res.data);
      }
    } catch (err) {
      console.error("Error fetching daily roster:", err);
      showNotification(
        err.response?.data?.error || "Failed to load attendance roster",
        true
      );
    } finally {
      setLoading(false);
    }
  };

  const handleDateChange = (days) => {
    const current = new Date(`${selectedDate}T00:00:00+08:00`);
    current.setDate(current.getDate() + days);
    setSelectedDate(getSgDateString(current));
  };

  const handleSetToday = () => {
    setSelectedDate(getSgDateString());
  };

  // Open modal to mark absent, leave, or log daily overtime
  const handleOpenMarkModal = (emp, defaultStatus = "absent") => {
    if (rosterData.is_holiday) {
      showNotification(`No work allowed on ${rosterData.holiday_name}`, true);
      return;
    }
    setModalEmployee(emp);
    setModalStatus(defaultStatus);
    setModalNotes(emp.notes || "");
    setModalOvertime(emp.daily_overtime || 0);
    setShowModal(true);
  };

  // Submit absent/leave/present status with daily overtime
  const handleSaveStatus = async (e) => {
    e.preventDefault();
    if (!modalEmployee) return;

    setSubmitting(true);
    try {
      const res = await api.post("/api/attendance/mark-status", {
        employee_id: modalEmployee.employee_id,
        date: selectedDate,
        status: modalStatus,
        notes: modalNotes,
        overtime_hours: parseFloat(modalOvertime) || 0,
      });

      if (res.data?.success) {
        showNotification(
          `${modalEmployee.employee_name} updated successfully`
        );
        setShowModal(false);
        fetchDailyRoster(selectedDate);
      }
    } catch (err) {
      console.error("Error marking status:", err);
      showNotification("Failed to update status", true);
    } finally {
      setSubmitting(false);
    }
  };

  // Quick reset to Present (preserving any recorded overtime)
  const handleQuickResetPresent = async (emp) => {
    try {
      const res = await api.post("/api/attendance/mark-status", {
        employee_id: emp.employee_id,
        date: selectedDate,
        status: "present",
        notes: "",
        overtime_hours: emp.daily_overtime || 0,
      });

      if (res.data?.success) {
        showNotification(`${emp.employee_name} marked as Present`);
        fetchDailyRoster(selectedDate);
      }
    } catch (err) {
      console.error("Error setting present:", err);
      showNotification("Failed to reset status", true);
    }
  };

  // Filtered employees
  const filteredRoster = (rosterData.roster || []).filter((emp) => {
    const matchesSearch =
      emp.employee_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.employee_code?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.department?.toLowerCase().includes(searchTerm.toLowerCase());

    if (!matchesSearch) return false;

    if (statusFilter === "All") return true;
    if (statusFilter === "Present") return emp.status === "present";
    if (statusFilter === "Absent") return emp.status === "absent";
    if (statusFilter === "Leave")
      return emp.status === "leave" || emp.status === "half-day" || emp.status === "holiday";

    return true;
  });

  const totalDayOT = (rosterData.roster || []).reduce(
    (sum, r) => sum + (parseFloat(r.daily_overtime) || 0),
    0
  );

  const formattedDisplayDate = new Date(`${selectedDate}T00:00:00+08:00`).toLocaleDateString(
    "en-SG",
    {
      timeZone: "Asia/Singapore",
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    }
  );

  const isToday = selectedDate === getSgDateString();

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
      flexWrap: "wrap",
      gap: "16px",
      marginBottom: "24px",
    },
    title: {
      fontSize: "26px",
      fontWeight: "700",
      color: "#ffffff",
      margin: 0,
      display: "flex",
      alignItems: "center",
      gap: "10px",
    },
    subtitle: {
      color: "#94a3b8",
      fontSize: "14px",
      marginTop: "4px",
    },
    dateToolbar: {
      display: "flex",
      alignItems: "center",
      gap: "8px",
      backgroundColor: "#1e293b",
      padding: "6px 10px",
      borderRadius: "10px",
      border: "1px solid #334155",
    },
    dateButton: {
      backgroundColor: "#334155",
      color: "#ffffff",
      border: "none",
      padding: "8px 12px",
      borderRadius: "6px",
      cursor: "pointer",
      display: "flex",
      alignItems: "center",
      gap: "6px",
      fontSize: "13px",
      fontWeight: "500",
    },
    dateInput: {
      backgroundColor: "#0f172a",
      color: "#ffffff",
      border: "1px solid #475569",
      padding: "8px 12px",
      borderRadius: "6px",
      fontSize: "13px",
      outline: "none",
      cursor: "pointer",
    },
    officeBadge: {
      backgroundColor: "rgba(59, 130, 246, 0.12)",
      color: "#60a5fa",
      border: "1px solid rgba(59, 130, 246, 0.3)",
      padding: "6px 14px",
      borderRadius: "20px",
      fontSize: "13px",
      fontWeight: "500",
      display: "inline-flex",
      alignItems: "center",
      gap: "8px",
    },
    noticeCard: {
      backgroundColor: "rgba(30, 41, 59, 0.8)",
      border: "1px solid #334155",
      borderRadius: "12px",
      padding: "14px 18px",
      marginBottom: "24px",
      display: "flex",
      alignItems: "center",
      gap: "12px",
      fontSize: "13px",
      color: "#94a3b8",
    },
    kpiGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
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
    kpiIcon: {
      fontSize: "24px",
      padding: "12px",
      borderRadius: "10px",
      backgroundColor: "rgba(255, 255, 255, 0.05)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
    },
    kpiValue: {
      fontSize: "24px",
      fontWeight: "700",
      color: "#ffffff",
      margin: 0,
    },
    kpiLabel: {
      fontSize: "12px",
      color: "#94a3b8",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      fontWeight: "500",
    },
    controlsRow: {
      display: "flex",
      justifyContent: "space-between",
      alignItems: "center",
      gap: "16px",
      flexWrap: "wrap",
      marginBottom: "20px",
    },
    searchBox: {
      display: "flex",
      alignItems: "center",
      gap: "10px",
      backgroundColor: "#1e293b",
      padding: "8px 14px",
      borderRadius: "8px",
      border: "1px solid #334155",
      flex: 1,
      maxWidth: "350px",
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
      gap: "8px",
    },
    filterTab: (active) => ({
      padding: "8px 16px",
      borderRadius: "8px",
      border: active ? "1px solid #3b82f6" : "1px solid #334155",
      backgroundColor: active ? "#2563eb" : "#1e293b",
      color: active ? "#ffffff" : "#94a3b8",
      cursor: "pointer",
      fontSize: "13px",
      fontWeight: "500",
      transition: "all 0.2s",
    }),
    tableContainer: {
      backgroundColor: "#1e293b",
      borderRadius: "14px",
      border: "1px solid #334155",
      overflow: "hidden",
      boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
    },
    table: {
      width: "100%",
      borderCollapse: "collapse",
      textAlign: "left",
    },
    th: {
      padding: "14px 18px",
      backgroundColor: "#1e293b",
      color: "#94a3b8",
      fontSize: "12px",
      fontWeight: "600",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      borderBottom: "1px solid #334155",
    },
    td: {
      padding: "14px 18px",
      borderBottom: "1px solid #334155",
      fontSize: "13px",
    },
    badge: {
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      padding: "4px 10px",
      borderRadius: "14px",
      fontSize: "12px",
      fontWeight: "600",
      textTransform: "capitalize",
    },
    badgePresent: {
      backgroundColor: "rgba(16, 185, 129, 0.15)",
      color: "#10b981",
      border: "1px solid rgba(16, 185, 129, 0.3)",
    },
    badgeAbsent: {
      backgroundColor: "rgba(239, 68, 68, 0.15)",
      color: "#ef4444",
      border: "1px solid rgba(239, 68, 68, 0.3)",
    },
    badgeLeave: {
      backgroundColor: "rgba(245, 158, 11, 0.15)",
      color: "#f59e0b",
      border: "1px solid rgba(245, 158, 11, 0.3)",
    },
    actionBtn: {
      padding: "6px 12px",
      borderRadius: "6px",
      fontSize: "12px",
      fontWeight: "500",
      cursor: "pointer",
      border: "none",
      display: "inline-flex",
      alignItems: "center",
      gap: "6px",
      transition: "opacity 0.2s",
    },
    btnAbsent: {
      backgroundColor: "rgba(239, 68, 68, 0.2)",
      color: "#f87171",
      border: "1px solid rgba(239, 68, 68, 0.4)",
    },
    btnLeave: {
      backgroundColor: "rgba(245, 158, 11, 0.2)",
      color: "#fbbf24",
      border: "1px solid rgba(245, 158, 11, 0.4)",
    },
    btnPresent: {
      backgroundColor: "rgba(16, 185, 129, 0.2)",
      color: "#34d399",
      border: "1px solid rgba(16, 185, 129, 0.4)",
    },
    modalOverlay: {
      position: "fixed",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0,0,0,0.75)",
      backdropFilter: "blur(4px)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      zIndex: 9999,
      padding: "16px",
    },
    modalContent: {
      backgroundColor: "#1e293b",
      borderRadius: "14px",
      border: "1px solid #475569",
      width: "100%",
      maxWidth: "460px",
      padding: "24px",
      boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
    },
    formGroup: {
      marginBottom: "16px",
    },
    label: {
      display: "block",
      fontSize: "13px",
      fontWeight: "500",
      color: "#cbd5e1",
      marginBottom: "6px",
    },
    input: {
      width: "100%",
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      borderRadius: "8px",
      padding: "10px 12px",
      color: "#ffffff",
      fontSize: "13px",
      outline: "none",
      boxSizing: "border-box",
    },
  };

  return (
    <div style={styles.container}>
      {/* Toast Notification */}
      {toast && (
        <div
          style={{
            position: "fixed",
            top: "20px",
            right: "20px",
            padding: "12px 20px",
            borderRadius: "8px",
            backgroundColor: toast.isError ? "#ef4444" : "#10b981",
            color: "#ffffff",
            fontWeight: "500",
            zIndex: 10000,
            boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
          }}
        >
          {toast.msg}
        </div>
      )}

      {/* Header */}
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>
            <FaCalendarCheck color="#3b82f6" />
            Staff Attendance
          </h2>
          <p style={styles.subtitle}>{formattedDisplayDate} · SG Time: {sgClock}</p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
          {rosterData.is_holiday ? (
            <div
              style={{
                ...styles.officeBadge,
                backgroundColor:
                  rosterData.holiday_type === "government_holiday"
                    ? "rgba(168, 85, 247, 0.18)"
                    : "rgba(245, 158, 11, 0.15)",
                color:
                  rosterData.holiday_type === "government_holiday"
                    ? "#c084fc"
                    : "#fbbf24",
                border:
                  rosterData.holiday_type === "government_holiday"
                    ? "1px solid rgba(168, 85, 247, 0.4)"
                    : "1px solid rgba(245, 158, 11, 0.4)",
              }}
            >
              🏖️ {rosterData.holiday_name} (No Work)
            </div>
          ) : (
            <div style={styles.officeBadge}>
              <FaClock /> Office Time: 8:00 AM – 5:00 PM (1.5x OT)
            </div>
          )}

          <button
            onClick={() => {
              setCalendarMonth(selectedDate.slice(0, 7));
              setShowCalendarModal(true);
            }}
            style={{
              ...styles.actionBtn,
              backgroundColor: "rgba(59, 130, 246, 0.18)",
              color: "#60a5fa",
              border: "1px solid rgba(59, 130, 246, 0.4)",
              padding: "8px 14px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: "600",
            }}
          >
            <FaCalendarAlt /> Holiday Calendar
          </button>

          <button
            onClick={() => setShowHolidayModal(true)}
            style={{
              ...styles.actionBtn,
              backgroundColor: "rgba(168, 85, 247, 0.18)",
              color: "#c084fc",
              border: "1px solid rgba(168, 85, 247, 0.4)",
              padding: "8px 14px",
              borderRadius: "8px",
              fontSize: "13px",
              fontWeight: "600",
            }}
          >
            <FaCalendarPlus /> Govt Holidays ({holidays.length})
          </button>

          {/* Date Selector Toolbar */}
          <div style={styles.dateToolbar}>
            <button
              style={styles.dateButton}
              onClick={() => handleDateChange(-1)}
              title="Previous Day"
            >
              <FaChevronLeft size={12} />
            </button>
            <input
              type="date"
              style={styles.dateInput}
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
            <button
              style={styles.dateButton}
              onClick={() => handleDateChange(1)}
              title="Next Day"
            >
              <FaChevronRight size={12} />
            </button>
            {!isToday && (
              <button
                style={{ ...styles.dateButton, backgroundColor: "#2563eb" }}
                onClick={handleSetToday}
              >
                Today
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Holiday / Sunday Leave Banner */}
      {rosterData.is_holiday && (
        <div
          style={{
            marginBottom: "20px",
            padding: "14px 18px",
            borderRadius: "12px",
            backgroundColor:
              rosterData.holiday_type === "government_holiday"
                ? "rgba(168, 85, 247, 0.12)"
                : "rgba(245, 158, 11, 0.12)",
            border:
              rosterData.holiday_type === "government_holiday"
                ? "1px solid rgba(168, 85, 247, 0.35)"
                : "1px solid rgba(245, 158, 11, 0.35)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div>
            <div
              style={{
                fontSize: "15px",
                fontWeight: "700",
                color:
                  rosterData.holiday_type === "government_holiday"
                    ? "#d8b4fe"
                    : "#fde68a",
              }}
            >
              {rosterData.holiday_type === "government_holiday"
                ? `Government Holiday: ${rosterData.holiday_name}`
                : "Sunday Leave (Weekly Off)"}
            </div>
            <div style={{ fontSize: "13px", color: "#cbd5e1", marginTop: "3px" }}>
              Non-working day in Singapore Time. No work, attendance marking, or overtime is recorded on this date, and nothing is deducted or added in Salary.
            </div>
          </div>
          <span
            style={{
              padding: "5px 12px",
              borderRadius: "20px",
              fontSize: "12px",
              fontWeight: "700",
              backgroundColor: "rgba(15, 23, 42, 0.7)",
              color: "#e2e8f0",
              border: "1px solid #334155",
            }}
          >
            {rosterData.date} ({rosterData.day_name})
          </span>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, color: "#3b82f6" }}>
            <FaCalendarDay />
          </div>
          <div>
            <div style={styles.kpiLabel}>Total Employees</div>
            <div style={styles.kpiValue}>{rosterData.total_employees}</div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, color: "#10b981" }}>
            <FaCheckCircle />
          </div>
          <div>
            <div style={styles.kpiLabel}>Present Today</div>
            <div style={{ ...styles.kpiValue, color: "#10b981" }}>
              {rosterData.present_count}
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, color: "#ef4444" }}>
            <FaUserTimes />
          </div>
          <div>
            <div style={styles.kpiLabel}>Absent</div>
            <div style={{ ...styles.kpiValue, color: "#ef4444" }}>
              {rosterData.absent_count}
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, color: "#f59e0b" }}>
            <FaClock />
          </div>
          <div>
            <div style={styles.kpiLabel}>On Leave</div>
            <div style={{ ...styles.kpiValue, color: "#f59e0b" }}>
              {rosterData.leave_count}
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={{ ...styles.kpiIcon, color: "#a855f7" }}>
            <FaClock />
          </div>
          <div>
            <div style={styles.kpiLabel}>Daily OT Logged</div>
            <div style={{ ...styles.kpiValue, color: "#c084fc" }}>
              {totalDayOT.toFixed(1)} hrs
            </div>
          </div>
        </div>
      </div>

      {/* Search & Status Filters */}
      <div style={styles.controlsRow}>
        <div style={styles.searchBox}>
          <FaSearch color="#64748b" />
          <input
            type="text"
            placeholder="Search employee by name, code, dept..."
            style={styles.searchInput}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={styles.filterTabs}>
          {["All", "Present", "Absent", "Leave"].map((tab) => (
            <button
              key={tab}
              style={styles.filterTab(statusFilter === tab)}
              onClick={() => setStatusFilter(tab)}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Roster Table */}
      <div style={styles.tableContainer}>
        {loading ? (
          <div style={{ padding: "60px", textAlign: "center", color: "#94a3b8" }}>
            <FaSpinner size={32} className="animate-spin" color="#3b82f6" />
            <div style={{ marginTop: "12px" }}>Loading attendance roster...</div>
          </div>
        ) : (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Employee</th>
                <th style={styles.th}>Department</th>
                <th style={styles.th}>Designation</th>
                <th style={styles.th}>Office Hours</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Daily Overtime</th>
                <th style={styles.th}>Reason / Notes</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Attendance Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoster.length > 0 ? (
                filteredRoster.map((emp) => {
                  const isPresent = emp.status === "present";
                  const isAbsent = emp.status === "absent";
                  const isHolidayRow = emp.status === "holiday" || rosterData.is_holiday;
                  const isLeave = emp.status === "leave" || emp.status === "half-day";

                  const badgeStyle = isHolidayRow
                    ? {
                        backgroundColor:
                          rosterData.holiday_type === "government_holiday"
                            ? "rgba(168, 85, 247, 0.15)"
                            : "rgba(245, 158, 11, 0.15)",
                        color:
                          rosterData.holiday_type === "government_holiday"
                            ? "#c084fc"
                            : "#fbbf24",
                        border:
                          rosterData.holiday_type === "government_holiday"
                            ? "1px solid rgba(168, 85, 247, 0.35)"
                            : "1px solid rgba(245, 158, 11, 0.35)",
                      }
                    : isPresent
                    ? styles.badgePresent
                    : isAbsent
                    ? styles.badgeAbsent
                    : styles.badgeLeave;

                  return (
                    <tr key={emp.employee_id}>
                      <td style={styles.td}>
                        <div style={{ fontWeight: "600", color: "#ffffff" }}>
                          {emp.employee_name}
                        </div>
                        <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                          {emp.employee_code}
                        </div>
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: "#cbd5e1" }}>
                          {emp.department || "General"}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: "#94a3b8" }}>
                          {emp.designation || "Staff"}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: "#94a3b8", fontSize: "12px" }}>
                          {isHolidayRow ? "Leave (Non-Working Day)" : "8:00 AM – 5:00 PM (8h)"}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ ...styles.badge, ...badgeStyle }}>
                          {!isHolidayRow && isPresent && <FaCheckCircle size={11} />}
                          {!isHolidayRow && isAbsent && <FaUserTimes size={11} />}
                          {(isLeave || isHolidayRow) && <FaClock size={11} />}
                          {isHolidayRow
                            ? `Leave (${emp.holiday_name || rosterData.holiday_name || "Holiday"})`
                            : emp.status}
                        </span>
                      </td>
                      <td style={styles.td}>
                        {emp.daily_overtime > 0 && !isHolidayRow ? (
                          <span
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "5px",
                              padding: "3px 9px",
                              borderRadius: "12px",
                              fontSize: "12px",
                              fontWeight: "600",
                              backgroundColor: "rgba(59, 130, 246, 0.18)",
                              color: "#60a5fa",
                              border: "1px solid rgba(59, 130, 246, 0.4)",
                            }}
                          >
                            <FaClock size={10} />
                            +{emp.daily_overtime}h (1.5x OT)
                          </span>
                        ) : (
                          <span style={{ color: "#64748b", fontSize: "12px" }}>0 hrs</span>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: emp.notes ? "#fbbf24" : "#64748b" }}>
                          {emp.notes || "—"}
                        </span>
                      </td>
                      <td style={{ ...styles.td, textAlign: "right" }}>
                        {isHolidayRow ? (
                          <span style={{ color: "#fbbf24", fontSize: "12px", fontWeight: "600" }}>
                            Leave — No Work
                          </span>
                        ) : (
                        <div
                          style={{
                            display: "inline-flex",
                            gap: "8px",
                            justifyContent: "flex-end",
                          }}
                        >
                          {isPresent ? (
                            <>
                              <button
                                style={{
                                  ...styles.actionBtn,
                                  backgroundColor: "rgba(59, 130, 246, 0.15)",
                                  color: "#60a5fa",
                                  border: "1px solid rgba(59, 130, 246, 0.35)",
                                }}
                                onClick={() => handleOpenMarkModal(emp, "present")}
                                title="Log Overtime or edit details"
                              >
                                <FaClock /> Log Daily OT
                              </button>
                              <button
                                style={{ ...styles.actionBtn, ...styles.btnAbsent }}
                                onClick={() => handleOpenMarkModal(emp, "absent")}
                                title="Mark this employee as Absent"
                              >
                                <FaUserTimes /> Absent
                              </button>
                              <button
                                style={{ ...styles.actionBtn, ...styles.btnLeave }}
                                onClick={() => handleOpenMarkModal(emp, "leave")}
                                title="Mark this employee as On Leave"
                              >
                                <FaClock /> Leave
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                style={{ ...styles.actionBtn, ...styles.btnPresent }}
                                onClick={() => handleQuickResetPresent(emp)}
                                title="Restore to default Present"
                              >
                                <FaCheckCircle /> Set Present
                              </button>
                              <button
                                style={{
                                  ...styles.actionBtn,
                                  backgroundColor: "#334155",
                                  color: "#ffffff",
                                }}
                                onClick={() =>
                                  handleOpenMarkModal(emp, emp.status)
                                }
                                title="Edit reason/status/overtime"
                              >
                                <FaEdit /> Edit
                              </button>
                            </>
                          )}
                        </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td
                    colSpan="8"
                    style={{ textAlign: "center", padding: "40px", color: "#94a3b8" }}
                  >
                    No employee records match the selected filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Modal for Marking Absent / On Leave */}
      {showModal && modalEmployee && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalContent}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "20px",
              }}
            >
              <h3 style={{ margin: 0, fontSize: "18px", color: "#ffffff" }}>
                Update Attendance: {modalEmployee.employee_name}
              </h3>
              <button
                onClick={() => setShowModal(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  fontSize: "18px",
                }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveStatus}>
              <div style={styles.formGroup}>
                <label style={styles.label}>Date</label>
                <input
                  type="date"
                  value={selectedDate}
                  readOnly
                  disabled
                  style={{ ...styles.input, opacity: 0.7 }}
                />
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Attendance Status</label>
                <select
                  style={styles.input}
                  value={modalStatus}
                  onChange={(e) => setModalStatus(e.target.value)}
                >
                  <option value="present">Present (Standard 8am - 5pm)</option>
                  <option value="absent">Absent</option>
                  <option value="leave">On Leave (Full Day)</option>
                  <option value="half-day">Half Day Leave</option>
                </select>
              </div>

              <div style={styles.formGroup}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "6px",
                  }}
                >
                  <label style={styles.label}>Daily Overtime (Hours)</label>
                  <span
                    style={{
                      fontSize: "11px",
                      color: rosterData.is_sunday ? "#fbbf24" : "#60a5fa",
                      fontWeight: "600",
                    }}
                  >
                    {rosterData.is_sunday
                      ? "⚡ Sunday Rate: 2.0x Multiplier"
                      : "⏱️ Standard OT: 1.5x Multiplier"}
                  </span>
                </div>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  max="24"
                  placeholder="0.0"
                  style={styles.input}
                  value={modalOvertime}
                  onChange={(e) => setModalOvertime(e.target.value)}
                />
                <div
                  style={{
                    fontSize: "11px",
                    color: "#94a3b8",
                    marginTop: "4px",
                  }}
                >
                  {rosterData.is_sunday
                    ? "Sunday hours are compensated at 2.0x hourly rate."
                    : "Office hours are 8:00 AM – 5:00 PM. Work hours beyond 5:00 PM are compensated at 1.5x hourly rate."}
                </div>
              </div>

              <div style={styles.formGroup}>
                <label style={styles.label}>Reason / Remarks</label>
                <textarea
                  style={{ ...styles.input, minHeight: "80px", resize: "vertical" }}
                  placeholder="e.g. Medical Leave (MC), Annual Leave, Urgent Personal Matter..."
                  value={modalNotes}
                  onChange={(e) => setModalNotes(e.target.value)}
                />
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  marginTop: "24px",
                }}
              >
                <button
                  type="button"
                  style={{
                    backgroundColor: "#334155",
                    color: "#ffffff",
                    border: "none",
                    padding: "10px 18px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    fontSize: "13px",
                  }}
                  onClick={() => setShowModal(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    backgroundColor:
                      modalStatus === "absent"
                        ? "#dc2626"
                        : modalStatus === "present"
                        ? "#10b981"
                        : "#f59e0b",
                    color: "#ffffff",
                    border: "none",
                    padding: "10px 20px",
                    borderRadius: "8px",
                    cursor: "pointer",
                    fontSize: "13px",
                    fontWeight: "600",
                  }}
                >
                  {submitting ? "Saving..." : `Confirm ${modalStatus}`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal for Manual Government Holidays */}
      {showHolidayModal && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalContent, maxWidth: "560px" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "18px",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "18px", color: "#ffffff" }}>
                  Government Holidays (Singapore Time)
                </h3>
                <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "4px" }}>
                  Sundays are automatically marked as Sunday Leave. Add Government Holidays manually below.
                </div>
              </div>
              <button
                onClick={() => setShowHolidayModal(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "#94a3b8",
                  cursor: "pointer",
                  fontSize: "18px",
                }}
              >
                <FaTimes />
              </button>
            </div>

            <form
              onSubmit={handleAddHoliday}
              style={{
                display: "grid",
                gridTemplateColumns: "150px 1fr auto",
                gap: "10px",
                alignItems: "end",
                marginBottom: "20px",
              }}
            >
              <div>
                <label style={styles.label}>Date</label>
                <input
                  type="date"
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                  style={styles.input}
                  required
                />
              </div>
              <div>
                <label style={styles.label}>Holiday Name</label>
                <input
                  type="text"
                  placeholder="e.g. National Day, Deepavali..."
                  value={holidayName}
                  onChange={(e) => setHolidayName(e.target.value)}
                  style={styles.input}
                  required
                />
              </div>
              <button
                type="submit"
                disabled={holidaySubmitting}
                style={{
                  backgroundColor: "#7c3aed",
                  color: "#ffffff",
                  border: "none",
                  padding: "10px 16px",
                  borderRadius: "8px",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: "600",
                  height: "40px",
                }}
              >
                {holidaySubmitting ? "Adding..." : "Add Holiday"}
              </button>
            </form>

            <div
              style={{
                maxHeight: "280px",
                overflowY: "auto",
                border: "1px solid #334155",
                borderRadius: "10px",
                backgroundColor: "#0f172a",
              }}
            >
              {holidays.length === 0 ? (
                <div style={{ padding: "24px", textAlign: "center", color: "#64748b", fontSize: "13px" }}>
                  No manual Government Holidays added yet.
                </div>
              ) : (
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left" }}>
                  <thead>
                    <tr>
                      <th style={{ ...styles.th, padding: "10px 14px" }}>Date</th>
                      <th style={{ ...styles.th, padding: "10px 14px" }}>Day</th>
                      <th style={{ ...styles.th, padding: "10px 14px" }}>Holiday Name</th>
                      <th style={{ ...styles.th, padding: "10px 14px", textAlign: "right" }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {holidays.map((h) => (
                      <tr key={h.id}>
                        <td style={{ ...styles.td, padding: "10px 14px", color: "#c084fc", fontWeight: "600" }}>
                          {h.date}
                        </td>
                        <td style={{ ...styles.td, padding: "10px 14px", color: "#94a3b8" }}>
                          {h.day_name}
                        </td>
                        <td style={{ ...styles.td, padding: "10px 14px", color: "#ffffff" }}>
                          {h.name}
                        </td>
                        <td style={{ ...styles.td, padding: "10px 14px", textAlign: "right" }}>
                          <button
                            type="button"
                            onClick={() => handleDeleteHoliday(h.id)}
                            style={{
                              backgroundColor: "rgba(239, 68, 68, 0.15)",
                              color: "#f87171",
                              border: "1px solid rgba(239, 68, 68, 0.35)",
                              borderRadius: "6px",
                              padding: "5px 10px",
                              cursor: "pointer",
                              fontSize: "12px",
                            }}
                            title="Delete Holiday"
                          >
                            <FaTrash />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Singapore Sunday & Government Holiday Calendar Modal */}
      {showCalendarModal && (() => {
        const [calYear, calMon] = calendarMonth.split("-").map(Number);
        const daysInMonth = new Date(calYear, calMon, 0).getDate();
        const firstDayOfWeek = new Date(Date.UTC(calYear, calMon - 1, 1)).getUTCDay(); // 0=Sun
        const holidayMap = {};
        holidays.forEach((h) => {
          holidayMap[h.date] = h;
        });
        const sgTodayStr = getSgDateString();
        const monthTitle = new Date(Date.UTC(calYear, calMon - 1, 1)).toLocaleDateString("en-SG", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        });

        const shiftCalMonth = (delta) => {
          const d = new Date(Date.UTC(calYear, calMon - 1 + delta, 1));
          const y = d.getUTCFullYear();
          const m = String(d.getUTCMonth() + 1).padStart(2, "0");
          setCalendarMonth(`${y}-${m}`);
        };

        const cells = [];
        for (let i = 0; i < firstDayOfWeek; i++) cells.push(null);
        for (let day = 1; day <= daysInMonth; day++) cells.push(day);

        return (
          <div style={styles.modalOverlay}>
            <div style={{ ...styles.modalContent, maxWidth: "780px", width: "95%" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "16px",
                  flexWrap: "wrap",
                  gap: "10px",
                }}
              >
                <div>
                  <h3 style={{ margin: 0, fontSize: "18px", color: "#ffffff" }}>
                    Singapore Holiday &amp; Sunday Leave Calendar
                  </h3>
                  <div style={{ fontSize: "12px", color: "#94a3b8", marginTop: "3px" }}>
                    Sundays &amp; Government Holidays are highlighted as Non-Working Days. Click any date to view.
                  </div>
                </div>
                <button
                  onClick={() => setShowCalendarModal(false)}
                  style={{
                    background: "transparent",
                    border: "none",
                    color: "#94a3b8",
                    cursor: "pointer",
                    fontSize: "18px",
                  }}
                >
                  <FaTimes />
                </button>
              </div>

              {/* Month Navigation */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "14px",
                  backgroundColor: "#0f172a",
                  padding: "10px 14px",
                  borderRadius: "10px",
                  border: "1px solid #334155",
                }}
              >
                <button style={styles.dateButton} onClick={() => shiftCalMonth(-1)}>
                  <FaChevronLeft size={12} /> Prev
                </button>
                <div style={{ fontSize: "16px", fontWeight: "700", color: "#ffffff" }}>
                  {monthTitle}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    style={{ ...styles.dateButton, backgroundColor: "#2563eb" }}
                    onClick={() => setCalendarMonth(sgTodayStr.slice(0, 7))}
                  >
                    SG Today
                  </button>
                  <button style={styles.dateButton} onClick={() => shiftCalMonth(1)}>
                    Next <FaChevronRight size={12} />
                  </button>
                </div>
              </div>

              {/* Calendar Grid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(7, 1fr)",
                  gap: "6px",
                }}
              >
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, idx) => (
                  <div
                    key={d}
                    style={{
                      textAlign: "center",
                      fontSize: "11px",
                      fontWeight: "700",
                      textTransform: "uppercase",
                      padding: "6px 0",
                      color: idx === 0 ? "#fbbf24" : "#94a3b8",
                    }}
                  >
                    {d}
                  </div>
                ))}

                {cells.map((day, idx) => {
                  if (!day) {
                    return <div key={`empty-${idx}`} style={{ minHeight: "70px" }} />;
                  }
                  const dateStr = `${calYear}-${String(calMon).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const dayOfWeek = new Date(Date.UTC(calYear, calMon - 1, day)).getUTCDay();
                  const isSun = dayOfWeek === 0;
                  const govtHol = holidayMap[dateStr];
                  const isTodayCell = dateStr === sgTodayStr;
                  const isSelectedCell = dateStr === selectedDate;

                  let bg = "#0f172a";
                  let border = "1px solid #334155";
                  if (govtHol) {
                    bg = "rgba(168, 85, 247, 0.2)";
                    border = "1px solid rgba(168, 85, 247, 0.65)";
                  } else if (isSun) {
                    bg = "rgba(245, 158, 11, 0.14)";
                    border = "1px solid rgba(245, 158, 11, 0.5)";
                  }
                  if (isSelectedCell) {
                    border = "2px solid #38bdf8";
                  }

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      onClick={() => {
                        setSelectedDate(dateStr);
                        setShowCalendarModal(false);
                      }}
                      style={{
                        minHeight: "72px",
                        padding: "6px 8px",
                        borderRadius: "8px",
                        backgroundColor: bg,
                        border,
                        textAlign: "left",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        color: "#e2e8f0",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                        <span
                          style={{
                            fontSize: "13px",
                            fontWeight: "700",
                            color: govtHol ? "#d8b4fe" : isSun ? "#fbbf24" : "#ffffff",
                          }}
                        >
                          {day}
                        </span>
                        {isTodayCell && (
                          <span
                            style={{
                              fontSize: "9px",
                              fontWeight: "700",
                              padding: "1px 5px",
                              borderRadius: "6px",
                              backgroundColor: "#2563eb",
                              color: "#ffffff",
                            }}
                          >
                            SG Today
                          </span>
                        )}
                      </div>

                      {govtHol ? (
                        <div
                          style={{
                            fontSize: "10px",
                            fontWeight: "600",
                            color: "#e9d5ff",
                            lineHeight: 1.2,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                          title={govtHol.name}
                        >
                          🏖️ {govtHol.name}
                        </div>
                      ) : isSun ? (
                        <div style={{ fontSize: "10px", fontWeight: "600", color: "#fde68a" }}>
                          Sunday Leave
                        </div>
                      ) : (
                        <div style={{ fontSize: "10px", color: "#475569" }}>Working</div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Legend */}
              <div
                style={{
                  display: "flex",
                  gap: "16px",
                  flexWrap: "wrap",
                  marginTop: "14px",
                  paddingTop: "12px",
                  borderTop: "1px solid #334155",
                  fontSize: "12px",
                  color: "#cbd5e1",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#f59e0b", display: "inline-block" }} />
                  Sunday Leave (No Work)
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#a855f7", display: "inline-block" }} />
                  Government Holiday (No Work)
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: "#2563eb", display: "inline-block" }} />
                  SG Today ({sgTodayStr})
                </span>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

export default Attendance;
