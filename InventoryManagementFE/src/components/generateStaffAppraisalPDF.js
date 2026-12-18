import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";

/* ── colour palette ── */
const BRAND_BLUE   = [11, 47, 107];
const HEADER_BLUE  = [11, 47, 107];
const ACCENT_CYAN  = [2, 132, 199];
const DIVIDER_CYAN = [56, 189, 248];
const WHITE        = [255, 255, 255];
const LIGHT_GREY   = [248, 250, 252];
const MID_GREY     = [100, 116, 139];
const BORDER_GREY  = [203, 213, 225];
const TEXT_DARK    = [30, 41, 59];
const GREEN       = [16, 185, 129];
const AMBER       = [245, 158, 11];
const PURPLE      = [124, 58, 237];
const RED         = [239, 68, 68];
const SKY         = [56, 189, 248];

const fmt2 = (n) => (parseFloat(n) || 0).toFixed(2);

const fmtDate = (d) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-SG", {
    day: "2-digit", month: "short", year: "numeric",
  });
};

/* rating band → RGB */
const ratingColor = (score) => {
  const s = parseFloat(score) || 0;
  if (s >= 4.5) return GREEN;
  if (s >= 3.5) return SKY;
  if (s >= 2.5) return PURPLE;
  if (s >= 1.5) return AMBER;
  return RED;
};

const ratingLabel = (score) => {
  const s = parseFloat(score) || 0;
  if (s >= 4.5) return "Outstanding";
  if (s >= 3.5) return "Exceeds Expectations";
  if (s >= 2.5) return "Meets Expectations";
  if (s >= 1.5) return "Needs Improvement";
  return "Unsatisfactory";
};

/* ─── filled section banner ─── */
function banner(doc, text, y, pageW, margin) {
  doc.setFillColor(...HEADER_BLUE);
  doc.rect(margin, y, pageW - margin * 2, 7, "F");
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text(text, margin + 3, y + 5);
  return y + 7;
}

/* ─── key-value grid ─── */
function kv(doc, pairs, y, margin, pageW, cols = 3) {
  const colW = (pageW - margin * 2) / cols;
  let row = y + 5;
  pairs.forEach(([label, value], i) => {
    const col = i % cols;
    const x   = margin + col * colW;
    if (col === 0 && i > 0) row += 11;
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...MID_GREY);
    doc.text((label || "").toUpperCase(), x + 2, row);
    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...TEXT_DARK);
    doc.text(String(value || "—"), x + 2, row + 4.5);
  });
  return row + 10;
}

/* ─── page-break guard ─── */
function checkPage(doc, y, needed, pageH, margin) {
  if (y + needed > pageH - 18) {
    doc.addPage();
    return margin;
  }
  return y;
}

