import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { COMPANY_STAMP_BASE64, POWERQ_LOGO_BASE64 } from "../../assets/invoiceLogos";
import { normalizeContractWorks, calcClaimRow, sumClaimRows, DEFAULT_INVOICE_PAYMENT, filterRegisterRowsForClaim } from "./boqUtils";

const NAVY = [27, 54, 93];
const BLUE = [26, 58, 110];
const WHITE = [255, 255, 255];
const DARK = [30, 41, 59];
const MUTED = [100, 116, 139];
const LIGHT = [235, 241, 250];

const fmt = (n) => {
  const v = parseFloat(n) || 0;
  if (v === 0) return "-";
  const formatted = Math.abs(v).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `-$${formatted}` : `$${formatted}`;
};

const fmtD = (d) => {
  if (!d) return "—";
  try {
    return new Date(d).toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return String(d);
  }
};

const parseRows = (raw) => {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {}
  }
  return [];
};

const sumRows = sumClaimRows;

function drawCompanyHeader(doc, subtitle, pw, margin) {
  if (POWERQ_LOGO_BASE64) {
    try {
      doc.addImage(POWERQ_LOGO_BASE64, "PNG", margin, 6, 22, 16);
    } catch (_) {}
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...NAVY);
  doc.text("POWERQ MAX ENGINEERING PTE LTD", pw / 2, 10, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text("10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787", pw / 2, 14.5, { align: "center" });
  doc.text("Tel: +65 9860 4001   |   Email: powerqmaxengineering@gmail.com", pw / 2, 18.5, { align: "center" });
  doc.text("UEN: 202649167W   |   BCA Registered Contractor", pw / 2, 22.5, { align: "center" });

  doc.setFillColor(...NAVY);
  doc.rect(margin, 26, pw - margin * 2, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text(subtitle, pw / 2, 30.8, { align: "center" });
}

function drawPageFooter(doc, pageNum, totalPages, pageLabel) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(`Page ${pageNum} of ${totalPages}`, pw / 2, ph - 6, { align: "center" });
  doc.text(pageLabel || "", pw - 12, ph - 6, { align: "right" });
}

export async function generateProgressClaimPDF(project, claim, registerRows = []) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const P1_W = doc.internal.pageSize.getWidth();
  const M = 12;
  const P1_CW = P1_W - M * 2;
  const pageLabels = { 1: "Progress Claim" };

  const partA = normalizeContractWorks(parseRows(claim.contractWorks));
  const partB = parseRows(claim.variationOrders);
  const subA = sumRows(partA);
  const subB = sumRows(partB);

  const grossContract = subA.contract + subB.contract;
  const grossPrev = subA.prevAmt + subB.prevAmt;
  const grossToDate = subA.toDateAmt + subB.toDateAmt;
  const grossThisClaim = subA.thisClaim + subB.thisClaim;

  const retPct = parseFloat(claim.retentionPct) || 0;
  const retLimitPct = parseFloat(claim.retentionLimitPct) || 0;
  const maxRet = retLimitPct > 0 ? grossContract * (retLimitPct / 100) : Infinity;
  const retPrev = -Math.min(grossPrev * (retPct / 100), maxRet);
  const retToDate = -Math.min(grossToDate * (retPct / 100), maxRet);
  const retThisClaim = retToDate - retPrev;

  const netPrev = grossPrev + retPrev;
  const netToDate = grossToDate + retToDate;
  const netThisClaim = grossThisClaim + retThisClaim;

  const gstRate = claim.gstRegistered ? parseFloat(claim.gstPct) || 0 : 0;
  const gstThisClaim = claim.gstRegistered ? Math.max(netThisClaim, 0) * (gstRate / 100) : 0;
  const amountDue = netThisClaim + gstThisClaim;

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE 1 — PROGRESS CLAIM OVERVIEW (Portrait A4, stacked full-width matching PDF template)
  // ═══════════════════════════════════════════════════════════════════════════
  drawCompanyHeader(doc, "PROGRESS CLAIM", P1_W, M);

  const drawSetupTable = (title, rows, startY) => {
    autoTable(doc, {
      startY,
      margin: { left: M, right: M },
      tableWidth: P1_CW,
      head: [[{ content: title, colSpan: 2, styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", fontSize: 8.5, cellPadding: 1.8 } }]],
      body: rows.map(([k, v]) => [k, v || "—"]),
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 1.7, textColor: DARK, lineColor: [185, 200, 224], lineWidth: 0.2 },
      columnStyles: {
        0: { cellWidth: P1_CW * 0.36, fontStyle: "bold", fillColor: [248, 250, 254] },
        1: { cellWidth: P1_CW * 0.64 },
      },
    });
    return doc.lastAutoTable.finalY;
  };

  let yP1 = drawSetupTable(
    "CLIENT / MAIN CONTRACTOR",
    [
      ["Company name", project.clientName],
      ["Address line 1", project.clientAddress],
      ["Address line 2", project.clientAddress2],
      ["Tel", project.clientTel],
      ["Email", project.clientEmail],
      ["Attention (name)", project.clientAttn],
      ["Designation", project.clientDesignation],
    ],
    36
  );

  yP1 = drawSetupTable(
    "PROJECT & APPROVED QUOTATION",
    [
      ["Project title", project.projectName],
      ["Approved quotation ref.", claim.approvedQuotationRef],
      ["Quotation approved date", fmtD(claim.quotationApprovedDate)],
      ["Client PO / LOA no.", claim.poLoaNo],
      ["Project start month", claim.startMonth],
      ["Project duration (months)", String(claim.durationMonths || 12)],
    ],
    yP1 + 4.5
  );

  yP1 = drawSetupTable(
    "THIS CLAIM",
    [
      ["Claim no.", String(claim.claimNo || 1)],
      ["Claim month", claim.claimMonth],
      ["Claim date", fmtD(claim.claimDate)],
      ["Claim reference (automatic)", claim.claimReference || claim.claimNumber],
    ],
    yP1 + 4.5
  );

  drawSetupTable(
    "COMMERCIAL TERMS",
    [
      ["Retention (% of work done)", `${retPct}%`],
      ["Retention limit (% of contract sum)", `${retLimitPct}%`],
      ["GST registered? (Yes / No)", claim.gstRegistered ? "Yes" : "No"],
      ["GST rate", claim.gstRegistered ? `${gstRate}%` : "N/A"],
      ["Payment terms (days)", `${claim.paymentTermsDays || 30} days`],
      ["Bank", claim.bankName || DEFAULT_INVOICE_PAYMENT.bankName],
      ["Account no.", claim.accountNo || DEFAULT_INVOICE_PAYMENT.accountNo],
      ["PayNow (UEN)", claim.paynowUen || DEFAULT_INVOICE_PAYMENT.paynowUen],
      ["Signatory name", claim.signatoryName],
      ["Signatory designation", claim.signatoryDesignation],
    ],
    yP1 + 4.5
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // MONTHLY CLAIM (Landscape A4: Contract Works + Variation Orders + Summary)
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage("a4", "landscape");
  const PW = doc.internal.pageSize.getWidth();
  const PH = doc.internal.pageSize.getHeight();
  const CW = PW - M * 2;
  const monthlyStartPage = doc.getNumberOfPages();
  drawCompanyHeader(doc, "PROGRESS CLAIM", PW, M);

  const addrLine = [project.clientAddress, project.clientAddress2].filter(Boolean).join(", ");
  const telEmail = [project.clientTel, project.clientEmail].filter(Boolean).join(" / ");
  const attnLine = [project.clientAttn, project.clientDesignation].filter(Boolean).join(" — ");
  const quotPo = [claim.approvedQuotationRef, claim.poLoaNo].filter(Boolean).join(" / ");
  const periodLabel = claim.claimMonth || claim.startMonth || (claim.claimDate ? String(claim.claimDate).slice(0, 7) : "—");

  autoTable(doc, {
    startY: 36,
    margin: { left: M, right: M },
    body: [
      ["Client", project.clientName || "—", "Claim Ref", claim.claimReference || claim.claimNumber || "—"],
      ["Address", addrLine || "—", "Claim Date", fmtD(claim.claimDate)],
      ["Tel / Email", telEmail || "—", "Period", periodLabel],
      ["Attention", attnLine || "—", "Quotation / PO", quotPo || "—"],
      ["Project", project.projectName || "—", "Claim No.", `Claim #${claim.claimNo || 1}`],
    ],
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 1.8, textColor: DARK },
    columnStyles: {
      0: { cellWidth: 26, fontStyle: "bold", fillColor: LIGHT },
      1: { cellWidth: CW * 0.48 },
      2: { cellWidth: 28, fontStyle: "bold", fillColor: LIGHT },
      3: { cellWidth: CW - 54 - CW * 0.48 },
    },
  });

  const mapClaimRows = (rows) =>
    rows.map((r) => {
      const c = calcClaimRow(r);
      return [
        r.item || "",
        r.description || "",
        r.unit || "",
        r.qty || "",
        fmt(r.rate),
        fmt(c.contract),
        c.toDateQty || 0,
        c.toDatePct ? `${c.toDatePct}%` : "0%",
        fmt(c.toDateAmt),
        c.prevQty || 0,
        c.prevPct ? `${c.prevPct}%` : "0%",
        fmt(c.prevAmt),
        c.thisClaimQty || 0,
        c.thisClaimPct ? `${c.thisClaimPct}%` : "0%",
        fmt(c.thisClaim),
      ];
    });

  const partBNonEmpty = partB.filter(
    (r) =>
      (r.item && String(r.item).trim()) ||
      (r.description && String(r.description).trim()) ||
      (parseFloat(r.rate) || 0) !== 0
  );

  const claimTableBody = [
    [{ content: "A  CONTRACT WORKS (as per approved quotation)", colSpan: 15, styles: { fillColor: BLUE, textColor: WHITE, fontStyle: "bold" } }],
    ...(partA.length ? mapClaimRows(partA) : [["", "No items entered", "", "", "-", "-", "-", "-", "-", "-", "-", "-", "-", "-", "-"]]),
    [
      { content: "SUBTOTAL A — CONTRACT WORKS", colSpan: 5, styles: { fillColor: LIGHT, fontStyle: "bold", textColor: NAVY } },
      { content: fmt(subA.contract), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: fmt(subA.toDateAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: fmt(subA.prevAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: fmt(subA.thisClaim), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right", textColor: NAVY } },
    ],
    [{ content: "B  APPROVED VARIATION ORDERS (enter VO ref. in Item column)", colSpan: 15, styles: { fillColor: BLUE, textColor: WHITE, fontStyle: "bold" } }],
    ...(partBNonEmpty.length ? mapClaimRows(partBNonEmpty) : [["", "No variation orders", "", "", "-", "-", "-", "-", "-", "-", "-", "-", "-", "-", "-"]]),
    [
      { content: "SUBTOTAL B — VARIATION ORDERS", colSpan: 5, styles: { fillColor: LIGHT, fontStyle: "bold", textColor: NAVY } },
      { content: fmt(subB.contract), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: fmt(subB.toDateAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: fmt(subB.prevAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: "", styles: { fillColor: LIGHT } },
      { content: fmt(subB.thisClaim), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right", textColor: NAVY } },
    ],
  ];

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 3,
    margin: { left: M, right: M, top: 12, bottom: 14 },
    showHead: "everyPage",
    head: [
      [
        { content: "Item", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
        { content: "Description", rowSpan: 2, styles: { valign: "middle" } },
        { content: "Unit", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
        { content: "Qty", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
        { content: "Rate\n(S$)", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
        { content: "Contract\nAmt (S$)", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
        { content: "Cumulative To Date", colSpan: 3, styles: { halign: "center" } },
        { content: "Previous Claim", colSpan: 3, styles: { halign: "center" } },
        { content: "This Claim", colSpan: 3, styles: { halign: "center" } },
      ],
      [
        { content: "Qty", styles: { halign: "right" } },
        { content: "%", styles: { halign: "right" } },
        { content: "Amt (S$)", styles: { halign: "right" } },
        { content: "Qty", styles: { halign: "right" } },
        { content: "%", styles: { halign: "right" } },
        { content: "Amt (S$)", styles: { halign: "right" } },
        { content: "Qty", styles: { halign: "right" } },
        { content: "%", styles: { halign: "right" } },
        { content: "Amt (S$)", styles: { halign: "right" } },
      ],
    ],
    body: claimTableBody,
    theme: "grid",
    headStyles: { fillColor: NAVY, textColor: WHITE, fontSize: 6.8, fontStyle: "bold", cellPadding: 1.2 },
    styles: { fontSize: 6.8, cellPadding: 1.4, textColor: DARK },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: CW - 203 },
      2: { cellWidth: 10, halign: "center" },
      3: { cellWidth: 11, halign: "right" },
      4: { cellWidth: 15, halign: "right" },
      5: { cellWidth: 20, halign: "right" },
      6: { cellWidth: 11, halign: "right" },
      7: { cellWidth: 11, halign: "right" },
      8: { cellWidth: 20, halign: "right", fontStyle: "bold" },
      9: { cellWidth: 11, halign: "right" },
      10: { cellWidth: 11, halign: "right" },
      11: { cellWidth: 20, halign: "right" },
      12: { cellWidth: 11, halign: "right" },
      13: { cellWidth: 11, halign: "right" },
      14: { cellWidth: 20, halign: "right", fontStyle: "bold" },
    },
  });

  let yClaim = doc.lastAutoTable.finalY + 5;
  if (yClaim + 62 > PH - 14) {
    doc.addPage();
    yClaim = 12;
  }

  // CLAIM SUMMARY
  autoTable(doc, {
    startY: yClaim,
    margin: { left: M, right: M, top: 12, bottom: 14 },
    head: [
      [{ content: "CLAIM SUMMARY", colSpan: 5, styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold" } }],
      ["Description", "Contract (S$)", "Previous (S$)", "To Date (S$)", "This Claim (S$)"],
    ],
    body: [
      ["1.  Contract works (A)", fmt(subA.contract), fmt(subA.prevAmt), fmt(subA.toDateAmt), fmt(subA.thisClaim)],
      ["2.  Variation orders (B)", fmt(subB.contract), fmt(subB.prevAmt), fmt(subB.toDateAmt), fmt(subB.thisClaim)],
      [
        { content: "3.  Gross value of work done (1 + 2)", styles: { fontStyle: "bold", fillColor: LIGHT } },
        { content: fmt(grossContract), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
        { content: fmt(grossPrev), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
        { content: fmt(grossToDate), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
        { content: fmt(grossThisClaim), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
      ],
      [
        `4.  Less retention (${retPct}%, limit ${retLimitPct}% of contract sum)`,
        "-",
        fmt(retPrev),
        fmt(retToDate),
        fmt(retThisClaim),
      ],
      [
        { content: "5.  Net value of work done (3 + 4)", styles: { fontStyle: "bold", fillColor: LIGHT } },
        { content: "-", styles: { fillColor: LIGHT, halign: "right" } },
        { content: fmt(netPrev), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
        { content: fmt(netToDate), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
        { content: fmt(netThisClaim), styles: { fontStyle: "bold", fillColor: LIGHT, halign: "right" } },
      ],
      [
        claim.gstRegistered ? `6.  GST (${gstRate}%)` : "6.  GST — not applicable (not GST registered)",
        "-",
        "-",
        "-",
        claim.gstRegistered ? fmt(gstThisClaim) : "-",
      ],
      [
        { content: "AMOUNT DUE THIS CLAIM (S$)", colSpan: 4, styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", fontSize: 9.5 } },
        { content: fmt(amountDue), styles: { fillColor: NAVY, textColor: [251, 191, 36], fontStyle: "bold", halign: "right", fontSize: 10 } },
      ],
    ],
    theme: "grid",
    headStyles: { fillColor: BLUE, textColor: WHITE, fontSize: 8, fontStyle: "bold" },
    styles: { fontSize: 8, cellPadding: 2.2, textColor: DARK },
    columnStyles: {
      0: { cellWidth: CW - 120 },
      1: { cellWidth: 30, halign: "right" },
      2: { cellWidth: 30, halign: "right" },
      3: { cellWidth: 30, halign: "right" },
      4: { cellWidth: 30, halign: "right" },
    },
  });

  yClaim = doc.lastAutoTable.finalY + 5;
  if (yClaim + 56 > PH - 14) {
    doc.addPage("a4", "landscape");
    yClaim = 14;
  }

  autoTable(doc, {
    startY: yClaim,
    margin: { left: M, right: M },
    body: [[
      { content: "Payment", styles: { fontStyle: "bold", fillColor: LIGHT, textColor: NAVY, cellWidth: 28 } },
      {
        content: `Payment Terms: ${claim.paymentTermsDays || 30} days   |   Bank: ${claim.bankName || DEFAULT_INVOICE_PAYMENT.bankName}   |   Account No.: ${claim.accountNo || DEFAULT_INVOICE_PAYMENT.accountNo}   |   PayNow (UEN): ${claim.paynowUen || DEFAULT_INVOICE_PAYMENT.paynowUen}`,
        styles: { textColor: DARK },
      },
    ]],
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 2 },
  });

  yClaim = doc.lastAutoTable.finalY + 4.5;

  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(
    "This is a payment claim made under the Building and Construction Industry Security of Payment Act 2004.",
    M,
    yClaim
  );
  yClaim += 7;

  // Signatures matching Page 4 template
  const sigW = (CW - 18) / 2;
  const sigBlocks = [
    {
      hdr: "Submitted by: POWERQ MAX ENGINEERING PTE LTD",
      hasCompanyStamp: true,
      lines: [
        `Name: ${claim.signatoryName || ""}${claim.signatoryDesignation ? ` (${claim.signatoryDesignation})` : ""}`,
        `Date: ${claim.claimDate ? fmtD(claim.claimDate) : ""}`,
      ],
    },
    {
      hdr: "Agreed & Confirmed by:",
      hasCompanyStamp: false,
      lines: [
        `Company: ${project.clientName || ""}${claim.confirmedByName ? `   |   Name: ${claim.confirmedByName}` : ""}`,
        `Date: ${claim.confirmedDate ? fmtD(claim.confirmedDate) : ""}`,
      ],
    },
  ];
  sigBlocks.forEach((blk, i) => {
    const sx = M + i * (sigW + 18);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...DARK);
    doc.text(blk.hdr, sx, yClaim);
    if (blk.hasCompanyStamp && COMPANY_STAMP_BASE64) {
      try {
        doc.addImage(COMPANY_STAMP_BASE64, "PNG", sx + sigW / 2 - 7.5, yClaim + 2.5, 15, 15);
      } catch (_) {}
    }
    doc.setDrawColor(140, 155, 175);
    doc.line(sx, yClaim + 20, sx + sigW, yClaim + 20);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(...MUTED);
    doc.text("Signature / Company Stamp", sx, yClaim + 24);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(...DARK);
    doc.text(blk.lines[0], sx, yClaim + 28.5);
    doc.text(blk.lines[1], sx, yClaim + 33);
  });

  for (let p = monthlyStartPage; p <= doc.getNumberOfPages(); p++) {
    pageLabels[p] = "Monthly Claim";
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // CLAIM REGISTER (Arrived & Claimed Months)
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage("a4", "landscape");
  const regStartPage = doc.getNumberOfPages();
  drawCompanyHeader(doc, "MONTHLY CLAIM REGISTER — CLAIMED, CERTIFIED & PAID", PW, M);

  autoTable(doc, {
    startY: 36,
    margin: { left: M, right: M },
    body: [
      [
        { content: "Project", styles: { fontStyle: "bold", fillColor: LIGHT, textColor: NAVY, cellWidth: 28 } },
        { content: project.projectName || "—", colSpan: 3, styles: { textColor: DARK } },
      ],
      [
        { content: "Client", styles: { fontStyle: "bold", fillColor: LIGHT, textColor: NAVY, cellWidth: 28 } },
        { content: project.clientName || "—", styles: { cellWidth: CW - 108, textColor: DARK } },
        { content: "Contract Sum (S$)", styles: { fontStyle: "bold", fillColor: LIGHT, textColor: NAVY, cellWidth: 38, halign: "right" } },
        { content: fmt(grossContract || project.originalContractSum || claim.originalContractSum || 0), styles: { cellWidth: 42, fontStyle: "bold", halign: "right", textColor: DARK } },
      ],
    ],
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 1.8 },
  });

  const regBody = [];
  const regTotals = { excl: 0, gst: 0, total: 0, cert: 0, paid: 0, out: 0 };
  const filteredRegisterRows = filterRegisterRowsForClaim(registerRows, claim);
  const rowsToPrint = (filteredRegisterRows && filteredRegisterRows.length > 0)
    ? filteredRegisterRows
    : [{
        rowNo: 1,
        monthLabel: periodLabel,
        claimRef: claim.claimReference || claim.claimNumber || "",
        amountExclGst: Math.max(netThisClaim, 0),
        gstAmount: gstThisClaim,
        totalClaimed: amountDue,
        amountCertified: 0,
        dateCertified: "",
        amountPaid: 0,
        datePaid: "",
        outstanding: amountDue,
        remarks: "",
      }];

  rowsToPrint.forEach((r, idx) => {
    const excl = parseFloat(r.amountExclGst) || 0;
    const gst = parseFloat(r.gstAmount) || 0;
    const total = parseFloat(r.totalClaimed) || 0;
    const cert = parseFloat(r.amountCertified) || 0;
    const paid = parseFloat(r.amountPaid) || 0;
    const out = parseFloat(r.outstanding) || 0;

    regTotals.excl += excl;
    regTotals.gst += gst;
    regTotals.total += total;
    regTotals.cert += cert;
    regTotals.paid += paid;
    regTotals.out += out;

    regBody.push([
      String(r.rowNo || idx + 1),
      r.monthLabel || "",
      r.claimRef || "",
      excl ? fmt(excl) : "",
      gst ? fmt(gst) : "",
      total ? fmt(total) : "",
      cert ? fmt(cert) : "",
      r.dateCertified ? fmtD(r.dateCertified) : "",
      paid ? fmt(paid) : "",
      r.datePaid ? fmtD(r.datePaid) : "",
      out ? fmt(out) : "",
      r.remarks || "",
    ]);
  });

  autoTable(doc, {
    startY: doc.lastAutoTable.finalY + 2,
    margin: { left: M, right: M },
    head: [[
      "No.",
      "Month",
      "Claim Ref",
      "Amount Claimed\nexcl. GST (S$)",
      "GST (S$)",
      "Total Claimed\n(S$)",
      "Amount Certified\n(S$)",
      "Date Certified",
      "Amount Paid\n(S$)",
      "Date Paid",
      "Outstanding\n(S$)",
      "Remarks",
    ]],
    body: regBody,
    foot: [[
      { content: "TOTAL", colSpan: 3, styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold" } },
      { content: fmt(regTotals.excl), styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", halign: "right" } },
      { content: fmt(regTotals.gst), styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", halign: "right" } },
      { content: fmt(regTotals.total), styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", halign: "right" } },
      { content: fmt(regTotals.cert), styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: NAVY } },
      { content: fmt(regTotals.paid), styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: NAVY } },
      { content: fmt(regTotals.out), styles: { fillColor: NAVY, textColor: [251, 191, 36], fontStyle: "bold", halign: "right" } },
      { content: "", styles: { fillColor: NAVY } },
    ]],
    theme: "grid",
    headStyles: { fillColor: BLUE, textColor: WHITE, fontSize: 6.8, fontStyle: "bold", halign: "center", cellPadding: 1.4 },
    styles: { fontSize: 6.8, cellPadding: 1.15, textColor: DARK },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      1: { cellWidth: 18 },
      2: { cellWidth: 26 },
      3: { cellWidth: 24, halign: "right" },
      4: { cellWidth: 18, halign: "right" },
      5: { cellWidth: 24, halign: "right" },
      6: { cellWidth: 24, halign: "right" },
      7: { cellWidth: 22, halign: "center" },
      8: { cellWidth: 22, halign: "right" },
      9: { cellWidth: 22, halign: "center" },
      10: { cellWidth: 22, halign: "right" },
      11: { cellWidth: CW - 230 },
    },
  });

  const noteY = doc.lastAutoTable.finalY + 4;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(7);
  doc.setTextColor(...MUTED);
  doc.text(
    "Months follow the project start month and duration on the Setup sheet. Enter each month's claim amount (from the Monthly Claim), then the certified and paid amounts as they come in.",
    M,
    noteY
  );

  const totalPages = doc.getNumberOfPages();
  for (let p = regStartPage; p <= totalPages; p++) {
    pageLabels[p] = "Claim Register";
  }
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawPageFooter(doc, p, totalPages, pageLabels[p] || "");
  }

  const ref = claim.claimReference || claim.claimNumber || project.projectNumber || "ProgressClaim";
  doc.save(`${ref}_ProgressClaim.pdf`);
}
