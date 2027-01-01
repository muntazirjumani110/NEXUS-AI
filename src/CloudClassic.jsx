/** Cloud adaptation of user's Step184/Classic.jsx visual layout.
 * Original local module stays untouched. No auto-marking, no persistent biometric vault.
 */
import React,{useEffect,useRef,useState} from 'react';
import {Camera,ScanFace,ShieldAlert,ImagePlus} from 'lucide-react';
import {recordReviewedFaceAttendance,duplicateAttendanceText} from './cloud-attendance-source.js';
import {useCloudAttendanceFeedback} from './CloudAttendanceFeedback.jsx';
import {loadHostedFaceModels} from './cloud-face-model-pack.js';
import {loadModelTemplates,processSignedUpSamples} from './CloudFaceEnrollment.jsx';
import './step10-ai.css';

function engine(){
 const worker=new Worker('/nexus-face-runtime/face-worker.mjs',{type:'module'});
 let next=0,closed=false;const pending=new Map();
 function close(reason='AI session closed.'){
  if(closed)return;closed=true;worker.terminate();
  for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error(reason))}pending.clear();
 }
 worker.onmessage=({data})=>{const p=pending.get(data.id);if(!p)return;pending.delete(data.id);clearTimeout(p.timer);data.error?p.reject(Error(data.error)):p.resolve(data.result)};
 worker.onerror=()=>close('Browser AI worker could not load. Check runtime assets and reload.');
 return {close,request(action,params={},transfer=[]){return new Promise((resolve,reject)=>{
  if(closed){reject(Error('AI session closed. Reload models.'));return}
  const id=++next,timer=setTimeout(()=>close('AI request timed out. Reload models.'),120000);
  pending.set(id,{resolve,reject,timer});try{worker.postMessage({id,action,...params},transfer)}catch(e){pending.delete(id);clearTimeout(timer);reject(e)}
 })}};
}
const MODEL_NAMES=['face_detection_yunet_2026may.onnx','facenet512_weights.onnx'];
export default function CloudClassic({session,roster,profile,onSaved,onEnrollmentChanged}){
 const feedback=useCloudAttendanceFeedback();
 const [files,setFiles]=useState({}),[ready,setReady]=useState(''),[busy,setBusy]=useState(false);
 const [active,setActive]=useState(false),[consent,setConsent]=useState(false),[selected,setSelected]=useState('');
 const [devices,setDevices]=useState([]),[device,setDevice]=useState('');
 const [counts,setCounts]=useState({}),[candidate,setCandidate]=useState(null),[verified,setVerified]=useState(false),[savedCount,setSavedCount]=useState(0);
 const modelKey=useRef(''),savedIds=useRef(new Set());
 const [status,setStatus]=useState('Ready for supervised testing. Load browser AI to begin.'),[box,setBox]=useState(null),[timing,setTiming]=useState('');
 const video=useRef(null),panel=useRef(null),stream=useRef(null),worker=useRef(null),live=useRef(false),lock=useRef(false),epoch=useRef(0),consentRef=useRef(false),rosterRef=useRef(roster);
 rosterRef.current=roster;
 const validStaff=['admin','teacher'].includes(profile.role);
 useEffect(()=>{live.current=true;return()=>{live.current=false;epoch.current++;stream.current?.getTracks().forEach(t=>t.stop());worker.current?.close();}},[]);
 function stop(){epoch.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;setActive(false);setBox(null);setCandidate(null);setVerified(false)}
 function clearSession(){
  stop();worker.current?.close();worker.current=null;setReady('');setCounts({});setSavedCount(0);modelKey.current='';savedIds.current=new Set();setFiles({});setConsent(false);consentRef.current=false;setTiming('');
 }
 function setAdultConsent(value){if(!value){clearSession();setStatus('Consent withdrawn: camera stopped and all temporary samples discarded.')}else{consentRef.current=true;setConsent(true)}}
 function choose(e){const next={...files};for(const f of e.target.files||[]){if(MODEL_NAMES.includes(f.name))next[f.name]=f}setFiles(next);e.target.value=''}
 function setMsg(msg){if(live.current)setStatus(msg)}
 async function syncSaved(ctx=worker.current,key=modelKey.current){
  try{
   const rows=await loadModelTemplates(session,'classic',key);
   const result=await ctx.request('syncSaved',{modelKey:key,rows});
   savedIds.current=new Set(result.ids);if(live.current&&worker.current===ctx)setSavedCount(result.count);return result;
  }catch(e){
   savedIds.current=new Set();await ctx?.request('syncSaved',{modelKey:key,rows:[]}).catch(()=>{});if(live.current)setSavedCount(0);throw e;
  }
 }
 async function updateSaved(process=false){
  if(lock.current||!ready||!consentRef.current||!validStaff)return;
  const sid=selected,stamp=epoch.current,ctx=worker.current,key=modelKey.current;
  if(process&&(profile.role!=='admin'||!rosterRef.current.some(r=>r.student_id===sid)))return;
  lock.current=true;setBusy(true);setCandidate(null);setVerified(false);
  try{
   if(process){
    const result=await processSignedUpSamples(session,sid,'classic',key,(...args)=>ctx.request(...args));
    if(live.current&&stamp===epoch.current){setMsg('Classic enrolled: '+result.accepted+'/5 quality-approved samples saved.');onEnrollmentChanged?.();}
   }
   const result=await syncSaved(ctx,key);if(!process&&live.current&&stamp===epoch.current)setMsg(result.count+' saved Classic profiles loaded.');
  }catch(e){if(live.current&&stamp===epoch.current)setMsg(e.message);}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 async function load(){
  if(lock.current||!validStaff||!consentRef.current)return;
  lock.current=true;setBusy(true);worker.current?.close();setReady('');setCounts({});setCandidate(null);
  let ctx;const stamp=epoch.current;
  try{
   ctx=engine();worker.current=ctx;
   const local=MODEL_NAMES.every(n=>files[n]);
   setMsg(local?'Loading original validation model files…':'Checking hosted AI models…');
   const [detector,recognizer]=local?await Promise.all(MODEL_NAMES.map(n=>files[n].arrayBuffer())):await loadHostedFaceModels(session,'classic',MODEL_NAMES,setMsg,()=>live.current&&stamp===epoch.current&&consentRef.current);
   if(!live.current||stamp!==epoch.current||!consentRef.current){ctx.close();return}
   const r=await ctx.request('load',{detector,recognizer},[detector,recognizer]);
   if(live.current&&stamp===epoch.current){modelKey.current=r.modelKey;setReady(r.provider);try{const v=await syncSaved(ctx,r.modelKey);setMsg('Models ready. '+v.count+' saved Classic profiles. Start camera.');}catch(e){setMsg('Models ready; saved profiles unavailable: '+e.message);}}
  }catch(e){ctx?.close();if(live.current&&stamp===epoch.current)setMsg(e.message)}
  finally{lock.current=false;if(live.current)setBusy(false)}
 }
 async function start(){
  if(lock.current||!ready||!consentRef.current||!validStaff)return;
  lock.current=true;setBusy(true);const stamp=++epoch.current;
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires localhost or HTTPS.');
   const s=await navigator.mediaDevices.getUserMedia({video:device?{deviceId:{exact:device},width:{ideal:960}}:{width:{ideal:960},facingMode:{ideal:'user'}},audio:false});
   if(!live.current||epoch.current!==stamp||!consentRef.current){s.getTracks().forEach(t=>t.stop());return}
   stream.current=s;video.current.srcObject=s;await video.current.play();
   if(live.current&&epoch.current===stamp){setActive(true);setMsg('Camera ready. Frame one consenting adult.');try{setDevices((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'));}catch{}}
  }catch(e){if(live.current&&epoch.current===stamp){stop();setMsg(e.message)}}finally{lock.current=false;if(live.current)setBusy(false)}
 }
 function capture(){
  const v=video.current;if(!stream.current||!v||v.readyState<2||!v.videoWidth)throw Error('Camera not ready.');
  const c=document.createElement('canvas');c.width=Math.min(960,v.videoWidth);c.height=Math.round(v.videoHeight*c.width/v.videoWidth);
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(v,0,0,c.width,c.height);
  return {width:c.width,height:c.height,frame:x.getImageData(0,0,c.width,c.height).data.buffer};
 }
 async function scan(action){
  if(lock.current||!active||!ready||!consentRef.current||!validStaff)return;
  const sid=selected;
  if(action==='enroll'&&!rosterRef.current.some(r=>r.student_id===sid)){setMsg('Select the consenting adult test account.');return}
  lock.current=true;setBusy(true);setCandidate(null);setVerified(false);setBox(null);
  const stamp=epoch.current;
  try{
   if(action==='identify'){try{await syncSaved();}catch(e){if(!Object.values(counts).some(n=>n>=2))throw e;}}
   if(!live.current||stamp!==epoch.current||!consentRef.current)return;
   const frame=capture(),r=await worker.current.request(action,{...frame,studentId:sid},[frame.frame]);
   if(!live.current||stamp!==epoch.current||!consentRef.current)return;
   if(r.provider)setReady(r.provider);
   setTiming('Detection '+r.detectMs+' ms'+(r.embedMs!==undefined?' · FaceNet '+r.embedMs+' ms':''));
   if(action==='preview'){
    setBox(r.boxes.length===1?r.boxes[0]:null);setMsg(r.boxes.length===1?'One face-like region. Preview only.':r.boxes.length?'Multiple face-like regions; frame one adult.':'No clear face detected.');return
   }
   if(action==='enroll'){setCounts(old=>({...old,[sid]:r.count}));setMsg('Temporary samples: '+r.count+'/5. At least two distinct samples required.');return}
   const person=rosterRef.current.find(x=>x.student_id===r.id);
   if(!person){setMsg(r.reason||'Candidate outside authorized roster.');return}
   setCandidate({id:person.student_id,name:person.student_name,distance:r.distance,savedFace:r.savedFace,at:Date.now()});setMsg('Possible match — verify independently in person.');
  }catch(e){if(live.current&&stamp===epoch.current)setMsg(e.message)}
  finally{lock.current=false;if(live.current)setBusy(false)}
 }
 async function remove(id){
  if(lock.current||!worker.current||!window.confirm('Clear temporary samples for this test record?'))return;
  lock.current=true;setBusy(true);const stamp=epoch.current;setCandidate(null);setVerified(false);
  try{await worker.current.request('clear',{studentId:id});if(live.current&&stamp===epoch.current)setCounts(o=>{const n={...o};delete n[id];return n})}
  catch(e){setMsg(e.message)}finally{lock.current=false;if(live.current)setBusy(false)}
 }
 async function confirm(){
  const c=candidate;
  if(lock.current||!verified||!consentRef.current||!active||!validStaff||!c||!rosterRef.current.some(x=>x.student_id===c.id))return;
  if(Date.now()-c.at>30000){setCandidate(null);setVerified(false);setMsg('Candidate expired. Identify again.');return}
  if(!window.confirm('Personally verified '+c.name+' is physically present? This saves a staff-confirmed Classic Face attendance record, not AI proof.'))return;
  feedback.start();lock.current=true;setBusy(true);setCandidate(null);setVerified(false);const stamp=epoch.current;
  try{
   if(c.savedFace){await syncSaved();if(!savedIds.current.has(c.id))throw Error('Face enrollment was unlinked. Scan again.');}
   if(!live.current||stamp!==epoch.current||!consentRef.current)return;
   const r=await recordReviewedFaceAttendance(session,c.id,'classic');
   if(live.current&&stamp===epoch.current){feedback.show(r.outcome,c.name,r.outcome==='duplicate'?r.existing_status:'present',r.existing_method);setMsg(r.outcome==='saved'?'Present saved online via Face (Classic) for '+r.date+'.':duplicateAttendanceText(r.existing_method,r.existing_status)+' for '+r.date+'. Existing attendance preserved.');onSaved?.()}
  }catch(e){if(live.current&&stamp===epoch.current)setMsg(e.message+' Refresh attendance before retrying.')}
  finally{lock.current=false;if(live.current)setBusy(false)}
 }
 const screen=panel.current?.getBoundingClientRect(),v=video.current;
 let overlay={inset:0};
 if(screen&&v?.videoWidth){const s=Math.min(screen.width/v.videoWidth,screen.height/v.videoHeight),w=v.videoWidth*s,h=v.videoHeight*s;overlay={left:(screen.width-w)/2,top:(screen.height-h)/2,width:w,height:h}}
 return <section className="panel step10-ai">
  <div className="step10-header"><ScanFace size={25}/><div><h2>Live Face Attendance · Classic</h2><p className="muted small">YuNet preview · FaceNet512 · Browser staff review</p></div></div>
  <p className="callout"><strong>Consenting adult volunteers only during validation.</strong> No real pupils. Verified signup samples produce private model-specific templates; temporary live-camera samples remain in browser memory. Scores are experimental; liveness is not verified.</p>
  <label className="step10-consent"><input type="checkbox" checked={consent} onChange={e=>setAdultConsent(e.target.checked)}/> All people in frame are consenting adults; I have verified their test record.</label>
  <div className="button-row"><button type="button" className="btn" disabled={busy||!consent||Boolean(ready)} onClick={()=>void load()}>Load browser AI</button><button type="button" className="mini-btn" disabled={busy} onClick={()=>{clearSession();setStatus('Temporary AI session cleared.')}}>Clear AI session</button></div>
  <details className="nexus-face-model-settings"><summary>Advanced · original model files (validation fallback)</summary><p className="muted small">Hosted AI uses approved original weights when configured. Until an authorized hosted pack is installed, choose both original files for staging validation. No server link to paste.</p><label className="step10-label">Original model files (both)<input type="file" multiple accept=".onnx" disabled={busy||Boolean(ready)||!consent} onChange={choose}/></label>{MODEL_NAMES.map(n=><p className="muted small" key={n}>{n}: {files[n]?'selected':'not selected'}</p>)}</details>
  <div className="step10-camera" ref={panel}>
   <video ref={video} muted autoPlay playsInline style={{display:active?'block':'none'}}/>
   {active&&box&&<div className="step12-box-layer" style={overlay}><div className="step12-face-box" style={{borderColor:'#38bdf8',left:box.x*100+'%',top:box.y*100+'%',width:box.w*100+'%',height:box.h*100+'%'}}/></div>}
   {!active&&<div className="step10-camera-empty"><Camera size={36}/><span>Camera is off</span></div>}
  </div>
  <label className="nexus-face-device">Camera source<select aria-label="Camera source" value={device} disabled={active||busy} onChange={e=>setDevice(e.target.value)}><option value="">Default webcam</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Camera '+(i+1)}</option>)}</select></label>
  <div className="button-row"><button type="button" className="btn" disabled={!ready||!consent||active||busy} onClick={()=>void start()}><Camera size={16}/> Start Face Camera</button><button type="button" className="btn secondary" disabled={!active} onClick={()=>{if(lock.current){clearSession();setStatus('Camera stopped; interrupted AI session cleared.')}else{stop();setStatus('Camera stopped.')}}}>Stop Camera</button><button type="button" className="mini-btn" disabled={!active||busy} onClick={()=>void scan('preview')}>Check face preview</button></div>
  <p className="muted small">AI provider requested: {ready||'not loaded'} · {timing}</p>
  <div className="step10-face-actions">
   <label className="step10-label">Consenting adult test record<select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setCandidate(null);setVerified(false)}}><option value="">Select a student</option>{roster.map(s=><option key={s.student_id} value={s.student_id}>{s.student_name} · {s.class_code}</option>)}</select></label>
   <div className="button-row"><button type="button" className="btn" disabled={!active||!consent||busy||!(savedCount||Object.values(counts).some(n=>n>=2))} onClick={()=>void scan('identify')}><ScanFace size={16}/> Identify Once (manual review)</button></div>
  </div>
  <div className="button-row"><button type="button" className="mini-btn" disabled={!ready||busy} onClick={()=>void updateSaved(false)}>Refresh saved profiles ({savedCount})</button>{profile.role==='admin'&&<button type="button" className="btn" disabled={!ready||busy||!selected} onClick={()=>void updateSaved(true)}>Process verified signup samples</button>}</div>
  <p role="status" className="step14-status">{busy?'Working… ':''}{status}</p>
  {candidate&&<div className="step10-candidate"><div><strong>{candidate.name}</strong><p>Cosine distance {candidate.distance.toFixed(3)} (not a probability)</p><label className="step10-consent"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I independently verified this person in front of me.</label></div><button className="btn" disabled={!verified||busy} onClick={()=>void confirm()}>Confirm Present</button><button className="mini-btn" onClick={()=>{setCandidate(null);setVerified(false)}}>Dismiss</button></div>}
  <details className="step10-enrollment-directory"><summary>Optional temporary camera enrollment (validation only)</summary><p className="muted small">Signup and My Profile are the primary enrollment paths; these temporary samples remain in this browser session only.</p><button type="button" className="btn secondary" disabled={!active||!selected||!consent||busy||(counts[selected]||0)>=5} onClick={()=>void scan('enroll')}><ImagePlus size={16}/> Add Sample (Keep Existing)</button>{Object.entries(counts).map(([id,n])=><p key={id}>{roster.find(r=>r.student_id===id)?.student_name||'Unavailable'} · {n}/5 <button className="mini-btn" disabled={busy} onClick={()=>void remove(id)}>Clear</button></p>)}{!Object.keys(counts).length&&<p className="muted">No temporary samples.</p>}</details>
  <p className="step10-warning"><ShieldAlert size={16}/> No automatic attendance or liveness guarantee. Saved profiles require separate consent and Admin verification. The original local Classic and Walk-through modes are unchanged.</p>
 {feedback.element}
 </section>
}
