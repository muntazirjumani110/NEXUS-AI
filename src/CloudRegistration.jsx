import React,{useEffect,useRef,useState} from 'react';
import {School} from 'lucide-react';
import {registrationClasses,pendingApplications,decideApplication,pendingStudentDetails,unlinkOwnFaceConsent} from './cloud-registration.js';
import {prepareCardPhoto,CardPhotoPreview} from './CloudCardPhoto.jsx';

// Step 25: Five face-sample CAMERA PREVIEW for consenting-adult demo only.
// Nothing is transmitted to a server, Supabase, or the student application.
// This is NOT biometric enrollment or liveness verification.
const SAMPLE_HINTS=['Look straight ahead','Turn slightly left','Turn slightly right','Tilt slightly up','Tilt slightly down'];
export function FaceSamplePreview({enabled,busy,enrollment=false,onSamples}){
 const video=useRef(null),stream=useRef(null);
 const [running,setRunning]=useState(false),[samples,setSamples]=useState([]),[notice,setNotice]=useState('');
 useEffect(()=>{onSamples?.(enabled?samples:[]);},[samples,enabled,onSamples]);
 function stop(){
  if(stream.current){stream.current.getTracks().forEach(t=>t.stop());stream.current=null;}
  if(video.current)video.current.srcObject=null;
  setRunning(false);
 }
 useEffect(()=>()=>{if(stream.current)stream.current.getTracks().forEach(t=>t.stop());},[]);
 useEffect(()=>{if(!enabled){stop();setSamples([]);setNotice('');}},[enabled]);
 async function start(){
  if(!enabled||busy||stream.current)return;
  if(!navigator.mediaDevices?.getUserMedia){setNotice('Camera not available. Use HTTPS or localhost in Chrome.');return;}
  try{
   const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640},height:{ideal:480}},audio:false});
   if(!video.current){next.getTracks().forEach(t=>t.stop());return;}
   stream.current=next;video.current.srcObject=next;
   await video.current.play();setRunning(true);setNotice('Camera ready. Capture five different angles.');
  }catch{stop();setNotice('Camera permission denied or camera unavailable.');}
 }
 function capture(){
  const v=video.current;
  if(!enabled||busy||samples.length>=5||!stream.current||!v||!v.videoWidth){setNotice('Camera frame unavailable.');return;}
  const canvas=document.createElement('canvas');canvas.width=enrollment?Math.min(640,v.videoWidth):240;canvas.height=enrollment?Math.max(1,Math.round(v.videoHeight*canvas.width/v.videoWidth)):180;
  canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
  let frame=canvas.toDataURL('image/jpeg',0.82);
  if(frame.length>200023)frame=canvas.toDataURL('image/jpeg',0.58);
  if(frame.length>200023){setNotice('Frame too large. Try again.');return;}
  if(samples.includes(frame)){setNotice('Move slightly before capturing another sample.');return;}
  setSamples(old=>old.length<5?[...old,frame]:old);
  setNotice(enrollment?'Sample captured. Submit all five for private Admin review.':'Sample captured in this browser session only.');
 }
 return <section style={{border:'1px solid #e9d5bd',borderRadius:14,padding:14,margin:'16px 0',background:'#fffaf5'}} aria-label="Five face samples">
  <h3 style={{margin:'0 0 6px',color:'#ba5b0b'}}>{enrollment?'Five face samples — enrollment request':'Five face samples — camera preview'}</h3>
  <p className="muted small">{enrollment?'Optional approved enrollment: five samples are submitted privately for Admin identity review and two separate model templates. Use only consenting adult volunteers in staging. Raw photos expire after 72 hours and are removed after both templates are created. You can withdraw consent. No liveness verdict.':'Optional camera preview only; images are not transmitted or used for recognition.'}</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:10,alignItems:'start'}}>
   <div>
    <video ref={video} muted playsInline autoPlay style={{width:'100%',aspectRatio:'4 / 3',background:'#18283b',objectFit:'cover',borderRadius:10}}/>
    <p className="muted small">{samples.length}/5 captured. {SAMPLE_HINTS[Math.min(samples.length,4)]}</p>
   </div>
   <div style={{display:'grid',gap:8}}>
    {!running?<button type="button" className="btn" disabled={!enabled||busy} onClick={start}>Start camera</button>:<button type="button" className="mini-btn" onClick={stop}>Stop camera</button>}
    <button type="button" className="btn" disabled={!enabled||busy||!running||samples.length===5} onClick={capture}>Capture sample {Math.min(samples.length+1,5)}</button>
    <button type="button" className="mini-btn" disabled={!samples.length} onClick={()=>{setSamples([]);setNotice('Samples cleared from memory.');}}>Clear all samples</button>
    <p className="muted small" role="status">{notice}</p>
   </div>
  </div>
  <div style={{display:'grid',gridTemplateColumns:'repeat(5,minmax(0,1fr))',gap:6,marginTop:10}}>
   {SAMPLE_HINTS.map((hint,i)=><div key={hint} style={{aspectRatio:'4 / 3',border:'1px dashed #e4c2a0',borderRadius:8,overflow:'hidden',background:'#f7ece0',display:'grid',placeItems:'center'}} title={hint}>
    {samples[i]?<img src={samples[i]} alt={'Temporary camera sample '+(i+1)} style={{width:'100%',height:'100%',objectFit:'cover'}}/>:<small style={{color:'#92633c'}}>{i+1}</small>}
   </div>)}
  </div>
  {samples.length===5&&<p role="status" style={{color:'#a65b10',fontWeight:600}}>{enrollment?'Five samples captured. Submit to request enrollment; recognition starts only after Admin review and model processing.':'Five previews captured. They are not enrolled or saved.'}</p>}
 </section>;
}

