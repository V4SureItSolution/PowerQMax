import React, { useState, useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";
import "./App.css";
import Login from "./Login";
import Dashboard from "./components/Dashboard";
import Header from "./components/Header";
import Sidebar from "./components/Sidebar";
import SupplierPage from "./components/Supplier";
import SupplierDuplicatePage from "./components/SupplierList";
import Quotation from "./components/Quotation";
import QuotationApproval from "./components/QuotationApproval";
import Invoice from "./components/Invoice";
import WorkCompletion from "./components/WorkCompletion";
import Service from "./components/ServiceBill";
import ServiceBillSummary from "./components/ServiceBillSummary";
import UserType from "./components/UserType";
import Employee from "./components/Employee";
import Attendance from "./components/Attendance";
import Salary from "./components/Salary";
import UserSettings from "./components/UserSetting";
import DiscountPage from "./components/DiscountPage";
import Reminders from "./components/Reminders";
import CustomerPage from "./components/Customer";
import PaymentTracking from "./components/PaymentTracking";
import ProgressClaim from "./components/ProgressClaim";
import PurchaseOrder from "./components/PurchaseOrder";
import PurchaseBills from "./components/PurchaseBills";
import ProjectExpenses from "./components/ProjectExpenses";
import GSTSubmission from "./components/GSTSubmission";
import StaffClaim from "./components/StaffClaim";
import StaffAppraisal from "./components/StaffAppraisal";
import HRMS from "./components/HRMS";

function Layout() {
  const location = useLocation();

  // Hide layout on login page
  const hideLayout = location.pathname === "/";

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth <= 768 : false
  );
  const [isOpen, setIsOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth > 768 : true
  );

  useEffect(() => {
    let wasMobile = window.innerWidth <= 768;
    const onResize = () => {
      const mobile = window.innerWidth <= 768;
      if (mobile !== wasMobile) {
        wasMobile = mobile;
        setIsMobile(mobile);
        setIsOpen(!mobile);
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const toggleSidebar = () => {
    setIsOpen((prev) => !prev);
  };

  const contentStyle = {
    marginLeft: hideLayout || isMobile ? "0" : isOpen ? "230px" : "60px",
    padding: hideLayout ? "0" : isMobile ? "74px 10px 18px 10px" : "80px 20px 20px 20px",
    minHeight: "100vh",
    minWidth: 0,
    boxSizing: "border-box",
    background: "#0f172a", // Solid dark background (no white)
    transition: "all 0.3s ease",
  };

  return (
    <>
      {!hideLayout && (
        <Sidebar
          isOpen={isOpen}
          isMobile={isMobile}
          onClose={() => isMobile && setIsOpen(false)}
        />
      )}

      <div className="pq-app-content" style={contentStyle}>
        {!hideLayout && (
          <Header
            toggleSidebar={toggleSidebar}
            isOpen={isOpen}
            isMobile={isMobile}
          />
        )}

        <Routes>
          <Route path="/" element={<Login />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/supplier" element={<SupplierPage />} />
          <Route path="/supplierList" element={<SupplierDuplicatePage />} />
          <Route path="/quotation" element={<Quotation />} />
          <Route path="/quotation-approval" element={<QuotationApproval />} />
          <Route path="/quotationapproval" element={<QuotationApproval />} />
          <Route path="/invoice" element={<Invoice />} />
          <Route path="/delivery-order" element={<WorkCompletion />} />
          <Route path="/deliveryorder" element={<WorkCompletion />} />
          <Route path="/work-completion" element={<WorkCompletion />} />
          <Route path="/purchase-order" element={<Navigate to="/purchase-orders" replace />} />
          <Route path="/purchaseorder" element={<Navigate to="/purchase-orders" replace />} />
          <Route path="/purchase-order-summary" element={<Navigate to="/purchase-orders" replace />} />
          <Route path="/service" element={<Service/>}/>
          <Route path="/attendance" element={<Attendance />} />
          <Route path="/salary" element={<Salary />} />
          <Route path="/userSettings" element={<UserSettings />} />

          <Route path="/enquiry" element={<Reminders />} />
          <Route path="/reminders" element={<Reminders />} />
          <Route path="/customer" element={<CustomerPage />} />
          <Route path="/employee" element={<Employee />} />
          <Route path="/usertype" element={<UserType />} />
          <Route path="/serviceBillView" element={<ServiceBillSummary />} />
          <Route path="/service-bill-summary" element={<ServiceBillSummary />} />
          <Route path="/paymenttracking" element={<PaymentTracking />} />
          <Route path="/payment-tracking" element={<PaymentTracking />} />
          <Route path="/paymentTracking" element={<PaymentTracking />} />
          <Route path="/progress-claim" element={<ProgressClaim />} />
          <Route path="/progress-claim/setup" element={<ProgressClaim defaultTab="setup" />} />
          <Route path="/progress-claim/monthly-claim" element={<ProgressClaim defaultTab="monthly" />} />
          <Route path="/progress-claim/claim-register" element={<ProgressClaim defaultTab="register" />} />
          <Route path="/progress-claim/:projectId/setup" element={<ProgressClaim defaultTab="setup" />} />
          <Route path="/progress-claim/:projectId/monthly-claim" element={<ProgressClaim defaultTab="monthly" />} />
          <Route path="/progress-claim/:projectId/claim-register" element={<ProgressClaim defaultTab="register" />} />
          <Route path="/progressclaim" element={<ProgressClaim />} />
          <Route path="/purchase-orders" element={<PurchaseOrder />} />
          <Route path="/purchase-bills" element={<Navigate to="/purchase-orders" replace />} />
          <Route path="/company-purchase-bills" element={<PurchaseBills />} />
          <Route path="/purchase-bills-company" element={<PurchaseBills />} />
          <Route path="/project-expenses" element={<ProjectExpenses />} />
          <Route path="/projectexpenses" element={<ProjectExpenses />} />
          <Route path="/gst-return" element={<GSTSubmission />} />
          <Route path="/expense-claim" element={<StaffClaim />} />
          <Route path="/staff-appraisal" element={<StaffAppraisal />} />
          <Route path="/hrms" element={<HRMS />} />
        </Routes>
      </div>
    </>
  );
}

function App() {
  return (
    <Router>
      <Layout />
    </Router>
  );
}

export default App;
