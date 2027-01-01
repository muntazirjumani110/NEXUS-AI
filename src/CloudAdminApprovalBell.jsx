import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Bell} from 'lucide-react';
import {pendingApplications} from './cloud-registration.js';
import {pendingParentApplications} from './cloud-parent.js';
import {cloudRequest} from './cloud-api.js';
import {AdminFaceReview} from './CloudFaceEnrollment.jsx';

const PAGE_SIZE=20;
// Metadata only: never poll or return enrollment images or recognition vectors.
async function pendingFaceReviews(session,offset=0,limit=PAGE_SIZE){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/nexus_admin_pending_face_reviews',{token:session.token,method:'POST',body:{p_offset:offset,p_limit:limit}});
 if(!r.ok||!Number.isSafeInteger(r.data?.total)||r.data.total<0||!Array.isArray(r.data.rows)||r.data.rows.length>limit||
    r.data.rows.some(row=>typeof row.student_id!=='string'||typeof row.student_name!=='string'))throw Error('Face review notifications unavailable. Refresh to retry.');
 return r.data;
}
// Pending requests are actionable notifications. Only active admins can call these RPCs.
export function useAdminApprovalCount(session,refreshKey){
 const [state,setState]=useState({session:null,count:null,error:false});
 const context=useRef(null);
 const refresh=useCallback(async()=>{
  const ctx=context.current;if(!session||!ctx||ctx.session!==session||ctx.busy)return;
  ctx.busy=true;
  try{
   const results=await Promise.allSettled([pendingApplications(session).then(v=>v.length),pendingParentApplications(session).then(v=>v.length),pendingFaceReviews(session,0,0).then(v=>v.total)]);
   const available=results.filter(r=>r.status==='fulfilled');
   if(context.current===ctx)setState({session,count:available.length?available.reduce((sum,r)=>sum+r.value,0):null,error:available.length!==results.length});
  }catch{if(context.current===ctx)setState({session,count:null,error:true});}
  finally{ctx.busy=false;}
 },[session]);
 useEffect(()=>{
  const ctx={session,busy:false};context.current=ctx;setState({session,count:null,error:false});
  if(!session)return()=>{if(context.current===ctx)context.current=null;};
  void refresh();const timer=setInterval(()=>void refresh(),15000);
  const onVisible=()=>{if(!document.hidden)void refresh();};document.addEventListener('visibilitychange',onVisible);
  return()=>{if(context.current===ctx)context.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
 },[session,refresh,refreshKey]);
 return {...(state.session===session?state:{count:null,error:false}),refresh};
}
export function AdminApprovalBell({state,onOpen}){
 const count=state.count;
 const label=state.error?'Some approval notifications unavailable. Open approvals to retry.':count===null?'Approval notifications':count+' pending approval notifications';
 return <button className="mini-btn" type="button" onClick={onOpen} title={label} aria-label={label} style={{display:'inline-flex',gap:5,alignItems:'center'}}>
  <Bell size={19}/>{count!==null&&count>0&&<span aria-live="polite" style={{minWidth:18,borderRadius:20,padding:'2px 5px',fontSize:11,fontWeight:700,background:'#e97819',color:'white',textAlign:'center'}}>{count>99?'99+':count}</span>}{state.error&&<span aria-hidden="true">!</span>}
 </button>;
}
export function AdminFaceApprovalQueue({session,refreshKey,onChanged}){
 const [page,setPage]=useState(0),[revision,setRevision]=useState(0);
 const [result,setResult]=useState(null),[error,setError]=useState(''),[selected,setSelected]=useState(null);
 const refresh=()=>{setRevision(n=>n+1);onChanged?.();};
 useEffect(()=>{
  let live=true,busy=false;
  setResult(null);setError('');
  async function load(){
   if(busy||!live)return;busy=true;
   try{
    const data=await pendingFaceReviews(session,page*PAGE_SIZE,PAGE_SIZE);
    if(live){setError('');if(page>0&&data.rows.length===0)setPage(0);else setResult(data);}
   }catch(e){if(live){setResult(null);setError(e.message);}}
   finally{busy=false;}
  }
  void load();const timer=setInterval(()=>void load(),15000);
  return()=>{live=false;clearInterval(timer);};
 },[session,page,revision,refreshKey]);
 return <section className="panel">
  <header className="panel-head"><h2>Pending Face Enrollment Reviews</h2><span className="badge">{result?result.total:'…'} pending</span></header>
  <p className="muted small">Optional face enrollment requires manual Admin review. This list contains only active students with valid, unverified submissions. No face images appear until an authorized Admin opens a review.</p>
  {error&&<p role="alert" className="callout">{error}</p>}
  {!result&&!error&&<p role="status">Checking pending reviews…</p>}
  {selected&&<AdminFaceReview key={selected.student_id} session={session} row={selected} onChanged={refresh} onClose={()=>{setSelected(null);refresh();}}/>}
  {result&&<div className="table-wrap"><table><thead><tr><th>Student</th><th>Roll No.</th><th>Status</th><th>Action</th></tr></thead><tbody>
   {result.rows.map(row=><tr key={row.student_id}><td>{row.student_name}</td><td>{row.roll_number||'—'}</td><td><span className="badge">Awaiting Admin face review</span></td><td><button className="mini-btn" type="button" onClick={()=>setSelected({...row,status:'active'})}>Open Face Records</button></td></tr>)}
   {!result.rows.length&&<tr><td colSpan={4}>No pending face enrollment reviews.</td></tr>}
  </tbody></table></div>}
  <div className="button-row"><button className="mini-btn" type="button" disabled={page===0} onClick={()=>{setSelected(null);setPage(n=>n-1);}}>Previous</button><button className="mini-btn" type="button" disabled={!result||(page+1)*PAGE_SIZE>=result.total} onClick={()=>{setSelected(null);setPage(n=>n+1);}}>Next</button><button className="mini-btn" type="button" onClick={refresh}>Refresh face reviews</button></div>
 </section>;
}
