// ServiceBillView.jsx - Dark Slate UI matching PowerQMax
import React, { useState, useEffect } from "react";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import {
  FaReceipt,
  FaSearch,
  FaSyncAlt,
  FaEye,
  FaPrint,
  FaPaperclip,
  FaTimes,
  FaChevronDown,
  FaChevronRight,
  FaPlus,
  FaCheckCircle,
  FaClock,
  FaFileDownload,
} from "react-icons/fa";

const API_BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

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

const ServiceBillView = () => {
  const navigate = useNavigate();
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [expandedRows, setExpandedRows] = useState({});

  // View Modal
  const [selectedBill, setSelectedBill] = useState(null);
  const [showModal, setShowModal] = useState(false);

  useEffect(() => {
    fetchBills();
  }, []);

  const fetchBills = async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch service bills
      const res = await axios.get(`${API_BASE_URL}/api/service-bills?per_page=100`);
      let list = [];
      if (res.data?.bills && Array.isArray(res.data.bills)) {
        list = res.data.bills;
      } else if (Array.isArray(res.data)) {
        list = res.data;
      }
      setBills(list);
    } catch (err) {
      console.error("Error fetching service bills:", err);
      // Fallback: try standard bills
      try {
        const res2 = await axios.get(`${API_BASE_URL}/api/billing/bills?per_page=100`);
        setBills(res2.data?.bills || []);
      } catch (e) {
        setError("Failed to load service bills.");
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleRow = (billId) => {
    setExpandedRows((prev) => ({
      ...prev,
      [billId]: !prev[billId],
    }));
  };

  const handleViewBill = async (bill) => {
    try {
      const res = await axios.get(`${API_BASE_URL}/api/service-bills/${bill.id}`);
      setSelectedBill(res.data || bill);
    } catch {
      setSelectedBill(bill);
    }
    setShowModal(true);
  };

  const printModalBill = () => {
    window.print();
  };

  const filteredBills = bills.filter((b) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (b.billNumber && b.billNumber.toLowerCase().includes(q)) ||
      (b.customerName && b.customerName.toLowerCase().includes(q)) ||
      (b.customerPhone && b.customerPhone.toLowerCase().includes(q));

    if (!matchesSearch) return false;

    if (statusFilter === "all") return true;
    const stat = (b.paymentStatus || "").toLowerCase();
    if (statusFilter === "paid") return stat === "paid";
    if (statusFilter === "pending") return stat === "pending";
    if (statusFilter === "partial") return stat === "partial";

    return true;
  });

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
      const s = (status || "").toLowerCase();
      const isPaid = s === "paid";
      const isPending = s === "pending";
      return {
        padding: "3px 10px",
        borderRadius: "12px",
        fontSize: "11px",
        fontWeight: "600",
        textTransform: "capitalize",
        display: "inline-flex",
        alignItems: "center",
        gap: "4px",
        backgroundColor: isPaid
          ? "rgba(16,185,129,0.15)"
          : isPending
          ? "rgba(245,158,11,0.15)"
          : "rgba(59,130,246,0.15)",
        color: isPaid ? "#10b981" : isPending ? "#f59e0b" : "#3b82f6",
        border: `1px solid ${
          isPaid
            ? "rgba(16,185,129,0.3)"
            : isPending
            ? "rgba(245,158,11,0.3)"
            : "rgba(59,130,246,0.3)"
        }`,
      };
    },
    btnAction: {
      backgroundColor: "#334155",
      color: "#ffffff",
      border: "none",
      padding: "6px 10px",
      borderRadius: "6px",
      cursor: "pointer",
      fontSize: "12px",
      display: "inline-flex",
      alignItems: "center",
      gap: "4px",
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
    modalCard: {
      backgroundColor: "#1e293b",
      border: "1px solid #475569",
      borderRadius: "14px",
      width: "100%",
      maxWidth: "680px",
      maxHeight: "90vh",
      overflowY: "auto",
      padding: "24px",
      boxShadow: "0 20px 40px rgba(0,0,0,0.5)",
    },
  };

  return (
    <div style={styles.container}>
      <style>
        {`
          @media print {
            body { background: #fff !important; color: #000 !important; }
            .no-print { display: none !important; }
            #printable-view-bill { display: block !important; padding: 20px; color: #000 !important; }
          }
        `}
      </style>

      {/* Header */}
      <div style={styles.header} className="no-print">
        <div>
          <h2 style={styles.title}>
            <FaReceipt color="#3b82f6" /> Service Bills History
          </h2>
          <p style={styles.subtitle}>
            Browse, inspect, and reprint all issued service bills and receipts (SGD $)
          </p>
        </div>
        <div style={{ display: "flex", gap: "10px" }}>
          <button
            onClick={fetchBills}
            style={{
              ...styles.btnAction,
              padding: "8px 14px",
              backgroundColor: "#334155",
            }}
            title="Refresh list"
          >
            <FaSyncAlt /> Refresh
          </button>
          <button
            onClick={() => navigate("/service")}
            style={{
              ...styles.btnAction,
              padding: "8px 16px",
              backgroundColor: "#2563eb",
              fontWeight: "600",
            }}
          >
            <FaPlus /> Create Service Bill
          </button>
        </div>
      </div>

      {/* Controls */}
      <div style={styles.controlsRow} className="no-print">
        <div style={styles.searchBox}>
          <FaSearch color="#64748b" />
          <input
            type="text"
            placeholder="Search by bill #, customer name, phone..."
            style={styles.searchInput}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div style={styles.filterTabs}>
          {["all", "paid", "pending", "partial"].map((st) => (
            <button
              key={st}
              style={styles.filterTab(statusFilter === st)}
              onClick={() => setStatusFilter(st)}
            >
              {st === "all" ? "All Bills" : st.charAt(0).toUpperCase() + st.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div style={styles.card} className="no-print">
        {loading ? (
          <div style={{ padding: "60px", textAlign: "center", color: "#94a3b8" }}>
            Loading service bills...
          </div>
        ) : filteredBills.length > 0 ? (
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={{ ...styles.th, width: "30px" }}></th>
                <th style={styles.th}>Bill #</th>
                <th style={styles.th}>Customer</th>
                <th style={styles.th}>Date</th>
                <th style={styles.th}>Payment Method</th>
                <th style={styles.th}>Status</th>
                <th style={styles.th}>Attachment</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Total (SGD)</th>
                <th style={{ ...styles.th, textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredBills.map((b) => {
                const isExpanded = !!expandedRows[b.id];
                const items = b.items || [];

                return (
                  <React.Fragment key={b.id}>
                    <tr>
                      <td style={{ ...styles.td, textAlign: "center" }}>
                        {items.length > 0 && (
                          <button
                            onClick={() => toggleRow(b.id)}
                            style={{
                              background: "none",
                              border: "none",
                              color: "#94a3b8",
                              cursor: "pointer",
                              padding: "4px",
                            }}
                          >
                            {isExpanded ? <FaChevronDown size={11} /> : <FaChevronRight size={11} />}
                          </button>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span style={{ fontWeight: "600", color: "#38bdf8" }}>
                          {b.billNumber || `BILL-${b.id}`}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <div style={{ fontWeight: "600", color: "#ffffff" }}>
                          {b.customerName || "Walk-in Customer"}
                        </div>
                        {b.customerPhone && (
                          <div style={{ fontSize: "11px", color: "#94a3b8" }}>
                            {b.customerPhone}
                          </div>
                        )}
                      </td>
                      <td style={styles.td}>
                        <span style={{ color: "#94a3b8" }}>{formatDate(b.createdAt)}</span>
                      </td>
                      <td style={styles.td}>
                        <span style={{ textTransform: "capitalize", color: "#cbd5e1" }}>
                          {b.paymentMethod || "Cash"}
                        </span>
                      </td>
                      <td style={styles.td}>
                        <span style={styles.badge(b.paymentStatus)}>
                          {b.paymentStatus === "paid" && <FaCheckCircle size={10} />}
                          {b.paymentStatus === "pending" && <FaClock size={10} />}
                          {b.paymentStatus || "Pending"}
                        </span>
                      </td>
                      <td style={styles.td}>
                        {b.attachment ? (
                          <a
                            href={`${API_BASE_URL}${b.attachment}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{
                              color: "#38bdf8",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                              fontSize: "12px",
                              textDecoration: "none",
                            }}
                          >
                            <FaPaperclip size={11} /> View File
                          </a>
                        ) : (
                          <span style={{ color: "#64748b", fontSize: "11px" }}>None</span>
                        )}
                      </td>
                      <td style={{ ...styles.td, textAlign: "right", fontWeight: "700", color: "#ffffff" }}>
                        {formatSGD(b.total)}
                      </td>
                      <td style={{ ...styles.td, textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: "6px" }}>
                          <button
                            style={{ ...styles.btnAction, backgroundColor: "#2563eb" }}
                            onClick={() => handleViewBill(b)}
                            title="Inspect details"
                          >
                            <FaEye /> View
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expandable itemized services row */}
                    {isExpanded && items.length > 0 && (
                      <tr style={{ backgroundColor: "#0f172a" }}>
                        <td colSpan="9" style={{ padding: "12px 24px" }}>
                          <div style={{ fontSize: "12px", fontWeight: "600", color: "#94a3b8", marginBottom: "8px" }}>
                            Itemized Services ({items.length}):
                          </div>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                            <thead>
                              <tr style={{ color: "#64748b", borderBottom: "1px solid #334155" }}>
                                <th style={{ textAlign: "left", padding: "4px 8px" }}>Service Name</th>
                                <th style={{ textAlign: "left", padding: "4px 8px" }}>Description</th>
                                <th style={{ textAlign: "center", padding: "4px 8px" }}>Qty</th>
                                <th style={{ textAlign: "right", padding: "4px 8px" }}>Price</th>
                                <th style={{ textAlign: "right", padding: "4px 8px" }}>Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {items.map((it, idx) => (
                                <tr key={idx} style={{ borderBottom: "1px solid rgba(51, 65, 85, 0.4)" }}>
                                  <td style={{ padding: "6px 8px", color: "#e2e8f0", fontWeight: "500" }}>
                                    {it.service_name || it.product_name || "Service"}
                                  </td>
                                  <td style={{ padding: "6px 8px", color: "#94a3b8" }}>
                                    {it.service_description || "—"}
                                  </td>
                                  <td style={{ padding: "6px 8px", textAlign: "center", color: "#cbd5e1" }}>
                                    {it.quantity || 1}
                                  </td>
                                  <td style={{ padding: "6px 8px", textAlign: "right", color: "#cbd5e1" }}>
                                    {formatSGD(it.price || it.sell_price)}
                                  </td>
                                  <td style={{ padding: "6px 8px", textAlign: "right", color: "#ffffff", fontWeight: "600" }}>
                                    {formatSGD(it.total || (it.price || it.sell_price) * (it.quantity || 1))}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div style={{ padding: "60px", textAlign: "center", color: "#94a3b8" }}>
            No service bills found matching your filter.
          </div>
        )}
      </div>

      {/* View Bill Modal */}
      {showModal && selectedBill && (
        <div style={styles.modalOverlay} className="no-print">
          <div style={styles.modalCard}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <h3 style={{ margin: 0, fontSize: "17px", color: "#ffffff", display: "flex", alignItems: "center", gap: "8px" }}>
                <FaReceipt color="#3b82f6" /> Service Bill: {selectedBill.billNumber || selectedBill.bill_number}
              </h3>
              <div style={{ display: "flex", gap: "8px" }}>
                <button
                  onClick={printModalBill}
                  style={{ ...styles.btnAction, backgroundColor: "#2563eb" }}
                >
                  <FaPrint /> Print Bill
                </button>
                <button
                  onClick={() => setShowModal(false)}
                  style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer", fontSize: "18px" }}
                >
                  <FaTimes />
                </button>
              </div>
            </div>

            {/* Bill Details */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px", backgroundColor: "#0f172a", padding: "14px", borderRadius: "10px", border: "1px solid #334155", marginBottom: "16px", fontSize: "12px" }}>
              <div>
                <div><strong style={{ color: "#94a3b8" }}>Customer:</strong> {selectedBill.customerName || selectedBill.customer_name}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Phone:</strong> {selectedBill.customerPhone || selectedBill.customer_phone || "—"}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Email:</strong> {selectedBill.customerEmail || selectedBill.customer_email || "—"}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Address:</strong> {selectedBill.customerAddress || selectedBill.customer_address || "—"}</div>
              </div>
              <div>
                <div><strong style={{ color: "#94a3b8" }}>Date:</strong> {formatDate(selectedBill.createdAt || selectedBill.created_at)}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Payment Mode:</strong> {selectedBill.paymentMethod || selectedBill.payment_method || "Cash"}</div>
                <div style={{ marginTop: "4px" }}><strong style={{ color: "#94a3b8" }}>Payment Status:</strong> {selectedBill.paymentStatus || selectedBill.payment_status || "Paid"}</div>
                {selectedBill.attachment && (
                  <div style={{ marginTop: "6px" }}>
                    <a
                      href={`${API_BASE_URL}${selectedBill.attachment}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "#38bdf8", display: "inline-flex", alignItems: "center", gap: "4px", textDecoration: "none" }}
                    >
                      <FaPaperclip /> Download Attached Bill
                    </a>
                  </div>
                )}
              </div>
            </div>

            {/* Itemized Services Table */}
            <div style={{ border: "1px solid #334155", borderRadius: "8px", overflow: "hidden", marginBottom: "16px" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    <th style={styles.th}>Service Item</th>
                    <th style={{ ...styles.th, textAlign: "center" }}>Qty</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Rate</th>
                    <th style={{ ...styles.th, textAlign: "right" }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(selectedBill.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td style={styles.td}>
                        <div style={{ fontWeight: "600", color: "#ffffff" }}>{it.service_name || it.product_name || "Service"}</div>
                        {it.service_description && <div style={{ fontSize: "11px", color: "#94a3b8" }}>{it.service_description}</div>}
                      </td>
                      <td style={{ ...styles.td, textAlign: "center" }}>{it.quantity || 1}</td>
                      <td style={{ ...styles.td, textAlign: "right" }}>{formatSGD(it.price || it.sell_price)}</td>
                      <td style={{ ...styles.td, textAlign: "right", fontWeight: "600" }}>
                        {formatSGD(it.total || (it.price || it.sell_price) * (it.quantity || 1))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Financial Summary */}
            <div style={{ backgroundColor: "#0f172a", padding: "14px", borderRadius: "8px", border: "1px solid #334155", fontSize: "13px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: "#94a3b8" }}>
                <span>Subtotal:</span>
                <span>{formatSGD(selectedBill.subtotal || selectedBill.total)}</span>
              </div>
              {selectedBill.discount > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: "#f87171" }}>
                  <span>Discount:</span>
                  <span>-{formatSGD(selectedBill.discount)}</span>
                </div>
              )}
              {selectedBill.tax > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px", color: "#94a3b8" }}>
                  <span>Tax / GST:</span>
                  <span>{formatSGD(selectedBill.tax)}</span>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", paddingTop: "8px", borderTop: "1px solid #334155", fontSize: "16px", fontWeight: "700", color: "#38bdf8" }}>
                <span>Grand Total (SGD):</span>
                <span>{formatSGD(selectedBill.total)}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ServiceBillView;
