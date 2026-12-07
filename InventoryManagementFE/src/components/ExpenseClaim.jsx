import React, { useState, useEffect, useCallback } from "react";
import axios from "axios";
import { generateExpenseClaimPDF } from "./generateExpenseClaimPDF";
import { POWERQ_LOGO_BASE64, BCA_LOGO_BASE64 } from "../assets/invoiceLogos";
import { COMPANY_STAMP_CSS, DOC_PRINT_SCRIPT, renderCompanyStamp, printDocumentHtml } from "../assets/companyStampHelper";

const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:5001";
const CATEGORIES = ['Transport/Taxi','Fuel/Petrol','Parking','ERP/Toll','Meals','Materials/Tools','Phone','Others'];
const STATUSES   = ['draft','submitted','verified','approved','paid'];
const STATUS_COLOR = { draft:'#94a3b8', submitted:'#f59e0b', verified:'#38bdf8', approved:'#10b981', paid:'#a78bfa' };

const fmt = n => (parseFloat(n)||0).toLocaleString('en-SG',{minimumFractionDigits:2,maximumFractionDigits:2});
const today = () => new Date().toISOString().split('T')[0];

const T = {
  page:  {padding:24,backgroundColor:'#0f172a',minHeight:'100vh',color:'#e2e8f0',fontFamily:'Inter,system-ui,sans-serif'},
  card:  {backgroundColor:'#1e293b',border:'1px solid #334155',borderRadius:10,overflow:'hidden'},
  th:    {padding:'7px 8px',backgroundColor:'#111827',color:'#94a3b8',fontSize:10,fontWeight:600,textTransform:'uppercase',borderBottom:'1px solid #334155',whiteSpace:'nowrap'},
  td:    {padding:'4px 6px',borderBottom:'1px solid #1e293b',color:'#e2e8f0',fontSize:11},
  input: {width:'100%',backgroundColor:'#0f172a',border:'1px solid #334155',borderRadius:5,padding:'5px 8px',color:'#fff',fontSize:12,boxSizing:'border-box',outline:'none'},
  label: {display:'block',fontSize:10,color:'#94a3b8',marginBottom:3,fontWeight:600,textTransform:'uppercase'},
  btn:   bg=>({padding:'7px 14px',borderRadius:7,fontSize:12,fontWeight:600,cursor:'pointer',border:'none',backgroundColor:bg,color:'#fff',display:'inline-flex',alignItems:'center',gap:5}),
  badge: s=>({padding:'2px 10px',borderRadius:10,fontSize:11,fontWeight:600,background:`${STATUS_COLOR[s]}22`,color:STATUS_COLOR[s],border:`1px solid ${STATUS_COLOR[s]}44`,textTransform:'capitalize'}),
};

const Field = ({label,children}) => <div><label style={T.label}>{label}</label>{children}</div>;

