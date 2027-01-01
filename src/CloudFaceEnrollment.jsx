import React,{useEffect,useRef,useState} from 'react';
import {cloudRequest} from './cloud-api.js';
import {FaceSamplePreview} from './CloudRegistration.jsx';

async function rpc(session,name,body={}){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!r.ok){if(name==='nexus_submit_own_face_samples'&&r.status===403)throw Error('Face permission unavailable. Required permission must be recorded first. A verified guardian can grant permission in the Parent Portal or Admin can record independently verified documented guardian permission. QR remains available.');throw Error('Face enrollment request failed (HTTP '+r.status+'). Check consent, approval and access.');}
 return r.data;
}
const validImage=s=>typeof s==='string'&&s.length<=200023&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(s);
export function validSamples(samples){return Array.isArray(samples)&&samples.length===5&&new Set(samples).size===5&&samples.every(validImage);}
export function enrollmentText(v){
 if(!v||v.status==='none')return 'No linked face enrollment';
 if(v.status==='expired')return 'Samples expired; fresh consent and capture required';
 if(v.classic&&v.walk)return 'Both Classic and Walk-through enrolled';
 if(v.status==='pending_review')return 'Awaiting Admin face review';
 if(v.status==='verified')return (v.classic?'Classic ready':'Classic pending')+' · '+(v.walk?'Walk-through ready':'Walk-through pending')+(v.sample_count?'':' · Samples expired');
 return v.status;
}
export async function loadModelTemplates(session,algorithm,modelKey){
 if(!/^[0-9a-f]{64}$/.test(modelKey||''))throw Error('Missing verified model version.');
 const rows=[];
 for(let offset=0;offset<=10000;offset+=20){
  const part=await rpc(session,'nexus_face_model_list',{p_algorithm:algorithm,p_model_key:modelKey,p_offset:offset});
  if(!Array.isArray(part)||part.length>20)throw Error('Invalid template list response.');
  rows.push(...part);if(part.length<20)return rows;
 }
 throw Error('Template roster too large. Contact Admin.');
}
export async function processSignedUpSamples(session,studentId,algorithm,modelKey,request){
 const result=await rpc(session,'nexus_face_model_samples',{p_student_id:studentId});
 if(typeof result?.request_id!=='string'||!validSamples(result.samples))throw Error('Verified samples unavailable or expired.');
 const frames=[];
 // Samples are decoded in browser memory and used only by the two original recognition pipelines.
 for(const photo of result.samples){
  const image=new Image();image.src=photo;await image.decode();
  if(image.width<120||image.height<120||image.width*image.height>1000000)throw Error('Invalid sample dimensions. Recapture.');
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
  frames.push({width:c.width,height:c.height,frame:ctx.getImageData(0,0,c.width,c.height).data.buffer});
 }
 const r=await request('processEnrollment',{frames},frames.map(f=>f.frame));
 if(!Array.isArray(r.vectors)||r.vectors.length<2||r.vectors.length>5)throw Error('Not enough quality-approved distinct samples; recapture.');
 const saved=await rpc(session,'nexus_face_save_model',{p_student_id:studentId,p_request_id:result.request_id,p_algorithm:algorithm,p_model_key:modelKey,p_vectors:r.vectors});
 return {saved,accepted:r.vectors.length,total:5};
}

export function AdminFaceReview({session,row,onClose,onChanged}){
 const [view,setView]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0);
 async function run(action,requestId=null){
  const n=++generation.current;setBusy(true);setError('');
  try{
   const v=await rpc(session,'nexus_face_admin_review',{p_student_id:row.student_id,p_action:action,p_request_id:requestId});
   if(generation.current!==n)return;
   if(action==='unlink')setView({status:'none'});else if(action==='verify')setView({...v,samples:null});else setView(v);
   if(action==='unlink'||action==='verify')onChanged?.();
  }catch(e){if(generation.current===n){setError(e.message);setView(null);}}
  finally{if(generation.current===n)setBusy(false);}
 }
 useEffect(()=>{void run('view');return()=>{generation.current++;};},[session,row.student_id]);
 return <section className="panel">
  <header className="panel-head"><h2>Face enrollment · {row.student_name}</h2><button className="mini-btn" onClick={onClose}>Close</button></header>
  <p className="muted">Staging: consenting adult volunteers and fictional school records only. Face enrollment is separate from the ID card photo and attendance history.</p>
  <AdminDocumentedGuardianConsent key={row.student_id} session={session} row={row}/>
  {error&&<p className="callout" role="alert">{error}</p>}
  {busy&&<p role="status">Loading…</p>}
  {view&&<><span className="badge">{enrollmentText(view)}</span>
  {Array.isArray(view.samples)&&view.samples.every(validImage)&&<div style={{display:'grid',gridTemplateColumns:'repeat(5,minmax(0,1fr))',gap:8,margin:'12px 0'}}>{view.samples.map((s,i)=><img key={i} src={s} alt={'Enrollment sample '+(i+1)} style={{width:'100%',borderRadius:8}}/>)}</div>}
  {view.status==='pending_review'&&Array.isArray(view.samples)&&view.samples.length===5&&row.status==='active'&&<button type="button" className="btn" disabled={busy} onClick={()=>{if(window.confirm('Have you independently verified the participant, confirmed every sample belongs to the same consenting adult volunteer, and checked the required permission?'))void run('verify',view.request_id);}}>Verify face enrollment</button>}
  {view.status==='verified'&&<p className="muted small">Open Live Face Attendance and process this approved student once. Both modes use the same online AI enrollment. Raw samples are removed after both templates are saved.</p>}
  {view.request_id&&<button className="mini-btn" type="button" disabled={busy} onClick={()=>{if(window.confirm('Unlink both face templates and remove the enrollment samples? Login, QR, ID photo, attendance and results are kept.'))void run('unlink',view.request_id);}}>Unlink Face</button>}
  <button className="mini-btn" disabled={busy} onClick={()=>void run('view')}>Refresh Face Records</button></>}
 </section>;
}

