import React,{useEffect,useRef,useState} from 'react';
import {ShieldCheck,AlertTriangle,CheckCircle2,Clock,QrCode,ScanFace,Users,RefreshCw} from 'lucide-react';
import {readSecurityCenter,resolveSecurityEvent,staffCameraReport} from './cloud-security.js';
import {SECURITY_LABELS,explainEvent,humanLabel} from './security-core.mjs';
const time=x=>x&&Number.isFinite(Date.parse(x))?new Date(x).toLocaleString():'Not available';
function Metric({Icon,label,value}){return <div className="metric"><Icon size={22}/><strong>{value??'—'}</strong><span>{label}</span></div>}
export default function CloudSecurity({profile,session,approval,onGo}){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[filter,setFilter]=useState('pending');
 const context=useRef(null),staff=['admin','teacher'].includes(profile?.role)&&profile?.status==='active';
 async function run(action,ctx=context.current){
  if(!staff||!ctx||ctx.lock)return;
  ctx.lock=true;setBusy(true);setError('');setNotice('');
  try{
   if(action)await action(ctx.session);
   const next=await readSecurityCenter(ctx.session);
   if(context.current===ctx){setData(next);if(action)setNotice('Security review updated. No attendance or account records changed.');}
  }catch(e){if(context.current===ctx){setData(null);setError(e.message||'Security request failed.');}}
  finally{ctx.lock=false;if(context.current===ctx)setBusy(false);}
 }
 useEffect(()=>{
  const ctx={session,lock:false};context.current=ctx;setData(null);setError('');setNotice('');
  if(staff)void run(null,ctx);
  const timer=staff?setInterval(()=>{if(!document.hidden)void run(null,ctx);},30000):null;
  return()=>{if(context.current===ctx)context.current=null;clearInterval(timer);};
 },[session,staff]);
 if(!staff)return <p role="alert">Approved staff access required.</p>;
 const events=(data?.alerts||[]).filter(e=>filter==='all'||(filter==='pending'?e.resolved_at===null:e.resolved_at!==null));
 return <>
  <div className="metrics"><Metric Icon={ShieldCheck} label="Recorded security events" value={data?.total}/><Metric Icon={AlertTriangle} label="Pending review" value={data?.pending}/><Metric Icon={CheckCircle2} label="Resolved" value={data?.resolved}/>{profile.role==='admin'&&<Metric Icon={Users} label="Pending account approvals" value={approval?.count}/>}</div>
  <section className="panel"><header className="panel-head"><h2>Security & Audit Review Center</h2><button className="mini-btn" disabled={busy} type="button" onClick={()=>void run()}><RefreshCw size={15}/> Refresh</button></header>
   <p className="callout">These are security events, not fraud verdicts. Review before deciding. QR, human-confirmed face attendance and existing records are unchanged. No automatic penalties.</p>
   {error&&<p role="alert" className="callout">{error}</p>}{notice&&<p role="status" className="callout">{notice}</p>}
   <div className="button-row"><button type="button" className="mini-btn" onClick={()=>onGo('qrattendance')}><QrCode size={16}/> QR Attendance</button><button type="button" className="mini-btn" onClick={()=>onGo('classicface')}><ScanFace size={16}/> Live Face Review</button>{profile.role==='admin'&&<button type="button" className="mini-btn" onClick={()=>onGo('approvals')}>Accounts & Approvals</button>}</div>
   <p className="muted small">Automatic liveness/spoof verdicts and failed-login monitoring are not connected. You can record an unidentified camera-quality concern for staff review.</p>
   <button type="button" className="mini-btn" disabled={busy||!data} onClick={()=>{if(window.confirm('Record an anonymous staff-reported camera issue? No image or personal identity will be saved.'))void run(staffCameraReport);}}>Report camera review issue</button>
  </section>
  <section className="panel"><header className="panel-head"><h2>Security events</h2><label>Filter <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="pending">Pending</option><option value="resolved">Resolved</option><option value="all">All</option></select></label></header>
   {!data&&!error?<p role="status">Loading security events…</p>:data&&(!events.length?<p className="muted">No {filter==='all'?'recorded':filter} events in the loaded list.</p>:events.map(e=><article key={e.event_id} style={{display:'flex',gap:12,padding:14,margin:'10px 0',border:'1px solid #dce4ed',borderLeft:'4px solid '+(e.resolved_at?'#16804d':'#ed7e20'),borderRadius:10,background:e.resolved_at?'#f3fbf5':'#fffaf5',alignItems:'flex-start'}}>
    {e.resolved_at?<CheckCircle2 size={22} color="#16804d"/>:<AlertTriangle size={22} color="#ed7e20"/>}
    <div style={{minWidth:0,flex:1,overflowWrap:'anywhere'}}><div style={{display:'flex',flexWrap:'wrap',gap:8}}><strong>{SECURITY_LABELS[e.kind]}</strong><span className="badge">{e.resolved_at?'RESOLVED':'NEEDS REVIEW'}</span></div><p>{explainEvent(e.kind)}</p><p className="muted small">{e.source} · {time(e.created_at)}{e.actor_name?' · Staff: '+e.actor_name:''}{e.student_name?' · '+e.student_name+(e.class_code?' · '+e.class_code:''):''}</p>
    {e.resolved_at?<p className="muted small">Reviewed {time(e.resolved_at)}{e.reviewer_name?' by '+e.reviewer_name:''}</p>:<button type="button" className="mini-btn" disabled={busy} onClick={()=>{if(window.confirm('Mark this event reviewed? This only closes the alert; attendance and access are unchanged.'))void run(s=>resolveSecurityEvent(s,e.event_id));}}>Mark reviewed / resolved</button>}
    </div></article>))}
   <p className="muted small">Up to 100 authorized events, pending first. Repeated identical events can be grouped in a 30-second window. Permanent cards do not expire; replaced/unavailable cards are rejected.</p>
  </section>
  <section className="panel"><header className="panel-head"><h2>System audit activity</h2><Clock size={19}/></header><p className="muted small">Actual existing audit records. Raw detail and private payloads are not exposed.</p>
   {data&&<div className="table-wrap"><table><thead><tr><th>Action</th><th>Staff / actor</th><th>Subject</th><th>Time</th></tr></thead><tbody>{data.audit.map((e,i)=><tr key={i}><td>{humanLabel(e.event_type)}</td><td>{e.actor_name||'—'}</td><td>{e.subject_name||'—'}</td><td>{time(e.event_time)}</td></tr>)}</tbody></table>{!data.audit.length&&<p className="muted">No authorized audit entries.</p>}</div>}
  </section>
  <section className="panel"><header className="panel-head"><h2>Latest attendance activity</h2></header><p className="muted small">Existing saved attendance metadata, not extra copies or automatic decisions.</p>
   {data&&<div className="table-wrap"><table><thead><tr><th>Student</th><th>Class</th><th>Status</th><th>Source</th><th>Recorded by</th><th>Time</th></tr></thead><tbody>{data.attendance.map((e,i)=><tr key={i}><td>{e.student_name||'—'}</td><td>{e.class_code||'—'}</td><td>{humanLabel(e.status)}</td><td>{e.method||'—'}</td><td>{e.actor_name||'—'}</td><td>{time(e.recorded_at)}</td></tr>)}</tbody></table>{!data.attendance.length&&<p className="muted">No authorized attendance records.</p>}</div>}
  </section>
 </>;
}