/* ══════════════════════════════════════════════
   MAIN EXPORT
══════════════════════════════════════════════ */
export function generateAppraisalPDF(ap) {
  const doc    = new jsPDF({ unit: "mm", format: "a4" });
  const pageW  = doc.internal.pageSize.getWidth();
  const pageH  = doc.internal.pageSize.getHeight();
  const margin = 12;
  let y = margin;

  /* ════ OFFICIAL POWERQ MAX HEADER ════ */
  if (POWERQ_LOGO_BASE64) {
    try { doc.addImage(POWERQ_LOGO_BASE64, "PNG", margin, 7, 26, 17.5); } catch (_) {}
  }
  if (BCA_LOGO_BASE64) {
    try { doc.addImage(BCA_LOGO_BASE64, "PNG", pageW - margin - 15.5, 7, 15.5, 17); } catch (_) {}
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...BRAND_BLUE);
  doc.text("POWERQ MAX ENGINEERING PTE LTD", pageW / 2, 11, { align: "center" });

  doc.setFontSize(7.8);
  doc.setTextColor(...ACCENT_CYAN);
  doc.text("Electrical  \u2022  BMS  \u2022  ELV & Security  \u2022  Fire Alarm  \u2022  Renovation  \u2022  IT", pageW / 2, 15.5, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.3);
  doc.setTextColor(...MID_GREY);
  doc.text("Company Registration No. (UEN): 202649167W", pageW / 2, 19.3, { align: "center" });
  doc.text("10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787", pageW / 2, 22.8, { align: "center" });
  doc.text("Tel: +65 9860 4001   |   Email: powerqmaxengineering@gmail.com", pageW / 2, 26.3, { align: "center" });

  doc.setDrawColor(...BRAND_BLUE);
  doc.setLineWidth(0.75);
  doc.line(margin, 29, pageW - margin, 29);
  doc.setDrawColor(...DIVIDER_CYAN);
  doc.setLineWidth(0.3);
  doc.line(margin, 30.5, pageW - margin, 30.5);

  doc.setFillColor(...BRAND_BLUE);
  doc.rect(margin, 32.5, pageW - margin * 2, 7.5, "F");
  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("STAFF PERFORMANCE APPRAISAL", pageW / 2, 37.5, { align: "center" });

  y = 42.5;

  /* ── Ref + Status bar ── */
  doc.setFillColor(...LIGHT_GREY);
  doc.rect(margin, y, pageW - margin * 2, 8, "F");
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...TEXT_DARK);
  doc.text(`Appraisal Ref: ${ap.appraisalRef || "—"}`, margin + 3, y + 5.5);
  doc.text(
    `Status: ${(ap.status || "").toUpperCase()}`,
    pageW - margin - 3, y + 5.5, { align: "right" }
  );
  y += 11;

  /* ════ HEADER FIELDS ════ */
  y = banner(doc, "APPRAISAL DETAILS", y, pageW, margin);
  y = kv(doc, [
    ["Employee Name",   ap.employeeName],
    ["Employee ID",     ap.employeeCode],
    ["Designation",     ap.designation],
    ["Department",      ap.department],
    ["Appraiser",       ap.appraiser],
    ["Appraisal Type",  ap.appraisalType],
    ["Period From",     fmtDate(ap.periodFrom)],
    ["Period To",       fmtDate(ap.periodTo)],
    ["Date Joined",     fmtDate(ap.dateJoined)],
    ["Appraisal Date",  fmtDate(ap.appraisalDate)],
  ], y, margin, pageW, 3);

  y += 2;

  /* ════ PART A ════ */
  y = banner(doc, "PART A — CORE COMPETENCIES  (Contributes 70% to Overall Score)", y, pageW, margin);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 17 },
    head: [["#", "Competency", "Wt %", "Self\nRating", "Supv.\nRating", "Weighted\nScore"]],
    body: (ap.partAItems || []).map((item) => [
      item.itemNo,
      item.competency || "",
      `${item.weight}%`,
      item.selfRating || "—",
      item.supervisorRating || "—",
      fmt2(item.weightedScore),
    ]),
    styles: { fontSize: 8, cellPadding: 2.5, textColor: TEXT_DARK, valign: "middle" },
    headStyles: { fillColor: HEADER_BLUE, textColor: WHITE, fontStyle: "bold", fontSize: 8, halign: "center" },
    alternateRowStyles: { fillColor: [240, 245, 255] },
    columnStyles: {
      0: { cellWidth: 8,  halign: "center" },
      1: { cellWidth: 80 },
      2: { cellWidth: 14, halign: "center" },
      3: { cellWidth: 18, halign: "center" },
      4: { cellWidth: 18, halign: "center" },
      5: { cellWidth: 24, halign: "right", fontStyle: "bold" },
    },
    foot: [[
      {
        content: "Part A Score (out of 5.00)",
        colSpan: 5,
        styles: { fontStyle: "bold", fillColor: BRAND_BLUE, textColor: WHITE },
      },
      {
        content: fmt2(ap.partAScore),
        styles: { halign: "right", fontStyle: "bold", fillColor: BRAND_BLUE, textColor: WHITE },
      },
    ]],
    footStyles: { fontSize: 9.5 },
  });

  y = doc.lastAutoTable.finalY + 4;
  y = checkPage(doc, y, 60, pageH, margin);

  /* ════ PART B ════ */
  y = banner(doc, "PART B — GOALS / KPIs  (Contributes 30% to Overall Score)", y, pageW, margin);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 17 },
    head: [["#", "Goal / KPI", "Result Achieved", "Wt %", "Target", "Rating", "Weighted\nScore"]],
    body: (ap.partBItems || []).map((item) => [
      item.itemNo,
      item.goal || "",
      item.resultAchieved || "",
      item.weight ? `${item.weight}%` : "—",
      item.target || "—",
      item.rating || "—",
      fmt2(item.weightedScore),
    ]),
    styles: { fontSize: 8, cellPadding: 2.5, textColor: TEXT_DARK, valign: "middle" },
    headStyles: { fillColor: HEADER_BLUE, textColor: WHITE, fontStyle: "bold", fontSize: 8, halign: "center" },
    alternateRowStyles: { fillColor: [240, 245, 255] },
    columnStyles: {
      0: { cellWidth: 8,  halign: "center" },
      1: { cellWidth: 44 },
      2: { cellWidth: 44 },
      3: { cellWidth: 14, halign: "center" },
      4: { cellWidth: 26 },
      5: { cellWidth: 14, halign: "center" },
      6: { cellWidth: 22, halign: "right", fontStyle: "bold" },
    },
    foot: [[
      {
        content: "Part B Score (out of 5.00)",
        colSpan: 6,
        styles: { fontStyle: "bold", fillColor: BRAND_BLUE, textColor: WHITE },
      },
      {
        content: fmt2(ap.partBScore),
        styles: { halign: "right", fontStyle: "bold", fillColor: BRAND_BLUE, textColor: WHITE },
      },
    ]],
    footStyles: { fontSize: 9.5 },
  });

  y = doc.lastAutoTable.finalY + 4;
  y = checkPage(doc, y, 40, pageH, margin);

  /* ════ OVERALL SCORE PANEL ════ */
  const overallColor = ratingColor(ap.overallScore);
  const panelH = 22;

  doc.setFillColor(0, 32, 96);
  doc.rect(margin, y, pageW - margin * 2, panelH, "F");

  /* Left: Part A + Part B */
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("Part A (70%)", margin + 8, y + 7);
  doc.setFontSize(14);
  doc.setTextColor(...SKY);
  doc.text(fmt2(ap.partAScore), margin + 8, y + 16);

  doc.setFontSize(14);
  doc.setTextColor(100, 116, 139);
  doc.text("+", margin + 32, y + 16);

  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("Part B (30%)", margin + 40, y + 7);
  doc.setFontSize(14);
  doc.setTextColor(...PURPLE);
  doc.text(fmt2(ap.partBScore), margin + 40, y + 16);

  doc.setFontSize(14);
  doc.setTextColor(100, 116, 139);
  doc.text("=", margin + 64, y + 16);

  /* Centre: Overall */
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("OVERALL SCORE", margin + 74, y + 7);
  doc.setFontSize(18);
  doc.setTextColor(...overallColor);
  doc.text(`${fmt2(ap.overallScore)} / 5.00`, margin + 74, y + 18);

  /* Right: rating badge */
  const badgeX = pageW - margin - 55;
  doc.setFillColor(...overallColor);
  doc.roundedRect(badgeX, y + 3, 52, 15, 3, 3, "F");
  doc.setFontSize(7.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("OVERALL RATING", badgeX + 26, y + 9, { align: "center" });
  doc.setFontSize(10);
  doc.text(ap.overallRating || ratingLabel(ap.overallScore), badgeX + 26, y + 16, { align: "center" });

  y += panelH + 3;

  /* Rating bands legend */
  doc.setFontSize(7);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...MID_GREY);
  doc.text(
    "Rating bands:  4.50+ Outstanding   |   3.50–4.49 Exceeds Expectations   |   2.50–3.49 Meets Expectations   |   1.50–2.49 Needs Improvement   |   < 1.50 Unsatisfactory",
    margin, y
  );
  y += 5;

  y = checkPage(doc, y, 60, pageH, margin);

  /* ════ PART C ════ */
  y = banner(doc, "PART C — QUALITATIVE ASSESSMENT", y, pageW, margin);
  y += 2;

  const qualFields = [
    ["Key Strengths",                ap.keyStrengths],
    ["Areas for Improvement",        ap.areasImprovement],
    ["Training / Development Needed",ap.trainingNeeded],
    ["Goals for Next Appraisal Period", ap.goalsNextPeriod],
    ["Employee's Comments",          ap.employeeComments],
  ];

  qualFields.forEach(([label, text]) => {
    y = checkPage(doc, y, 18, pageH, margin);
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...HEADER_BLUE);
    doc.text(label, margin + 2, y);
    y += 4;

    const content = text || "—";
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(...TEXT_DARK);
    const lines = doc.splitTextToSize(content, pageW - margin * 2 - 4);
    doc.text(lines, margin + 2, y);
    y += lines.length * 4.5 + 3;

    doc.setDrawColor(...MID_GREY);
    doc.line(margin, y - 1, pageW - margin, y - 1);
  });

  y = checkPage(doc, y, 40, pageH, margin);

  /* ════ PART D ════ */
  y = banner(doc, "PART D — MANAGEMENT RECOMMENDATION", y, pageW, margin);
  y += 2;

  /* Recommendation text */
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...HEADER_BLUE);
  doc.text("Recommendation", margin + 2, y);
  y += 4;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_DARK);
  const recLines = doc.splitTextToSize(ap.recommendation || "—", pageW - margin * 2 - 4);
  doc.text(recLines, margin + 2, y);
  y += recLines.length * 4.5 + 4;

  y = kv(doc, [
    ["Increment / Bonus",  ap.incrementBonus],
    ["Effective Date",     fmtDate(ap.effectiveDate)],
  ], y, margin, pageW, 2);

  y += 2;
  y = checkPage(doc, y, 32, pageH, margin);

  /* ════ SIGNATURES ════ */
  const sigW = (pageW - margin * 2) / 3;
  ["Employee", "Appraiser / Supervisor", "Management"].forEach((title, i) => {
    const sx = margin + i * sigW;
    doc.setDrawColor(...MID_GREY);
    doc.rect(sx + 1, y, sigW - 2, 24, "S");
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(147, 197, 253);
    doc.text(title, sx + 4, y + 5.5);
    doc.line(sx + 4, y + 16, sx + sigW - 6, y + 16);
    doc.setFontSize(7);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...MID_GREY);
    doc.text("Signature", sx + 4, y + 19.5);
    doc.text("Name: _______________   Date: ___________", sx + 4, y + 23);
  });

  y += 28;

  /* ════ COMPANY STAMP ════ */
  y = checkPage(doc, y, 30, pageH, margin);
  const stampBlockX = pageW - margin - 62;
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("For PowerQ Max Engineering Pte Ltd", stampBlockX, y + 3);
  if (COMPANY_STAMP_BASE64) {
    try { doc.addImage(COMPANY_STAMP_BASE64, "PNG", stampBlockX + 18, y + 5, 18, 18); } catch (_) {}
  }
  doc.setFontSize(7.2);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...MID_GREY);
  doc.text("This is a computer-generated document. No signature is required.", stampBlockX, y + 26);

  /* ════ OFFICIAL POWERQ MAX FOOTER on every page ════ */
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setDrawColor(...BORDER_GREY);
    doc.setLineWidth(0.3);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...BRAND_BLUE);
    doc.text("POWERQ MAX ENGINEERING PTE LTD", margin, pageH - 7.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...MID_GREY);
    doc.text(`UEN: 202649167W  |  Staff Appraisal ${ap.appraisalRef || ""}`, pageW / 2, pageH - 7.5, { align: "center" });
    doc.text(`Page ${i} of ${pageCount}`, pageW - margin, pageH - 7.5, { align: "right" });
  }

  doc.save(`StaffAppraisal_${ap.appraisalRef || "draft"}.pdf`);
}
