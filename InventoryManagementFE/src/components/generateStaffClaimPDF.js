import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";

const BRAND_BLUE   = [11, 47, 107];     // #0b2f6b
const HEADER_BLUE  = [11, 47, 107];     // #0b2f6b
const ACCENT_CYAN  = [2, 132, 199];     // #0284c7
const DIVIDER_CYAN = [56, 189, 248];    // #38bdf8
const WHITE        = [255, 255, 255];
const LIGHT_GREY   = [248, 250, 252];
const MID_GREY     = [100, 116, 139];
const BORDER_GREY  = [203, 213, 225];
const TEXT_DARK    = [30, 41, 59];
const GREEN        = [16, 185, 129];
const AMBER        = [245, 158, 11];

const fmt = (n) =>
  `S$${(parseFloat(n) || 0).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtDate = (d) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-SG", {
    day: "2-digit", month: "short", year: "numeric",
  });
};

/* ─── thin helper: draw a filled rect label ─── */
function sectionHeader(doc, text, y, pageW, margin) {
  doc.setFillColor(...HEADER_BLUE);
  doc.rect(margin, y, pageW - margin * 2, 7, "F");
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text(text, margin + 3, y + 5);
  return y + 7;
}

/* ─── key-value grid helper ─── */
function kv(doc, pairs, startY, margin, pageW, colsPerRow = 3) {
  const colW = (pageW - margin * 2) / colsPerRow;
  let y = startY + 5;

  for (let i = 0; i < pairs.length; i++) {
    const col = i % colsPerRow;
    const x   = margin + col * colW;
    if (col === 0 && i > 0) y += 11;

    doc.setFontSize(7.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(...MID_GREY);
    doc.text((pairs[i][0] || "").toUpperCase(), x + 2, y);

    doc.setFontSize(9);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...TEXT_DARK);
    doc.text(String(pairs[i][1] || "—"), x + 2, y + 5);
  }
  return y + 10;
}

/* ══════════════════════════════════════════════
   MAIN EXPORT
══════════════════════════════════════════════ */
export function generateStaffClaimPDF(claim) {
  const doc    = new jsPDF({ unit: "mm", format: "a4" });
  const pageW  = doc.internal.pageSize.getWidth();
  const pageH  = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = margin;

  /* ── Official PowerQ Max Header ── */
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
  doc.text("WORKER / STAFF EXPENSE CLAIM", pageW / 2, 37.5, { align: "center" });

  y = 42.5;

  /* ── Reference + status bar ── */
  doc.setFillColor(...LIGHT_GREY);
  doc.rect(margin, y, pageW - margin * 2, 8, "F");
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...TEXT_DARK);
  doc.text(`Claim Ref: ${claim.claimRef || "—"}`, margin + 3, y + 5.5);
  doc.text(
    `Status: ${(claim.status || "").toUpperCase()}`,
    pageW - margin - 3, y + 5.5, { align: "right" }
  );
  y += 11;

  /* ── Header fields ── */
  y = sectionHeader(doc, "CLAIM DETAILS", y, pageW, margin);
  y = kv(doc, [
    ["Employee Name",  claim.employeeName],
    ["Employee ID",    claim.employeeCode],
    ["Designation",    claim.designation],
    ["Claim Month",    claim.claimMonth],
    ["PayNow / Bank",  claim.paynowBank],
  ], y, margin, pageW, 3);

  y += 2;

  /* ── Expense lines table ── */
  y = sectionHeader(doc, "EXPENSES  (attach all receipts)", y, pageW, margin);
  y += 1;

  const lines = (claim.lines || []).filter((l) => l.amount > 0 || l.description || l.project);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 17 },
    head: [["No.", "Date", "Project / Site", "Category", "Description", "Receipt No.", "Amount (S$)"]],
    body: lines.map((l) => [
      l.lineNo,
      fmtDate(l.date),
      l.project || "",
      l.category || "",
      l.description || "",
      l.receiptNo || "",
      (parseFloat(l.amount) || 0).toFixed(2),
    ]),
    styles: { fontSize: 8, cellPadding: 2.5, textColor: TEXT_DARK },
    headStyles: { fillColor: HEADER_BLUE, textColor: WHITE, fontStyle: "bold", fontSize: 8 },
    alternateRowStyles: { fillColor: [240, 245, 255] },
    columnStyles: {
      0: { cellWidth: 8,  halign: "center" },
      1: { cellWidth: 22 },
      2: { cellWidth: 36 },
      3: { cellWidth: 28 },
      4: { cellWidth: 42 },
      5: { cellWidth: 22 },
      6: { cellWidth: 20, halign: "right" },
    },
    foot: [[
      { content: "Total Expenses", colSpan: 6, styles: { fontStyle: "bold", fillColor: BRAND_BLUE, textColor: WHITE } },
      { content: (parseFloat(claim.totalExpenses) || 0).toFixed(2), styles: { halign: "right", fontStyle: "bold", fillColor: BRAND_BLUE, textColor: WHITE } },
    ]],
    footStyles: { fontSize: 9 },
  });

  y = doc.lastAutoTable.finalY + 4;

  /* ── Category summary + Calculation side by side ── */
  const halfW = (pageW - margin * 2 - 6) / 2;

  /* Category table */
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin + halfW + 6, bottom: 17 },
    head: [["Category", "Amount (S$)"]],
    body: [
      ["Transport / Taxi",    (parseFloat(claim.catTransport)  || 0).toFixed(2)],
      ["Fuel / Petrol",       (parseFloat(claim.catFuel)       || 0).toFixed(2)],
      ["Parking",             (parseFloat(claim.catParking)    || 0).toFixed(2)],
      ["ERP / Toll",          (parseFloat(claim.catErp)        || 0).toFixed(2)],
      ["Meals",               (parseFloat(claim.catMeals)      || 0).toFixed(2)],
      ["Materials / Tools",   (parseFloat(claim.catMaterials)  || 0).toFixed(2)],
      ["Phone",               (parseFloat(claim.catPhone)      || 0).toFixed(2)],
      ["Others",              (parseFloat(claim.catOthers)     || 0).toFixed(2)],
    ],
    styles: { fontSize: 8, cellPadding: 2.5 },
    headStyles: { fillColor: HEADER_BLUE, textColor: WHITE, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [240, 245, 255] },
    columnStyles: { 1: { halign: "right" } },
  });

  /* Calculation box on right */
  const calcX = margin + halfW + 6;
  let cy = y + 1;

  const drawCalcRow = (label, value, bold = false, color = TEXT_DARK) => {
    doc.setFontSize(bold ? 10 : 9);
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setTextColor(...color);
    doc.text(label, calcX + 2, cy);
    doc.text(value, calcX + halfW - 2, cy, { align: "right" });
    cy += 7;
  };

  /* Section header */
  doc.setFillColor(...HEADER_BLUE);
  doc.rect(calcX, y - 1, halfW, 6, "F");
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("CALCULATION", calcX + 3, y + 3.5);
  cy = y + 9;

  doc.setDrawColor(...MID_GREY);
  doc.line(calcX, cy - 1, calcX + halfW, cy - 1);
  drawCalcRow("Total Expenses", fmt(claim.totalExpenses));
  doc.line(calcX, cy - 1, calcX + halfW, cy - 1);
  drawCalcRow("Less: Cash Advance", `(${fmt(claim.cashAdvance)})`, false, [245, 158, 11]);
  doc.line(calcX, cy - 1, calcX + halfW, cy - 1);

  /* Net payable highlighted */
  doc.setFillColor(...BRAND_BLUE);
  doc.rect(calcX, cy - 1, halfW, 10, "F");
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...WHITE);
  doc.text("NET AMOUNT PAYABLE (S$)", calcX + 2, cy + 6);
  doc.setFontSize(12);
  doc.setTextColor(251, 191, 36); // amber
  doc.text(fmt(claim.netPayable), calcX + halfW - 2, cy + 6, { align: "right" });

  y = Math.max(doc.lastAutoTable.finalY, cy + 12) + 4;

  /* ── Declaration ── */
  doc.setFontSize(8);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(100, 116, 139);
  doc.text(
    "I declare that the above expenses were incurred for company work and all receipts attached are genuine.",
    margin, y
  );
  y += 7;

  /* ── Signatures ── */
  const sigW = (pageW - margin * 2) / 3;
  ["Claimed by (Employee)", "Verified by (Supervisor)", "Approved by (Management)"].forEach(
    (title, i) => {
      const sx = margin + i * sigW;
      doc.setDrawColor(...MID_GREY);
      doc.rect(sx + 1, y, sigW - 2, 22, "S");
      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(147, 197, 253);
      doc.text(title, sx + 4, y + 5);
      doc.setDrawColor(...MID_GREY);
      doc.line(sx + 4, y + 15, sx + sigW - 6, y + 15);
      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(...MID_GREY);
      doc.text("Signature / Company Stamp", sx + 4, y + 18);
      doc.text("Name: ________________   Date: ____________", sx + 4, y + 21.5);
    }
  );
  y += 26;

  /* ── Office use block (if paid/approved) ── */
  if (["approved", "paid"].includes(claim.status)) {
    if (y > pageH - 46) { doc.addPage(); y = margin; }
    y = sectionHeader(doc, "FOR OFFICE USE ONLY", y, pageW, margin);
    y = kv(doc, [
      ["Paid On",       fmtDate(claim.paidOn)],
      ["Payment Mode",  claim.paymentMode],
      ["Reference No.", claim.paymentRef],
    ], y, margin, pageW, 3);
  }

  /* ── Company Stamp Block ── */
  if (y > pageH - 42) { doc.addPage(); y = margin; }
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

  /* ── Official PowerQ Max Footer on every page ── */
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
    doc.text(`UEN: 202649167W  |  Staff Claim ${claim.claimRef || ""}`, pageW / 2, pageH - 7.5, { align: "center" });
    doc.text(`Page ${i} of ${pageCount}`, pageW - margin, pageH - 7.5, { align: "right" });
  }

  doc.save(`StaffClaim_${claim.claimRef || "draft"}.pdf`);
}
