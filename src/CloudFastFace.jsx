import React,{useEffect,useRef,useState} from 'react';
import {Camera,ScanFace,ShieldAlert} from 'lucide-react';
import {loadFastFace,fastScan,candidateFast,fastGallery,processFastEnrollment} from './cloud-fast-face.js';
import {recordReviewedFaceAttendance,duplicateAttendanceText} from './cloud-attendance-source.js';
import {useCloudAttendanceFeedback} from './CloudAttendanceFeedback.jsx';
import './step10-ai.css';

export default function CloudFastFace({session,profile,roster,mode,onSaved,onEnrollmentChanged}){
 const feedback=useCloudAttendanceFeedback(),video=useRef(null),stream=useRef(null),alive=useRef(false),consentRef=useRef(false),epoch=useRef(0),lock=useRef(false),apiRef=useRef(null),galleryRef=useRef(null),previewTask=useRef(null),latest=useRef({session,profile,roster,mode});
 latest.current={session,profile,roster,mode};
 const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[active,setActive]=useState(false),[ready,setReady]=useState(false),[status,say]=useState('Start camera to connect online AI.'),[device,setDevice]=useState(''),[devices,setDevices]=useState([]),[selected,setSelected]=useState(''),[faces,setFaces]=useState([]),[timing,setTiming]=useState(''),[count,setCount]=useState(0);
 const [preview,setPreview]=useState(null);
 const allowed=()=>alive.current&&consentRef.current&&['admin','teacher'].includes(latest.current.profile.role)&&Date.now()<latest.current.session.expiresAt;
 const valid=e=>allowed()&&epoch.current===e;
 function stop(){epoch.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;if(video.current)video.current.srcObject=null;setActive(false);setFaces([]);setPreview(null);galleryRef.current=null;}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;consentRef.current=false;epoch.current++;stream.current?.getTracks().forEach(t=>t.stop());stream.current=null}},[]);
 useEffect(()=>{epoch.current++;setFaces([]);setPreview(null);setCount(0);galleryRef.current=null;},[mode]);
 useEffect(()=>{const t=setTimeout(()=>{consentRef.current=false;setConsent(false);stop();say('Session expired; camera stopped. Sign in again.');},Math.max(0,Math.min(2147483647,session.expiresAt-Date.now())));return()=>clearTimeout(t)},[session.expiresAt]);
 // In-flight operations are discarded if the user switches mode or withdraws consent.
 function changeConsent(value){consentRef.current=value;setConsent(value);if(!value){stop();setCount(0);say('Camera stopped; consent withdrawn.');}}
 async function task(fn){if(lock.current||!allowed())return;lock.current=true;setPreview(null);setBusy(true);const e=epoch.current;try{if(previewTask.current)await previewTask.current;if(valid(e))await fn(e)}catch(err){if(valid(e))say(err?.message||'Face operation failed.');}finally{lock.current=false;if(alive.current)setBusy(false)}}
 // Anonymous face detection preview: no landmarks, descriptors, identities, storage, or attendance writes.
 // Run only while the consented camera is active; serialize with manual review and enrollment.
 useEffect(()=>{
  if(!active||!consent||!ready)return;
  let cancelled=false,timer;
  const clear=()=>{if(!cancelled&&alive.current)setPreview(null);};
  const schedule=()=>{if(!cancelled)timer=setTimeout(tick,240);};
  async function tick(){
   if(cancelled||!allowed())return;
   if(lock.current||previewTask.current){schedule();return;}
   const v=video.current,api=apiRef.current,e=epoch.current;
   if(!v||!api||v.readyState<2||!v.videoWidth||!v.videoHeight){clear();schedule();return;}
   const frame=document.createElement('canvas');
   frame.width=Math.min(480,v.videoWidth);frame.height=Math.max(1,Math.round(v.videoHeight*frame.width/v.videoWidth));
   const work=(async()=>{
    try{
     frame.getContext('2d').drawImage(v,0,0,frame.width,frame.height);
     const regions=await api.detectAllFaces(frame,new api.TinyFaceDetectorOptions({inputSize:320,scoreThreshold:.60}));
     if(cancelled||!valid(e)||lock.current||!stream.current)return;
     const boxes=regions.slice(0,30).map(r=>r.box).map(b=>({
      x:Math.max(0,b.x),y:Math.max(0,b.y),
      w:Math.max(0,Math.min(frame.width,b.x+b.width)-Math.max(0,b.x)),
      h:Math.max(0,Math.min(frame.height,b.y+b.height)-Math.max(0,b.y))
     })).filter(b=>b.w>0&&b.h>0);
     setPreview({width:frame.width,height:frame.height,boxes});
    }catch{clear();}finally{frame.width=frame.height=0;}
   })();
   previewTask.current=work;
   try{await work}finally{if(previewTask.current===work)previewTask.current=null;schedule();}
  }
  schedule();
  return()=>{cancelled=true;clearTimeout(timer);};
 },[active,consent,ready,mode,session.expiresAt]);
 async function ensureAI(e){
  if(!apiRef.current){say('Connecting online AI…');const api=await loadFastFace();if(!valid(e))return null;apiRef.current=api;setReady(true);}
  return apiRef.current;
 }
 async function sync(e,fresh=true){
  const m=latest.current.mode, cached=galleryRef.current;
  if(!fresh&&cached?.mode===m&&Date.now()-cached.at<10000&&valid(e))return cached.gallery;
  const g=await fastGallery(latest.current.session,m);
  if(!valid(e)||m!==latest.current.mode)return null;galleryRef.current={mode:m,at:Date.now(),gallery:g};setCount(g.size);return g;
 }
 async function start(){if(active||busy)return;void task(async e=>{
  const api=await ensureAI(e);if(!api)return;
  try{await sync(e)}catch{if(valid(e))say('AI loaded; approved records were unavailable.')}
  if(!valid(e))return;
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS.');
  const s=await navigator.mediaDevices.getUserMedia({video:device?{deviceId:{exact:device},width:{ideal:960}}:{width:{ideal:960},facingMode:{ideal:'user'}},audio:false});
  if(!valid(e)){s.getTracks().forEach(t=>t.stop());return;}
  stream.current=s;video.current.srcObject=s;
  try{await video.current.play()}catch(err){s.getTracks().forEach(t=>t.stop());stream.current=null;throw err;}
  if(!valid(e)){s.getTracks().forEach(t=>t.stop());stream.current=null;return;}
  setActive(true);say('Camera ready. Scan consenting adult volunteers only.');
  try{const all=await navigator.mediaDevices.enumerateDevices();if(valid(e))setDevices(all.filter(x=>x.kind==='videoinput'));}catch{}
 })}
 function scan(){if(!active||!apiRef.current)return;void task(async e=>{
  setFaces([]);const g=await sync(e,false);if(!g)return;
  if(!g.size){say('No approved profiles for this model. Admin must process verified samples first.');return;}
  const v=video.current;if(!v||v.readyState<2||!v.videoWidth)throw Error('Camera not ready.');
  const canvas=document.createElement('canvas');canvas.width=Math.min(960,v.videoWidth);canvas.height=Math.round(v.videoHeight*canvas.width/v.videoWidth);
  canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
  const m=latest.current.mode,t=performance.now();let data;
  try{data=await fastScan(apiRef.current,canvas,m)}finally{canvas.width=canvas.height=0}
  if(!valid(e))return;
  const seen=new Set(),found=data.faces.map(f=>{const c=f.vector?candidateFast(f.vector,g):null;const row=latest.current.roster.find(x=>x.student_id===c?.id);return {box:f.box,id:row?.student_id||null,score:c?.score??null,at:Date.now(),mode:m}});
  // Two regions suggesting the same account are ambiguous, not two attendances.
  for(const f of found)if(f.id){if(seen.has(f.id)){for(const item of found)if(item.id===f.id)item.id=null;}else seen.add(f.id);}
  setFaces(found);setTiming(Math.round(performance.now()-t)+' ms · '+data.count+' regions');
  say(m==='classic'&&data.count!==1?'Classic requires exactly one consenting adult.':data.count>4?'Walk-through accepts up to four consenting adults per review.':found.some(f=>f.id)?'Possible matches. Verify each person independently.':'No confident candidate. Try QR attendance or scan again.');
 })}
 function enroll(){if(profile.role!=='admin'||!selected||!roster.some(x=>x.student_id===selected))return;const sid=selected;if(!window.confirm('Process the five samples already independently approved for this consenting adult volunteer?'))return;void task(async e=>{
  const api=await ensureAI(e);if(!api)return;
  setFaces([]);say('Processing approved enrollment…');
  const accepted=await processFastEnrollment(latest.current.session,sid,api,()=>valid(e));
  if(valid(e)){galleryRef.current=null;say('Both modes enrolled · '+accepted+'/5 accepted samples.');onEnrollmentChanged?.();await sync(e);}
 })}
 function save(f){if(!active||!f.id||f.mode!==mode||Date.now()-f.at>30000){setFaces([]);say('Candidate expired. Scan again.');return;}
  const row=roster.find(x=>x.student_id===f.id);if(!row||!window.confirm('Independently verified '+row.student_name+' is physically present and consents to this adult test?'))return;
  const modeAtClick=mode;feedback.start();void task(async e=>{
   const g=await sync(e);if(!g||!valid(e))return;
   if(!g.has(f.id)||Date.now()-f.at>30000)throw Error('Enrollment changed or candidate expired. Scan again.');
   const r=await recordReviewedFaceAttendance(latest.current.session,f.id,modeAtClick);
   if(valid(e)){setFaces(old=>old.map(x=>x===f?{...x,id:null}:x));feedback.show(r.outcome,row.student_name,r.outcome==='duplicate'?r.existing_status:'present',r.existing_method);say(r.outcome==='saved'?'Present saved online.':duplicateAttendanceText(r.existing_method,r.existing_status));onSaved?.();}
  });
 }
 return <section className="panel step10-ai">
  <div className="step10-header"><ScanFace size={25}/><div><h2>Live Face Attendance · {mode==='classic'?'Classic':'Walk-through'}</h2><p className="muted small">Lightweight Online AI · Shared enrollment · Browser processing</p></div></div>
  <p className="callout"><ShieldAlert size={16}/> Staging validation: consenting adult volunteers and fictional records only. No real pupils or bystanders. Staff confirms each candidate independently; no automatic attendance or liveness claim.</p>
  <label className="step10-consent"><input type="checkbox" checked={consent} onChange={e=>changeConsent(e.target.checked)}/> Everyone in the test frame is a consenting adult, independently verified.</label>
  <div className="step10-camera" style={{display:'grid',placeItems:'center',position:'relative',overflow:'hidden'}}>
   <video ref={video} muted autoPlay playsInline style={{display:active?'block':'none',width:'100%',height:'100%',objectFit:'contain'}}/>
   {active&&preview&&!busy&&<svg aria-hidden="true" viewBox={'0 0 '+preview.width+' '+preview.height} preserveAspectRatio="xMidYMid meet" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}>
    {preview.boxes.map((b,i)=><rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="3" fill="none" stroke="#ff9e43" strokeWidth="3" vectorEffect="non-scaling-stroke"/>)}
   </svg>}
   {!active&&<div className="step10-camera-empty"><Camera size={36}/><span>Camera is off</span></div>}
  </div>
  {active&&<p className="muted small">Live face boxes · {preview&&!busy?preview.boxes.length+' regions':busy?'Paused during review':'Preparing preview'} · Boxes are anonymous; scan and verify before attendance.</p>}
  <label className="nexus-face-device">Camera source<select value={device} onChange={e=>setDevice(e.target.value)} disabled={active||busy}><option value="">Default webcam</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Camera '+(i+1)}</option>)}</select></label>
  <div className="button-row"><button className="btn" type="button" disabled={!consent||busy||active} onClick={start}><Camera size={16}/> Start Face Camera</button><button className="btn secondary" type="button" disabled={!active} onClick={()=>{stop();say('Camera stopped.')}}>Stop Camera</button><button className="btn" type="button" disabled={!active||!consent||busy} onClick={scan}><ScanFace size={16}/> Scan for review</button></div>
  <p className="muted small">{ready?'Online AI connected · '+(apiRef.current?.tf?.getBackend?.()||'browser'):'AI connects automatically on first start'} · {count} approved profiles {timing?' · '+timing:''}</p>
  <p role="status" className="step14-status">{busy?'Working… ':''}{status}</p>
  {faces.map((f,i)=>{const row=roster.find(r=>r.student_id===f.id);return <div key={i} className="step10-candidate"><div>#{i+1} · {row?row.student_name:'No confident candidate'}{row&&<p className="muted small">Similarity {f.score.toFixed(3)}; not a probability</p>}</div>{row&&<><button type="button" className="btn secondary" disabled={busy||!active} onClick={()=>save(f)}>Confirm in person</button><button type="button" className="mini-btn" disabled={busy} onClick={()=>setFaces(old=>old.map((x,j)=>j===i?{...x,id:null}:x))}>Dismiss</button></>}</div>})}
  {profile.role==='admin'&&<><h3>Process verified enrollment</h3><p className="muted small">Five signup/My Profile samples are processed once for Classic and Walk-through. Existing older model templates require a fresh approved capture.</p><label className="nexus-face-device">Approved consenting adult test record<select disabled={busy} value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Select test record</option>{roster.map(r=><option key={r.student_id} value={r.student_id}>{r.student_name} · {r.class_code}</option>)}</select></label><button type="button" className="btn secondary" disabled={!consent||busy||!selected} onClick={enroll}>Process verified signup samples (both modes)</button></>}
  {feedback.element}
 </section>;
}
