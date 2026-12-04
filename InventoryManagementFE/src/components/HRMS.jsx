import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import {
  FaUsers,
  FaCalendarCheck,
  FaMoneyCheckAlt,
  FaFileAlt,
  FaStar,
} from "react-icons/fa";
import Employee from "./Employee";
import Attendance from "./Attendance";
import Salary from "./Salary";
import ExpenseClaim from "./ExpenseClaim";
import StaffAppraisal from "./StaffAppraisal";

const TABS = [
  { id: "employee",   label: "Employee Details", perm: "employee",        icon: FaUsers },
  { id: "attendance", label: "Attendance",       perm: "attendance",      icon: FaCalendarCheck },
  { id: "salary",     label: "Salary",           perm: "salary",          icon: FaMoneyCheckAlt },
  { id: "claim",      label: "Staff Claim",      perm: "expense_claim",   icon: FaFileAlt },
  { id: "appraisal",  label: "Appraisal",        perm: "staff_appraisal", icon: FaStar },
];

const HRMS = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const user = JSON.parse(localStorage.getItem("user") || "{}");
  const userType = user?.user_type || "";
  const userPermissions = user?.permissions || [];
  const isAdmin =
    userType?.toLowerCase() === "admin" || user?.email === "admin@m3cars.com";

  const hasPerm = (permId) => {
    if (isAdmin) return true;
    if (!Array.isArray(userPermissions)) return false;
    return userPermissions.some((p) => p.submodule_id === permId && p.view === true);
  };

  const visibleTabs = TABS.filter((t) => hasPerm(t.perm));
  const defaultTab = visibleTabs[0]?.id || "employee";

  const tabFromUrl = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState(
    visibleTabs.some((t) => t.id === tabFromUrl) ? tabFromUrl : defaultTab
  );

  useEffect(() => {
    if (tabFromUrl && visibleTabs.some((t) => t.id === tabFromUrl)) {
      setActiveTab(tabFromUrl);
    }
  }, [tabFromUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectTab = (id) => {
    setActiveTab(id);
    setSearchParams({ tab: id });
  };

  const renderContent = () => {
    switch (activeTab) {
      case "employee":
        return <Employee />;
      case "attendance":
        return <Attendance />;
      case "salary":
        return <Salary />;
      case "claim":
        return <ExpenseClaim />;
      case "appraisal":
        return <StaffAppraisal />;
      default:
        return <Employee />;
    }
  };

  return (
    <div style={{ backgroundColor: "#0f172a", minHeight: "100vh", color: "#e2e8f0" }}>
      {/* HRMS Header & Tab Bar */}
      <div
        style={{
          background: "linear-gradient(90deg, #111827 0%, #1e293b 100%)",
          borderBottom: "1px solid #334155",
          padding: "14px 24px 0 24px",
          position: "sticky",
          top: "65px",
          zIndex: 20,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: "12px",
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: "20px", fontWeight: 800, color: "#fff" }}>
              HRMS — Human Resource Management
            </h2>
            <div style={{ fontSize: "12px", color: "#94a3b8" }}>
              Employee Details · Attendance · Salary · Staff Claim · Appraisal
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => selectTab(tab.id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "10px 16px",
                  fontSize: "13px",
                  fontWeight: isActive ? 700 : 500,
                  color: isActive ? "#4da6ff" : "#94a3b8",
                  background: isActive ? "#0f172a" : "transparent",
                  border: "1px solid",
                  borderColor: isActive ? "#334155" : "transparent",
                  borderBottom: isActive ? "2px solid #4da6ff" : "2px solid transparent",
                  borderRadius: "8px 8px 0 0",
                  cursor: "pointer",
                  transition: "all 0.2s ease",
                }}
              >
                <Icon style={{ fontSize: "14px" }} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Sub-module */}
      <div>{renderContent()}</div>
    </div>
  );
};

export default HRMS;
