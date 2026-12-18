import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaBell,
  FaPhone,
  FaEnvelope,
  FaCalendarAlt,
  FaCheckCircle,
  FaClock,
  FaTimes,
  FaCheck,
  FaSearch,
  FaBriefcase,
  FaCalendarDay,
} from "react-icons/fa";
import { Pencil, Calendar, Ban, Trash2, Bell, Plus, RefreshCw, CheckCircle, Clock, Info, Inbox } from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { SgPhoneInput, isValidSgPhone } from "../utils/sgPhone";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../utils/sessionDraft";

const API = `${process.env.REACT_APP_API_URL || "http://127.0.0.1:5000"}/api`;

const STATUS_COLORS = {
  Pending: { bg: "#fbbf24", text: "#000" },
  Visited: { bg: "#22c55e", text: "#fff" },
  Cancelled: { bg: "#ef4444", text: "#fff" },
};

// ─────────────────────── helpers ───────────────────────
const todayStr = () => new Date().toISOString().split("T")[0];

const formatDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("en-SG", { day: "2-digit", month: "short", year: "numeric" });
};

// ─────────────────────── Notification Banner ───────────────────────
const NotificationPanel = ({ notifications, onDismiss }) => {
  if (!notifications.length) return null;
  return (
    <div style={notifStyles.panel}>
      <div style={notifStyles.header}>
        <FaBell style={{ color: "#fbbf24", marginRight: 8 }} />
        <span style={{ fontWeight: 700, color: "#fbbf24" }}>
          {notifications.length} Alert{notifications.length > 1 ? "s" : ""}
        </span>
      </div>
      {notifications.map((n) => (
        <div key={n.id} style={notifStyles.item}>
          <div style={{ flex: 1 }}>
            <span style={notifStyles.name}>{n.customer_name}</span>
            <span style={notifStyles.sub}>
              {n.is_today
                ? n.is_coming_today
                  ? "📍 Coming TODAY — be ready!"
                  : "⚠️ Scheduled today — not confirmed yet"
                : n.is_followup_today
                ? "📅 Follow-up TODAY!"
                : `⏰ Overdue since ${formatDate(n.meetup_date)}`}
            </span>
            <span style={notifStyles.phone}>📞 {n.contact_number}</span>
          </div>
          <button style={notifStyles.dismiss} onClick={() => onDismiss(n.id)} title="Dismiss">
            <FaTimes />
          </button>
        </div>
      ))}
    </div>
  );
};

const notifStyles = {
  panel: {
    background: "#1e293b",
    border: "1px solid #f59e0b",
    borderRadius: 12,
    padding: "16px 20px",
    marginBottom: 20,
    boxShadow: "0 4px 16px rgba(0,0,0,0.25)",
  },
  header: {
    display: "flex",
    alignItems: "center",
    marginBottom: 12,
    fontSize: 15,
  },
  item: {
    display: "flex",
    alignItems: "center",
    background: "#0f172a",
    borderRadius: 8,
    padding: "10px 14px",
    marginBottom: 8,
    gap: 12,
    border: "1px solid #334155",
    borderLeft: "3px solid #f59e0b",
  },
  name: { fontWeight: 600, color: "#fff", display: "block", fontSize: 14 },
  sub: { color: "#cbd5e1", fontSize: 13, display: "block", marginTop: 2 },
  phone: { color: "#38bdf8", fontSize: 12, display: "block", marginTop: 2 },
  dismiss: {
    background: "#334155",
    border: "none",
    borderRadius: 6,
    color: "#94a3b8",
    cursor: "pointer",
    padding: "4px 8px",
    fontSize: 12,
  },
};

