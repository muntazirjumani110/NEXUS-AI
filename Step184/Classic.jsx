/** NEXUS AI Step 17 - Faster live face detection + explicit auto attendance DEMO.
 * Live-camera auto marking uses two separate, strict candidate scans for consenting
 * ADULT demo volunteers. This does not test liveness or secure school attendance.
 * Staff review and corrections remain available; photo uploads never auto-mark.
 */
import {startGuard,observe,concern} from '../src/step17.js';
import React,{useEffect,useRef,useState} from 'react';
import {Camera,ScanFace,ShieldAlert,UserCheck,UserRoundX,RefreshCw,ImagePlus} from 'lucide-react';
import '../src/step10-ai.css';
import {nextAutoEvidence, AUTO_MIN_SCAN_SEPARATION_MS, AUTO_STREAK_TARGET, AUTO_DISTANCE_LIMIT} from '../src/step15-auto';
import {soundsEnabled,saveSoundPreference,unlockSounds,playScanSound} from '../src/step15-sounds';

const MAX_IMAGE=12*1024*1024;
const ACCEPTED=['image/jpeg','image/png','image/webp'];
const SOURCE_WARNING='Similarity does NOT prove identity. Liveness is unverified; a photo/video could spoof this local demo. Review any doubtful match.';
const feedback=async response=>{
  const payload=await response.json().catch(()=>({}));
  if(response.status===403)throw Error('Open the browser launched by Step184/START.cmd and sign in as admin.');
  if(!response.ok){
    const detail=typeof payload.detail==='string'?payload.detail:Array.isArray(payload.detail)?payload.detail.map(e=>e.msg).join('; '):'Unexpected server response';
    throw Error(`HTTP ${response.status}: ${detail}`);
  }
  return payload;
};