const ExpenseClaim = () => {
  const [claims,setClaims]     = useState([]);
  const [loading,setLoading]   = useState(true);
  const [editClaim,setEditClaim] = useState(null);
  const [viewOnly,setViewOnly] = useState(false);
  const [employees,setEmployees] = useState([]);
  const [saving,setSaving]     = useState(false);
  const [err,setErr]           = useState('');
  const [ok,setOk]             = useState('');
  const [showNew,setShowNew]   = useState(false);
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
      if (editClaim?.id === c.id) { setEditClaim(null); setViewOnly(false); }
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
      setShowNew(false);
      setEditClaim(r.data.claim);
      load();
    }catch(ex){notify(ex.response?.data?.error||'Create failed',true);}
    finally{setSaving(false);}
  };

  const save = async () => {
    setSaving(true);
    try{
      const r = await axios.put(`${API}/api/expense-claims/${editClaim.id}`,editClaim);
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

    const html = `<!DOCTYPE html><html><head><title>Expense Claim - ${claim.claimRef}</title>
      <style>
        body { font-family: Arial, sans-serif; padding: 24px; color: #1e293b; }
        .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0b2f6b; padding-bottom: 10px; margin-bottom: 14px; }
        .hdr img { height: 52px; object-fit: contain; }
        .hdr-mid { text-align: center; flex: 1; padding: 0 12px; }
        .hdr-mid h2 { margin: 0; color: #0b2f6b; font-size: 17px; }
        .hdr-mid p { margin: 2px 0; font-size: 11px; color: #475569; }
        .title-bar { background: #0b2f6b; color: #fff; text-align: center; padding: 6px; font-weight: bold; font-size: 13px; margin-bottom: 12px; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; font-size: 12px; margin-bottom: 14px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #1e3a8a; color: #fff; }
        .summary { margin-top: 14px; text-align: right; font-size: 13px; }
        .stamp-wrap { margin-top: 24px; display: flex; justify-content: flex-end; }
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
      <div class="title-bar">WORKER / DRIVER EXPENSE CLAIM — ${claim.claimRef}</div>
      <div class="meta">
        <div><strong>Employee:</strong> ${claim.employeeName || "-"}</div>
        <div><strong>Claim Month:</strong> ${claim.claimMonth || "-"}</div>
        <div><strong>Status:</strong> ${(claim.status || "draft").toUpperCase()}</div>
        <div><strong>Payment Mode:</strong> ${claim.paymentMode || "-"}</div>
      </div>
      <table>
        <thead><tr>
          <th style="text-align:center;">No.</th><th>Date</th><th>Description</th><th>Category</th><th>Receipt No</th><th style="text-align:right;">Amount (SGD)</th>
        </tr></thead>
        <tbody>${linesHtml}</tbody>
      </table>
      <div class="summary">
        <div>Total Expenses: <strong>$${fmt(claim.totalExpenses)}</strong></div>
        <div>Less Cash Advance: <strong>$${fmt(claim.cashAdvance)}</strong></div>
        <div style="font-size:15px;margin-top:4px;">Net Payable: <strong>$${fmt(claim.netPayable)}</strong></div>
      </div>
      <div class="stamp-wrap">${renderCompanyStamp()}</div>
      ${DOC_PRINT_SCRIPT}
      </body></html>`;
    printDocumentHtml(html, `PowerQmax_ExpenseClaim_${claim.claimRef}`);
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

    return (
      <div style={T.page}>
        {/* Toolbar */}
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:16,flexWrap:'wrap',gap:8}}>
          <div>
            <div style={{fontSize:18,fontWeight:700,color:'#fff'}}>Expense Claim — {editClaim.claimRef}</div>
            <div style={{fontSize:12,color:'#94a3b8'}}>{editClaim.employeeName} · <span style={T.badge(editClaim.status)}>{editClaim.status}</span></div>
          </div>
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <button style={T.btn('#334155')} onClick={()=>{setEditClaim(null);setViewOnly(false);}}>← Back</button>
            {viewOnly&&isEditableStatus&&<button style={T.btn('#0f766e')} onClick={()=>setViewOnly(false)}>✏️ Edit</button>}
            {canEdit&&<button style={T.btn('#2563eb')} onClick={save} disabled={saving}>{saving?'Saving...':'💾 Save'}</button>}
            <button style={T.btn('#dc2626')} onClick={()=>generateExpenseClaimPDF(editClaim)}>📄 Export PDF</button>
            <button style={T.btn('#7c3aed')} onClick={()=>handlePrintClaim(editClaim)}>🖨️ Print</button>
            <button style={T.btn('#991b1b')} onClick={()=>deleteClaim(editClaim)}>🗑️ Delete</button>
            {editClaim.status==='draft'&&<button style={T.btn('#0891b2')} onClick={()=>workflow('submit')}>Submit</button>}
            {editClaim.status==='submitted'&&<button style={T.btn('#10b981')} onClick={()=>workflow('verify')}>✓ Verify</button>}
            {['submitted','verified'].includes(editClaim.status)&&<button style={T.btn('#7c3aed')} onClick={()=>workflow('approve')}>✓ Approve</button>}
            {editClaim.status==='approved'&&<button style={T.btn('#10b981')} onClick={()=>{setPayModal(editClaim.id);setPayForm({paidOn:today(),paymentMode:'PayNow',paymentRef:''});}}>Mark Paid</button>}
          </div>
        </div>

        {err&&<div style={{background:'rgba(239,68,68,0.15)',border:'1px solid rgba(239,68,68,0.3)',color:'#f87171',padding:'8px 14px',borderRadius:8,marginBottom:12,fontSize:12}}>{err}</div>}
        {ok &&<div style={{background:'rgba(16,185,129,0.15)',border:'1px solid rgba(16,185,129,0.3)',color:'#34d399',padding:'8px 14px',borderRadius:8,marginBottom:12,fontSize:12}}>{ok}</div>}

        {/* Company header */}
        <div style={{background:'#002060',color:'#fff',textAlign:'center',padding:'8px 16px',borderRadius:'6px 6px 0 0'}}>
          <div style={{fontSize:14,fontWeight:800}}>POWERQ MAX ENGINEERING PTE LTD</div>
          <div style={{fontSize:10,color:'#b0c8f0'}}>10 Jalan Besar, #15-02, Sim Lim Tower, Singapore 208787 | Tel: +65 9860 4001 | UEN: 202649167W</div>
          <div style={{fontSize:13,fontWeight:700,marginTop:4}}>WORKER / DRIVER EXPENSE CLAIM</div>
        </div>

        {/* Header fields */}
        <div style={{...T.card,borderRadius:'0 0 0 0',padding:16,marginBottom:0}}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12}}>
            <Field label="Employee Name">{inp('employeeName')}</Field>
            <Field label="Claim Month">{inp('claimMonth')}</Field>
            <Field label="Employee ID">{inp('employeeCode')}</Field>
            <Field label="Vehicle No.">{inp('vehicleNo')}</Field>
            <Field label="Designation">{inp('designation')}</Field>
            <Field label="PayNow / Bank">{inp('paynowBank')}</Field>
          </div>
        </div>

        {/* Lines table */}
        <div style={{background:'#1a3a6e',color:'#fff',padding:'5px 12px',fontWeight:700,fontSize:12}}>
          EXPENSES (attach all receipts)
        </div>
        <div style={{...T.card,borderRadius:0,overflowX:'auto',marginBottom:0}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead>
              <tr>
                {['No.','Date','Project / Site','Category','Description','Receipt No.','Amount (S$)'].map(h=>(
                  <th key={h} style={T.th}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(editClaim.lines||[]).map((ln,idx)=>(
                <tr key={ln.id} style={{background:idx%2===0?'transparent':'rgba(255,255,255,0.02)'}}>
                  <td style={{...T.td,textAlign:'center',color:'#64748b',width:30}}>{ln.lineNo}</td>
                  <td style={T.td}>
                    <input type="date" style={{...T.input,width:120}} value={ln.date||''} readOnly={!canEdit}
                      onChange={e=>updateLine(idx,'date',e.target.value)} />
                  </td>
                  <td style={T.td}>
                    <input style={{...T.input,width:140}} value={ln.project||''} readOnly={!canEdit}
                      onChange={e=>updateLine(idx,'project',e.target.value)} />
                  </td>
                  <td style={T.td}>
                    <select style={{...T.input,width:130}} value={ln.category||''} disabled={!canEdit}
                      onChange={e=>updateLine(idx,'category',e.target.value)}>
                      <option value="">—</option>
                      {CATEGORIES.map(c=><option key={c} value={c}>{c}</option>)}
                    </select>
                  </td>
                  <td style={T.td}>
                    <input style={{...T.input,width:160}} value={ln.description||''} readOnly={!canEdit}
                      onChange={e=>updateLine(idx,'description',e.target.value)} />
                  </td>
                  <td style={T.td}>
                    <input style={{...T.input,width:90}} value={ln.receiptNo||''} readOnly={!canEdit}
                      onChange={e=>updateLine(idx,'receiptNo',e.target.value)} />
                  </td>
                  <td style={T.td}>
                    <input type="number" min="0" style={{...T.input,width:90,textAlign:'right'}} value={ln.amount||''} readOnly={!canEdit}
                      onChange={e=>updateLine(idx,'amount',e.target.value)} />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{background:'#1e293b'}}>
                <td colSpan={6} style={{padding:'7px 10px',fontWeight:700,color:'#fff',fontSize:12}}>Total expenses</td>
                <td style={{padding:'7px 8px',textAlign:'right',fontWeight:800,color:'#10b981',fontSize:13}}>${fmt(editClaim.totalExpenses)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Summary + Calculation */}
        <div style={{display:'flex',gap:12,marginTop:0}}>
          {/* Category summary */}
          <div style={{...T.card,flex:1,borderRadius:0}}>
            <div style={{background:'#1a3a6e',color:'#fff',padding:'5px 12px',fontWeight:700,fontSize:12}}>SUMMARY BY CATEGORY</div>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <tbody>
                {[
                  ['Transport/Taxi',editClaim.catTransport],['Fuel/Petrol',editClaim.catFuel],
                  ['Parking',editClaim.catParking],['ERP/Toll',editClaim.catErp],
                  ['Meals',editClaim.catMeals],['Materials/Tools',editClaim.catMaterials],
                  ['Phone',editClaim.catPhone],['Others',editClaim.catOthers],
                ].map(([cat,val])=>(
                  <tr key={cat}>
                    <td style={{...T.td,paddingLeft:12}}>{cat}</td>
                    <td style={{...T.td,textAlign:'right',color:val>0?'#38bdf8':'#475569'}}>${fmt(val)}</td>
                  </tr>
                ))}
                <tr style={{background:'#1e293b'}}>
                  <td style={{...T.td,fontWeight:700,paddingLeft:12}}>Total expenses</td>
                  <td style={{...T.td,textAlign:'right',fontWeight:800,color:'#10b981'}}>${fmt(editClaim.totalExpenses)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Net calculation */}
          <div style={{...T.card,flex:1,borderRadius:0,padding:16}}>
            <div style={{background:'#1a3a6e',color:'#fff',padding:'5px 12px',fontWeight:700,fontSize:12,margin:'-16px -16px 12px'}}>CALCULATION</div>
            <div style={{display:'flex',flexDirection:'column',gap:10,marginTop:8}}>
              <div style={{display:'flex',justifyContent:'space-between',borderBottom:'1px solid #334155',paddingBottom:6}}>
                <span style={{color:'#94a3b8'}}>Total Expenses</span>
                <span style={{fontWeight:700,color:'#10b981'}}>${fmt(editClaim.totalExpenses)}</span>
              </div>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',borderBottom:'1px solid #334155',paddingBottom:6}}>
                <span style={{color:'#94a3b8'}}>Less: Cash Advance</span>
                {canEdit?(
                  <input type="number" min="0" style={{...T.input,width:100,textAlign:'right'}}
                    value={editClaim.cashAdvance||''} onChange={e=>{
                      const adv=parseFloat(e.target.value)||0;
                      setEditClaim(p=>({...p,cashAdvance:adv,netPayable:p.totalExpenses-adv}));
                    }} />
                ):<span style={{color:'#f59e0b'}}>${fmt(editClaim.cashAdvance)}</span>}
              </div>
              <div style={{display:'flex',justifyContent:'space-between',background:'#002060',padding:'10px 12px',borderRadius:6}}>
                <span style={{fontWeight:800,color:'#fff',fontSize:13}}>NET AMOUNT PAYABLE (S$)</span>
                <span style={{fontWeight:900,color:'#fbbf24',fontSize:16}}>${fmt(editClaim.netPayable)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Declaration + Signatures */}
        <div style={{...T.card,padding:16,marginTop:12,borderRadius:8}}>
          <div style={{fontSize:11,color:'#94a3b8',fontStyle:'italic',marginBottom:16}}>
            I declare that the above expenses were incurred for company work and the receipts attached are genuine.
          </div>
          <div style={{display:'flex',gap:16}}>
            {['Claimed by (Employee)','Verified by (Supervisor)','Approved by (Management)'].map(title=>(
              <div key={title} style={{flex:1,border:'1px solid #334155',borderRadius:6,padding:'10px 12px'}}>
                <div style={{fontWeight:700,color:'#93c5fd',fontSize:11,marginBottom:16}}>{title}</div>
                <div style={{borderBottom:'1px solid #475569',marginBottom:4}}>&nbsp;</div>
                <div style={{fontSize:10,color:'#64748b'}}>Signature / Company Stamp</div>
                <div style={{fontSize:11,color:'#94a3b8',marginTop:6}}>Name: _____________ &nbsp; Date: _____________</div>
              </div>
            ))}
          </div>
        </div>

        {/* Office use */}
        {['approved','paid'].includes(editClaim.status)&&(
          <div style={{...T.card,padding:16,marginTop:12,borderRadius:8}}>
            <div style={{background:'#1a3a6e',color:'#fff',padding:'5px 12px',fontWeight:700,fontSize:12,margin:'-16px -16px 12px',borderRadius:'8px 8px 0 0'}}>FOR OFFICE USE</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:12,marginTop:8}}>
              <Field label="Paid on (date)"><span style={{color:'#e2e8f0',fontSize:12}}>{editClaim.paidOn||'—'}</span></Field>
              <Field label="Payment Mode"><span style={{color:'#e2e8f0',fontSize:12}}>{editClaim.paymentMode||'—'}</span></Field>
              <Field label="Reference No."><span style={{color:'#e2e8f0',fontSize:12}}>{editClaim.paymentRef||'—'}</span></Field>
            </div>
          </div>
        )}

        {/* Pay modal */}
        {payModal&&(
          <div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.8)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:9999}}>
            <div style={{...T.card,padding:24,width:360,borderRadius:12}}>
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
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:20}}>
        <div>
          <div style={{fontSize:22,fontWeight:800,color:'#fff'}}>Expense Claims</div>
          <div style={{fontSize:12,color:'#94a3b8'}}>Worker / Driver Expense Claim Register</div>
        </div>
        <button style={T.btn('#2563eb')} onClick={createNew} disabled={saving}>+ New Claim</button>
      </div>

      {err&&<div style={{background:'rgba(239,68,68,0.15)',border:'1px solid rgba(239,68,68,0.3)',color:'#f87171',padding:'8px 14px',borderRadius:8,marginBottom:12,fontSize:12}}>{err}</div>}
      {ok &&<div style={{background:'rgba(16,185,129,0.15)',border:'1px solid rgba(16,185,129,0.3)',color:'#34d399',padding:'8px 14px',borderRadius:8,marginBottom:12,fontSize:12}}>{ok}</div>}

      <div style={T.card}>
        {loading?<div style={{padding:40,textAlign:'center',color:'#94a3b8'}}>Loading...</div>:
        claims.length===0?<div style={{padding:40,textAlign:'center',color:'#94a3b8'}}>No expense claims yet.</div>:(
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
            <thead><tr>
              {['Ref','Employee','Month','Total','Cash Adv','Net Payable','Status','Actions'].map(h=>(
                <th key={h} style={T.th}>{h}</th>
              ))}
            </tr></thead>
            <tbody>
              {claims.map(c=>(
                <tr key={c.id}>
                  <td style={{...T.td,color:'#38bdf8',fontWeight:600}}>{c.claimRef}</td>
                  <td style={T.td}>{c.employeeName}</td>
                  <td style={{...T.td,color:'#94a3b8'}}>{c.claimMonth}</td>
                  <td style={{...T.td,fontWeight:700}}>${fmt(c.totalExpenses)}</td>
                  <td style={{...T.td,color:'#f59e0b'}}>${fmt(c.cashAdvance)}</td>
                  <td style={{...T.td,fontWeight:700,color:'#10b981'}}>${fmt(c.netPayable)}</td>
                  <td style={T.td}><span style={T.badge(c.status)}>{c.status}</span></td>
                  <td style={{...T.td, display:'flex', gap:6, flexWrap:'wrap'}}>
                    <button style={T.btn('#334155')} onClick={()=>openEdit(c.id, true)}>👁️ View</button>
                    <button style={T.btn('#0f766e')} onClick={()=>openEdit(c.id, false)}>✏️ Edit</button>
                    <button style={T.btn('#7c3aed')} onClick={()=>handlePrintFromList(c.id)}>🖨️ Print</button>
                    <button style={T.btn('#dc2626')} onClick={()=>deleteClaim(c)}>🗑️ Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default ExpenseClaim;
