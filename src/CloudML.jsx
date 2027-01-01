/** Original NEXUS ML design adapted to fictional what-if browser simulation. */
import React,{useEffect,useRef,useState} from 'react';
import {BrainCircuit,BookOpen,BarChart3,AlertTriangle} from 'lucide-react';
import {FIELDS,verifyForest,simulate} from './ml-forest.js';
import './step10-ai.css';
const EMPTY=Object.fromEntries(FIELDS.map(([k])=>[k,'']));
const warning='Synthetic-data model preview only. Scores are not predicted marks, real pass probabilities or validated student outcomes. Never use them for grading, ranking, discipline or official decisions.';
export default function CloudML(){
 const [form,setForm]=useState({...EMPTY}),[result,setResult]=useState(null),[baseline,setBaseline]=useState(null),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const [consent,setConsent]=useState(false),[status,setStatus]=useState('Not loaded');
 const model=useRef(null),request=useRef(null),alive=useRef(true),lock=useRef(false);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current?.abort();model.current=null}},[]);
 function edit(key,value){setForm(old=>({...old,[key]:value}));setResult(null);setError('')}
 function clear(){setForm({...EMPTY});setResult(null);setBaseline(null);setError('')}
 function fill(){setForm(Object.fromEntries(FIELDS.map(([k],i)=>[k,String([3,80,65,85][i])])));setResult(null);setError('')}
 async function run(e){
  e.preventDefault();if(lock.current||!consent)return;
  setError('');setResult(null);
  if(FIELDS.some(([k])=>!String(form[k]).trim())){setError('Enter four fictional values.');return}
  const values=FIELDS.map(([k])=>Number(form[k]));
  if(values.some((v,i)=>!Number.isFinite(v)||v<0||v>FIELDS[i][2])){setError('Check numeric ranges.');return}
  lock.current=true;setLoading(true);const ctrl=request.current=new AbortController();
  try{
   if(!model.current){
    setStatus('Loading original exported forest…');
    const r=await fetch(import.meta.env.BASE_URL+'nexus-ml-demo.json',{signal:ctrl.signal,credentials:'omit',cache:'no-store',redirect:'error'});
    if(!r.ok)throw Error('ML model asset unavailable.');
    model.current=verifyForest(await r.json());
   }
   if(!alive.current||ctrl.signal.aborted)return;
   setStatus('Original 120-tree Random Forest · browser CPU');
   const start=performance.now(),r=simulate(model.current,values);
   setResult({...r,ms:(performance.now()-start).toFixed(2),input:values});
  }catch(err){if(alive.current&&!ctrl.signal.aborted){setError(err.message);setStatus('Model unavailable; retry')}}
  finally{lock.current=false;if(alive.current)setLoading(false)}
 }
 const delta=result&&baseline?Math.round((result.score-baseline.score)*10)/10:null;
 return <div className="step10-ai">
  <section className="panel">
   <div className="step10-header"><BrainCircuit size={26}/><div><h2>ML Prediction</h2><p className="muted small">Random Forest Classifier | Educational simulation</p></div></div>
   <p className="callout">{warning}</p>
   <p className="muted small">{status}. No student account selection, no real records, no cloud writes.</p>
  </section>
  <section className="panel">
   <h2>What-If ML Simulator</h2>
   <label className="step10-consent"><input type="checkbox" checked={consent} disabled={loading} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked)clear()}}/> I am using fictional educational inputs only.</label>
   <form onSubmit={run}>
    <div className="button-row"><button type="button" className="btn secondary" disabled={loading||!consent} onClick={fill}>Use Fictional Values</button><button type="button" className="mini-btn" disabled={loading} onClick={clear}>Clear Inputs</button></div>
    <div className="step10-form">{FIELDS.map(([k,label,max,step])=><label key={k} className="step10-label">{label}<input type="number" min="0" max={max} step={step} value={form[k]} disabled={loading||!consent} required onChange={e=>edit(k,e.target.value)}/></label>)}</div>
    <button className="btn" type="submit" disabled={loading||!consent}><BrainCircuit size={16}/>{loading?'Model calculating…':'Run ML Model'}</button>
   </form>
   {error&&<p className="step10-error" role="alert">{error}</p>}
   {baseline&&<p className="callout">Saved fictional baseline: {baseline.score}% synthetic score. <button type="button" className="mini-btn" onClick={()=>setBaseline(null)}>Clear Baseline</button></p>}
  </section>
  {result&&<section className="panel">
   <div className="step10-header"><BarChart3 size={24}/><h2>Simulation Result</h2></div>
   <div className="step10-prob"><strong>{result.score}%</strong><span>Synthetic classifier positive-label score (not future marks)</span></div>
   <div className="step10-meter"><span style={{width:result.score+'%'}}/></div>
   <p className="muted small">Browser inference: {result.ms} ms</p>
   {delta!==null&&<p className="callout">Baseline: {baseline.score}% | New: {result.score}% | Difference: {delta>0?'+':''}{delta} percentage points. Not a demonstrated real-world effect.</p>}
   <button className="btn secondary" type="button" onClick={()=>setBaseline(result)}>Set as Comparison Baseline</button>
   <div className="step10-obs"><BookOpen size={17}/><div><strong>Input observations (not causal explanations)</strong><ul>{result.observations.map((v,i)=><li key={i}>{v}</li>)}</ul></div></div>
   <p className="step10-warning"><AlertTriangle size={16}/>{warning}</p>
  </section>}
 </div>;
}
