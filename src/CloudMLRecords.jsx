import React,{useState,useMemo} from 'react';
import {BookOpen,BarChart3} from 'lucide-react';
import {accessibleMLStudents,recordedMLStats} from './ml-recorded-stats.mjs';
const display=n=>n===null?'Not recorded':n+'%';
// Display actual authorized historical statistics in an isolated read-only panel.
// The fictional simulator below receives no model inputs from this component.
export default function CloudMLRecords({data,profile,limit=200}){
 const [chosen,setChosen]=useState('');
 const students=useMemo(()=>accessibleMLStudents(data,profile),[data,profile]);
 const selected=students.some(s=>s.student_id===chosen)?chosen:students[0]?.student_id||'';
 const summary=useMemo(()=>recordedMLStats(data,profile,selected),[data,profile,selected]);
 if(!['admin','teacher','student','parent'].includes(profile?.role))return null;
 return <section className="panel step10-ai">
  <header className="step10-header"><BookOpen size={24}/><div><h2>Recorded student statistics</h2><p className="muted small">Attendance and completed exams · Online records only</p></div></header>
  {students.length>0&&<label className="step10-label">{profile.role==='student'?'Your record':profile.role==='parent'?'Choose linked child':'Choose accessible student'}<select value={selected} disabled={profile.role==='student'||students.length===1} onChange={e=>setChosen(e.target.value)}>
    {students.map(s=><option key={s.student_id} value={s.student_id}>{s.student_name||'Student'} · {s.class_code||'Unassigned'}</option>)}
  </select></label>}
  {summary?<div className="two-col" style={{marginTop:20,gap:16}}>
   <div style={{padding:'12px 0'}}><p className="muted small">Recorded attendance</p><h3>{display(summary.attendanceRate)}</h3><p>{summary.days} recorded day(s)</p></div>
   <div style={{padding:'12px 0'}}><p className="muted small">Average recorded test marks</p><h3>{display(summary.averageMarks)}</h3><p>{summary.tests} recorded test(s)</p></div>
  </div>:<p className="muted">No authorized student record available.</p>}
  <p className="muted small">Present and late count as attended. Unrecorded days aren't counted as absent. Uses latest {limit} authorized records. These historical statistics are not predictions and are never copied into the fictional ML simulator below.</p>
 </section>;
}