export default function FaceAttendance({isAdmin=false,students,onConfirmed,onFlag,externalStream,onCheckMarked}){
  const [previewMs,setPreviewMs]=useState(null);
  const [editRoll,setEditRoll]=useState('');
  const [notice,setNotice]=useState('');
  const editor=useRef(null);
  // The local launcher authorizes the browser via a session cookie.
  function authHeaders(){
    if(!isAdmin)throw Error('Admin required');
    return {'X-Local-Face':'1'};
  }
  function selectEnrollment(roll){
    stop();
    setEditRoll(roll);setEnrollPhotos([]);setConsent(false);
    editor.current?.scrollIntoView({block:'center'});
  }
  async function removeEnrollment(item){
    if(!isAdmin||busy||scanBusy.current)return;
    const roll=item.student_id;
    if(!window.confirm('Delete ALL face samples ('+item.sample_count+') for '+roll+'? This cannot be undone. Student profile and attendance will stay.'))return;
    try{
      const headers=authHeaders();
      stop();scanBusy.current=true;setBusy(true);
      const result=await feedback(await fetch('/api/face/enroll/'+encodeURIComponent(roll),{method:'DELETE',headers}));
      if(typeof result.deleted!=='boolean')throw Error('Deletion was not confirmed. Refresh the list.');
      setNotice(roll+(result.deleted?' • Face enrollment deleted.':' • Already removed.'));
      setEditRoll('');setEnrollPhotos([]);setConsent(false);
      await refreshEnrollments();
    }catch(e){setNotice(e.message);}
    finally{scanBusy.current=false;setBusy(false);}
  }
  const [studentId,setStudentId]=useState(students[0]?.id||'');
  const targetRoll=editRoll||students.find(s=>s.id===studentId)?.rollNumber||studentId;
  const [consent,setConsent]=useState(false);
  const [active,setActive]=useState(false);
  const [source,setSource]=useState('laptop');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('Start the camera, then look for the blue preview box.');
  const [candidate,setCandidate]=useState(null);
  const [similarity,setSimilarity]=useState(null);
  const [autoDiagnostic,setAutoDiagnostic]=useState('No automatic recognition attempted yet.');
  const [faceBoxes,setFaceBoxes]=useState([]);
  const [primaryIndex,setPrimaryIndex]=useState(null);
  const [ignoredCount,setIgnoredCount]=useState(0);
  const [faceReady,setFaceReady]=useState(false);
  const [detectionStatus,setDetectionStatus]=useState('Camera off');
  const [overlayStyle,setOverlayStyle]=useState({left:0,top:0,width:'100%',height:'100%'});

  const [enrollPhotos,setEnrollPhotos]=useState([]);
  const [liveScan,setLiveScan]=useState(false);
  const [autoMode,setAutoMode]=useState(true);
  const [soundOn,setSoundOn]=useState(soundsEnabled);
  const [serverState,setServerState]=useState('Not checked');
  const [enrolled,setEnrolled]=useState([]);
  const [enrollmentError,setEnrollmentError]=useState('');
  const [enrollmentsLoaded,setEnrollmentsLoaded]=useState(false);
  const video=useRef(null);
  const stream=useRef(null);
  const borrowed=useRef(false);
  const cameraPanel=useRef(null);
  const canvas=useRef(null);
  const detectBusy=useRef(false);
  const scanBusy=useRef(false);
  const stable=useRef(0);
  const readyNotified=useRef(false);
  const guard=useRef(null);
  const [strict,setStrict]=useState(false);
  const [prompt,setPrompt]=useState('');
  const [timing,setTiming]=useState('');
  const autoEvidence=useRef(null);
  // Hold identified review cases until the operator leaves the page.
  const held=useRef(new Map());
  const [receipt,record]=useState(null);
  function outcomeFor(person,outcome){
    if(['saved','duplicate'].includes(outcome?.status))
      record({id:person.id,name:person.name,status:outcome.status});
  }
  const retryAt=useRef(0);
  function reviewScan(reason,person){
    const priorId=autoEvidence.current?.studentId;
    if(priorId)held.current.set(priorId,reason);
    if(person)held.current.set(person.id,reason);
    guard.current=null;autoEvidence.current=null;setPrompt('');
    // A review invalidates evidence, not the independent camera readiness.
    retryAt.current=Date.now()+1000;
    const ids=[...new Set([priorId,person?.id].filter(Boolean))];
    const rolls=ids.map(id=>students.find(s=>s.id===id)?.rollNumber||id);
    const note=reason+(rolls.length?' · '+rolls.join(', '):'');
    setAutoDiagnostic(note+' · Staff review required. Scanning continues.');
    setMessage('Staff review required: '+note);
    maybeFlag(note);
  }
  const sessionEpoch=useRef(0);
  const lastFlag=useRef({reason:'',time:0});
  const onConfirmedLatest=useRef(onConfirmed);
  const onFlagLatest=useRef(onFlag);
  const onCheckMarkedLatest=useRef(onCheckMarked);
  useEffect(()=>{onConfirmedLatest.current=onConfirmed;onFlagLatest.current=onFlag;onCheckMarkedLatest.current=onCheckMarked;},[onConfirmed,onFlag,onCheckMarked]);
  useEffect(()=>()=>{sessionEpoch.current+=1;},[]);

  useEffect(()=>{if(!students.some(s=>s.id===studentId))setStudentId(students[0]?.id||'')},[students,studentId]);
  useEffect(()=>()=>{sessionEpoch.current+=1;if(!borrowed.current)stream.current?.getTracks().forEach(t=>t.stop());stream.current=null},[]);
  useEffect(()=>{if(active&&borrowed.current&&!externalStream)stop();},[active,externalStream]);

  async function refreshEnrollments(){
    try{
      const data=await feedback(await fetch('/api/face/enrollments'));
      setEnrolled(Array.isArray(data.enrollments)?data.enrollments:[]);
      setEnrollmentError('');setEnrollmentsLoaded(true);
    }catch(error){setEnrollmentError('Start Python backend for enrollment list: '+(error.message||''));}
  }
  useEffect(()=>{refreshEnrollments()},[]);

  async function checkServer(){
    setServerState('Checking...');
    try{
      const info=await feedback(await fetch('/api/health'));
      setServerState(`Online · ${info.face_detector||'OpenCV detector'} · FaceNet512 ${info.face_recognition_installed?'installed':'not installed'}`);
      if(info.status==='ok')await refreshEnrollments();
    }catch(error){setServerState('Offline. Start Python backend on 127.0.0.1:8000 · '+error.message);}
  }

  function stop(){
    sessionEpoch.current+=1;
    guard.current=null;setPrompt('');autoEvidence.current=null;
    record(null);setAutoDiagnostic('Camera stopped.');
    readyNotified.current=false;
    setLiveScan(false);
    if(!borrowed.current)stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;borrowed.current=false;
    if(video.current){video.current.pause();video.current.srcObject=null;}
    stable.current=0;setFaceReady(false);setActive(false);
    setCandidate(null);setSimilarity(null);setFaceBoxes([]);setPrimaryIndex(null);
  }
  async function start(){
    unlockSounds(); // User gesture lets browser play short attendance sounds.
    if(source==='mobile'&&!externalStream){setMessage('Connect your phone first in Mobile Camera Connect.');return;}
    if(source==='laptop'&&!navigator.mediaDevices?.getUserMedia){setMessage('Camera needs http://localhost or HTTPS.');return;}
    try{
      stop();
      const remote=source==='mobile';
      const feed=remote?externalStream:await navigator.mediaDevices.getUserMedia({video:{width:{ideal:960},height:{ideal:720},facingMode:'user'},audio:false});
      borrowed.current=remote;stream.current=feed;
      if(video.current){video.current.srcObject=feed;await video.current.play();}
      setActive(true);setCandidate(null);
      setMessage((remote?'MOBILE CAMERA':'LAPTOP CAMERA')+' ON. One foreground face needed. Face attendance on phone video is processed here on the laptop.');
    }catch(error){setMessage('Camera unavailable: '+(error.message||'Check permissions'));}
  }

  useEffect(()=>{
    if(!active){setDetectionStatus('Camera off');setFaceBoxes([]);setPrimaryIndex(null);return;}
    let cancelled=false;
    const tiny=document.createElement('canvas');
    const sample=document.createElement('canvas');
    sample.width=sample.height=16;
    const pixels=sample.getContext('2d',{willReadFrequently:true});
    const controller=new AbortController();
    let timer, retry=0;
    const tick=async()=>{
      if(cancelled||detectBusy.current||scanBusy.current||!video.current||video.current.readyState<2)return;
      detectBusy.current=true;
      const sent=performance.now();
      try{
        const player=video.current;
        const height=Math.max(1,Math.round((player.videoHeight||360)*480/(player.videoWidth||640)));
        if(tiny.width!==480)tiny.width=480;
        if(tiny.height!==height)tiny.height=height;
        tiny.getContext('2d').drawImage(player,0,0,tiny.width,tiny.height);
        const jpeg=await new Promise(resolve=>tiny.toBlob(resolve,'image/jpeg',.71));
        if(!jpeg)return;
        const body=new FormData();body.append('image',jpeg,'preview.jpg');
        const report=await feedback(await fetch('/api/face/detect',{method:'POST',body,signal:controller.signal}));
        if(cancelled||scanBusy.current)return;
        retry=0;setPreviewMs(Math.round(performance.now()-sent));
        const ready=report.face_state==='one_primary'&&report.count===1;
        // Reuse the exact preview that was sent. No additional HTTP or model calls.
        const g=guard.current;
        if(g){
          if(!ready||report.count!==1){
            reviewScan('Interrupted single-face scan. Verify in person.');


          }else{
            const b=report.boxes[report.primary_index];
            pixels.drawImage(tiny,b.x*tiny.width,b.y*tiny.height,b.width*tiny.width,b.height*tiny.height,0,0,16,16);
            observe(g,b,pixels.getImageData(0,0,16,16).data.filter((_,i)=>i%4===1));
            if(g.strict&&g.moved)setPrompt(g.returned?'Movement complete':'Return to center');
          }
        }
        stable.current=ready?Math.min(3,stable.current+1):0;
        const stableFace=stable.current>=2;
        setFaceReady(stableFace);
        if(stableFace && !readyNotified.current){
          readyNotified.current=true;
          playScanSound('face-ready',soundOn);
        } else if(!ready) {
          readyNotified.current=false;
          guard.current=null;setPrompt('');autoEvidence.current=null; // Do not combine matches across no-face intervals.
           // Never keep a stale candidate after the face disappears.
        }
        setFaceBoxes(report.boxes||[]);
        setPrimaryIndex(report.primary_index??null);
        setIgnoredCount(report.ignored_background_faces||0);
        setDetectionStatus(ready?(stable.current>=2?'Face ready — centered':'Face found — hold steady'):report.reason||'No face');
        // Object-fit:contain adds video letterbox; align overlay to actual drawn pixels.
        const outer=cameraPanel.current?.getBoundingClientRect();
        if(outer){
          const scale=Math.min(outer.width/player.videoWidth,outer.height/player.videoHeight);
          const drawW=player.videoWidth*scale,drawH=player.videoHeight*scale;
          setOverlayStyle({left:(outer.width-drawW)/2,top:(outer.height-drawH)/2,width:drawW,height:drawH});
        }
      }catch(error){if(!cancelled){retry=800;stable.current=0;readyNotified.current=false;guard.current=null;setPrompt('');autoEvidence.current=null;setFaceReady(false);setFaceBoxes([]);setPrimaryIndex(null);setDetectionStatus('Detector error: '+error.message);}}
      finally{detectBusy.current=false;}
    };
    // Only schedule the next preview once the last one has finished.
    async function preview(){
      const start=performance.now();
      await tick();
      if(!cancelled)timer=setTimeout(preview,retry||Math.max(35,120-(performance.now()-start)));
    }
    preview();
    return()=>{cancelled=true;clearTimeout(timer);controller.abort();};
  },[active,soundOn]);

  // Recognition is the slower, separate step; never launch overlapping requests.
  // Even when "Full Auto" is selected, uploaded test photos cannot trigger marking.
  useEffect(()=>{
    if(!active||!liveScan||!consent||busy||candidate||!faceReady)return;
    // Start quickly on a new subject. Keep the independent evidence interval.
    const prior=autoEvidence.current;
    const delay=prior ? Math.max(0,AUTO_MIN_SCAN_SEPARATION_MS+5-(Date.now()-prior.seenAt)) : Math.max(35,retryAt.current-Date.now());
    const run=()=>{
      if(scanBusy.current || stable.current<2){
        timer=setTimeout(run,100);
        return;
      }

      const currentPrior=autoEvidence.current;

      if(prior!==currentPrior){
        // Do not reuse stale recognition evidence.
        const wait=currentPrior
          ? Math.max(0,AUTO_MIN_SCAN_SEPARATION_MS+5-(Date.now()-currentPrior.seenAt))
          : Math.max(0,retryAt.current-Date.now());

        if(wait>0){
          timer=setTimeout(run,Math.max(75,wait));
          return;
        }
      }

      const priorForScan=autoEvidence.current;
      const g=guard.current;
      // Do not send scan two before two independent preview responses.
      if(priorForScan && g && !g.error && g.frames<2 && performance.now()-g.now<5500){
        timer=setTimeout(run,75);return;
      }
      if(priorForScan&&g?.strict&&!g.returned&&!g.error&&performance.now()-g.now<5500){
        timer=setTimeout(run,80);return;
      }
      submit('identify',{live:true});
    };
    let timer=setTimeout(run,delay);
    return()=>clearTimeout(timer);
  },[active,liveScan,consent,busy,candidate,faceReady,autoMode]);

  async function captureFrame(){

    const player=video.current, target=canvas.current;
    if(!stream.current||!player||player.readyState<2||!player.videoWidth)throw Error('Camera is not ready. Start the camera.');
    target.width=Math.min(960,player.videoWidth);
    target.height=Math.max(1,Math.round(player.videoHeight*target.width/player.videoWidth));
    target.getContext('2d').drawImage(player,0,0,target.width,target.height);
    const blob=await new Promise(resolve=>target.toBlob(resolve,'image/jpeg',.88));
    if(!blob)throw Error('Could not capture camera image.');
    return blob;
  }

  function addPhotos(event){
    const incoming=Array.from(event.target.files||[]);
    event.target.value='';
    const valid=incoming.filter(f=>ACCEPTED.includes(f.type)&&f.size<=MAX_IMAGE);
    const rejected=incoming.length-valid.length;
    setEnrollPhotos(current=>{
      const next=[...current];
      for(const file of valid){
        if(next.length>=5)break;
        if(!next.some(f=>f.name===file.name&&f.size===file.size&&f.lastModified===file.lastModified))next.push(file);
      }
      return next;
    });
    setMessage(rejected?'Some photos were skipped. Only JPG/PNG/WebP up to 12 MB.':'Photo(s) queued. Use Add Next Photo to save each one; existing samples are preserved.');
  }

  function maybeFlag(reason){
    const now=Date.now();
    if(lastFlag.current.reason===reason&&now-lastFlag.current.time<30000)return;
    lastFlag.current={reason,time:now};
    onFlagLatest.current?.(reason);
  }

  async function submit(mode,options={}){
    if(scanBusy.current)return;
    if(!consent){setMessage('Confirm informed adult-volunteer consent first.');return;}
    if(mode!=='identify'&&(!isAdmin||!targetRoll)){setMessage('Choose a demo student record first.');return;}
    if(mode==='identify'&&!active){setMessage('Start the camera first.');return;}
    if(mode==='identify'&&active&&!faceReady){setMessage('Wait for a stable single face; move closer and face the lens.');return;}
    if(mode==='replace'&&(enrollPhotos.length<2||enrollPhotos.length>5)){setMessage('Select 2–5 different images first.');return;}
    if(mode==='enroll'&&!enrollPhotos.length&&!active){setMessage('Add a face photo or start the camera.');return;}
    if(mode==='replace'&&!window.confirm('Replace ALL saved face templates for '+targetRoll+' after the batch passes validation?'))return;
    const scanStart=performance.now();
    const epoch=sessionEpoch.current;
    const autoLive=Boolean(options.live && active && autoMode && mode==='identify');
    scanBusy.current=true;setBusy(true);
    if(!options.live){setCandidate(null);setSimilarity(null);guard.current=null;setPrompt('');autoEvidence.current=null;}
    setMessage(mode==='identify'?'Analyzing the primary face only...':'Checking enrollment photo...');
    try{
      const body=new FormData();
      let endpoint;
      if(mode==='identify'){
        endpoint='identify';body.append('image',await captureFrame(),'recognize-frame.jpg');
      }else if(mode==='replace'){
        endpoint='enroll-multi';enrollPhotos.forEach(f=>body.append('images',f,f.name));
      }else{
        endpoint='enroll-add';
        const item=enrollPhotos.length?enrollPhotos[0]:await captureFrame();
        body.append('image',item,item.name||'camera.jpg');
      }
      if(mode!=='identify'){
        const selected=students.find(s=>s.id===studentId);
        body.append('student_id',targetRoll);
        body.append('consent_confirmed','true');
      }
      // Only live Admin demo scans request cloud evidence; ordinary recognition is unchanged.
      const cloudEligible=autoLive&&consent&&isAdmin&&window.nexus184Launch===true;
      const reqHeaders=mode==='identify'?(cloudEligible?{'X-Local-Face':'1'}:{}):authHeaders();
      let response=await fetch('/api/face/'+endpoint,{method:'POST',body,headers:reqHeaders});
      if(cloudEligible&&response.status===403){
        // Expired local launcher authorization must not break Classic local attendance.
        response=await fetch('/api/face/'+endpoint,{method:'POST',body});
      }
      const result=await feedback(response);
      if(epoch!==sessionEpoch.current)return; // Camera stopped/mode changed: discard stale identification.
      if(mode==='identify')setTiming('Detect '+(result.detect_ms??'–')+' ms · FaceNet '+(result.embed_ms??'–')+' ms · Match incl. fallback '+(result.match_ms??'–')+' ms · Request incl. capture '+Math.round(performance.now()-scanStart)+' ms');
      if(mode==='enroll'||mode==='replace'){
        if(mode==='replace')setEnrollPhotos([]);
        else if(enrollPhotos.length)setEnrollPhotos(prev=>prev.slice(1));
        await refreshEnrollments();
        setMessage(`Saved ${result.samples_enrolled||1} sample(s) for ${result.student_id}. Existing records preserved for single-photo additions. ${SOURCE_WARNING}`);
      }else if(result.status==='candidate_for_staff_review'){
        const person=students.find(s=>s.id===result.candidate_id||s.rollNumber===result.candidate_id);
        if(!person){
          if(autoLive){reviewScan('Candidate outside allowed class');return;}
          setLiveScan(false);setMessage('Candidate outside the permitted class: staff review required.');
          maybeFlag('Candidate outside allowed student class');
        }else if(autoLive){
          // LIVE CAMERA ONLY. Two separate candidate scans, strict distance,
          // >=2 enrolled samples, and a stable single primary face are required.
          if(onCheckMarkedLatest.current?.(person.id)){
            retryAt.current=Date.now()+650;
            guard.current=null;setPrompt('');autoEvidence.current=null;
            
            setAutoDiagnostic(`${person.name}: already processed today. No duplicate attendance.`);
            setMessage(`${person.name}: attendance already submitted today. Next person please.`);
          }else if(held.current.has(person.id)){
            guard.current=null;autoEvidence.current=null;setPrompt('');
            retryAt.current=Date.now()+1400;
            setAutoDiagnostic(held.current.get(person.id)+' · Held. Pause and use Identify Once for staff review.');
            setMessage(
              person.name+': Staff review required - '+
              held.current.get(person.id)+
              '. Pause and use Identify Once for manual review.'
            );
          }else{
            const evidence=nextAutoEvidence(autoEvidence.current,result,person.id);
            const prior=autoEvidence.current;
            const issue=result.ignored_background_faces||!result.face_box?'Single face required':
              prior&&prior.studentId!==person.id?'Identity changed between scans':
              prior?concern(guard.current):'';
            if(issue||evidence.state==='review'){
              const reason=issue||(Number(result.sample_count)<2?'Classic needs at least 2 enrolled samples for this roll':evidence.reason);
              reviewScan(reason,person);




              return;
            }
            autoEvidence.current={...evidence,cloudTicket:evidence.seenAt===prior?.seenAt?prior?.cloudTicket:result.cloud_demo_ticket};
            if(evidence.state==='ready'){
              guard.current=null;setPrompt('');autoEvidence.current=null;
              
              setAutoDiagnostic(`${person.name}: 2 separate strong live scans; auto-save attempted. Similarity ${result.similarity_score_percent ?? 'n/a'}% (not identity probability).`);
              const outcome=onConfirmedLatest.current?.(person.id,{automatic:true});
              outcomeFor(person,outcome);
              if(outcome?.status==='saved'){
                if(cloudEligible&&prior?.cloudTicket&&result.cloud_demo_ticket){
                  // UI guard and local save have both passed. Server independently
                  // verifies both one-use matching tickets before queuing demo sync.
                  fetch('/api/face/auto-sync',{method:'POST',headers:{'X-Local-Face':'1','Content-Type':'application/json'},
                    body:JSON.stringify({first_ticket:prior.cloudTicket,second_ticket:result.cloud_demo_ticket})})
                    .then(r=>{if(!r.ok)console.warn('Classic cloud demo sync not confirmed; use cloud review.');})
                    .catch(()=>console.warn('Classic cloud demo sync unavailable; use cloud review.'));
                }
                playScanSound('attendance-saved',soundOn);
                setMessage(`${person.name}: PRESENT saved automatically (DEMO). Next face may enter. Liveness NOT verified.`);
              }else if(outcome?.status==='duplicate'){
                setMessage(`${person.name}: Already Present via ${outcome.record?.method||'other scan'}. No duplicate created. Use Undo for a new test.`);
              }else{
                reviewScan('Automatic save failed. Check attendance records',person);


              }
            }else if(evidence.state==='checking'){
              
              setAutoDiagnostic(`${person.name}: strong scan ${evidence.count}/${AUTO_STREAK_TARGET}, cosine distance ${result.distance ?? 'n/a'} (strict limit ${AUTO_DISTANCE_LIMIT}).`);
              const dir=crypto.getRandomValues(new Uint8Array(1))[0]%2?1:-1;
              guard.current=startGuard(result.face_box,strict,dir);
              setPrompt(strict?(dir>0?'Move slightly DOWN, then back':'Move slightly UP, then back'):'Checking preview frames');
              setMessage('First strong match. Keep one face in view.');
            }
          }
        }else{
          guard.current=null;setPrompt('');autoEvidence.current=null;
          
          setCandidate(person);
          setSimilarity(result.similarity_score_percent??null);
          setMessage(`Possible match: ${person.name}. ${result.ignored_background_faces?'Ignored '+result.ignored_background_faces+' small background face(s). ':''}${SOURCE_WARNING}`);
          setLiveScan(false);
        }
      }else{
        if(autoLive){reviewScan(result.review_flag||result.reason||'Unrecognized face');return;}
        guard.current=null;setPrompt('');autoEvidence.current=null;




        setMessage((result.match_label?result.match_label+': ':'')+(result.reason||'No reliable match. Staff review required.'));
        // Unknown/ambiguous remains an auditable staff-review case, throttled to
        // avoid creating an alert for every frame while auto mode is active.
        maybeFlag(result.review_flag||result.reason||'Unknown face');
      }
    }catch(error){if(epoch===sessionEpoch.current){if(autoLive){reviewScan('Analysis interrupted: '+error.message);retryAt.current=Date.now()+1500;}else setMessage(error.message||'Camera analysis failed.');}}
    finally{scanBusy.current=false;setBusy(false);}
  }

  function confirm(){
    if(!candidate||!consent)return;
    if(!window.confirm(`I have PERSONALLY verified ${candidate.name}. Face matching did not verify liveness. Mark attendance?`))return;
    const outcome=onConfirmedLatest.current?.(candidate.id,{automatic:false});
    outcomeFor(candidate,outcome);
    if(outcome?.status==='saved')playScanSound('attendance-saved',soundOn);
    setCandidate(null);setSimilarity(null);
    setMessage(outcome?.status==='saved'?'Verified attendance saved.':outcome?.status==='duplicate'?`Already Present via ${outcome.record?.method||'other scan'}; Undo on either attendance screen to retest.`:'Staff verification could not save attendance.');
  }

  return <section className="panel step10-ai">
    <div className="step10-header"><ScanFace size={25}/><div><h2>Live Face Attendance · 18.4 Classic</h2><p className="muted small">Fast primary-face preview · FaceNet512 matching · Optional adult-only automatic demo</p></div></div>
    <p className="callout"><strong>Local adult-volunteer demo ONLY.</strong> Auto attendance is not secure for real students: photo/video spoofing and liveness detection are NOT validated; similarity thresholds are not calibrated. School deployment needs approval, explicit consent, a secure backend and human correction/review.</p>
    <div className="step10-camera" ref={cameraPanel}>
      <video ref={video} autoPlay muted playsInline style={{display:active?'block':'none'}}/>
      {active&&<div className="step12-box-layer" style={overlayStyle} aria-hidden="true">{faceBoxes.map((box,index)=>index===primaryIndex?<div key={index} className="step12-face-box" style={{borderColor:"#38bdf8",boxShadow:"0 0 0 1px #172942",left:(box.x*100)+'%',top:(box.y*100)+'%',width:(box.width*100)+'%',height:(box.height*100)+'%'}} />:null)}</div>}
      {!active&&<div className="step10-camera-empty"><Camera size={36}/><span>Camera is off</span></div>}
    </div>
    {active&&<p>Blue outline · camera preview only. Check the record below for attendance.</p>}
    {receipt&&onCheckMarked?.(receipt.id)&&<p role="status" style={{fontWeight:700,color:'#086342'}}>Last confirmed record · {receipt.name} · {receipt.status==='saved'?'Present saved':'Already present'}</p>}
    {prompt&&<div role="status" className="callout"><strong>{prompt}</strong></div>}
    {timing&&<p className="muted small">{timing}</p>}
    <label className="step10-consent"><input type="checkbox" disabled={liveScan||busy} checked={strict} onChange={e=>setStrict(e.target.checked)}/>Random movement challenge (optional, adds response time)</label>
    <p className="muted small">Fast mode screens for frozen or repeated frames. Moving photos and video can pass either check.</p>
    <canvas ref={canvas} style={{display:'none'}}/>
    <label className="step10-label">Camera source
      <select className="full-input" value={source} onChange={e=>{if(active)stop();setSource(e.target.value)}}>
        <option value="laptop">Laptop webcam</option>
        <option value="mobile">Connected Android/iPhone video {externalStream?'(ready)':'(not connected)'}</option>
      </select>
    </label>
    <div className="button-row"><button type="button" className="btn" onClick={start} disabled={active||busy}><Camera size={16}/> Start Face Camera</button><button type="button" className="btn secondary" onClick={stop} disabled={!active}>Stop Camera</button><button type="button" className="mini-btn" onClick={checkServer} disabled={busy}>Check AI Server</button></div>
    <div className="step15-toolbar">
      <label className="step10-consent"><input type="checkbox" checked={autoMode} onChange={event=>{sessionEpoch.current+=1;guard.current=null;setPrompt('');autoEvidence.current=null;setAutoMode(event.target.checked);setLiveScan(false);setCandidate(null);setAutoDiagnostic('Mode changed. Start a new live scan.');setMessage(event.target.checked?'Full Auto DEMO selected; click Start to enable.':'Manual Review selected; click Start to enable.');}}/><span>Full Auto Attendance (adult demo only)</span></label>
      <label className="step10-consent"><input type="checkbox" checked={soundOn} onChange={event=>{const next=event.target.checked;setSoundOn(next);saveSoundPreference(next);if(next)unlockSounds();}}/><span>Professional scan sounds</span></label>
      <div className="button-row"><button type="button" className="btn" disabled={!active||!consent||(!liveScan&&busy)} onClick={()=>{unlockSounds();if(liveScan)sessionEpoch.current+=1;guard.current=null;setPrompt('');autoEvidence.current=null;setLiveScan(prev=>!prev);setCandidate(null);setAutoDiagnostic(liveScan?'Auto scan paused.':'Waiting for a stable face and two strict independent scans.');setMessage(liveScan?'Live attendance paused.':autoMode?'Full Auto DEMO ON: two strict matching scans will mark attendance without a button. Experimental frame checks only.':'Manual Live Scan ON: teacher approval required.');}}>{liveScan?'Pause Live Scan':autoMode?'Start Full Auto Attendance':'Start Manual Live Scan'}</button>
      <span className="muted small">{liveScan?(autoMode?'FULL AUTO DEMO ON':'MANUAL SCAN ON'):'Live scan OFF'} · {detectionStatus}{active&&previewMs!==null?' · Preview '+previewMs+' ms':''}{ignoredCount?' · '+ignoredCount+' small background face(s) ignored':''}</span></div>
    </div>
    <p className="muted small" role="status">AI Server: {serverState}</p>

    <p className="muted small">Recognition source: {active?'LIVE CAMERA':'Camera is off'}</p>
    {isAdmin&&<div ref={editor}>
      {editRoll&&<div className="callout">Editing {editRoll} · Add a sample or replace all with 2–5 photos. <button type="button" className="mini-btn" disabled={busy} onClick={()=>selectEnrollment('')}>Finish editing</button></div>}
    <label className="step10-label">Upload Face Samples (up to 5 photos)
      <input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos}/>
    </label>
    <div className="step13-upload-list"><strong>Queued photos: {enrollPhotos.length}/5</strong>{enrollPhotos.map((file,index)=><div key={`${file.name}-${index}`}><span>{index+1}. {file.name}</span><button type="button" className="mini-btn" onClick={()=>setEnrollPhotos(prev=>prev.filter((_,i)=>i!==index))}>Remove</button></div>)}{enrollPhotos.length>0&&<button type="button" className="mini-btn" onClick={()=>setEnrollPhotos([])}>Clear queue</button>}</div>
    </div>}
    <div className="step10-face-actions">
      {isAdmin&&!editRoll&&<label className="step10-label">Student demo record<select value={studentId} disabled={busy} onChange={event=>{setStudentId(event.target.value);setEnrollPhotos([]);setConsent(false)}}>{students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.rollNumber||s.id} · {s.className}</option>)}</select></label>}
      <label className="step10-consent"><input type="checkbox" checked={consent} onChange={event=>{const checked=event.target.checked;setConsent(checked);if(!checked){setCandidate(null);sessionEpoch.current+=1;guard.current=null;setPrompt('');autoEvidence.current=null;setLiveScan(false);}}}/><span>Consenting adult volunteer only, with permission for local biometric testing.</span></label>
      <div className="button-row">
        {isAdmin&&<><button type="button" className="btn secondary" disabled={(!active&&!enrollPhotos.length)||busy||!targetRoll||!consent} onClick={()=>submit('enroll')}><ImagePlus size={16}/> Add Sample (Keep Existing)</button>
        <button type="button" className="mini-btn" disabled={enrollPhotos.length<2||busy||!targetRoll||!consent} onClick={()=>submit('replace')}>Replace Face Samples</button></>}
        <button type="button" className="btn" disabled={liveScan||!active||busy||!consent} onClick={()=>{unlockSounds();submit('identify');}}><ScanFace size={16}/> Identify Once (manual review)</button>
      </div>
    </div>
    <p className="muted small">Identify Once always requests teacher review. For hands-free adult demo, select Full Auto Attendance and click Start Full Auto Attendance above.</p>
    <p className="muted small">Flagged identities stay on hold while this page is open. Check alerts and verify in person. Pause live scanning to use Identify Once for manual review.</p>
    <p role="status" className="step14-status">{busy?'Working… ':''}{message}</p>
    {autoMode&&<p role="status" className="muted small"><strong>Auto check:</strong> {autoDiagnostic}</p>}
    {candidate&&<div className="step10-candidate"><UserCheck size={18}/><div><strong>Candidate for staff review: {candidate.name}</strong><p>{similarity!==null?`Cosine similarity: ${similarity}% (not a confidence/probability). `:''}{SOURCE_WARNING}</p></div><button type="button" className="btn" onClick={confirm}>Teacher Confirm & Mark</button><button type="button" className="mini-btn" onClick={()=>{onFlag?.('Teacher rejected AI face candidate');setCandidate(null);setMessage('Match rejected and flagged for staff review.')}}><UserRoundX size={15}/> Reject</button></div>}
    <div className="step10-enrollment-directory"><div className="button-row" style={{justifyContent:'space-between',alignItems:'center'}}><h3>Enrolled Face Records ({enrollmentsLoaded?enrolled.length:'...'})</h3><button type="button" className="mini-btn" onClick={refreshEnrollments}><RefreshCw size={14}/> Refresh</button></div><p className="muted small">Only demo metadata displayed. Original photos are not saved by this module; face embeddings are sensitive and saved in local SQLite.</p>{notice&&<p role="status">{notice}</p>}{enrollmentError&&<p role="alert">{enrollmentError}</p>}{!enrollmentError&&enrolled.length===0&&<p className="muted small">No enrollments yet.</p>}{!enrollmentError&&enrolled.length>0&&<div style={{overflowX:'auto'}}><table className="step10-enrollment-table"><thead><tr><th>Student / Roll</th><th>Samples</th><th>Enrolled</th><th>Status</th></tr></thead><tbody>{enrolled.map(item=>{const p=students.find(s=>(s.rollNumber||s.id)===item.student_id||s.id===item.student_id);return <tr key={item.student_id}><td>{p?p.name+' · ':''}{item.student_id}
      {isAdmin&&<div className="button-row" style={{marginTop:6}}>
        <button type="button" className="mini-btn" disabled={busy} onClick={()=>selectEnrollment(item.student_id)}>Edit</button>
        <button type="button" className="mini-btn" style={{color:'#b42318'}} disabled={busy} onClick={()=>removeEnrollment(item)}>Delete</button>
      </div>}</td><td>{item.sample_count}</td><td>{item.last_enrolled_at?new Date(item.last_enrolled_at).toLocaleDateString():'—'}</td><td>{item.sample_count?'Enrolled':'Review'}</td></tr>})}</tbody></table></div>}</div>
    <p className="step10-warning"><ShieldAlert size={16}/> Face detection is faster but not proof of identity. Full Auto is a local demonstration with NO reliable liveness; it must not be used as an official school register. Uploaded photos NEVER auto-mark. Unknown, weak or ambiguous faces remain for teacher review. Step 16 phone video is an experimental WebRTC connection; CCTV remains optional, not connected.</p>
  </section>;
}