// ─────────────────────── Modal ───────────────────────
const Modal = ({ show, onClose, onSave, initial, draftForm, onDraftChange }) => {
  const blank = {
    customer_name: "",
    contact_number: "",
    email: "",
    meetup_date: todayStr(),
    is_coming_today: false,
    work_interest: "",
    notes: "",
    status: "Pending", // Always default to Pending
  };

  const [form, setForm] = useState(() => draftForm || blank);

  useEffect(() => {
    if (!show) return;
    if (draftForm) {
      setForm(draftForm);
    } else if (initial) {
      const { next_followup_date, ...rest } = initial;
      setForm({ ...blank, ...rest, status: "Pending" }); // Ensure status stays Pending
    } else {
      setForm(blank);
    }
  }, [initial, show]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!show) return null;

  const set = (k, v) => setForm((p) => {
    const next = { ...p, [k]: v };
    if (onDraftChange) onDraftChange(next);
    return next;
  });

  const handleSave = () => {
    if (!form.customer_name.trim()) { alert("Customer Name is required"); return; }
    if (!form.contact_number.trim()) { alert("Contact Number is required"); return; }
    if (!isValidSgPhone(form.contact_number, { required: true })) { alert("Contact Number must be 8 digits (+65)"); return; }
    if (!form.meetup_date) { alert("Meet-up Date is required"); return; }
    onSave(form);
  };

  return (
    <div style={modalStyles.overlay}>
      <div style={modalStyles.box}>
        <div style={modalStyles.header}>
          <h3 style={{ margin: 0, color: "#4da6ff" }}>
            {initial ? "Edit Reminder" : "New Reminder"}
          </h3>
          <button style={modalStyles.closeBtn} onClick={onClose}><FaTimes /></button>
        </div>

        <div style={modalStyles.grid}>
          {/* Customer Name */}
          <div style={modalStyles.group}>
            <label style={modalStyles.label}>Customer Name *</label>
            <input style={modalStyles.input} value={form.customer_name}
              onChange={(e) => set("customer_name", e.target.value)} placeholder="Full Name" />
          </div>

          {/* Contact Number */}
          <div style={modalStyles.group}>
            <label style={modalStyles.label}>Tel (+65) *</label>
            <SgPhoneInput
              value={form.contact_number}
              onChange={(val) => set("contact_number", val)}
              placeholder="8-digit mobile"
              required
            />
          </div>

          {/* Email */}
          <div style={modalStyles.group}>
            <label style={modalStyles.label}>Email</label>
            <input style={modalStyles.input} type="email" value={form.email}
              onChange={(e) => set("email", e.target.value)} placeholder="customer@email.com" />
          </div>

          {/* Work Interest - Fixed to properly handle data */}
          <div style={modalStyles.group}>
            <label style={modalStyles.label}>Work Interest</label>
            <input style={modalStyles.input} value={form.work_interest || ""}
              onChange={(e) => set("work_interest", e.target.value)} placeholder="e.g. Software Development, Marketing..." />
          </div>

          {/* Meet-up Date */}
          <div style={modalStyles.group}>
            <label style={modalStyles.label}>Meet-up Date *</label>
            <input style={modalStyles.input} type="date" value={form.meetup_date}
              onChange={(e) => set("meetup_date", e.target.value)} />
          </div>
        </div>

        {/* Coming Today checkbox removed as requested */}

        {/* Notes */}
        <div style={modalStyles.group}>
          <label style={modalStyles.label}>Notes</label>
          <textarea style={{ ...modalStyles.input, resize: "vertical", minHeight: 70 }}
            value={form.notes} onChange={(e) => set("notes", e.target.value)}
            placeholder="Additional notes..." />
        </div>

        <div style={modalStyles.footer}>
          <button style={modalStyles.cancelBtn} onClick={onClose}>Cancel</button>
          <button style={modalStyles.saveBtn} onClick={handleSave}>
            {initial ? "💾 Update" : "➕ Add Reminder"}
          </button>
        </div>
      </div>
    </div>
  );
};

const modalStyles = {
  overlay: {
    position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(4px)", display: "flex",
    justifyContent: "center", alignItems: "center", zIndex: 10000,
  },
  box: {
    background: "#1e293b",
    borderRadius: 14, padding: "24px", width: "90%", maxWidth: 680,
    maxHeight: "90vh", overflowY: "auto", boxShadow: "0 20px 60px rgba(0,0,0,0.5)",
    border: "1px solid #334155",
  },
  header: {
    display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18,
    borderBottom: "1px solid #334155", paddingBottom: 14,
  },
  closeBtn: {
    background: "#334155", border: "none", borderRadius: 6,
    color: "#ffffff", cursor: "pointer", padding: "6px 10px", fontSize: 14,
  },
  grid: { display: "grid", gridTemplateColumns: "1fr 1fr", gap: "14px 18px" },
  group: { display: "flex", flexDirection: "column" },
  label: { fontSize: 12, color: "#94a3b8", marginBottom: 6, fontWeight: 600 },
  input: {
    background: "#0f172a", border: "1px solid #334155",
    borderRadius: 8, padding: "9px 12px", color: "#fff", fontSize: 13, outline: "none",
  },
  toggle: { display: "flex", alignItems: "center", cursor: "pointer", fontSize: 13 },
  footer: { display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 20, borderTop: "1px solid #334155", paddingTop: 14 },
  cancelBtn: {
    background: "#334155", border: "1px solid #475569", borderRadius: 8,
    color: "#ffffff", cursor: "pointer", padding: "8px 18px", fontSize: 13, fontWeight: 500,
  },
  saveBtn: {
    background: "#2563eb", border: "none", borderRadius: 8,
    color: "#fff", cursor: "pointer", padding: "8px 20px", fontSize: 13, fontWeight: 600,
  },
};

