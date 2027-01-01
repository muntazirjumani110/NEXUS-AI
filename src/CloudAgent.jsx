import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Bot,BrainCircuit,BarChart3,School,Database,FileUp,Download,ShieldCheck,CheckCircle2,Sparkles,ArrowRight,Trash2} from 'lucide-react';
import {askStudio} from './cloud-studio.js';
import {schoolReport,planSchool,schoolAnswer,parseCSV,checkDataset,cleanDataset,explore,analyzeColumn,correlate,forecast,trainModels,safeCSV,sampleCSV} from './nexus-agent-core.mjs';
import './nexus-agent.css';
const fmt=(v,suffix='')=>v===null||v===undefined?'—':v+suffix;
const roleScope={admin:'Authorized school records',teacher:'Assigned class records',student:'Your own records',parent:'Your linked children'};
const topics={attendance:'How do school staff interpret recorded attendance without treating unrecorded days as absent?',results:'How should a school interpret exam averages and support learning without ranking individual students?',overview:'Explain practical ways to review aggregate school attendance and exam results, without making decisions about individual students.',explore:'Explain exploratory data analysis, missing values, duplicates, distributions and correlation for an anonymous business dataset.',forecast:'Explain linear trend forecasting, ordered observations, MAE and forecast limitations.',classification:'Explain train/test separation, majority baseline, nearest centroid, accuracy, macro F1, and confusion matrices using fictional product categories.',regression:'Explain mean baseline, ridge linear regression, MAE, RMSE, and R squared using fictional sales data.'};
const defaultQuestion={admin:'Show school overview',teacher:'Show class attendance',student:'Show my exam results',parent:'Show linked children progress'};
function save(name,content,type='text/plain;charset=utf-8'){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function Metric({label,value}){return <div className="na-metric"><span>{label}</span><strong>{value}</strong></div>}
function Steps({steps}){return <div className="na-steps" aria-label="Agent activity">{steps.map((s,i)=><div key={i}><CheckCircle2 size={16}/><span>{s}</span></div>)}</div>}
function Chart({rows,label='Distribution'}){const max=Math.max(1,...rows.map(r=>r.count));return <div className="na-chart"><h3>{label}</h3><div className="na-bars">{rows.map((r,i)=><div className="na-bar" key={i}><strong>{r.count}</strong><span style={{height:Math.max(2,r.count/max*105)+'px'}}/><small title={String(r.label)}>{r.label}</small></div>)}</div></div>}
export default function CloudAgent({data,profile,session,limit,onGo}){
 const [mode,setMode]=useState('school'),[classCode,setClassCode]=useState(''),[question,setQuestion]=useState(defaultQuestion[profile.role]||'Show overview'),[schoolTool,setSchoolTool]=useState('overview');
 const [notice,setNotice]=useState(''),[dataset,setDataset]=useState(null),[consent,setConsent]=useState(false),[dedupe,setDedupe]=useState(false),[fileName,setFileName]=useState(''),[col,setCol]=useState(0),[other,setOther]=useState(1),[target,setTarget]=useState(0),[kind,setKind]=useState('regression'),[selectedFeatures,setSelectedFeatures]=useState([]),[output,setOutput]=useState(null),[task,setTask]=useState('Analyze data quality and distributions');
 const [guide,setGuide]=useState(''),[guideBusy,setGuideBusy]=useState(false);
 const request=useRef(null),fileVersion=useRef(0),fileInput=useRef(null),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current?.abort();fileVersion.current++;}},[]);
 const classes=useMemo(()=>[...new Set(data.roster.map(r=>r.class_code).filter(Boolean))].sort(),[data.roster]);
 const activeClass=classes.includes(classCode)?classCode:'';
 const school=useMemo(()=>schoolReport(data,activeClass),[data,activeClass]);
 const cleaned=useMemo(()=>dataset?cleanDataset(dataset,dedupe):null,[dataset,dedupe]);
 const eda=useMemo(()=>cleaned?explore(cleaned):null,[cleaned]);
 const distribution=useMemo(()=>{if(!cleaned||!eda?.numeric.includes(col))return null;try{return analyzeColumn(cleaned,col)}catch{return null}},[cleaned,col,eda]);
 const correlation=useMemo(()=>cleaned&&eda?.numeric.includes(col)&&eda?.numeric.includes(other)&&col!==other?correlate(cleaned,col,other):null,[cleaned,eda,col,other]);
 const staff=['admin','teacher'].includes(profile.role);
 function resetData(){
  fileVersion.current++;setDataset(null);setFileName('');setOutput(null);setNotice('');setDedupe(false);setSelectedFeatures([]);if(fileInput.current)fileInput.current.value='';
 }
 function importText(text,name){
  const d=checkDataset(parseCSV(text)),e=explore(d);
  setDataset(d);setFileName(name);setDedupe(false);setOutput(null);setNotice('');
  setCol(e.numeric[0]??0);setOther(e.numeric[1]??0);setTarget(e.numeric.at(-1)??0);setSelectedFeatures(e.numeric.filter(i=>i!==(e.numeric.at(-1)??0)).slice(0,8));
 }
 async function upload(e){
  const f=e.target.files?.[0];if(!f)return;
  const version=++fileVersion.current;
  if(!consent){setNotice('Confirm the dataset is anonymous and non-personal first.');e.target.value='';return}
  try{if(!/\.csv$/i.test(f.name)||f.size>2_000_000)throw Error('Choose a CSV file under 2 MB.');const text=await f.text();if(!alive.current||version!==fileVersion.current)return;importText(text,f.name)}catch(err){if(alive.current&&version===fileVersion.current)setNotice(err.message)}
 }
 function sample(){fileVersion.current++;try{importText(sampleCSV(),'Fictional business sample.csv')}catch(e){setNotice(e.message)}}
 function runSchool(e){e.preventDefault();setSchoolTool(planSchool(question));setNotice('')}
 function exportSchool(){
  save('NEXUS-school-summary.csv',safeCSV([['Metric','Value'],['Scope',roleScope[profile.role]],['Class',activeClass||'Authorized scope'],['Visible students',school.students],['Present',school.present],['Late',school.late],['Absent',school.absent],['Attendance percent',school.attendanceRate],['Exam results',school.results],['Average score percent',school.average],['Loaded row limit',limit]]),'text/csv;charset=utf-8');
 }
 async function askGuide(topic){
  const prompt=topics[topic];if(!prompt||guideBusy||request.current)return;
  const ctrl=new AbortController();request.current=ctrl;setGuideBusy(true);setGuide('');
  try{const answer=await askStudio(session,'',[{role:'user',content:prompt}],'English','Detailed',ctrl.signal);if(alive.current&&!ctrl.signal.aborted)setGuide(answer)}
  catch(e){if(alive.current&&!ctrl.signal.aborted)setGuide('AI guidance unavailable: '+e.message)}
  finally{if(request.current===ctrl){request.current=null;if(alive.current)setGuideBusy(false)}}
 }
 function changeMode(next){setMode(next);setNotice('');setGuide('');request.current?.abort();request.current=null;setGuideBusy(false)}
 function runData(e){
  e.preventDefault();if(!cleaned)return;setNotice('');
  try{
   const q=task.toLowerCase();
   if(/forecast|trend|time series/.test(q)){setOutput({tool:'forecast',result:forecast(cleaned,col)});return}
   if(/train|machine learning|classif|regress|model|predict/.test(q)){
    const requested=/classif/.test(q)?'classification':/regress/.test(q)?'regression':kind;setKind(requested);setOutput({tool:'ml',result:trainModels(cleaned,target,selectedFeatures.filter(i=>i!==target),requested)});return;
   }
   if(/clean|quality|eda|explor|chart|distribution|correlat|anomal|summary|analy|report/.test(q)){setOutput({tool:'eda',result:null});return}
   setNotice('Choose data quality, correlation/distribution, model training or forecast.');
  }catch(err){setOutput(null);setNotice(err.message)}
 }
 function changeTarget(index){setTarget(index);setSelectedFeatures(old=>old.filter(i=>i!==index));setOutput(null)}
 const activeTopic=mode==='school'?(topics[schoolTool]?schoolTool:'overview'):output?.tool==='forecast'?'forecast':output?.tool==='ml'?output.result.kind:'explore';
 const allow=['admin','teacher','student','parent'].includes(profile.role)&&profile.status==='active';
 if(!allow)return <p>Approved online account required.</p>;
 return <section className="na-shell">
  <div className="na-hero"><div className="na-emblem"><Bot size={30}/></div><div><div className="na-kicker">NEXUS INTELLIGENCE WORKSPACE</div><h2>AI Agent</h2><p>Smart School + Data Scientist. One secure workspace for all four roles.</p></div><div className="na-live"><span/> ONLINE · {profile.role.toUpperCase()}</div></div>
  <div className="na-tabs" role="group" aria-label="Agent workspace"><button className={mode==='school'?'selected':''} onClick={()=>changeMode('school')}><School size={19}/> Smart School Agent</button><button className={mode==='data'?'selected':''} onClick={()=>changeMode('data')}><Database size={19}/> Data Scientist Agent</button></div>
  <div className="na-scope"><ShieldCheck size={18}/><span>{mode==='school'?roleScope[profile.role]+' · Supabase access rules · Read-only, no record edits.':'Browser-only analysis · No raw files sent to AI or stored online.'}</span></div>
  {mode==='school'?<>
   <div className="na-metrics"><Metric label="Authorized students" value={school.students}/><Metric label="Recorded attendance" value={fmt(school.attendanceRate,'%')}/><Metric label="Exam average" value={fmt(school.average,'%')}/><Metric label="Results loaded" value={school.results}/></div>
   <div className="na-columns"><div className="na-card"><h3><Bot size={20}/> Ask your school agent</h3><p>Ask about recorded attendance, scores or current progress.</p>
    {staff&&<label>Class scope<select value={activeClass} onChange={e=>{setClassCode(e.target.value);setSchoolTool('overview')}}><option value="">All authorized classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label>}
    <form onSubmit={runSchool}><label htmlFor="na-question">Question</label><input id="na-question" value={question} maxLength={300} onChange={e=>setQuestion(e.target.value)} placeholder="Show attendance summary"/><button className="na-primary" type="submit">Run school agent <ArrowRight size={17}/></button></form>
    <div className="na-chips">{[['Attendance','attendance'],['Exam results','results'],['Overview','overview']].map(([label,tool])=><button key={tool} onClick={()=>{setQuestion(label);setSchoolTool(tool)}}>{label}</button>)}</div>
    <div className="na-answer" role="status">{schoolAnswer(schoolTool,school)}</div>
    <Steps steps={['Planner: select a read-only tool','Data tool: calculate authorized loaded records','Reviewer: no unrecorded absences or individual predictions','Report: show calculated answer']}/>
    <button className="na-secondary" onClick={exportSchool}><Download size={17}/> Download summary CSV</button>
    <small>Latest {limit} attendance / result rows per account. Not a complete historical report.</small>
   </div><div className="na-card"><h3><BarChart3 size={20}/> Attendance breakdown</h3>
     <Chart rows={[{label:'Present',count:school.present},{label:'Late',count:school.late},{label:'Absent',count:school.absent}]} label="Recorded status counts"/>
     <h3>Daily activity (latest 14 recorded dates)</h3>
     {school.daily.length?<div className="na-table"><table><thead><tr><th>Date</th><th>Present</th><th>Late</th><th>Absent</th></tr></thead><tbody>{school.daily.map(d=><tr key={d.date}><td>{d.date}</td><td>{d.present}</td><td>{d.late}</td><td>{d.absent}</td></tr>)}</tbody></table></div>:<p>No authorized attendance records loaded.</p>}
     <div className="na-chips"><button onClick={()=>onGo('results')}>Open Results</button><button onClick={()=>onGo(staff?'qrattendance':'attendance')}>Open Attendance</button><button onClick={()=>onGo('profile360')}>Student 360°</button></div>
   </div></div>
  </>:<>
   <div className="na-card"><h3><FileUp size={19}/> Dataset workspace</h3><p>CSV, up to 5,000 rows / 40 columns / 2 MB. Use fictional or anonymous non-personal data only, never student records, IDs, faces or private information.</p>
    <div className="na-upload"><label className="na-checkbox"><input type="checkbox" checked={consent} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked){fileVersion.current++;if(fileName!=='Fictional business sample.csv')resetData()}}}/> I have permission to analyze this non-personal dataset.</label>
     <input ref={fileInput} type="file" accept=".csv,text/csv" disabled={!consent} onChange={upload}/><button className="na-secondary" onClick={sample}>Load fictional sample</button>{dataset&&<button className="na-secondary" onClick={resetData}><Trash2 size={16}/> Clear</button>}</div>
    {dataset&&<p className="na-file-title">{fileName} · {dataset.rows.length} rows</p>}
   </div>
   {cleaned&&eda&&<>
    <div className="na-metrics"><Metric label="Analysis rows" value={eda.rows}/><Metric label="Variables" value={eda.columns.length}/><Metric label="Missing cells" value={cleaned.missing}/><Metric label="Duplicate rows found" value={cleaned.duplicates}/></div>
    <div className="na-columns"><div className="na-card"><h3><BrainCircuit size={20}/> Agent planner</h3>
     <label className="na-checkbox"><input type="checkbox" checked={dedupe} onChange={e=>{setDedupe(e.target.checked);setOutput(null)}}/> Remove duplicate rows (analysis copy only)</label>
     <form onSubmit={runData}><label>Task<input value={task} onChange={e=>setTask(e.target.value)} maxLength={120}/></label><div className="na-chips">{['Analyze data quality','Train model','Forecast trend'].map(t=><button key={t} type="button" onClick={()=>setTask(t)}>{t}</button>)}</div>
      <div className="na-controls"><label>Numeric column<select value={col} onChange={e=>{setCol(+e.target.value);setOutput(null)}}>{eda.numeric.map(i=><option value={i} key={i}>{eda.columns[i].name}</option>)}</select></label>
       <label>Correlation column<select value={other} onChange={e=>setOther(+e.target.value)}>{eda.numeric.map(i=><option value={i} key={i}>{eda.columns[i].name}</option>)}</select></label>
       <label>ML task<select value={kind} onChange={e=>{setKind(e.target.value);setOutput(null)}}><option value="regression">Regression</option><option value="classification">Classification</option></select></label>
       <label>Target<select value={target} onChange={e=>changeTarget(+e.target.value)}>{eda.columns.map((c,i)=><option key={i} value={i}>{c.name}</option>)}</select></label></div>
      <fieldset><legend>Numeric model features (up to 12)</legend><div className="na-feature-list">{eda.numeric.filter(i=>i!==target).map(i=><label className="na-checkbox" key={i}><input type="checkbox" checked={selectedFeatures.includes(i)} disabled={!selectedFeatures.includes(i)&&selectedFeatures.length>=12} onChange={e=>{setSelectedFeatures(old=>e.target.checked?[...old,i]:old.filter(x=>x!==i));setOutput(null)}}/>{eda.columns[i].name}</label>)}</div></fieldset>
      <button className="na-primary">Run data agent <ArrowRight size={17}/></button></form>
      <small>Forecast assumes your rows are in chronological order. Model training uses only selected numeric inputs; incomplete and conflicting rows are excluded.</small>
      {output&&<Steps steps={['Planner: '+output.tool.toUpperCase(),'Data tool: selected dataset copy','Analyzer: calculations completed','Reviewer: results and limitations displayed']}/>}
    </div><div className="na-card"><h3><BarChart3 size={20}/> Exploratory analysis</h3>
     {distribution?<><Chart rows={distribution.bins} label={cleaned.head[col]+' · histogram'}/><div className="na-metrics na-metrics-mini"><Metric label="Mean" value={fmt(distribution.mean)}/><Metric label="Median" value={fmt(distribution.median)}/><Metric label="Std deviation" value={fmt(distribution.sd)}/><Metric label="Beyond 3 SD" value={distribution.unusual}/></div><p>Correlation: <strong>{fmt(correlation)}</strong> (Pearson; association is not causation).</p></>:<p>Select a numeric column to see a histogram.</p>}
     <button className="na-secondary" onClick={()=>save('NEXUS-cleaned-data.csv',safeCSV([cleaned.head,...cleaned.rows]),'text/csv;charset=utf-8')}><Download size={17}/> Export analysis copy</button>
     <button className="na-secondary" onClick={()=>save('NEXUS-data-report.csv',safeCSV([['Column','Numeric','Missing','Unique','Mean','Median','SD','Min','Max'],...eda.columns.map(c=>[c.name,c.numeric,c.missing,c.unique,c.numeric?c.mean:null,c.numeric?c.median:null,c.numeric?c.sd:null,c.numeric?c.min:null,c.numeric?c.max:null])]),'text/csv;charset=utf-8')}><Download size={17}/> Download EDA report</button>
    </div></div>
    <div className="na-card"><h3>Column quality</h3><div className="na-table"><table><thead><tr><th>Column</th><th>Type</th><th>Missing</th><th>Unique</th><th>Mean</th><th>Min</th><th>Max</th></tr></thead><tbody>{eda.columns.map(c=><tr key={c.index}><td>{c.name}</td><td>{c.numeric?'Numeric':'Text / mixed'}</td><td>{c.missing}</td><td>{c.unique}</td><td>{fmt(c.numeric?c.mean:null)}</td><td>{fmt(c.numeric?c.min:null)}</td><td>{fmt(c.numeric?c.max:null)}</td></tr>)}</tbody></table></div></div>
    {output?.tool==='ml'&&<div className="na-card"><h3><BrainCircuit size={20}/> Model comparison · {output.result.kind}</h3><p>Train: {output.result.train} · Holdout test: {output.result.test} · Excluded: {output.result.excluded}. Training-only scaling. Educational estimates, not production validation.</p><div className="na-table"><table><thead><tr><th>Model</th>{(output.result.kind==='classification'?['Accuracy','Macro F1']:['MAE','RMSE','R²']).map(x=><th key={x}>{x}</th>)}</tr></thead><tbody>{output.result.metrics.map(m=><tr key={m.name}><td>{m.name}</td>{output.result.kind==='classification'?<><td>{fmt(m.accuracy,'%')}</td><td>{fmt(m.macroF1)}</td></>:<><td>{fmt(m.mae)}</td><td>{fmt(m.rmse)}</td><td>{fmt(m.r2)}</td></>}</tr>)}</tbody></table></div>
    {output.result.kind==='classification'&&<details><summary>Nearest centroid confusion matrix</summary><div className="na-table"><table><thead><tr><th>Actual ↓ / Predicted →</th>{output.result.labels.map(l=><th key={l}>{l}</th>)}</tr></thead><tbody>{output.result.metrics[1].confusion.map((r,i)=><tr key={i}><th>{output.result.labels[i]}</th>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div></details>}
    <button className="na-secondary" onClick={()=>save('NEXUS-trained-model.json',JSON.stringify(output.result,null,2),'application/json')}><Download size={17}/> Export model + test metrics</button></div>}
    {output?.tool==='forecast'&&<div className="na-card"><h3>Linear trend forecast · {cleaned.head[col]}</h3><p>Chronological holdout MAE: {fmt(output.result.mae)} · train {output.result.train} / test {output.result.test} rows. Assumes equally spaced observations; no seasonality guarantee.</p><div className="na-metrics">{output.result.next.map((v,i)=><Metric key={i} label={'Next '+(i+1)} value={fmt(v)}/>)}</div></div>}
   </>}
  </>}
  {notice&&<div className="na-notice" role="alert">{notice}</div>}
  <div className="na-card na-guidance"><h3><Sparkles size={20}/> Cloud AI Guidance</h3><p>Get a general explanation of the selected method through the existing secured AI Studio. Only a predefined educational question is sent; no school records, uploaded rows or private questions leave this workspace.</p><button className="na-primary" disabled={guideBusy} onClick={()=>askGuide(activeTopic)}>{guideBusy?'Connecting…':'Explain this analysis with AI'} <Sparkles size={16}/></button>{guide&&<div className="na-answer" role="status">{guide}</div>}</div>
 </section>;
}
