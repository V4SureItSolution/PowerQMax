import React, { useState } from "react";
import axios from "axios";
import { FaBuilding, FaCog, FaFileInvoiceDollar, FaClipboardList, FaPrint, FaTimes } from "react-icons/fa";
import ProjectList from "./ProjectList";
import ClaimSetup from "./ClaimSetup";
import MonthlyClaimSheet from "./MonthlyClaimSheet";
import ClaimRegister from "./ClaimRegister";
import { API, T, fmt, fmtDate } from "./boqUtils";
import { generateProgressClaimPDF } from "./generateProgressClaimPDF";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64 } from "../../assets/invoiceLogos";
import { COMPANY_STAMP_CSS, DOC_PRINT_SCRIPT, renderCompanyStamp, printDocumentHtml } from "../../assets/companyStampHelper";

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
  const [viewData, setViewData]   = useState(null);

  const selectProject = (p) => {
    setProject(p);
    setActiveClaim(null);
    setTab("setup");
  };

  const backToProjects = () => {
    setProject(null);
    setActiveClaim(null);
  };

  const parseJsonList = (val) => {
    if (Array.isArray(val)) return val;
    try { return JSON.parse(val || "[]"); } catch { return []; }
  };

  const resolveClaimData = async (claimOverride, registerOverride) => {
    const claimToUse = claimOverride || activeClaim;
    if (!project || !claimToUse) return null;
    let regRows = registerOverride;
    if (!regRows) {
      try {
        const res = await axios.get(`${API}/api/boq/projects/${project.id}/register`);
        regRows = res.data || [];
      } catch {
        regRows = [];
      }
    }
    return { claimToUse, regRows };
  };

  const handlePrintClaim = async (claimOverride, registerOverride) => {
    const resolved = await resolveClaimData(claimOverride, registerOverride);
    if (!resolved) return;
    const { claimToUse, regRows } = resolved;
    const partA = parseJsonList(claimToUse.contractWorks);
    const partB = parseJsonList(claimToUse.variationOrders);

    const partARows = partA.map((r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${r.description || "-"}</td>
        <td style="text-align:right;">$${fmt(r.contractSum || r.amount || 0)}</td>
        <td style="text-align:right;">$${fmt(r.prevClaimed || 0)}</td>
        <td style="text-align:right;">$${fmt(r.currClaim || r.thisClaim || 0)}</td>
        <td style="text-align:right;">$${fmt(r.cumulClaim || ((parseFloat(r.prevClaimed) || 0) + (parseFloat(r.currClaim || r.thisClaim) || 0)))}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" style="text-align:center;color:#64748b;">No contract works items</td></tr>`;

    const partBRows = partB.map((r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${r.description || "-"}</td>
        <td style="text-align:right;">$${fmt(r.voAmount || r.amount || 0)}</td>
        <td style="text-align:right;">$${fmt(r.prevClaimed || 0)}</td>
        <td style="text-align:right;">$${fmt(r.currClaim || r.thisClaim || 0)}</td>
        <td style="text-align:right;">$${fmt(r.cumulClaim || ((parseFloat(r.prevClaimed) || 0) + (parseFloat(r.currClaim || r.thisClaim) || 0)))}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" style="text-align:center;color:#64748b;">No variation orders</td></tr>`;

    const regHtml = (regRows || []).map((r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${r.claimNo || r.claimNumber || "-"}</td>
        <td>${fmtDate(r.claimDate)}</td>
        <td style="text-align:right;">$${fmt(r.claimedAmount || r.currentClaimAmount || 0)}</td>
        <td style="text-align:right;">$${fmt(r.certifiedAmount || 0)}</td>
        <td style="text-align:right;">$${fmt(r.paidAmount || 0)}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" style="text-align:center;color:#64748b;">No register entries</td></tr>`;

    const html = `<!DOCTYPE html><html><head><title>Progress Claim - ${claimToUse.claimReference || claimToUse.claimNumber || project.projectName}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #1e293b; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 10px; margin-bottom: 14px; }
        .hdr img { height: 52px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 17px; }
        .hdr-mid p { margin: 2px 0; font-size: 11px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 6px; font-weight: bold; font-size: 13px; margin-bottom: 12px; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: 11.5px; margin-bottom: 14px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; }
        h4 { margin: 14px 0 6px; color: #0b2f6b; font-size: 12.5px; text-transform: uppercase; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
        th { background: #1e3a8a; color: #fff; }
        .stamp-wrap { margin-top: 22px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="hdr">
        <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max" />
        <div class="hdr-mid">
          <h2>POWERQ MAX ENGINEERING PTE LTD</h2>
          <p>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | Tel: +65 9860 4001 | UEN: 202649167W</p>
        </div>
        <img src="${BCA_LOGO_BASE64}" alt="BCA" />
      </div>
      <div class="title-bar">PROGRESS CLAIM — ${claimToUse.claimReference || claimToUse.claimNumber || "Claim"}</div>
      <div class="meta">
        <div><strong>Project:</strong> ${project.projectName || "-"}</div>
        <div><strong>Project No:</strong> ${project.projectNumber || "-"}</div>
        <div><strong>Client:</strong> ${project.clientName || "-"}</div>
        <div><strong>Claim Date:</strong> ${fmtDate(claimToUse.claimDate)}</div>
        <div><strong>Contract Sum:</strong> $${fmt(project.contractSum || 0)}</div>
        <div><strong>Status:</strong> ${(claimToUse.status || "draft").toUpperCase()}</div>
      </div>
      <h4>Part A — Contract Works</h4>
      <table><thead><tr><th style="text-align:center;">No.</th><th>Description</th><th style="text-align:right;">Contract Sum</th><th style="text-align:right;">Prev Claimed</th><th style="text-align:right;">This Claim</th><th style="text-align:right;">Cumulative</th></tr></thead><tbody>${partARows}</tbody></table>
      <h4>Part B — Variation Orders</h4>
      <table><thead><tr><th style="text-align:center;">No.</th><th>Description</th><th style="text-align:right;">VO Amount</th><th style="text-align:right;">Prev Claimed</th><th style="text-align:right;">This Claim</th><th style="text-align:right;">Cumulative</th></tr></thead><tbody>${partBRows}</tbody></table>
      <h4>Part C — Claim Register Summary</h4>
      <table><thead><tr><th style="text-align:center;">No.</th><th>Claim #</th><th>Date</th><th style="text-align:right;">Claimed</th><th style="text-align:right;">Certified</th><th style="text-align:right;">Paid</th></tr></thead><tbody>${regHtml}</tbody></table>
      <div class="stamp-wrap">${renderCompanyStamp()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_ProgressClaim_${claimToUse.claimReference || claimToUse.claimNumber || project.projectNumber}`);
  };

  const handleViewClaim = async (claimOverride, registerOverride) => {
    const resolved = await resolveClaimData(claimOverride, registerOverride);
    if (!resolved) return;
    setViewData({
      claim: resolved.claimToUse,
      regRows: resolved.regRows,
      partA: parseJsonList(resolved.claimToUse.contractWorks),
      partB: parseJsonList(resolved.claimToUse.variationOrders),
    });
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
              onPrintClaim={(c) => handlePrintClaim(c)}
              onViewClaim={(c) => handleViewClaim(c)}
              exporting={exporting}
            />
          ) : tab === "monthly" ? (
            <MonthlyClaimSheet
              project={project}
              claim={activeClaim}
              onClaimUpdated={setActiveClaim}
              onExportPDF={(c) => handleExportPDF(c)}
              onPrintClaim={(c) => handlePrintClaim(c)}
              onViewClaim={(c) => handleViewClaim(c)}
              exporting={exporting}
            />
          ) : (
            <ClaimRegister
              project={project}
              claim={activeClaim}
              onExportPDF={(c, rows) => handleExportPDF(c, rows)}
              onPrintClaim={(c, rows) => handlePrintClaim(c, rows)}
              onViewClaim={(c, rows) => handleViewClaim(c, rows)}
              exporting={exporting}
            />
          )}
        </>
      )}

      {viewData && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 10000, padding: 20 }}>
          <div style={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 10, width: "100%", maxWidth: 960, maxHeight: "90vh", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "14px 20px", borderBottom: "1px solid #334155", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: "#fff" }}>
                Progress Claim Preview — {viewData.claim.claimReference || viewData.claim.claimNumber || project?.projectName}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button style={T.btn("#7c3aed")} onClick={() => handlePrintClaim(viewData.claim, viewData.regRows)}><FaPrint /> Print</button>
                <button style={T.btn("#334155")} onClick={() => setViewData(null)}><FaTimes /> Close</button>
              </div>
            </div>
            <div style={{ padding: 20, overflowY: "auto", fontSize: 12, color: "#e2e8f0" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, background: "#1e293b", padding: 12, borderRadius: 8, marginBottom: 16 }}>
                <div><strong>Project:</strong> {project?.projectName || "-"}</div>
                <div><strong>Project No:</strong> {project?.projectNumber || "-"}</div>
                <div><strong>Client:</strong> {project?.clientName || "-"}</div>
                <div><strong>Claim Date:</strong> {fmtDate(viewData.claim.claimDate)}</div>
                <div><strong>Contract Sum:</strong> ${fmt(project?.contractSum || 0)}</div>
                <div><strong>Status:</strong> {(viewData.claim.status || "draft").toUpperCase()}</div>
              </div>

              <div style={{ fontWeight: 700, color: "#38bdf8", marginBottom: 6 }}>Part A — Contract Works ({viewData.partA.length})</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                <thead>
                  <tr>
                    <th style={T.th}>No.</th><th style={T.th}>Description</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Contract Sum</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Prev Claimed</th>
                    <th style={{ ...T.th, textAlign: "right" }}>This Claim</th>
                  </tr>
                </thead>
                <tbody>
                  {viewData.partA.length === 0 ? (
                    <tr><td colSpan={5} style={{ ...T.td, textAlign: "center", color: "#64748b" }}>No contract works items</td></tr>
                  ) : viewData.partA.map((r, i) => (
                    <tr key={i}>
                      <td style={T.td}>{i + 1}</td>
                      <td style={T.td}>{r.description || "-"}</td>
                      <td style={{ ...T.td, textAlign: "right" }}>${fmt(r.contractSum || r.amount || 0)}</td>
                      <td style={{ ...T.td, textAlign: "right" }}>${fmt(r.prevClaimed || 0)}</td>
                      <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981" }}>${fmt(r.currClaim || r.thisClaim || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ fontWeight: 700, color: "#a78bfa", marginBottom: 6 }}>Part B — Variation Orders ({viewData.partB.length})</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginBottom: 16 }}>
                <thead>
                  <tr>
                    <th style={T.th}>No.</th><th style={T.th}>Description</th>
                    <th style={{ ...T.th, textAlign: "right" }}>VO Amount</th>
                    <th style={{ ...T.th, textAlign: "right" }}>Prev Claimed</th>
                    <th style={{ ...T.th, textAlign: "right" }}>This Claim</th>
                  </tr>
                </thead>
                <tbody>
                  {viewData.partB.length === 0 ? (
                    <tr><td colSpan={5} style={{ ...T.td, textAlign: "center", color: "#64748b" }}>No variation orders</td></tr>
                  ) : viewData.partB.map((r, i) => (
                    <tr key={i}>
                      <td style={T.td}>{i + 1}</td>
                      <td style={T.td}>{r.description || "-"}</td>
                      <td style={{ ...T.td, textAlign: "right" }}>${fmt(r.voAmount || r.amount || 0)}</td>
                      <td style={{ ...T.td, textAlign: "right" }}>${fmt(r.prevClaimed || 0)}</td>
                      <td style={{ ...T.td, textAlign: "right", fontWeight: 700, color: "#10b981" }}>${fmt(r.currClaim || r.thisClaim || 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BOQModule;