export function OwnFaceEnrollment({session}){
 const [summary,setSummary]=useState(null),[consent,setConsent]=useState(false),[samples,setSamples]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const alive=useRef(false);
 async function refreshStatus(){setError('');try{const v=await rpc(session,'nexus_face_own_status');if(alive.current)setSummary(v);}catch(e){if(alive.current)setError(e.message);}}
 useEffect(()=>{alive.current=true;void refreshStatus();return()=>{alive.current=false;};},[session]);
 async function save(){
  if(!summary?.eligible||!consent||!validSamples(samples)||busy)return;setBusy(true);setError('');
  try{const v=await rpc(session,'nexus_submit_own_face_samples',{p_samples:samples});if(alive.current){setSummary({...v,eligible:true});setSamples([]);setConsent(false);}}catch(e){if(alive.current)setError(e.message);}
  finally{if(alive.current)setBusy(false);}
 }
 async function unlink(){
  if(!window.confirm('Withdraw face consent and delete both face templates and samples? QR, photo and school records will remain.'))return;
  setBusy(true);setError('');try{await rpc(session,'nexus_face_own_unlink');if(alive.current)await refreshStatus();}catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setBusy(false);}
 }
 return <section className="panel"><h2>Face enrollment</h2><p>{enrollmentText(summary)}</p>
  {error&&<p role="alert">{error}</p>}
  {summary&&!summary.eligible&&<p className="callout" role="status">{summary.eligibility_reason==='guardian_required'?'Parent/guardian permission required. Ask Admin to verify and record documented guardian permission, or ask your verified linked guardian to enable Face Permission in the Parent Portal. QR attendance remains available.':summary.eligibility_reason==='dob_missing'?'Date of birth is missing. Ask Admin to review your profile.':'Your account is not eligible for face enrollment. QR attendance remains available.'}</p>}
  <button className="mini-btn" type="button" disabled={busy} onClick={()=>void refreshStatus()}>Check permission / Refresh</button>
  {summary?.eligible&&['none','expired'].includes(summary.status)&&<>
   <label><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I have the required permission and voluntarily agree to private temporary capture and two model-specific face templates for this enrollment. Only adult volunteers may provide actual photos in staging. QR remains available without face consent.</label>
   <FaceSamplePreview enabled={consent} busy={busy} enrollment onSamples={setSamples}/>
   <button type="button" className="btn" disabled={busy||!consent||!validSamples(samples)} onClick={save}>Submit five face samples for review</button>
  </>}
  {summary?.request_id&&<button type="button" className="mini-btn" disabled={busy} onClick={unlink}>Withdraw consent / Unlink Face</button>}
 </section>;
}

