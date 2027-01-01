import React,{useEffect,useRef,useState} from 'react';
import {QrCode,Camera,Printer,RefreshCw,Download,Copy} from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {decodeLiveFrame,validLiveToken} from './qr-live-decoder.mjs';
import {createLiveQrGate,processSupervisedQrFast} from './qr-live-auto.mjs';
import './qr-student-display.css';
import {getCloudCard,previewCloudQr,confirmCloudQr,validQrToken,fastSupervisedCloudQr} from './cloud-qr.js';
import './cloud-qr.css';
import './cloud-qr-workspace.css';
import {recordCloudAttendance} from './cloud-api.js';
import {duplicateAttendanceText} from './cloud-attendance-source.js';
import {soundsEnabled,saveSoundPreference} from './step15-sounds';
import {schoolToday,readAttendanceDate,reportRows,attendanceCsv,readUndoEligibility,undoTestAttendance} from './cloud-qr-reports.js';
import {getCardPhoto,prepareCardPhoto,saveOwnCardPhoto} from './CloudCardPhoto.jsx';
import {useCloudAttendanceFeedback} from './CloudAttendanceFeedback.jsx';

// Generate locally: no QR service, requests, or credentials in the printed card.
export function CloudStudentId({session,profile,roster,initialStudentId}){
 const staff=profile.role!=='student';
 const [selected,setSelected]=useState(initialStudentId||''),[card,setCard]=useState(null),[image,setImage]=useState(''),[busy,setBusy]=useState(false),[msg,setMsg]=useState('');
 const live=useRef(false),lock=useRef(false);
 const [photo,setPhoto]=useState(null),[photoStatus,setPhotoStatus]=useState('idle'),[photoIssue,setPhotoIssue]=useState('');
 const sid=staff?selected:null;
 const [largeQr,setLargeQr]=useState(false);
 const qrView=useRef(null);
 useEffect(()=>{if(largeQr)qrView.current?.scrollIntoView({block:'center',behavior:'smooth'});},[largeQr]);
 useEffect(()=>{live.current=true;return()=>{live.current=false;}},[]);
 useEffect(()=>{if(!staff)void load(null);else if(initialStudentId&&roster.some(r=>r.student_id===initialStudentId))void load(initialStudentId);},[session,staff,initialStudentId]);
 async function load(id,replace=false){
  if(lock.current||staff&&!id)return;
  lock.current=true;setBusy(true);setLargeQr(false);setCard(null);setImage('');setMsg('');setPhoto(null);setPhotoStatus('loading');setPhotoIssue('');
  try{
   const c=await getCloudCard(session,id,replace);
   const qr=await QRCode.toDataURL(c.token,{scale:12,margin:4,errorCorrectionLevel:'M',color:{dark:'#000000',light:'#ffffff'}});
   if(live.current){setCard(c);setImage(qr);if(replace)setMsg('QR replaced. The earlier printed card is invalid. Print the new card.');}
   try{const p=await getCardPhoto(session,id);if(live.current){setPhoto(p);setPhotoStatus('ready');}}catch(e){if(live.current){setPhotoStatus('error');setPhotoIssue(e.message);}}
  }catch(e){if(live.current)setMsg(e.message||'Could not load card.');}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 function change(e){setLargeQr(false);setSelected(e.target.value);setCard(null);setImage('');setMsg('');setPhoto(null);setPhotoStatus('idle');setPhotoIssue('');}
 async function uploadExisting(e){
  const file=e.target.files?.[0];e.target.value='';if(!file||staff||lock.current||photoStatus!=='ready'||photo)return;
  if(!window.confirm('Save this consenting adult photo to your ID card?'))return;
  lock.current=true;setBusy(true);setPhotoIssue('');
  try{const jpeg=await prepareCardPhoto(file);await saveOwnCardPhoto(session,jpeg);const saved=await getCardPhoto(session,null);if(live.current){setPhoto(saved);setPhotoStatus('ready');}}
  catch(err){if(live.current)setPhotoIssue(err.message);}
  finally{lock.current=false;if(live.current)setBusy(false);}
 }
 function replaceCard(){
  if(profile.role==='admin'&&sid&&card&&window.confirm('Replace this permanent QR? All old printed copies will stop working.'))void load(sid,true);
 }
 return <section className="panel nexus-qr-panel">
  <header className="panel-head"><h2>{staff?'Student ID Cards':'My Digital Student ID Card'}</h2><span className="badge">Print / Save PDF</span></header>
  {staff&&<div className="nexus-qr-actions"><label>Student<select className="full-input" value={selected} disabled={busy} onChange={change}>
   <option value="">Select student</option>{roster.map(s=><option key={s.student_id} value={s.student_id}>{s.student_name} · {s.class_code}</option>)}
  </select></label><button type="button" className="btn" disabled={!selected||busy} onClick={()=>void load(sid)}>{busy?'Loading…':'View / create ID'}</button></div>}
  {!staff&&!card&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(null)}>{busy?'Loading…':'Load my ID'}</button>}
  {card&&image&&<>
   <div className="step8-print-area cloud-original-print-area" id="nexus-qr-print-card">
    <article className="step8-id-card nexus-student-scan-card">
     <div className="step8-id-head"><span>NEXUS <b>AI</b></span><span className="step8-school-line">SMART SCHOOL IDENTIFICATION</span></div>
     <div className="step8-id-inner">
      <div className="step8-id-top">
       {photo?<img className="step8-id-photo" src={photo} alt="Student ID photo" style={{objectFit:'cover'}}/>:<div className="step8-id-photo step8-id-fallback" aria-label="Student name initial">{card.student_name?.charAt(0)?.toUpperCase()}</div>}
       <div className="step8-id-fields">
        <strong>{card.student_name}</strong><span>STUDENT</span>
        <div>Class <b>{card.class_code}</b></div>
        <div>Roll No. <b>{card.roll_number||'Pending assignment'}</b></div>
        <div>Account <b>Active</b></div>
       </div>
      </div>
      <div className="step8-id-bottom"><div><small>Verified school record</small><strong>NEXUS AI DIGITAL ID</strong><small>Permanent QR · No expiry</small></div><img src={image} alt="Scannable permanent student QR code"/></div>
     </div>
    </article>
    <article className="step8-id-card step8-id-back">
     <div className="step8-id-head"><span>NEXUS <b>AI</b></span><span className="step8-school-line">STUDENT INFORMATION</span></div>
     <div className="step8-id-inner">
      <strong>STUDENT IDENTITY CARD</strong><p>Name: {card.student_name}</p><p>Class / Section: {card.class_code}</p><p>Parent / Guardian: On school record</p>
      <p>In case of loss, please return the card to the school office.</p><small>Never share passwords or personal contact information on a printed card.</small>
     </div>
    </article>
   </div>
   <div className="nexus-qr-actions step8-print-button"><button type="button" className="btn" aria-expanded={largeQr} onClick={()=>setLargeQr(v=>!v)}><QrCode size={18}/> {largeQr?'Close large QR':'Show large QR for attendance'}</button></div>
   {largeQr&&<section ref={qrView} className="nexus-student-qr-large step8-print-button"><h3>Scan my student ID</h3><img src={image} alt="Large scannable student ID QR code"/><strong>{card.student_name}</strong><p className="muted small">{card.roll_number||'—'} · {card.class_code} · Same permanent ID QR</p><button type="button" className="btn secondary" onClick={()=>setLargeQr(false)}>Close large QR</button></section>}
   {photoIssue&&<p className="callout" role="alert">{photoIssue}</p>}
   {!staff&&photoStatus==='ready'&&!photo&&<label className="step8-print-button">Add missing ID photo (consenting adult volunteer only)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={uploadExisting}/></label>}
   <div className="nexus-qr-actions step8-print-button"><button type="button" className="btn" disabled={busy||photoStatus==='error'} onClick={()=>window.print()}><Printer size={16}/> Print Card / Save as PDF</button>
    <a className="mini-btn" href={image} download="NEXUS-student-QR.png"><QrCode size={14}/> Download QR</a>
    <button type="button" className="mini-btn" disabled={busy} onClick={()=>void load(sid)}><RefreshCw size={14}/> Refresh</button>
    {profile.role==='admin'&&<button type="button" className="mini-btn" disabled={busy} onClick={replaceCard}>Replace lost QR</button>}
   </div>
   <p className="muted step8-warning">Use your digital or printed card each day. Keep it private. A teacher must verify you in person. The card stops working while the account is disabled or if Admin replaces it.</p>
  </>}
  {msg&&<p className="callout" role="status">{msg}</p>}
 </section>;
}

