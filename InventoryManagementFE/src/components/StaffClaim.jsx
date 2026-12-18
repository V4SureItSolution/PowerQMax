import React, { useState, useEffect, useCallback, useMemo } from "react";
import axios from "axios";
import {
  Receipt, Plus, RefreshCw, Search, ArrowLeft, Eye, Pencil, Save, FileText,
  Printer, Trash2, Send, CheckCircle, DollarSign, Wallet, Clock, User,
  PieChart, Calculator, FileCheck, Info
} from "lucide-react";
import { ActionGroup, ActionBtn } from "./ActionMenu";
import { loadSessionDraft, saveSessionDraft, clearSessionDraft } from "../utils/sessionDraft";
import { generateStaffClaimPDF } from "./generateStaffClaimPDF";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64, COMPANY_STAMP_BASE64 } from "../assets/invoiceLogos";

const COMPANY_STAMP_CSS = `
  .pqm-stamp-block { display: inline-flex; flex-direction: column; align-items: flex-start; page-break-inside: avoid; break-inside: avoid; }
  .pqm-stamp-heading { font-weight: 700; font-size: 9pt; color: #000000 !important; margin-bottom: 4px; text-align: left; white-space: nowrap; }
  .pqm-stamp-img-wrap { width: 195px; display: flex; align-items: center; justify-content: center; margin: 2px 0 4px 0; }
  .company-stamp { width: 66px; height: 66px; object-fit: contain; mix-blend-mode: multiply; display: block; margin: 0 auto; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .pqm-stamp-legend { font-size: 7.8pt; color: #666666 !important; text-align: left; white-space: nowrap; }
  @page { size: A4 portrait; margin: 0; }
  body { position: relative; margin: 0; padding: 8mm 12mm 17mm 12mm !important; box-sizing: border-box; }
  .doc-footer { position: fixed; bottom: 5mm; left: 12mm; right: 12mm; border-top: 1px solid #cbd5e1; background: #ffffff; padding: 5px 0 0 0; z-index: 9999; page-break-inside: avoid; display: flex; justify-content: space-between; align-items: center; }
  .doc-footer-company { font-family: Arial, Helvetica, sans-serif; font-size: 9.5px; font-weight: 700; color: #0b2f6b !important; letter-spacing: 0.2px; }
  .doc-footer-pages { font-family: Arial, Helvetica, sans-serif; font-size: 10px; color: #475569 !important; line-height: 1.2; text-align: right; }
`;

const renderCompanyStampBlock = (
  title = "For PowerQ Max Engineering Pte Ltd",
  legend = "This is a computer-generated document. No signature is required."
) => `
  <div class="pqm-stamp-block">
    <div class="pqm-stamp-heading">${title}</div>
    <div class="pqm-stamp-img-wrap">
      <img src="${COMPANY_STAMP_BASE64}" alt="PowerQ Max Company Stamp" class="company-stamp" />
    </div>
    <div class="pqm-stamp-legend">${legend}</div>
  </div>
`;

const renderDocumentFooterHtml = (currentPage = 1, totalPages = 1) => `
  <div class="doc-footer">
    <div class="doc-footer-company">POWERQ MAX ENGINEERING PTE LTD &nbsp;&bull;&nbsp; UEN: 202649167W &nbsp;&bull;&nbsp; Tel: +65 9860 4001</div>
    <div class="doc-footer-pages">Page <span class="page-current">${currentPage}</span> of <span class="page-total">${totalPages}</span></div>
  </div>
`;

const DOC_PRINT_SCRIPT = `
  <script>
    function initPrintDoc() {
      try {
        var container = document.querySelector('.invoice-container, .po-container, .do-container, .quotation-container, .claim-container') || document.body;
        var totalPages = Math.max(1, Math.ceil((container.scrollHeight || document.body.scrollHeight) / 1040));
        var totalEls = document.querySelectorAll('.page-total');
        for (var i = 0; i < totalEls.length; i++) totalEls[i].textContent = totalPages;
      } catch (e) {}
      setTimeout(function() { try { window.focus(); } catch (err) {} window.print(); }, 350);
    }
    if (document.readyState === 'complete') initPrintDoc(); else window.onload = initPrintDoc;
  </script>
`;

