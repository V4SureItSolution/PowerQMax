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
  FaCog,
  FaSave,
  FaTable,
  FaUserTie,
} from "react-icons/fa";
import { Trash2 } from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";

const PASS_TYPES = ["Work Permit", "S Pass", "Employment Pass (EP)", "Singapore Citizen", "PR"];

const SG_HOLIDAYS_FALLBACK = {
  "2026-01-01": "New Year's Day",
  "2026-02-17": "Chinese New Year",
  "2026-02-18": "Chinese New Year",
  "2026-03-21": "Hari Raya Puasa",
  "2026-04-03": "Good Friday",
  "2026-05-01": "Labour Day",
  "2026-05-27": "Hari Raya Haji",
  "2026-05-31": "Vesak Day",
  "2026-06-01": "Vesak Day (In Lieu)",
  "2026-08-09": "National Day",
  "2026-08-10": "National Day (In Lieu)",
  "2026-11-08": "Deepavali",
  "2026-11-09": "Deepavali (In Lieu)",
  "2026-12-25": "Christmas Day",
  "2027-01-01": "New Year's Day",
  "2027-02-06": "Chinese New Year",
  "2027-02-07": "Chinese New Year",
  "2027-02-08": "Chinese New Year – Holiday",
  "2027-03-10": "Hari Raya Puasa",
  "2027-03-26": "Good Friday",
  "2027-05-01": "Labour Day",
  "2027-05-17": "Hari Raya Haji",
  "2027-05-20": "Vesak Day",
  "2027-08-09": "National Day",
  "2027-10-28": "Deepavali",
  "2027-12-25": "Christmas Day",
};

const STATUS_CODE_OPTIONS = [
  { code: "P", label: "P (Present)" },
  { code: "A", label: "A (Absent)" },
  { code: "MC", label: "MC (Medical Leave)" },
  { code: "AL", label: "AL (Annual Leave)" },
  { code: "OFF", label: "OFF (Rest Day)" },
  { code: "PH", label: "PH (Public Holiday)" },
];

const computeMomRates = (payType = "Monthly", salary = 0, normalHrsPerDay = 8) => {
  const sal = parseFloat(salary) || 0;
  const norm = parseFloat(normalHrsPerDay) || 8;
  const isDaily = String(payType || "Monthly").trim().toLowerCase() === "daily";
  const hourly = isDaily
    ? (sal > 0 && norm > 0 ? sal / norm : 0)
    : (sal > 0 ? (12 * sal) / (52 * 44) : 0);
  return {
    hourly_rate: hourly,
    ot_15_rate: hourly * 1.5,
    ot_20_rate: hourly * 2.0,
  };
};

const parseHHMM = (val) => {
  if (!val) return null;
  const parts = String(val).trim().split(":");
  if (parts.length !== 2) return null;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 24 || m < 0 || m >= 60) return null;
  return h * 60 + m;
};

