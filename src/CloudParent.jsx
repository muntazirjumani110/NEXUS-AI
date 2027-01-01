import React,{useEffect,useRef,useState} from 'react';
import {School} from 'lucide-react';
import {pendingParentApplications,decideParentApplication} from './cloud-parent.js';

function ApplicationShell({title,children}){
 return <div className="step8-entry"><div className="step8-portal">
  <div className="step8-cover"><div className="step8-logo"><School size={30}/> NEXUS <span>AI</span></div><h1>{title}</h1><p>Verified online accounts · Administrator approval</p><div className="step8-cover-foot">SMART CLASSROOM · ONLINE</div></div>
  <div className="step8-auth-form"><p className="callout">Online preview: use fictional records or consenting adult volunteers, not real pupils' details.</p>{children}</div>
 </div></div>;
}
export function CloudApplicationChoice({busy,onChoose,onLogout,message,error}){
 return <ApplicationShell title="Complete registration"><h2>Choose your account type</h2><p className="muted">Your email is confirmed. Select the application you want to submit. Admin approval is required.</p>
  <button className="btn block" disabled={busy} onClick={()=>onChoose('student')}>Student application</button>
  <button className="mini-btn" disabled={busy} onClick={()=>onChoose('parent')}>Parent activation</button>
  {message&&<p role={error?'alert':'status'} className="step8-status">{message}</p>}
  <button className="mini-btn" onClick={onLogout}>Logout</button>
 </ApplicationShell>;
}
export function CloudParentApplication({application,busy,message,error,onSubmit,onRefresh,onLogout,onBack}){
 const [name,setName]=useState(''),[roll,setRoll]=useState(''),[consent,setConsent]=useState(false);
 const validRoll=/^NEX-[0-9]{1,2}[A-Z]-[0-9]{3,9}$/.test(roll.trim().toUpperCase());
 return <ApplicationShell title="Parent activation">
  {application.status==='not_applied'?<form onSubmit={e=>{e.preventDefault();if(consent&&validRoll)onSubmit(name.trim(),roll.trim().toUpperCase());}}>
    <h2>Request a child link</h2><p className="muted">Enter the parent or guardian's name and the student's assigned roll number. A roll number alone does not prove a relationship; Admin independently verifies the request.</p>
    <label>Parent / Guardian name<input value={name} onChange={e=>setName(e.target.value)} required minLength={3} maxLength={90} disabled={busy}/></label>
    <label>Student roll number<input value={roll} placeholder="NEX-DEMO-001" onChange={e=>setRoll(e.target.value.toUpperCase())} required maxLength={20} disabled={busy}/></label>
    <label style={{display:'flex',alignItems:'center',gap:8}}><input style={{width:'auto',margin:0}} type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required disabled={busy}/> Fictional record or consenting adult volunteer</label>
    <button className="btn block" disabled={busy||!consent||!validRoll||name.trim().length<3}>Submit parent request</button>
  </form>:<><h2>{application.status==='pending'?'Awaiting Admin approval':'Application rejected'}</h2><p>{application.name} · {application.claimed_roll||'—'}</p><p className="callout">{application.status==='pending'?'Your child’s records remain locked until Admin independently verifies and approves the relationship.':'Contact Admin. No child records are available.'}</p></>}
  {message&&<p role={error?'alert':'status'} className="step8-status">{message}</p>}
  {application.status==='not_applied'&&<button className="mini-btn" disabled={busy} onClick={onBack}>Choose account type</button>}{' '}
  <button className="mini-btn" disabled={busy} onClick={onRefresh}>Refresh status</button>{' '}<button className="mini-btn" onClick={onLogout}>Logout</button>
 </ApplicationShell>;
}
export function CloudParentApprovals({session,busy,run,refreshKey}){
 const [rows,setRows]=useState([]),[checked,setChecked]=useState({}),[loading,setLoading]=useState(true);
 const [message,setMessage]=useState(''),[error,setError]=useState(false);
 const live=useRef(false),generation=useRef(0);
 async function load(){
  const n=++generation.current;
  setLoading(true);setRows([]);setChecked({});
  try{const next=await pendingParentApplications(session);if(live.current&&generation.current===n){setRows(next);setError(false);}}
  catch(e){if(live.current&&generation.current===n){setMessage(e.message);setError(true);}}
  finally{if(live.current&&generation.current===n)setLoading(false);}
 }
 useEffect(()=>{live.current=true;void load();return()=>{live.current=false;generation.current++;};},[session,refreshKey]);
 function decide(row,decision){
  const verified=checked[row.parent_id]===true;
  if(busy||loading||(decision==='approve'&&(!verified||!row.student_id)))return;
  if(!window.confirm(decision==='approve'?'Approve this independently verified guardian relationship?':'Reject this parent request?'))return;
  void run(async()=>{
   try{await decideParentApplication(session,row,decision,verified);
    if(live.current){await load();if(live.current){setMessage(decision==='approve'?'Parent activated and linked to verified student.':'Parent application rejected.');setError(false);}}
   }catch(e){if(live.current){await load();if(live.current){setMessage(e.message);setError(true);}}}
  });
 }
 return <section className="panel"><header className="panel-head"><h2>Pending parent applications</h2><button className="mini-btn" disabled={busy||loading} onClick={()=>{setMessage('');void load();}}>Refresh parent requests</button></header>
  <p className="callout">Approve only after independently verifying the relationship with the consenting adult volunteer. A matching roll number and verified email are not proof of guardianship.</p>
  {message&&<p role={error?'alert':'status'} className="callout">{message}</p>}
  {loading?<p>Loading parent requests…</p>:<div className="table-wrap"><table><thead><tr><th>Parent</th><th>Verified email</th><th>Claimed roll</th><th>Matching student</th><th>Independent verification</th><th>Actions</th></tr></thead><tbody>
   {rows.map(r=><tr key={r.parent_id}><td>{r.parent_name}</td><td>{r.email}</td><td>{r.claimed_roll}</td><td>{r.student_id?r.student_name+' · '+r.class_code:'No active match'}</td><td><label><input type="checkbox" checked={checked[r.parent_id]===true} disabled={busy||!r.student_id} onChange={e=>setChecked(old=>({...old,[r.parent_id]:e.target.checked}))}/> Independently verified</label></td><td><button className="btn" disabled={busy||!r.student_id||!checked[r.parent_id]} onClick={()=>decide(r,'approve')}>Approve</button>{' '}<button className="mini-btn" disabled={busy} onClick={()=>decide(r,'reject')}>Reject</button></td></tr>)}
   </tbody></table>{!rows.length&&<p className="muted">{error?'Could not verify parent requests.':'No pending parent applications.'}</p>}</div>}
 </section>;
}
