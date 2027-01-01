import React,{useEffect,useState} from 'react';
import {adminCreateStudent,registrationClasses} from './cloud-registration.js';
import {FaceSamplePreview} from './CloudRegistration.jsx';
import {prepareCardPhoto} from './CloudCardPhoto.jsx';
import {saveAdminPhoto} from './CloudStudentDirectory.jsx';

// Admin-only frontend. Authorization is verified again in Supabase Edge Function
// and in its service-role-only database RPC. No privileged secret is in the browser.
export default function CloudAdminStudent({session,onCreated}){
 const [open,setOpen]=useState(false),[classes,setClasses]=useState([]),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[failed,setFailed]=useState(false);
 const [photo,setPhoto]=useState(''),[photoBusy,setPhotoBusy]=useState(false),[faceConsent,setFaceConsent]=useState(false),[form,setForm]=useState({name:'',username:'',email:'',password:'',gender:'',dob:'',classCode:'',parentName:'',parentPhone:'',parentEmail:''});
 const set=(k,v)=>setForm(f=>({...f,[k]:v}));
 useEffect(()=>{if(!open)return;let live=true;registrationClasses(session).then(x=>{if(live)setClasses(x)}).catch(e=>{if(live){setFailed(true);setNotice(e.message)}});return()=>{live=false}},[open,session]);
 async function save(e){
  e.preventDefault();if(busy||photoBusy)return;
  setBusy(true);setNotice('');setFailed(false);
  try{
   const result=await adminCreateStudent(session,{...form,parentPhone:form.parentPhone.trim().replace(/^0(?=3[0-9]{9}$)/,'+92')});
   let photoMsg='';
   if(photo){try{await saveAdminPhoto(session,result.roll_number,photo);photoMsg=' ID photo saved.';}catch(e){photoMsg=' Account created; photo not saved. Add the missing photo from the directory.';}}
   setNotice('Student ACTIVE. Assigned roll number: '+result.roll_number+'. Share login credentials privately.'+photoMsg);
   setForm({name:'',username:'',email:'',password:'',gender:'',dob:'',classCode:'',parentName:'',parentPhone:'',parentEmail:''});
   setPhoto('');await onCreated?.();
  }catch(error){setFailed(true);setNotice(error.message||'Could not create student.');}
  finally{setBusy(false)}
 }
 return <section className="panel"><header className="panel-head"><h2>Add Student &amp; Create Login</h2><button type="button" className="mini-btn" onClick={()=>setOpen(v=>!v)}>{open?'Hide form':'Open form'}</button></header>
 {open&&<>
  <p className="callout">Only Admin may create a directly ACTIVE student account. Student self-registration still requires approval. Use only fictional or consenting adult test records.</p>
  <form onSubmit={save}>
   <div className="form-grid student-form">
    <label>Student full name *<input required maxLength={90} minLength={3} value={form.name} onChange={e=>set('name',e.target.value)} disabled={busy}/></label>
    <label>Student username *<input required minLength={3} maxLength={40} pattern="[A-Za-z0-9_.-]{3,40}" value={form.username} onChange={e=>set('username',e.target.value)} disabled={busy}/></label>
    <label>Student login email *<input required type="email" value={form.email} onChange={e=>set('email',e.target.value)} disabled={busy}/></label>
    <label>Student login password *<input required type="password" autoComplete="new-password" minLength={8} value={form.password} onChange={e=>set('password',e.target.value)} disabled={busy}/></label>
    <label>Gender *<select required className="full-input" value={form.gender} onChange={e=>set('gender',e.target.value)} disabled={busy}><option value="">Select gender</option>{['Male','Female','Other','Prefer not to say'].map(x=><option key={x}>{x}</option>)}</select></label>
    <label>Date of birth *<input required type="date" max={new Date().toISOString().slice(0,10)} value={form.dob} onChange={e=>set('dob',e.target.value)} disabled={busy}/></label>
    <label>Class / Section *<select required className="full-input" value={form.classCode} onChange={e=>set('classCode',e.target.value)} disabled={busy}><option value="">Select existing class</option>{classes.map(x=><option value={x.class_code} key={x.class_code}>{x.class_code}</option>)}</select></label>
    <label>Roll number<input readOnly value="Auto-assigned on successful creation"/></label>
    <label>Parent / guardian name *<input required minLength={3} maxLength={90} value={form.parentName} onChange={e=>set('parentName',e.target.value)} disabled={busy}/></label>
    <label>Parent WhatsApp number *<input required type="tel" placeholder="+923001234567" pattern={"(?:\\+[1-9][0-9]{7,14}|03[0-9]{9})"} value={form.parentPhone} onChange={e=>set('parentPhone',e.target.value)} disabled={busy}/></label>
    <label>Parent email (optional)<input type="email" maxLength={254} value={form.parentEmail} onChange={e=>set('parentEmail',e.target.value)} disabled={busy}/></label>
    <label>Student ID photo (optional consenting adult photo)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||photoBusy} onChange={async e=>{const file=e.target.files?.[0];setPhoto('');if(!file)return;setPhotoBusy(true);try{setPhoto(await prepareCardPhoto(file));setNotice('');setFailed(false);}catch(err){setFailed(true);setNotice(err.message);}finally{setPhotoBusy(false);}}}/></label>
   </div>
   {photo&&<div className="photo-preview"><img src={photo} alt="Local profile photo preview" style={{maxWidth:140,maxHeight:160,objectFit:'cover'}}/><button type="button" className="mini-btn" onClick={()=>setPhoto('')}>Clear photo</button></div>}
   <p className="muted small">The ID photo is saved privately after the student account is created. Face samples are still preview-only.</p>
   <label><input type="checkbox" checked={faceConsent} onChange={e=>setFaceConsent(e.target.checked)} disabled={busy}/> Optional face preview for a consenting adult volunteer</label>
   <FaceSamplePreview enabled={faceConsent} busy={busy}/>
   <button className="btn" type="submit" disabled={busy||photoBusy||!classes.length}>{busy?'Creating account…':'Create Student & Activate Login'}</button>
  </form>
 </>}
 {notice&&<p role={failed?'alert':'status'} className="callout">{notice}</p>}
 </section>
}