const printDocumentHtml = (printContent, documentTitle) => {
  let docTitle = documentTitle;
  if (!docTitle && printContent) {
    const match = printContent.match(/<title>([^<]+)<\/title>/i);
    if (match && match[1]) docTitle = match[1].trim();
  }
  if (docTitle && printContent && /<title>[^<]*<\/title>/i.test(printContent)) {
    printContent = printContent.replace(/<title>[^<]*<\/title>/i, `<title>${docTitle}</title>`);
  }
  try {
    let printFrame = document.getElementById('print-clean-iframe');
    if (printFrame) printFrame.parentNode.removeChild(printFrame);
    printFrame = document.createElement('iframe');
    printFrame.id = 'print-clean-iframe';
    Object.assign(printFrame.style, { position: 'fixed', top: '0', left: '0', width: '800px', height: '1000px', border: '0', opacity: '0', pointerEvents: 'none', zIndex: '-9999' });
    document.body.appendChild(printFrame);
    const frameDoc = printFrame.contentWindow.document;
    frameDoc.open(); frameDoc.write(printContent); frameDoc.close();
    if (docTitle) { try { frameDoc.title = docTitle; } catch (e) {} }
    if (!/window\.print\s*\(/i.test(printContent)) {
      setTimeout(() => { try { printFrame.contentWindow.focus(); printFrame.contentWindow.print(); } catch (e) {} }, 350);
    }
  } catch (err) {
    const printWin = window.open('', '_blank');
    if (printWin) { printWin.document.open(); printWin.document.write(printContent); printWin.document.close(); }
  }
};

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5000";
const CATEGORIES = [
  'Dormitory Rental',
  'Office Rental',
  'Building Materials',
  'Electrical Materials',
  'Air-Conditioning (AC) Materials',
  'Timber & Wooden Materials',
  'Hardware Supplies',
  'Crane Lorry Rental',
  'Tipper Lorry Rental',
  'Scaffolding Rental',
  'Scissor Lift Rental',
  'Boom Lift Rental',
  'Excavator Rental',
  'Excavator Repairs',
  'Repairs & Maintenance',
  'Diesel Fuel',
  'MOM Worker Levy',
  'CPF Contributions',
  'Insurance',
  'Medical Expenses',
  'Loan Repayment',
  'Transport/Taxi',
  'Fuel/Petrol',
  'Parking',
  'ERP/Toll',
  'Meals',
  'Materials/Tools',
  'Phone',
  'Others',
];
const STATUSES   = ['draft','submitted','verified','approved','paid'];
const STATUS_COLOR = { draft:'#94a3b8', submitted:'#f59e0b', verified:'#38bdf8', approved:'#10b981', paid:'#a78bfa' };

const fmt = n => (parseFloat(n)||0).toLocaleString('en-SG',{minimumFractionDigits:2,maximumFractionDigits:2});
const today = () => new Date().toISOString().split('T')[0];

const T = {
  page:  {padding:'24px 28px',backgroundColor:'#0f172a',minHeight:'100vh',color:'#e2e8f0',fontFamily:"'Inter',system-ui,sans-serif",boxSizing:'border-box'},
  card:  {backgroundColor:'#1e293b',border:'1px solid #334155',borderRadius:12,overflow:'hidden'},
  sectionHead: {padding:'12px 16px',backgroundColor:'#111827',borderBottom:'1px solid #334155',display:'flex',alignItems:'center',justifyContent:'space-between',gap:8},
  th:    {padding:'11px 12px',backgroundColor:'#111827',color:'#94a3b8',fontSize:11,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.45px',borderBottom:'1px solid #334155',whiteSpace:'nowrap',textAlign:'left'},
  td:    {padding:'10px 12px',borderBottom:'1px solid #334155',color:'#e2e8f0',fontSize:13},
  cellTd:{padding:'6px 8px',borderBottom:'1px solid #334155',color:'#e2e8f0',fontSize:12},
  input: {width:'100%',backgroundColor:'#0f172a',border:'1px solid #334155',borderRadius:8,padding:'7px 10px',color:'#f8fafc',fontSize:12.5,boxSizing:'border-box',outline:'none'},
  label: {display:'block',fontSize:10.5,color:'#94a3b8',marginBottom:4,fontWeight:700,textTransform:'uppercase',letterSpacing:'0.4px'},
  btn:   (bg, border='none', color='#fff')=>({padding:'8px 14px',borderRadius:8,fontSize:12.5,fontWeight:600,cursor:'pointer',border,backgroundColor:bg,color,display:'inline-flex',alignItems:'center',gap:6}),
  badge: s=>({display:'inline-flex',alignItems:'center',gap:5,padding:'3px 10px',borderRadius:999,fontSize:11,fontWeight:700,background:`${STATUS_COLOR[s]||'#94a3b8'}20`,color:STATUS_COLOR[s]||'#94a3b8',border:`1px solid ${STATUS_COLOR[s]||'#94a3b8'}44`,textTransform:'capitalize'}),
};

const Field = ({label,children}) => <div><label style={T.label}>{label}</label>{children}</div>;

const ExpenseClaim = () => {
  const [initialDraft] = useState(() => loadSessionDraft("staff_claim"));
  const [claims,setClaims]     = useState([]);
  const [loading,setLoading]   = useState(true);
  const [editClaim,setEditClaim] = useState(() => initialDraft?.editClaim || null);
  const [viewOnly,setViewOnly] = useState(() => Boolean(initialDraft?.viewOnly));
  const [employees,setEmployees] = useState([]);
  const [saving,setSaving]     = useState(false);
  const [err,setErr]           = useState('');
  const [ok,setOk]             = useState('');
  const [searchTerm,setSearchTerm] = useState('');
  const [statusFilter,setStatusFilter] = useState('all');
  const [payModal,setPayModal] = useState(null);
  const [payForm,setPayForm]   = useState({paidOn:today(),paymentMode:'PayNow',paymentRef:''});

  const user = JSON.parse(localStorage.getItem('user')||'{}');

  const notify = (msg,isErr=false) => {
    if(isErr){setErr(msg);setTimeout(()=>setErr(''),4000);}
    else{setOk(msg);setTimeout(()=>setOk(''),3000);}
  };

  const load = useCallback(async()=>{
    setLoading(true);
    try{
      const [cr,er] = await Promise.all([
        axios.get(`${API}/api/expense-claims`),
        axios.get(`${API}/api/employees`),
      ]);
      setClaims(cr.data||[]);
      setEmployees(er.data?.employees||er.data||[]);
    }catch{notify('Failed to load',true);}
    finally{setLoading(false);}
  },[]);

  useEffect(()=>{load();},[load]);

  useEffect(() => {
    if (editClaim && !viewOnly) {
      saveSessionDraft("staff_claim", { editClaim, viewOnly: false });
    } else if (!editClaim) {
      clearSessionDraft("staff_claim");
    }
  }, [editClaim, viewOnly]);

  const openEdit = async (id, isViewOnly = false) => {
    try{
      const r = await axios.get(`${API}/api/expense-claims/${id}`);
      setViewOnly(isViewOnly);
      setEditClaim(r.data);
    }catch{notify('Failed to load claim',true);}
  };

  const deleteClaim = async (c) => {
    if (!window.confirm(`Delete Expense Claim ${c.claimRef}?`)) return;
    try {
      await axios.delete(`${API}/api/expense-claims/${c.id}`);
      notify(`Deleted ${c.claimRef}`);
      if (editClaim?.id === c.id) { clearSessionDraft("staff_claim"); setEditClaim(null); setViewOnly(false); }
      load();
    } catch (ex) {
      notify(ex.response?.data?.error || 'Delete failed', true);
    }
  };

  const createNew = async () => {
    setSaving(true);
    try{
      const r = await axios.post(`${API}/api/expense-claims`,{
        employeeName:'',claimMonth:'',cashAdvance:0,status:'draft'
      });
      setViewOnly(false);
      setEditClaim(r.data.claim);
      load();
    }catch(ex){notify(ex.response?.data?.error||'Create failed',true);}
    finally{setSaving(false);}
  };

  const filteredClaims = useMemo(() => {
    return claims.filter(c => {
      if (statusFilter !== 'all' && (c.status || 'draft').toLowerCase() !== statusFilter) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hit =
          (c.claimRef || '').toLowerCase().includes(q) ||
          (c.employeeName || '').toLowerCase().includes(q) ||
          (c.claimMonth || '').toLowerCase().includes(q) ||
          (c.designation || '').toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [claims, statusFilter, searchTerm]);

  const kpiStats = useMemo(() => {
    const totalCount = claims.length;
    const totalClaimed = claims.reduce((s, c) => s + (parseFloat(c.totalExpenses) || 0), 0);
    const pendingPayout = claims
      .filter(c => (c.status || 'draft') !== 'paid')
      .reduce((s, c) => s + Math.max(0, parseFloat(c.netPayable) || 0), 0);
    const pendingCount = claims.filter(c => ['draft','submitted','verified','approved'].includes(c.status || 'draft')).length;
    const paidTotal = claims
      .filter(c => c.status === 'paid')
      .reduce((s, c) => s + (parseFloat(c.netPayable) || 0), 0);
    const paidCount = claims.filter(c => c.status === 'paid').length;
    return { totalCount, totalClaimed, pendingPayout, pendingCount, paidTotal, paidCount };
  }, [claims]);

  const save = async () => {
    setSaving(true);
    try{
      const r = await axios.put(`${API}/api/expense-claims/${editClaim.id}`,editClaim);
      clearSessionDraft("staff_claim");
      setEditClaim(r.data.claim);
      notify('Saved'); load();
    }catch(ex){notify(ex.response?.data?.error||'Save failed',true);}
    finally{setSaving(false);}
  };

  const workflow = async (action, extra={}) => {
    try{
      await axios.post(`${API}/api/expense-claims/${editClaim.id}/${action}`,
        {verifiedBy:user.full_name||'Supervisor', approvedBy:user.full_name||'Management', ...extra});
      const r = await axios.get(`${API}/api/expense-claims/${editClaim.id}`);
      setEditClaim(r.data); notify(action+' done'); load();
    }catch(ex){notify(ex.response?.data?.error||action+' failed',true);}
  };

  const markPaid = async () => {
    try{
      await axios.post(`${API}/api/expense-claims/${payModal}/pay`,payForm);
      setPayModal(null);
      const r = await axios.get(`${API}/api/expense-claims/${editClaim?.id||payModal}`);
      if(editClaim) setEditClaim(r.data);
      notify('Marked as paid'); load();
    }catch(ex){notify(ex.response?.data?.error||'Pay failed',true);}
  };

  const updateLine = (idx,field,val) => {
    setEditClaim(prev=>{
      const lines = [...prev.lines];
      lines[idx] = {...lines[idx],[field]:val};
      // recalc totals locally
      const total = lines.reduce((a,l)=>a+(parseFloat(l.amount)||0),0);
      const net   = total - (parseFloat(prev.cashAdvance)||0);
      const cats  = {};
      CATEGORIES.forEach(c=>{cats[c]=0;});
      lines.forEach(l=>{if(l.category&&cats[l.category]!==undefined)cats[l.category]+=(parseFloat(l.amount)||0);});
      return {...prev,lines,totalExpenses:total,netPayable:net,
        catTransport:cats['Transport/Taxi'],catFuel:cats['Fuel/Petrol'],
        catParking:cats['Parking'],catErp:cats['ERP/Toll'],
        catMeals:cats['Meals'],catMaterials:cats['Materials/Tools'],
        catPhone:cats['Phone'],catOthers:cats['Others']};
    });
  };

  const setH = (field,val) => setEditClaim(p=>({...p,[field]:val}));

  const handlePrintClaim = (claim) => {
    if (!claim) return;
    const lines = (claim.lines || []).filter(l => l.date || l.description || parseFloat(l.amount) > 0);
    const linesHtml = lines.map((l, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td>${l.date || "-"}</td>
        <td>${l.description || "-"}</td>
        <td>${l.category || "-"}</td>
        <td>${l.receiptNo || "-"}</td>
        <td style="text-align:right;">$${fmt(l.amount)}</td>
      </tr>
    `).join("") || `<tr><td colspan="6" style="text-align:center;color:#64748b;">No expense lines</td></tr>`;

    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>PowerQmax_StaffClaim_${claim.claimRef || ""}</title>
      <style>
        * {
          box-sizing: border-box;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          color-adjust: exact !important;
        }
        body {
          font-family: Arial, Helvetica, sans-serif;
          color: #000;
          background: #fff;
          font-size: 11px;
          line-height: 1.25;
        }
        .claim-container {
          width: 100%;
          max-width: 780px;
          margin: 0 auto;
        }
        .header-table {
          width: 100%;
          border-collapse: collapse;
          table-layout: fixed;
          margin-bottom: 4px;
        }
        .header-table td {
          border: none !important;
          padding: 0;
        }
        .header-left {
          width: 125px;
          vertical-align: middle;
          text-align: left;
        }
        .header-left img {
          width: 110px;
          height: auto;
          display: block;
        }
        .header-center {
          text-align: center;
          vertical-align: middle;
          padding: 0 4px;
        }
        .header-right {
          width: 125px;
          vertical-align: middle;
          text-align: right;
        }
        .header-right img {
          width: 68px;
          height: auto;
          display: inline-block;
        }
        .company-name {
          color: #0b2f6b !important;
          font-size: 13.5pt;
          font-weight: 800;
          letter-spacing: 0.3px;
          margin-bottom: 2px;
          text-transform: uppercase;
        }
        .company-tags {
          color: #0284c7 !important;
          font-size: 8.5pt;
          font-weight: 600;
          margin-bottom: 3px;
        }
        .company-tags span { margin: 0 1px; }
        .company-info {
          color: #555 !important;
          font-size: 8pt;
          line-height: 1.35;
        }
        .company-info strong { color: #333 !important; }
        .divider-container { margin: 6px 0 10px 0; width: 100%; }
        .divider-thick { height: 2.5px; background-color: #0b2f6b !important; width: 100%; }
        .divider-gap { height: 2px; }
        .divider-thin { height: 1px; background-color: #38bdf8 !important; width: 100%; }
        .title-bar {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          text-align: center;
          padding: 6px 10px;
          font-weight: 800;
          font-size: 12px;
          letter-spacing: 0.8px;
          margin-bottom: 12px;
          text-transform: uppercase;
        }
        .meta {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 6px 12px;
          font-size: 10.5px;
          margin-bottom: 12px;
          background-color: #f8fafc !important;
          padding: 9px 12px;
          border: 1px solid #cbd5e1;
        }
        table.claim-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 10.5px;
        }
        table.claim-table th, table.claim-table td {
          border: 1px solid #9ca3af;
          padding: 5px 7px;
          text-align: left;
        }
        table.claim-table th {
          background-color: #0b2f6b !important;
          color: #ffffff !important;
          font-weight: 700;
        }
        .summary { margin-top: 12px; text-align: right; font-size: 11px; line-height: 1.5; }
        .stamp-wrap { margin-top: 20px; display: flex; justify-content: flex-end; }
        ${COMPANY_STAMP_CSS}
      </style></head><body>
      <div class="claim-container">
        <table class="header-table">
          <tr>
            <td class="header-left">
              <img src="${POWERQ_LOGO_BASE64}" alt="PowerQ Max Logo" />
            </td>
            <td class="header-center">
              <div class="company-name">POWERQ MAX ENGINEERING PTE LTD</div>
              <div class="company-tags">
                <span>Electrical</span> &bull;
                <span>BMS</span> &bull;
                <span>ELV &amp; Security</span> &bull;
                <span>Fire Alarm</span> &bull;
                <span>Renovation</span> &bull;
                <span>IT</span>
              </div>
              <div class="company-info">Company Registration No. (UEN): 202649167W</div>
              <div class="company-info">10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787</div>
              <div class="company-info"><strong>Tel:</strong> +65 9860 4001 &nbsp;|&nbsp; <strong>Email:</strong> powerqmaxengineering@gmail.com</div>
            </td>
            <td class="header-right">
              <img src="${BCA_LOGO_BASE64}" alt="BCA Registered Contractor" />
            </td>
          </tr>
        </table>

        <div class="divider-container">
          <div class="divider-thick"></div>
          <div class="divider-gap"></div>
          <div class="divider-thin"></div>
        </div>

        <div class="title-bar">WORKER / STAFF EXPENSE CLAIM &mdash; ${claim.claimRef || ""}</div>
        <div class="meta">
          <div><strong>Employee:</strong> ${claim.employeeName || "-"}</div>
          <div><strong>Claim Month:</strong> ${claim.claimMonth || "-"}</div>
          <div><strong>Status:</strong> ${(claim.status || "draft").toUpperCase()}</div>
          <div><strong>Payment Mode:</strong> ${claim.paymentMode || "-"}</div>
        </div>
        <table class="claim-table">
          <thead><tr>
            <th style="text-align:center;width:44px;">No.</th><th>Date</th><th>Description</th><th>Category</th><th>Receipt No</th><th style="text-align:right;width:105px;">Amount (SGD)</th>
          </tr></thead>
          <tbody>${linesHtml}</tbody>
        </table>
        <div class="summary">
          <div>Total Expenses: <strong>$${fmt(claim.totalExpenses)}</strong></div>
          <div>Less Cash Advance: <strong>$${fmt(claim.cashAdvance)}</strong></div>
          <div style="font-size:13px;margin-top:4px;color:#0b2f6b;"><strong>Net Payable: $${fmt(claim.netPayable)}</strong></div>
        </div>
        <div class="stamp-wrap">${renderCompanyStampBlock()}</div>
      </div>
      ${renderDocumentFooterHtml()}
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_StaffClaim_${claim.claimRef}`);
  };

  const handlePrintFromList = async (id) => {
    try {
      const r = await axios.get(`${API}/api/expense-claims/${id}`);
      handlePrintClaim(r.data);
    } catch {
      notify("Failed to load claim for printing", true);
    }
  };

  // ── EDIT VIEW ──
  if(editClaim){
    const isEditableStatus = editClaim.status==='draft'||editClaim.status==='submitted';
    const canEdit = !viewOnly && isEditableStatus;
    const inp = (field,type='text',style={}) => (
      <input type={type} style={{...T.input,...style}} value={editClaim[field]??''}
        onChange={e=>setH(field,e.target.value)} readOnly={!canEdit} />
    );

    const handleEmployeeSelect = (nameVal) => {
      const matched = employees.find(e => (e.name || e.full_name || '').toLowerCase() === (nameVal || '').trim().toLowerCase());
      setEditClaim(p => ({
        ...p,
        employeeName: nameVal,
        employeeCode: matched?.employee_code || matched?.employeeCode || p.employeeCode,
        designation: matched?.designation || matched?.role || p.designation,
      }));
    };

    return (
      <div style={T.page}>
        {/* Toolbar */}
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16,flexWrap:'wrap',gap:12}}>
          <div style={{display:'flex',alignItems:'center',gap:12}}>
            <button style={T.btn('#1e293b','1px solid #334155','#cbd5e1')} onClick={()=>{setEditClaim(null);setViewOnly(false);}}>
              <ArrowLeft size={15}/> Back to Claims
            </button>
            <div>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <span style={{fontSize:20,fontWeight:800,color:'#f8fafc'}}>Staff Claim — {editClaim.claimRef}</span>
                <span style={T.badge(editClaim.status)}>{editClaim.status}</span>
              </div>
              <div style={{fontSize:12,color:'#94a3b8'}}>{editClaim.employeeName || 'Unassigned Employee'} · {editClaim.claimMonth || 'Month not set'}</div>
            </div>
          </div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            {viewOnly&&isEditableStatus&&<button style={T.btn('#0f766e')} onClick={()=>setViewOnly(false)}><Pencil size={14}/> Edit</button>}
            {canEdit&&<button style={T.btn('#2563eb')} onClick={save} disabled={saving}><Save size={14}/> {saving?'Saving...':'Save'}</button>}
            <button style={T.btn('#dc2626')} onClick={()=>generateStaffClaimPDF(editClaim)}><FileText size={14}/> Export PDF</button>
            <button style={T.btn('#7c3aed')} onClick={()=>handlePrintClaim(editClaim)}><Printer size={14}/> Print</button>
            <button style={T.btn('rgba(239,68,68,0.12)','1px solid rgba(239,68,68,0.35)','#f87171')} onClick={()=>deleteClaim(editClaim)}><Trash2 size={14}/> Delete</button>
            {editClaim.status==='draft'&&<button style={T.btn('#0891b2')} onClick={()=>workflow('submit')}><Send size={14}/> Submit</button>}
            {editClaim.status==='submitted'&&<button style={T.btn('#0284c7')} onClick={()=>workflow('verify')}><CheckCircle size={14}/> Verify</button>}
            {['submitted','verified'].includes(editClaim.status)&&<button style={T.btn('#10b981')} onClick={()=>workflow('approve')}><CheckCircle size={14}/> Approve</button>}
            {editClaim.status==='approved'&&<button style={T.btn('#10b981')} onClick={()=>{setPayModal(editClaim.id);setPayForm({paidOn:today(),paymentMode:'PayNow',paymentRef:''});}}><DollarSign size={14}/> Mark Paid</button>}
          </div>
        </div>

        {err&&<div style={{background:'rgba(239,68,68,0.14)',border:'1px solid rgba(239,68,68,0.35)',color:'#fca5a5',padding:'10px 14px',borderRadius:8,marginBottom:12,fontSize:13}}>{err}</div>}
        {ok &&<div style={{background:'rgba(16,185,129,0.14)',border:'1px solid rgba(16,185,129,0.35)',color:'#6ee7b7',padding:'10px 14px',borderRadius:8,marginBottom:12,fontSize:13}}>{ok}</div>}

        {/* Detail KPI Strip */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(190px, 1fr))',gap:14,marginBottom:16}}>
          <div style={{...T.card,padding:'14px 16px'}}>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Total Expenses</div>
            <div style={{fontSize:20,fontWeight:800,color:'#38bdf8',marginTop:4}}>${fmt(editClaim.totalExpenses)}</div>
          </div>
          <div style={{...T.card,padding:'14px 16px'}}>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Less Cash Advance</div>
            <div style={{fontSize:20,fontWeight:800,color:'#f59e0b',marginTop:4}}>${fmt(editClaim.cashAdvance)}</div>
          </div>
          <div style={{...T.card,padding:'14px 16px',border:'1px solid rgba(16,185,129,0.35)'}}>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Net Payable</div>
            <div style={{fontSize:20,fontWeight:800,color:'#10b981',marginTop:4}}>${fmt(editClaim.netPayable)}</div>
          </div>
        </div>

        {/* Employee & Claim Details Card */}
        <div style={{...T.card,marginBottom:16}}>
          <div style={T.sectionHead}>
            <div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700,color:'#f8fafc'}}>
              <User size={15} color="#38bdf8"/> Employee & Claim Details
            </div>
            <span style={{fontSize:11,color:'#64748b'}}>POWERQ MAX ENGINEERING PTE LTD</span>
          </div>
          <div style={{padding:16,display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(210px, 1fr))',gap:12}}>
            <Field label="Employee Name">
              <input
                list="ec-employee-list"
                style={T.input}
                value={editClaim.employeeName??''}
                onChange={e=>handleEmployeeSelect(e.target.value)}
                readOnly={!canEdit}
                placeholder="Type or pick employee"
              />
              <datalist id="ec-employee-list">
                {employees.map(emp => (
                  <option key={emp.id} value={emp.name || emp.full_name || ''} />
                ))}
              </datalist>
            </Field>
            <Field label="Claim Month">{inp('claimMonth','text',{placeholder:'e.g. Dec 2026'})}</Field>
            <Field label="Employee ID">{inp('employeeCode')}</Field>
            <Field label="Designation">{inp('designation')}</Field>
            <Field label="PayNow / Bank">{inp('paynowBank')}</Field>
          </div>
        </div>

        {/* Expenses Table Card */}
        <div style={{...T.card,marginBottom:16}}>
          <div style={T.sectionHead}>
            <div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700,color:'#f8fafc'}}>
              <Receipt size={15} color="#10b981"/> Expense Line Items
            </div>
            <span style={{fontSize:11,color:'#94a3b8'}}>Attach physical or digital receipts for verification</span>
          </div>
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead>
                <tr>
                  {['No.','Date','Project / Site','Category','Description','Receipt No.','Amount (S$)'].map(h=>(
                    <th key={h} style={{...T.th,textAlign:h==='Amount (S$)'?'right':h==='No.'?'center':'left'}}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(editClaim.lines||[]).map((ln,idx)=>(
                  <tr key={ln.id} style={{background:idx%2===0?'transparent':'rgba(255,255,255,0.015)'}}>
                    <td style={{...T.cellTd,textAlign:'center',color:'#64748b',width:36}}>{ln.lineNo}</td>
                    <td style={T.cellTd}>
                      <input type="date" style={{...T.input,width:132}} value={ln.date||''} readOnly={!canEdit}
                        onChange={e=>updateLine(idx,'date',e.target.value)} />
                    </td>
                    <td style={T.cellTd}>
                      <input style={{...T.input,minWidth:150}} value={ln.project||''} readOnly={!canEdit}
                        onChange={e=>updateLine(idx,'project',e.target.value)} placeholder="Project / Site"/>
                    </td>
                    <td style={T.cellTd}>
                      <select style={{...T.input,width:140}} value={ln.category||''} disabled={!canEdit}
                        onChange={e=>updateLine(idx,'category',e.target.value)}>
                        <option value="">— Select —</option>
                        {CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
                      </select>
                    </td>
                    <td style={T.cellTd}>
                      <input style={{...T.input,minWidth:170}} value={ln.description||''} readOnly={!canEdit}
                        onChange={e=>updateLine(idx,'description',e.target.value)} placeholder="Description"/>
                    </td>
                    <td style={T.cellTd}>
                      <input style={{...T.input,width:105}} value={ln.receiptNo||''} readOnly={!canEdit}
                        onChange={e=>updateLine(idx,'receiptNo',e.target.value)} placeholder="Receipt #"/>
                    </td>
                    <td style={T.cellTd}>
                      <input type="number" min="0" step="0.01" style={{...T.input,width:100,textAlign:'right'}} value={ln.amount||''} readOnly={!canEdit}
                        onChange={e=>updateLine(idx,'amount',e.target.value)} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{background:'#111827'}}>
                  <td colSpan={6} style={{padding:'10px 12px',fontWeight:700,color:'#f8fafc',fontSize:12.5,textAlign:'right'}}>Total Expenses</td>
                  <td style={{padding:'10px 12px',textAlign:'right',fontWeight:800,color:'#10b981',fontSize:14}}>${fmt(editClaim.totalExpenses)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Summary + Calculation */}
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(290px, 1fr))',gap:16,marginBottom:16}}>
          {/* Category summary */}
          <div style={T.card}>
            <div style={T.sectionHead}>
              <div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700,color:'#f8fafc'}}>
                <PieChart size={15} color="#a78bfa"/> Summary by Category
              </div>
            </div>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <tbody>
                {(() => {
                  const summaryRows = [];
                  const seen = new Set();
                  const lineMap = {};
                  (editClaim.lines || []).forEach((l) => {
                    const cat = (l.category || '').trim();
                    if (!cat) return;
                    lineMap[cat] = (lineMap[cat] || 0) + (parseFloat(l.amount) || 0);
                  });
                  CATEGORIES.forEach((cat) => {
                    const val = lineMap[cat] || 0;
                    if (val > 0 || ['Transport/Taxi','Fuel/Petrol','Parking','ERP/Toll','Meals','Materials/Tools','Phone','Others'].includes(cat)) {
                      seen.add(cat);
                      summaryRows.push([cat, val]);
                    }
                  });
                  Object.keys(lineMap).forEach((cat) => {
                    if (!seen.has(cat) && lineMap[cat] > 0) summaryRows.push([cat, lineMap[cat]]);
                  });
                  return summaryRows.map(([cat, val]) => (
                    <tr key={cat}>
                      <td style={{...T.cellTd,paddingLeft:16,color:'#cbd5e1'}}>{cat}</td>
                      <td style={{...T.cellTd,paddingRight:16,textAlign:'right',fontWeight:val>0?700:400,color:val>0?'#38bdf8':'#475569'}}>${fmt(val)}</td>
                    </tr>
                  ));
                })()}
                <tr style={{background:'#111827'}}>
                  <td style={{padding:'10px 16px',fontWeight:700,color:'#f8fafc'}}>Total Expenses</td>
                  <td style={{padding:'10px 16px',textAlign:'right',fontWeight:800,color:'#10b981'}}>${fmt(editClaim.totalExpenses)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Net calculation */}
          <div style={T.card}>
            <div style={T.sectionHead}>
              <div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700,color:'#f8fafc'}}>
                <Calculator size={15} color="#34d399"/> Net Payable Calculation
              </div>
            </div>
            <div style={{padding:16,display:'flex',flexDirection:'column',gap:12}}>
              <div style={{display:'flex',justifyContent:'space-between',borderBottom:'1px solid #334155',paddingBottom:8}}>
                <span style={{color:'#94a3b8',fontSize:13}}>Total Expenses</span>
                <span style={{fontWeight:700,color:'#10b981',fontSize:14}}>${fmt(editClaim.totalExpenses)}</span>
              </div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',borderBottom:'1px solid #334155',paddingBottom:8}}>
                <span style={{color:'#94a3b8',fontSize:13}}>Less: Cash Advance</span>
                {canEdit?(
                  <input type="number" min="0" step="0.01" style={{...T.input,width:120,textAlign:'right'}}
                    value={editClaim.cashAdvance||''} onChange={e=>{
                      const adv=parseFloat(e.target.value)||0;
                      setEditClaim(p=>({...p,cashAdvance:adv,netPayable:p.totalExpenses-adv}));
                    }} />
                ):<span style={{color:'#f59e0b',fontWeight:700}}>${fmt(editClaim.cashAdvance)}</span>}
              </div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',background:'rgba(16,185,129,0.12)',border:'1px solid rgba(16,185,129,0.35)',padding:'12px 14px',borderRadius:8}}>
                <span style={{fontWeight:800,color:'#f8fafc',fontSize:13}}>NET AMOUNT PAYABLE (S$)</span>
                <span style={{fontWeight:900,color:'#34d399',fontSize:18}}>${fmt(editClaim.netPayable)}</span>
              </div>
              <div style={{fontSize:11.5,color:'#94a3b8',fontStyle:'italic',marginTop:4}}>
                I declare that the above expenses were incurred for company work and attached receipts are genuine.
              </div>
            </div>
          </div>
        </div>

        {/* Sign-Off Summary */}
        <div style={{...T.card,marginBottom:16}}>
          <div style={T.sectionHead}>
            <div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700,color:'#f8fafc'}}>
              <FileCheck size={15} color="#38bdf8"/> Declaration & Sign-Off Blocks (Included on Print/PDF)
            </div>
          </div>
          <div style={{padding:16,display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(220px, 1fr))',gap:14}}>
            {['Claimed by (Employee)','Verified by (Supervisor)','Approved by (Management)'].map(title=>(
              <div key={title} style={{border:'1px solid #334155',background:'#0f172a',borderRadius:8,padding:'12px 14px'}}>
                <div style={{fontWeight:700,color:'#93c5fd',fontSize:11.5,marginBottom:18}}>{title}</div>
                <div style={{borderBottom:'1px solid #475569',marginBottom:6}}>&nbsp;</div>
                <div style={{fontSize:10.5,color:'#64748b'}}>Signature / Company Stamp</div>
                <div style={{fontSize:11,color:'#94a3b8',marginTop:6}}>Name: _____________ &nbsp; Date: _____________</div>
              </div>
            ))}
          </div>
        </div>

        {/* Office use */}
        {['approved','paid'].includes(editClaim.status)&&(
          <div style={T.card}>
            <div style={T.sectionHead}>
              <div style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700,color:'#f8fafc'}}>
                <DollarSign size={15} color="#a78bfa"/> For Office Use — Payment Settlement
              </div>
            </div>
            <div style={{padding:16,display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',gap:12}}>
              <Field label="Paid on (date)"><span style={{color:'#e2e8f0',fontSize:13,fontWeight:600}}>{editClaim.paidOn||'—'}</span></Field>
              <Field label="Payment Mode"><span style={{color:'#e2e8f0',fontSize:13,fontWeight:600}}>{editClaim.paymentMode||'—'}</span></Field>
              <Field label="Reference No."><span style={{color:'#e2e8f0',fontSize:13,fontWeight:600}}>{editClaim.paymentRef||'—'}</span></Field>
            </div>
          </div>
        )}

        {/* Pay modal */}
        {payModal&&(
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.8)',display:'flex',alignItems:'center',justifyContent:'center',padding:16,zIndex:9999}}>
            <div style={{...T.card,padding:24,width:'min(360px, 94vw)',borderRadius:12}}>
              <h3 style={{margin:'0 0 16px',color:'#fff'}}>Mark as Paid</h3>
              {[['Paid On','paidOn','date'],['Payment Mode','paymentMode','text'],['Reference No.','paymentRef','text']].map(([lbl,key,type])=>(
                <div key={key} style={{marginBottom:12}}>
                  <label style={T.label}>{lbl}</label>
                  <input type={type} style={T.input} value={payForm[key]} onChange={e=>setPayForm(p=>({...p,[key]:e.target.value}))} />
                </div>
              ))}
              <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:16}}>
                <button style={T.btn('#334155')} onClick={()=>setPayModal(null)}>Cancel</button>
                <button style={T.btn('#10b981')} onClick={markPaid}>Confirm Paid</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ── LIST VIEW ──
  return (
    <div style={T.page}>
      {/* Header */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:18,flexWrap:'wrap',gap:14}}>
        <div style={{display:'flex',alignItems:'center',gap:12}}>
          <div style={{width:44,height:44,borderRadius:12,background:'linear-gradient(135deg, #2563eb, #0284c7)',display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',boxShadow:'0 6px 18px rgba(37,99,235,0.3)'}}>
            <Receipt size={22}/>
          </div>
          <div>
            <h1 style={{margin:0,fontSize:24,fontWeight:800,color:'#f8fafc'}}>Staff Claims</h1>
            <p style={{margin:'3px 0 0',fontSize:13,color:'#94a3b8'}}>Worker & driver expense claim tracking, verification & reimbursement</p>
          </div>
        </div>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          <button style={T.btn('#1e293b','1px solid #334155','#cbd5e1')} onClick={load}>
            <RefreshCw size={14}/> Refresh
          </button>
          <button style={T.btn('#2563eb')} onClick={createNew} disabled={saving}>
            <Plus size={15}/> {saving ? 'Creating...' : 'New Staff Claim'}
          </button>
        </div>
      </div>

      {/* Workflow banner */}
      <div style={{display:'flex',alignItems:'center',gap:10,padding:'10px 14px',borderRadius:10,background:'rgba(56,189,248,0.08)',border:'1px solid rgba(56,189,248,0.28)',color:'#bae6fd',fontSize:12.5,marginBottom:18}}>
        <Info size={16} color="#38bdf8" style={{flexShrink:0}}/>
        <span><strong>Claim Workflow:</strong> Draft → Submitted → Verified → Approved → Paid. Click View or Edit to enter itemized receipts, automatically compute category totals, and print with company stamp.</span>
      </div>

      {err&&<div style={{background:'rgba(239,68,68,0.14)',border:'1px solid rgba(239,68,68,0.35)',color:'#fca5a5',padding:'10px 14px',borderRadius:8,marginBottom:14,fontSize:13}}>{err}</div>}
      {ok &&<div style={{background:'rgba(16,185,129,0.14)',border:'1px solid rgba(16,185,129,0.35)',color:'#6ee7b7',padding:'10px 14px',borderRadius:8,marginBottom:14,fontSize:13}}>{ok}</div>}

      {/* KPI Cards */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit, minmax(210px, 1fr))',gap:14,marginBottom:18}}>
        <div style={{...T.card,padding:'16px 18px',display:'flex',alignItems:'center',gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:'rgba(59,130,246,0.14)',color:'#60a5fa',display:'flex',alignItems:'center',justifyContent:'center'}}><Receipt size={21}/></div>
          <div>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Total Claims</div>
            <div style={{fontSize:22,fontWeight:800,color:'#f8fafc',marginTop:2}}>{kpiStats.totalCount}</div>
            <div style={{fontSize:11,color:'#64748b'}}>{filteredClaims.length} shown</div>
          </div>
        </div>
        <div style={{...T.card,padding:'16px 18px',display:'flex',alignItems:'center',gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:'rgba(56,189,248,0.14)',color:'#38bdf8',display:'flex',alignItems:'center',justifyContent:'center'}}><Wallet size={21}/></div>
          <div>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Gross Claimed</div>
            <div style={{fontSize:22,fontWeight:800,color:'#38bdf8',marginTop:2}}>${fmt(kpiStats.totalClaimed)}</div>
            <div style={{fontSize:11,color:'#64748b'}}>All recorded expenses</div>
          </div>
        </div>
        <div style={{...T.card,padding:'16px 18px',display:'flex',alignItems:'center',gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:'rgba(245,158,11,0.14)',color:'#fbbf24',display:'flex',alignItems:'center',justifyContent:'center'}}><Clock size={21}/></div>
          <div>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Pending Payout</div>
            <div style={{fontSize:22,fontWeight:800,color:'#fbbf24',marginTop:2}}>${fmt(kpiStats.pendingPayout)}</div>
            <div style={{fontSize:11,color:'#64748b'}}>{kpiStats.pendingCount} unpaid claim{kpiStats.pendingCount===1?'':'s'}</div>
          </div>
        </div>
        <div style={{...T.card,padding:'16px 18px',display:'flex',alignItems:'center',gap:14}}>
          <div style={{width:46,height:46,borderRadius:12,background:'rgba(16,185,129,0.14)',color:'#34d399',display:'flex',alignItems:'center',justifyContent:'center'}}><CheckCircle size={21}/></div>
          <div>
            <div style={{fontSize:11,color:'#94a3b8',fontWeight:600,textTransform:'uppercase'}}>Paid Reimbursements</div>
            <div style={{fontSize:22,fontWeight:800,color:'#34d399',marginTop:2}}>${fmt(kpiStats.paidTotal)}</div>
            <div style={{fontSize:11,color:'#64748b'}}>{kpiStats.paidCount} settled</div>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{...T.card,padding:'14px 16px',marginBottom:16,display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <div style={{position:'relative',flex:'1 1 260px',minWidth:220}}>
          <Search size={15} color="#64748b" style={{position:'absolute',left:12,top:'50%',transform:'translateY(-50%)'}}/>
          <input
            style={{...T.input,paddingLeft:36}}
            value={searchTerm}
            onChange={e=>setSearchTerm(e.target.value)}
            placeholder="Search by Claim Ref, Employee, Month, Designation..."
          />
        </div>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <span style={{fontSize:12,color:'#94a3b8',fontWeight:600}}>Status:</span>
          <select style={{...T.input,width:160}} value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            {STATUSES.map(s=><option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
          </select>
        </div>
      </div>

      {/* Claims Table */}
      <div style={T.card}>
        {loading ? (
          <div style={{padding:48,textAlign:'center',color:'#94a3b8'}}>Loading staff claims...</div>
        ) : filteredClaims.length === 0 ? (
          <div style={{padding:48,textAlign:'center',color:'#94a3b8'}}>No staff claims match your filter.</div>
        ) : (
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead>
                <tr>
                  <th style={T.th}>Claim Ref</th>
                  <th style={T.th}>Employee</th>
                  <th style={T.th}>Month</th>
                  <th style={{...T.th,textAlign:'right'}}>Gross Total</th>
                  <th style={{...T.th,textAlign:'right'}}>Cash Adv.</th>
                  <th style={{...T.th,textAlign:'right'}}>Net Payable</th>
                  <th style={T.th}>Status</th>
                  <th style={{...T.th,textAlign:'center'}}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredClaims.map(c=>(
                  <tr key={c.id}>
                    <td style={{...T.td,color:'#38bdf8',fontWeight:700,whiteSpace:'nowrap'}}>{c.claimRef}</td>
                    <td style={T.td}>
                      <div style={{fontWeight:600,color:'#f8fafc'}}>{c.employeeName || '—'}</div>
                      {c.designation && (
                        <div style={{fontSize:11,color:'#94a3b8'}}>
                          {c.designation}
                        </div>
                      )}
                    </td>
                    <td style={{...T.td,color:'#cbd5e1'}}>{c.claimMonth || '—'}</td>
                    <td style={{...T.td,textAlign:'right',fontWeight:600}}>${fmt(c.totalExpenses)}</td>
                    <td style={{...T.td,textAlign:'right',color:'#fbbf24'}}>${fmt(c.cashAdvance)}</td>
                    <td style={{...T.td,textAlign:'right',fontWeight:800,color:'#34d399'}}>${fmt(c.netPayable)}</td>
                    <td style={T.td}><span style={T.badge(c.status)}>{c.status}</span></td>
                    <td style={{...T.td,textAlign:'center'}}>
                      <ActionGroup align="center">
                        <ActionBtn variant="view" onClick={()=>openEdit(c.id, true)} title="View Claim"><Eye size={15}/></ActionBtn>
                        <ActionBtn variant="edit" onClick={()=>openEdit(c.id, false)} title="Edit Claim"><Pencil size={15}/></ActionBtn>
                        <ActionBtn variant="print" onClick={()=>handlePrintFromList(c.id)} title="Print Claim"><Printer size={15}/></ActionBtn>
                        <ActionBtn variant="delete" onClick={()=>deleteClaim(c)} title="Delete Claim"><Trash2 size={15}/></ActionBtn>
                      </ActionGroup>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default ExpenseClaim;
