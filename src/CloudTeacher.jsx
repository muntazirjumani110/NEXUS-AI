import React,{useEffect,useRef,useState} from 'react';
import {School} from 'lucide-react';
import {teacherDirectory,inviteTeacher,cancelTeacherInvite,updateTeacher} from './cloud-teacher.js';

export function CloudTeacherActivation({application,busy,message,error,onClaim,onRefresh,onLogout}){
 return <div className="step8-entry"><div className="step8-portal">
  <div className="step8-cover"><div className="step8-logo"><School size={30}/> NEXUS <span>AI</span></div><h1>Teacher activation</h1><p>Verified email · Admin-assigned class</p><div className="step8-cover-foot">SMART CLASSROOM · ONLINE</div></div>
  <div className="step8-auth-form"><p className="callout">A valid invitation from Admin is required.</p><h2>Teacher invitation available</h2><p>{application.name} · {application.class_code}</p><p className="muted">Activate this assigned role to open your teacher dashboard.</p>
    <button className="btn block" disabled={busy} onClick={onClaim}>{busy?'Activating…':'Activate teacher account'}</button>
    {message&&<p role={error?'alert':'status'} className="step8-status">{message}</p>}
    <button className="mini-btn" disabled={busy} onClick={onRefresh}>Refresh invitation</button>{' '}<button className="mini-btn" onClick={onLogout}>Logout</button>
  </div>
 </div></div>;
}
function TeacherRow({row,classes,busy,onSave}){
 const [classCode,setClassCode]=useState(row.class_code||''),[status,setStatus]=useState(row.status);
 useEffect(()=>{setClassCode(row.class_code||'');setStatus(row.status);},[row.class_code,row.status]);
 const validStatus=['active','disabled'].includes(status);
 return <tr><td>{row.teacher_name}</td><td>{row.email||'No Auth email'}</td>
  <td><select value={classCode} onChange={e=>setClassCode(e.target.value)} disabled={busy}><option value="">Select class</option>{classes.map(c=><option key={c.class_code}>{c.class_code}</option>)}</select></td>
  <td><select value={status} onChange={e=>setStatus(e.target.value)} disabled={busy}><option value="active">Active</option><option value="disabled">Disabled</option>{!validStatus&&<option value={status}>{status}</option>}</select></td>
  <td><button className="mini-btn" disabled={busy||!classCode||!validStatus||(classCode===row.class_code&&status===row.status)} onClick={()=>onSave(row,classCode,status)}>Save changes</button></td></tr>;
}
export function CloudTeacherManagement({session,busy,run,refreshKey}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[message,setMessage]=useState(''),[error,setError]=useState(false);
 const [name,setName]=useState(''),[email,setEmail]=useState(''),[classCode,setClassCode]=useState('');
 const live=useRef(false),generation=useRef(0);
 async function load(){
  const n=++generation.current;setLoading(true);setData(null);
  try{const d=await teacherDirectory(session);if(live.current&&generation.current===n){setData(d);return true;}}
  catch(e){if(live.current&&generation.current===n){setMessage(e.message);setError(true);}}
  finally{if(live.current&&generation.current===n)setLoading(false);}
  return false;
 }
 useEffect(()=>{live.current=true;void load();return()=>{live.current=false;generation.current++;};},[session,refreshKey]);
 function action(fn,notice,after){
  void run(async()=>{
   setMessage('');setError(false);
   try{await fn();if(live.current){after?.();if(await load()){setMessage(notice);setError(false);}}}
   catch(e){if(live.current){await load();if(live.current){setMessage(e.message);setError(true);}}}
  });
 }
 const disabled=busy||loading;
 return <>
  <section className="panel"><header className="panel-head"><h2>Invite a teacher</h2><button className="mini-btn" disabled={disabled} onClick={()=>{setMessage('');setError(false);void load();}}>Refresh</button></header>
   <p className="callout">Use a verified email address with the account holder’s consent. Admin authorizes the name and class. The teacher must open Teacher Activation, sign up with that exact email, confirm their own email and activate within 7 days. This invitation record does not itself send an email.</p>
   <form className="attendance-controls" onSubmit={e=>{e.preventDefault();if(!data?.classes.some(c=>c.class_code===classCode))return;
     if(window.confirm('Authorize teacher access for '+email.trim()+' in '+classCode+'?'))
     action(()=>inviteTeacher(session,email.trim(),name.trim(),classCode),'Invitation saved. Ask the teacher to sign up with the invited email.',()=>{setName('');setEmail('');setClassCode('');});}}>
    <label>Teacher name<input className="full-input" value={name} onChange={e=>setName(e.target.value)} required minLength={3} maxLength={90} disabled={disabled}/></label>
    <label>Teacher email<input className="full-input" type="email" value={email} onChange={e=>setEmail(e.target.value)} required maxLength={254} disabled={disabled}/></label>
    <label>Assigned class<select className="full-input" value={classCode} onChange={e=>setClassCode(e.target.value)} required disabled={disabled}><option value="">Select class</option>{data?.classes.map(c=><option key={c.class_code}>{c.class_code}</option>)}</select></label>
    <button className="btn" disabled={disabled||!data||!classCode||name.trim().length<3||!email.trim()}>Create invitation</button>
   </form>{message&&<p className="callout" role={error?'alert':'status'}>{message}</p>}
  </section>
  <section className="panel"><header className="panel-head"><h2>Teacher directory</h2></header>
  {loading?<p>Loading teachers…</p>:!data?<p>Teacher access could not be verified.</p>:<div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Assigned class</th><th>Access</th><th>Actions</th></tr></thead><tbody>
   {data.teachers.map(r=><TeacherRow key={r.teacher_id} row={r} classes={data.classes} busy={disabled} onSave={(row,cl,st)=>{if(window.confirm('Set '+row.teacher_name+' to '+cl+' / '+st+'?'))action(()=>updateTeacher(session,row.teacher_id,cl,st),'Teacher access updated.');}}/>)}
   </tbody></table>{!data.teachers.length&&<p className="muted">No teacher accounts.</p>}</div>}
  </section>
  <section className="panel"><header className="panel-head"><h2>Teacher invitations</h2></header>
  {loading?<p>Loading invitations…</p>:!data?<p>Invitation list unavailable.</p>:<div className="table-wrap"><table><thead><tr><th>Name</th><th>Email</th><th>Class</th><th>Expires</th><th>Status</th><th>Actions</th></tr></thead><tbody>
   {data.invites.map(r=><tr key={r.email}><td>{r.teacher_name}</td><td>{r.email}</td><td>{r.class_code}</td><td>{new Date(r.expires_at).toLocaleString()}</td><td>{r.status}</td><td>{['pending','expired'].includes(r.status)&&<button className="mini-btn" disabled={disabled} onClick={()=>{if(window.confirm('Cancel invitation for '+r.email+'?'))action(()=>cancelTeacherInvite(session,r.email),'Invitation cancelled.');}}>Cancel</button>}</td></tr>)}
   </tbody></table>{!data.invites.length&&<p className="muted">No unclaimed invitations.</p>}</div>}
  </section>
 </>;
}