// ─────────────────────── Toast ───────────────────────
const Toast = ({ message, show }) => {
  if (!show) return null;
  return (
    <div style={{
      position: "fixed",
      top: 75,
      right: 24,
      zIndex: 9999,
      minWidth: 300,
      background: "linear-gradient(135deg, #14532d, #15803d)",
      border: "1px solid rgba(34,197,94,0.5)",
      color: "#fff",
      borderRadius: 14,
      overflow: "hidden",
      boxShadow: "0 12px 40px rgba(34,197,94,0.35)",
      animation: "toastSlideDown 0.35s cubic-bezier(.22,1,.36,1)",
    }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 12,
        padding: "14px 18px",
      }}>
        <span style={{
          background: "rgba(255,255,255,0.15)", borderRadius: "50%",
          width: 36, height: 36, display: "flex", alignItems: "center",
          justifyContent: "center", fontSize: 18, flexShrink: 0,
        }}>
          <FaCheckCircle />
        </span>
        <div>
          <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 2 }}>Customer Accepted!</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.8)" }}>{message}</div>
        </div>
      </div>
      <div style={{
        height: 3,
        background: "rgba(255,255,255,0.15)",
      }}>
        <div style={{
          height: "100%",
          background: "#86efac",
          animation: "toastProgress 3s linear forwards",
        }} />
      </div>
    </div>
  );
};