// Camera decoding runs locally via jsQR. Stop the camera after a scan,
// when the user leaves the page, or when a request to open the camera is cancelled.
export function CloudQrScanner({session,onSaved,roster=[]}){
 const feedback=useCloudAttendanceFeedback();
 const [selected,setSelected]=useState(''),[card,setCard]=useState(null),[qrImage,setQrImage]=useState(''),[cardBusy,setCardBusy]=useState(false),[cardMsg,setCardMsg]=useState('');
 const [manualStatus,setManualStatus]=useState('present'),[soundOn,setSoundOn]=useState(soundsEnabled);
 const [reportRevision,setReportRevision]=useState(0);
 const selectedStudent=roster.find(s=>s.student_id===selected);
 const cardGeneration=useRef(0);
 useEffect(()=>{if(!roster.some(s=>s.student_id===selected))setSelected(roster[0]?.student_id||'');},[roster,selected]);
 useEffect(()=>{
  const g=++cardGeneration.current;setCard(null);setQrImage('');setCardMsg('');setCardBusy(false);
  if(!selected)return()=>{cardGeneration.current++;};
  setCardBusy(true);
  (async()=>{try{
    const c=await getCloudCard(session,selected,false);
    const image=await QRCode.toDataURL(c.token,{width:260,margin:4,errorCorrectionLevel:'M',color:{dark:'#142236',light:'#ffffff'}});
    if(cardGeneration.current===g){setCard({...c,student_id:selected});setQrImage(image);}
   }catch(e){if(cardGeneration.current===g)setCardMsg(e.message||'Student QR unavailable.');}
   finally{if(cardGeneration.current===g)setCardBusy(false);}
  })();
  return()=>{cardGeneration.current++;};
 },[session,selected]);
 const activeCard=card?.student_id===selected?card:null;
 const refreshReports=()=>{setReportRevision(r=>r+1);onSaved?.();};
 async function copyQr(){
  if(!activeCard)return;
  try{await navigator.clipboard.writeText(activeCard.token);setCardMsg('QR text copied. Keep it private.');}
  catch{setCardMsg('Clipboard unavailable. Use Download QR instead.');}
 }
 
 const [input,setInput]=useState(''),[preview,setPreview]=useState(null),[verified,setVerified]=useState(false);
 const [busy,setBusy]=useState(false),[camera,setCamera]=useState(false),[msg,setMsg]=useState(''),[error,setError]=useState(false);
 const [devices,setDevices]=useState([]),[cameraDevice,setCameraDevice]=useState(''),[cameraInfo,setCameraInfo]=useState('');
 const starting=useRef(false);
 const autoAvailable=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';
 const [autoMode,setAutoMode]=useState(autoAvailable);
 const video=useRef(null),canvas=useRef(null),stream=useRef(null),frame=useRef(0),generation=useRef(0),alive=useRef(false),lock=useRef(false);
 useEffect(()=>{alive.current=true;void refreshCameras();return()=>{alive.current=false;stop(false);};},[]);
 async function refreshCameras(){try{const all=await navigator.mediaDevices?.enumerateDevices();if(alive.current&&all)setDevices(all.filter(d=>d.kind==='videoinput'&&d.deviceId));}catch{/* Devices may be hidden before camera permission. */}}
 function stop(update=true){
  generation.current++;cancelAnimationFrame(frame.current);frame.current=0;
  stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
  if(video.current)video.current.srcObject=null;
  if(update&&alive.current){setCamera(false);setCameraInfo('');}
 }
 function reset(){setPreview(null);setVerified(false);setMsg('');setError(false);}
 function edit(value){reset();setInput(value);}
 function showError(message){if(alive.current){setError(true);setMsg(message);}}
 async function inspect(raw){
  if(lock.current||!alive.current)return;
  const token=raw.trim();stop();reset();setInput(token);
  if(!validQrToken(token)){showError('Not a valid NEXUS student ID QR. Scan again.');return;}
  lock.current=true;setBusy(true);
  try{const result=await previewCloudQr(session,token);if(alive.current){setPreview({token,...result});if(result.existing_status)feedback.show('duplicate',result.student_name,result.existing_status,result.existing_method);}}
  catch(e){showError(e.message||'QR preview failed.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function automaticScan(token,g){
  if(lock.current||!alive.current||generation.current!==g)return;
  lock.current=true;setBusy(true);setMsg('');setError(false);
  try{
   const started=performance.now();
   const outcome=await processSupervisedQrFast({session,token,isActive:()=>alive.current&&generation.current===g,fast:fastSupervisedCloudQr,preview:previewCloudQr,confirm:confirmCloudQr});
   if(outcome.outcome==='cancelled'||!alive.current)return;
   const {row,result}=outcome;
   feedback.show(result.outcome,row.student_name,result.outcome==='duplicate'?result.existing_status:'present',result.existing_method);
   const elapsed=Math.round(performance.now()-started);
   setMsg((result.outcome==='saved'?row.student_name+' — Present saved automatically.':duplicateAttendanceText(result.existing_method,result.existing_status)+' — '+row.student_name+'. Existing record unchanged.')+' Online response: '+elapsed+' ms.');
   refreshReports();
  }catch(e){if(alive.current){stop();showError((e.message||'QR attendance could not be saved.')+' Check attendance before restarting.');}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function openCamera(){
  if(lock.current||starting.current||!alive.current)return;
  const automatic=autoAvailable&&autoMode;
  if(automatic&&!window.confirm('Start supervised automatic QR attendance? Only scan cards presented by physically present, authorized test participants. Each valid new live scan records Present. Stop the camera when finished.'))return;
  starting.current=true;feedback.start();stop();reset();setCamera(true);setCameraInfo('Requesting camera access…');
  const g=generation.current;
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS and permission. You can also upload a QR image.');
   const videoOptions={width:{ideal:1920},height:{ideal:1080},...(cameraDevice?{deviceId:{exact:cameraDevice}}:{facingMode:{ideal:'environment'}})};
   const s=await navigator.mediaDevices.getUserMedia({video:videoOptions,audio:false});
   if(!alive.current||generation.current!==g){s.getTracks().forEach(t=>t.stop());return;}
   stream.current=s;const v=video.current;
   if(!v){stop();throw Error('Camera view not ready. Try again.');}
   v.srcObject=s;await v.play();
   if(!alive.current||generation.current!==g)return;
   void refreshCameras();
   const track=s.getVideoTracks()[0];
   track?.addEventListener('ended',()=>{if(alive.current&&generation.current===g){stop();showError('Camera disconnected. Select a camera and restart.');}},{once:true});
   try{if(track?.getCapabilities?.().focusMode?.includes('continuous'))void track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{});}catch{/* Optional autofocus. */}
   let detector=null;
   try{if(typeof window.BarcodeDetector==='function')detector=new window.BarcodeDetector({formats:['qr_code']});}catch{/* Portable JS decoder below. */}
   let phase=0,last=0;const gate=createLiveQrGate();
   const scan=async now=>{
    if(!alive.current||generation.current!==g)return;
    try{
     if(v.readyState>=2&&v.videoWidth&&v.videoHeight&&now-last>=75){
      last=now;
      if(phase===0)setCameraInfo('Live QR scan · '+v.videoWidth+' × '+v.videoHeight+' · keep QR inside the guide');
      let token=null;
      if(detector&&phase%3===0){
       try{const results=await detector.detect(v);token=results.find(r=>validLiveToken(r.rawValue))?.rawValue?.trim()||null;}
       catch{detector=null;}
      }
      if(!alive.current||generation.current!==g)return;
      if(!token)token=decodeLiveFrame(v,canvas.current,jsQR,phase+1);
      phase++;
      if(automatic){if(gate(token,performance.now()))await automaticScan(token,g);}
      else if(token){void inspect(token);return;}
     }
     if(alive.current&&generation.current===g)frame.current=requestAnimationFrame(scan);
    }catch{if(alive.current&&generation.current===g){stop();showError('Camera decoding failed. Select another camera or upload a QR image.');}}
   };
   frame.current=requestAnimationFrame(scan);
  }catch(e){if(generation.current===g){stop();showError(e.name==='NotAllowedError'?'Camera permission denied. Allow access in browser settings and retry.':e.message||'Camera access failed.');}}
  finally{starting.current=false;}
 }
 async function scanImage(e){
  const file=e.target.files?.[0];e.target.value='';
  if(!file||lock.current)return;
  feedback.start();stop();reset();lock.current=true;setBusy(true);
  let token=null;
  try{
   if(!file.type.startsWith('image/')||file.size>12*1024*1024)throw Error('Choose an image under 12 MB.');
   const bitmap=await createImageBitmap(file);
   try{
    const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
    const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*ratio));c.height=Math.max(1,Math.round(bitmap.height*ratio));
    const context=c.getContext('2d');context.drawImage(bitmap,0,0,c.width,c.height);
    const pixels=context.getImageData(0,0,c.width,c.height);
    token=jsQR(pixels.data,c.width,c.height,{inversionAttempts:'attemptBoth'})?.data;
    if(!token)throw Error('No QR detected. Crop the image to the QR and retry.');
   }finally{bitmap.close();}
  }catch(e){showError(e.message||'Could not read image.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
  if(token&&alive.current)void inspect(token);
 }
 async function confirm(){
  if(!preview||!verified||preview.existing_status||lock.current)return;
  feedback.start();
  lock.current=true;setBusy(true);setMsg('');setError(false);
  try{
   const result=await confirmCloudQr(session,preview.token);
   if(alive.current){feedback.show(result.outcome,preview.student_name,result.outcome==='duplicate'?result.existing_status:'present',result.existing_method);setPreview(null);setVerified(false);setInput('');
    setMsg(result.outcome==='saved'?'Present attendance saved for '+result.date+'.':duplicateAttendanceText(result.existing_method,result.existing_status)+' for '+result.date+'. Existing record unchanged.');
    refreshReports();}
  }catch(e){if(alive.current){setPreview(null);setVerified(false);showError((e.message||'Attendance could not be confirmed.')+' Scan again to check current attendance.');}}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 async function manualMark(){
  if(!selectedStudent||lock.current||!alive.current)return;
  feedback.start();stop();reset();lock.current=true;setBusy(true);
  try{
   const result=await recordCloudAttendance(session,selected,manualStatus);
   if(alive.current){feedback.show(result.outcome,selectedStudent.student_name,result.outcome==='duplicate'?result.existing_status:manualStatus,result.existing_method);setInput('');setMsg(result.outcome==='saved'?selectedStudent.student_name+' — '+manualStatus.toUpperCase()+' saved for '+result.date+'.':duplicateAttendanceText(result.existing_method,result.existing_status)+' for '+result.date+'. Existing record unchanged.');refreshReports();}
  }catch(e){showError(e.message||'Manual attendance failed. Refresh before retrying.');}
  finally{lock.current=false;if(alive.current)setBusy(false);}
 }
 return <div className="nexus-qr-workspace">
  <div className="nexus-qr-layout">
   <section className="panel"><header className="panel-head"><h2>Student QR Card</h2><span className="badge">Permanent QR</span></header>
    <p className="muted small">Select a registered student. This is the same QR as the student's digital ID card.</p>
    <select aria-label="Select student for QR card" className="full-input" value={selected} disabled={busy||camera} onChange={e=>{setSelected(e.target.value);setCard(null);setQrImage('');setCardMsg('');reset();setInput('');}}>
     <option value="">Select student</option>{roster.map(s=><option key={s.student_id} value={s.student_id}>{s.student_name} — {s.class_code||'Unassigned'}</option>)}
    </select>
    <div className="nexus-qr-card-box">
     {activeCard&&qrImage?<><img src={qrImage} alt="Scannable permanent student QR code"/><strong>{activeCard.student_name}</strong><small>{activeCard.roll_number||'—'} · {activeCard.class_code}</small></>:<><QrCode size={50}/><strong>{cardBusy?'Loading secure QR…':'Select a student'}</strong></>}
    </div>
    {activeCard&&qrImage&&<div className="button-row" style={{marginTop:10}}><a className="mini-btn" href={qrImage} download="NEXUS-student-QR.png"><Download size={15}/> Download QR</a><button className="mini-btn" type="button" onClick={()=>void copyQr()}><Copy size={15}/> Copy QR text</button></div>}
    {cardMsg&&<p role="status" className="muted small">{cardMsg}</p>}
    <p className="callout">Keep the QR private. A QR can be copied, so scanning does not prove identity. Supervise live automatic scans in person; uploaded images and pasted text retain manual verification.</p>
   </section>
   <section className="panel"><header className="panel-head"><h2>Live QR Scanner</h2><span className="badge">Online</span></header>
    <div className="nexus-qr-scanner">
     <div className="nexus-qr-scanner-frame">
      <video ref={video} autoPlay muted playsInline style={{display:camera?'block':'none'}}/>{camera?<div className="nexus-qr-guide" aria-hidden="true"/>:<div className="nexus-qr-placeholder"><QrCode size={46}/><strong>Ready to Scan</strong><small>Use a real camera or upload a QR image</small></div>}
     </div>
     <canvas ref={canvas} hidden/>
     <label className="nexus-qr-image-upload">Camera source<select className="full-input" value={cameraDevice} disabled={busy||camera} onChange={e=>setCameraDevice(e.target.value)}><option value="">Automatic / rear camera</option>{devices.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label||'Camera '+(i+1)}</option>)}</select></label>
     {cameraInfo&&<p className="muted small" role="status">{cameraInfo}</p>}
     {autoAvailable&&<label className="nexus-qr-check"><input type="checkbox" checked={autoMode} disabled={camera||busy} onChange={e=>setAutoMode(e.target.checked)}/> Supervised automatic QR attendance (live camera only)</label>}
     <div className="button-row"><button type="button" className="btn" disabled={busy||camera} onClick={()=>void openCamera()}><Camera size={16}/> {autoAvailable&&autoMode?'Start automatic QR scanner':'Start Camera Scanner'}</button><button type="button" className="btn secondary" disabled={!camera} onClick={()=>stop()}>Stop Camera</button></div>
     <label className="nexus-qr-image-upload">Or scan a saved QR image<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={scanImage}/></label>
     <p className="muted small" role="status">{error&&msg?msg:camera?(autoMode&&autoAvailable?'Automatic live QR scanning. Present the next card after each result.':'Hold the full QR steady, avoid glare and slowly adjust distance.'):busy?'Checking online…':preview?'QR checked. Review the result in Attendance Controls below.':'Camera is off. Start the camera or upload a QR image.'}</p>
     <label className="nexus-qr-sound"><input type="checkbox" checked={soundOn} onChange={e=>{setSoundOn(e.target.checked);saveSoundPreference(e.target.checked);if(e.target.checked)feedback.start();}}/> Grocery-style beep on successful QR attendance</label>
     <p className="muted small">Sound plays after attendance is saved, never for failed or duplicate scans.</p>
    </div>
   </section>
  </div>
  <section className="panel"><header className="panel-head"><h2>Attendance Controls</h2></header>
   <form className="nexus-qr-control-row" onSubmit={e=>{e.preventDefault();feedback.start();void inspect(input);}}>
    <label>Paste / type QR text<input className="full-input" value={input} disabled={busy||camera} autoComplete="off" spellCheck={false} maxLength={256} placeholder="Scan or paste NEXUS QR value" onChange={e=>edit(e.target.value)}/></label>
    <button type="submit" className="btn" disabled={busy||camera||!input.trim()}><QrCode size={16}/> Verify QR</button>
   </form>
   {preview&&<div className="nexus-qr-preview">
    <h3><QrCode size={20}/> {preview.student_name}</h3>
    <div className="nexus-qr-preview-grid"><span>Student ID <strong>{preview.roll_number||'—'}</strong></span><span>Class <strong>{preview.class_code}</strong></span><span>School date <strong>{preview.date}</strong></span></div>
    {preview.existing_status?<p className="callout">{duplicateAttendanceText(preview.existing_method,preview.existing_status)}. Existing attendance cannot be overwritten by scanning.</p>:<>
     <label className="nexus-qr-check"><input type="checkbox" checked={verified} disabled={busy} onChange={e=>setVerified(e.target.checked)}/> I verified that this student is physically present.</label>
     <button type="button" className="btn" disabled={!verified||busy} onClick={()=>void confirm()}>{busy?'Saving…':'Confirm Present'}</button>
    </>}
    <button type="button" className="mini-btn" disabled={busy} onClick={()=>{setInput('');reset();}}>Clear scan</button>
   </div>}
   <div className="nexus-qr-control-row"><label>Manual attendance status<select className="full-input" value={manualStatus} disabled={busy||camera} onChange={e=>setManualStatus(e.target.value)}><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option></select></label>
    <button type="button" className="btn secondary" disabled={!selectedStudent||busy||camera} onClick={()=>void manualMark()}>Mark Selected Student Manually</button>
   </div>
   <p className="muted small">Selected student: <strong>{selectedStudent?.student_name||'None'}</strong>. QR, manual and face attendance use the same online record. Use the single-record Undo action below for today’s authorized test records; an audit is retained.</p>
   {busy&&<p className="muted" role="status">Checking online…</p>}
   {msg&&<p className="callout" role={error?'alert':'status'}>{msg}</p>}
  </section>
  <AttendanceHistory session={session} roster={roster} revision={reportRevision} onChanged={onSaved}/>
  {feedback.element}
 </div>;
}

export function AttendanceHistory({session,roster,revision,onChanged}){
 const [date,setDate]=useState(schoolToday),[filterClass,setFilterClass]=useState('all'),[records,setRecords]=useState(null),[error,setError]=useState(''),[refresh,setRefresh]=useState(0),[page,setPage]=useState(0);
 const [eligible,setEligible]=useState([]),[undoBusy,setUndoBusy]=useState(false),[undoNotice,setUndoNotice]=useState(''),[undoError,setUndoError]=useState(''),[eligError,setEligError]=useState('');
 const undoLock=useRef(false),historyAlive=useRef(false);
 useEffect(()=>{historyAlive.current=true;return()=>{historyAlive.current=false;};},[]);
 const classes=[...new Set(roster.map(s=>s.class_code).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 useEffect(()=>{let live=true,loading=false;setRecords(null);setEligible([]);setError('');setEligError('');setPage(0);
  if(!date)return()=>{live=false;};
  async function load(){
   if(loading||!live||undoLock.current)return;loading=true;
   try{
    const [report,actions]=await Promise.allSettled([readAttendanceDate(session,date),readUndoEligibility(session,date)]);
    if(live&&!undoLock.current){
     if(report.status==='fulfilled'){setRecords(report.value);setError('');}else{setRecords(null);setError(report.reason?.message||'Report unavailable.');}
     if(actions.status==='fulfilled'){setEligible(actions.value);setEligError('');}else{setEligible([]);setEligError(actions.reason?.message||'Undo unavailable.');}
    }
   }finally{loading=false;}
  }
  void load();const timer=setInterval(()=>void load(),15000);
  return()=>{live=false;clearInterval(timer);};
 },[session,date,revision,refresh]);
 useEffect(()=>{if(filterClass!=='all'&&!classes.includes(filterClass))setFilterClass('all');},[filterClass,classes.join('|')]);
 const visible=reportRows(records||[],roster,filterClass);
 const count=status=>visible.filter(a=>a.status===status).length;
 const lastPage=Math.max(0,Math.ceil(visible.length/25)-1);
 useEffect(()=>{if(page>lastPage)setPage(lastPage);},[page,lastPage]);
 const start=page*25;
 async function undoRow(row){
  if(undoLock.current||!eligible.includes(row.id)||row.attendance_date!==date)return;
  const label=row.student_name+' / '+row.attendance_date+' / '+row.status.toUpperCase()+' / '+(row.method||'Unknown method');
  if(!window.confirm('Undo this ONE staging test attendance entry?\n'+label+'\nThe original record and staff action remain in the audit log. You may mark this test student again. Any linked in-app alert will be corrected.'))return;
  undoLock.current=true;setUndoBusy(true);setUndoNotice('');setUndoError('');
  try{
   await undoTestAttendance(session,row.id);
   if(historyAlive.current){setRecords(old=>old?.filter(a=>a.id!==row.id)||[]);setEligible(old=>old.filter(id=>id!==row.id));setUndoNotice('Attendance undone for '+row.student_name+'. Audit retained. You can now mark the test entry again.');onChanged?.();}
  }catch(e){if(historyAlive.current)setUndoError(e.message||'Undo not completed. Refresh before retrying.');}
  finally{undoLock.current=false;if(historyAlive.current){setUndoBusy(false);setRefresh(n=>n+1);}}
 }
 function exportCsv(){
  if(!records||!date||undoBusy)return;
  const url=URL.createObjectURL(new Blob([attendanceCsv(visible)],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download='NEXUS_Attendance_'+date+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <section className="panel">
  <header className="panel-head nexus-qr-report-head"><h2>Attendance History &amp; Reports</h2><div className="button-row"><button className="mini-btn" type="button" disabled={undoBusy} onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={15}/> Refresh</button><button type="button" className="btn secondary" disabled={!records||!visible.length||undoBusy} onClick={exportCsv}><Download size={15}/> Export CSV</button></div></header>
  <div className="nexus-qr-filter-row"><label>Attendance date<input type="date" value={date} disabled={undoBusy} onChange={e=>{setDate(e.target.value);setRecords(null);setPage(0);setUndoNotice('');setUndoError('');}}/></label><label>Class<select value={filterClass} disabled={undoBusy} onChange={e=>{setFilterClass(e.target.value);setPage(0);}}><option value="all">All visible classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label></div>
  <div className="nexus-qr-stats">{[[visible.length,'Total Records'],[count('present'),'Present'],[count('late'),'Late'],[count('absent'),'Absent']].map(([value,label])=><div key={label}><strong>{records?value:'—'}</strong><span>{label}</span></div>)}</div>
  {error&&<p role="alert" className="callout">{error}</p>}
  {eligError&&<p className="muted small" role="status">{eligError}</p>}
  {undoError&&<p role="alert" className="callout">{undoError}</p>}{undoNotice&&<p role="status" className="callout">{undoNotice}</p>}
  {!records&&!error&&<p role="status" className="muted">{date?'Loading date-wise attendance…':'Select a date.'}</p>}
  {records&&<><div className="table-wrap"><table><thead><tr><th>Student</th><th>Roll</th><th>Class</th><th>Date</th><th>Status</th><th>Method</th><th>Test action</th></tr></thead><tbody>{visible.slice(start,start+25).map(a=><tr key={a.id}><td>{a.student_name}</td><td>{a.roll_number||'—'}</td><td>{a.class_code||'—'}</td><td>{a.attendance_date}</td><td><span className={'nexus-qr-status-badge '+a.status}>{a.status.toUpperCase()}</span></td><td>{a.method||'—'}</td><td>{eligible.includes(a.id)?<button type="button" className="mini-btn danger" disabled={undoBusy} onClick={()=>void undoRow(a)}>Undo</button>:<span className="muted small">—</span>}</td></tr>)}</tbody></table>{!visible.length&&<p className="muted small">No records for this date and class. Choose another date or mark attendance.</p>}</div>
   {visible.length>25&&<div className="button-row"><button className="mini-btn" type="button" disabled={!page} onClick={()=>setPage(n=>n-1)}>Previous</button><span className="muted small">{start+1}–{Math.min(start+25,visible.length)} of {visible.length}</span><button className="mini-btn" type="button" disabled={start+25>=visible.length} onClick={()=>setPage(n=>n+1)}>Next</button></div>}</>}
  <p className="muted small">Undo is for today’s online test entries only: Admin within authorized scope, teachers for their own entries. The original row and staff action stay in the audit log; no date/class reset. Class labels follow the current authorized roster.</p>
 </section>;
}
