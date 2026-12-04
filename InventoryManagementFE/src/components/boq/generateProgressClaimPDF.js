import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

const NAVY = [0, 32, 96];
const BLUE = [26, 58, 110];
const WHITE = [255, 255, 255];
const DARK = [30, 41, 59];
const MUTED = [100, 116, 139];
const LIGHT = [240, 244, 252];

const fmt = (n) => {
  const v = parseFloat(n) || 0;
  return v === 0
    ? "-"
    : v.toLocaleString("en-SG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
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

const calcRow = (r) => {
  const qty = parseFloat(r.qty) || 0;
  const rate = parseFloat(r.rate) || 0;
  const contract = qty * rate;
  const prevPct = parseFloat(r.prevPct) || 0;
  const toDatePct = parseFloat(r.toDatePct) || 0;
  const prevAmt = contract * (prevPct / 100);
  const toDateAmt = contract * (toDatePct / 100);
  const thisClaim = toDateAmt - prevAmt;
  return { contract, prevPct, prevAmt, toDatePct, toDateAmt, thisClaim };
};

const sumRows = (rows) =>
  rows.reduce(
    (acc, r) => {
      const c = calcRow(r);
      return {
        contract: acc.contract + c.contract,
        prevAmt: acc.prevAmt + c.prevAmt,
        toDateAmt: acc.toDateAmt + c.toDateAmt,
        thisClaim: acc.thisClaim + c.thisClaim,
      };
    },
    { contract: 0, prevAmt: 0, toDateAmt: 0, thisClaim: 0 }
  );

function drawCompanyHeader(doc, subtitle, pw, margin) {
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pw, 25, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(...WHITE);
  doc.text("POWERQ MAX ENGINEERING PTE LTD", pw / 2, 7.5, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(210, 225, 250);
  doc.text("10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787", pw / 2, 12, { align: "center" });
  doc.text("Tel: +65 9860 4001   |   Email: powerqmaxengineering@gmail.com", pw / 2, 16, { align: "center" });
  doc.text("UEN: 202649167W   |   BCA Registered Contractor", pw / 2, 20, { align: "center" });

  doc.setFillColor(...BLUE);
  doc.rect(margin, 27, pw - margin * 2, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...WHITE);
  doc.text(subtitle, pw / 2, 31.8, { align: "center" });
}

function drawClaimTableHeader(doc, y, margin, cw) {
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [
      [
        { content: "Item", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
        { content: "Description", rowSpan: 2, styles: { valign: "middle" } },
        { content: "Unit", rowSpan: 2, styles: { valign: "middle", halign: "center" } },
        { content: "Qty", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
        { content: "Rate (S$)", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
        { content: "Contract Amount\n(S$)", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
        { content: "Previous Cumulative", colSpan: 2, styles: { halign: "center" } },
        { content: "Cumulative To Date", colSpan: 2, styles: { halign: "center" } },
        { content: "This Claim (S$)", rowSpan: 2, styles: { valign: "middle", halign: "right" } },
      ],
      [
        { content: "%", styles: { halign: "right" } },
        { content: "Amount (S$)", styles: { halign: "right" } },
        { content: "%", styles: { halign: "right" } },
        { content: "Amount (S$)", styles: { halign: "right" } },
      ],
    ],
    body: [],
    theme: "grid",
    headStyles: { fillColor: NAVY, textColor: WHITE, fontSize: 7.5, fontStyle: "bold", cellPadding: 1.5 },
    columnStyles: {
      0: { cellWidth: 16 },
      1: { cellWidth: cw - 178 },
      2: { cellWidth: 14 },
      3: { cellWidth: 14 },
      4: { cellWidth: 20 },
      5: { cellWidth: 24 },
      6: { cellWidth: 14 },
      7: { cellWidth: 22 },
      8: { cellWidth: 14 },
      9: { cellWidth: 22 },
      10: { cellWidth: 24 },
    },
  });
  return doc.lastAutoTable.finalY;
}

function drawPageFooter(doc, pageNum, totalPages, pageLabel) {
  const pw = doc.internal.pageSize.getWidth();
  const ph = doc.internal.pageSize.getHeight();
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED);
  doc.text(`Page ${pageNum} of ${totalPages}  ${pageLabel}`, pw - 12, ph - 6, { align: "right" });
  doc.text("POWERQ MAX ENGINEERING PTE LTD", 12, ph - 6);
}

export async function generateProgressClaimPDF(project, claim, registerRows = []) {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const PW = doc.internal.pageSize.getWidth();
  const M = 12;
  const CW = PW - M * 2;

  const partA = parseRows(claim.contractWorks);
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
  // PAGE 1 OF 5 — SETUP
  // ═══════════════════════════════════════════════════════════════════════════
  drawCompanyHeader(doc, "PROGRESS CLAIM — PROJECT SETUP", PW, M);

  const drawSetupTable = (title, rows, startY, x, w) => {
    autoTable(doc, {
      startY,
      margin: { left: x, right: PW - (x + w) },
      tableWidth: w,
      head: [[{ content: title, colSpan: 2, styles: { fillColor: NAVY, textColor: WHITE, fontStyle: "bold" } }]],
      body: rows.map(([k, v]) => [k, v || "—"]),
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 2.2, textColor: DARK },
      columnStyles: {
        0: { cellWidth: w * 0.44, fontStyle: "bold", fillColor: LIGHT },
        1: { cellWidth: w * 0.56 },
      },
    });
    return doc.lastAutoTable.finalY;
  };

  const halfW = (CW - 8) / 2;
  const y1Left = drawSetupTable(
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
    38,
    M,
    halfW
  );

  const y1Right = drawSetupTable(
    "PROJECT & APPROVED QUOTATION",
    [
      ["Project title", project.projectName],
      ["Approved quotation ref.", claim.approvedQuotationRef],
      ["Quotation approved date", fmtD(claim.quotationApprovedDate)],
      ["Client PO / LOA no.", claim.poLoaNo],
      ["Project start month", claim.startMonth],
      ["Project duration (months, 12 or 24)", String(claim.durationMonths || 12)],
    ],
    38,
    M + halfW + 8,
    halfW
  );

  const row2Y = Math.max(y1Left, y1Right) + 6;
  drawSetupTable(
    "THIS CLAIM",
    [
      ["Claim no.", String(claim.claimNo || 1)],
      ["Claim month", claim.claimMonth],
      ["Claim date", fmtD(claim.claimDate)],
      ["Claim reference (automatic)", claim.claimReference || claim.claimNumber],
    ],
    row2Y,
    M,
    halfW
  );

  drawSetupTable(
    "COMMERCIAL TERMS",
    [
      ["Retention (% of work done)", `${retPct}%`],
      ["Retention limit (% of contract sum)", `${retLimitPct}%`],
      ["GST registered? (Yes / No)", claim.gstRegistered ? "Yes" : "No"],
      ["GST rate", claim.gstRegistered ? `${gstRate}%` : "N/A"],
      ["Payment terms (days)", `${claim.paymentTermsDays || 30} days`],
      ["Bank", claim.bankName],
      ["Account no.", claim.accountNo],
      ["PayNow (UEN)", claim.paynowUen],
      ["Signatory name", claim.signatoryName],
      ["Signatory designation", claim.signatoryDesignation],
    ],
    row2Y,
    M + halfW + 8,
    halfW
  );
  drawPageFooter(doc, 1, 5, "Setup");

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE 2 OF 5 — MONTHLY CLAIM (Header + Section A: Contract Works)
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage();
  drawCompanyHeader(doc, "PROGRESS CLAIM", PW, M);

  const addrLine = [project.clientAddress, project.clientAddress2].filter(Boolean).join(", ");
  const telEmail = [project.clientTel, project.clientEmail].filter(Boolean).join(" / ");
  const attnLine = [project.clientAttn, project.clientDesignation].filter(Boolean).join(" — ");
  const quotPo = [claim.approvedQuotationRef, claim.poLoaNo].filter(Boolean).join(" / ");

  autoTable(doc, {
    startY: 36,
    margin: { left: M, right: M },
    body: [
      ["Client", project.clientName || "—", "Claim Ref", claim.claimReference || claim.claimNumber || "—"],
      ["Address", addrLine || "—", "Claim Date", fmtD(claim.claimDate)],
      ["Tel / Email", telEmail || "—", "Period", claim.claimMonth || "—"],
      ["Attention", attnLine || "—", "Quotation / PO", quotPo || "—"],
      ["Project", project.projectName || "—", "", ""],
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

  let y2 = doc.lastAutoTable.finalY + 3;
  y2 = drawClaimTableHeader(doc, y2, M, CW);

  const splitA = Math.ceil(partA.length / 2);
  const partAPage2 = partA.length > 8 ? partA.slice(0, splitA) : partA;
  const partAPage3 = partA.length > 8 ? partA.slice(splitA) : [];

  const mapClaimRows = (rows) =>
    rows.map((r) => {
      const c = calcRow(r);
      return [
        r.item || "",
        r.description || "",
        r.unit || "",
        r.qty || "",
        fmt(r.rate),
        fmt(c.contract),
        c.prevPct ? `${c.prevPct}%` : "0%",
        fmt(c.prevAmt),
        c.toDatePct ? `${c.toDatePct}%` : "0%",
        fmt(c.toDateAmt),
        fmt(c.thisClaim),
      ];
    });

  autoTable(doc, {
    startY: y2,
    margin: { left: M, right: M },
    body: [
      [{ content: "A  CONTRACT WORKS (as per approved quotation)", colSpan: 11, styles: { fillColor: BLUE, textColor: WHITE, fontStyle: "bold" } }],
      ...(partAPage2.length ? mapClaimRows(partAPage2) : [["", "No items entered", "", "", "-", "-", "-", "-", "-", "-", "-"]]),
    ],
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 1.8, textColor: DARK },
    columnStyles: {
      0: { cellWidth: 16 },
      1: { cellWidth: CW - 178 },
      2: { cellWidth: 14, halign: "center" },
      3: { cellWidth: 14, halign: "right" },
      4: { cellWidth: 20, halign: "right" },
      5: { cellWidth: 24, halign: "right" },
      6: { cellWidth: 14, halign: "right" },
      7: { cellWidth: 22, halign: "right" },
      8: { cellWidth: 14, halign: "right" },
      9: { cellWidth: 22, halign: "right" },
      10: { cellWidth: 24, halign: "right", fontStyle: "bold" },
    },
  });
  drawPageFooter(doc, 2, 5, "Monthly Claim");

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE 3 OF 5 — MONTHLY CLAIM (Subtotal A + Section B: Variation Orders)
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage();
  let y3 = drawClaimTableHeader(doc, 12, M, CW);

  const page3Body = [];
  if (partAPage3.length) page3Body.push(...mapClaimRows(partAPage3));
  page3Body.push([
    { content: "SUBTOTAL A — CONTRACT WORKS", colSpan: 5, styles: { fillColor: LIGHT, fontStyle: "bold", textColor: NAVY } },
    { content: fmt(subA.contract), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
    { content: "", styles: { fillColor: LIGHT } },
    { content: fmt(subA.prevAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
    { content: "", styles: { fillColor: LIGHT } },
    { content: fmt(subA.toDateAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
    { content: fmt(subA.thisClaim), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right", textColor: NAVY } },
  ]);
  page3Body.push([
    { content: "B  APPROVED VARIATION ORDERS (enter VO ref. in Item column)", colSpan: 11, styles: { fillColor: BLUE, textColor: WHITE, fontStyle: "bold" } },
  ]);
  page3Body.push(...(partB.length ? mapClaimRows(partB) : [["", "No variation orders", "", "", "-", "-", "-", "-", "-", "-", "-"]]));

  autoTable(doc, {
    startY: y3,
    margin: { left: M, right: M },
    body: page3Body,
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 1.8, textColor: DARK },
    columnStyles: {
      0: { cellWidth: 16 },
      1: { cellWidth: CW - 178 },
      2: { cellWidth: 14, halign: "center" },
      3: { cellWidth: 14, halign: "right" },
      4: { cellWidth: 20, halign: "right" },
      5: { cellWidth: 24, halign: "right" },
      6: { cellWidth: 14, halign: "right" },
      7: { cellWidth: 22, halign: "right" },
      8: { cellWidth: 14, halign: "right" },
      9: { cellWidth: 22, halign: "right" },
      10: { cellWidth: 24, halign: "right", fontStyle: "bold" },
    },
  });
  drawPageFooter(doc, 3, 5, "Monthly Claim");

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE 4 OF 5 — MONTHLY CLAIM (Subtotal B + Claim Summary + SOP + Signatures)
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage();
  let y4 = drawClaimTableHeader(doc, 12, M, CW);

  autoTable(doc, {
    startY: y4,
    margin: { left: M, right: M },
    body: [
      [
        { content: "SUBTOTAL B — VARIATION ORDERS", colSpan: 5, styles: { fillColor: LIGHT, fontStyle: "bold", textColor: NAVY } },
        { content: fmt(subB.contract), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
        { content: "", styles: { fillColor: LIGHT } },
        { content: fmt(subB.prevAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
        { content: "", styles: { fillColor: LIGHT } },
        { content: fmt(subB.toDateAmt), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right" } },
        { content: fmt(subB.thisClaim), styles: { fillColor: LIGHT, fontStyle: "bold", halign: "right", textColor: NAVY } },
      ],
    ],
    theme: "grid",
    styles: { fontSize: 7.5, cellPadding: 2 },
    columnStyles: {
      0: { cellWidth: 16 },
      1: { cellWidth: CW - 178 },
      2: { cellWidth: 14 },
      3: { cellWidth: 14 },
      4: { cellWidth: 20 },
      5: { cellWidth: 24 },
      6: { cellWidth: 14 },
      7: { cellWidth: 22 },
      8: { cellWidth: 14 },
      9: { cellWidth: 22 },
      10: { cellWidth: 24 },
    },
  });

  y4 = doc.lastAutoTable.finalY + 5;

  // CLAIM SUMMARY
  autoTable(doc, {
    startY: y4,
    margin: { left: M, right: M },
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

  y4 = doc.lastAutoTable.finalY + 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...NAVY);
  doc.text("Payment", M, y4);
  y4 += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(...DARK);
  doc.text(
    `Terms: ${claim.paymentTermsDays || 30} days   |   Bank: ${claim.bankName || "—"}   |   Account No.: ${claim.accountNo || "—"}   |   PayNow (UEN): ${claim.paynowUen || "202649167W"}`,
    M,
    y4
  );
  y4 += 5;

  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(...MUTED);
  doc.text(
    "This is a payment claim made under the Building and Construction Industry Security of Payment Act 2004.",
    M,
    y4
  );
  y4 += 8;

  // Signatures
  const sigW = (CW - 12) / 2;
  [
    ["Submitted by: POWERQ MAX ENGINEERING PTE LTD", `Name: ${claim.signatoryName || "_________________________"}`, `Date: ${fmtD(claim.claimDate)}`],
    ["Agreed & Confirmed by:", `Name: _______________________   Company: ${project.clientName || "_____________"}`, "Date: _____________"],
  ].forEach(([hdr, line1, line2], i) => {
    const sx = M + i * (sigW + 12);
    doc.setDrawColor(180, 190, 210);
    doc.rect(sx, y4, sigW, 28, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(...NAVY);
    doc.text(hdr, sx + 3, y4 + 5);
    doc.line(sx + 3, y4 + 17, sx + sigW - 3, y4 + 17);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...MUTED);
    doc.text("Signature / Company Stamp", sx + 3, y4 + 20.5);
    doc.setTextColor(...DARK);
    doc.text(`${line1}     ${line2}`, sx + 3, y4 + 25.5);
  });
  drawPageFooter(doc, 4, 5, "Monthly Claim");

  // ═══════════════════════════════════════════════════════════════════════════
  // PAGE 5 OF 5 — CLAIM REGISTER (24 rows)
  // ═══════════════════════════════════════════════════════════════════════════
  doc.addPage();
  drawCompanyHeader(doc, "MONTHLY CLAIM REGISTER — CLAIMED, CERTIFIED & PAID", PW, M);

  autoTable(doc, {
    startY: 36,
    margin: { left: M, right: M },
    body: [[
      `Project: ${project.projectName || "—"}`,
      `Client: ${project.clientName || "—"}`,
      `Contract Sum (S$): ${fmt(grossContract || project.originalContractSum || claim.originalContractSum || 0)}`,
    ]],
    theme: "grid",
    styles: { fontSize: 8, fontStyle: "bold", fillColor: LIGHT, textColor: DARK, cellPadding: 2 },
  });

  const regMap = {};
  (registerRows || []).forEach((r) => {
    regMap[r.rowNo] = r;
  });

  const regBody = [];
  const regTotals = { excl: 0, gst: 0, total: 0, cert: 0, paid: 0, out: 0 };

  for (let i = 1; i <= 24; i++) {
    const r = regMap[i] || {};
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
      String(i),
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
  }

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
  drawPageFooter(doc, 5, 5, "Claim Register");

  const ref = claim.claimReference || claim.claimNumber || project.projectNumber || "ProgressClaim";
  doc.save(`${ref}_5Pages.pdf`);
}
