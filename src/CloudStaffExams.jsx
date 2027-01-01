import React,{useEffect,useRef,useState} from 'react';
import {STAGING_QUIZ_ORIGIN} from './nexus-quiz-config.js';
import {staffExams,examClasses,staffDetail,saveDraft,transitionExam,generateQuiz,generateLinkedQuiz,LEVELS} from './cloud-exams.js';
const empty=(classCode='')=>({exam_id:null,title:'',class_code:classCode,duration_minutes:10,passing_percentage:50,questions:[]});
const textAreaStyle={display:'block',width:'100%',boxSizing:'border-box',minHeight:88,padding:'12px 14px',border:'1px solid #dce4eb',borderRadius:9,font:'inherit',lineHeight:1.5,color:'#14243a',background:'#fff',resize:'vertical'};
const initAI={topic:'',level:'Intermediate',difficulty:'Medium',count:5,language:'English',notes:'',endpoint:'',key:''};
function Select({value,onChange,options,disabled=false}){return <select value={value} onChange={e=>onChange(e.target.value)} disabled={disabled} required>{options.map(o=><option key={o} value={o}>{o||'Select class'}</option>)}</select>;}
export default function CloudStaffExams({session,profile,roster}){
 const [list,setList]=useState(null),[classes,setClasses]=useState([]),[draft,setDraft]=useState(null),[config,setConfig]=useState(initAI),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false),[reviewed,setReviewed]=useState(false);
 const linked=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';
 const stablePreview=location.origin===STAGING_QUIZ_ORIGIN;
 const live=useRef(false),lock=useRef(false);
 async function run(fn){
  if(lock.current||!live.current)return;
  lock.current=true;setBusy(true);setMessage('');setError(false);
  try{await fn();}catch(e){if(live.current){setMessage(e.message||'Exam request failed.');setError(true);}}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 async function load(){
  const [rows,cl]=await Promise.all([staffExams(session),examClasses(session)]);
  if(!live.current)return;
  setList(rows);
  // Teachers with an existing roster or exam see their assigned class only.
  // If neither exists, Supabase still enforces the assigned class on every write.
  const all=cl.map(x=>x.class_code),known=[...new Set([...roster.map(x=>x.class_code),...rows.map(x=>x.class_code)].filter(Boolean))];
  const allowed=profile.role==='teacher'&&known.length?all.filter(x=>known.includes(x)):all;
  setClasses(allowed);
  setDraft(old=>old||empty(allowed.length===1?allowed[0]:''));
 }
 useEffect(()=>{live.current=true;void run(load);return()=>{live.current=false;};},[session]);
 function updateDraft(k,v){setDraft(d=>({...d,[k]:v}));setReviewed(false);}
 function updateAI(k,v){setConfig(c=>({...c,[k]:v}));}
 function changeQuestion(i,key,value){
  setDraft(d=>({...d,questions:d.questions.map((q,j)=>j===i?{...q,[key]:value}:q)}));setReviewed(false);
 }
 function newQuiz(){
  if(draft?.questions.length&&!window.confirm('Discard the current unsaved editor changes?'))return;
  setDraft(empty(classes.length===1?classes[0]:''));setReviewed(false);setMessage('');
 }
 function generate(e){
  e.preventDefault();if(!draft||!classes.includes(draft.class_code))return;
  if(draft.questions.length&&!window.confirm('Replace the current editor questions with a new AI-generated quiz? This does not change the saved database draft.'))return;
  const settings={...config,class_code:draft.class_code};
  const metadata={class_code:draft.class_code,duration_minutes:draft.duration_minutes,passing_percentage:draft.passing_percentage};
  // Keep the key only in the immediate request closure; never store it.
  setConfig(c=>({...c,key:''}));
  void run(async()=>{
   const quiz=linked?await generateLinkedQuiz(session,settings):await generateQuiz(settings);
   if(!live.current)return;
   setDraft({...empty(metadata.class_code),...metadata,...quiz});setReviewed(false);
   setMessage(quiz.questions.length+' AI questions generated. Review each question and correct answer, then save as draft.');
  });
 }
 async function refreshAfter(notice){
  try{await load();if(live.current)setMessage(notice);}
  catch{if(live.current)setMessage(notice+' Refresh the list to update its status.');}
 }
 function edit(row){
  if(draft?.questions.length&&!window.confirm('Open this draft and discard unsaved editor changes?'))return;
  void run(async()=>{const d=await staffDetail(session,row.exam_id);if(live.current){setDraft(d);setReviewed(false);}});
 }
 function save(e){
  e.preventDefault();if(!draft||!reviewed||!classes.includes(draft.class_code))return;
  const d=draft;
  void run(async()=>{
   const r=await saveDraft(session,d);
   if(!live.current)return;
   setDraft({...d,exam_id:r.exam_id,status:'draft'});setReviewed(false);
   await refreshAfter('Draft saved online. Publish from the exam list when ready.');
  });
 }
 function transition(row,status){
  if(!window.confirm(status==='published'?'Publish this saved draft? Students can take it and questions will become immutable. Confirm that all saved answers are correct.':'Archive this exam? New attempts will be blocked; existing results and started attempts are preserved.'))return;
  void run(async()=>{
   await transitionExam(session,row.exam_id,status);
   if(!live.current)return;
   if(draft?.exam_id===row.exam_id){setDraft(empty(classes.length===1?classes[0]:''));setReviewed(false);}
   await refreshAfter(status==='published'?'Exam published online.':'Exam archived. Results preserved.');
  });
 }
 return <>
 <section className="panel">
  <header className="panel-head"><h2>AI Quiz Maker</h2><button className="mini-btn" disabled={busy||!draft} onClick={newQuiz}>New quiz</button></header>
  <p className="callout">{linked?(stablePreview?"AI connected securely through your NEXUS staff login. No URL or key needed.":"Open the stable staging preview to use the connected AI Quiz Maker."):"Use your existing NEXUS Cloudflare AI Worker."} Generate MCQs from a topic, review every answer, save a draft and publish. Do not include real student information in prompts.</p>
  {!draft?<p>{busy?'Loading class options…':'Class options unavailable. Refresh below.'}</p>:<form onSubmit={generate}>
   <div className="form-grid">
    <label>Class / section<Select value={draft.class_code} onChange={v=>updateDraft('class_code',v)} options={['',...classes]} disabled={busy||classes.length===1}/></label>
    <label>Topic<input required minLength={3} maxLength={120} value={config.topic} onChange={e=>updateAI('topic',e.target.value)} disabled={busy} placeholder="Python loops"/></label>
    <label>Student level<Select value={config.level} onChange={v=>updateAI('level',v)} options={LEVELS} disabled={busy}/></label>
    <label>Difficulty<Select value={config.difficulty} onChange={v=>updateAI('difficulty',v)} options={['Easy','Medium','Hard']} disabled={busy}/></label>
    <label>MCQs (2–15)<input required type="number" min={2} max={15} value={config.count} onChange={e=>updateAI('count',e.target.value)} disabled={busy}/></label>
    <label>Language<Select value={config.language} onChange={v=>updateAI('language',v)} options={['English','Urdu','Hindi']} disabled={busy}/></label>
    {!linked&&<><label>Cloudflare Worker URL<input type="url" required placeholder="https://your-worker.workers.dev" value={config.endpoint} onChange={e=>updateAI('endpoint',e.target.value)} disabled={busy}/></label>
    <label>Private AI access key<input type="password" autoComplete="off" required value={config.key} onChange={e=>updateAI('key',e.target.value)} disabled={busy}/></label></>}
   </div>
   <label style={{display:"grid",gap:6,margin:"14px 0"}}>Optional syllabus context<textarea style={textAreaStyle} rows={3} maxLength={1500} value={config.notes} onChange={e=>updateAI('notes',e.target.value)} disabled={busy}/></label>
   {linked&&!stablePreview&&<p><a href={STAGING_QUIZ_ORIGIN}>Open stable staging preview</a></p>}
   <button className="btn" disabled={busy||!draft.class_code||(linked&&!stablePreview)}>{busy?'Working…':'Generate AI questions'}</button>
  </form>}
  {message&&<p role={error?'alert':'status'} className="callout">{message}</p>}
 </section>
 {draft&&draft.questions.length>0&&<section className="panel"><header className="panel-head"><h2>{draft.exam_id?'Review saved draft':'Review generated quiz'}</h2></header>
  <form onSubmit={save}>
   <div className="form-grid">
    <label>Exam title<input value={draft.title} maxLength={300} required onChange={e=>updateDraft('title',e.target.value)} disabled={busy}/></label>
    <label>Class / section<Select value={draft.class_code} onChange={v=>updateDraft('class_code',v)} options={['',...classes]} disabled={busy||classes.length===1}/></label>
    <label>Duration (minutes)<input type="number" min={1} max={180} required value={draft.duration_minutes} onChange={e=>updateDraft('duration_minutes',e.target.value)} disabled={busy}/></label>
    <label>Passing percentage<input type="number" min={0} max={100} required value={draft.passing_percentage} onChange={e=>updateDraft('passing_percentage',e.target.value)} disabled={busy}/></label>
   </div>
   {draft.questions.map((q,i)=><div className="question" key={i} style={{border:'1px solid #dce2e9',borderRadius:10,padding:16,margin:'12px 0'}}>
    <div className="question-editor-top"><h3>Question {i+1}</h3><button type="button" className="mini-btn" disabled={busy||draft.questions.length===1} onClick={()=>updateDraft('questions',draft.questions.filter((_,j)=>i!==j))}>Remove</button></div>
    <textarea style={textAreaStyle} aria-label={'Question '+(i+1)} rows={3} required maxLength={1000} value={q.question_text} onChange={e=>changeQuestion(i,'question_text',e.target.value)} disabled={busy}/>
    {q.options.map((opt,j)=><div key={j} className="answer-row" style={{display:'flex',alignItems:'center',gap:10,margin:'8px 0'}}>
     <label style={{display:'flex',alignItems:'center',gap:6,whiteSpace:'nowrap'}}><input style={{width:'auto',margin:0}} type="radio" name={'key-'+i} checked={q.correct_option===j} onChange={()=>changeQuestion(i,'correct_option',j)} disabled={busy}/> Correct</label>
     <input required maxLength={500} aria-label={'Option '+(j+1)} value={opt} onChange={e=>changeQuestion(i,'options',q.options.map((o,k)=>k===j?e.target.value:o))} disabled={busy}/>
    </div>)}
   </div>)}
   <label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" style={{width:'auto',margin:0}} checked={reviewed} onChange={e=>setReviewed(e.target.checked)} disabled={busy}/> I reviewed all questions and correct answers.</label>
   <button className="btn" disabled={busy||!reviewed}>Save as draft</button>
  </form>
 </section>}
 <section className="panel"><header className="panel-head"><h2>Online exam management</h2><button className="mini-btn" disabled={busy} onClick={()=>void run(load)}>Refresh exams</button></header>
 {!list?<p>{busy?'Loading exams…':'List unavailable. Refresh to retry.'}</p>:<><div className="table-wrap"><table><thead><tr><th>Exam</th><th>Class</th><th>Questions</th><th>Minutes</th><th>Status</th><th>Actions</th></tr></thead><tbody>{list.map(row=><tr key={row.exam_id}><td>{row.title}</td><td>{row.class_code}</td><td>{row.question_count}</td><td>{row.duration_minutes}</td><td><span className="badge">{row.status}</span></td><td>
 {row.status==='draft'&&<><button className="mini-btn" disabled={busy} onClick={()=>edit(row)}>Edit</button>{' '}<button className="btn" disabled={busy} onClick={()=>transition(row,'published')}>Publish</button>{' '}</>}
 {row.status!=='archived'&&<button className="mini-btn" disabled={busy} onClick={()=>transition(row,'archived')}>Archive</button>}
 </td></tr>)}</tbody></table></div>{!list.length&&<p>No online exams yet.</p>}</>}
 </section>
 </>;
}
