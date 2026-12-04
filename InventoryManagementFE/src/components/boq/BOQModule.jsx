import React, { useState } from "react";
import axios from "axios";
import { FaBuilding, FaCog, FaFileInvoiceDollar, FaClipboardList } from "react-icons/fa";
import ProjectList from "./ProjectList";
import ClaimSetup from "./ClaimSetup";
import MonthlyClaimSheet from "./MonthlyClaimSheet";
import ClaimRegister from "./ClaimRegister";
import { API, T } from "./boqUtils";
import { generateProgressClaimPDF } from "./generateProgressClaimPDF";

const TABS = [
  { key: "setup",    label: "Page 1: Setup",          icon: <FaCog /> },
  { key: "monthly",  label: "Pages 2–4: Monthly Claim", icon: <FaFileInvoiceDollar /> },
  { key: "register", label: "Page 5: Claim Register", icon: <FaClipboardList /> },
];

const BOQModule = () => {
  const [project, setProject]     = useState(null);
  const [tab, setTab]             = useState("setup");
  const [activeClaim, setActiveClaim] = useState(null);
  const [exporting, setExporting] = useState(false);

  const selectProject = (p) => {
    setProject(p);
    setActiveClaim(null);
    setTab("setup");
  };

  const backToProjects = () => {
    setProject(null);
    setActiveClaim(null);
  };

  const handleExportPDF = async (claimOverride, registerOverride) => {
    const claimToUse = claimOverride || activeClaim;
    if (!project || !claimToUse) return;
    setExporting(true);
    try {
      let regRows = registerOverride;
      if (!regRows) {
        const res = await axios.get(`${API}/api/boq/projects/${project.id}/register`);
        regRows = res.data || [];
      }
      await generateProgressClaimPDF(project, claimToUse, regRows);
    } catch (e) {
      console.error("Progress Claim 5-page PDF error:", e);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div style={T.page}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
        <FaBuilding style={{ color: "#3b82f6", fontSize: 22 }} />
        <div>
          <div style={{ fontSize: 22, fontWeight: 800, color: "#fff" }}>Progress Claims</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>Page 1: Setup · Pages 2–4: Monthly Claim · Page 5: Claim Register</div>
        </div>
      </div>

      {!project && <ProjectList onSelectProject={selectProject} />}

      {project && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
            <button type="button" onClick={backToProjects} style={{ ...T.btn("#334155"), fontSize: 11 }}>← Projects</button>
            <span style={{ color: "#475569", fontSize: 13 }}>›</span>
            <span style={{ color: "#fff", fontWeight: 600, fontSize: 13 }}>{project.projectName}</span>
            <span style={{ color: "#475569", fontSize: 11 }}>({project.projectNumber})</span>
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: 20, flexWrap: "wrap" }}>
            {TABS.map(t => (
              <button type="button" key={t.key} style={T.tab(tab === t.key)} onClick={() => setTab(t.key)}>
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          {tab === "setup" ? (
            <ClaimSetup
              project={project}
              onProjectUpdated={setProject}
              onClaimChanged={setActiveClaim}
              onExportPDF={(c) => handleExportPDF(c)}
              exporting={exporting}
            />
          ) : tab === "monthly" ? (
            <MonthlyClaimSheet
              project={project}
              claim={activeClaim}
              onClaimUpdated={setActiveClaim}
              onExportPDF={(c) => handleExportPDF(c)}
              exporting={exporting}
            />
          ) : (
            <ClaimRegister
              project={project}
              claim={activeClaim}
              onExportPDF={(c, rows) => handleExportPDF(c, rows)}
              exporting={exporting}
            />
          )}
        </>
      )}
    </div>
  );
};

export default BOQModule;
