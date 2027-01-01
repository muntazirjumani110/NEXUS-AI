// Step 22.8.4: staff-reviewed transfer only. Local recognition is not cloud proof.
import React, {useEffect,useRef,useState} from 'react';
import {cloudRequest,openCloudSession,closeCloudSession,recordCloudAttendance} from './cloud-api.js';
import {readData} from './data.js';

const SOURCES=new Set(['QR Scan','QR Mobile','DL Face (auto demo)','DL Face (staff verified)','ArcFace (auto demo)','ArcFace (staff verified)']);
function schoolDay(){
  const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
  const get=k=>parts.find(p=>p.type===k)?.value;
  return get('year')+'-'+get('month')+'-'+get('day');
}
export default function CloudAttendanceReview({students,records}){
  const [connection,setConnection]=useState(null);
  const [selected,setSelected]=useState('');
  const [preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState(false);
  const live=useRef(true), sessionRef=useRef(null), lock=useRef(false);
  useEffect(()=>{
    live.current=true;
    return ()=>{live.current=false;const s=sessionRef.current;sessionRef.current=null;if(s)void closeCloudSession(s);};
  },[]);
  const day=schoolDay();
  const candidates=records.flatMap(r=>{
    const s=students.find(x=>x.id===r.studentId);
    return s?.rollNumber&&r.date===day&&r.status==='present'&&SOURCES.has(r.method)?
      [{id:r.id,name:s.name,roll:s.rollNumber,classCode:s.className,method:r.method}]:[];
  });
  function fail(text){if(live.current){setError(true);setMessage(text);}}
  function success(text){if(live.current){setError(false);setMessage(text);}}
  async function run(fn){
    if(lock.current)return;
    lock.current=true;setBusy(true);setMessage('');
    try{await fn();}catch(e){fail(e instanceof Error?e.message:'Cloud request failed.');}
    finally{lock.current=false;if(live.current)setBusy(false);}
  }
  function getCurrent(id){
    const db=readData(),r=db.attendance.find(a=>a.id===id);
    const s=students.find(a=>a.id===r?.studentId);
    const latest=db.users.find(a=>a.id===s?.id&&a.role==='student'&&(!a.status||a.status==='active'));
    if(!r||!s||!latest||latest.rollNumber!==s.rollNumber||latest.className!==s.className||
      r.date!==schoolDay()||r.status!=='present'||!SOURCES.has(r.method))throw Error('Local record changed or is not today. Select it again.');
    return {id:r.id,name:s.name,roll:s.rollNumber,classCode:s.className,method:r.method};
  }
  async function target(session,local){
    if(!session||Date.now()>=session.expiresAt)throw Error('Cloud session expired. Disconnect and sign in again.');
    const result=await cloudRequest('/rest/v1/rpc/nexus_attendance_target',{token:session.token,method:'POST',body:{p_roll_number:local.roll}});
    if(!result.ok)throw Error('Cloud mapping lookup failed (HTTP '+result.status+').');
    if(!Array.isArray(result.data)||result.data.length!==1)throw Error('No authorized cloud student for this roll number. Check mapping and class.');
    const row=result.data[0];
    if(row.class_code!==local.classCode)throw Error('Local and cloud classes differ. Ask Admin to check mapping.');
    return row;
  }
  function signIn(e){
    e.preventDefault();
    const form=e.currentTarget,values=new FormData(form);
    const email=String(values.get('email')||'').trim(),password=String(values.get('password')||'');
    form.reset();setPreview(null);
    void run(async()=>{
      const {session,data}=await openCloudSession(email,password);
      if(!live.current||!['admin','teacher'].includes(data.profile.role)){
        await closeCloudSession(session);
        if(live.current)throw Error('An active cloud Admin or Teacher account is required.');
        return;
      }
      sessionRef.current=session;
      setConnection(data.profile);success('Cloud staff connected.');
    });
  }
  function disconnect(){
    const s=sessionRef.current;sessionRef.current=null;setConnection(null);setPreview(null);setSelected('');
    void run(async()=>{await closeCloudSession(s);success('Cloud session disconnected locally.');});
  }
  function check(){
    setPreview(null);
    void run(async()=>{
      const local=getCurrent(selected);
      const cloud=await target(sessionRef.current,local);
      if(live.current)setPreview({local,cloud});
    });
  }
  function save(){
    if(!preview||busy)return;
    if(!window.confirm('Confirm this consenting adult / fictional demo record and the linked cloud student? The cloud will store Manual attendance, not verified biometric attendance.'))return;
    const accepted=preview;
    void run(async()=>{
      const local=getCurrent(accepted.local.id);
      if(local.roll!==accepted.local.roll||local.method!==accepted.local.method)throw Error('Local record changed. Check mapping again.');
      const session=sessionRef.current;
      const cloud=await target(session,local);
      if(cloud.student_id!==accepted.cloud.student_id||cloud.student_name!==accepted.cloud.student_name)throw Error('Mapping changed. Check again.');
      if(!live.current||sessionRef.current!==session)return;
      const outcome=await recordCloudAttendance(session,cloud.student_id,'present');
      if(!live.current)return;
      setPreview(null);
      success(outcome.outcome==='saved'?'Saved online for '+outcome.date+' (Manual, staff reviewed).':'Cloud already has attendance for '+outcome.date+'. Existing record unchanged.');
    });
  }
  return <section className="panel">
    <header className="panel-head"><h2>Cloud attendance review</h2></header>
    <p className="muted small">For consenting adult or fictional demo records only. Review a local Face/QR record before sending Present to Supabase. No photos, face templates, raw QR contents or parent details are sent. Cloud method is Manual; this is not automatic recognition sync.</p>
    {!connection?<form onSubmit={signIn}>
      <label>Cloud staff email<input className="full-input" name="email" type="email" autoComplete="off" required disabled={busy}/></label>
      <label>Cloud staff password<input className="full-input" name="password" type="password" autoComplete="off" required disabled={busy}/></label>
      <button className="btn" disabled={busy}>Connect cloud staff</button>
    </form>:<>
      <div className="button-row"><strong>{connection.name} · {connection.role.toUpperCase()}</strong><button type="button" className="mini-btn" disabled={busy} onClick={disconnect}>Disconnect</button></div>
      <label>Today's local Face / QR record<select className="full-input" value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setPreview(null);setMessage('');}}>
        <option value="">Select a record</option>
        {candidates.map(x=><option key={x.id} value={x.id}>{x.name} · {x.roll} · {x.method}</option>)}
      </select></label>
      {!candidates.length&&<p className="muted small">No eligible local Face or QR present records for today.</p>}
      <button type="button" className="mini-btn" disabled={busy||!selected||!candidates.some(x=>x.id===selected)} onClick={check}>Check cloud mapping</button>
      {preview&&<div className="callout">
        <p><strong>Local:</strong> {preview.local.name} · {preview.local.roll} · {preview.local.classCode}</p>
        <p><strong>Cloud:</strong> {preview.cloud.student_name} · {preview.cloud.class_code}</p>
        <p>Confirm that these are the same demo participant.</p>
        <button type="button" className="btn" disabled={busy} onClick={save}>Confirm and save online</button>
      </div>}
    </>}
    {busy&&<p role="status">Working…</p>}
    {message&&<p role={error?'alert':'status'} style={{color:error?'#ac2828':'#086342'}}>{message}</p>}
  </section>;
}