const computeTimesheetRowHours = (dayType, statusCode, timeIn, timeOut, breakHrs, normalCap = 8) => {
  const code = String(statusCode || "P").toUpperCase();
  if (code !== "P") {
    return { total_hours: 0, normal_hours: 0, ot_15_hours: 0, ot_20_hours: 0 };
  }
  const inMin = parseHHMM(timeIn);
  const outMin = parseHHMM(timeOut);
  if (inMin === null || outMin === null) {
    return { total_hours: 0, normal_hours: 0, ot_15_hours: 0, ot_20_hours: 0 };
  }
  const adjOut = outMin < inMin ? outMin + 24 * 60 : outMin;
  const raw = (adjOut - inMin) / 60;
  const brk = parseFloat(breakHrs) || 0;
  const total = Math.max(0, Math.round((raw - brk) * 100) / 100);
  const cap = parseFloat(normalCap) || 8;
  if (dayType === "Normal") {
    const norm = Math.round(Math.min(total, cap) * 100) / 100;
    const ot15 = Math.round(Math.max(total - cap, 0) * 100) / 100;
    return { total_hours: total, normal_hours: norm, ot_15_hours: ot15, ot_20_hours: 0 };
  }
  return { total_hours: total, normal_hours: 0, ot_15_hours: 0, ot_20_hours: total };
};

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
  const [modalTimeIn, setModalTimeIn] = useState("08:00");
  const [modalTimeOut, setModalTimeOut] = useState("17:00");
  const [modalBreakHours, setModalBreakHours] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState(null);

  // Active sub-tab: 'roster' | 'timesheet' | 'settings'
  const [activeTab, setActiveTab] = useState("roster");

  // Employee Payroll & OT Settings Tab State
  const [payrollSettings, setPayrollSettings] = useState([]);
  const [settingsSearch, setSettingsSearch] = useState("");
  const [loadingSettings, setLoadingSettings] = useState(false);
  const [payrollError, setPayrollError] = useState("");
  const [savingEmpId, setSavingEmpId] = useState(null);
  const [savingAllSettings, setSavingAllSettings] = useState(false);
  const [dirtySettingsIds, setDirtySettingsIds] = useState({});

  // Monthly Employee Timesheet Tab State
  const [timesheetEmpId, setTimesheetEmpId] = useState("");
  const [timesheetMonth, setTimesheetMonth] = useState(getSgDateString().slice(0, 7));
  const [timesheetData, setTimesheetData] = useState(null);
  const [loadingTimesheet, setLoadingTimesheet] = useState(false);
  const [timesheetError, setTimesheetError] = useState("");
  const [savingTimesheet, setSavingTimesheet] = useState(false);
  const [dirtyDates, setDirtyDates] = useState({});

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
    fetchPayrollSettings();
  }, []);

  const rosterToSettingsList = (roster = []) =>
    roster.map((r) => {
      const payType = r.pay_type || "Monthly";
      const sal = parseFloat(r.salary) || 0;
      const norm = parseFloat(r.normal_hours_per_day) || 8;
      return {
        id: r.employee_id,
        employee_id: r.employee_code,
        full_name: r.employee_name,
        department: r.department,
        designation: r.designation,
        pass_type: r.pass_type || "Work Permit",
        pay_type: payType,
        salary: sal,
        normal_hours_per_day: norm,
        ot_eligible: r.ot_eligible || "Y",
        ...computeMomRates(payType, sal, norm),
      };
    });

  const buildLocalMonthSheetFallback = (emp, ym) => {
    const [yStr, mStr] = (ym || getSgDateString().slice(0, 7)).split("-");
    const y = parseInt(yStr, 10) || new Date().getFullYear();
    const m = parseInt(mStr, 10) || new Date().getMonth() + 1;
    const daysInMon = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const holMap = { ...SG_HOLIDAYS_FALLBACK };
    (holidays || []).forEach((h) => {
      holMap[h.date] = h.name;
    });
    const normCap = parseFloat(emp?.normal_hours_per_day) || 8;
    const rows = [];
    for (let d = 1; d <= daysInMon; d += 1) {
      const dt = new Date(Date.UTC(y, m - 1, d));
      const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
      const isSun = dt.getUTCDay() === 0;
      const holName = holMap[iso] || "";
      const dayType = holName ? "PH" : isSun ? "Sunday" : "Normal";
      const statusCode = holName ? "PH" : isSun ? "OFF" : "P";
      const tIn = statusCode === "P" ? "08:00" : "";
      const tOut = statusCode === "P" ? "17:00" : "";
      const brk = statusCode === "P" ? 1 : 0;
      const tot = statusCode === "P" ? normCap : 0;
      rows.push({
        date: iso,
        day: dt.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" }),
        day_type: dayType,
        holiday_name: holName,
        status_code: statusCode,
        time_in: tIn,
        time_out: tOut,
        break_hours: brk,
        total_hours: tot,
        normal_hours: tot,
        ot_15_hours: 0,
        ot_20_hours: 0,
        notes: holName,
      });
    }
    return {
      employee: {
        id: emp?.id,
        employee_id: emp?.employee_id || "",
        full_name: emp?.full_name || "Employee",
        pass_type: emp?.pass_type || "Work Permit",
        pay_type: emp?.pay_type || "Monthly",
        salary: parseFloat(emp?.salary) || 0,
        normal_hours_per_day: normCap,
        ot_eligible: emp?.ot_eligible || "Y",
        ...computeMomRates(emp?.pay_type, emp?.salary, normCap),
      },
      year: y,
      month: m,
      rows,
    };
  };

  useEffect(() => {
    if (activeTab === "timesheet" && timesheetEmpId) {
      fetchMonthlySheet(timesheetEmpId, timesheetMonth);
    }
  }, [activeTab, timesheetEmpId, timesheetMonth]);

  const fetchPayrollSettings = async () => {
    setLoadingSettings(true);
    setPayrollError("");
    try {
      const res = await api.get("/api/attendance/payroll-settings");
      if (res.data?.success) {
        const list = res.data.employees || [];
        setPayrollSettings(list);
        setDirtySettingsIds({});
        if (!timesheetEmpId && list.length > 0) {
          setTimesheetEmpId(String(list[0].id));
        }
        return;
      }
    } catch (err) {
      console.error("Error fetching payroll settings:", err);
      const status = err?.response?.status;
      const errMsg =
        status === 404
          ? "Backend route /api/attendance/payroll-settings returned 404. Restart the backend server (python run.py) to enable saving Payroll & Timesheet changes."
          : err?.response?.data?.error || "Failed to load employee payroll settings from backend.";
      setPayrollError(errMsg);
      showNotification(
        status === 404
          ? "Restart backend (run.py) to load Payroll & OT Settings API"
          : "Failed to load employee payroll settings",
        true
      );

      // Fallback: populate employee list from existing /api/attendance/employees endpoint
      try {
        const empRes = await api.get("/api/attendance/employees");
        const rawList = empRes.data?.employees || [];
        if (rawList.length > 0) {
          const fallbackList = rawList.map((e) => ({
            id: e.id,
            employee_id: e.employee_id,
            full_name: e.full_name,
            email: e.email,
            department: e.department,
            designation: e.designation,
            pass_type: e.pass_type || "Work Permit",
            pay_type: e.pay_type || "Monthly",
            salary: parseFloat(e.salary) || 0,
            normal_hours_per_day: parseFloat(e.normal_hours_per_day) || 8,
            ot_eligible: e.ot_eligible || "Y",
            ...computeMomRates(e.pay_type || "Monthly", e.salary || 0, e.normal_hours_per_day || 8),
          }));
          setPayrollSettings(fallbackList);
          if (!timesheetEmpId && fallbackList.length > 0) {
            setTimesheetEmpId(String(fallbackList[0].id));
          }
        }
      } catch (fallbackErr) {
        console.error("Fallback employee load also failed:", fallbackErr);
      }
    } finally {
      setLoadingSettings(false);
    }
  };

  const handleSettingChange = (empId, field, value) => {
    setPayrollSettings((prev) =>
      prev.map((emp) => {
        if (emp.id !== empId) return emp;
        const updated = { ...emp, [field]: value };
        const rates = computeMomRates(updated.pay_type, updated.salary, updated.normal_hours_per_day);
        return { ...updated, ...rates };
      })
    );
    setDirtySettingsIds((prev) => ({ ...prev, [empId]: true }));
  };

  const handleSaveEmployeeSettings = async (emp) => {
    setSavingEmpId(emp.id);
    try {
      const res = await api.put(`/api/attendance/payroll-settings/${emp.id}`, {
        pass_type: emp.pass_type,
        pay_type: emp.pay_type,
        salary: parseFloat(emp.salary) || 0,
        normal_hours_per_day: parseFloat(emp.normal_hours_per_day) || 8,
        ot_eligible: emp.ot_eligible || "Y",
      });
      if (res.data?.success) {
        showNotification(`Saved payroll settings for ${emp.full_name}`);
        setDirtySettingsIds((prev) => {
          const next = { ...prev };
          delete next[emp.id];
          return next;
        });
        fetchDailyRoster(selectedDate);
        if (String(timesheetEmpId) === String(emp.id) && activeTab === "timesheet") {
          fetchMonthlySheet(emp.id, timesheetMonth);
        }
      }
    } catch (err) {
      showNotification(err.response?.data?.error || "Failed to save settings", true);
    } finally {
      setSavingEmpId(null);
    }
  };

  const handleSaveAllSettings = async () => {
    const toSave = payrollSettings.filter((e) => dirtySettingsIds[e.id]);
    if (toSave.length === 0) {
      showNotification("All payroll settings are already up to date");
      return;
    }
    setSavingAllSettings(true);
    try {
      for (const emp of toSave) {
        await api.put(`/api/attendance/payroll-settings/${emp.id}`, {
          pass_type: emp.pass_type,
          pay_type: emp.pay_type,
          salary: parseFloat(emp.salary) || 0,
          normal_hours_per_day: parseFloat(emp.normal_hours_per_day) || 8,
          ot_eligible: emp.ot_eligible || "Y",
        });
      }
      setDirtySettingsIds({});
      showNotification(`Updated payroll settings for ${toSave.length} employee(s)`);
      fetchDailyRoster(selectedDate);
    } catch (err) {
      showNotification(err.response?.data?.error || "Failed to save all settings", true);
    } finally {
      setSavingAllSettings(false);
    }
  };

  const normalizeTimesheetPayload = (payload) => {
    if (!payload?.rows) return payload;
    const dbHolMap = {};
    (holidays || []).forEach((h) => {
      dbHolMap[h.date] = h.name;
    });
    const combinedHolMap = { ...SG_HOLIDAYS_FALLBACK, ...dbHolMap };
    const normCap = parseFloat(payload.employee?.normal_hours_per_day) || 8;
    const rows = payload.rows.map((r) => {
      const holName = r.holiday_name || combinedHolMap[r.date] || "";
      if (!holName) return r;
      const upgraded = { ...r, day_type: "PH", holiday_name: holName };
      // Automatic present must be OFF for Public Holidays unless explicitly worked at 2.0x OT
      const isStaleNormalDefault =
        upgraded.status_code === "P" &&
        (parseFloat(upgraded.ot_20_hours) || 0) === 0 &&
        (!upgraded.has_record || (parseFloat(upgraded.normal_hours) || 0) > 0);
      if (isStaleNormalDefault) {
        return {
          ...upgraded,
          status_code: "PH",
          time_in: "",
          time_out: "",
          break_hours: 0,
          total_hours: 0,
          normal_hours: 0,
          ot_15_hours: 0,
          ot_20_hours: 0,
          notes: upgraded.notes || holName,
        };
      }
      if (upgraded.status_code === "P" && upgraded.time_in && upgraded.time_out) {
        const calc = computeTimesheetRowHours("PH", "P", upgraded.time_in, upgraded.time_out, upgraded.break_hours, normCap);
        return { ...upgraded, ...calc };
      }
      return upgraded;
    });
    return { ...payload, rows };
  };

  const fetchMonthlySheet = async (empId, ym) => {
    if (!empId) return;
    setLoadingTimesheet(true);
    setTimesheetError("");
    try {
      const res = await api.get(`/api/attendance/employee/${empId}/monthly-sheet`, {
        params: { month: ym },
      });
      if (res.data?.success) {
        setTimesheetData(normalizeTimesheetPayload(res.data));
        setDirtyDates({});
      }
    } catch (err) {
      console.error("Error fetching monthly sheet:", err);
      const status = err?.response?.status;
      const errMsg =
        status === 404
          ? "Monthly Timesheet endpoint (/monthly-sheet) returned 404. Restart the backend server (python run.py) to load saved attendance and save changes."
          : err.response?.data?.error || "Failed to load monthly timesheet from backend.";
      setTimesheetError(errMsg);
      const empObj = payrollSettings.find((e) => String(e.id) === String(empId));
      if (empObj) {
        setTimesheetData(buildLocalMonthSheetFallback(empObj, ym));
      }
      showNotification(
        status === 404 ? "Restart backend (run.py) to load Monthly Timesheet API" : errMsg,
        true
      );
    } finally {
      setLoadingTimesheet(false);
    }
  };

  const handleTimesheetRowChange = (dateStr, field, value) => {
    setTimesheetData((prev) => {
      if (!prev) return prev;
      const cap = prev.employee?.normal_hours_per_day || 8;
      const nextRows = prev.rows.map((r) => {
        if (r.date !== dateStr) return r;
        let next = { ...r, [field]: value };
        if (field === "status_code") {
          const code = String(value).toUpperCase();
          if (code === "P" && (!next.time_in || !next.time_out)) {
            next.time_in = "08:00";
            next.time_out = "17:00";
            next.break_hours = 1;
          } else if (code !== "P") {
            next.time_in = "";
            next.time_out = "";
            next.break_hours = 0;
          }
        }
        const calc = computeTimesheetRowHours(
          next.day_type,
          next.status_code,
          next.time_in,
          next.time_out,
          next.break_hours,
          cap
        );
        return { ...next, ...calc };
      });
      return { ...prev, rows: nextRows };
    });
    setDirtyDates((prev) => ({ ...prev, [dateStr]: true }));
  };

  const handleSaveMonthlySheet = async () => {
    if (!timesheetData || !timesheetEmpId) return;
    const modifiedRows = Object.keys(dirtyDates).length > 0
      ? timesheetData.rows.filter((r) => dirtyDates[r.date])
      : timesheetData.rows;
    setSavingTimesheet(true);
    try {
      const res = await api.put(`/api/attendance/employee/${timesheetEmpId}/monthly-sheet?month=${timesheetMonth}`, {
        rows: modifiedRows,
      });
      if (res.data?.success) {
        setTimesheetData(normalizeTimesheetPayload(res.data));
        setDirtyDates({});
        showNotification(`Monthly timesheet saved for ${res.data.employee?.full_name || "employee"}`);
        fetchDailyRoster(selectedDate);
      }
    } catch (err) {
      showNotification(err.response?.data?.error || "Failed to save monthly timesheet", true);
    } finally {
      setSavingTimesheet(false);
    }
  };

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
        let nextRosterData = res.data;
        const fbHolName = SG_HOLIDAYS_FALLBACK[date];
        if (!nextRosterData.is_govt_holiday && fbHolName) {
          const upgradedRows = (nextRosterData.roster || []).map((r) => {
            if (!r.attendance_id && (r.status === "present" || r.status === "p")) {
              return {
                ...r,
                status: "ph",
                status_code: "PH",
                day_type: "PH",
                time_in: "",
                time_out: "",
                break_hours: 0,
                total_hours: 0,
                normal_hours: 0,
                is_holiday: true,
                is_govt_holiday: true,
                holiday_type: "government_holiday",
                holiday_name: fbHolName,
                notes: fbHolName,
              };
            }
            return { ...r, day_type: "PH", is_holiday: true, is_govt_holiday: true, holiday_name: fbHolName };
          });
          nextRosterData = {
            ...nextRosterData,
            day_type: "PH",
            is_holiday: true,
            is_govt_holiday: true,
            holiday_type: "government_holiday",
            holiday_name: fbHolName,
            ot_multiplier: 2.0,
            present_count: upgradedRows.filter((r) => r.status === "present" || r.status === "p").length,
            leave_count: upgradedRows.filter((r) => ["leave", "mc", "al", "half-day", "off", "ph", "holiday"].includes(r.status)).length,
            roster: upgradedRows,
          };
        }
        setRosterData(nextRosterData);
        const rosterList = nextRosterData.roster || [];
        if (rosterList.length > 0) {
          setPayrollSettings((prev) => (prev.length > 0 ? prev : rosterToSettingsList(rosterList)));
          setTimesheetEmpId((prev) => prev || String(rosterList[0].employee_id));
        }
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

  // Open modal to mark absent, leave, or log daily work / overtime (supports Sunday & PH 2.0x)
  const handleOpenMarkModal = (emp, defaultStatus = "absent") => {
    setModalEmployee(emp);
    setModalStatus(defaultStatus);
    setModalNotes(emp.notes || "");
    setModalOvertime(emp.daily_overtime || 0);
    setModalTimeIn(emp.time_in || (defaultStatus === "present" ? "08:00" : ""));
    setModalTimeOut(emp.time_out || (defaultStatus === "present" ? "17:00" : ""));
    setModalBreakHours(emp.break_hours !== undefined && emp.break_hours !== null ? emp.break_hours : (defaultStatus === "present" ? 1 : 0));
    setShowModal(true);
  };

  // Submit attendance status with Time In/Out, Break, and daily overtime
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
        time_in: modalTimeIn,
        time_out: modalTimeOut,
        break_hours: parseFloat(modalBreakHours) || 0,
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
      showNotification(err.response?.data?.error || "Failed to update status", true);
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
    if (statusFilter === "Present") return emp.status === "present" || emp.status === "p";
    if (statusFilter === "Absent") return emp.status === "absent" || emp.status === "a";
    if (statusFilter === "Leave")
      return ["leave", "mc", "al", "half-day", "off", "ph", "holiday"].includes(emp.status);

    return true;
  });

  const filteredPayrollSettings = payrollSettings.filter(
    (emp) =>
      emp.full_name?.toLowerCase().includes(settingsSearch.toLowerCase()) ||
      emp.employee_id?.toLowerCase().includes(settingsSearch.toLowerCase()) ||
      emp.pass_type?.toLowerCase().includes(settingsSearch.toLowerCase())
  );

  const liveTimesheetSummary = (() => {
    if (!timesheetData?.rows) return null;
    const rows = timesheetData.rows;
    const emp = timesheetData.employee || {};
    const sal = parseFloat(emp.salary) || 0;
    const isDaily = String(emp.pay_type || "Monthly").toLowerCase() === "daily";
    const otElig = String(emp.ot_eligible || "Y").toUpperCase() === "Y";
    const rates = computeMomRates(emp.pay_type, emp.salary, emp.normal_hours_per_day);

    let workingDays = 0;
    let daysPresent = 0;
    let daysAbsent = 0;
    let phCount = 0;
    let mcAlDays = 0;
    let totH = 0;
    let normH = 0;
    let ot15H = 0;
    let ot20H = 0;

    rows.forEach((r) => {
      if (r.day_type === "Normal") {
        workingDays += 1;
        if (r.status_code === "P") daysPresent += 1;
        if (r.status_code === "A") daysAbsent += 1;
      } else if (r.day_type === "PH") {
        phCount += 1;
      }
      if (r.status_code === "MC" || r.status_code === "AL") {
        mcAlDays += 1;
      }
      totH += parseFloat(r.total_hours) || 0;
      normH += parseFloat(r.normal_hours) || 0;
      ot15H += parseFloat(r.ot_15_hours) || 0;
      ot20H += parseFloat(r.ot_20_hours) || 0;
    });

    const basicPay = isDaily ? sal * (daysPresent + phCount) : sal;
    const absenceDed = isDaily ? 0 : (workingDays > 0 ? (sal / workingDays) * daysAbsent : 0);
    const ot15Pay = otElig ? ot15H * rates.ot_15_rate : 0;
    const ot20Pay = otElig ? ot20H * rates.ot_20_rate : 0;
    const grossPay = Math.round((basicPay - absenceDed + ot15Pay + ot20Pay) * 100) / 100;

    return {
      working_days_normal: workingDays,
      days_present_normal: daysPresent,
      days_absent_unpaid: daysAbsent,
      public_holidays_count: phCount,
      mc_al_days: mcAlDays,
      total_hours: totH,
      normal_hours: normH,
      ot_15_hours: ot15H,
      ot_20_hours: ot20H,
      basic_pay: basicPay,
      absence_deduction: absenceDed,
      ot_15_pay: ot15Pay,
      ot_20_pay: ot20Pay,
      gross_pay: grossPay,
      otElig,
      rates,
    };
  })();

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
              🏖️ {rosterData.holiday_name} (2.0x OT if Worked)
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

          {/* Date Selector Toolbar (shown on Daily Roster) */}
          {activeTab === "roster" && (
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
          )}
        </div>
      </div>

      {/* Main Attendance Navigation Tabs */}
      <div
        style={{
          display: "flex",
          gap: "10px",
          flexWrap: "wrap",
          marginBottom: "22px",
          padding: "6px",
          backgroundColor: "#1e293b",
          borderRadius: "12px",
          border: "1px solid #334155",
          width: "fit-content",
        }}
      >
        {[
          { key: "roster", label: "Daily Roster", icon: <FaCalendarDay /> },
          { key: "timesheet", label: "Monthly Timesheet", icon: <FaTable /> },
          { key: "settings", label: "Payroll & OT Settings", icon: <FaCog /> },
        ].map((t) => {
          const isAct = activeTab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setActiveTab(t.key)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "9px 18px",
                borderRadius: "8px",
                border: "none",
                cursor: "pointer",
                fontSize: "13px",
                fontWeight: "600",
                backgroundColor: isAct ? "#2563eb" : "transparent",
                color: isAct ? "#ffffff" : "#94a3b8",
                transition: "all 0.15s",
              }}
            >
              {t.icon}
              {t.label}
              {t.key === "settings" && Object.keys(dirtySettingsIds).length > 0 && (
                <span style={{ backgroundColor: "#f59e0b", color: "#0f172a", borderRadius: "999px", padding: "1px 6px", fontSize: "10px", fontWeight: "700" }}>
                  {Object.keys(dirtySettingsIds).length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab === "roster" && (
        <>
          {/* Holiday / Sunday Banner */}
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
                    ? `Public Holiday: ${rosterData.holiday_name}`
                    : "Sunday (Weekly Rest Day)"}
                </div>
                <div style={{ fontSize: "13px", color: "#cbd5e1", marginTop: "3px" }}>
                  Employees default to OFF / PH. If an employee works on this date, mark Status as Present (P) or log their Time In/Out — all worked hours calculate at 2.0x OT.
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
                    <th style={styles.th}>Employee &amp; Payroll Info</th>
                    <th style={styles.th}>Department</th>
                    <th style={styles.th}>Time / Shift</th>
                    <th style={styles.th}>Status</th>
                    <th style={styles.th}>Daily Overtime</th>
                    <th style={styles.th}>Reason / Notes</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Attendance Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRoster.length > 0 ? (
                    filteredRoster.map((emp) => {
                      const isPresent = emp.status === "present" || emp.status === "p";
                      const isAbsent = emp.status === "absent" || emp.status === "a";
                      const isOffOrPh = ["off", "ph", "holiday"].includes(emp.status);
                      const isLeave = ["leave", "mc", "al", "half-day"].includes(emp.status);

                      const badgeStyle = isOffOrPh
                        ? {
                          backgroundColor:
                            emp.status === "ph" || rosterData.is_govt_holiday
                              ? "rgba(168, 85, 247, 0.15)"
                              : "rgba(245, 158, 11, 0.15)",
                          color:
                            emp.status === "ph" || rosterData.is_govt_holiday
                              ? "#c084fc"
                              : "#fbbf24",
                          border:
                            emp.status === "ph" || rosterData.is_govt_holiday
                              ? "1px solid rgba(168, 85, 247, 0.35)"
                              : "1px solid rgba(245, 158, 11, 0.35)",
                        }
                        : isPresent
                          ? styles.badgePresent
                          : isAbsent
                            ? styles.badgeAbsent
                            : styles.badgeLeave;

                      const otElig = (emp.ot_eligible || "Y") === "Y";

                      return (
                        <tr key={emp.employee_id}>
                          <td style={styles.td}>
                            <div style={{ fontWeight: "600", color: "#ffffff" }}>
                              {emp.employee_name}
                            </div>
                            <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "4px" }}>
                              {emp.employee_code} &bull; {emp.designation || "Staff"}
                            </div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: "5px", fontSize: "10.5px" }}>
                              <span style={{ padding: "1px 7px", borderRadius: "6px", backgroundColor: "rgba(59,130,246,0.14)", color: "#93c5fd", border: "1px solid rgba(59,130,246,0.3)" }}>
                                {emp.pass_type || "Work Permit"}
                              </span>
                              <span style={{ padding: "1px 7px", borderRadius: "6px", backgroundColor: "rgba(16,185,129,0.12)", color: "#6ee7b7", border: "1px solid rgba(16,185,129,0.28)" }}>
                                {emp.pay_type || "Monthly"}: ${(parseFloat(emp.salary) || 0).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                              <span style={{ padding: "1px 7px", borderRadius: "6px", backgroundColor: otElig ? "rgba(56,189,248,0.12)" : "rgba(100,116,139,0.18)", color: otElig ? "#38bdf8" : "#94a3b8", border: `1px solid ${otElig ? "rgba(56,189,248,0.3)" : "#475569"}` }}>
                                {otElig ? `1.5x: $${(emp.ot_15_rate || 0).toFixed(2)} | 2x: $${(emp.ot_20_rate || 0).toFixed(2)}` : "OT Eligible: N"}
                              </span>
                            </div>
                          </td>
                          <td style={styles.td}>
                            <span style={{ color: "#cbd5e1" }}>
                              {emp.department || "General"}
                            </span>
                          </td>
                          <td style={styles.td}>
                            <span style={{ color: "#cbd5e1", fontSize: "12px" }}>
                              {isPresent && emp.time_in && emp.time_out
                                ? `${emp.time_in} – ${emp.time_out} (${emp.total_hours || 8}h)`
                                : isOffOrPh
                                  ? (emp.status === "ph" ? "PH Off" : "Sunday Off")
                                  : "—"}
                            </span>
                          </td>
                          <td style={styles.td}>
                            <span style={{ ...styles.badge, ...badgeStyle }}>
                              {!isOffOrPh && isPresent && <FaCheckCircle size={11} />}
                              {!isOffOrPh && isAbsent && <FaUserTimes size={11} />}
                              {(isLeave || isOffOrPh) && <FaClock size={11} />}
                              {emp.status === "ph"
                                ? `PH (${emp.holiday_name || "Holiday"})`
                                : emp.status === "off"
                                  ? "OFF (Sunday)"
                                  : (emp.status_code || emp.status)}
                            </span>
                          </td>
                          <td style={styles.td}>
                            {emp.daily_overtime > 0 ? (
                              <span
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "5px",
                                  padding: "3px 9px",
                                  borderRadius: "12px",
                                  fontSize: "12px",
                                  fontWeight: "600",
                                  backgroundColor: rosterData.is_holiday ? "rgba(245, 158, 11, 0.18)" : "rgba(59, 130, 246, 0.18)",
                                  color: rosterData.is_holiday ? "#fbbf24" : "#60a5fa",
                                  border: rosterData.is_holiday ? "1px solid rgba(245, 158, 11, 0.4)" : "1px solid rgba(59, 130, 246, 0.4)",
                                }}
                              >
                                <FaClock size={10} />
                                +{emp.daily_overtime}h ({rosterData.is_holiday ? "2.0x OT" : "1.5x OT"})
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
                            <div
                              style={{
                                display: "inline-flex",
                                gap: "8px",
                                justifyContent: "flex-end",
                                flexWrap: "wrap",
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
                                    title="Log Time / Overtime or edit details"
                                  >
                                    <FaClock /> Log Work / OT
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
                                    onClick={() => handleOpenMarkModal(emp, "mc")}
                                    title="Mark Leave (MC / AL)"
                                  >
                                    <FaClock /> Leave
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    style={{ ...styles.actionBtn, ...styles.btnPresent }}
                                    onClick={() =>
                                      rosterData.is_holiday
                                        ? handleOpenMarkModal(emp, "present")
                                        : handleQuickResetPresent(emp)
                                    }
                                    title={rosterData.is_holiday ? "Log Work (2.0x OT)" : "Restore to default Present"}
                                  >
                                    <FaCheckCircle /> {rosterData.is_holiday ? "Log Work (2x)" : "Set Present"}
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
                              <button
                                style={{
                                  ...styles.actionBtn,
                                  backgroundColor: "rgba(168, 85, 247, 0.14)",
                                  color: "#c084fc",
                                  border: "1px solid rgba(168, 85, 247, 0.35)",
                                }}
                                onClick={() => {
                                  setTimesheetEmpId(String(emp.employee_id));
                                  setTimesheetMonth(selectedDate.slice(0, 7));
                                  setActiveTab("timesheet");
                                }}
                                title="Open Monthly Excel Sheet"
                              >
                                <FaTable /> Sheet
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td
                        colSpan="7"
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
        </>
      )}

      {/* TAB 2: MONTHLY EMPLOYEE TIMESHEET (Excel Attendance Sheet View) */}
      {activeTab === "timesheet" && (
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "16px", backgroundColor: "#1e293b", padding: "14px 18px", borderRadius: "12px", border: "1px solid #334155" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "600", textTransform: "uppercase" }}>Employee</div>
                <select
                  value={timesheetEmpId}
                  onChange={(e) => setTimesheetEmpId(e.target.value)}
                  style={{ ...styles.input, width: "240px", padding: "8px 12px" }}
                >
                  {payrollSettings.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.employee_id})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <div style={{ fontSize: "11px", color: "#94a3b8", marginBottom: "4px", fontWeight: "600", textTransform: "uppercase" }}>Month</div>
                <input
                  type="month"
                  value={timesheetMonth}
                  onChange={(e) => setTimesheetMonth(e.target.value)}
                  style={{ ...styles.input, width: "170px", padding: "8px 12px" }}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => setActiveTab("settings")}
                style={{ ...styles.actionBtn, backgroundColor: "#334155", color: "#e2e8f0", padding: "9px 14px", fontSize: "13px" }}
              >
                <FaCog /> Edit Employee Payroll Settings
              </button>
              <button
                type="button"
                disabled={savingTimesheet || !timesheetData}
                onClick={handleSaveMonthlySheet}
                style={{ ...styles.actionBtn, backgroundColor: "#10b981", color: "#ffffff", padding: "9px 18px", fontSize: "13px", fontWeight: "700" }}
              >
                <FaSave /> {savingTimesheet ? "Saving..." : Object.keys(dirtyDates).length > 0 ? `Save Sheet (${Object.keys(dirtyDates).length} changed)` : "Save Month Sheet"}
              </button>
            </div>
          </div>

          {timesheetError && (
            <div style={{ backgroundColor: "rgba(239, 68, 68, 0.14)", border: "1px solid rgba(239, 68, 68, 0.4)", borderRadius: "10px", padding: "12px 16px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", color: "#fca5a5", fontSize: "13px" }}>
              <span>{timesheetError}</span>
              <button
                type="button"
                onClick={() => fetchMonthlySheet(timesheetEmpId, timesheetMonth)}
                style={{ ...styles.actionBtn, backgroundColor: "#ef4444", color: "#ffffff", fontWeight: "600" }}
              >
                Retry
              </button>
            </div>
          )}

          {loadingTimesheet ? (
            <div style={{ padding: "60px", textAlign: "center", color: "#94a3b8", backgroundColor: "#1e293b", borderRadius: "12px", border: "1px solid #334155" }}>
              <FaSpinner size={28} className="animate-spin" color="#3b82f6" />
              <div style={{ marginTop: "10px" }}>Loading employee monthly timesheet...</div>
            </div>
          ) : timesheetData ? (
            <>
              {/* Designated Employee Info Banner */}
              {(() => {
                const emp = timesheetData.employee || {};
                const otElig = (emp.ot_eligible || "Y").toUpperCase() === "Y";
                const rates = computeMomRates(emp.pay_type, emp.salary, emp.normal_hours_per_day);
                return (
                  <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "16px 18px", marginBottom: "16px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", marginBottom: "12px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                        <FaUserTie color="#38bdf8" size={18} />
                        <span style={{ fontSize: "16px", fontWeight: "700", color: "#ffffff" }}>
                          {emp.full_name} ({emp.employee_id})
                        </span>
                      </div>
                      <span style={{ fontSize: "12px", color: "#94a3b8" }}>
                        Status codes: <strong style={{ color: "#34d399" }}>P</strong> = Present, <strong style={{ color: "#f87171" }}>A</strong> = Absent (unpaid), <strong style={{ color: "#fbbf24" }}>MC</strong> = Medical Leave, <strong style={{ color: "#fbbf24" }}>AL</strong> = Annual Leave, <strong style={{ color: "#94a3b8" }}>OFF</strong> = Rest Day, <strong style={{ color: "#c084fc" }}>PH</strong> = Public Holiday
                      </span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))", gap: "10px" }}>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155" }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>Pass Type</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: "#93c5fd", marginTop: "2px" }}>{emp.pass_type || "Work Permit"}</div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155" }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>Pay Type</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: "#ffffff", marginTop: "2px" }}>{emp.pay_type || "Monthly"}</div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155" }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>Salary</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: "#34d399", marginTop: "2px" }}>
                          ${(parseFloat(emp.salary) || 0).toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155" }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>Normal Hrs / Day</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: "#ffffff", marginTop: "2px" }}>{emp.normal_hours_per_day || 8} hrs</div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155" }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>OT Eligible</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: otElig ? "#34d399" : "#f59e0b", marginTop: "2px" }}>
                          {otElig ? "Y (Eligible)" : "N (Not Payable)"}
                        </div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155" }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>Hourly Rate</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: "#e2e8f0", marginTop: "2px" }}>${rates.hourly_rate.toFixed(4)}</div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155", opacity: otElig ? 1 : 0.65 }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>OT 1.5x Rate/hr</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: otElig ? "#60a5fa" : "#94a3b8", marginTop: "2px" }}>
                          ${rates.ot_15_rate.toFixed(4)}{!otElig && " (Not Paid)"}
                        </div>
                      </div>
                      <div style={{ backgroundColor: "#0f172a", padding: "8px 12px", borderRadius: "8px", border: "1px solid #334155", opacity: otElig ? 1 : 0.65 }}>
                        <div style={{ fontSize: "10px", color: "#94a3b8", textTransform: "uppercase" }}>OT 2x Rate/hr</div>
                        <div style={{ fontSize: "13px", fontWeight: "700", color: otElig ? "#fbbf24" : "#94a3b8", marginTop: "2px" }}>
                          ${rates.ot_20_rate.toFixed(4)}{!otElig && " (Not Paid)"}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Timesheet Grid Table */}
              <div style={{ ...styles.tableContainer, overflowX: "auto", marginBottom: "18px" }}>
                <table style={{ ...styles.table, minWidth: "980px" }}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Date</th>
                      <th style={styles.th}>Day</th>
                      <th style={styles.th}>Day Type</th>
                      <th style={styles.th}>Status</th>
                      <th style={styles.th}>Time In</th>
                      <th style={styles.th}>Time Out</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Break (hrs)</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Total hrs</th>
                      <th style={{ ...styles.th, textAlign: "right" }}>Normal hrs</th>
                      <th style={{ ...styles.th, textAlign: "right", color: "#60a5fa" }}>OT 1.5x hrs</th>
                      <th style={{ ...styles.th, textAlign: "right", color: "#fbbf24" }}>OT 2x hrs</th>
                      <th style={styles.th}>Remarks</th>
                    </tr>
                  </thead>
                  <tbody>
                    {timesheetData.rows.map((r) => {
                      const isSun = r.day_type === "Sunday";
                      const isPh = r.day_type === "PH";
                      const isAbs = r.status_code === "A";
                      const rowBg = isPh
                        ? "rgba(168, 85, 247, 0.08)"
                        : isSun
                          ? "rgba(245, 158, 11, 0.06)"
                          : isAbs
                            ? "rgba(239, 68, 68, 0.08)"
                            : dirtyDates[r.date]
                              ? "rgba(37, 99, 235, 0.08)"
                              : "transparent";

                      return (
                        <tr key={r.date} style={{ backgroundColor: rowBg }}>
                          <td style={{ ...styles.td, padding: "8px 12px", whiteSpace: "nowrap", fontWeight: "600" }}>{r.date}</td>
                          <td style={{ ...styles.td, padding: "8px 10px", color: isSun ? "#fbbf24" : "#cbd5e1" }}>{r.day}</td>
                          <td style={{ ...styles.td, padding: "8px 10px" }}>
                            <span style={{ padding: "2px 8px", borderRadius: "6px", fontSize: "11px", fontWeight: "600", backgroundColor: isPh ? "rgba(168,85,247,0.2)" : isSun ? "rgba(245,158,11,0.18)" : "rgba(51,65,85,0.6)", color: isPh ? "#d8b4fe" : isSun ? "#fde68a" : "#cbd5e1" }}>
                              {r.day_type}
                            </span>
                            {r.holiday_name && (
                              <div style={{ fontSize: "10px", color: "#c084fc", marginTop: "2px" }}>
                                {r.holiday_name}
                              </div>
                            )}
                          </td>
                          <td style={{ ...styles.td, padding: "6px 8px" }}>
                            <select
                              value={r.status_code}
                              onChange={(e) => handleTimesheetRowChange(r.date, "status_code", e.target.value)}
                              style={{ ...styles.input, padding: "5px 6px", fontSize: "12px", width: "142px" }}
                            >
                              {STATUS_CODE_OPTIONS.map((opt) => (
                                <option key={opt.code} value={opt.code}>{opt.label}</option>
                              ))}
                            </select>
                          </td>
                          <td style={{ ...styles.td, padding: "6px 8px" }}>
                            <input
                              type="time"
                              value={r.time_in || ""}
                              disabled={r.status_code !== "P"}
                              onChange={(e) => handleTimesheetRowChange(r.date, "time_in", e.target.value)}
                              style={{ ...styles.input, padding: "5px 6px", fontSize: "12px", width: "105px", opacity: r.status_code === "P" ? 1 : 0.4 }}
                            />
                          </td>
                          <td style={{ ...styles.td, padding: "6px 8px" }}>
                            <input
                              type="time"
                              value={r.time_out || ""}
                              disabled={r.status_code !== "P"}
                              onChange={(e) => handleTimesheetRowChange(r.date, "time_out", e.target.value)}
                              style={{ ...styles.input, padding: "5px 6px", fontSize: "12px", width: "105px", opacity: r.status_code === "P" ? 1 : 0.4 }}
                            />
                          </td>
                          <td style={{ ...styles.td, padding: "6px 8px", textAlign: "right" }}>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              max="12"
                              disabled={r.status_code !== "P"}
                              value={r.break_hours ?? 0}
                              onChange={(e) => handleTimesheetRowChange(r.date, "break_hours", e.target.value)}
                              style={{ ...styles.input, padding: "5px 6px", fontSize: "12px", width: "64px", textAlign: "right", opacity: r.status_code === "P" ? 1 : 0.4 }}
                            />
                          </td>
                          <td style={{ ...styles.td, padding: "8px 10px", textAlign: "right", fontWeight: "600" }}>
                            {r.total_hours > 0 ? r.total_hours.toFixed(2) : "—"}
                          </td>
                          <td style={{ ...styles.td, padding: "8px 10px", textAlign: "right" }}>
                            {r.normal_hours > 0 ? r.normal_hours.toFixed(2) : "—"}
                          </td>
                          <td style={{ ...styles.td, padding: "8px 10px", textAlign: "right", fontWeight: "700", color: r.ot_15_hours > 0 ? "#60a5fa" : "#475569" }}>
                            {r.ot_15_hours > 0 ? r.ot_15_hours.toFixed(2) : "—"}
                          </td>
                          <td style={{ ...styles.td, padding: "8px 10px", textAlign: "right", fontWeight: "700", color: r.ot_20_hours > 0 ? "#fbbf24" : "#475569" }}>
                            {r.ot_20_hours > 0 ? r.ot_20_hours.toFixed(2) : "—"}
                          </td>
                          <td style={{ ...styles.td, padding: "6px 8px" }}>
                            <input
                              type="text"
                              placeholder="Remarks..."
                              value={r.notes || ""}
                              onChange={(e) => handleTimesheetRowChange(r.date, "notes", e.target.value)}
                              style={{ ...styles.input, padding: "5px 8px", fontSize: "12px", minWidth: "130px" }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {liveTimesheetSummary && (
                    <tfoot>
                      <tr style={{ backgroundColor: "rgba(37, 99, 235, 0.16)", fontWeight: "800" }}>
                        <td colSpan={7} style={{ ...styles.td, color: "#ffffff" }}>TOTAL HOURS</td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#ffffff" }}>{liveTimesheetSummary.total_hours.toFixed(2)}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#e2e8f0" }}>{liveTimesheetSummary.normal_hours.toFixed(2)}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#60a5fa" }}>{liveTimesheetSummary.ot_15_hours.toFixed(2)}</td>
                        <td style={{ ...styles.td, textAlign: "right", color: "#fbbf24" }}>{liveTimesheetSummary.ot_20_hours.toFixed(2)}</td>
                        <td style={styles.td}></td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Monthly Summary Footer */}
              {liveTimesheetSummary && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
                  <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "16px" }}>
                    <div style={{ fontSize: "13px", fontWeight: "700", color: "#93c5fd", textTransform: "uppercase", marginBottom: "10px" }}>
                      Attendance Breakdown
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>Working days in month (Normal)</span>
                        <strong>{liveTimesheetSummary.working_days_normal}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>Days present on normal days (&lsquo;P&rsquo;)</span>
                        <strong style={{ color: "#34d399" }}>{liveTimesheetSummary.days_present_normal}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>Days absent (unpaid &lsquo;A&rsquo;)</span>
                        <strong style={{ color: "#f87171" }}>{liveTimesheetSummary.days_absent_unpaid}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>Public holidays in month</span>
                        <strong style={{ color: "#c084fc" }}>{liveTimesheetSummary.public_holidays_count}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between" }}>
                        <span style={{ color: "#94a3b8" }}>MC / AL days</span>
                        <strong style={{ color: "#fbbf24" }}>{liveTimesheetSummary.mc_al_days}</strong>
                      </div>
                    </div>
                  </div>

                  <div style={{ backgroundColor: "#1e293b", border: "1px solid #334155", borderRadius: "12px", padding: "16px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
                      <span style={{ fontSize: "13px", fontWeight: "700", color: "#34d399", textTransform: "uppercase" }}>
                        MOM Formula Pay Estimate
                      </span>
                      <span style={{ fontSize: "11px", color: "#94a3b8" }}>Before CPF / other deductions</span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px", fontSize: "13px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>Basic Pay</span>
                        <strong>${liveTimesheetSummary.basic_pay.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>Absence Deduction</span>
                        <strong style={{ color: "#f87171" }}>${liveTimesheetSummary.absence_deduction.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>OT 1.5x Pay ({liveTimesheetSummary.ot_15_hours.toFixed(2)}h)</span>
                        <strong style={{ color: liveTimesheetSummary.otElig ? "#60a5fa" : "#64748b" }}>
                          {liveTimesheetSummary.otElig
                            ? `$${liveTimesheetSummary.ot_15_pay.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            : "$0.00 (Not Eligible)"}
                        </strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", borderBottom: "1px dashed #334155", paddingBottom: "4px" }}>
                        <span style={{ color: "#94a3b8" }}>OT 2x Pay ({liveTimesheetSummary.ot_20_hours.toFixed(2)}h)</span>
                        <strong style={{ color: liveTimesheetSummary.otElig ? "#fbbf24" : "#64748b" }}>
                          {liveTimesheetSummary.otElig
                            ? `$${liveTimesheetSummary.ot_20_pay.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                            : "$0.00 (Not Eligible)"}
                        </strong>
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "4px", fontSize: "15px" }}>
                        <span style={{ fontWeight: "700", color: "#ffffff" }}>Estimated Gross Pay</span>
                        <strong style={{ color: "#34d399" }}>${liveTimesheetSummary.gross_pay.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* TAB 3: PAYROLL & OT SETTINGS (Designated Place for Employee Payroll Info) */}
      {activeTab === "settings" && (
        <div>
          {payrollError && (
            <div style={{ backgroundColor: "rgba(239, 68, 68, 0.14)", border: "1px solid rgba(239, 68, 68, 0.4)", borderRadius: "10px", padding: "12px 16px", marginBottom: "14px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px", color: "#fca5a5", fontSize: "13px" }}>
              <span>{payrollError}</span>
              <button
                type="button"
                onClick={fetchPayrollSettings}
                style={{ ...styles.actionBtn, backgroundColor: "#ef4444", color: "#ffffff", fontWeight: "600" }}
              >
                Retry
              </button>
            </div>
          )}

          <div style={{ backgroundColor: "rgba(30, 41, 59, 0.85)", border: "1px solid #334155", borderRadius: "12px", padding: "14px 18px", marginBottom: "18px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
            <div style={{ fontSize: "12.5px", color: "#cbd5e1", lineHeight: 1.5 }}>
              <strong style={{ color: "#60a5fa" }}>MOM Statutory Rate Formulas:</strong>{" "}
              <span style={{ color: "#94a3b8" }}>
                Daily Hourly Rate = Salary &divide; Normal Hrs/Day &nbsp;|&nbsp; Monthly Hourly Rate = (12 &times; Salary) &divide; (52 &times; 44) &nbsp;|&nbsp; 1.5x OT = Hourly &times; 1.5 &nbsp;|&nbsp; 2x OT = Hourly &times; 2.0
              </span>
            </div>
            <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
              <div style={{ ...styles.searchBox, maxWidth: "240px" }}>
                <FaSearch color="#64748b" />
                <input
                  type="text"
                  placeholder="Filter employee..."
                  style={styles.searchInput}
                  value={settingsSearch}
                  onChange={(e) => setSettingsSearch(e.target.value)}
                />
              </div>
              <button
                type="button"
                disabled={savingAllSettings}
                onClick={handleSaveAllSettings}
                style={{ ...styles.actionBtn, backgroundColor: "#10b981", color: "#ffffff", padding: "9px 18px", fontSize: "13px", fontWeight: "700" }}
              >
                <FaSave /> {savingAllSettings ? "Saving..." : "Save All Changes"}
              </button>
            </div>
          </div>

          <div style={{ ...styles.tableContainer, overflowX: "auto" }}>
            {loadingSettings ? (
              <div style={{ padding: "50px", textAlign: "center", color: "#94a3b8" }}>
                <FaSpinner size={28} className="animate-spin" color="#3b82f6" />
                <div style={{ marginTop: "10px" }}>Loading employee payroll settings...</div>
              </div>
            ) : (
              <table style={{ ...styles.table, minWidth: "1040px" }}>
                <thead>
                  <tr>
                    <th style={styles.th}>Employee</th>
                    <th style={styles.th}>Pass Type</th>
                    <th style={styles.th}>Pay Type</th>
                    <th style={styles.th}>Salary ($)</th>
                    <th style={styles.th}>Normal Hrs / Day</th>
                    <th style={styles.th}>OT Eligible (Y/N)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Hourly Rate ($)</th>
                    <th style={{ ...styles.th, textAlign: "right", color: "#60a5fa" }}>OT 1.5x Rate ($/hr)</th>
                    <th style={{ ...styles.th, textAlign: "right", color: "#fbbf24" }}>OT 2x Rate ($/hr)</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPayrollSettings.length === 0 ? (
                    <tr>
                      <td colSpan={10} style={{ ...styles.td, textAlign: "center", padding: "36px", color: "#94a3b8" }}>
                        {payrollSettings.length === 0
                          ? "No employees loaded yet. Click Retry above or check that employees exist and the backend server is restarted."
                          : "No employees match your filter."}
                      </td>
                    </tr>
                  ) : (
                    filteredPayrollSettings.map((emp) => {
                      const otElig = (emp.ot_eligible || "Y").toUpperCase() === "Y";
                      const isDirty = !!dirtySettingsIds[emp.id];
                      return (
                        <tr key={emp.id} style={{ backgroundColor: isDirty ? "rgba(37, 99, 235, 0.08)" : "transparent" }}>
                          <td style={styles.td}>
                            <div style={{ fontWeight: "600", color: "#ffffff" }}>{emp.full_name}</div>
                            <div style={{ fontSize: "11px", color: "#94a3b8" }}>{emp.employee_id} &bull; {emp.designation || "Staff"}</div>
                          </td>
                          <td style={styles.td}>
                            <select
                              value={emp.pass_type || "Work Permit"}
                              onChange={(e) => handleSettingChange(emp.id, "pass_type", e.target.value)}
                              style={{ ...styles.input, padding: "6px 8px", width: "145px" }}
                            >
                              {PASS_TYPES.map((p) => (
                                <option key={p} value={p}>{p}</option>
                              ))}
                            </select>
                          </td>
                          <td style={styles.td}>
                            <select
                              value={emp.pay_type || "Monthly"}
                              onChange={(e) => handleSettingChange(emp.id, "pay_type", e.target.value)}
                              style={{ ...styles.input, padding: "6px 8px", width: "110px" }}
                            >
                              <option value="Monthly">Monthly</option>
                              <option value="Daily">Daily</option>
                            </select>
                          </td>
                          <td style={styles.td}>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={emp.salary ?? 0}
                              onChange={(e) => handleSettingChange(emp.id, "salary", e.target.value)}
                              style={{ ...styles.input, padding: "6px 8px", width: "115px", textAlign: "right", fontWeight: "700", color: "#34d399" }}
                            />
                          </td>
                          <td style={styles.td}>
                            <input
                              type="number"
                              step="0.5"
                              min="1"
                              max="24"
                              value={emp.normal_hours_per_day ?? 8}
                              onChange={(e) => handleSettingChange(emp.id, "normal_hours_per_day", e.target.value)}
                              style={{ ...styles.input, padding: "6px 8px", width: "75px", textAlign: "right" }}
                            />
                          </td>
                          <td style={styles.td}>
                            <select
                              value={emp.ot_eligible || "Y"}
                              onChange={(e) => handleSettingChange(emp.id, "ot_eligible", e.target.value)}
                              style={{ ...styles.input, padding: "6px 8px", width: "80px", fontWeight: "700", color: otElig ? "#34d399" : "#f59e0b" }}
                            >
                              <option value="Y">Y</option>
                              <option value="N">N</option>
                            </select>
                          </td>
                          <td style={{ ...styles.td, textAlign: "right", fontFamily: "monospace", fontSize: "13px", fontWeight: "600", color: "#e2e8f0" }}>
                            ${(parseFloat(emp.hourly_rate) || 0).toFixed(4)}
                          </td>
                          <td style={{ ...styles.td, textAlign: "right", fontFamily: "monospace", fontSize: "13px", opacity: otElig ? 1 : 0.6 }}>
                            <div style={{ fontWeight: "700", color: otElig ? "#60a5fa" : "#94a3b8" }}>
                              ${(parseFloat(emp.ot_15_rate) || 0).toFixed(4)}
                            </div>
                            {!otElig && (
                              <span style={{ fontSize: "10px", color: "#f59e0b", fontFamily: "sans-serif" }}>Not Payable</span>
                            )}
                          </td>
                          <td style={{ ...styles.td, textAlign: "right", fontFamily: "monospace", fontSize: "13px", opacity: otElig ? 1 : 0.6 }}>
                            <div style={{ fontWeight: "700", color: otElig ? "#fbbf24" : "#94a3b8" }}>
                              ${(parseFloat(emp.ot_20_rate) || 0).toFixed(4)}
                            </div>
                            {!otElig && (
                              <span style={{ fontSize: "10px", color: "#f59e0b", fontFamily: "sans-serif" }}>Not Payable</span>
                            )}
                          </td>
                          <td style={{ ...styles.td, textAlign: "right", whiteSpace: "nowrap" }}>
                            <div style={{ display: "inline-flex", gap: "6px" }}>
                              <button
                                type="button"
                                disabled={savingEmpId === emp.id}
                                onClick={() => handleSaveEmployeeSettings(emp)}
                                style={{ ...styles.actionBtn, backgroundColor: isDirty ? "#2563eb" : "#334155", color: "#ffffff" }}
                              >
                                <FaSave /> {savingEmpId === emp.id ? "Saving..." : "Save"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTimesheetEmpId(String(emp.id));
                                  setActiveTab("timesheet");
                                }}
                                style={{ ...styles.actionBtn, backgroundColor: "rgba(168, 85, 247, 0.14)", color: "#c084fc", border: "1px solid rgba(168, 85, 247, 0.35)" }}
                                title="Open Monthly Timesheet"
                              >
                                <FaTable />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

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
                  onChange={(e) => {
                    const v = e.target.value;
                    setModalStatus(v);
                    if (v === "present" && !modalTimeIn) {
                      setModalTimeIn("08:00");
                      setModalTimeOut("17:00");
                      setModalBreakHours(1);
                    }
                  }}
                >
                  <option value="present">P — Present ({rosterData.is_holiday ? "2.0x OT Day" : "Standard 8am - 5pm"})</option>
                  <option value="absent">A — Absent (Unpaid)</option>
                  <option value="mc">MC — Medical Leave</option>
                  <option value="al">AL — Annual Leave</option>
                  <option value="off">OFF — Rest Day Off</option>
                  <option value="ph">PH — Public Holiday</option>
                  <option value="half-day">Half Day Leave</option>
                </select>
              </div>

              {(modalStatus === "present" || modalStatus === "p") && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 90px", gap: "10px", marginBottom: "16px" }}>
                  <div>
                    <label style={styles.label}>Time In (24h)</label>
                    <input
                      type="time"
                      style={styles.input}
                      value={modalTimeIn}
                      onChange={(e) => setModalTimeIn(e.target.value)}
                    />
                  </div>
                  <div>
                    <label style={styles.label}>Time Out (24h)</label>
                    <input
                      type="time"
                      style={styles.input}
                      value={modalTimeOut}
                      onChange={(e) => setModalTimeOut(e.target.value)}
                    />
                  </div>
                  <div>
                    <label style={styles.label}>Break (hrs)</label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      max="8"
                      style={styles.input}
                      value={modalBreakHours}
                      onChange={(e) => setModalBreakHours(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div style={styles.formGroup}>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: "6px",
                  }}
                >
                  <label style={styles.label}>Daily Overtime Override (Hours)</label>
                  <span
                    style={{
                      fontSize: "11px",
                      color: rosterData.is_holiday ? "#fbbf24" : "#60a5fa",
                      fontWeight: "600",
                    }}
                  >
                    {rosterData.is_holiday
                      ? "⚡ Sunday / PH Rate: 2.0x Multiplier"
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
                  {rosterData.is_holiday
                    ? "On Sunday/PH, Time In/Out automatically assigns all worked hours as 2.0x OT."
                    : "When Time In & Time Out are set, hours beyond normal hours/day auto-calculate as 1.5x OT."}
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
                          <ActionGroup align="right">
                            <ActionBtn
                              variant="delete"
                              onClick={() => handleDeleteHoliday(h.id)}
                              title="Delete Holiday"
                            >
                              <Trash2 size={15} />
                            </ActionBtn>
                          </ActionGroup>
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
        Object.entries(SG_HOLIDAYS_FALLBACK).forEach(([d, name]) => {
          holidayMap[d] = { date: d, name };
        });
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
