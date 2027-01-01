/** Original NEXUS Walk-through layout adapted to cloud adult-demo staff review.
 * One camera, one request at a time, separate temporary ArcFace gallery.
 */
import React,{useEffect,useRef,useState} from 'react';
import {recordReviewedFaceAttendance,duplicateAttendanceText} from './cloud-attendance-source.js';
import {useCloudAttendanceFeedback} from './CloudAttendanceFeedback.jsx';
import {loadHostedFaceModels} from './cloud-face-model-pack.js';
import {Camera} from 'lucide-react';
import {loadModelTemplates,processSignedUpSamples} from './CloudFaceEnrollment.jsx';
import './step10-ai.css';
const names=['scrfd_10g_bnkps.onnx','glintr100.onnx','minifasnet_v2.onnx'];
function rpc(){
 const w=new Worker('/nexus-face-runtime/walk-worker.mjs',{type:'module'}),pending=new Map();let seq=0,closed=false;
 function close(msg='Session cleared'){if(closed)return;closed=true;w.terminate();for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(msg))}pending.clear()}
 w.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;pending.delete(data.id);clearTimeout(p.timer);data.error?p.reject(Error(data.error)):p.resolve(data.result)};
 w.onerror=()=>close('Walk worker failed. Clear session and retry.');
 return {close,call(action,params={},transfer=[]){return new Promise((resolve,reject)=>{if(closed)return reject(Error('Session cleared'));const id=++seq,timer=setTimeout(()=>close('Inference timed out; reload with WASM CPU.'),120000);pending.set(id,{resolve,reject,timer});try{w.postMessage({id,action,...params},transfer)}catch(e){pending.delete(id);clearTimeout(timer);reject(e)}})}};
}
export default function CloudWalk({session,profile,roster,onSaved,onEnrollmentChanged}){
 const feedback=useCloudAttendanceFeedback();
 const [files,setFiles]=useState({}),[ready,setReady]=useState(''),[cpu,setCpu]=useState(false),[consent,setConsent]=useState(false),[active,setActive]=useState(false),[busy,setBusy]=useState(false);
 const [status,say]=useState('Ready for supervised face review'),[selected,pick]=useState(''),[counts,setCounts]=useState({}),[faces,setFaces]=useState([]),[events,setEvents]=useState([]),[pad,setPad]=useState(null),[timing,setTiming]=useState(''),[created,stamp]=useState(0),[devices,setDevices]=useState([]),[device,setDevice]=useState('');
 const [savedCount,setSavedCount]=useState(0);const modelKey=useRef(''),savedIds=useRef(new Set());
 const worker=useRef(null),video=useRef(null),stream=useRef(null),epoch=useRef(0),alive=useRef(false),lock=useRef(false),latest=useRef({session,profile,roster});latest.current={session,profile,roster};
 const staff=['admin','teacher'].includes(profile.role);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;epoch.current++;stream.current?.getTracks().forEach(t=>t.stop());worker.current?.close()}},[]);
 function stop(){epoch.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;setActive(false);setFaces([]);setPad(null);stamp(0)}
 function clear(){stop();worker.current?.close();worker.current=null;setReady('');setCounts({});setSavedCount(0);modelKey.current='';savedIds.current=new Set();setFiles({});setEvents([]);setTiming('');setConsent(false)}
 function change(e){const next={...files};for(const f of e.target.files||[])if(names.includes(f.name))next[f.name]=f;setFiles(next);e.target.value=''}
 async function task(fn){if(lock.current||!staff)return;lock.current=true;setBusy(true);const e=epoch.current;try{await fn(e)}catch(err){if(alive.current&&e===epoch.current)say(err.message)}finally{lock.current=false;if(alive.current)setBusy(false)}}
 const valid=e=>alive.current&&e===epoch.current;
 async function syncSaved(w=worker.current,key=modelKey.current){
  try{
   const rows=await loadModelTemplates(session,'walk',key);const result=await w.call('syncSaved',{modelKey:key,rows});
   savedIds.current=new Set(result.ids);if(alive.current&&worker.current===w)setSavedCount(result.count);return result;
  }catch(e){
   savedIds.current=new Set();await w?.call('syncSaved',{modelKey:key,rows:[]}).catch(()=>{});if(alive.current)setSavedCount(0);throw e;
  }
 }
 function updateSaved(process=false){const sid=selected;if(!ready||!consent||(process&&(profile.role!=='admin'||!roster.some(r=>r.student_id===sid))))return;
  void task(async e=>{setFaces([]);stamp(0);
   if(process){const v=await processSignedUpSamples(session,sid,'walk',modelKey.current,(...args)=>worker.current.call(...args));if(valid(e)){say('Walk-through enrolled: '+v.accepted+'/5 quality-approved samples saved.');onEnrollmentChanged?.();}}
   const result=await syncSaved();if(!process&&valid(e))say(result.count+' saved Walk-through profiles loaded.');
  })
 }

 function load(){if(!consent||ready)return;void task(async e=>{
  say('Loading SCRFD, ArcFace R100 and MiniFASNet…');
  worker.current?.close();let w;try{w=rpc();worker.current=w;const [det,arc,pad]=names.every(n=>files[n])?await Promise.all(names.map(n=>files[n].arrayBuffer())):await loadHostedFaceModels(session,'walk',names,say,()=>valid(e));if(!valid(e)){w.close();return}const r=await w.call('load',{det,arc,pad,cpu},[det,arc,pad]);if(valid(e)){modelKey.current=r.modelKey;setReady(r.provider);try{const v=await syncSaved(w,r.modelKey);say('Models ready. '+v.count+' saved Walk-through profiles. Start camera.');}catch(err){say('Models ready; saved profiles unavailable: '+err.message);}}}catch(err){w?.close();if(valid(e))worker.current=null;throw err}
 })}
 function start(){if(!ready||!consent||active)return;void task(async e=>{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS or localhost');
  const s=await navigator.mediaDevices.getUserMedia({video:device?{deviceId:{exact:device},width:{ideal:960}}:{width:{ideal:960}},audio:false});
  if(!valid(e)){s.getTracks().forEach(t=>t.stop());return}
  stream.current=s;video.current.srcObject=s;try{await video.current.play()}catch(err){s.getTracks().forEach(t=>t.stop());stream.current=null;throw err}
  if(valid(e)){setActive(true);say('Ready. Frame only consenting adult volunteers.');try{setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'))}catch{}}
 })}
 function frame(){const v=video.current;if(!v||v.readyState<2||!v.videoWidth)throw Error('Camera not ready');const c=document.createElement('canvas');c.width=Math.min(960,v.videoWidth);c.height=Math.round(v.videoHeight*c.width/v.videoWidth);const x=c.getContext('2d');x.drawImage(v,0,0,c.width,c.height);return {width:c.width,height:c.height,frame:x.getImageData(0,0,c.width,c.height).data.buffer}}
 function scan(action){if(!consent||!active||!ready)return;const id=selected;
  if(action==='enroll'&&!roster.some(r=>r.student_id===id)){say('Select verified adult test record');return}
  void task(async e=>{setFaces([]);setPad(null);stamp(0);if(action==='identify'){try{await syncSaved();}catch(err){if(!Object.values(counts).some(n=>n>=2))throw err;}}if(!valid(e))return;const f=frame(),r=await worker.current.call(action,{...f,studentId:id},[f.frame]);if(!valid(e))return;
   setFaces(r.faces||[]);stamp(Date.now());setTiming('SCRFD '+r.detMs+' ms'+(r.totalMs?' · total '+r.totalMs+' ms':''));
   if(action==='enroll'){setCounts(old=>({...old,[id]:r.count}));say('Temporary ArcFace samples: '+r.count+'/5')}
   else if(action==='pad'){setPad(r.pad);say('PAD diagnostics only; not a liveness decision')}
   else say((r.faces||[]).length+' face-like region(s) · '+(action==='identify'?'independent staff review required':'preview only'));
  })
 }
 function erase(id){if(!window.confirm('Clear this temporary ArcFace enrollment?'))return;void task(async e=>{await worker.current.call('clear',{studentId:id});if(valid(e)){setCounts(old=>{const next={...old};delete next[id];return next});setFaces([]);stamp(0)}})}
 function save(f){
  const row=latest.current.roster.find(x=>x.student_id===f.id);if(!row||!consent||!active||Date.now()-created>30000){say('Candidate expired or unavailable. Scan again.');setFaces([]);return}
  if(!window.confirm('Independently verified this consenting adult in person? Save as staff-confirmed Walk-through Face attendance for '+row.student_name+'?'))return;
  feedback.start();void task(async e=>{setFaces(old=>old.map(x=>x.id===f.id?{...x,id:null,reason:'Processed'}:x));if(f.savedFace){await syncSaved();if(!savedIds.current.has(f.id))throw Error('Face enrollment was unlinked. Scan again.');}if(!valid(e))return;const r=await recordReviewedFaceAttendance(latest.current.session,f.id,'walk');if(valid(e)){feedback.show(r.outcome,row.student_name,r.outcome==='duplicate'?r.existing_status:'present',r.existing_method);setEvents(old=>[{id:f.id,name:row.student_name,date:r.date,outcome:r.outcome,existing_method:r.existing_method,existing_status:r.existing_status},...old.filter(x=>x.id!==f.id)].slice(0,6));say(r.outcome==='saved'?'Present saved online via Face (Walk-through)':duplicateAttendanceText(r.existing_method,r.existing_status)+'; existing attendance preserved');onSaved?.()}})
 }
 const count=savedCount+Object.values(counts).filter(n=>n>=2).length;
 return <section className="panel step10-ai">
  <h2>Walk-through <small style={{color:'#e96b19'}}> / Browser · Staff review</small></h2>
  <p className="callout">Fictional records and consenting adult volunteers only during validation. No real pupils or bystanders. Temporary live-camera samples stay in browser memory; verified signup samples produce private ArcFace templates. This is not automatic attendance, continuous tracking or verified liveness.</p>
  <label><input type="checkbox" checked={consent} onChange={e=>{if(!e.target.checked){clear();say('Consent withdrawn; temporary records cleared')}else setConsent(true)}}/> All adults consent and test records are independently verified</label>
  <details className="nexus-face-model-settings"><summary>Advanced · original model files (validation fallback)</summary><p className="muted small">Hosted AI uses approved original weights when configured. Until an authorized hosted pack is installed, select all three original files for staging validation. No server link to paste.</p><label className="step10-label">Original model files (three)<input type="file" accept=".onnx" multiple disabled={!consent||busy||!!ready} onChange={change}/></label>{names.map(n=><p className="muted small" key={n}>{n}: {files[n]?'selected':'not selected'}</p>)}</details>
  <div className="button-row"><select aria-label="Compute provider" value={cpu?'cpu':'gpu'} disabled={busy||!!ready} onChange={e=>setCpu(e.target.value==='cpu')}><option value="gpu">WebGPU + WASM fallback</option><option value="cpu">WASM CPU</option></select><button className="btn" disabled={!consent||busy||!!ready} onClick={load}>Load browser AI</button><button className="mini-btn" onClick={()=>{clear();say('Session cleared')}}>Clear AI session</button></div>
  <div className="button-row"><select aria-label="Camera source" value={device} disabled={active||busy} onChange={e=>setDevice(e.target.value)}><option value="">Default webcam</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'USB '+i}</option>)}</select><button className="btn" disabled={!ready||!consent||active||busy} onClick={start}>Start</button><button className="btn secondary" disabled={!active} onClick={()=>{if(lock.current)clear();else stop();say('Stopped')}}>Stop</button></div>
  <p role="status" className="step14-status">{busy?'Working… ':''}{status}</p>
  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(230px,1fr))',gap:10,margin:'12px 0'}}>{events.map(e=><div key={e.id} style={{border:'2px solid '+(e.outcome==='duplicate'?'#d97706':'#16a34a'),borderRadius:12,padding:16,background:e.outcome==='duplicate'?'#fffbeb':'#ecfdf5'}}><strong style={{display:'block',fontSize:22}}>{e.outcome==='duplicate'?'ALREADY RECORDED':'PRESENT'}</strong>{e.name} · {e.date}{e.outcome==='duplicate'&&<p style={{fontSize:13,margin:'6px 0 0'}}>{duplicateAttendanceText(e.existing_method,e.existing_status)}</p>}</div>)}</div>
  <div className={'nexus-face-walk-camera '+(!active?'idle':'')} style={{position:'relative',background:'#171e29',borderRadius:16,overflow:'hidden'}}><video muted playsInline ref={video} style={{width:'100%',display:active?'block':'none'}}/>{!active&&<div className="step10-camera-empty"><Camera size={36}/><span>Camera is off</span></div>}{active&&faces.map((f,i)=><div key={i} style={{position:'absolute',left:f.box.x*100+'%',top:f.box.y*100+'%',width:f.box.w*100+'%',height:f.box.h*100+'%',border:'2px solid #38bdf8',pointerEvents:'none'}}><b style={{background:'#191f28',color:'white'}}>#{i+1}</b></div>)}</div>
  <p className="muted small">{ready||'Not loaded'} · {timing} · {faces.length} regions</p>
  <div className="button-row"><button className="btn secondary" disabled={!active||busy} onClick={()=>scan('preview')}>Preview multi-face</button><button className="btn" disabled={!active||busy||!count} onClick={()=>scan('identify')}>Scan frame for review (max 4)</button><button className="mini-btn" disabled={!active||busy} onClick={()=>scan('pad')}>Check PAD diagnostics</button></div>
  {pad&&<p className="callout">MiniFASNet output profiles A/B: {pad.a.join(', ')} / {pad.b.join(', ')}. Uncalibrated diagnostic outputs; no live/spoof verdict.</p>}
  <h3>Staff review ({faces.filter(f=>f.id).length})</h3>
  {faces.map((f,i)=>{const row=roster.find(x=>x.student_id===f.id);return <div key={i} className="step10-candidate"><div>#{i+1} · {row?row.student_name:f.reason||'Preview only'}{row&&<p>Cosine similarity {f.score.toFixed(3)} (not probability)</p>}</div>{row&&<><button className="btn secondary" disabled={busy||!active} onClick={()=>save(f)}>Confirm in person</button><button className="mini-btn" onClick={()=>setFaces(old=>old.map((x,j)=>j===i?{...x,id:null,reason:'Dismissed'}:x))}>Dismiss</button></>}</div>})}
  <label className="nexus-face-device">Consenting adult test record<select value={selected} disabled={busy} onChange={e=>{pick(e.target.value);setFaces([]);stamp(0)}}><option value="">Select consenting adult volunteer</option>{roster.map(r=><option key={r.student_id} value={r.student_id}>{r.student_name} · {r.class_code}</option>)}</select></label>
  <div className="button-row"><button className="mini-btn" disabled={!ready||busy} onClick={()=>updateSaved(false)}>Refresh saved profiles ({savedCount})</button>{profile.role==='admin'&&<button className="btn" disabled={!ready||busy||!selected} onClick={()=>updateSaved(true)}>Process verified signup samples</button>}</div>
  <details className="step10-enrollment-directory"><summary>Optional temporary camera enrollment (validation only)</summary><p className="muted small">Signup and My Profile are the primary enrollment paths. Temporary samples stay in this browser session only.</p>
  <button className="btn secondary" disabled={!active||busy||!selected||(counts[selected]||0)>=5} onClick={()=>scan('enroll')}>Add Sample (Keep Existing)</button>
  {Object.entries(counts).map(([id,n])=><p key={id}>{roster.find(r=>r.student_id===id)?.student_name||'Unavailable'} · {n}/5 <button className="mini-btn" disabled={busy} onClick={()=>erase(id)}>Clear</button></p>)}
  </details>
  <p className="step10-warning">Manual review only. Original local Walk-through and Classic remain unchanged. Saved ArcFace templates require adult consent and Admin review.</p>
 {feedback.element}
 </section>
}
