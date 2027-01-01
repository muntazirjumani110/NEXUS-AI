import React,{useEffect,useRef,useState} from 'react';
import {studentExams,startExam,saveAnswer,submitExam} from './cloud-exams.js';
const names={available:'Available',in_progress:'In progress',expired:'Time expired',completed:'Completed'};
function format(seconds){return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
export default function CloudStudentExams({session,onCompleted}){
 const [list,setList]=useState(null),[active,setActive]=useState(null),[result,setResult]=useState(null),[busy,setBusy]=useState(false),[remaining,setRemaining]=useState(0),[message,setMessage]=useState('');
 const live=useRef(false),lock=useRef(false),expiryTriggered=useRef(false),deadline=useRef(0);
 async function run(fn){
  if(lock.current||!live.current)return;
  lock.current=true;setBusy(true);setMessage('');
  try{await fn();}catch(e){if(live.current)setMessage(e.message||'Exam request failed.');}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 async function load(){const rows=await studentExams(session);if(live.current)setList(rows);}
 useEffect(()=>{live.current=true;void run(load);return()=>{live.current=false;};},[session]);
 async function finish(id){
  const r=await submitExam(session,id);
  if(!live.current)return;
  expiryTriggered.current=true;setActive(null);setResult(r);onCompleted?.();
  // The result is already committed. Refresh the list independently.
  try{await load();}catch{if(live.current)setMessage('Result saved. Refresh the exam list to update its status.');}
 }
 function open(row){
  if(row.attempt_status==='available'&&!window.confirm('Start this timed exam? The server timer continues even if you leave or reload.'))return;
  void run(async()=>{
   setResult(null);
   const a=await startExam(session,row.exam_id);
   if(!live.current)return;
   if(a.status==='completed'){await load();setMessage('Already completed. Open Results for your score.');return;}
   if(a.status==='expired'){await finish(a.attempt_id);return;}
   // Estimate the server deadline on a monotonic browser clock. Server remains authoritative.
   deadline.current=performance.now()+Math.max(0,Date.parse(a.deadline_at)-Date.parse(a.server_now));
   setRemaining(Math.max(0,Math.ceil((deadline.current-performance.now())/1000)));
   expiryTriggered.current=false;setActive(a);
  });
 }
 function send(q,option){
  if(!active||remaining<=0)return;
  const a=active;
  void run(async()=>{
   const r=await saveAnswer(session,a.attempt_id,q.question_id,option);
   if(!live.current)return;
   if(r.status!=='saved'){expiryTriggered.current=true;setRemaining(0);await finish(a.attempt_id);return;}
   setActive(old=>old&&old.attempt_id===a.attempt_id?{...old,questions:old.questions.map(x=>x.question_id===q.question_id?{...x,selected_option:r.selected_option}:x)}:old);
  });
 }
 useEffect(()=>{
  if(!active)return;
  const attempt=active.attempt_id;
  function tick(){
   const seconds=Math.max(0,Math.ceil((deadline.current-performance.now())/1000));
   setRemaining(seconds);
   if(seconds===0&&!lock.current&&!expiryTriggered.current){
    expiryTriggered.current=true;void run(()=>finish(attempt));
   }
  }
  tick();const interval=setInterval(tick,250);
  return()=>clearInterval(interval);
 },[active?.attempt_id,session]);
 if(active)return <section className="panel">
  <header className="panel-head"><h2>{active.title}</h2><strong role="timer" aria-label="Time remaining">{format(remaining)}</strong></header>
  <p className="callout">Your answers are saved online after each confirmed selection. Time continues if you leave. {remaining===0?'Time expired. Submit saved answers to finish.':'Do not close the page during a save.'}</p>
  <p className="muted">{active.questions.filter(q=>q.selected_option!==null).length} / {active.questions.length} answered</p>
  {active.questions.map((q,i)=><fieldset key={q.question_id} className="question" disabled={busy||remaining===0} style={{border:'1px solid #dce2e9',borderRadius:10,padding:16,margin:'12px 0'}}>
    <legend style={{fontWeight:600}}>{i+1}. {q.question_text}</legend>
    {q.options.map((o,j)=><label key={j} style={{display:'flex',alignItems:'center',gap:8,padding:'7px 0'}}>
     <input type="radio" name={'question-'+q.question_id} style={{width:'auto',margin:0}} checked={q.selected_option===j} onChange={()=>send(q,j)}/>{o}
    </label>)}
    <button className="mini-btn" type="button" disabled={q.selected_option===null||busy||remaining===0} onClick={()=>send(q,null)}>Clear answer</button>
  </fieldset>)}
  {message&&<p role="alert" className="callout">{message}</p>}
  <div className="button-row">
   <button className="btn" disabled={busy} onClick={()=>{if(remaining===0||window.confirm('Submit your saved answers? You cannot change them afterward.')){expiryTriggered.current=remaining===0;void run(()=>finish(active.attempt_id));}}}>{busy?'Working…':remaining===0?'Finalize saved answers':'Submit exam'}</button>
   <button className="mini-btn" disabled={busy} onClick={()=>{if(window.confirm('Leave this exam? The timer continues and your saved answers are retained.')){setActive(null);void run(load);}}}>Back to exams</button>
  </div>
 </section>;
 return <>
 {result&&<section className="panel"><header className="panel-head"><h2>Exam submitted</h2></header><div className="metrics"><div className="metric"><strong>{result.correct_count}/{result.total_count}</strong><span>Score</span></div><div className="metric"><strong>{result.percentage}%</strong><span>Percentage</span></div><div className="metric"><strong>{result.passed?'PASS':'FAIL'}</strong><span>Result</span></div></div><p className="muted">Your result is saved online.</p></section>}
 <section className="panel"><header className="panel-head"><h2>My online exams</h2><button className="mini-btn" disabled={busy} onClick={()=>void run(load)}>Refresh exams</button></header>
  {message&&<p role="alert" className="callout">{message}</p>}
  {!list?<p className="muted">{busy?'Loading exams…':'Exam list unavailable. Refresh to retry.'}</p>:<><div className="table-wrap"><table><thead><tr><th>Exam</th><th>Questions</th><th>Minutes</th><th>Passing</th><th>Status</th><th>Action</th></tr></thead><tbody>{list.map(row=><tr key={row.exam_id}><td>{row.title}</td><td>{row.question_count}</td><td>{row.duration_minutes}</td><td>{row.passing_percentage}%</td><td>{names[row.attempt_status]||row.attempt_status}</td><td>{row.attempt_status==='completed'?<span className="muted">See Results</span>:<button className="btn" disabled={busy} onClick={()=>open(row)}>{row.attempt_status==='available'?'Start exam':row.attempt_status==='expired'?'Finalize':'Resume'}</button>}</td></tr>)}</tbody></table></div>{!list.length&&<p className="muted">No published exams available for your class.</p>}</>}
 </section>
 </>;
}
