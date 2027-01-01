import React,{useEffect,useMemo,useState} from 'react';
import {BrainCircuit,BookOpen,BarChart3,AlertTriangle} from 'lucide-react';
import {buildStudentAttendanceReport} from './attendance-report';
import {canSeeStudent} from './data';
import './step10-ai.css';

const EMPTY={study_hours_per_day:'',attendance_percent:'',previous_marks_percent:'',assignment_completion_percent:''};
const FIELDS=[
 ['study_hours_per_day','Study hours per day',12,.5],
 ['attendance_percent','Attendance (%)',100,1],
 ['previous_marks_percent','Previous test marks (%)',100,1],
 ['assignment_completion_percent','Assignments completed (%)',100,1],
];
const scoreOf=r=>r?.pass_probability_demo_percent;
const warning='Synthetic-data demonstration only. Model scores are not predicted marks, real pass probabilities, or validated student outcomes. Never use them for grading, ranking, discipline or official decisions.';

export default function MLPrediction({current,students=[],attendance=[],results=[],change}){
 const role=current?.role;
 const staff=['admin','teacher'].includes(role);
 const canRun=staff||role==='student';
 const visible=useMemo(()=>students.filter(s=>s.role==='student'&&canSeeStudent(current,s)),[students,current]);
 const [chosen,setChosen]=useState(visible[0]?.id||'');
 const selected=visible.find(s=>s.id===chosen);
 const report=useMemo(()=>buildStudentAttendanceReport(attendance,chosen),[attendance,chosen]);
 const prior=useMemo(()=>results.filter(r=>r.studentId===chosen&&r.percentage!==null&&r.percentage!==''&&Number.isFinite(Number(r.percentage))&&Number(r.percentage)>=0&&Number(r.percentage)<=100),[results,chosen]);
 const avg=prior.length?Math.round(prior.reduce((a,r)=>a+Number(r.percentage),0)/prior.length):null;
 const [form,setForm]=useState({...EMPTY});
 const [result,setResult]=useState(null);
 const [baseline,setBaseline]=useState(null);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');



 useEffect(()=>{if(!selected)setChosen(visible[0]?.id||'');},[visible,selected]);
 useEffect(()=>{
   setForm({...EMPTY});setResult(null);setBaseline(null);setError('');
 },[chosen]);

 function edit(key,value){setForm(old=>({...old,[key]:value}));setResult(null);setError('');}
 function fill(){
   setForm(old=>({...old,attendance_percent:report.percentage===null?'':String(report.percentage),previous_marks_percent:avg===null?'':String(avg)}));setResult(null);
 }
 async function run(e){
   e.preventDefault();if(!canRun||!selected||loading)return;
   setError('');setResult(null);
   if(FIELDS.some(([k,,,])=>String(form[k]??'').trim()==='')){setError('Enter all four inputs. Use fictional values for an educational simulation.');return;}
   const payload=Object.fromEntries(FIELDS.map(([k])=>[k,Number(form[k])]));
   if(FIELDS.some(([k,,max])=>!Number.isFinite(payload[k])||payload[k]<0||payload[k]>max)){setError('Check numeric ranges.');return;}
   setLoading(true);
   try{
     const res=await fetch('/api/ml/predict',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
     const r=await res.json();
     if(!res.ok)throw Error(typeof r.detail==='string'?r.detail:'ML backend unavailable.');
     if(r.is_real_world_prediction!==false||!Number.isFinite(scoreOf(r))||scoreOf(r)<0||scoreOf(r)>100)throw Error('Unexpected model response.');
     setResult({data:r,input:payload,studentId:chosen});
   }catch(e){setError(e.message||'Check Python backend on port 8000.');}
   finally{setLoading(false);}
 }
 if(!['admin','teacher','student','parent'].includes(role))return <p>Access unavailable.</p>;
 if(!visible.length)return <section className="panel"><h2>ML Prediction</h2><p>No accessible student records.</p></section>;
 const currentResult=result?.studentId===chosen?result:null;
 const currentBase=baseline?.studentId===chosen?baseline:null;
 const delta=currentResult&&currentBase?Math.round((scoreOf(currentResult.data)-scoreOf(currentBase.data))*10)/10:null;
 return <div className="step10-ai">
  <section className="panel">
   <div className="step10-header"><BrainCircuit size={26}/><div><h2>ML Prediction</h2><p className="muted small">{role==='parent'?'Read-only academic summary':'Random Forest Classifier | Educational simulation'}</p></div></div>
   <label className="step10-label">{role==='student'?'My record':'Choose accessible student'}
    <select value={chosen} disabled={loading||role==='student'} onChange={e=>setChosen(e.target.value)}>{visible.map(s=><option key={s.id} value={s.id}>{s.name} - {s.className}</option>)}</select>
   </label>
   <div className="step10-form">
    <div><p className="muted small">Recorded attendance</p><h2>{report.percentage===null?'Not recorded':report.percentage+'%'}</h2><p>{report.recordedDays} recorded day(s)</p></div>
    <div><p className="muted small">Average recorded test marks</p><h2>{avg===null?'Not recorded':avg+'%'}</h2><p>{prior.length} recorded test(s)</p></div>
   </div>
   <p className="muted small">Local demo access only; browser storage is not secure production authorization.</p>
  </section>
  {canRun&&selected&&<section className="panel">
   <h2>What-If ML Simulator</h2>
   <p className="callout">{warning} Use fictional values; this calculator does not write attendance or grades.</p>
   <form onSubmit={run}>
    <div className="button-row"><button type="button" className="btn secondary" disabled={loading} onClick={fill}>Use Recorded Demo Values</button><button type="button" className="mini-btn" disabled={loading} onClick={()=>{setForm({...EMPTY});setResult(null);setBaseline(null);setError('');}}>Clear Inputs</button></div>
    <div className="step10-form">{FIELDS.map(([k,label,max,step])=><label key={k} className="step10-label">{label}<input type="number" min="0" max={max} step={step} value={form[k]} disabled={loading} required onChange={e=>edit(k,e.target.value)}/></label>)}</div>
    <button className="btn" type="submit" disabled={loading}><BrainCircuit size={16}/>{loading?'Model calculating...':'Run ML Demo'}</button>
   </form>
   {error&&<p className="step10-error" role="alert">{error}</p>}
   {currentBase&&<p className="callout">Saved comparison baseline: {scoreOf(currentBase.data)}% synthetic score. Change one or more inputs and run again. <button type="button" className="mini-btn" onClick={()=>setBaseline(null)}>Clear Baseline</button></p>}
  </section>}
  {canRun&&currentResult&&<section className="panel">
   <div className="step10-header"><BarChart3 size={24}/><h2>Simulation Result</h2></div>
   <div className="step10-prob"><strong>{scoreOf(currentResult.data)}%</strong><span>Synthetic classifier positive-label score (not future marks)</span></div>
   <div className="step10-meter"><span style={{width:scoreOf(currentResult.data)+'%'}}/></div>
   {delta!==null&&<p className="callout">Baseline: {scoreOf(currentBase.data)}% | New: {scoreOf(currentResult.data)}% | Difference: {delta>0?'+':''}{delta} percentage points. This does not establish a real-world effect.</p>}
   <button className="btn secondary" type="button" onClick={()=>setBaseline(currentResult)}>Set as Comparison Baseline</button>
   <div className="step10-obs"><BookOpen size={17}/><div><strong>Input observations (not causal explanations)</strong><ul>{(Array.isArray(currentResult.data.observations)?currentResult.data.observations:[]).map((v,i)=><li key={i}>{v}</li>)}</ul></div></div>
   <p className="step10-warning"><AlertTriangle size={16}/>{warning}</p>
  </section>}
  
 </div>;
}