export function CloudStudentApplication({session,application,busy,message,error,onSubmit,onRefresh,onLogout,onBack}){
 const [classes,setClasses]=useState([]),[loading,setLoading]=useState(false),[failure,setFailure]=useState('');
 const [name,setName]=useState(''),[classCode,setClassCode]=useState(''),[consent,setConsent]=useState(false);
 const [faceConsent,setFaceConsent]=useState(false),[faceSamples,setFaceSamples]=useState([]),[withdrawMessage,setWithdrawMessage]=useState(''),[withdrawing,setWithdrawing]=useState(false);
 const [gender,setGender]=useState(''),[dob,setDob]=useState(''),[parentName,setParentName]=useState(''),[parentPhone,setParentPhone]=useState(''),[parentEmail,setParentEmail]=useState(''),[username,setUsername]=useState('');
 const [photo,setPhoto]=useState(''),[photoError,setPhotoError]=useState(''),[photoBusy,setPhotoBusy]=useState(false);
 const cutoff=new Date();cutoff.setUTCFullYear(cutoff.getUTCFullYear()-18);
 const adultSignup=Boolean(dob&&dob<=cutoff.toISOString().slice(0,10));
 useEffect(()=>{if(!adultSignup){setFaceConsent(false);setFaceSamples([]);}},[adultSignup]);
 const photoGeneration=useRef(0);
 useEffect(()=>()=>{photoGeneration.current++;},[]);
 async function pickPhoto(e){
  const file=e.target.files?.[0],n=++photoGeneration.current;setPhotoError('');setPhoto('');setPhotoBusy(Boolean(file));if(!file)return;
  try{const jpeg=await prepareCardPhoto(file);if(photoGeneration.current===n)setPhoto(jpeg);}
  catch(err){if(photoGeneration.current===n)setPhotoError(err.message);}
  finally{if(photoGeneration.current===n)setPhotoBusy(false);}
 }
 useEffect(()=>{
  if(application.status!=='not_applied')return;
  let live=true;setLoading(true);
  registrationClasses(session).then(rows=>{if(live){setClasses(rows);setFailure('');}}).catch(e=>{if(live)setFailure(e.message);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[session,application.status]);
 return <div className="step8-entry"><div className="step8-portal">
  <div className="step8-cover"><div className="step8-logo"><School size={30}/> NEXUS <span>AI</span></div><h1>Student registration</h1><p>Online application · Administrator approval · Student dashboard</p><div className="step8-cover-foot">SMART CLASSROOM · ONLINE</div></div>
  <div className="step8-auth-form">
   <p className="callout">Online preview: use fictional records or consenting adult volunteers. Use only a consenting adult's photo or an illustration, never a real pupil's information.</p>
   {application.status==='not_applied'?<form onSubmit={e=>{e.preventDefault();if(!photoBusy&&!photoError&&consent&&(!faceConsent||faceSamples.length===5)&&classes.some(x=>x.class_code===classCode))onSubmit({name:name.trim(),classCode,username:username.trim(),gender,dob,parentName:parentName.trim(),parentPhone:parentPhone.trim(),parentEmail:parentEmail.trim(),photo,faceSamples:adultSignup&&faceConsent?faceSamples:null});}}>
    <h2>Apply as a student</h2><p className="muted">Your roll number will be assigned by the system after Admin approval.</p>
    <label>Student full name<input value={name} onChange={e=>setName(e.target.value)} required minLength={3} maxLength={90} disabled={busy}/></label>
    <label>Class<select className="full-input" value={classCode} onChange={e=>setClassCode(e.target.value)} required disabled={busy||loading}><option value="">Select class</option>{classes.map(c=><option key={c.class_code}>{c.class_code}</option>)}</select></label>
    <label>Login username (profile name)<input value={username} onChange={e=>setUsername(e.target.value)} minLength={3} maxLength={40} pattern="[A-Za-z0-9_.-]{3,40}" placeholder="student10a" required disabled={busy}/></label>
    <div className="form-grid student-form">
     <label>Gender<select className="full-input" value={gender} onChange={e=>setGender(e.target.value)} required disabled={busy}><option value="">Select gender</option>{['Male','Female','Other','Prefer not to say'].map(x=><option key={x}>{x}</option>)}</select></label>
     <label>Date of birth<input type="date" max={new Date().toISOString().slice(0,10)} value={dob} onChange={e=>setDob(e.target.value)} required disabled={busy}/></label>
     <label>Parent / Guardian full name<input value={parentName} onChange={e=>setParentName(e.target.value)} required maxLength={90} disabled={busy}/></label>
     <label>Parent WhatsApp<input type="tel" placeholder="+923001234567" pattern={"(?:\\+[1-9][0-9]{7,14}|03[0-9]{9})"} value={parentPhone} onChange={e=>setParentPhone(e.target.value)} required disabled={busy}/></label>
     <label>Parent email (optional)<input type="email" value={parentEmail} onChange={e=>setParentEmail(e.target.value)} maxLength={254} disabled={busy}/></label>
     <label>Roll number<input readOnly value="Assigned after Admin approval"/></label>
    </div>
    <label>Student ID profile photo (optional, securely saved on submit)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={pickPhoto}/></label>
    {photo&&<div className="photo-preview"><img src={photo} alt="Student ID photo preview" style={{maxWidth:140,maxHeight:150,objectFit:'cover'}}/><button className="mini-btn" type="button" onClick={()=>setPhoto('')}>Remove photo</button></div>}
    {photoBusy&&<p role="status">Preparing ID photo…</p>}{photoError&&<p role="alert">{photoError} <button className="mini-btn" type="button" onClick={()=>setPhotoError('')}>Continue without photo</button></p>}
    <p className="muted small">The selected profile photo is saved privately with your application and displayed on the approved ID card. Face enrollment is optional and requires separate adult consent.</p>
    <label><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required disabled={busy}/> Fictional record or consenting adult volunteer</label>
    <section style={{margin:'14px 0'}}><h3>Face Enrollment (Optional)</h3><p className="muted small">You can capture five samples after consent is available, or skip now and enroll from My Profile after account approval. Admin approval is required for recognition.</p>{adultSignup?<><label><input type="checkbox" checked={faceConsent} disabled={!consent||busy} onChange={e=>setFaceConsent(e.target.checked)}/> I voluntarily consent to temporary private capture and two face templates for this enrollment. QR remains available without face consent.</label>
    <FaceSamplePreview enabled={consent&&faceConsent} busy={busy} enrollment onSamples={setFaceSamples}/></>:<p className="callout">If guardian permission is required, finish signup first. After Admin records verified permission (or the linked guardian grants it), use My Profile → Face Enrollment. QR is always available.</p>}</section>
    <button className="btn block" disabled={busy||loading||photoBusy||Boolean(photoError)||!consent||(faceConsent&&faceSamples.length!==5)||!classCode||name.trim().length<3||username.trim().length<3||!gender||!dob||!parentName.trim()||!parentPhone.trim()}>Submit application</button>
    {loading&&<p>Loading classes…</p>}{failure&&<p role="alert">{failure} Sign out and sign in again to retry.</p>}
   </form>:<><h2>{application.status==='pending'?'Awaiting Admin approval':'Application rejected'}</h2><p>{application.name} · {application.class_code}</p><p className="callout">{application.status==='pending'?'Your school dashboard remains locked until Admin approves your request.':'Contact Admin for assistance. No student dashboard access.'}</p></>}
   {application.status==='pending'&&<button type="button" className="mini-btn" disabled={busy||withdrawing} onClick={async()=>{if(!window.confirm('Withdraw optional face consent and remove samples? Your registration and ID photo stay.'))return;setWithdrawing(true);try{await unlinkOwnFaceConsent(session);setWithdrawMessage('Face consent withdrawn.');}catch(e){setWithdrawMessage(e.message);}finally{setWithdrawing(false);}}}>Withdraw face consent</button>}
   {withdrawMessage&&<p role="status">{withdrawMessage}</p>}
   {message&&<p role={error?'alert':'status'} className="step8-status">{message}</p>}
   {application.status==='not_applied'&&onBack&&<button className="mini-btn" disabled={busy} onClick={onBack}>Choose account type</button>}{' '}<button className="mini-btn" disabled={busy} onClick={onRefresh}>Refresh status</button>{' '}<button className="mini-btn" onClick={onLogout}>Logout</button>
  </div>
 </div></div>;
}

export function CloudAdminApprovals({session,busy,run,refreshKey,onChanged}){
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[message,setMessage]=useState(''),[error,setError]=useState(false);
 const live=useRef(false),generation=useRef(0);
 async function load(){
  const n=++generation.current;setLoading(true);setRows([]);
  try{const [next,details]=await Promise.all([pendingApplications(session),pendingStudentDetails(session)]);const byId=new Map(details.map(x=>[x.student_id,x]));if(live.current&&generation.current===n)setRows(next.map(x=>({...x,detail:byId.get(x.student_id)})));}
  catch(e){if(live.current&&generation.current===n){setMessage(e.message);setError(true);}}
  finally{if(live.current&&generation.current===n)setLoading(false);}
 }
 useEffect(()=>{live.current=true;void load();return()=>{live.current=false;generation.current++;};},[session,refreshKey]);
 function decide(row,decision){
  if(busy||loading||!window.confirm((decision==='approve'?'Approve ':'Reject ')+row.student_name+'?'))return;
  void run(async()=>{
   if(live.current){setMessage('');setError(false);}
   try{
    const a=await decideApplication(session,row.student_id,decision);
    if(live.current){setMessage(decision==='approve'?'Approved. Roll number: '+a.roll_number:'Application rejected.');await load();onChanged?.();}
   }catch(e){if(live.current){setMessage(e.message);setError(true);await load();}}
  });
 }
 return <section className="panel"><header className="panel-head"><h2>Pending student applications</h2><button className="mini-btn" onClick={()=>{setMessage('');void load();}} disabled={busy||loading}>Refresh list</button></header>
  {message&&<p className="callout" role={error?'alert':'status'}>{message}</p>}
  {loading?<p>Loading applications…</p>:<div className="table-wrap"><table><thead><tr><th>Name</th><th>Class</th><th>Verified email</th><th>Submitted</th><th>Actions</th></tr></thead><tbody>{rows.map(r=><tr key={r.student_id}><td><strong>{r.student_name}</strong>{r.detail&&<details><summary>Registration details</summary><div className="muted small">Username: {r.detail.username||'—'} | Gender: {r.detail.gender||'—'} | DOB: {r.detail.date_of_birth||'—'}<p>Guardian: {r.detail.parent_name||'—'} | WhatsApp: {r.detail.parent_phone||'—'}</p><p>Parent email: {r.detail.parent_email||'—'}</p><CardPhotoPreview session={session} studentId={r.student_id}/><p className="muted">Biometric samples are not enrolled.</p></div></details>}</td><td>{r.class_code}</td><td>{r.email}</td><td>{new Date(r.submitted_at).toLocaleString()}</td><td><button className="btn" disabled={busy} onClick={()=>decide(r,'approve')}>Approve</button>{' '}<button className="mini-btn" disabled={busy} onClick={()=>decide(r,'reject')}>Reject</button></td></tr>)}</tbody></table>{!rows.length&&<p className="muted">{error?'Could not verify applications.':'No pending applications.'}</p>}</div>}
 </section>;
}
