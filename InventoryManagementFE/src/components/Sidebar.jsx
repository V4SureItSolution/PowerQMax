import React, { useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  FaTachometerAlt,
  FaBoxOpen,
  FaFileInvoice,
  FaFileAlt,
  FaTruck,
  FaList,
  FaArrowDown,
  FaTags,
  FaExclamationTriangle,
  FaArrowUp,
  FaClipboardList,
  FaFileInvoiceDollar,
  FaUsers,
  FaBoxes,
  FaShoppingCart,
  FaUserCheck,
  FaUserCog,
  FaCog,
  FaPercent,
  FaClipboardCheck,
  FaCheckCircle,
  FaShieldAlt,
  FaPlusCircle,
  FaListAlt,
  FaMoneyBillWave,
  FaUserPlus,
  FaUserTag,
  FaCalendarCheck,
  FaBuilding,
  FaPhoneAlt,
  FaUserCircle,
  FaFileContract,
  FaReceipt,
  FaChartLine,
  FaBell,
  FaMoneyCheckAlt,
  FaStar,
  FaUserTie,
  FaChevronDown,
  FaChevronRight,
} from "react-icons/fa";

const Sidebar = ({ isOpen, isMobile = false, onClose }) => {
  const HEADER_HEIGHT = "65px";
  const location = useLocation();
  const [hrmsOpen, setHrmsOpen] = useState(true);
  const showLabels = isMobile ? true : isOpen;

  // Get user and permissions from localStorage
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const userPermissions = user?.permissions || [];
  const userType = user?.user_type || "";

  // Helper to check if a submodule is permitted
  const hasPermission = (submodule_id) => {
    // Case-insensitive check for Admin role or fallback to admin email
    const isAdmin = userType?.toLowerCase() === 'admin' || user?.email === 'admin@m3cars.com';

    if (isAdmin) return true;

    // For other roles, check the permissions array
    if (!Array.isArray(userPermissions)) return false;

    // Quotation approval permission can inherit from quotations if not explicitly set
    if (submodule_id === "quotation_approval") {
      const hasDirect = userPermissions.some(p => p.submodule_id === "quotation_approval" && p.view === true);
      if (hasDirect) return true;
      return userPermissions.some(p => p.submodule_id === "quotations" && p.view === true);
    }

    // Progress claim inherits from quotation_approval or quotations
    if (submodule_id === "progress_claim") {
      const hasDirect = userPermissions.some(p => p.submodule_id === "progress_claim" && p.view === true);
      if (hasDirect) return true;
      return userPermissions.some(p => (p.submodule_id === "quotation_approval" || p.submodule_id === "quotations") && p.view === true);
    }

    // Delivery orders permission can also inherit from invoices/quotations if not explicitly set
    if (submodule_id === "delivery_orders") {
      const hasDirect = userPermissions.some(p => p.submodule_id === "delivery_orders" && p.view === true);
      if (hasDirect) return true;
      return userPermissions.some(p => (p.submodule_id === "invoices" || p.submodule_id === "quotations") && p.view === true);
    }

    // Purchase orders permission can also inherit from invoices/quotations/supplier_list if not explicitly set
    if (submodule_id === "purchase_orders") {
      const hasDirect = userPermissions.some(p => p.submodule_id === "purchase_orders" && p.view === true);
      if (hasDirect) return true;
      return userPermissions.some(p => (p.submodule_id === "invoices" || p.submodule_id === "quotations" || p.submodule_id === "supplier_list") && p.view === true);
    }

    // Purchase bills permission can also inherit from invoices/progress_claim if not explicitly set
    if (submodule_id === "purchase_bills") {
      const hasDirect = userPermissions.some(p => p.submodule_id === "purchase_bills" && p.view === true);
      if (hasDirect) return true;
      return userPermissions.some(p => (p.submodule_id === "invoices" || p.submodule_id === "progress_claim") && p.view === true);
    }

    // Payment tracking permission can inherit from supplier_list, add_supplier, or invoices if not explicitly set
    if (submodule_id === "payment_tracking") {
      const hasDirect = userPermissions.some(p => p.submodule_id === "payment_tracking" && p.view === true);
      if (hasDirect) return true;
      return userPermissions.some(p => (p.submodule_id === "supplier_list" || p.submodule_id === "add_supplier" || p.submodule_id === "invoices") && p.view === true);
    }

    const perm = userPermissions.find(p => p.submodule_id === submodule_id);
    return perm ? perm.view === true : false;
  };

  // Helper to check if a section should be visible
  const isSectionVisible = (submodule_ids) => {
    const isAdmin = userType?.toLowerCase() === 'admin' || user?.email === 'admin@m3cars.com';
    if (isAdmin) return true;
    return submodule_ids.some(id => hasPermission(id));
  };

  const styles = {
    sidebar: {
      width: isMobile ? "245px" : isOpen ? "230px" : "60px",
      height: `calc(100vh - ${HEADER_HEIGHT})`,
      background: "linear-gradient(180deg, #111827, #0f172a)",
      color: "#fff",
      padding: "20px 8px",
      position: "fixed",
      top: HEADER_HEIGHT,
      left: 0,
      transform: isMobile ? (isOpen ? "translateX(0)" : "translateX(-100%)") : "translateX(0)",
      zIndex: 2500,
      transition: "all 0.3s ease",
      overflowY: "auto",
      overflowX: "hidden",
      display: "flex",
      flexDirection: "column",
      boxShadow: isMobile && !isOpen ? "none" : "4px 0 20px rgba(0,0,0,0.45)",
      scrollbarWidth: "thin",
      scrollbarColor: "#4da6ff #1f2937",
      boxSizing: "border-box",
    },

    logoSection: {
      marginBottom: "25px",
      fontSize: showLabels ? "18px" : "14px",
      fontWeight: "600",
      letterSpacing: "1px",
      textAlign: "center",
      padding: "8px 4px",
      color: "#4da6ff",
      borderBottom: "1px solid rgba(77, 166, 255, 0.2)",
      whiteSpace: "nowrap",
      transition: "all 0.3s ease",
    },

    navContainer: {
      display: "flex",
      flexDirection: "column",
      gap: "4px",
      flex: 1,
    },

    link: {
      display: "flex",
      alignItems: "center",
      justifyContent: showLabels ? "flex-start" : "center",
      gap: "12px",
      padding: "10px 12px",
      color: "#9ca3af",
      textDecoration: "none",
      borderRadius: "8px",
      transition: "all 0.2s ease",
      fontSize: "14px",
      fontWeight: "500",
      whiteSpace: "nowrap",
      minHeight: "40px",
    },

    activeLink: {
      background: "rgba(77, 166, 255, 0.15)",
      color: "#4da6ff",
    },

    icon: {
      fontSize: "18px",
      minWidth: "20px",
    },

    text: {
      display: showLabels ? "inline" : "none",
      opacity: showLabels ? 1 : 0,
      transition: "opacity 0.2s ease",
    },

    divider: {
      height: "1px",
      background: "rgba(255,255,255,0.1)",
      margin: "12px 0",
    },

    sectionTitle: {
      fontSize: "11px",
      fontWeight: "600",
      textTransform: "uppercase",
      letterSpacing: "0.5px",
      color: "#6b7280",
      padding: "8px 12px 4px",
      display: showLabels ? "block" : "none",
    },
  };

  // Custom scrollbar styles for webkit browsers
  const scrollbarStyles = `
    .sidebar::-webkit-scrollbar {
      width: 4px;
    }
    .sidebar::-webkit-scrollbar-track {
      background: #1f2937;
    }
    .sidebar::-webkit-scrollbar-thumb {
      background: #4da6ff;
      border-radius: 4px;
    }
    .sidebar::-webkit-scrollbar-thumb:hover {
      background: #3b82f6;
    }
  `;

  const getLinkStyle = ({ isActive }) =>
    isActive
      ? { ...styles.link, ...styles.activeLink }
      : styles.link;

  return (
    <>
      <style>{scrollbarStyles}</style>
      {isMobile && isOpen && (
        <div
          onClick={onClose}
          style={{
            position: "fixed",
            top: HEADER_HEIGHT,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(0, 0, 0, 0.55)",
            zIndex: 2499,
          }}
        />
      )}
      <div style={styles.sidebar} className="sidebar">
        <div style={styles.logoSection}>
          {showLabels ? "PowerQMax" : "PQM"}
        </div>

        <div
          style={styles.navContainer}
          onClick={(e) => {
            if (isMobile && e.target.closest("a") && onClose) {
              onClose();
            }
          }}
        >
          {/* Main Navigation */}
          {isSectionVisible(["dashboard"]) && (
            <>
              <div style={styles.sectionTitle}>Main</div>
              {hasPermission("dashboard") && (
                <NavLink to="/dashboard" style={getLinkStyle}>
                  <FaTachometerAlt style={styles.icon} />
                  <span style={styles.text}>Dashboard</span>
                </NavLink>
              )}
            </>
          )}

          {/* Billing Section */}
          {isSectionVisible(["service_bill", "service_bills", "quotations", "quotation_approval", "progress_claim", "invoices", "purchase_bills", "delivery_orders", "purchase_orders", "discount"]) && (
            <>
              <div style={styles.sectionTitle}>Billing</div>
              {hasPermission("service_bill") && (
                <NavLink to="/service" style={getLinkStyle}>
                  <FaShoppingCart style={styles.icon} />
                  <span style={styles.text}>Service Bill</span>
                </NavLink>
              )}

              {hasPermission("service_bills") && (
                <NavLink to="/serviceBillView" style={getLinkStyle}>
                  <FaFileContract style={styles.icon} />
                  <span style={styles.text}>Service Bill Summary</span>
                </NavLink>
              )}

              {hasPermission("quotations") && (
                <NavLink to="/quotation" style={getLinkStyle}>
                  <FaClipboardList style={styles.icon} />
                  <span style={styles.text}>Quotations</span>
                </NavLink>
              )}

              {hasPermission("progress_claim") && (
                <NavLink to="/progress-claim" style={getLinkStyle}>
                  <FaChartLine style={styles.icon} />
                  <span style={styles.text}>Progress Claims</span>
                </NavLink>
              )}

              {hasPermission("quotation_approval") && (
                <NavLink to="/quotation-approval" style={getLinkStyle}>
                  <FaCheckCircle style={styles.icon} />
                  <span style={styles.text}>Quotation Approval</span>
                </NavLink>
              )}

              {hasPermission("progress_claim") && (
                <NavLink to="/purchase-orders" style={getLinkStyle}>
                  <FaReceipt style={styles.icon} />
                  <span style={styles.text}>Purchase Order</span>
                </NavLink>
              )}

              {hasPermission("delivery_orders") && (
                <NavLink to="/delivery-order" style={getLinkStyle}>
                  <FaTruck style={styles.icon} />
                  <span style={styles.text}>Work Completion</span>
                </NavLink>
              )}

              {hasPermission("purchase_orders") && (
                <NavLink to="/purchase-order" style={getLinkStyle}>
                  <FaClipboardCheck style={styles.icon} />
                  <span style={styles.text}>Purchase Order Summary</span>
                </NavLink>
              )}

              {hasPermission("invoices") && (
                <NavLink to="/invoice" style={getLinkStyle}>
                  <FaFileInvoiceDollar style={styles.icon} />
                  <span style={styles.text}>Invoices</span>
                </NavLink>
              )}

              {hasPermission("purchase_bills") && (
                <NavLink to="/company-purchase-bills" style={getLinkStyle}>
                  <FaReceipt style={styles.icon} />
                  <span style={styles.text}>Purchase Bills</span>
                </NavLink>
              )}

              <NavLink to="/gst-return" style={getLinkStyle}>
                <FaFileInvoice style={styles.icon} />
                <span style={styles.text}>GST Submission</span>
              </NavLink>
            </>
          )}

          {/* Suppliers Section */}
          {isSectionVisible(["add_supplier", "supplier_list", "payment_tracking", "user_type"]) && (
            <>
              <div style={styles.sectionTitle}>Suppliers</div>
              {hasPermission("add_supplier") && (
                <NavLink to="/supplier" style={getLinkStyle}>
                  <FaPlusCircle style={styles.icon} />
                  <span style={styles.text}>Add Supplier</span>
                </NavLink>
              )}

              {hasPermission("supplier_list") && (
                <NavLink to="/supplierList" style={getLinkStyle}>
                  <FaListAlt style={styles.icon} />
                  <span style={styles.text}>Supplier List</span>
                </NavLink>
              )}

              {hasPermission("payment_tracking") && (
                <NavLink to="/paymenttracking" style={getLinkStyle}>
                  <FaMoneyBillWave style={styles.icon} />
                  <span style={styles.text}>Payment Tracking</span>
                </NavLink>
              )}

              {hasPermission("user_type") && (
                <NavLink to="/usertype" style={getLinkStyle}>
                  <FaUserTag style={styles.icon} />
                  <span style={styles.text}>User Type</span>
                </NavLink>
              )}
            </>
          )}

          {/* HRMS Module */}
          {isSectionVisible(["employee", "attendance", "salary", "expense_claim"]) && (
            <>
              <div style={styles.sectionTitle}>HRMS</div>
              <div
                onClick={() => setHrmsOpen((prev) => !prev)}
                style={{
                  ...styles.link,
                  ...(location.pathname === "/hrms" ? styles.activeLink : {}),
                  cursor: "pointer",
                  justifyContent: isOpen ? "space-between" : "center",
                }}
              >
                <NavLink
                  to="/hrms"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "12px",
                    color: "inherit",
                    textDecoration: "none",
                    flex: 1,
                  }}
                >
                  <FaUserTie style={styles.icon} />
                  <span style={styles.text}>HRMS</span>
                </NavLink>
                {showLabels && (
                  hrmsOpen ? <FaChevronDown style={{ fontSize: "12px" }} /> : <FaChevronRight style={{ fontSize: "12px" }} />
                )}
              </div>

              {hrmsOpen && showLabels && (
                <div style={{ display: "flex", flexDirection: "column", gap: "2px", paddingLeft: "16px" }}>
                  {hasPermission("employee") && (
                    <NavLink
                      to="/hrms?tab=employee"
                      style={() =>
                        location.pathname === "/hrms" && (!location.search || location.search === "?tab=employee")
                          ? { ...styles.link, ...styles.activeLink, minHeight: "34px", fontSize: "13px" }
                          : { ...styles.link, minHeight: "34px", fontSize: "13px" }
                      }
                    >
                      <FaUserPlus style={{ ...styles.icon, fontSize: "14px" }} />
                      <span style={styles.text}>Employee Details</span>
                    </NavLink>
                  )}

                  {hasPermission("attendance") && (
                    <NavLink
                      to="/hrms?tab=attendance"
                      style={() =>
                        location.pathname === "/hrms" && location.search === "?tab=attendance"
                          ? { ...styles.link, ...styles.activeLink, minHeight: "34px", fontSize: "13px" }
                          : { ...styles.link, minHeight: "34px", fontSize: "13px" }
                      }
                    >
                      <FaCalendarCheck style={{ ...styles.icon, fontSize: "14px" }} />
                      <span style={styles.text}>Attendance</span>
                    </NavLink>
                  )}

                  {hasPermission("salary") && (
                    <NavLink
                      to="/hrms?tab=salary"
                      style={() =>
                        location.pathname === "/hrms" && location.search === "?tab=salary"
                          ? { ...styles.link, ...styles.activeLink, minHeight: "34px", fontSize: "13px" }
                          : { ...styles.link, minHeight: "34px", fontSize: "13px" }
                      }
                    >
                      <FaMoneyCheckAlt style={{ ...styles.icon, fontSize: "14px" }} />
                      <span style={styles.text}>Salary</span>
                    </NavLink>
                  )}

                  {hasPermission("expense_claim") && (
                    <NavLink
                      to="/hrms?tab=claim"
                      style={() =>
                        location.pathname === "/hrms" && location.search === "?tab=claim"
                          ? { ...styles.link, ...styles.activeLink, minHeight: "34px", fontSize: "13px" }
                          : { ...styles.link, minHeight: "34px", fontSize: "13px" }
                      }
                    >
                      <FaFileAlt style={{ ...styles.icon, fontSize: "14px" }} />
                      <span style={styles.text}>Staff Claim</span>
                    </NavLink>
                  )}
                </div>
              )}
            </>
          )}

          {/* Appraisal (below HRMS) */}
          {hasPermission("staff_appraisal") && (
            <NavLink to="/staff-appraisal" style={getLinkStyle}>
              <FaStar style={styles.icon} />
              <span style={styles.text}>Appraisal</span>
            </NavLink>
          )}

          {/* CRM Section */}
          {isSectionVisible(["reminders", "enquiries", "customer_details", "usersettings"]) && (
            <>
              <div style={styles.sectionTitle}>CRM</div>
              {(hasPermission("reminders") || hasPermission("enquiries")) && (
                <NavLink to="/reminders" style={getLinkStyle}>
                  <FaBell style={styles.icon} />
                  <span style={styles.text}>Reminders</span>
                </NavLink>
              )}

              {hasPermission("customer_details") && (
                <NavLink to="/customer" style={getLinkStyle}>
                  <FaUsers style={styles.icon} />
                  <span style={styles.text}>Customer Details</span>
                </NavLink>
              )}

              {hasPermission("usersettings") && (
                <NavLink to="/usersettings" style={getLinkStyle}>
                  <FaUserCog style={styles.icon} />
                  <span style={styles.text}>User Settings</span>
                </NavLink>
              )}
            </>
          )}
        </div>

        {showLabels && (
          <div style={{
            fontSize: "10px",
            color: "#6b7280",
            textAlign: "center",
            padding: "16px 0 8px",
            borderTop: "1px solid rgba(255,255,255,0.1)",
            marginTop: "auto"
          }}>
            v1.0.0
          </div>
        )}
      </div>
    </>
  );
};

export default Sidebar;
