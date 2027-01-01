import React,{useEffect,useRef,useState} from 'react';
import {Settings,School,ShieldCheck,Bell,Clock,GraduationCap,Database,Download,Info,RefreshCw,Volume2,CheckCircle2} from 'lucide-react';
import {readSchoolSettings,saveSchoolSettings} from './cloud-settings.js';
import {registrationClasses} from './cloud-registration.js';
import {soundsEnabled,saveSoundPreference,unlockSounds,playSuccessBeep} from './step15-sounds.js';
import {authorizedCSV,validSettings} from './settings-core.mjs';

const cardStyle={display:'flex',flexDirection:'column',gap:12};
function Card({title,Icon,children}){return <section className="panel" style={cardStyle}><header className="panel-head"><h2 style={{display:'flex',alignItems:'center',gap:9}}><Icon size={20} color="#ed7e20"/>{title}</h2></header>{children}</section>}
function Field({label,value,onChange,maxLength,type='text',...rest}){return <label style={{display:'grid',gap:5}}>{label}<input className="full-input" type={type} maxLength={maxLength} value={value} onChange={e=>onChange(e.target.value)} {...rest}/></label>}
function Toggle({label,value,onChange}){return <label style={{display:'flex',gap:10,alignItems:'center'}}><input type="checkbox" checked={value} onChange={e=>onChange(e.target.checked)}/>{label}</label>}
function download(data,kind){
 const file=new Blob(['\uFEFF',authorizedCSV(data,kind)],{type:'text/csv;charset=utf-8'});
 const link=document.createElement('a'),url=URL.createObjectURL(file);
 link.href=url;link.download='NEXUS_'+kind+'_'+new Date().toISOString().slice(0,10)+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export default function CloudSettings({session,data,prefs,onPrefs,onGo,onRefresh,onPasswordReset,limit}){
 const profile=data?.profile,admin=profile?.role==='admin',staff=['admin','teacher'].includes(profile?.role);
 const [school,setSchool]=useState(null),[draft,setDraft]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[classes,setClasses]=useState(null),[classesError,setClassesError]=useState(''),[sound,setSound]=useState(soundsEnabled);
 const context=useRef(null),generation=useRef(0);
 useEffect(()=>{
  const ctx={session,locked:false};context.current=ctx;
  setSchool(null);setDraft(null);setError('');setNotice('');setClasses(null);setClassesError('');
  void load(ctx);
  if(admin)registrationClasses(session).then(rows=>{if(context.current===ctx)setClasses(rows.filter(x=>typeof x.class_code==='string'));}).catch(()=>{if(context.current===ctx)setClassesError('Class list unavailable. Open Accounts & Approvals to check.');});
  return()=>{if(context.current===ctx)context.current=null;};
 },[session,admin]);
 async function load(ctx=context.current){
  if(!ctx||ctx.locked)return;
  ctx.locked=true;setBusy(true);setError('');setNotice('');
  try{const s=await readSchoolSettings(ctx.session);if(context.current===ctx){setSchool(s);setDraft({...s});}}
  catch(e){if(context.current===ctx){setSchool(null);setDraft(null);setError(e.message);}}
  finally{ctx.locked=false;if(context.current===ctx)setBusy(false);}
 }
 function update(k,v){setDraft(old=>old?{...old,[k]:v}:old);}
 async function save(e){
  e.preventDefault();const ctx=context.current;
  if(!admin||!ctx||ctx.locked||!validSettings(draft))return;
  ctx.locked=true;setBusy(true);setError('');setNotice('');
  try{const s=await saveSchoolSettings(ctx.session,draft);if(context.current===ctx){setSchool(s);setDraft({...s});setNotice('School settings saved online.');}}
  catch(e){if(context.current===ctx)setError(e.message);}
  finally{ctx.locked=false;if(context.current===ctx)setBusy(false);}
 }
 async function logo(e){
  const file=e.target.files?.[0],ctx=context.current,t=++generation.current;e.target.value='';
  if(!file||!admin||!ctx)return;
  if(!['image/png','image/jpeg'].includes(file.type)||file.size>5*1024*1024){setError('Choose a PNG or JPEG logo under 5 MB.');return;}
  try{
   const bitmap=await createImageBitmap(file);const canvas=document.createElement('canvas');const factor=Math.min(1,280/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*factor));canvas.height=Math.max(1,Math.round(bitmap.height*factor));const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
   const value=canvas.toDataURL('image/jpeg',0.8);if(value.length>150000)throw Error('Logo is too large after resizing.');
   if(context.current===ctx&&generation.current===t){update('logo',value);setError('');}
  }catch{if(context.current===ctx)setError('Could not read image. Use a valid PNG or JPEG.');}
 }
 if(!profile||profile.status!=='active')return <p role="alert">Active online account required.</p>;
 const cls=admin?(classes||[]):Array.from(new Set(data.roster.map(r=>r.class_code).filter(Boolean))).map(class_code=>({class_code}));
 const camera=typeof navigator!=='undefined'&&Boolean(navigator.mediaDevices?.getUserMedia);
 return <div style={{display:'grid',gap:16}}>
  <Card title="Account & Security" Icon={ShieldCheck}>
   <div style={{display:'flex',flexWrap:'wrap',gap:10,alignItems:'center'}}><strong>{profile.name}</strong><span className="badge">{profile.role.toUpperCase()}</span><span style={{color:'#16804d'}}><CheckCircle2 size={15}/> Active account</span></div>
   <p className="muted">Your account role and access are managed by NEXUS AI. Password reset requires access to your verified email.</p>
   <div><button type="button" className="btn" onClick={onPasswordReset}>Change password via verified email</button>{admin&&<button type="button" className="mini-btn" style={{marginLeft:8}} onClick={()=>onGo('approvals')}>Accounts & Approvals</button>}</div>
  </Card>
  <Card title="School Profile" Icon={School}>
   {error&&<p className="callout" role="alert">{error}</p>}
   {notice&&<p className="callout" role="status">{notice}</p>}
   {!school?<><p className="muted">{busy?'Loading school settings…':'School profile configuration has not been verified.'}</p><button className="mini-btn" type="button" disabled={busy} onClick={()=>void load()}>Retry</button></>:admin?<form onSubmit={save} style={{display:'grid',gap:12}}>
    <div style={{display:'flex',gap:12,alignItems:'center',flexWrap:'wrap'}}>{draft.logo?<img alt="School logo preview" src={draft.logo} style={{width:76,height:76,objectFit:'contain',borderRadius:8}}/>:<School size={44} color="#ed7e20"/>}<label>School logo <input type="file" accept="image/png,image/jpeg" disabled={busy} onChange={logo}/></label>{draft.logo&&<button type="button" className="mini-btn" disabled={busy} onClick={()=>{generation.current++;update('logo','');}}>Remove logo</button>}</div>
    <Field label="School name" required maxLength={120} value={draft.school_name} onChange={v=>update('school_name',v)} disabled={busy}/>
    <Field label="School address" maxLength={300} value={draft.school_address} onChange={v=>update('school_address',v)} disabled={busy}/>
    <Field label="School public contact (phone or email)" maxLength={120} value={draft.school_contact} onChange={v=>update('school_contact',v)} disabled={busy}/>
    <Field label="Academic session" maxLength={40} value={draft.academic_session} onChange={v=>update('academic_session',v)} disabled={busy} placeholder="e.g. 2026–2027"/>
    <div style={{display:'grid',gap:12,gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))'}}><Field label="School opening time" type="time" value={draft.start_time} onChange={v=>update('start_time',v)} disabled={busy}/>
    <Field label="Late grace minutes (reference)" type="number" min={0} max={120} step={1} value={draft.late_grace} onChange={v=>update('late_grace',v===''?'':Number(v))} disabled={busy}/></div>
    <p className="muted small">School profile and reference timings are shared with approved accounts. They do not change existing attendance marking or automatic late classification.</p>
    <div className="button-row"><button className="btn" disabled={busy||!validSettings(draft)}>{busy?'Saving…':'Save school settings'}</button><button className="mini-btn" type="button" disabled={busy} onClick={()=>void load()}>Refresh saved profile</button></div>
   </form>:<div>{school.logo&&<img alt="School logo" src={school.logo} style={{maxWidth:90,maxHeight:90,objectFit:'contain'}}/>}<h3>{school.school_name}</h3><p>{school.school_address||'Address not set'}</p><p>{school.school_contact||'Contact not set'}</p><p>Academic session: {school.academic_session||'Not set'}</p><p>School opening: {school.start_time||'Not set'}</p></div>}
  </Card>
  <Card title="Academic Settings" Icon={GraduationCap}>
   <p className="muted">{admin?'Current configured classes; enrollment and existing class assignments are unchanged.':'Classes visible to your account.'}</p>
   {classesError&&<p className="callout" role="alert">{classesError}</p>}
   {admin&&classes===null&&!classesError?<p>Loading classes…</p>:<div style={{display:'flex',flexWrap:'wrap',gap:8}}>{cls.map((c,i)=><span className="badge" key={c.class_code+i}>{c.class_code}</span>)}{!cls.length&&<span className="muted">No classes listed.</span>}</div>}
   {admin&&<div><button className="mini-btn" type="button" onClick={()=>onGo('students')}>Manage students & classes</button></div>}
  </Card>
  {staff&&<Card title="Attendance Settings" Icon={Clock}>
   <Toggle label="Play attendance feedback sounds on this browser" value={sound} onChange={v=>{saveSoundPreference(v);setSound(soundsEnabled());}}/>
   <div><button type="button" className="mini-btn" disabled={!sound} onClick={()=>{unlockSounds();setTimeout(()=>playSuccessBeep(soundsEnabled()),250);}}><Volume2 size={16}/> Test sound</button></div>
   <p className="muted small">QR and face scanners use this existing sound preference. Duplicate protection, human review and Undo remain unchanged.</p>
  </Card>}
  <Card title="Notification Preferences" Icon={Bell}>
   <Toggle label="Show welcome notice" value={prefs.welcome} onChange={v=>onPrefs({...prefs,welcome:v})}/>
   {profile.role!=='parent'&&<Toggle label="Show published exam notices" value={prefs.exam} onChange={v=>onPrefs({...prefs,exam:v})}/>}
   {profile.role==='student'&&<Toggle label="Show recent attendance and result notices" value={prefs.records} onChange={v=>onPrefs({...prefs,records:v})}/>}
   <p className="muted small">These optional display choices apply to this sign-in session. Admin approval requests and saved parent notifications are never hidden by these settings.</p>
   <div><button type="button" className="mini-btn" onClick={()=>onGo('notifications')}>Open Notification Center{profile.role==='parent'?' / Email alert preference':''}</button></div>
  </Card>
  {admin&&<><Card title="System Status" Icon={Database}>
   <div className="records"><p><CheckCircle2 size={16} color="#16804d"/> Database: authorized dashboard loaded</p><p>School configuration: {school?'Connected':'Not verified'}</p><p>AI Studio and Quiz Maker: configured in online portal; generation health is tested in their own screens.</p><p>Camera interface: {camera?'Supported by this browser (permission not tested)':'Not available in this browser'}</p></div>
   <div className="button-row"><button type="button" className="mini-btn" onClick={onRefresh}><RefreshCw size={14}/> Refresh dashboard</button><button type="button" className="mini-btn" onClick={()=>onGo('studio')}>Open AI Studio</button><button type="button" className="mini-btn" onClick={()=>onGo('exams')}>Open Quiz Maker</button></div>
  </Card>
  <Card title="Backup & Reports" Icon={Download}>
   <p className="muted">Download only currently authorized records (up to {limit} rows per report). This is a CSV report export, not a full database backup. No passwords, photos, face templates, or keys are exported.</p>
   <div className="button-row"><button className="btn" type="button" onClick={()=>download(data,'attendance')}>Attendance CSV</button><button className="btn" type="button" onClick={()=>download(data,'results')}>Results CSV</button></div>
  </Card></>}
  <Card title="About NEXUS AI" Icon={Info}><h3>NEXUS AI · Smart Classroom Management</h3><p>Presented by <strong>Muntazir Jumani & Mehdi Channa</strong></p><p className="muted">Online Settings · v1 · React, Supabase and Cloudflare</p></Card>
 </div>;
}
