import React,{useEffect,useRef,useState} from 'react';
import {UserRound,GraduationCap,CalendarCheck,BookOpen,ClipboardCheck,Clock,CheckCircle2,AlertCircle,ChartNoAxesColumnIncreasing,ArrowLeft,RefreshCw,IdCard,ScanFace} from 'lucide-react';
import {allowedProfiles,selectedProfile,summarizeProfile,examSummary} from './student-360-core.mjs';
import {readStudent360} from './cloud-student-360.js';
import {getCardPhoto} from './CloudCardPhoto.jsx';
import {studentExams} from './cloud-exams.js';
import './student-360.css';
const time=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleDateString():'—';
const percent=v=>v===null||v===undefined?'—':v+'%';
function Metric({Icon,label,value,sub,color='orange'}){
 return <article className={'s360-metric '+color}><div className="s360-metric-icon"><Icon size={21}/></div><div><small>{label}</small><strong>{value}</strong><span>{sub}</span></div></article>;
}
function Panel({title,subtitle,children}){return <section className="s360-panel"><header><h3>{title}</h3>{subtitle&&<p>{subtitle}</p>}</header>{children}</section>}
export default function CloudStudent360({session,data,profile,selectedId,onSelect,onBack,onId,onEnrollment,onExams}){
 const students=allowedProfiles(data,profile);
 const id=students.some(s=>s.student_id===selectedId)?selectedId:students[0]?.student_id||'';
 const row=selectedProfile(data,profile,id),own=profile.role==='student',staff=['admin','teacher'].includes(profile.role);
 const [state,setState]=useState({id:'',owner:null,records:null,photo:null,photoStatus:'idle',exams:null,error:'',examError:false,busy:false});
 const context=useRef(null);
 async function refresh(ctx=context.current){
  if(!ctx||ctx.busy||!row)return;
  ctx.busy=true;setState({id:ctx.id,owner:ctx.session,records:null,photo:null,photoStatus:'loading',exams:null,error:'',examError:false,busy:true});
  // Reads only. ID photo is served by the existing private photo RPC, never by a face-model service.
  const jobs=[readStudent360(ctx.session,data,profile,ctx.id),
    getCardPhoto(ctx.session,own?null:ctx.id),
    own?studentExams(ctx.session):Promise.resolve(null)];
  const [records,photo,exams]=await Promise.allSettled(jobs);
  if(context.current===ctx)setState({id:ctx.id,owner:ctx.session,records:records.status==='fulfilled'?records.value:null,
   error:records.status==='rejected'?records.reason.message:'',photo:photo.status==='fulfilled'?photo.value:null,
   photoStatus:photo.status==='rejected'?'unavailable':photo.value?'ready':'missing',
   exams:exams.status==='fulfilled'?examSummary(exams.value):null,examError:exams.status==='rejected',busy:false});
  ctx.busy=false;
 }
 useEffect(()=>{
  const ctx={id,session,busy:false};context.current=ctx;
  if(id)void refresh(ctx);
  return()=>{if(context.current===ctx)context.current=null;};
 },[id,session]);
 const safe=state.id===id&&state.owner===session?state:{records:null,photo:null,photoStatus:'loading',exams:null,busy:true,error:''};
 const summary=summarizeProfile(data,profile,id,safe.records);
 if(!row)return <div className="panel"><h2>Student 360° Profile</h2><p>No authorized student record is linked to this account.</p><button className="mini-btn" onClick={onBack}>Back</button></div>;
 const st=summary?.stats,a=summary?.attendance||[],results=summary?.results||[];
 const present=st?.attendanceCount?100*st.present/st.attendanceCount:0;
 const late=st?.attendanceCount?100*st.late/st.attendanceCount:0;
 const donut=st?.attendanceCount?'conic-gradient(#18a378 0% '+present+'%,#f0ad43 '+present+'% '+(present+late)+'%,#e76d72 '+(present+late)+'% 100%)':'#e6edf4';
 const recent=results.slice(0,6).reverse();
 return <div className="s360">
  <div className="s360-toolbar"><button className="mini-btn" type="button" onClick={onBack}><ArrowLeft size={16}/> {own?'Overview':'Back to students'}</button>
   {!own&&<label>Choose {profile.role==='parent'?'linked child':'student'} <select className="full-input" value={id} onChange={e=>onSelect(e.target.value)}>{students.map(s=><option key={s.student_id} value={s.student_id}>{s.student_name} · {s.class_code||'Unassigned'}</option>)}</select></label>}
   <button className="mini-btn" disabled={safe.busy} type="button" onClick={()=>void refresh()}><RefreshCw size={16}/> Refresh profile</button></div>
  <section className="s360-hero">
   <div className="s360-photo">{safe.photo?<img src={safe.photo} alt="Student ID profile photo"/>:<span aria-label="Student initial">{row.student_name?.charAt(0)||'S'}</span>}{safe.photo&&<CheckCircle2 size={20}/>}</div>
   <div className="s360-identity"><span className="s360-eyebrow">NEXUS AI · STUDENT 360°</span><h2>{row.student_name||'Student'}</h2><div className="s360-tags"><span><GraduationCap size={16}/> {row.class_code||'Class not set'}</span><span><IdCard size={16}/> {row.roll_number||(own?profile.roll_number:null)||'Roll not recorded'}</span></div><p>{own?'Your personal academic overview':profile.role==='parent'?'Your linked child’s academic overview':'Authorized student academic overview'}</p>{safe.photoStatus==='unavailable'&&<small>Profile photo unavailable to this account.</small>}</div>
   <div className="s360-hero-actions">{(own||staff)&&<button type="button" className="btn" onClick={()=>onId(id)}><IdCard size={18}/> Digital ID card</button>}{own&&<button type="button" className="mini-btn" onClick={onEnrollment}><ScanFace size={17}/> Manage face enrollment</button>}</div>
  </section>
  {safe.busy&&<p role="status" className="s360-info">Loading authorized student records…</p>}
  {safe.error&&<p role="alert" className="callout">{safe.error}</p>}
  <div className="s360-metrics">
   <Metric Icon={CalendarCheck} label="Attendance rate" value={percent(st?.rate)} sub={st?st.attendanceCount+' recorded day(s)':'No verified records yet'} color="green"/>
   <Metric Icon={ChartNoAxesColumnIncreasing} label="Average exam marks" value={percent(st?.average)} sub={st?st.resultCount+' recorded result(s)':'No verified records yet'}/>
   <Metric Icon={ClipboardCheck} label="Recorded results" value={st?st.resultCount:'—'} sub={summary?summary.passed+' passed exam(s)':'No verified records yet'} color="blue"/>
   <Metric Icon={Clock} label="Late days" value={st?st.late:'—'} sub={st?st.absent+' absent day(s)':'No verified records yet'} color="gold"/>
  </div>
  <div className="s360-grid">
   <Panel title="Attendance breakdown" subtitle="Present and late count as attended.">
    <div className="s360-attendance"><div className="s360-donut" style={{background:donut}} role="img" aria-label={st?st.present+' present, '+st.late+' late, '+st.absent+' absent':'No attendance recorded'}><div><strong>{percent(st?.rate)}</strong><small>Attended</small></div></div>
     <div className="s360-legend">{[['Present',st?.present,'#18a378'],['Late',st?.late,'#f0ad43'],['Absent',st?.absent,'#e76d72']].map(([label,val,color])=><div key={label}><span style={{background:color}}/><label>{label}</label><strong>{val??'—'}</strong></div>)}</div></div>
    {!st?.attendanceCount&&<p className="s360-muted">No recorded attendance yet. Unrecorded days are not treated as absent.</p>}
   </Panel>
   <Panel title="Exam progress" subtitle="Latest completed exams · percentage marks">
    {recent.length?<div className="s360-bars">{recent.map(r=><div className="s360-bar-row" key={r.id}><label title={r.exam_title_snapshot}>{r.exam_title_snapshot||'Exam'}</label><div><span style={{width:Number(r.percentage)+'%'}}/></div><strong>{Number(r.percentage)}%</strong></div>)}</div>:<div className="s360-empty"><BookOpen size={30}/><p>{safe.busy?'Loading exam results…':'No recorded exam results yet.'}</p></div>}
   </Panel>
  </div>
  <div className="s360-grid">
   <Panel title="Recent attendance" subtitle="Latest confirmed records">
    {a.length?<div className="s360-list">{a.slice(0,5).map((r,i)=><div key={r.id||i}><span className={'s360-dot '+r.status}/><div><strong>{r.attendance_date}</strong><small>{r.method||'Attendance'}</small></div><em className={'s360-status '+r.status}>{r.status}</em></div>)}</div>:<p className="s360-muted">No confirmed attendance loaded.</p>}
   </Panel>
   <Panel title="Recent academic results" subtitle="Scores from existing exam records">
    {results.length?<div className="s360-list">{results.slice(0,5).map(r=><div key={r.id}><span className="s360-result-icon"><GraduationCap size={19}/></span><div><strong>{r.exam_title_snapshot||'Exam'}</strong><small>{time(r.submitted_at)} · {r.correct_count??'—'}/{r.total_count??'—'}</small></div><em className={'s360-status '+(r.passed?'present':'absent')}>{Number(r.percentage)}% · {r.passed?'PASS':'FAIL'}</em></div>)}</div>:<p className="s360-muted">No academic result records loaded.</p>}
   </Panel>
  </div>
  <Panel title="Exams & assignments" subtitle="Actual available and completed work">
    {own&&safe.exams?<><div className="s360-work"><span><b>{safe.exams.available}</b> Available</span><span><b>{safe.exams.unfinished}</b> In progress / expired</span><span><b>{safe.exams.completed}</b> Completed</span></div><button type="button" className="mini-btn" onClick={onExams}>Open My Exams</button></>:own?<p className="s360-muted">{safe.examError?'Exam availability could not be loaded. Open My Exams to refresh.':'Checking exam availability…'}</p>:<p className="s360-muted">Completed results are shown above. Individual pending exam attempts are available to the signed-in student; no unverified counts are displayed here.</p>}
    <div className="s360-info"><BookOpen size={17}/> Assignment tracking is not connected to the online portal yet. No assignment totals are shown.</div>
  </Panel>
  <p className="s360-muted">Read-only, latest 200 authorized attendance and result records for this student. Historical scores are not predictions. No biometric data, private contact information or model inputs are included.</p>
 </div>;
}
