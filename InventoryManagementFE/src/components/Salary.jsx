import React, { useState, useEffect, useMemo } from "react";
import axios from "axios";
import {
  FaMoneyCheckAlt,
  FaPlus,
  FaSearch,
  FaPrint,
  FaEdit,
  FaTrashAlt,
  FaCheckCircle,
  FaClock,
  FaFileInvoiceDollar,
  FaCalendarAlt,
  FaFilter,
  FaTimes,
  FaDownload,
  FaSyncAlt,
} from "react-icons/fa";
import { Printer, CheckCircle, Pencil, Trash2 } from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";

const COMPANY_STAMP_CSS = `
  .company-stamp { width: 66px; height: 66px; object-fit: contain; mix-blend-mode: multiply; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
`;

const DOC_PRINT_SCRIPT = `
  <script>
    function initPrintDoc() {
      try {
        if (document.title && window.parent && window.parent !== window) {
          window.parent.document.title = document.title;
        }
      } catch (e) {}
      setTimeout(function() {
        try { window.focus(); } catch (err) {}
        window.print();
      }, 350);
    }
    if (document.readyState === 'complete') { initPrintDoc(); } else { window.onload = initPrintDoc; }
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
    frameDoc.open();
    frameDoc.write(printContent);
    frameDoc.close();
    if (docTitle) { try { frameDoc.title = docTitle; } catch (e) {} }
    if (!/window\.print\s*\(/i.test(printContent)) {
      setTimeout(() => { try { printFrame.contentWindow.focus(); printFrame.contentWindow.print(); } catch (e) {} }, 350);
    }
  } catch (err) {
    const printWin = window.open('', '_blank');
    if (printWin) { printWin.document.open(); printWin.document.write(printContent); printWin.document.close(); }
  }
};

const API_BASE = `${process.env.REACT_APP_API_URL || "http://127.0.0.1:5000"}/api`;

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];

const PAYMENT_METHODS = ["Bank Transfer", "PayNow", "Cash"];
const STATUSES = ["Pending", "Paid", "Processing"];

const formatSGD = (amount) => {
  const num = parseFloat(amount) || 0;
  return `$${num.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const getWorkingDaysInMonth = (monthName, year) => {
  const monthIdx = MONTHS.indexOf(monthName);
  if (monthIdx < 0 || !year) return 26;
  const totalDays = new Date(year, monthIdx + 1, 0).getDate();
  let working = 0;
  for (let d = 1; d <= totalDays; d++) {
    if (new Date(year, monthIdx, d).getDay() !== 0) working += 1;
  }
  return working;
};

const calculateSalaryBreakdown = (data) => {
  const stype = (data.salary_type || "monthly").toLowerCase();
  const rate = parseFloat(data.base_rate) || 0;
  const workingDays = parseFloat(data.working_days) || 0;
  const daysWorked = parseFloat(data.days_worked) || 0;
  const sundayDays = parseFloat(data.sunday_days) || 0;
  const ot15 = parseFloat(data.ot_hours_15) || 0;
  const sunHrs = parseFloat(data.sunday_hours_20) || 0;

  if (stype === "daily") {
    const hourlyRate = rate > 0 ? rate / 8 : 0;
    const dailyRate = rate;
    const normalBasic = Math.round(daysWorked * dailyRate * 100) / 100;
    const stdOtPay = Math.round(ot15 * hourlyRate * 1.5 * 100) / 100;
    const sunPay = Math.round((sundayDays * dailyRate * 2.0 + sunHrs * hourlyRate * 2.0) * 100) / 100;
    const totalOt = Math.round((stdOtPay + sunPay) * 100) / 100;
    return { dailyRate, hourlyRate, normalBasic, stdOtPay, sunPay, totalOt };
  }

  const dailyRate = workingDays > 0 ? rate / workingDays : 0;
  const hourlyRate = workingDays > 0 ? dailyRate / 8 : rate > 0 ? rate / 176 : 0;
  const normalBasic =
    workingDays > 0
      ? daysWorked === workingDays
        ? Math.round(rate * 100) / 100
        : Math.round(rate * (daysWorked / workingDays) * 100) / 100
      : Math.round(rate * 100) / 100;
  const stdOtPay = Math.round(ot15 * hourlyRate * 1.5 * 100) / 100;
  const sunPay = Math.round(sunHrs * hourlyRate * 2.0 * 100) / 100;
  const totalOt = Math.round((stdOtPay + sunPay) * 100) / 100;
  return { dailyRate, hourlyRate, normalBasic, stdOtPay, sunPay, totalOt };
};

const Salary = () => {
  const [salaries, setSalaries] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(false);
  const [stats, setStats] = useState({
    total_payroll: 0,
    total_paid: 0,
    total_pending: 0,
    paid_count: 0,
    pending_count: 0,
    total_records: 0,
  });

  // Filters
  const [search, setSearch] = useState("");
  const [filterMonth, setFilterMonth] = useState("All");
  const [filterYear, setFilterYear] = useState(new Date().getFullYear());
  const [filterStatus, setFilterStatus] = useState("All");

  // Modals
  const [showAddEditModal, setShowAddEditModal] = useState(false);
  const [editingSalary, setEditingSalary] = useState(null);
  const [showPayslipModal, setShowPayslipModal] = useState(false);
  const [selectedPayslip, setSelectedPayslip] = useState(null);
  const [dailyOtData, setDailyOtData] = useState(null);
  const [loadingDailyOt, setLoadingDailyOt] = useState(false);
  const [showDailyOtModal, setShowDailyOtModal] = useState(false);

  // Form State
  const defaultMonth = MONTHS[new Date().getMonth()];
  const defaultYear = new Date().getFullYear();
  const defaultWorkingDays = getWorkingDaysInMonth(defaultMonth, defaultYear);
  const initialForm = {
    employee_id: "",
    month: defaultMonth,
    year: defaultYear,
    salary_type: "monthly",
    base_rate: 0,
    working_days: defaultWorkingDays,
    days_worked: defaultWorkingDays,
    sunday_days: 0,
    basic_salary: 0,
    allowances: 0,
    overtime_pay: 0,
    standard_ot_pay: 0,
    sunday_pay: 0,
    ot_hours_15: 0,
    sunday_hours_20: 0,
    bonus: 0,
    deductions: 0,
    cpf_employee: 0,
    cpf_employer: 0,
    payment_method: "Bank Transfer",
    payment_status: "Pending",
    payment_date: "",
    notes: "",
  };
  const [formData, setFormData] = useState(initialForm);

  const token = localStorage.getItem("token");
  const api = useMemo(
    () =>
      axios.create({
        baseURL: API_BASE,
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
        },
      }),
    [token]
  );

  const fetchEmployees = async () => {
    try {
      // Try attendance/employees endpoint first, then employees
      let res;
      try {
        res = await api.get("/attendance/employees");
        if (res.data?.employees) {
          setEmployees(res.data.employees);
          return;
        }
      } catch (e) {
        // Fallback
      }
      res = await api.get("/employees");
      const list = Array.isArray(res.data) ? res.data : res.data?.employees || [];
      setEmployees(list);
    } catch (err) {
      console.error("Error fetching employees:", err);
    }
  };

  const fetchSalaries = async () => {
    setLoading(true);
    try {
      const params = {};
      if (filterMonth !== "All") params.month = filterMonth;
      if (filterYear) params.year = filterYear;
      if (filterStatus !== "All") params.status = filterStatus;
      if (search) params.search = search;

      const res = await api.get("/salary", { params });
      if (res.data?.success) {
        setSalaries(res.data.salaries || []);
      }
    } catch (err) {
      console.error("Error fetching salaries:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const params = {};
      if (filterYear) params.year = filterYear;
      if (filterMonth !== "All") params.month = filterMonth;
      const res = await api.get("/salary/stats", { params });
      if (res.data?.success && res.data.stats) {
        setStats(res.data.stats);
      }
    } catch (err) {
      console.error("Error fetching salary stats:", err);
    }
  };

  useEffect(() => {
    fetchEmployees();
  }, []);

  useEffect(() => {
    fetchSalaries();
    fetchStats();
  }, [filterMonth, filterYear, filterStatus, search]);

  // Real-time calculation in Add/Edit modal
  const liveBreakdown = calculateSalaryBreakdown(formData);
  const isDailyWage = (formData.salary_type || "monthly") === "daily";
  const dailyRate = liveBreakdown.dailyRate;
  const hourlyRate = liveBreakdown.hourlyRate;
  const calculatedStandardOtPay = liveBreakdown.stdOtPay;
  const calculatedSundayOtPay = liveBreakdown.sunPay;

  const updateSalaryFields = (patch) => {
    setFormData((prev) => {
      const next = { ...prev, ...patch };
      const calc = calculateSalaryBreakdown(next);
      return {
        ...next,
        basic_salary: calc.normalBasic,
        standard_ot_pay: calc.stdOtPay,
        sunday_pay: calc.sunPay,
        overtime_pay: calc.totalOt,
      };
    });
  };

  const calculatedGross =
    (parseFloat(formData.basic_salary) || 0) +
    (parseFloat(formData.allowances) || 0) +
    (parseFloat(formData.overtime_pay) || 0) +
    (parseFloat(formData.bonus) || 0);

  const calculatedNet =
    calculatedGross -
    ((parseFloat(formData.deductions) || 0) + (parseFloat(formData.cpf_employee) || 0));

  const fetchDailyOvertimeSync = async (empId, month, year, autoApply = true) => {
    if (!empId) return;
    setLoadingDailyOt(true);
    try {
      const res = await api.get(`/attendance/employee/${empId}/monthly-overtime`, {
        params: { month, year },
      });
      if (res.data?.success) {
        setDailyOtData(res.data);
        if (autoApply) {
          const ot15 = res.data.total_standard_ot_hours || 0;
          const ot20 = res.data.total_sunday_ot_hours || 0;
          const sunDays = res.data.sunday_days_worked || 0;
          const wDays = res.data.working_days_in_month ?? getWorkingDaysInMonth(month, year);
          setFormData((prev) => {
            const stype = prev.salary_type || "monthly";
            const dWorked =
              stype === "daily"
                ? (res.data.days_worked ?? wDays)
                : (res.data.days_worked_monthly ?? res.data.days_worked ?? wDays);
            const next = {
              ...prev,
              working_days: wDays,
              days_worked: dWorked,
              sunday_days: sunDays,
              ot_hours_15: ot15,
              sunday_hours_20: ot20,
            };
            const calc = calculateSalaryBreakdown(next);
            return {
              ...next,
              basic_salary: calc.normalBasic,
              standard_ot_pay: calc.stdOtPay,
              sunday_pay: calc.sunPay,
              overtime_pay: (ot15 > 0 || ot20 > 0 || sunDays > 0) ? calc.totalOt : 0,
            };
          });
        }
      }
    } catch (err) {
      console.error("Error fetching daily overtime sync:", err);
    } finally {
      setLoadingDailyOt(false);
    }
  };

  const handleEmployeeChange = (empId) => {
    const selectedEmp = employees.find((e) => String(e.id) === String(empId));
    const newRate =
      selectedEmp?.basic_salary || selectedEmp?.salary || formData.base_rate;
    updateSalaryFields({
      employee_id: empId,
      base_rate: newRate || formData.base_rate,
    });
    fetchDailyOvertimeSync(empId, formData.month, formData.year, true);
  };

  const handleMonthChange = (month) => {
    const wDays = getWorkingDaysInMonth(month, formData.year);
    updateSalaryFields({ month, working_days: wDays, days_worked: wDays });
    if (formData.employee_id) {
      fetchDailyOvertimeSync(formData.employee_id, month, formData.year, true);
    }
  };

  const handleYearChange = (year) => {
    const wDays = getWorkingDaysInMonth(formData.month, year);
    updateSalaryFields({ year, working_days: wDays, days_worked: wDays });
    if (formData.employee_id) {
      fetchDailyOvertimeSync(formData.employee_id, formData.month, year, true);
    }
  };

  const handleSalaryTypeChange = (newType) => {
    const wDays = parseFloat(formData.working_days) || getWorkingDaysInMonth(formData.month, formData.year);
    const syncedDays = dailyOtData
      ? (newType === "daily"
          ? (dailyOtData.days_worked ?? wDays)
          : (dailyOtData.days_worked_monthly ?? dailyOtData.days_worked ?? wDays))
      : (parseFloat(formData.days_worked) || wDays);
    updateSalaryFields({
      salary_type: newType,
      working_days: wDays,
      days_worked: syncedDays,
    });
  };

  const applyDailyOtToForm = () => {
    if (!dailyOtData) return;
    const ot15 = dailyOtData.total_standard_ot_hours || 0;
    const ot20 = dailyOtData.total_sunday_ot_hours || 0;
    const sunDays = dailyOtData.sunday_days_worked || 0;
    const wDays = dailyOtData.working_days_in_month ?? getWorkingDaysInMonth(formData.month, formData.year);
    const dWorked =
      (formData.salary_type || "monthly") === "daily"
        ? (dailyOtData.days_worked ?? wDays)
        : (dailyOtData.days_worked_monthly ?? dailyOtData.days_worked ?? wDays);
    updateSalaryFields({
      working_days: wDays,
      days_worked: dWorked,
      sunday_days: sunDays,
      ot_hours_15: ot15,
      sunday_hours_20: ot20,
    });
    setShowDailyOtModal(false);
  };

  const handleOpenAddModal = () => {
    setEditingSalary(null);
    const empId = employees.length > 0 ? employees[0].id : "";
    const m = MONTHS[new Date().getMonth()];
    const y = new Date().getFullYear();
    const wDays = getWorkingDaysInMonth(m, y);
    const selectedEmp = employees.find((e) => e.id === empId);
    const defaultRate = selectedEmp?.basic_salary || selectedEmp?.salary || 0;

    setFormData({
      ...initialForm,
      employee_id: empId,
      month: m,
      year: y,
      salary_type: "monthly",
      base_rate: defaultRate,
      working_days: wDays,
      days_worked: wDays,
      basic_salary: defaultRate,
    });
    setDailyOtData(null);
    setShowAddEditModal(true);

    if (empId) {
      fetchDailyOvertimeSync(empId, m, y, true);
    }
  };

  const handleOpenEditModal = (sal) => {
    setEditingSalary(sal);
    const wDays = sal.working_days > 0 ? sal.working_days : getWorkingDaysInMonth(sal.month, sal.year);
    const dWorked = sal.days_worked > 0 || sal.salary_type === "daily" ? sal.days_worked : wDays;
    setFormData({
      employee_id: sal.employee_id,
      month: sal.month,
      year: sal.year,
      salary_type: sal.salary_type || "monthly",
      base_rate: sal.base_rate ?? sal.basic_salary ?? 0,
      working_days: wDays,
      days_worked: dWorked,
      sunday_days: sal.sunday_days || 0,
      basic_salary: sal.basic_salary,
      allowances: sal.allowances,
      overtime_pay: sal.overtime_pay,
      standard_ot_pay: sal.standard_ot_pay || 0,
      sunday_pay: sal.sunday_pay || 0,
      ot_hours_15: sal.ot_hours_15 || 0,
      sunday_hours_20: sal.sunday_hours_20 || 0,
      bonus: sal.bonus,
      deductions: sal.deductions,
      cpf_employee: sal.cpf_employee,
      cpf_employer: sal.cpf_employer,
      payment_method: sal.payment_method || "Bank Transfer",
      payment_status: sal.payment_status || "Pending",
      payment_date: sal.payment_date || "",
      notes: sal.notes || "",
    });
    setDailyOtData(null);
    setShowAddEditModal(true);

    if (sal.employee_id) {
      fetchDailyOvertimeSync(sal.employee_id, sal.month, sal.year, false);
    }
  };

  const handleSaveSalary = async (e) => {
    e.preventDefault();
    try {
      if (editingSalary) {
        await api.put(`/salary/${editingSalary.id}`, formData);
      } else {
        await api.post("/salary", formData);
      }
      setShowAddEditModal(false);
      fetchSalaries();
      fetchStats();
    } catch (err) {
      alert(err.response?.data?.error || "Failed to save salary record");
    }
  };

  const handleDeleteSalary = async (id) => {
    if (!window.confirm("Are you sure you want to delete this salary record?")) return;
    try {
      await api.delete(`/salary/${id}`);
      fetchSalaries();
      fetchStats();
    } catch (err) {
      alert("Failed to delete salary record");
    }
  };

  const handleQuickStatusPaid = async (id) => {
    try {
      await api.patch(`/salary/${id}/status`, { payment_status: "Paid" });
      fetchSalaries();
      fetchStats();
    } catch (err) {
      alert("Failed to update status");
    }
  };

  const handleViewPayslip = (sal) => {
    setSelectedPayslip(sal);
    setShowPayslipModal(true);
  };

  const printPayslip = () => {
    const printContent = document.getElementById("payslip-printable-area");
    if (!printContent) return;
    const empName = (selectedPayslip?.employee_name || "Employee").replace(/\s+/g, "_");
    const periodTag = `${selectedPayslip?.month || ""}_${selectedPayslip?.year || ""}`.replace(/^_|_$/g, "");
    const docTitle = `PowerQmax_Payslip_${empName}${periodTag ? `_${periodTag}` : ""}`;
    const html = `<!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <title>${docTitle}</title>
          <style>
            ${COMPANY_STAMP_CSS}
            * {
              box-sizing: border-box;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              color-adjust: exact !important;
            }
            @page { size: A4 portrait; margin: 10mm 12mm; }
            body {
              font-family: Arial, Helvetica, sans-serif;
              padding: 6px 8px !important;
              color: #0f172a;
              background: #ffffff;
              margin: 0;
              font-size: 11px;
              line-height: 1.35;
            }
            .payslip-wrap { width: 100%; max-width: 760px; margin: 0 auto; }
            .header-table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 4px; }
            .header-left { width: 116px; vertical-align: middle; text-align: left; }
            .header-left img { width: 102px; height: auto; display: block; }
            .header-center { text-align: center; vertical-align: middle; padding: 0 6px; }
            .header-right { width: 116px; vertical-align: middle; text-align: right; }
            .header-right img { width: 62px; height: auto; display: inline-block; }
            .company-name { color: #0b2f6b !important; font-size: 13.5pt; font-weight: 800; letter-spacing: 0.3px; margin-bottom: 2px; text-transform: uppercase; }
            .company-tags { color: #0284c7 !important; font-size: 8.5pt; font-weight: 600; margin-bottom: 3px; }
            .company-info { color: #475569 !important; font-size: 8pt; line-height: 1.35; }
            .company-info strong { color: #1e293b !important; }
            .divider-container { margin: 6px 0 8px 0; width: 100%; }
            .divider-thick { height: 2.5px; background-color: #0b2f6b !important; width: 100%; }
            .divider-gap { height: 2px; }
            .divider-thin { height: 1px; background-color: #38bdf8 !important; width: 100%; }
            .title-bar {
              background: #0b2f6b !important;
              color: #ffffff !important;
              text-align: center;
              padding: 7px 12px;
              font-weight: 800;
              font-size: 12.5px;
              letter-spacing: 1px;
              text-transform: uppercase;
              border-radius: 3px;
              margin-bottom: 12px;
            }
            .title-bar span { color: #bae6fd !important; font-weight: 600; font-size: 11px; margin-left: 8px; }
            .grid-meta { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; font-size: 11px; }
            .meta-box {
              background: #f8fafd !important;
              border: 1px solid #9db4d4;
              border-radius: 4px;
              overflow: hidden;
              padding: 0 !important;
            }
            .meta-hdr {
              background: #e8f0fc !important;
              color: #0b2f6b !important;
              font-weight: 800;
              font-size: 10px;
              letter-spacing: 0.5px;
              text-transform: uppercase;
              padding: 5px 10px;
              border-bottom: 1px solid #9db4d4;
            }
            .meta-body { padding: 8px 10px; }
            .meta-row { display: flex; justify-content: space-between; gap: 8px; padding: 2.5px 0; border-bottom: 1px dashed #e2e8f0; }
            .meta-row:last-child { border-bottom: none; }
            .meta-lbl { font-weight: 700; color: #334155; white-space: nowrap; }
            .meta-val { color: #0f172a; text-align: right; font-weight: 500; }
            .status-pill {
              display: inline-block;
              padding: 1px 7px;
              border-radius: 999px;
              font-size: 10px;
              font-weight: 700;
            }
            .table-sec { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11.5px; }
            .table-sec th, .table-sec td { border: 1px solid #9db4d4; padding: 7px 10px; }
            .table-sec thead th {
              background: #0b2f6b !important;
              color: #ffffff !important;
              font-weight: 700;
              border-color: #1e3a6e;
              font-size: 11px;
            }
            .table-sec tbody tr:nth-child(even) td { background: #f8fafd !important; }
            .table-sec tr.subtotal-row td {
              background: #dbe7f8 !important;
              color: #0b2f6b !important;
              font-weight: 800;
            }
            .col-earn { color: #065f46 !important; font-weight: 600; }
            .col-ded { color: #b91c1c !important; font-weight: 600; }
            .net-box {
              background: #0b2f6b !important;
              border: 2px solid #0284c7;
              border-radius: 6px;
              padding: 12px 18px;
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 12px;
            }
            .net-label { font-size: 12.5px; font-weight: 800; color: #ffffff !important; text-transform: uppercase; letter-spacing: 0.6px; }
            .net-sub { font-size: 10px; color: #bae6fd !important; margin-top: 2px; }
            .net-amount { font-size: 22px; font-weight: 800; color: #fde047 !important; }
            .cpf-note {
              font-size: 10.5px;
              color: #0b2f6b !important;
              background: #f0f9ff !important;
              border: 1px solid #bae6fd;
              border-left: 3.5px solid #0284c7;
              padding: 7px 10px;
              border-radius: 3px;
              margin-bottom: 14px;
            }
            .footer-sig {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 24px;
              margin-top: 18px;
              page-break-inside: avoid;
            }
            .sig-card {
              border: 1px solid #cbd5e1;
              background: #fbfdff !important;
              border-radius: 4px;
              padding: 8px 12px;
              text-align: center;
              font-size: 10.5px;
              color: #334155;
            }
            .sig-card strong { color: #0b2f6b !important; display: block; margin-bottom: 4px; }
            .sig-space-box {
              height: 62px;
              display: flex;
              align-items: flex-end;
              justify-content: center;
              border-bottom: 1px solid #64748b;
              margin-bottom: 5px;
              padding-bottom: 3px;
            }
            .sig-space-box img { width: 58px; height: 58px; object-fit: contain; mix-blend-mode: multiply; }
            .doc-foot {
              display: flex;
              justify-content: space-between;
              margin-top: 12px;
              padding-top: 5px;
              border-top: 1px solid #cbd5e1;
              font-size: 9px;
              color: #64748b;
            }
          </style>
        </head>
        <body>
          ${printContent.innerHTML}
          ${DOC_PRINT_SCRIPT}
        </body>
      </html>`;
    printDocumentHtml(html, docTitle);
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
      marginBottom: "24px",
      flexWrap: "wrap",
      gap: "16px",
    },
    title: {
      fontSize: "26px",
      fontWeight: "700",
      color: "#ffffff",
      display: "flex",
      alignItems: "center",
      gap: "12px",
    },
    btnPrimary: {
      backgroundColor: "#2563eb",
      color: "#ffffff",
      padding: "10px 20px",
      borderRadius: "8px",
      border: "none",
      fontWeight: "600",
      fontSize: "14px",
      display: "flex",
      alignItems: "center",
      gap: "8px",
      cursor: "pointer",
      boxShadow: "0 4px 12px rgba(37,99,235,0.3)",
      transition: "background 0.2s",
    },
    statsGrid: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
      gap: "18px",
      marginBottom: "24px",
    },
    statCard: {
      backgroundColor: "#1e293b",
      borderRadius: "12px",
      padding: "20px",
      border: "1px solid #334155",
      display: "flex",
      alignItems: "center",
      gap: "16px",
    },
    statIconBox: {
      width: "48px",
      height: "48px",
      borderRadius: "10px",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      fontSize: "22px",
    },
    statValue: {
      fontSize: "22px",
      fontWeight: "700",
      color: "#ffffff",
      marginTop: "4px",
    },
    statLabel: {
      fontSize: "13px",
      color: "#94a3b8",
      fontWeight: "500",
    },
    filterBar: {
      backgroundColor: "#1e293b",
      padding: "16px 20px",
      borderRadius: "12px",
      border: "1px solid #334155",
      display: "flex",
      flexWrap: "wrap",
      gap: "14px",
      alignItems: "center",
      marginBottom: "20px",
    },
    input: {
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      borderRadius: "8px",
      padding: "8px 12px",
      color: "#ffffff",
      fontSize: "14px",
      outline: "none",
      boxSizing: "border-box",
      maxWidth: "100%",
    },
    select: {
      backgroundColor: "#0f172a",
      border: "1px solid #334155",
      borderRadius: "8px",
      padding: "8px 12px",
      color: "#ffffff",
      fontSize: "14px",
      outline: "none",
      cursor: "pointer",
      boxSizing: "border-box",
      maxWidth: "100%",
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
      padding: "12px 16px",
      fontWeight: "600",
      textTransform: "uppercase",
      fontSize: "11px",
      letterSpacing: "0.5px",
      borderBottom: "1px solid #334155",
    },
    td: {
      padding: "14px 16px",
      borderBottom: "1px solid #334155",
      color: "#e2e8f0",
    },
    badge: (status) => ({
      padding: "4px 10px",
      borderRadius: "20px",
      fontSize: "12px",
      fontWeight: "600",
      display: "inline-block",
      backgroundColor:
        status === "Paid"
          ? "rgba(16,185,129,0.15)"
          : status === "Processing"
          ? "rgba(245,158,11,0.15)"
          : "rgba(239,68,68,0.15)",
      color:
        status === "Paid"
          ? "#10b981"
          : status === "Processing"
          ? "#f59e0b"
          : "#ef4444",
      border: `1px solid ${
        status === "Paid"
          ? "rgba(16,185,129,0.3)"
          : status === "Processing"
          ? "rgba(245,158,11,0.3)"
          : "rgba(239,68,68,0.3)"
      }`,
    }),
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
      maxWidth: "750px",
      maxHeight: "90vh",
      overflowY: "auto",
      padding: "26px",
      boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
    },
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.headerRow}>
        <div>
          <h1 style={styles.title}>
            <FaMoneyCheckAlt color="#3b82f6" /> Salary & Payroll Management
          </h1>
          <p style={{ color: "#94a3b8", fontSize: "14px", marginTop: "4px" }}>
            Manage employee monthly salaries, allowances, CPF, and payslips in Singapore Dollar (SGD $)
          </p>
        </div>
        <div style={{ display: "flex", gap: "12px" }}>
          <button
            onClick={() => {
              fetchSalaries();
              fetchStats();
            }}
            style={{
              ...styles.btnPrimary,
              backgroundColor: "#334155",
            }}
            title="Refresh"
          >
            <FaSyncAlt />
          </button>
          <button style={styles.btnPrimary} onClick={handleOpenAddModal}>
            <FaPlus /> Add Salary Record
          </button>
        </div>
      </div>

      {/* Overview Statistics Cards */}
      <div style={styles.statsGrid}>
        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(59,130,246,0.15)", color: "#3b82f6" }}>
            SGD
          </div>
          <div>
            <div style={styles.statLabel}>Total Net Payroll</div>
            <div style={styles.statValue}>{formatSGD(stats.total_payroll)}</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(16,185,129,0.15)", color: "#10b981" }}>
            <FaCheckCircle />
          </div>
          <div>
            <div style={styles.statLabel}>Paid Amount</div>
            <div style={styles.statValue}>{formatSGD(stats.total_paid)}</div>
            <div style={{ fontSize: "12px", color: "#10b981" }}>{stats.paid_count} records paid</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(239,68,68,0.15)", color: "#ef4444" }}>
            <FaClock />
          </div>
          <div>
            <div style={styles.statLabel}>Pending Payouts</div>
            <div style={styles.statValue}>{formatSGD(stats.total_pending)}</div>
            <div style={{ fontSize: "12px", color: "#ef4444" }}>{stats.pending_count} pending</div>
          </div>
        </div>

        <div style={styles.statCard}>
          <div style={{ ...styles.statIconBox, backgroundColor: "rgba(168,85,247,0.15)", color: "#a855f7" }}>
            <FaFileInvoiceDollar />
          </div>
          <div>
            <div style={styles.statLabel}>Total Records</div>
            <div style={styles.statValue}>{stats.total_records}</div>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>Total Deductions: {formatSGD(stats.total_deductions)}</div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div style={styles.filterBar}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1, minWidth: "220px" }}>
          <FaSearch color="#64748b" />
          <input
            type="text"
            placeholder="Search employee name or ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ ...styles.input, width: "100%" }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <FaCalendarAlt color="#64748b" />
          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            style={styles.select}
          >
            <option value="All">All Months</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <select
            value={filterYear}
            onChange={(e) => setFilterYear(Number(e.target.value))}
            style={styles.select}
          >
            {[2024, 2025, 2026, 2027, 2028].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <FaFilter color="#64748b" />
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            style={styles.select}
          >
            <option value="All">All Statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Salary Records Table */}
      <div style={styles.tableContainer}>
        <table style={styles.table}>
          <thead>
            <tr>
              <th style={styles.th}>Employee</th>
              <th style={styles.th}>Period &amp; Type</th>
              <th style={styles.th}>Basic ($)</th>
              <th style={styles.th}>Allowances &amp; OT ($)</th>
              <th style={styles.th}>Gross ($)</th>
              <th style={styles.th}>Deductions &amp; CPF ($)</th>
              <th style={styles.th}>Net Salary ($)</th>
              <th style={styles.th}>Status</th>
              <th style={{ ...styles.th, textAlign: "center" }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="9" style={{ ...styles.td, textAlign: "center", padding: "40px" }}>
                  Loading salary records...
                </td>
              </tr>
            ) : salaries.length === 0 ? (
              <tr>
                <td colSpan="9" style={{ ...styles.td, textAlign: "center", padding: "40px", color: "#64748b" }}>
                  No salary records found for the selected filter.
                </td>
              </tr>
            ) : (
              salaries.map((sal) => {
                const isDailyRow = (sal.salary_type || "monthly") === "daily";
                return (
                <tr key={sal.id} style={{ transition: "background 0.2s" }}>
                  <td style={styles.td}>
                    <div style={{ fontWeight: "600", color: "#ffffff" }}>{sal.employee_name || "Employee"}</div>
                    <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                      ID: {sal.employee_code || "—"} | {sal.designation || sal.department || "Staff"}
                    </div>
                  </td>
                  <td style={styles.td}>
                    <div>{sal.month} {sal.year}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", marginTop: "4px", flexWrap: "wrap" }}>
                      <span
                        style={{
                          fontSize: "10px",
                          fontWeight: "600",
                          padding: "2px 7px",
                          borderRadius: "10px",
                          backgroundColor: isDailyRow ? "rgba(245, 158, 11, 0.16)" : "rgba(59, 130, 246, 0.16)",
                          color: isDailyRow ? "#fbbf24" : "#60a5fa",
                          border: `1px solid ${isDailyRow ? "rgba(245, 158, 11, 0.35)" : "rgba(59, 130, 246, 0.35)"}`,
                        }}
                      >
                        {isDailyRow ? "Daily Wages" : "Monthly"}
                      </span>
                      {(sal.days_worked > 0 || sal.sunday_days > 0) && (
                        <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                          {isDailyRow
                            ? `${sal.days_worked || 0}d${sal.sunday_days > 0 ? ` + ${sal.sunday_days} Sun` : ""}`
                            : `${sal.days_worked || 0}${sal.working_days > 0 ? `/${sal.working_days}` : ""}d`}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={styles.td}>{formatSGD(sal.basic_salary)}</td>
                  <td style={styles.td}>{formatSGD((sal.allowances || 0) + (sal.overtime_pay || 0) + (sal.bonus || 0))}</td>
                  <td style={styles.td}>{formatSGD(sal.gross_salary)}</td>
                  <td style={{ ...styles.td, color: "#f87171" }}>
                    -{formatSGD((sal.deductions || 0) + (sal.cpf_employee || 0))}
                  </td>
                  <td style={{ ...styles.td, fontWeight: "700", color: "#60a5fa", fontSize: "14px" }}>
                    {formatSGD(sal.net_salary)}
                  </td>
                  <td style={styles.td}>
                    <span style={styles.badge(sal.payment_status)}>{sal.payment_status}</span>
                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                      {sal.payment_method}
                    </div>
                  </td>
                  <td style={{ ...styles.td, textAlign: "center" }}>
                    <ActionGroup align="center">
                      <ActionBtn
                        variant="print"
                        onClick={() => handleViewPayslip(sal)}
                        title="View & Print Payslip"
                      >
                        <Printer size={15} />
                      </ActionBtn>

                      {sal.payment_status !== "Paid" && (
                        <ActionBtn
                          variant="approve"
                          onClick={() => handleQuickStatusPaid(sal.id)}
                          title="Mark as Paid"
                        >
                          <CheckCircle size={15} />
                        </ActionBtn>
                      )}

                      <ActionBtn
                        variant="edit"
                        onClick={() => handleOpenEditModal(sal)}
                        title="Edit Record"
                      >
                        <Pencil size={15} />
                      </ActionBtn>

                      <ActionBtn
                        variant="delete"
                        onClick={() => handleDeleteSalary(sal.id)}
                        title="Delete Record"
                      >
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

      {/* Add / Edit Salary Modal */}
      {showAddEditModal && (
        <div style={styles.modalOverlay}>
          <div style={styles.modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ fontSize: "18px", fontWeight: "700", color: "#ffffff", margin: 0 }}>
                {editingSalary ? "Edit Salary Record" : "Add Salary Record"}
              </h2>
              <button
                onClick={() => setShowAddEditModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <form onSubmit={handleSaveSalary}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: "16px", marginBottom: "16px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                    Select Employee *
                  </label>
                  <select
                    value={formData.employee_id}
                    onChange={(e) => handleEmployeeChange(e.target.value)}
                    required
                    style={{ ...styles.select, width: "100%" }}
                  >
                    <option value="">-- Choose Employee --</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.full_name || emp.name} ({emp.employee_id || `#${emp.id}`})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: "10px" }}>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                      Month *
                    </label>
                    <select
                      value={formData.month}
                      onChange={(e) => handleMonthChange(e.target.value)}
                      style={{ ...styles.select, width: "100%" }}
                    >
                      {MONTHS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                      Year *
                    </label>
                    <input
                      type="number"
                      value={formData.year}
                      onChange={(e) => handleYearChange(Number(e.target.value))}
                      style={{ ...styles.input, width: "100%" }}
                      required
                    />
                  </div>
                </div>
              </div>

              {/* Wage Basis Selector (Monthly Salary vs Daily Wages) */}
              <div style={{ background: "#0f172a", borderRadius: "10px", padding: "14px 16px", marginBottom: "16px", border: "1px solid #334155" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "8px", fontWeight: "600" }}>
                  Salary Structure *
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: "10px" }}>
                  <button
                    type="button"
                    onClick={() => handleSalaryTypeChange("monthly")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: !isDailyWage ? "2px solid #3b82f6" : "1px solid #334155",
                      background: !isDailyWage ? "rgba(37, 99, 235, 0.16)" : "#1e293b",
                      color: !isDailyWage ? "#ffffff" : "#94a3b8",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontSize: "13px", fontWeight: "700" }}>Monthly Salary</div>
                    <div style={{ fontSize: "11px", color: !isDailyWage ? "#93c5fd" : "#64748b", marginTop: "2px" }}>
                      Pay based on Days Worked (not hours) • OT in Hours (1.5x / 2x)
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSalaryTypeChange("daily")}
                    style={{
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: isDailyWage ? "2px solid #f59e0b" : "1px solid #334155",
                      background: isDailyWage ? "rgba(245, 158, 11, 0.16)" : "#1e293b",
                      color: isDailyWage ? "#ffffff" : "#94a3b8",
                      textAlign: "left",
                      cursor: "pointer",
                    }}
                  >
                    <div style={{ fontSize: "13px", fontWeight: "700" }}>Daily Wages</div>
                    <div style={{ fontSize: "11px", color: isDailyWage ? "#fde68a" : "#64748b", marginTop: "2px" }}>
                      8am–5pm Normal (1x) • After 5pm (1.5x) • Sunday Work (2x)
                    </div>
                  </button>
                </div>
              </div>

              {/* Earnings Section */}
              <div style={{ background: "#0f172a", borderRadius: "10px", padding: "16px", marginBottom: "16px" }}>
                <h3 style={{ fontSize: "14px", fontWeight: "600", color: isDailyWage ? "#fbbf24" : "#60a5fa", marginBottom: "12px" }}>
                  {isDailyWage ? "Daily Wages & Earnings (SGD $)" : "Monthly Earnings (SGD $)"}
                </h3>

                {/* Rate & Day-Based Attendance Fields */}
                <div style={{ display: "grid", gridTemplateColumns: isDailyWage ? "1fr 1fr" : "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px", marginBottom: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {isDailyWage ? "Daily Wage Rate ($/day, 8am–5pm) *" : "Monthly Base Salary ($/mo) *"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={formData.base_rate}
                      onChange={(e) => updateSalaryFields({ base_rate: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                      required
                    />
                    <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>
                      {isDailyWage
                        ? `Hourly Rate: ${formatSGD(hourlyRate)}/hr (Daily ÷ 8h)`
                        : `Daily Equiv: ${formatSGD(dailyRate)}/day | OT Base: ${formatSGD(hourlyRate)}/hr`}
                    </div>
                  </div>

                  {!isDailyWage && (
                    <div>
                      <label style={{ fontSize: "12px", color: "#94a3b8" }}>Working Days in Month</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        value={formData.working_days}
                        onChange={(e) => updateSalaryFields({ working_days: e.target.value })}
                        style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                      />
                      <div style={{ fontSize: "11px", color: "#64748b", marginTop: "3px" }}>
                        Mon–Sat excluding Govt Holidays
                      </div>
                    </div>
                  )}

                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {isDailyWage ? "Normal Days Worked (8am–5pm)" : "Days Worked (Day-Based)"}
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={formData.days_worked}
                      onChange={(e) => updateSalaryFields({ days_worked: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                    <div style={{ fontSize: "11px", color: "#34d399", marginTop: "3px" }}>
                      {isDailyWage
                        ? `${formData.days_worked || 0}d × ${formatSGD(dailyRate)} = ${formatSGD(liveBreakdown.normalBasic)}`
                        : `Calculated by days (not hours): ${formatSGD(liveBreakdown.normalBasic)}`}
                    </div>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {isDailyWage ? "Normal Pay (8–5) ($)" : "Earned Basic Salary ($) *"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.basic_salary}
                      onChange={(e) => setFormData({ ...formData, basic_salary: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                      required
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>Allowances ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.allowances}
                      onChange={(e) => setFormData({ ...formData, allowances: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>
                      {isDailyWage ? "OT & Sunday Pay ($)" : "Overtime Pay ($)"}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.overtime_pay}
                      onChange={(e) => setFormData({ ...formData, overtime_pay: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>Bonus ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.bonus}
                      onChange={(e) => setFormData({ ...formData, bonus: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                  </div>
                </div>

                {/* Overtime & Sunday Calculator Banner */}
                <div style={{ marginTop: "14px", padding: "14px", background: isDailyWage ? "rgba(245, 158, 11, 0.08)" : "rgba(59, 130, 246, 0.08)", border: `1px dashed ${isDailyWage ? "rgba(245, 158, 11, 0.4)" : "rgba(59, 130, 246, 0.35)"}`, borderRadius: "10px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px", flexWrap: "wrap", gap: "8px" }}>
                    <div>
                      <span style={{ fontSize: "13px", fontWeight: "600", color: isDailyWage ? "#fbbf24" : "#60a5fa" }}>
                        {isDailyWage
                          ? "⏱️ Daily Wage OT & Sunday Calculator (After 5 PM: 1.5x | Sunday: 2.0x)"
                          : "⏱️ Monthly Overtime Calculator (Hours-Based: 1.5x After 5 PM | 2.0x Sunday)"}
                      </span>
                      <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                        Hourly OT Base: <strong>${hourlyRate.toFixed(2)}/hr</strong> | After 5 PM: <strong>1.5x</strong> (${(hourlyRate * 1.5).toFixed(2)}/hr) | Sunday: <strong>2.0x</strong> (${(hourlyRate * 2.0).toFixed(2)}/hr{isDailyWage ? ` or ${formatSGD(dailyRate * 2)}/day` : ""})
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        onClick={() => fetchDailyOvertimeSync(formData.employee_id, formData.month, formData.year, true)}
                        disabled={loadingDailyOt || !formData.employee_id}
                        style={{
                          background: "#1e293b",
                          border: "1px solid #475569",
                          color: "#cbd5e1",
                          borderRadius: "6px",
                          padding: "5px 10px",
                          fontSize: "11px",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                        }}
                        title="Re-sync attendance days & overtime from Attendance module"
                      >
                        <FaSyncAlt className={loadingDailyOt ? "animate-spin" : ""} size={10} />
                        {loadingDailyOt ? "Syncing..." : "Sync Attendance"}
                      </button>

                      {dailyOtData && dailyOtData.record_count > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowDailyOtModal(true)}
                          style={{
                            background: "rgba(16, 185, 129, 0.2)",
                            border: "1px solid rgba(16, 185, 129, 0.4)",
                            color: "#34d399",
                            borderRadius: "6px",
                            padding: "5px 10px",
                            fontSize: "11px",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            fontWeight: "600",
                          }}
                        >
                          📋 Daily Breakdown ({dailyOtData.record_count} days)
                        </button>
                      )}
                    </div>
                  </div>

                  {dailyOtData ? (
                    <div style={{ background: "rgba(16, 185, 129, 0.08)", border: "1px solid rgba(16, 185, 129, 0.25)", borderRadius: "6px", padding: "8px 12px", marginBottom: "12px", fontSize: "12px", color: "#6ee7b7" }}>
                      ⚡ <strong>Attendance Summary ({formData.month} {formData.year}):</strong>{" "}
                      {dailyOtData.days_worked ?? 0}/{dailyOtData.working_days_in_month ?? 0} working days present
                      {dailyOtData.absent_days > 0 ? `, ${dailyOtData.absent_days} absent` : ""}
                      {dailyOtData.leave_days > 0 ? `, ${dailyOtData.leave_days} leave` : ""}
                      {dailyOtData.half_days > 0 ? `, ${dailyOtData.half_days} half-day` : ""}
                      {" · "}
                      {dailyOtData.total_standard_ot_hours || 0} hrs OT (1.5x)
                      {dailyOtData.total_sunday_ot_hours > 0 ? `, ${dailyOtData.total_sunday_ot_hours} hrs Sunday OT (2x)` : ""}
                    </div>
                  ) : null}

                  {dailyOtData?.holidays_excluded?.length > 0 && (
                    <div style={{ fontSize: "11px", color: "#c084fc", marginBottom: "10px" }}>
                      🏖️ Govt Holidays Excluded: {dailyOtData.holidays_excluded.map((h) => `${h.name} (${h.date})`).join(", ")}
                    </div>
                  )}

                  <div style={{ display: "grid", gridTemplateColumns: isDailyWage ? "1fr 1fr 1fr" : "1fr 1fr", gap: "12px" }}>
                    <div>
                      <label style={{ fontSize: "11px", color: "#cbd5e1" }}>After 5 PM OT Hours (1.5x)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        placeholder="0 hrs"
                        value={formData.ot_hours_15 || ""}
                        onChange={(e) => updateSalaryFields({ ot_hours_15: e.target.value })}
                        style={{ ...styles.input, width: "100%", marginTop: "4px", fontSize: "12px", padding: "6px 10px" }}
                      />
                      <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                        Pay: {formatSGD(calculatedStandardOtPay)} (1.5x)
                      </div>
                    </div>

                    {isDailyWage && (
                      <div>
                        <label style={{ fontSize: "11px", color: "#fde68a" }}>Sunday Days Worked (8–5, 2.0x)</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          placeholder="0 days"
                          value={formData.sunday_days || ""}
                          onChange={(e) => updateSalaryFields({ sunday_days: e.target.value })}
                          style={{ ...styles.input, width: "100%", marginTop: "4px", fontSize: "12px", padding: "6px 10px" }}
                        />
                        <div style={{ fontSize: "11px", color: "#fbbf24", marginTop: "2px" }}>
                          {formData.sunday_days || 0}d × {formatSGD(dailyRate)} × 2 = {formatSGD((parseFloat(formData.sunday_days) || 0) * dailyRate * 2)}
                        </div>
                      </div>
                    )}

                    <div>
                      <label style={{ fontSize: "11px", color: "#cbd5e1" }}>
                        {isDailyWage ? "Sunday Extra Hours (2.0x)" : "Sunday OT Hours (2.0x)"}
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        placeholder="0 hrs"
                        value={formData.sunday_hours_20 || ""}
                        onChange={(e) => updateSalaryFields({ sunday_hours_20: e.target.value })}
                        style={{ ...styles.input, width: "100%", marginTop: "4px", fontSize: "12px", padding: "6px 10px" }}
                      />
                      <div style={{ fontSize: "11px", color: "#fbbf24", marginTop: "2px" }}>
                        {isDailyWage
                          ? `Total Sunday 2.0x Pay: ${formatSGD(calculatedSundayOtPay)}`
                          : `Pay: ${formatSGD(calculatedSundayOtPay)} (2.0x)`}
                      </div>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: "10px", fontSize: "13px", color: "#94a3b8", textAlign: "right" }}>
                  Gross Earnings: <strong style={{ color: "#ffffff" }}>{formatSGD(calculatedGross)}</strong>
                </div>
              </div>

              {/* Deductions Section */}
              <div style={{ background: "#0f172a", borderRadius: "10px", padding: "16px", marginBottom: "16px" }}>
                <h3 style={{ fontSize: "14px", fontWeight: "600", color: "#f87171", marginBottom: "12px" }}>
                  Deductions & Contributions (SGD $)
                </h3>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: "12px" }}>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>Other Deductions ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.deductions}
                      onChange={(e) => setFormData({ ...formData, deductions: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>Employee CPF ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.cpf_employee}
                      onChange={(e) => setFormData({ ...formData, cpf_employee: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: "12px", color: "#94a3b8" }}>Employer CPF ($) [Info]</label>
                    <input
                      type="number"
                      step="0.01"
                      value={formData.cpf_employer}
                      onChange={(e) => setFormData({ ...formData, cpf_employer: e.target.value })}
                      style={{ ...styles.input, width: "100%", marginTop: "4px" }}
                    />
                  </div>
                </div>
                <div style={{ marginTop: "12px", padding: "10px", background: "rgba(59,130,246,0.1)", borderRadius: "6px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: "14px", fontWeight: "600", color: "#93c5fd" }}>Calculated Net Salary:</span>
                  <span style={{ fontSize: "18px", fontWeight: "800", color: "#60a5fa" }}>{formatSGD(calculatedNet)}</span>
                </div>
              </div>

              {/* Payment Details */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 190px), 1fr))", gap: "14px", marginBottom: "16px" }}>
                <div>
                  <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                    Payment Method
                  </label>
                  <select
                    value={formData.payment_method}
                    onChange={(e) => setFormData({ ...formData, payment_method: e.target.value })}
                    style={{ ...styles.select, width: "100%" }}
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                    Payment Status
                  </label>
                  <select
                    value={formData.payment_status}
                    onChange={(e) => setFormData({ ...formData, payment_status: e.target.value })}
                    style={{ ...styles.select, width: "100%" }}
                  >
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>
                    Payment Date
                  </label>
                  <input
                    type="date"
                    value={formData.payment_date}
                    onChange={(e) => setFormData({ ...formData, payment_date: e.target.value })}
                    style={{ ...styles.input, width: "100%" }}
                  />
                </div>
              </div>

              <div style={{ marginBottom: "20px" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#94a3b8", marginBottom: "6px" }}>Notes / Remarks</label>
                <input
                  type="text"
                  placeholder="Optional notes or reference numbers"
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  style={{ ...styles.input, width: "100%" }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "12px" }}>
                <button
                  type="button"
                  onClick={() => setShowAddEditModal(false)}
                  style={{
                    backgroundColor: "#334155",
                    color: "#ffffff",
                    padding: "10px 18px",
                    borderRadius: "8px",
                    border: "none",
                    cursor: "pointer",
                    fontSize: "14px",
                  }}
                >
                  Cancel
                </button>
                <button type="submit" style={styles.btnPrimary}>
                  {editingSalary ? "Update Record" : "Save Record"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Daily Overtime Breakdown Modal */}
      {showDailyOtModal && dailyOtData && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "680px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div>
                <h3 style={{ margin: 0, fontSize: "18px", color: "#ffffff", fontWeight: "700" }}>
                  Daily Overtime Log: {formData.month} {formData.year}
                </h3>
                <p style={{ margin: "4px 0 0 0", fontSize: "12px", color: "#94a3b8" }}>
                  Itemized records from daily attendance for employee #{formData.employee_id}
                </p>
              </div>
              <button
                onClick={() => setShowDailyOtModal(false)}
                style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            <div style={{ maxHeight: "380px", overflowY: "auto", marginBottom: "16px", border: "1px solid #334155", borderRadius: "8px" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                <thead>
                  <tr style={{ background: "#0f172a", borderBottom: "1px solid #334155", color: "#94a3b8" }}>
                    <th style={{ padding: "10px 14px", textAlign: "left" }}>Date</th>
                    <th style={{ padding: "10px 14px", textAlign: "left" }}>Day</th>
                    <th style={{ padding: "10px 14px", textAlign: "left" }}>Type & Multiplier</th>
                    <th style={{ padding: "10px 14px", textAlign: "right" }}>OT Hours</th>
                    <th style={{ padding: "10px 14px", textAlign: "left" }}>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyOtData.daily_records && dailyOtData.daily_records.length > 0 ? (
                    dailyOtData.daily_records.map((rec, idx) => (
                      <tr key={idx} style={{ borderBottom: "1px solid #1e293b", background: idx % 2 === 0 ? "rgba(255,255,255,0.02)" : "transparent" }}>
                        <td style={{ padding: "10px 14px", color: "#ffffff", fontWeight: "500" }}>
                          {rec.date}
                        </td>
                        <td style={{ padding: "10px 14px", color: rec.is_sunday ? "#fbbf24" : "#94a3b8" }}>
                          {rec.day_name}
                        </td>
                        <td style={{ padding: "10px 14px" }}>
                          <span
                            style={{
                              padding: "3px 8px",
                              borderRadius: "10px",
                              fontSize: "11px",
                              fontWeight: "600",
                              background: rec.is_sunday ? "rgba(245, 158, 11, 0.2)" : "rgba(59, 130, 246, 0.2)",
                              color: rec.is_sunday ? "#fbbf24" : "#60a5fa",
                              border: `1px solid ${rec.is_sunday ? "rgba(245, 158, 11, 0.4)" : "rgba(59, 130, 246, 0.4)"}`,
                            }}
                          >
                            {rec.is_sunday ? "Sunday (2.0x)" : "Standard (1.5x)"}
                          </span>
                        </td>
                        <td style={{ padding: "10px 14px", textAlign: "right", color: "#ffffff", fontWeight: "600" }}>
                          +{rec.hours} hrs
                        </td>
                        <td style={{ padding: "10px 14px", color: "#94a3b8", fontSize: "12px" }}>
                          {rec.notes || "—"}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" style={{ padding: "24px", textAlign: "center", color: "#64748b" }}>
                        No daily overtime records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Summary card */}
            <div style={{ background: "#0f172a", borderRadius: "8px", padding: "12px 16px", marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "10px" }}>
              <div style={{ fontSize: "12px", color: "#94a3b8" }}>
                Standard (1.5x): <strong style={{ color: "#60a5fa" }}>{dailyOtData.total_standard_ot_hours} hrs</strong>
                {" | "}
                Sunday (2.0x): <strong style={{ color: "#fbbf24" }}>{dailyOtData.total_sunday_ot_hours} hrs</strong>
              </div>
              <div style={{ fontSize: "13px", fontWeight: "600", color: "#34d399" }}>
                Total Estimated OT: {formatSGD(calculatedStandardOtPay + calculatedSundayOtPay)}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: "10px" }}>
              <button
                type="button"
                onClick={() => setShowDailyOtModal(false)}
                style={{ background: "#334155", color: "#fff", border: "none", padding: "8px 16px", borderRadius: "6px", cursor: "pointer", fontSize: "13px" }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={applyDailyOtToForm}
                style={{ background: "#2563eb", color: "#fff", border: "none", padding: "8px 18px", borderRadius: "6px", cursor: "pointer", fontSize: "13px", fontWeight: "600" }}
              >
                Apply to Overtime Hours
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Printable Payslip Modal */}
      {showPayslipModal && selectedPayslip && (
        <div style={styles.modalOverlay}>
          <div style={{ ...styles.modalCard, maxWidth: "780px", backgroundColor: "#ffffff", color: "#0f172a" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px", paddingBottom: "10px", borderBottom: "1px solid #e2e8f0" }}>
              <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                <button
                  onClick={printPayslip}
                  style={{
                    backgroundColor: "#0b2f6b",
                    color: "#ffffff",
                    padding: "8px 16px",
                    borderRadius: "6px",
                    border: "none",
                    fontWeight: "600",
                    fontSize: "13px",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <FaPrint /> Print / Save PDF
                </button>
              </div>
              <button
                onClick={() => setShowPayslipModal(false)}
                style={{ background: "none", border: "none", color: "#64748b", cursor: "pointer", fontSize: "18px" }}
              >
                <FaTimes />
              </button>
            </div>

            {/* Printable Content Area */}
            <style>{`
              #payslip-printable-area table tbody tr:hover,
              #payslip-printable-area table tbody tr:hover td {
                background-color: transparent !important;
              }
              #payslip-printable-area table tbody tr.subtotal-row:hover,
              #payslip-printable-area table tbody tr.subtotal-row:hover td {
                background-color: #dbe7f8 !important;
                color: #0b2f6b !important;
              }
            `}</style>
            <div id="payslip-printable-area" style={{ padding: "8px", fontFamily: "Arial, Helvetica, sans-serif", color: "#0f172a" }}>
              <div className="payslip-wrap" style={{ width: "100%", maxWidth: "760px", margin: "0 auto" }}>
                {/* PowerQMax Corporate Header */}
                <table className="header-table" style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed", marginBottom: "4px" }}>
                  <tbody>
                    <tr>
                      <td className="header-left" style={{ width: "116px", verticalAlign: "middle", textAlign: "left", border: "none", padding: 0 }}>
                        <img src={POWERQ_LOGO_BASE64} alt="PowerQ Max Logo" style={{ width: "102px", height: "auto", display: "block" }} />
                      </td>
                      <td className="header-center" style={{ textAlign: "center", verticalAlign: "middle", padding: "0 6px", border: "none" }}>
                        <div className="company-name" style={{ color: "#0b2f6b", fontSize: "18px", fontWeight: "800", letterSpacing: "0.3px", marginBottom: "2px", textTransform: "uppercase" }}>
                          POWERQ MAX ENGINEERING PTE LTD
                        </div>
                        <div className="company-tags" style={{ color: "#0284c7", fontSize: "11px", fontWeight: "600", marginBottom: "3px" }}>
                          Electrical &bull; BMS &bull; ELV &amp; Security &bull; Fire Alarm &bull; Renovation &bull; IT
                        </div>
                        <div className="company-info" style={{ color: "#475569", fontSize: "10.5px", lineHeight: 1.35 }}>
                          Company Registration No. (UEN): 202649167W
                        </div>
                        <div className="company-info" style={{ color: "#475569", fontSize: "10.5px", lineHeight: 1.35 }}>
                          10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787
                        </div>
                        <div className="company-info" style={{ color: "#475569", fontSize: "10.5px", lineHeight: 1.35 }}>
                          <strong style={{ color: "#1e293b" }}>Tel:</strong> +65 9860 4001 &nbsp;|&nbsp; <strong style={{ color: "#1e293b" }}>Email:</strong> powerqmaxengineering@gmail.com
                        </div>
                      </td>
                      <td className="header-right" style={{ width: "116px", verticalAlign: "middle", textAlign: "right", border: "none", padding: 0 }}>
                        <img src={BCA_LOGO_BASE64} alt="BCA Logo" style={{ width: "62px", height: "auto", display: "inline-block" }} />
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="divider-container" style={{ margin: "6px 0 8px 0", width: "100%" }}>
                  <div className="divider-thick" style={{ height: "2.5px", backgroundColor: "#0b2f6b", width: "100%" }} />
                  <div className="divider-gap" style={{ height: "2px" }} />
                  <div className="divider-thin" style={{ height: "1px", backgroundColor: "#38bdf8", width: "100%" }} />
                </div>

                <div className="title-bar" style={{ background: "#0b2f6b", color: "#ffffff", textAlign: "center", padding: "7px 12px", fontWeight: "800", fontSize: "13px", letterSpacing: "1px", textTransform: "uppercase", borderRadius: "3px", marginBottom: "14px" }}>
                  ITEMIZED PAY SLIP
                  <span style={{ color: "#bae6fd", fontWeight: "600", fontSize: "11px", marginLeft: "8px" }}>
                    ({selectedPayslip.month} {selectedPayslip.year})
                  </span>
                </div>

                {/* Employee & Payment Details */}
                <div className="grid-meta" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", marginBottom: "16px", fontSize: "12px" }}>
                  <div className="meta-box" style={{ background: "#f8fafd", border: "1px solid #9db4d4", borderRadius: "4px", overflow: "hidden" }}>
                    <div className="meta-hdr" style={{ background: "#e8f0fc", color: "#0b2f6b", fontWeight: "800", fontSize: "10.5px", letterSpacing: "0.5px", textTransform: "uppercase", padding: "5px 10px", borderBottom: "1px solid #9db4d4" }}>
                      Employee Information
                    </div>
                    <div className="meta-body" style={{ padding: "8px 10px" }}>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Employee Name</span>
                        <span className="meta-val" style={{ color: "#0b2f6b", fontWeight: "700" }}>{selectedPayslip.employee_name || "Employee"}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Employee ID</span>
                        <span className="meta-val" style={{ color: "#0f172a" }}>{selectedPayslip.employee_code || "—"}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Designation</span>
                        <span className="meta-val" style={{ color: "#0f172a" }}>{selectedPayslip.designation || "Staff"}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Department</span>
                        <span className="meta-val" style={{ color: "#0f172a" }}>{selectedPayslip.department || "General"}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Wage Type</span>
                        <span className="meta-val" style={{ color: "#0284c7", fontWeight: "600" }}>
                          {(selectedPayslip.salary_type || "monthly") === "daily" ? "Daily Wages (8am–5pm)" : "Monthly Salary"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="meta-box" style={{ background: "#f8fafd", border: "1px solid #9db4d4", borderRadius: "4px", overflow: "hidden" }}>
                    <div className="meta-hdr" style={{ background: "#e8f0fc", color: "#0b2f6b", fontWeight: "800", fontSize: "10.5px", letterSpacing: "0.5px", textTransform: "uppercase", padding: "5px 10px", borderBottom: "1px solid #9db4d4" }}>
                      Payment &amp; Attendance Summary
                    </div>
                    <div className="meta-body" style={{ padding: "8px 10px" }}>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Payment Period</span>
                        <span className="meta-val" style={{ color: "#0b2f6b", fontWeight: "700" }}>{selectedPayslip.month} {selectedPayslip.year}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Payment Mode</span>
                        <span className="meta-val" style={{ color: "#0f172a" }}>{selectedPayslip.payment_method}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Payment Status</span>
                        <span className="meta-val">
                          <span
                            className="status-pill"
                            style={{
                              display: "inline-block",
                              padding: "1px 8px",
                              borderRadius: "999px",
                              fontSize: "10.5px",
                              fontWeight: "700",
                              background: selectedPayslip.payment_status === "Paid" ? "#dcfce7" : "#fef3c7",
                              color: selectedPayslip.payment_status === "Paid" ? "#166534" : "#92400e",
                              border: `1px solid ${selectedPayslip.payment_status === "Paid" ? "#86efac" : "#fcd34d"}`,
                            }}
                          >
                            {selectedPayslip.payment_status}
                          </span>
                        </span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0", borderBottom: "1px dashed #e2e8f0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Payment Date</span>
                        <span className="meta-val" style={{ color: "#0f172a" }}>{selectedPayslip.payment_date || "—"}</span>
                      </div>
                      <div className="meta-row" style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}>
                        <span className="meta-lbl" style={{ fontWeight: "700", color: "#334155" }}>Days / OT</span>
                        <span className="meta-val" style={{ color: "#0f172a" }}>
                          {(selectedPayslip.salary_type || "monthly") === "daily"
                            ? `${selectedPayslip.days_worked || 0}d @ ${formatSGD(selectedPayslip.base_rate)}/d`
                            : `${selectedPayslip.working_days > 0 ? `${selectedPayslip.days_worked || 0}/${selectedPayslip.working_days} days` : "Full Month"}`}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Earnings & Deductions Tables */}
                <table className="table-sec" style={{ width: "100%", borderCollapse: "collapse", marginBottom: "16px", fontSize: "12.5px" }}>
                  <thead>
                    <tr style={{ background: "#0b2f6b", color: "#ffffff" }}>
                      <th style={{ border: "1px solid #1e3a6e", padding: "8px 12px", textAlign: "left", background: "#0b2f6b", color: "#ffffff" }}>Item Description</th>
                      <th style={{ border: "1px solid #1e3a6e", padding: "8px 12px", textAlign: "right", background: "#0b2f6b", color: "#ffffff" }}>Earnings (SGD $)</th>
                      <th style={{ border: "1px solid #1e3a6e", padding: "8px 12px", textAlign: "right", background: "#0b2f6b", color: "#ffffff" }}>Deductions (SGD $)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>
                        {(selectedPayslip.salary_type || "monthly") === "daily"
                          ? `Daily Wages — 8:00 AM – 5:00 PM (${selectedPayslip.days_worked || 0} days × ${formatSGD(selectedPayslip.base_rate)}/day)`
                          : `Basic Salary${selectedPayslip.working_days > 0 ? ` (${selectedPayslip.days_worked || 0}/${selectedPayslip.working_days} days)` : ""}`}
                      </td>
                      <td className="col-earn" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46", fontWeight: "600" }}>{formatSGD(selectedPayslip.basic_salary)}</td>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                    </tr>
                    {selectedPayslip.allowances > 0 && (
                      <tr>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>Allowances (Transport/Meal)</td>
                        <td className="col-earn" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46", fontWeight: "600" }}>{formatSGD(selectedPayslip.allowances)}</td>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                      </tr>
                    )}
                    {(selectedPayslip.standard_ot_pay > 0 || selectedPayslip.sunday_pay > 0) ? (
                      <>
                        {selectedPayslip.standard_ot_pay > 0 && (
                          <tr>
                            <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>
                              Overtime After 5 PM ({selectedPayslip.ot_hours_15 || 0} hrs × 1.5x)
                            </td>
                            <td className="col-earn" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46", fontWeight: "600" }}>{formatSGD(selectedPayslip.standard_ot_pay)}</td>
                            <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                          </tr>
                        )}
                        {selectedPayslip.sunday_pay > 0 && (
                          <tr>
                            <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>
                              Sunday Work ({selectedPayslip.sunday_days > 0 ? `${selectedPayslip.sunday_days} day(s)` : ""}{selectedPayslip.sunday_days > 0 && selectedPayslip.sunday_hours_20 > 0 ? " + " : ""}{selectedPayslip.sunday_hours_20 > 0 ? `${selectedPayslip.sunday_hours_20} hrs` : ""} × 2.0x)
                            </td>
                            <td className="col-earn" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46", fontWeight: "600" }}>{formatSGD(selectedPayslip.sunday_pay)}</td>
                            <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                          </tr>
                        )}
                      </>
                    ) : selectedPayslip.overtime_pay > 0 ? (
                      <tr>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>Overtime Pay</td>
                        <td className="col-earn" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46", fontWeight: "600" }}>{formatSGD(selectedPayslip.overtime_pay)}</td>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                      </tr>
                    ) : null}
                    {selectedPayslip.bonus > 0 && (
                      <tr>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>Bonus / Incentives</td>
                        <td className="col-earn" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46", fontWeight: "600" }}>{formatSGD(selectedPayslip.bonus)}</td>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                      </tr>
                    )}
                    {selectedPayslip.cpf_employee > 0 && (
                      <tr>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>Employee CPF Contribution</td>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                        <td className="col-ded" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#b91c1c", fontWeight: "600" }}>{formatSGD(selectedPayslip.cpf_employee)}</td>
                      </tr>
                    )}
                    {selectedPayslip.deductions > 0 && (
                      <tr>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>Other Deductions / Unpaid Leave</td>
                        <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#64748b" }}>—</td>
                        <td className="col-ded" style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#b91c1c", fontWeight: "600" }}>{formatSGD(selectedPayslip.deductions)}</td>
                      </tr>
                    )}
                    <tr className="subtotal-row" style={{ fontWeight: "800", background: "#dbe7f8", color: "#0b2f6b" }}>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 12px" }}>Gross Earnings / Total Deductions</td>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#065f46" }}>{formatSGD(selectedPayslip.gross_salary)}</td>
                      <td style={{ border: "1px solid #9db4d4", padding: "8px 12px", textAlign: "right", color: "#b91c1c" }}>
                        {formatSGD((selectedPayslip.deductions || 0) + (selectedPayslip.cpf_employee || 0))}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Net Pay Callout */}
                <div className="net-box" style={{ background: "#0b2f6b", border: "2px solid #0284c7", borderRadius: "6px", padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
                  <div>
                    <div className="net-label" style={{ fontSize: "13px", fontWeight: "800", color: "#ffffff", textTransform: "uppercase", letterSpacing: "0.6px" }}>
                      Net Take-Home Pay (SGD)
                    </div>
                    <div className="net-sub" style={{ fontSize: "11px", color: "#bae6fd", marginTop: "2px" }}>
                      Mode: {selectedPayslip.payment_method || "Bank Transfer"} &bull; Status: {selectedPayslip.payment_status || "Pending"}
                    </div>
                  </div>
                  <div className="net-amount" style={{ fontSize: "24px", fontWeight: "800", color: "#fde047" }}>
                    {formatSGD(selectedPayslip.net_salary)}
                  </div>
                </div>

                {selectedPayslip.cpf_employer > 0 && (
                  <div className="cpf-note" style={{ fontSize: "11px", color: "#0b2f6b", marginBottom: "16px", background: "#f0f9ff", border: "1px solid #bae6fd", borderLeft: "3.5px solid #0284c7", padding: "8px 10px", borderRadius: "3px" }}>
                    * <strong>Employer CPF Contribution:</strong> {formatSGD(selectedPayslip.cpf_employer)} (paid directly by employer to CPF Board).
                  </div>
                )}

                {/* Signatures */}
                <div className="footer-sig" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px", marginTop: "18px" }}>
                  <div className="sig-card" style={{ border: "1px solid #cbd5e1", background: "#fbfdff", borderRadius: "4px", padding: "10px 14px", textAlign: "left", fontSize: "11px", color: "#334155" }}>
                    <div style={{ fontWeight: 700, fontSize: "12px", color: "#000000", marginBottom: "4px" }}>For PowerQ Max Engineering Pte Ltd</div>
                    <div style={{ width: "195px", height: "66px", display: "flex", alignItems: "center", justifyContent: "center", margin: "2px 0 4px 0" }}>
                      <img src={COMPANY_STAMP_BASE64} alt="PowerQ Max Company Stamp" className="company-stamp" style={{ width: "66px", height: "66px", objectFit: "contain", mixBlendMode: "multiply" }} />
                    </div>
                    <div style={{ fontSize: "10.5px", color: "#666666" }}>This is a computer-generated document. No signature is required.</div>
                  </div>
                  <div className="sig-card" style={{ border: "1px solid #cbd5e1", background: "#fbfdff", borderRadius: "4px", padding: "8px 12px", textAlign: "center", fontSize: "11px", color: "#334155" }}>
                    <strong style={{ color: "#0b2f6b", display: "block", marginBottom: "4px" }}>Received &amp; Acknowledged By</strong>
                    <div className="sig-space-box" style={{ height: "62px", display: "flex", alignItems: "flex-end", justifyContent: "center", borderBottom: "1px solid #64748b", marginBottom: "5px", paddingBottom: "3px" }} />
                    <div>{selectedPayslip.employee_name || "Employee Signature"} &nbsp;|&nbsp; Date: _____________</div>
                  </div>
                </div>

                <div className="doc-foot" style={{ display: "flex", justifyContent: "space-between", marginTop: "12px", paddingTop: "5px", borderTop: "1px solid #cbd5e1", fontSize: "9.5px", color: "#64748b" }}>
                  <span>POWERQ MAX ENGINEERING PTE LTD</span>
                  <span>Itemized Pay Slip &bull; {selectedPayslip.month} {selectedPayslip.year}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Salary;
