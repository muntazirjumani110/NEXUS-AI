import React,{useEffect,useRef,useState} from 'react';
import {Search,QrCode,Pencil,Trash2,RotateCcw} from 'lucide-react';
import {cloudRequest} from './cloud-api.js';
import {getCardPhoto,prepareCardPhoto} from './CloudCardPhoto.jsx';
import {registrationClasses} from './cloud-registration.js';
import {AdminFaceReview} from './CloudFaceEnrollment.jsx';
import {previewStudentDelete,permanentStudentDelete} from './cloud-student-delete.js';
const permanentEnabled=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';
const LIMIT=12;
async function call(session,name,body){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!r.ok)throw Error('Student management failed (HTTP '+r.status+'). Refresh or contact Admin.');
 return r.data;
}
export async function saveAdminPhoto(session,roll,photo){
 const r=await call(session,'nexus_admin_save_card_photo',{p_roll_number:roll,p_photo:photo});
 if(r?.status!=='saved')throw Error('ID photo save not verified.');
}
function Avatar({session,row}){
 const [photo,setPhoto]=useState(null);
 useEffect(()=>{let live=true;setPhoto(null);
 if(row.photo_available)getCardPhoto(session,row.student_id).then(p=>{if(live)setPhoto(p);}).catch(()=>{});
 return()=>{live=false;};},[session,row.student_id,row.photo_available]);
 return photo?<img className="student-avatar" alt="Student ID photo" src={photo}/>:<span className="avatar" aria-label="No loaded ID photo">{row.student_name?.charAt(0)}</span>;
}
export default function CloudStudentDirectory({session,refreshKey,onUpdated,onQr,onProfile}){
 const [search,setSearch]=useState(''),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[view,setView]=useState('active');
 const [list,setList]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [edit,setEdit]=useState(null),[classes,setClasses]=useState([]),[faceRow,setFaceRow]=useState(null);
 const live=useRef(false),lock=useRef(false);
 const [deletePlan,setDeletePlan]=useState(null),[typedRoll,setTypedRoll]=useState(''),[deleteConfirmed,setDeleteConfirmed]=useState(false);
 const deleteRef=useRef(null);
 useEffect(()=>{if(deletePlan)deleteRef.current?.scrollIntoView({block:'nearest',behavior:'smooth'});},[deletePlan]);
 useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
 useEffect(()=>{let active=true;setList(null);setError('');
 const timer=setTimeout(()=>{call(session,'nexus_admin_student_directory_filtered',{p_status:view,p_search:search,p_offset:page*LIMIT,p_limit:LIMIT}).then(v=>{
   if(!Array.isArray(v?.rows)||!Number.isSafeInteger(v.total)||v.rows.some(row=>row.status!==view))throw Error('Invalid directory response.');
   if(active){if(!v.rows.length&&page>0)setPage(0);else setList(v);}
 }).catch(e=>{if(active)setError(e.message);});},search?250:0);
 return()=>{active=false;clearTimeout(timer);};},[session,search,page,revision,refreshKey,view]);
 useEffect(()=>{let active=true;registrationClasses(session).then(v=>{if(active)setClasses(v);}).catch(()=>{});return()=>{active=false;};},[session]);
 async function act(fn,success){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{await fn();if(live.current){setNotice(success);setEdit(null);setFaceRow(null);setRevision(v=>v+1);onUpdated?.();}}
  catch(e){if(live.current){setError(e.message);}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 function save(e){e.preventDefault();if(!edit)return;
  if(edit.class_code!==edit.originalClass&&!window.confirm('Change class? This changes class-scoped teacher access. Existing roll and records stay unchanged.'))return;
  void act(async()=>{const r=await call(session,'nexus_admin_edit_student',{p_student_id:edit.student_id,p_name:edit.student_name,p_class_code:edit.class_code});if(r?.status!=='saved')throw Error('Edit not verified.');},'Student updated.');
 }
 function clearDelete(){setDeletePlan(null);setTypedRoll('');setDeleteConfirmed(false);}
 async function reviewDelete(row){
  if(!permanentEnabled||lock.current||!row.student_id||!row.roll_number)return;
  lock.current=true;setBusy(true);setError('');setNotice('');clearDelete();setEdit(null);setFaceRow(null);
  try{const p=await previewStudentDelete(session,row.student_id);if(live.current)setDeletePlan(p);}
  catch(e){if(live.current)setError(e.message);}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 function finishDelete(e){
  e.preventDefault();
  if(!deletePlan||typedRoll!==deletePlan.roll_number||!deleteConfirmed||lock.current)return;
  const p=deletePlan,roll=typedRoll,confirmed=deleteConfirmed;
  if(!window.confirm('Permanently delete '+p.student_name+' ('+p.roll_number+') and all listed active backend data? This cannot be undone.'))return;
  clearDelete();
  void act(async()=>{await permanentStudentDelete(session,p,roll,confirmed);},'Student permanently deleted from active NEXUS and Auth records. Parent accounts retained.');
 }
 function access(row){
  if(permanentEnabled&&row.status==='active'){void reviewDelete(row);return;}
  const status=row.status==='active'?'disabled':'active';
  if(!window.confirm(status==='disabled'?'Remove access for '+row.student_name+' ('+row.roll_number+')? Attendance, results and roll are retained. You can restore the account.':'Restore access for '+row.student_name+'?'))return;
  void act(async()=>{const r=await call(session,'nexus_admin_student_access',{p_student_id:row.student_id,p_status:status});if(r?.status!==status)throw Error('Account change not verified.');},status==='disabled'?'Student removed from active roster. History retained.':'Student restored.');
 }
 function addPhoto(row,e){const file=e.target.files?.[0];e.target.value='';if(!file||!window.confirm('Attach a consenting adult photo to '+row.student_name+' ('+row.roll_number+')?'))return;
  void act(async()=>saveAdminPhoto(session,row.roll_number,await prepareCardPhoto(file)),'Student ID photo saved.');
 }
 return <section className="panel">
 <header className="panel-head"><h2>{view==='active'?'Student directory':'Removed students'}</h2><span className="badge">{list?list.total:'…'} {view==='active'?'active students':'removed students'}</span></header>
 <div className="button-row" style={{marginBottom:12}}><button type="button" className={view==='active'?'btn':'mini-btn'} aria-pressed={view==='active'} onClick={()=>{setView('active');setPage(0);setSearch('');setEdit(null);setFaceRow(null);clearDelete();setNotice('');}}>Active Students</button><button type="button" className={view==='disabled'?'btn':'mini-btn'} aria-pressed={view==='disabled'} onClick={()=>{setView('disabled');setPage(0);setSearch('');setEdit(null);setFaceRow(null);clearDelete();setNotice('');}}>Removed Students / Archive</button></div>
 {deletePlan&&<section ref={deleteRef} className="panel" aria-label="Permanent student removal confirmation" style={{border:'2px solid #d74d4d',background:'#fff8f8',padding:16}}>
  <h3 style={{color:'#a52727'}}>Permanent removal: {deletePlan.student_name}</h3>
  <p><strong>Roll number:</strong> {deletePlan.roll_number}</p>
  <p>Review the live backend records that will be erased. This cannot be undone. Linked parent accounts, other students, exams/classes and roll counters stay intact.</p>
  <div className="metrics" style={{gridTemplateColumns:'repeat(auto-fit,minmax(120px,1fr))'}}>
   {Object.entries(deletePlan.counts).map(([key,count])=><div className="metric" key={key} style={{padding:10}}><strong style={{fontSize:20}}>{count}</strong><span>{key.replaceAll('_',' ')}</span></div>)}
  </div>
  <p className="muted small">The student's Auth account, photo, face permissions and templates, QR, attendance, results and linked history will be removed from the active database. Provider backups, already sent emails and service logs are not instantly erased. An anonymous deletion receipt keeps counts only.</p>
  <form onSubmit={finishDelete}>
   <label>Type this exact roll number to confirm: <strong>{deletePlan.roll_number}</strong><input className="full-input" aria-label="Type roll number to confirm permanent deletion" value={typedRoll} autoComplete="off" onChange={e=>setTypedRoll(e.target.value)} disabled={busy}/></label>
   <label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={deleteConfirmed} disabled={busy} onChange={e=>setDeleteConfirmed(e.target.checked)}/> I understand the records cannot be restored.</label>
   <div className="button-row"><button type="submit" className="danger-btn" disabled={busy||typedRoll!==deletePlan.roll_number||!deleteConfirmed}>Permanently delete student</button><button type="button" className="mini-btn" disabled={busy} onClick={clearDelete}>Cancel</button></div>
  </form><p className="muted small">Confirmation expires in five minutes. If records change, review again before deletion.</p>
 </section>}
 {faceRow&&<AdminFaceReview key={faceRow.student_id} session={session} row={faceRow} onClose={()=>setFaceRow(null)}/>}
 <div className="search-row"><Search size={18}/><input aria-label="Search students" value={search} maxLength={120} placeholder="Search by name, roll number, class or email" onChange={e=>{setSearch(e.target.value);setPage(0);}}/></div>
 {error&&<p className="callout" role="alert">{error}</p>}{notice&&<p className="callout" role="status">{notice}</p>}
 {edit&&<form onSubmit={save} style={{padding:14,border:'1px solid #e7e9ed',borderRadius:10,marginBottom:15}}>
  <h3>Edit student</h3><div className="form-grid"><label>Name<input required minLength={3} maxLength={90} value={edit.student_name} disabled={busy} onChange={e=>setEdit(x=>({...x,student_name:e.target.value}))}/></label><label>Class<select className="full-input" required value={edit.class_code||''} disabled={busy} onChange={e=>setEdit(x=>({...x,class_code:e.target.value}))}>{classes.map(c=><option key={c.class_code}>{c.class_code}</option>)}</select></label><label>Roll number<input readOnly value={edit.roll_number||''}/></label></div>
  <p className="muted small">Verified login email, guardian identity, roll number and saved history remain unchanged.</p><button type="submit" className="btn" disabled={busy||!classes.length}>Save changes</button>{' '}<button type="button" className="mini-btn" disabled={busy} onClick={()=>setEdit(null)}>Cancel</button>
 </form>}
 {!list&&!error&&<p role="status">Loading authorized students…</p>}
 {list&&<div className="table-wrap"><table><thead><tr><th>Student</th><th>Roll No.</th><th>Class</th><th>Parent</th><th>Attendance</th><th>Actions</th></tr></thead><tbody>
 {list.rows.map(row=><tr key={row.student_id}><td><div className="student-cell"><Avatar session={session} row={row}/><span>{onProfile&&row.status==='active'?<button type="button" className="s360-name-button" disabled={busy} onClick={()=>onProfile(row.student_id)}>{row.student_name}</button>:<strong>{row.student_name}</strong>}<small>{row.email||'No email'}</small>{row.status==='disabled'&&<span className="badge">Removed</span>}</span></div></td><td>{row.roll_number||'—'}</td><td>{row.class_code||'—'}</td><td>{row.parent_name||'—'}<small className="table-sub">{row.parent_phone||''}</small></td><td>{row.present_count} present</td><td><div style={{display:'flex',gap:5,flexWrap:'wrap'}}>
 {row.status==='active'&&<button className="mini-btn" type="button" disabled={busy} onClick={()=>onQr(row.student_id)}><QrCode size={14}/> QR</button>}
 <button className="mini-btn" type="button" disabled={busy} onClick={()=>{clearDelete();setFaceRow(row);}}>Face Records</button>
 <button className="mini-btn" type="button" disabled={busy} onClick={()=>{clearDelete();setEdit({...row,originalClass:row.class_code});}}><Pencil size={14}/> Edit</button>
 <button className="mini-btn" type="button" disabled={busy} style={row.status==='active'?{color:'#b91c1c'}:{}} onClick={()=>access(row)}>{row.status==='active'?<><Trash2 size={14}/> Remove</>:<><RotateCcw size={14}/> Restore</>}</button>
 {permanentEnabled&&row.status==='disabled'&&<button className="mini-btn" type="button" disabled={busy} style={{color:'#b91c1c'}} onClick={()=>void reviewDelete(row)}><Trash2 size={14}/> Permanent delete</button>}
 {row.status==='active'&&!row.photo_available&&row.roll_number&&<label className="mini-btn" style={{display:'inline-flex',alignItems:'center',gap:5}}>Add photo<input aria-label={'Add ID photo for '+row.student_name} type="file" accept="image/jpeg,image/png,image/webp" style={{maxWidth:150}} disabled={busy} onChange={e=>addPhoto(row,e)}/></label>}
 </div></td></tr>)}
 {!list.rows.length&&<tr><td colSpan={6}>No students match your search.</td></tr>}
 </tbody></table><div className="button-row"><button type="button" className="mini-btn" disabled={!page||busy} onClick={()=>setPage(n=>n-1)}>Previous</button><button type="button" className="mini-btn" disabled={(page+1)*LIMIT>=list.total||busy} onClick={()=>setPage(n=>n+1)}>Next</button><button type="button" className="mini-btn" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Refresh</button></div></div>}
 <p className="muted small">{permanentEnabled?'Remove opens a server-verified permanent deletion review. Previously archived students can still be restored or explicitly deleted.':'Removed students are archived; their history is retained.'}</p>
 </section>;
}