function GuardianPermissionRow({session,row}){
 const [permission,setPermission]=useState(null),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0);
 async function request(action){
  const n=++generation.current;setBusy(true);setError('');
  try{const result=await rpc(session,'nexus_face_guardian_permission',{p_student_id:row.student_id,p_action:action});
   if(generation.current===n){setPermission(result);setConfirmed(false);}
  }catch(e){if(generation.current===n)setError(e.message);}
  finally{if(generation.current===n)setBusy(false);}
 }
 useEffect(()=>{void request('view');return()=>{generation.current++;};},[session,row.student_id]);
 return <article style={{border:'1px solid #e2e7ed',borderRadius:10,padding:14,margin:'10px 0'}}>
  <strong>{row.student_name} · {row.class_code||'Class unassigned'}</strong>
  {error&&<p role="alert">{error}</p>}
  {busy&&<p role="status">Checking permission…</p>}
  {permission?.status==='adult_self_consent'&&<p className="muted">This student manages their own optional face consent.</p>}
  {permission?.status==='dob_missing'&&<p className="muted">Date of birth is missing. Contact Admin to verify the record.</p>}
  {permission?.status==='guardian_permission'&&<>
   <p className="badge">{permission.granted?'Permission granted':'Permission not granted'}</p>
   {!permission.granted?<><p className="muted small">Face enrollment is optional. The verified student can submit five temporary samples for Admin review and separate Classic / Walk-through templates. Samples are deleted after both models are prepared or after expiry. Staff must independently confirm attendance. QR always remains available.</p>
   <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> I am the authorized guardian for this linked student and grant optional face enrollment permission. No real children's photos will be used in staging.</label>
   <button className="btn" type="button" disabled={busy||!confirmed} onClick={()=>{if(confirmed&&window.confirm('Grant optional face enrollment permission for this linked student?'))void request('grant');}}>Grant face permission</button></>:
   <button className="mini-btn" type="button" disabled={busy} onClick={()=>{if(window.confirm('Withdraw guardian permission? Face samples and both templates will be removed. QR, ID photo and school history remain.'))void request('revoke');}}>Withdraw face permission</button>}
  </>}
  <button className="mini-btn" type="button" disabled={busy} onClick={()=>void request('view')}>Refresh permission</button>
 </article>;
}
export function ParentFacePermissions({session,roster}){
 return <section className="panel">
 <header className="panel-head"><h2>Face enrollment permission</h2></header>
 <p className="callout">Online preview: use fictional school records and consenting adult volunteers, not real children's biometric data. Permission is separate from student account approval and ID photo.</p>
 {roster.map(row=><GuardianPermissionRow key={row.student_id} session={session} row={row}/>)}
 {!roster.length&&<p className="muted">No verified student links. Ask Admin to approve and verify the guardian relationship.</p>}
 </section>;
}

function AdminDocumentedGuardianConsent({session,row}){
 const [permission,setPermission]=useState(null),[reference,setReference]=useState(''),[attested,setAttested]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0);
 async function call(action){
  const n=++generation.current;setBusy(true);setError('');
  try{const result=await rpc(session,'nexus_face_admin_guardian_permission',{p_student_id:row.student_id,p_action:action,p_reference:action==='grant'?reference.trim():null,p_attested:action==='grant'&&attested});
   if(generation.current===n){setPermission(result);setReference('');setAttested(false);}
  }catch(e){if(generation.current===n)setError(e.message);}
  finally{if(generation.current===n)setBusy(false);}
 }
 useEffect(()=>{void call('view');return()=>{generation.current++;};},[session,row.student_id]);
 if(permission?.status==='self_consent')return <p className="muted small">Student provides their own voluntary consent. Admin review is still required before enrollment.</p>;
 return <div style={{padding:12,border:'1px solid #e2e7ed',borderRadius:8,margin:'10px 0'}}>
  <h3>Consent approval</h3>
  {error&&<p role="alert">{error}</p>}{busy&&<p role="status">Checking consent…</p>}
  {permission?.status==='dob_missing'&&<p>Verify the student date of birth before recording permission.</p>}
  {permission?.status==='guardian_permission'&&<>
    <p className="badge">{permission.granted?'Verified guardian permission recorded':'Guardian permission pending'}</p>
    {!permission.granted&&row.status==='active'&&<>
      <p className="muted small">A separate parent login is not required when the school Admin has independently verified the guardian's voluntary documented permission. Record only an opaque reference to the consent record, not a name, ID number, photo, or document. Do not use real pupil biometric photos in staging.</p>
      <label>Consent record reference<input value={reference} onChange={e=>setReference(e.target.value)} maxLength={64} placeholder="School record reference" disabled={busy}/></label>
      <label><input type="checkbox" checked={attested} onChange={e=>setAttested(e.target.checked)} disabled={busy}/> I have independently verified the legally authorized guardian and the documented optional face permission for this test record, and I understand the student may decline.</label>
      <button className="btn" disabled={busy||!attested||!/^[A-Za-z0-9][A-Za-z0-9_.-]{4,63}$/.test(reference.trim())} onClick={()=>{if(window.confirm('Record the independently verified guardian permission for this student?'))void call('grant');}}>Record verified permission</button>
    </>}
    {permission.granted&&<button className="mini-btn" disabled={busy} onClick={()=>{if(window.confirm('Withdraw recorded guardian permission and remove face samples/templates? QR, ID photo and school history remain.'))void call('revoke');}}>Withdraw face permission</button>}
  </>}
  <button className="mini-btn" disabled={busy} onClick={()=>void call('view')}>Refresh permission</button>
 </div>;
}
