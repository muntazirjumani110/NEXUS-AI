import React,{useCallback,useEffect,useRef,useState} from 'react';
import {Bell,CheckCheck,CheckCircle2,ClipboardCheck,GraduationCap,Users,ShieldCheck,RefreshCw} from 'lucide-react';
import {studentExams,staffExams} from './cloud-exams.js';
import {sessionNotices,unreadTotal} from './online-notifications.mjs';

const EMPTY={owner:null,rows:[],busy:false,error:'',read:new Set()};
const ICONS={welcome:CheckCircle2,exam:ClipboardCheck,attendance:CheckCircle2,result:GraduationCap};
export function useOnlineNotifications(session,data,enabled){
 const role=data?.profile?.role,active=Boolean(enabled&&session&&data?.profile?.status==='active');
 const [state,setState]=useState(EMPTY),ctx=useRef(null);
 const refresh=useCallback(async()=>{
  const current=ctx.current;
  if(!active||!current||current.session!==session||current.role!==role||current.busy||!['admin','teacher','student'].includes(role))return;
  current.busy=true;
  setState(old=>({...old, busy:true,error:''}));
  try{
   const rows=await (role==='student'?studentExams(session):staffExams(session));
   if(ctx.current===current)setState(old=>({...old,owner:session,rows,busy:false,error:''}));
  }catch{
   if(ctx.current===current)setState(old=>({...old,owner:session,rows:[],busy:false,error:'Exam notifications unavailable. Refresh to retry.'}));
  }finally{current.busy=false;}
 },[session,role,active]);
 useEffect(()=>{
  const current={session,role,busy:false};ctx.current=current;
  setState({...EMPTY,owner:session,read:new Set()});
  if(!active)return()=>{if(ctx.current===current)ctx.current=null;};
  void refresh();
  const timer=setInterval(()=>{if(!document.hidden)void refresh();},60000);
  const visible=()=>{if(!document.hidden)void refresh();};
  document.addEventListener('visibilitychange',visible);
  return()=>{if(ctx.current===current)ctx.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[session,role,active,refresh]);
 const safe=state.owner===session&&active?state:EMPTY;
 const notices=active?sessionNotices(data,safe.rows):[];
 function mark(ids){
  if(!active)return;
  setState(old=>old.owner!==session?old:{...old,read:new Set([...old.read,...ids])});
 }
 return {...safe,notices,refresh,mark,markAll:()=>mark(notices.map(n=>n.id))};
}
export function OnlineNotificationBell({center,role,approval,parent,onOpen}){
 const count=unreadTotal(center.notices,center.read,role,approval?.count,parent?.data?.unread_count);
 const error=Boolean(center.error||(role==='admin'&&approval?.error)||(role==='parent'&&parent?.error));
 return <button type="button" className="mini-btn" onClick={onOpen} title="Notifications" aria-label={count+' unread notifications'+(error?', some alerts unavailable':'')} style={{display:'inline-flex',gap:5,alignItems:'center'}}>
 <Bell size={19}/>{count>0&&<span aria-live="polite" style={{minWidth:18,borderRadius:20,padding:'2px 5px',fontSize:11,fontWeight:700,background:'#e97819',color:'#fff'}}>{count>99?'99+':count}</span>}{error&&<span aria-hidden="true">!</span>}</button>;
}
function Notice({Icon,title,text,unread,action,actionLabel,onRead}){
 return <article style={{display:'flex',gap:12,padding:14,margin:'10px 0',border:'1px solid #e2e7ed',borderLeft:'4px solid '+(unread?'#ed7e20':'#e2e7ed'),borderRadius:10,background:unread?'#fffbf6':'white',alignItems:'flex-start'}}>
  <div style={{background:'#fff1e4',color:'#ca6417',padding:10,borderRadius:9,flexShrink:0}}><Icon size={20}/></div>
  <div style={{flex:1,minWidth:0,overflowWrap:'anywhere'}}><div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}><strong>{title}</strong>{unread&&<span className="badge">NEW / ACTION</span>}</div>
   <p style={{margin:'7px 0'}}>{text}</p>
   <div style={{display:'flex',flexWrap:'wrap',gap:8}}>{action&&<button type="button" className="mini-btn" onClick={action}>{actionLabel}</button>}{unread&&onRead&&<button type="button" className="mini-btn" onClick={onRead}>Mark as read</button>}</div>
  </div>
 </article>;
}
export function OnlineNotificationCenter({center,role,approval,onGo,onRefresh}){
 const unread=center.notices.filter(n=>!center.read.has(n.id)).length;
 return <section className="panel">
  <header className="panel-head" style={{display:'flex',flexWrap:'wrap',gap:10}}><div><h2>Notification Center</h2><span className="muted small">Connected to your online account · no extra key required</span></div>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}><button type="button" className="mini-btn" disabled={center.busy} onClick={onRefresh}><RefreshCw size={14}/> Refresh</button><button type="button" className="mini-btn" disabled={!unread} onClick={center.markAll}><CheckCheck size={16}/> Mark all session notices read</button></div></header>
  {role==='admin'&&<><Notice Icon={Users} title="Account approval requests" text={approval.count===null?'Checking pending requests…':approval.count+' pending student, parent or face enrollment requests.'} unread={approval.count>0} action={()=>onGo('approvals')} actionLabel="Open Accounts & Approvals"/>{approval.error&&<p className="callout" role="alert">Some approval counts are unavailable. Open approvals to check.</p>}</>}
  {center.error&&<p className="callout" role="alert">{center.error}</p>}
  {center.notices.map(n=><Notice key={n.id} Icon={ICONS[n.kind]||ShieldCheck} title={n.title} text={n.text} unread={!center.read.has(n.id)} action={()=>{center.mark([n.id]);onGo(n.page);}} actionLabel={n.page==='exams'?'Open exams':n.page==='attendance'?'View attendance':n.page==='results'?'View results':'Overview'} onRead={()=>center.mark([n.id])}/>)}
  {center.busy&&<p role="status" className="muted small">Checking published exams…</p>}
  <p className="muted small">Updates while signed in, about once per minute. Session notices reset on next login; pending approvals remain actionable until handled. Parent attendance and result alerts have their own saved read status. No email is sent by this notification center.</p>
 </section>;
}
