import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  FaBars, FaBell, FaSignOutAlt, FaUserCircle,
  FaCalendarAlt, FaPhone, FaTimes, FaExclamationCircle,
  FaClock, FaCheckCircle, FaCheck, FaChevronLeft, FaChevronRight,
} from "react-icons/fa";
import {
  getSingaporeToday,
  getSingaporeDateParts,
  formatSingaporeTime,
  formatSingaporeDate,
} from "../utils/singaporeTime";
import { clearAllSessionDrafts } from "../utils/sessionDraft";

const API = `${process.env.REACT_APP_API_URL || "http://127.0.0.1:5000"}/api`;

const formatDate = (d) => {
  if (!d) return "—";
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("en-SG", { day: "2-digit", month: "short", year: "numeric" });
};

const Header = ({ toggleSidebar, isMobile = false }) => {
  const navigate = useNavigate();
  const user = JSON.parse(localStorage.getItem("user"));

  const [notifications, setNotifications] = useState([]);
  const [paymentReminders, setPaymentReminders] = useState([]);
  const [showPanel, setShowPanel] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try { return JSON.parse(localStorage.getItem("dismissed_enquiries") || "[]"); }
    catch { return []; }
  });
  const [dismissedPayments, setDismissedPayments] = useState(() => {
    try { return JSON.parse(localStorage.getItem("dismissed_payment_reminders") || "[]"); }
    catch { return []; }
  });

  // ── Accepted success banner (shown inside the panel) ──
  const [acceptedMsg, setAcceptedMsg] = useState(null); // { name }
  const acceptTimerRef = useRef(null);

  const panelRef = useRef(null);
  const calRef = useRef(null);

  // ── Live Singapore Time & Calendar state ──
  const [now, setNow] = useState(() => new Date());
  const [showCal, setShowCal] = useState(false);
  const initialSg = getSingaporeDateParts();
  const [calMonth, setCalMonth] = useState({ year: initialSg.year, month: initialSg.month });

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Fetch pending enquiry & payment tracking due-date notifications
  const fetchNotifications = useCallback(async () => {
    try {
      const [enqRes, payRes] = await Promise.all([
        fetch(`${API}/enquiries/notifications`).catch(() => null),
        fetch(`${API}/expenses/reminders`).catch(() => null),
      ]);
      if (enqRes && enqRes.ok) {
        const enqData = await enqRes.json();
        setNotifications(Array.isArray(enqData) ? enqData : []);
      }
      if (payRes && payRes.ok) {
        const payData = await payRes.json();
        if (payData?.success && payData?.reminders) {
          const r = payData.reminders;
          const combined = [
            ...(r.overdue || []).map((x) => ({ ...x, _dueBucket: "overdue" })),
            ...(r.due_today || []).map((x) => ({ ...x, _dueBucket: "today" })),
            ...(r.upcoming || []).map((x) => ({ ...x, _dueBucket: "upcoming" })),
          ];
          setPaymentReminders(combined);
        }
      }
    } catch (_) { }
  }, []);

  // Poll every 60 seconds and refresh when payment entries change
  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    const onPaymentUpdated = () => fetchNotifications();
    window.addEventListener("payment-reminders-updated", onPaymentUpdated);
    return () => {
      clearInterval(interval);
      window.removeEventListener("payment-reminders-updated", onPaymentUpdated);
    };
  }, [fetchNotifications]);

  // Listen for accept event fired from Enquiry page
  useEffect(() => {
    const handler = (e) => {
      const { name } = e.detail;

      // Open the bell panel
      setShowPanel(true);

      // Show the accepted banner inside
      setAcceptedMsg({ name });

      // Re-fetch so the item disappears from live list
      fetchNotifications();

      // Auto-close panel + clear banner after 3s
      clearTimeout(acceptTimerRef.current);
      acceptTimerRef.current = setTimeout(() => {
        setAcceptedMsg(null);
        setShowPanel(false);
      }, 3000);
    };

    window.addEventListener("enquiry-accepted", handler);
    return () => {
      window.removeEventListener("enquiry-accepted", handler);
      clearTimeout(acceptTimerRef.current);
    };
  }, [fetchNotifications]);

  // Close panel & calendar when clicking outside
  useEffect(() => {
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setShowPanel(false);
      }
      if (calRef.current && !calRef.current.contains(e.target)) {
        setShowCal(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const handleLogout = () => {
    clearAllSessionDrafts();
    localStorage.removeItem("user");
    navigate("/");
  };

  const handleDismiss = (id) => {
    const updated = [...dismissed, id];
    setDismissed(updated);
    localStorage.setItem("dismissed_enquiries", JSON.stringify(updated));
  };

  const handleDismissPayment = (id) => {
    const updated = [...dismissedPayments, id];
    setDismissedPayments(updated);
    localStorage.setItem("dismissed_payment_reminders", JSON.stringify(updated));
  };

  const handleClearAll = () => {
    const ids = notifications.map((n) => n.id);
    const updated = [...dismissed, ...ids];
    setDismissed(updated);
    localStorage.setItem("dismissed_enquiries", JSON.stringify(updated));

    const payIds = paymentReminders.map((p) => p.id);
    const updatedPay = [...dismissedPayments, ...payIds];
    setDismissedPayments(updatedPay);
    localStorage.setItem("dismissed_payment_reminders", JSON.stringify(updatedPay));
    setShowPanel(false);
  };

  const visible = notifications.filter((n) => !dismissed.includes(n.id));
  const visiblePayments = paymentReminders.filter((p) => !dismissedPayments.includes(p.id));
  const totalBellCount = visible.length + visiblePayments.length;
  const today = getSingaporeToday(now);
  const sgParts = getSingaporeDateParts(now);

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const prevMonth = () => {
    setCalMonth((prev) =>
      prev.month === 0 ? { year: prev.year - 1, month: 11 } : { year: prev.year, month: prev.month - 1 }
    );
  };

  const nextMonth = () => {
    setCalMonth((prev) =>
      prev.month === 11 ? { year: prev.year + 1, month: 0 } : { year: prev.year, month: prev.month + 1 }
    );
  };

  const jumpToday = () => {
    const p = getSingaporeDateParts(new Date());
    setCalMonth({ year: p.year, month: p.month });
  };

  const firstDayOfWeek = new Date(calMonth.year, calMonth.month, 1).getDay();
  const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
  const calCells = [];
  for (let i = 0; i < firstDayOfWeek; i++) calCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) calCells.push(d);

  const getNotifType = (n) => {
    if (n.status === "Visited") return "visited";
    if (n.status === "Cancelled") return "cancelled";
    if (n.meetup_date < today) return "overdue";
    if (n.meetup_date === today) return "today";
    return "upcoming";
  };

  const notifColors = {
    overdue: { icon: <FaExclamationCircle />, color: "#ef4444", label: "OVERDUE", bg: "rgba(239,68,68,0.12)" },
    today: { icon: <FaCheckCircle />, color: "#fbbf24", label: "TODAY", bg: "rgba(251,191,36,0.12)" },
    upcoming: { icon: <FaClock />, color: "#4da6ff", label: "UPCOMING", bg: "rgba(77,166,255,0.08)" },
    visited: { icon: <FaCheckCircle />, color: "#22c55e", label: "VISITED", bg: "rgba(34,197,94,0.12)" },
    cancelled: { icon: <FaTimes />, color: "#9ca3af", label: "CANCELLED", bg: "rgba(156,163,175,0.12)" },
  };

  return (
    <div style={{ ...styles.header, padding: isMobile ? "0 12px" : "0 25px" }}>
      {/* Left */}
      <div style={{ ...styles.left, gap: isMobile ? "10px" : "18px" }}>
        <FaBars style={styles.toggleBtn} onClick={toggleSidebar} />
        <h3 style={{ ...styles.title, fontSize: isMobile ? "16px" : "18px" }}>PowerQMax</h3>
      </div>

      {/* Right */}
      <div style={{ ...styles.right, gap: isMobile ? "8px" : "14px" }}>

        {/* 🇸🇬 Singapore Time & Calendar */}
        <div ref={calRef} style={{ position: "relative" }}>
          <button
            style={{
              ...styles.sgClockBtn,
              padding: isMobile ? "6px 8px" : "7px 12px",
              gap: isMobile ? 5 : 8,
              background: showCal ? "rgba(77,166,255,0.2)" : "rgba(255,255,255,0.07)",
            }}
            onClick={() => {
              setShowCal((p) => !p);
              if (!showCal) jumpToday();
            }}
            title="Singapore Time (Asia/Singapore) — Click to open Calendar"
          >
            <FaCalendarAlt style={{ color: "#4da6ff", fontSize: 13 }} />
            {!isMobile && (
              <>
                <span style={{ color: "#e2e8f0", fontSize: 12, fontWeight: 600 }}>
                  {formatSingaporeDate(now)}
                </span>
                <span style={{ color: "#475569" }}>|</span>
              </>
            )}
            <FaClock style={{ color: "#fbbf24", fontSize: 12 }} />
            <span style={{ color: "#fbbf24", fontSize: isMobile ? 11 : 12, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {formatSingaporeTime(now)}
            </span>
          </button>

          {showCal && (
            <div
              style={{
                ...styles.calPanel,
                ...(isMobile
                  ? { position: "fixed", top: "68px", left: "10px", right: "10px", width: "auto", maxWidth: "340px", marginLeft: "auto" }
                  : {}),
              }}
            >
              <div style={styles.calHeader}>
                <div>
                  <div style={{ fontSize: 11, color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>
                    Singapore Calendar (UTC+8)
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: "#fff", marginTop: 2 }}>
                    {MONTH_NAMES[calMonth.month]} {calMonth.year}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button style={styles.calNavBtn} onClick={prevMonth} title="Previous Month">
                    <FaChevronLeft />
                  </button>
                  <button style={styles.calTodayBtn} onClick={jumpToday}>
                    Today
                  </button>
                  <button style={styles.calNavBtn} onClick={nextMonth} title="Next Month">
                    <FaChevronRight />
                  </button>
                </div>
              </div>

              <div style={styles.calGrid}>
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
                  <div key={d} style={styles.calDayHead}>{d}</div>
                ))}
                {calCells.map((day, idx) => {
                  if (!day) return <div key={`empty-${idx}`} />;
                  const isSgToday =
                    day === sgParts.day &&
                    calMonth.month === sgParts.month &&
                    calMonth.year === sgParts.year;
                  return (
                    <div
                      key={day}
                      style={{
                        ...styles.calDayCell,
                        ...(isSgToday ? styles.calDayToday : {}),
                      }}
                    >
                      {day}
                    </div>
                  );
                })}
              </div>

              <div style={styles.calFooter}>
                <span>{formatSingaporeDate(now)}</span>
                <span style={{ color: "#fbbf24", fontWeight: 700 }}>{formatSingaporeTime(now)}</span>
              </div>
            </div>
          )}
        </div>

        {/* 🔔 Notification Bell */}
        <div ref={panelRef} style={{ position: "relative" }}>
          <button
            style={{ ...styles.bellBtn, background: showPanel ? "rgba(77,166,255,0.2)" : "rgba(255,255,255,0.07)" }}
            onClick={() => setShowPanel((p) => !p)}
            title="Reminders & Payment Due Notifications"
          >
            <FaBell style={{ fontSize: 18, color: totalBellCount > 0 || acceptedMsg ? "#fbbf24" : "#9ca3af" }} />
            {totalBellCount > 0 && !acceptedMsg && (
              <span style={styles.badge}>{totalBellCount > 9 ? "9+" : totalBellCount}</span>
            )}
          </button>

          {/* ── Dropdown Panel ── */}
          {showPanel && (
            <div
              style={{
                ...styles.panel,
                ...(isMobile
                  ? { position: "fixed", top: "68px", left: "10px", right: "10px", width: "auto" }
                  : {}),
              }}
            >

              {/* Panel Header */}
              <div style={styles.panelHeader}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <FaBell style={{ color: "#fbbf24" }} />
                  <span style={{ fontWeight: 700, color: "#fff", fontSize: 15 }}>
                    Reminders &amp; Due Alerts
                  </span>
                  {totalBellCount > 0 && !acceptedMsg && (
                    <span style={styles.countPill}>{totalBellCount}</span>
                  )}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {totalBellCount > 0 && !acceptedMsg && (
                    <button style={styles.clearBtn} onClick={handleClearAll}>Clear All</button>
                  )}
                  <button style={styles.closeBtn} onClick={() => setShowPanel(false)}>
                    <FaTimes />
                  </button>
                </div>
              </div>

              {/* ── Accepted Success Banner (shown inside panel) ── */}
              {acceptedMsg && (
                <div style={styles.acceptedBanner}>
                  {/* Icon */}
                  <div style={styles.acceptedIconWrap}>
                    <FaCheck style={{ color: "#fff", fontSize: 20 }} />
                  </div>
                  {/* Text */}
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15, color: "#fff" }}>
                      Customer Accepted! ✅
                    </div>
                    <div style={{ fontSize: 13, color: "rgba(255,255,255,0.75)", marginTop: 2 }}>
                      <strong style={{ color: "#86efac" }}>{acceptedMsg.name}</strong> has been marked as Visited.
                    </div>
                  </div>
                  {/* Auto-close progress bar */}
                  <div style={styles.progressTrack}>
                    <div style={styles.progressBar} />
                  </div>
                </div>
              )}

              {/* ── Notification List ── */}
              {!acceptedMsg && (
                <div style={styles.panelBody}>
                  {totalBellCount === 0 ? (
                    <div style={styles.emptyState}>
                      <FaCheckCircle style={{ fontSize: 32, color: "#22c55e", marginBottom: 8 }} />
                      <div style={{ color: "#6b7280", fontSize: 14 }}>All caught up! No active reminders or payment dues.</div>
                    </div>
                  ) : (
                    <>
                      {visiblePayments.map((p) => {
                        const cfg = notifColors[p._dueBucket] || notifColors.upcoming;
                        const dueLabel =
                          p._dueBucket === "overdue"
                            ? `${Math.abs(p.days_until_due || 0)}d OVERDUE`
                            : p._dueBucket === "today"
                              ? "DUE TODAY"
                              : `IN ${p.days_until_due || 0}D`;
                        return (
                          <div key={`pay-${p.id}`} style={{ ...styles.notifItem, background: cfg.bg, borderLeft: `3px solid ${cfg.color}` }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                                <span style={{ color: cfg.color, fontSize: 14 }}>{cfg.icon}</span>
                                <span style={{ fontWeight: 700, color: "#fff", fontSize: 13.5 }}>{p.description}</span>
                                <span style={{ ...styles.typeBadge, background: cfg.color }}>{dueLabel}</span>
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#9ca3af", fontSize: 12, marginBottom: 3, flexWrap: "wrap" }}>
                                <FaCalendarAlt style={{ color: cfg.color }} />
                                <span>Due: <strong style={{ color: "#d1d5db" }}>{formatDate(p.due_date)}</strong></span>
                                <span style={{ color: "#38bdf8" }}>{p.category || "General"}</span>
                              </div>
                              <div style={{ color: "#fbbf24", fontSize: 12, fontWeight: 700 }}>
                                Pending: S${(parseFloat(p.pending_amount) || 0).toFixed(2)}
                              </div>
                            </div>
                            <button style={styles.dismissBtn} onClick={() => handleDismissPayment(p.id)} title="Dismiss">
                              <FaTimes />
                            </button>
                          </div>
                        );
                      })}

                      {visible.map((n) => {
                        const type = getNotifType(n);
                        const cfg = notifColors[type];
                        return (
                          <div key={`enq-${n.id}`} style={{ ...styles.notifItem, background: cfg.bg, borderLeft: `3px solid ${cfg.color}` }}>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                                <span style={{ color: cfg.color, fontSize: 14 }}>{cfg.icon}</span>
                                <span style={{ fontWeight: 700, color: "#fff", fontSize: 14 }}>{n.customer_name}</span>
                                <span style={{ ...styles.typeBadge, background: cfg.color }}>{cfg.label}</span>
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#9ca3af", fontSize: 12, marginBottom: 4 }}>
                                <FaCalendarAlt style={{ color: cfg.color }} />
                                Meet-up: <strong style={{ color: "#d1d5db" }}>{formatDate(n.meetup_date)}</strong>
                                {n.is_coming_today && (
                                  <span style={{ color: "#22c55e", fontWeight: 700, marginLeft: 4 }}>✅ Confirmed</span>
                                )}
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#9ca3af", fontSize: 12 }}>
                                <FaPhone style={{ color: "#4da6ff" }} />
                                <span>{n.contact_number}</span>
                                {n.work_interest && (
                                  <span style={{ color: "#a855f7", marginLeft: 6 }}>{n.work_interest}</span>
                                )}
                              </div>
                            </div>
                            <button style={styles.dismissBtn} onClick={() => handleDismiss(n.id)} title="Dismiss">
                              <FaTimes />
                            </button>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}

              {/* Footer */}
              {!acceptedMsg && totalBellCount > 0 && (
                <div style={{ ...styles.panelFooter, display: "flex", gap: 8, justifyContent: "space-between", flexWrap: "wrap" }}>
                  {visiblePayments.length > 0 && (
                    <button style={styles.viewAllBtn} onClick={() => { navigate("/payment-tracking"); setShowPanel(false); }}>
                      Payment Tracking →
                    </button>
                  )}
                  {visible.length > 0 && (
                    <button style={styles.viewAllBtn} onClick={() => { navigate("/reminders"); setShowPanel(false); }}>
                      View All Reminders →
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* User */}
        <div
          style={{ ...styles.userSection, padding: isMobile ? "6px 8px" : "6px 12px" }}
          title={user?.username || "Admin"}
        >
          <FaUserCircle />
          {!isMobile && <span style={styles.username}>{user?.username || "Admin"}</span>}
        </div>

        {/* Logout */}
        <button
          style={{ ...styles.logoutBtn, padding: isMobile ? "6px 10px" : "6px 14px" }}
          onClick={handleLogout}
          title="Logout"
          aria-label="Logout"
        >
          <FaSignOutAlt />
          {!isMobile && "Logout"}
        </button>
      </div>
    </div>
  );
};

// ───────────────── Styles ─────────────────
const styles = {
  header: {
    position: "fixed", top: 0, left: 0, right: 0, height: "65px",
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "0 25px", background: "rgba(17,24,39,0.97)",
    backdropFilter: "blur(14px)", boxShadow: "0 2px 20px rgba(0,0,0,0.5)",
    zIndex: 2000, color: "#fff",
  },
  left: { display: "flex", alignItems: "center", gap: "18px" },
  toggleBtn: { cursor: "pointer", fontSize: "20px", color: "#4da6ff" },
  title: { margin: 0, fontWeight: "700", fontSize: "18px", letterSpacing: "0.5px", color: "#fff" },
  right: { display: "flex", alignItems: "center", gap: "14px" },

  bellBtn: {
    position: "relative", border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10,
    padding: "8px 11px", cursor: "pointer", display: "flex", alignItems: "center",
    transition: "background 0.2s",
  },
  badge: {
    position: "absolute", top: -5, right: -5,
    background: "linear-gradient(135deg, #ef4444, #fbbf24)",
    color: "#fff", borderRadius: "50%", width: 18, height: 18,
    fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center",
    boxShadow: "0 0 8px rgba(239,68,68,0.6)",
    animation: "bellPulse 1.5s ease-in-out infinite",
  },

  panel: {
    position: "absolute", top: "calc(100% + 10px)", right: 0,
    width: 380, background: "linear-gradient(135deg, #111827, #1a2235)",
    border: "1px solid rgba(77,166,255,0.2)", borderRadius: 16,
    boxShadow: "0 20px 60px rgba(0,0,0,0.7)", zIndex: 3000,
    overflow: "hidden", animation: "dropIn 0.2s ease",
  },
  panelHeader: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "14px 16px", borderBottom: "1px solid rgba(255,255,255,0.08)",
    background: "rgba(0,0,0,0.2)",
  },
  countPill: {
    background: "rgba(251,191,36,0.2)", color: "#fbbf24",
    borderRadius: 20, padding: "2px 8px", fontSize: 11, fontWeight: 700,
  },
  clearBtn: {
    background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.3)",
    color: "#ef4444", borderRadius: 6, cursor: "pointer", fontSize: 12, padding: "4px 10px",
  },
  closeBtn: {
    background: "rgba(255,255,255,0.08)", border: "none", color: "#9ca3af",
    borderRadius: 6, cursor: "pointer", padding: "4px 8px", fontSize: 14,
  },

  // ── Accepted Banner ──
  acceptedBanner: {
    margin: 12,
    background: "linear-gradient(135deg, #14532d, #166534)",
    border: "1px solid rgba(34,197,94,0.4)",
    borderRadius: 12,
    padding: "16px",
    display: "flex",
    alignItems: "flex-start",
    gap: 14,
    position: "relative",
    overflow: "hidden",
    animation: "fadeIn 0.3s ease",
  },
  acceptedIconWrap: {
    background: "rgba(34,197,94,0.3)",
    borderRadius: "50%",
    width: 44, height: 44,
    display: "flex", alignItems: "center", justifyContent: "center",
    flexShrink: 0,
    border: "2px solid rgba(34,197,94,0.5)",
  },
  // progress bar absolutely inside acceptedBanner
  progressTrack: {
    position: "absolute", bottom: 0, left: 0, right: 0,
    height: 3, background: "rgba(255,255,255,0.1)",
  },
  progressBar: {
    height: "100%", background: "#86efac",
    animation: "toastProgress 3s linear forwards",
  },

  panelBody: { maxHeight: 360, overflowY: "auto", padding: "8px" },
  notifItem: {
    display: "flex", alignItems: "flex-start", gap: 12,
    borderRadius: 10, padding: "10px 12px", marginBottom: 6,
  },
  typeBadge: {
    fontSize: 9, fontWeight: 800, letterSpacing: 0.5, color: "#000",
    padding: "2px 6px", borderRadius: 4,
  },
  dismissBtn: {
    background: "rgba(255,255,255,0.06)", border: "none", color: "#6b7280",
    borderRadius: 6, cursor: "pointer", padding: "4px 7px", fontSize: 11,
    flexShrink: 0,
  },
  emptyState: { textAlign: "center", padding: "30px 16px" },
  panelFooter: { padding: "10px 16px", borderTop: "1px solid rgba(255,255,255,0.08)" },
  viewAllBtn: {
    width: "100%", background: "linear-gradient(135deg, #4da6ff22, #a855f722)",
    border: "1px solid rgba(77,166,255,0.3)", color: "#4da6ff",
    borderRadius: 8, padding: "9px", cursor: "pointer", fontWeight: 600, fontSize: 13,
  },

  userSection: {
    display: "flex", alignItems: "center", gap: "8px",
    backgroundColor: "#1f2937", padding: "6px 12px", borderRadius: "20px",
  },
  username: { fontSize: "14px", color: "#fff" },
  logoutBtn: {
    display: "flex", alignItems: "center", gap: "6px",
    padding: "6px 14px", backgroundColor: "#ef4444", color: "#fff",
    border: "none", borderRadius: "20px", cursor: "pointer", fontWeight: "500",
  },
  sgClockBtn: {
    display: "flex", alignItems: "center", gap: 8,
    border: "1px solid rgba(255,255,255,0.12)", borderRadius: 10,
    padding: "7px 12px", cursor: "pointer", transition: "background 0.2s",
    whiteSpace: "nowrap",
  },
  calPanel: {
    position: "absolute", top: "calc(100% + 10px)", right: 0,
    width: 310, background: "linear-gradient(135deg, #111827, #1a2235)",
    border: "1px solid rgba(77,166,255,0.25)", borderRadius: 16,
    boxShadow: "0 20px 60px rgba(0,0,0,0.7)", zIndex: 3000,
    overflow: "hidden",
  },
  calHeader: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "12px 14px", borderBottom: "1px solid rgba(255,255,255,0.08)",
    background: "rgba(0,0,0,0.25)",
  },
  calNavBtn: {
    background: "rgba(255,255,255,0.08)", border: "none", color: "#cbd5e1",
    borderRadius: 6, cursor: "pointer", padding: "5px 8px", fontSize: 11,
    display: "flex", alignItems: "center",
  },
  calTodayBtn: {
    background: "rgba(77,166,255,0.18)", border: "1px solid rgba(77,166,255,0.35)",
    color: "#4da6ff", borderRadius: 6, cursor: "pointer", padding: "3px 8px",
    fontSize: 11, fontWeight: 700,
  },
  calGrid: {
    display: "grid", gridTemplateColumns: "repeat(7, 1fr)",
    gap: 4, padding: "12px 14px",
  },
  calDayHead: {
    textAlign: "center", fontSize: 10, fontWeight: 700,
    color: "#64748b", textTransform: "uppercase", paddingBottom: 4,
  },
  calDayCell: {
    textAlign: "center", padding: "6px 0", borderRadius: 8,
    fontSize: 12, color: "#cbd5e1", fontWeight: 500,
  },
  calDayToday: {
    background: "linear-gradient(135deg, #2563eb, #4da6ff)",
    color: "#fff", fontWeight: 800,
    boxShadow: "0 0 10px rgba(77,166,255,0.45)",
  },
  calFooter: {
    display: "flex", justifyContent: "space-between", alignItems: "center",
    padding: "9px 14px", borderTop: "1px solid rgba(255,255,255,0.08)",
    background: "rgba(0,0,0,0.2)", fontSize: 11, color: "#94a3b8",
  },
};

export default Header;