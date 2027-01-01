import React,{useEffect,useRef,useState} from 'react';
import QRCode from 'qrcode';
import {readData} from './data.js';

export const isCloudDemoQR=raw=>typeof raw==='string'&&raw.startsWith('NEXUS-CLOUD-DEMO:');
const APPROVED_ROLL='NEX-DEMO-001';
async function qrRequest(action,body){
  const res=await fetch('/api/qr-demo/'+action,{
    method:'POST',headers:{'X-Local-Face':'1','Content-Type':'application/json'},
    body:JSON.stringify(body),cache:'no-store',signal:AbortSignal.timeout(10000)
  });
  if(!res.ok)throw Error('Cloud QR request failed (HTTP '+res.status+').');
  return await res.json();
}
export default function CloudDemoQR({student,current}){
  const [card,setCard]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[left,setLeft]=useState(0);
  const generation=useRef(0);
  const eligible=current?.role==='admin'&&student?.rollNumber===APPROVED_ROLL&&student?.className==='12-A';
  useEffect(()=>{generation.current++;setCard(null);setMessage('');setBusy(false);setLeft(0);return()=>{generation.current++;};},[student?.id,current?.id]);
  useEffect(()=>{
    if(!card)return;
    const tick=()=>setLeft(Math.max(0,Math.ceil((card.until-Date.now())/1000)));
    tick();const timer=setInterval(tick,250);return()=>clearInterval(timer);
  },[card]);
  async function generate(){
    if(!eligible||busy)return;
    const epoch=++generation.current,started=Date.now();setBusy(true);setCard(null);setMessage('');
    try{
      const result=await qrRequest('issue',{roll:student.rollNumber,local_id:student.id});
      if(result.outcome!=='issued')throw Error('Cloud demo session unavailable or student not mapped.');
      const img=await QRCode.toDataURL(result.code,{width:260,margin:2,errorCorrectionLevel:'M'});
      if(generation.current===epoch){setLeft(result.expires_in);setCard({img,code:result.code,until:started+result.expires_in*1000});}
    }catch(e){if(generation.current===epoch)setMessage(e.message);}
    finally{if(generation.current===epoch)setBusy(false);}
  }
  if(!eligible)return null;
  return <div className="callout">
    <strong>One-use cloud demo QR</strong>
    <p className="muted small">For the approved consenting adult test record only. Expires in 2 minutes; generating again invalidates the previous code. Static student ID cards remain local only. A QR does not verify identity.</p>
    <button type="button" className="btn" disabled={busy} onClick={generate}>{busy?'Generating…':'Generate cloud demo QR'}</button>
    {card&&left>0&&<div className="qr-box"><img src={card.img} alt="One-use demo attendance QR"/><strong>Expires in {left}s (or after first scan)</strong>
      <a href={card.img} download="nexus-cloud-demo-qr.png">Download QR image</a>
      <input className="full-input" readOnly value={card.code} aria-label="One-use demo QR text"/>
    </div>}
    {card&&left===0&&<p>Expired. Generate a new code.</p>}
    {message&&<p role="status">{message}</p>}
  </div>;
}

export async function redeemCloudDemoQR(raw,{actor,students,mark,flash}){
  if(actor?.role!=='admin') {flash('Cloud demo QR requires local Admin.');return {status:'forbidden'};}
  try{
    const result=await qrRequest('claim',{code:raw});
    if(result.outcome!=='claimed'){flash('Cloud demo QR expired, used or invalid. Generate a new one.');return {status:'invalid'};}
    const student=students.find(s=>s.id===result.local_id&&s.rollNumber===result.roll&&s.className===result.class_code);
    const latest=readData();
    const currentStudent=latest.users.find(s=>s.id===student?.id&&s.rollNumber===APPROVED_ROLL&&s.className==='12-A'&&s.role==='student'&&(!s.status||s.status==='active'));
    const currentActor=latest.users.find(s=>s.id===actor.id&&s.role==='admin'&&(!s.status||s.status==='active'));
    if(!student||!currentStudent||!currentActor||sessionStorage.getItem('nexus-step8-session')!==actor.id){
      flash('Local demo account or student mapping changed; cloud not submitted.');return {status:'invalid'};
    }
    const local=mark(student.id);
    if(local.status!=='saved'&&!(local.status==='duplicate'&&local.record?.status==='present'))return local;
    try{
      const outcome=await qrRequest('commit',{claim:result.claim});
      if(outcome.outcome==='queued'||outcome.outcome==='pending')flash('Local QR checked. Cloud request queued; check server terminal.');
      else if(outcome.outcome==='already_recorded')flash('Local QR checked. Cloud already recorded today.');
      else flash('Local QR checked, cloud not confirmed. Generate a fresh code or use cloud review.');
    }catch{flash('Local QR checked, cloud not confirmed. Check terminal or cloud review.');}
    return local;
  }catch(e){flash(e.message||'Cloud QR unavailable.');return {status:'invalid'};}
}