// ─────────────────────── Main Page ───────────────────────
const EnquiryPage = () => {
  const navigate = useNavigate();
  const [initialDraft] = useState(() => loadSessionDraft("reminders"));
  const [enquiries, setEnquiries] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [paymentReminders, setPaymentReminders] = useState({ overdue: [], due_today: [], upcoming: [] });
  const [paymentReminderStats, setPaymentReminderStats] = useState({ overdue_count: 0, due_today_count: 0, upcoming_count: 0, total_attention_count: 0, total_attention_pending: 0 });
  const [dismissed, setDismissed] = useState([]);
  const [showModal, setShowModal] = useState(() => Boolean(initialDraft?.showModal));
  const [editTarget, setEditTarget] = useState(() => initialDraft?.editTarget || null);
  const [draftForm, setDraftForm] = useState(() => initialDraft?.form || null);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("All");
  const [loading, setLoading] = useState(false);
  const [acceptingId, setAcceptingId] = useState(null);
  const [toast, setToast] = useState({ show: false, message: "" });
  const [updatingCalled, setUpdatingCalled] = useState(null);
  const [showFollowupModal, setShowFollowupModal] = useState(false);
  const [selectedEnquiry, setSelectedEnquiry] = useState(null);
  const [newFollowupDate, setNewFollowupDate] = useState("");
  const [updatingFollowup, setUpdatingFollowup] = useState(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [eqRes, nfRes, payRes] = await Promise.all([
        fetch(`${API}/enquiries`).catch(() => null),
        fetch(`${API}/enquiries/notifications`).catch(() => null),
        fetch(`${API}/expenses/reminders`).catch(() => null),
      ]);
      if (eqRes && eqRes.ok) setEnquiries(await eqRes.json());
      if (nfRes && nfRes.ok) setNotifications(await nfRes.json());
      if (payRes && payRes.ok) {
        const payData = await payRes.json();
        if (payData?.success) {
          setPaymentReminders(payData.reminders || { overdue: [], due_today: [], upcoming: [] });
          setPaymentReminderStats(payData.stats || { overdue_count: 0, due_today_count: 0, upcoming_count: 0, total_attention_count: 0, total_attention_pending: 0 });
        }
      }
    } catch (err) {
      console.error("Fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const onPaymentUpdated = () => fetchAll();
    window.addEventListener("payment-reminders-updated", onPaymentUpdated);
    return () => window.removeEventListener("payment-reminders-updated", onPaymentUpdated);
  }, [fetchAll]);

  useEffect(() => {
    if (showModal) {
      saveSessionDraft("reminders", {
        showModal: true,
        editTarget,
        form: draftForm,
      });
    } else {
      clearSessionDraft("reminders");
    }
  }, [showModal, editTarget, draftForm]);

  const handleSave = async (form) => {
    const method = editTarget ? "PUT" : "POST";
    const url = editTarget ? `${API}/enquiries/${editTarget.id}` : `${API}/enquiries`;
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, called: false, status: "Pending" }), // Ensure status is Pending for new entries
      });
      if (!res.ok) { const d = await res.json(); alert(d.error || "Error"); return; }
      clearSessionDraft("reminders");
      setShowModal(false);
      setEditTarget(null);
      setDraftForm(null);
      fetchAll();
    } catch (err) {
      alert("Server error. Please try again.");
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this reminder?")) return;
    await fetch(`${API}/enquiries/${id}`, { method: "DELETE" });
    fetchAll();
  };

  const handleAccept = async (enq) => {
    if (enq.status === "Visited") return;
    setAcceptingId(enq.id);
    try {
      await fetch(`${API}/enquiries/${enq.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...enq, status: "Visited" }),
      });
      setToast({ show: true, message: `${enq.customer_name} marked as visited!` });
      setTimeout(() => setToast({ show: false, message: "" }), 3000);
      fetchAll();
    } catch (err) {
      alert("Error updating status.");
    } finally {
      setAcceptingId(null);
    }
  };

  const handleCancel = async (enq) => {
    if (enq.status === "Cancelled") return;
    if (!window.confirm(`Cancel reminder for ${enq.customer_name}?`)) return;
    try {
      await fetch(`${API}/enquiries/${enq.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...enq, status: "Cancelled" }),
      });
      fetchAll();
    } catch (err) {
      alert("Error updating status.");
    }
  };

  const handleToggleCalled = async (enq) => {
    setUpdatingCalled(enq.id);
    try {
      await fetch(`${API}/enquiries/${enq.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...enq, called: !enq.called }),
      });
      fetchAll();
    } catch (err) {
      alert("Error updating called status.");
    } finally {
      setUpdatingCalled(null);
    }
  };

  const handleUpdateFollowup = async () => {
    if (!newFollowupDate) {
      alert("Please select a follow-up date");
      return;
    }
    setUpdatingFollowup(selectedEnquiry.id);
    try {
      await fetch(`${API}/enquiries/${selectedEnquiry.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...selectedEnquiry, next_followup_date: newFollowupDate }),
      });
      setShowFollowupModal(false);
      setSelectedEnquiry(null);
      setNewFollowupDate("");
      fetchAll();
    } catch (err) {
      alert("Error updating follow-up date.");
    } finally {
      setUpdatingFollowup(null);
    }
  };

  const openFollowupModal = (enq) => {
    setSelectedEnquiry(enq);
    setNewFollowupDate(enq.next_followup_date || "");
    setShowFollowupModal(true);
  };

  const handleDismiss = (id) => setDismissed((p) => [...p, id]);

  const visibleNotifs = notifications.filter((n) => !dismissed.includes(n.id));

  const filtered = enquiries.filter((e) => {
    const q = search.toLowerCase();
    const matchSearch = e.customer_name.toLowerCase().includes(q) ||
      e.contact_number.includes(q) || (e.email || "").toLowerCase().includes(q);
    const matchStatus = filterStatus === "All" || e.status === filterStatus;
    return matchSearch && matchStatus;
  });

  const stats = {
    total: enquiries.length,
    pending: enquiries.filter((e) => e.status === "Pending").length,
    visited: enquiries.filter((e) => e.status === "Visited").length,
    today: enquiries.filter((e) => e.is_today).length,
  };

  return (
    <div style={pageStyles.container}>
      <style>{`
        @keyframes pulse { 0%,100%{box-shadow:0 4px 30px rgba(251,191,36,0.15)} 50%{box-shadow:0 4px 40px rgba(251,191,36,0.35)} }
        @keyframes fadeIn { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
        @keyframes toastSlideDown { from{opacity:0;transform:translateY(-20px)} to{opacity:1;transform:translateY(0)} }
        @keyframes toastProgress { from{width:100%} to{width:0%} }
        .enquiry-row:hover { background: rgba(77,166,255,0.07) !important; }
        input[type=checkbox] { accent-color: #4da6ff; width:16px; height:16px; cursor:pointer; }
      `}</style>

      {/* Header */}
      <div style={pageStyles.pageHeader}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{
            width: 44, height: 44, borderRadius: 12,
            background: "linear-gradient(135deg, #2563eb, #0284c7)",
            display: "flex", alignItems: "center", justifyContent: "center",
            color: "#fff", boxShadow: "0 6px 18px rgba(37,99,235,0.3)",
          }}>
            <Bell size={22} />
          </div>
          <div>
            <h2 style={pageStyles.title}>Reminders &amp; Follow-ups</h2>
            <p style={pageStyles.subtitle}>Manage customer reminders, scheduled meet-ups &amp; follow-up calls</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10 }}>
          <button style={pageStyles.refreshBtn} onClick={fetchAll}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button style={pageStyles.addBtn} onClick={() => { setEditTarget(null); setShowModal(true); }}>
            <Plus size={16} /> New Reminder
          </button>
        </div>
      </div>

      {/* Workflow Banner */}
      <div style={{
        display: "flex", alignItems: "center", gap: 10,
        padding: "10px 14px", borderRadius: 10,
        background: "rgba(56,189,248,0.08)", border: "1px solid rgba(56,189,248,0.28)",
        color: "#bae6fd", fontSize: 12.5, marginBottom: 18,
      }}>
        <Info size={16} color="#38bdf8" style={{ flexShrink: 0 }} />
        <span>
          <strong>Follow-up Flow:</strong> Pending → Log Call / Set Next Follow-up Date → Mark Visited or Cancel. Due and overdue reminders surface automatically in Alerts.
        </span>
      </div>

      {/* Stats */}
      <div style={pageStyles.statsGrid}>
        {[
          { label: "Total Reminders", value: stats.total, sub: `${filtered.length} shown`, bg: "rgba(59,130,246,0.14)", color: "#60a5fa", icon: <Bell size={20} /> },
          { label: "Pending", value: stats.pending, sub: "Awaiting action", bg: "rgba(245,158,11,0.14)", color: "#fbbf24", icon: <Clock size={20} /> },
          { label: "Visited", value: stats.visited, sub: "Completed meetups", bg: "rgba(16,185,129,0.14)", color: "#34d399", icon: <CheckCircle size={20} /> },
          { label: "Due Today", value: stats.today, sub: "Scheduled today", bg: "rgba(167,139,250,0.14)", color: "#a78bfa", icon: <Calendar size={20} /> },
        ].map((s) => (
          <div key={s.label} style={pageStyles.statCard}>
            <div style={{
              width: 44, height: 44, borderRadius: 12,
              backgroundColor: s.bg, color: s.color,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              {s.icon}
            </div>
            <div>
              <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.4px" }}>{s.label}</div>
              <div style={{ color: s.color, fontSize: 21, fontWeight: 800, marginTop: 2 }}>{s.value}</div>
              <div style={{ color: "#64748b", fontSize: 11 }}>{s.sub}</div>
            </div>
          </div>
        ))}
      </div>

      {/* Notifications */}
      <NotificationPanel notifications={visibleNotifs} onDismiss={handleDismiss} />

      {/* Payment Tracking Due-Date Reminders */}
      {(paymentReminderStats.total_attention_count > 0) && (
        <div style={{ ...notifStyles.panel, borderColor: "#ef4444" }}>
          <div style={{ ...notifStyles.header, justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <FaBell style={{ color: "#f87171" }} />
              <span style={{ fontWeight: 700, color: "#f8fafc" }}>
                Payment Tracking Due-Date Reminders ({paymentReminderStats.total_attention_count})
              </span>
              <span style={{ fontSize: 12, color: "#fbbf24", fontWeight: 700 }}>
                Total Pending: S${(parseFloat(paymentReminderStats.total_attention_pending) || 0).toFixed(2)}
              </span>
            </div>
            <button
              style={{
                background: "rgba(56,189,248,0.16)",
                border: "1px solid rgba(56,189,248,0.4)",
                color: "#38bdf8",
                borderRadius: 6,
                padding: "5px 12px",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
              onClick={() => navigate("/payment-tracking")}
            >
              Open Payment Tracking →
            </button>
          </div>
          {[
            ...(paymentReminders.overdue || []).map((x) => ({ ...x, _bucket: "overdue" })),
            ...(paymentReminders.due_today || []).map((x) => ({ ...x, _bucket: "today" })),
            ...(paymentReminders.upcoming || []).slice(0, 8).map((x) => ({ ...x, _bucket: "upcoming" })),
          ].map((item) => (
            <div key={`pay-rem-${item.id}`} style={notifStyles.item}>
              <div style={{ flex: 1, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 8px",
                    borderRadius: 4,
                    background:
                      item._bucket === "overdue"
                        ? "rgba(239,68,68,0.2)"
                        : item._bucket === "today"
                          ? "rgba(245,158,11,0.2)"
                          : "rgba(56,189,248,0.15)",
                    color:
                      item._bucket === "overdue"
                        ? "#f87171"
                        : item._bucket === "today"
                          ? "#fbbf24"
                          : "#38bdf8",
                  }}
                >
                  {item._bucket === "overdue"
                    ? `OVERDUE (${Math.abs(item.days_until_due || 0)}d)`
                    : item._bucket === "today"
                      ? "DUE TODAY"
                      : `IN ${item.days_until_due || 0}D`}
                </span>
                <span style={{ fontWeight: 700, color: "#f8fafc" }}>{item.description}</span>
                <span style={{ fontSize: 12, color: "#94a3b8" }}>{item.category || "General"}</span>
                <span style={{ fontSize: 12, color: "#cbd5e1" }}>Due: {formatDate(item.due_date)}</span>
              </div>
              <span style={{ fontWeight: 700, color: "#fbbf24", fontSize: 13 }}>
                S${(parseFloat(item.pending_amount) || 0).toFixed(2)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Filters */}
      <div style={pageStyles.toolbar}>
        <div style={pageStyles.searchBox}>
          <FaSearch style={{ color: "#6b7280", marginRight: 8 }} />
          <input style={pageStyles.searchInput} placeholder="Search name, phone, email..."
            value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div style={pageStyles.filterGroup}>
          {["All", "Pending", "Visited", "Cancelled"].map((s) => (
            <button key={s} style={{
              ...pageStyles.filterBtn,
              ...(filterStatus === s ? pageStyles.filterBtnActive : {}),
            }} onClick={() => setFilterStatus(s)}>{s}</button>
          ))}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div style={{ textAlign: "center", padding: 60, color: "#6b7280" }}>Loading reminders...</div>
      ) : filtered.length === 0 ? (
        <div style={pageStyles.emptyState}>
          <Inbox size={44} color="#64748b" style={{ marginBottom: 10 }} />
          <div style={{ color: "#94a3b8", marginBottom: 14, fontSize: 14 }}>No reminders found matching your filter.</div>
          <button style={pageStyles.addBtn} onClick={() => { setEditTarget(null); setShowModal(true); }}>
            <Plus size={15} /> New Reminder
          </button>
        </div>
      ) : (
        <div style={pageStyles.tableWrapper}>
          <table style={pageStyles.table}>
            <thead>
              <tr>
                {["Customer", "Contact", "Email", "Work Interest", "Meet-up Date", "Coming Today?", "Status", "Called", "Next Follow-up", "Actions"].map((h) => (
                  <th key={h} style={pageStyles.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((e) => {
                const rowAlert = e.is_today || e.is_overdue;
                return (
                  <tr key={e.id} className="enquiry-row" style={{
                    ...pageStyles.tr,
                    borderLeft: rowAlert ? "3px solid #fbbf24" : "3px solid transparent",
                  }}>
                    <td style={pageStyles.td}>
                      <div style={{ fontWeight: 700, color: "#fff" }}>{e.customer_name}</div>
                      {e.is_today && <span style={pageStyles.todayBadge}>TODAY</span>}
                      {e.is_overdue && !e.is_today && <span style={pageStyles.overdueBadge}>OVERDUE</span>}
                    </td>
                    <td style={pageStyles.td}><FaPhone style={{ color: "#4da6ff", marginRight: 5 }} />{e.contact_number}</td>
                    <td style={pageStyles.td}>{e.email ? <><FaEnvelope style={{ color: "#a855f7", marginRight: 5 }} />{e.email}</> : "—"}</td>
                    <td style={pageStyles.td}>{e.work_interest ? <><FaBriefcase style={{ color: "#22c55e", marginRight: 5 }} />{e.work_interest}</> : "—"}</td>
                    <td style={pageStyles.td}>
                      <FaCalendarAlt style={{ color: "#fbbf24", marginRight: 5 }} />
                      {formatDate(e.meetup_date)}
                    </td>
                    <td style={{ ...pageStyles.td, textAlign: "center" }}>
                      {e.is_coming_today
                        ? <FaCheckCircle style={{ color: "#22c55e", fontSize: 18 }} />
                        : <FaClock style={{ color: "#9ca3af", fontSize: 18 }} />}
                    </td>
                    <td style={pageStyles.td}>
                      {e.status === "Visited" ? (
                        <span style={pageStyles.visitedChip}>✅ Visited</span>
                      ) : e.status === "Cancelled" ? (
                        <span style={{ ...pageStyles.badge, background: "#ef4444", color: "#fff" }}>Cancelled</span>
                      ) : (
                        <button
                          style={pageStyles.visitBtn}
                          onClick={() => handleAccept(e)}
                          disabled={acceptingId === e.id}
                          title="Mark as Visited"
                        >
                          {acceptingId === e.id ? "..." : "Mark Visited"}
                        </button>
                      )}
                    </td>
                    <td style={{ ...pageStyles.td, textAlign: "center" }}>
                      <button
                        style={{
                          ...pageStyles.calledBtn,
                          background: e.called ? "#22c55e" : "rgba(255,255,255,0.1)",
                          color: e.called ? "#fff" : "#9ca3af",
                        }}
                        onClick={() => handleToggleCalled(e)}
                        disabled={updatingCalled === e.id}
                        title={e.called ? "Mark as Not Called" : "Mark as Called"}
                      >
                        {updatingCalled === e.id ? "..." : <FaCheck />}
                        <span style={{ marginLeft: 6 }}>{e.called ? "Called" : "Not Called"}</span>
                      </button>
                    </td>
                    <td style={pageStyles.td}>
                      {e.next_followup_date ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <FaCalendarDay style={{ color: "#fbbf24" }} />
                          <span>{formatDate(e.next_followup_date)}</span>
                        </div>
                      ) : "—"}
                    </td>
                    <td style={pageStyles.td}>
                      <ActionGroup>
                        <ActionBtn
                          variant="edit"
                          onClick={() => { setEditTarget(e); setShowModal(true); }}
                          title="Edit Reminder"
                        >
                          <Pencil size={15} />
                        </ActionBtn>
                        <ActionBtn
                          variant="status"
                          onClick={() => openFollowupModal(e)}
                          title="Set Next Follow-up Date"
                        >
                          <Calendar size={15} />
                        </ActionBtn>
                        {e.status !== "Cancelled" && e.status !== "Visited" && (
                          <ActionBtn
                            variant="reject"
                            onClick={() => handleCancel(e)}
                            title="Cancel Reminder"
                          >
                            <Ban size={15} />
                          </ActionBtn>
                        )}
                        <ActionBtn
                          variant="delete"
                          onClick={() => handleDelete(e.id)}
                          title="Delete Reminder"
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
        </div>
      )}

      <Modal show={showModal} onClose={() => { setShowModal(false); setEditTarget(null); setDraftForm(null); }}
        onSave={handleSave} initial={editTarget} draftForm={draftForm} onDraftChange={setDraftForm} />

      {/* Follow-up Modal */}
      {showFollowupModal && selectedEnquiry && (
        <div style={modalStyles.overlay}>
          <div style={modalStyles.box}>
            <div style={modalStyles.header}>
              <h3 style={{ margin: 0, color: "#38bdf8", display: "flex", alignItems: "center", gap: 8 }}>
                <Calendar size={16} /> Set Next Follow-up Date
              </h3>
              <button style={modalStyles.closeBtn} onClick={() => setShowFollowupModal(false)}>
                <FaTimes />
              </button>
            </div>
            <div style={{ padding: "20px 0" }}>
              <div style={modalStyles.group}>
                <label style={modalStyles.label}>Customer: {selectedEnquiry.customer_name}</label>
                <input
                  style={modalStyles.input}
                  type="date"
                  value={newFollowupDate}
                  onChange={(e) => setNewFollowupDate(e.target.value)}
                  min={todayStr()}
                />
              </div>
            </div>
            <div style={modalStyles.footer}>
              <button style={modalStyles.cancelBtn} onClick={() => setShowFollowupModal(false)}>
                Cancel
              </button>
              <button
                style={modalStyles.saveBtn}
                onClick={handleUpdateFollowup}
                disabled={updatingFollowup === selectedEnquiry.id}
              >
                {updatingFollowup === selectedEnquiry.id ? "Saving..." : "Save Follow-up Date"}
              </button>
            </div>
          </div>
        </div>
      )}

      <Toast show={toast.show} message={toast.message} />
    </div>
  );
};

// ─────────────────────── Styles ───────────────────────
const pageStyles = {
  container: { padding: "24px 28px", backgroundColor: "#0f172a", animation: "fadeIn 0.35s ease", color: "#f8fafc", minHeight: "100vh", fontFamily: "'Inter', system-ui, sans-serif", boxSizing: "border-box" },
  pageHeader: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    marginBottom: 18, flexWrap: "wrap", gap: 14,
  },
  title: { margin: 0, fontSize: 24, fontWeight: 800, color: "#f8fafc" },
  subtitle: { margin: "3px 0 0", color: "#94a3b8", fontSize: 13 },
  refreshBtn: {
    display: "inline-flex", alignItems: "center", gap: 6, background: "#1e293b",
    border: "1px solid #334155", borderRadius: 8, color: "#cbd5e1", cursor: "pointer",
    padding: "9px 14px", fontWeight: 600, fontSize: 12.5,
  },
  addBtn: {
    display: "inline-flex", alignItems: "center", gap: 7, background: "#2563eb",
    border: "none", borderRadius: 8, color: "#fff", cursor: "pointer",
    padding: "9px 16px", fontWeight: 600, fontSize: 13,
  },
  statsGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 14, marginBottom: 18 },
  statCard: {
    background: "#1e293b", borderRadius: 12, padding: "16px 18px",
    display: "flex", alignItems: "center", gap: 14,
    border: "1px solid #334155",
  },
  toolbar: {
    display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap", alignItems: "center",
    background: "#1e293b", border: "1px solid #334155", borderRadius: 12, padding: "14px 16px",
  },
  searchBox: {
    display: "flex", alignItems: "center", background: "#0f172a",
    borderRadius: 8, padding: "9px 14px", flex: 1, minWidth: 220,
    border: "1px solid #334155",
  },
  searchInput: { background: "transparent", border: "none", color: "#fff", outline: "none", flex: 1, fontSize: 13 },
  filterGroup: { display: "flex", gap: 6 },
  filterBtn: {
    background: "#1e293b", border: "1px solid #334155",
    borderRadius: 8, color: "#94a3b8", cursor: "pointer", padding: "8px 16px", fontSize: 12,
    fontWeight: 500, transition: "all 0.2s",
  },
  filterBtnActive: { background: "#2563eb", color: "#ffffff", borderColor: "#3b82f6" },
  tableWrapper: { overflowX: "auto", borderRadius: 12, border: "1px solid #334155", background: "#1e293b", boxShadow: "0 4px 16px rgba(0,0,0,0.25)" },
  table: { width: "100%", borderCollapse: "collapse", fontSize: 13 },
  th: {
    background: "#111827", color: "#94a3b8", fontWeight: 600, fontSize: 11,
    padding: "12px 14px", textAlign: "left", whiteSpace: "nowrap",
    textTransform: "uppercase", borderBottom: "1px solid #334155",
  },
  tr: { borderBottom: "1px solid #334155", transition: "background 0.2s" },
  td: { padding: "12px 14px", color: "#e2e8f0", verticalAlign: "middle" },
  badge: { borderRadius: 12, padding: "3px 10px", fontSize: 11, fontWeight: 600 },
  todayBadge: {
    background: "rgba(168,85,247,0.2)", color: "#c084fc", borderRadius: 4,
    fontSize: 10, fontWeight: 700, padding: "2px 6px", marginLeft: 6,
  },
  overdueBadge: {
    background: "rgba(239,68,68,0.2)", color: "#f87171", borderRadius: 4,
    fontSize: 10, fontWeight: 700, padding: "2px 6px", marginLeft: 6,
  },
  editBtn: {
    background: "rgba(59, 130, 246, 0.15)", border: "1px solid rgba(59, 130, 246, 0.3)",
    borderRadius: 6, color: "#60a5fa", cursor: "pointer", padding: "6px 9px", fontSize: 12,
  },
  deleteBtn: {
    background: "rgba(239, 68, 68, 0.15)", border: "1px solid rgba(239, 68, 68, 0.3)",
    borderRadius: 6, color: "#f87171", cursor: "pointer", padding: "6px 9px", fontSize: 12,
  },
  visitBtn: {
    background: "#10b981", border: "none", borderRadius: 6,
    color: "#fff", cursor: "pointer", padding: "5px 12px", fontSize: 12,
    fontWeight: 600, whiteSpace: "nowrap",
  },
  cancelBtn: {
    background: "rgba(239, 68, 68, 0.2)", border: "1px solid rgba(239, 68, 68, 0.4)",
    borderRadius: 6, color: "#f87171", cursor: "pointer", padding: "6px 9px", fontSize: 12,
  },
  followupBtn: {
    background: "rgba(245, 158, 11, 0.2)", border: "1px solid rgba(245, 158, 11, 0.4)",
    borderRadius: 6, color: "#fbbf24", cursor: "pointer", padding: "6px 9px", fontSize: 12,
  },
  calledBtn: {
    border: "1px solid #334155", borderRadius: 6, cursor: "pointer", padding: "5px 10px",
    fontSize: 11, fontWeight: 600, transition: "all 0.15s", display: "inline-flex",
    alignItems: "center", justifyContent: "center", gap: 4,
  },
  visitedChip: {
    background: "rgba(16,185,129,0.15)", color: "#10b981", border: "1px solid rgba(16,185,129,0.3)",
    borderRadius: 12, padding: "3px 10px", fontSize: 11, fontWeight: 600,
    whiteSpace: "nowrap", display: "inline-block",
  },
  emptyState: { textAlign: "center", padding: "60px 20px" },
};

export default EnquiryPage;