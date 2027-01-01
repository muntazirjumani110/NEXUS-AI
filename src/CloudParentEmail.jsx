import React,{useEffect,useRef,useState,useCallback} from 'react';
import {Mail,ShieldCheck} from 'lucide-react';
import {getParentEmailPreference,setParentEmailPreference} from './cloud-email-preferences.js';

export default function CloudParentEmail({session}){
 const [state,setState]=useState({owner:null,data:null,busy:true,message:'',error:false});
 const context=useRef(null);
 const run=useCallback(async(enabled)=>{
  const ctx=context.current;
  if(!ctx||ctx.session!==session||ctx.lock)return;
  ctx.lock=true;
  setState(old=>({owner:session,data:old.owner===session?old.data:null,busy:true,message:'',error:false}));
  try{
   const data=typeof enabled==='boolean'
     ?await setParentEmailPreference(session,enabled)
     :await getParentEmailPreference(session);
   if(context.current===ctx)setState({owner:session,data,busy:false,error:false,
    message:typeof enabled==='boolean'?(enabled?'Email alerts enabled for future notifications.':'Email alerts disabled. Pending unsent jobs cancelled.') :''});
  }catch(e){
   // Never show an old preference as confirmed if a save or read failed.
   if(context.current===ctx)setState({owner:session,data:null,busy:false,error:true,message:e.message||'Could not verify your preference. Refresh to retry.'});
  }finally{ctx.lock=false;}
 },[session]);
 useEffect(()=>{
  const ctx={session,lock:false};context.current=ctx;
  void run();
  return()=>{if(context.current===ctx)context.current=null;};
 },[session,run]);
 const {data,busy,message,error}=state.owner===session?state:{data:null,busy:true,message:'',error:false};
 function change(){
  if(!data||busy)return;
  const enabled=!data.enabled;
  if(enabled&&!window.confirm('Enable generic attendance and exam alerts to your verified email? You may turn them off at any time.'))return;
  if(!enabled&&!window.confirm('Disable future email alerts and cancel pending unsent emails? In-app notifications will continue.'))return;
  void run(enabled);
 }
 return <section className="panel" style={{marginBottom:16}}>
  <header className="panel-head" style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:10}}>
   <div style={{display:'flex',alignItems:'center',gap:9}}><Mail size={21} color="#e8781a"/><h2>Email alerts</h2></div>
   {data&&<span className="badge" style={{background:data.enabled?'#eaf8ee':'#f1f3f6',color:data.enabled?'#16804d':'#677589'}}>{data.enabled?'ENABLED':'DISABLED'}</span>}
  </header>
  {data?<><div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',overflowWrap:'anywhere'}}>
   <ShieldCheck size={17} color="#16804d"/><strong>Verified email:</strong><span>{data.email}</span>
  </div>
  <p className="muted" style={{lineHeight:1.5}}>Receive generic emails for new attendance and exam-result notifications. Student names and marks stay in your portal. The cloud sender checks for alerts every five minutes, subject to email quota and availability.</p>
  <button type="button" className={data.enabled?'mini-btn':'btn'} disabled={busy} onClick={change}>{busy?'Saving…':data.enabled?'Disable email alerts':'Enable email alerts'}</button>
  <button type="button" className="mini-btn" style={{marginLeft:8}} disabled={busy} onClick={()=>void run()}>Refresh preference</button>
  </>:<><p className="muted">{busy?'Checking verified email preference…':'Email preference could not be verified.'}</p><button className="mini-btn" type="button" disabled={busy} onClick={()=>void run()}>Retry</button></>}
  {message&&<p className="callout" role={error?'alert':'status'}>{message}</p>}
 </section>;
}
