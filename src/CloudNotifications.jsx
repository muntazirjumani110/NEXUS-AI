import React,{useEffect,useRef,useState,useCallback} from 'react';
import {Bell,CheckCircle2,Clock,AlertCircle,GraduationCap,CheckCheck} from 'lucide-react';
import {readNotificationInbox,markNotificationRead,markAllNotificationsRead} from './cloud-notifications.js';

const EMPTY={session:null,data:null,busy:false,error:''};
const KINDS={
 present:{label:'Present',Icon:CheckCircle2,color:'#16804d',background:'#eaf8ee'},
 absent:{label:'Absent',Icon:AlertCircle,color:'#b92c3a',background:'#fff0f1'},
 late:{label:'Late',Icon:Clock,color:'#a76515',background:'#fff6e9'},
 result:{label:'Exam result',Icon:GraduationCap,color:'#265889',background:'#eef5ff'}
};

// One controller powers both the topbar bell and inbox. A new session creates
// a separate request context, so old responses cannot display in another account.
export function useParentNotifications(session){
 const [state,setState]=useState(EMPTY);
 const context=useRef(null);
 const run=useCallback(async(action)=>{
  const ctx=context.current;
  if(!session||!ctx||ctx.session!==session||ctx.lock)return;
  ctx.lock=true;
  setState(old=>({session,data:old.session===session?old.data:null,busy:true,error:''}));
  try{
   if(action)await action(session);
   const data=await readNotificationInbox(session);
   if(context.current===ctx)setState({session,data,busy:false,error:''});
  }catch(e){
   // Fail closed on a request failure rather than displaying cached private records.
   if(context.current===ctx)setState({session,data:null,busy:false,error:e.message||'Notification request failed.'});
  }finally{ctx.lock=false;}
 },[session]);
 useEffect(()=>{
  if(!session){context.current=null;setState(EMPTY);return;}
  const ctx={session,lock:false};context.current=ctx;
  setState({session,data:null,busy:true,error:''});
  void run();
  const timer=setInterval(()=>void run(),60000);
  return()=>{clearInterval(timer);if(context.current===ctx)context.current=null;};
 },[session,run]);
 const current=state.session===session?state:EMPTY;
 return {...current,refresh:()=>run(),mark:id=>run(s=>markNotificationRead(s,id)),markAll:()=>run(markAllNotificationsRead)};
}

export function ParentNotificationBell({center,onOpen}){
 const count=center.data?.unread_count;
 const label=count===undefined?'Notifications':count+' unread notifications';
 return <button className="mini-btn" type="button" onClick={onOpen} title={label} aria-label={label}
    style={{display:'inline-flex',alignItems:'center',gap:5}}>
   <Bell size={17}/>
   {count>0&&<span style={{minWidth:18,borderRadius:20,padding:'2px 5px',fontSize:10,fontWeight:700,background:'#e97819',color:'white',textAlign:'center'}}>{count>99?'99+':count}</span>}
 </button>;
}

export function ParentNotificationInbox({center}){
 const {data,busy,error,refresh,mark,markAll}=center;
 return <section className="panel">
  <header className="panel-head" style={{display:'flex',flexWrap:'wrap',gap:10}}>
   <div><h2>Notifications</h2><span className="muted small">{data?data.unread_count+' unread':'Attendance and exam alerts for your linked children'}</span></div>
   <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
    <button type="button" className="mini-btn" disabled={busy} onClick={refresh}>Refresh</button>
    <button type="button" className="mini-btn" disabled={busy||!data?.unread_count} onClick={()=>{if(window.confirm('Mark all your available notifications as read?'))void markAll();}}><CheckCheck size={15}/> Mark all read</button>
   </div>
  </header>
  {error&&<p className="callout" role="alert">{error}</p>}
  {!data&&!error&&<p className="muted" role="status">Loading notifications…</p>}
  {data&&!data.notifications.length&&<div style={{padding:'26px 10px',textAlign:'center',color:'#677589'}}>
   <Bell size={26}/><p>No new attendance or exam notifications yet.</p>
   <p className="small">New events appear here automatically; historical records remain in Attendance and Results.</p>
  </div>}
  {data&&data.notifications.map(n=>{
   const kind=KINDS[n.kind],unread=n.read_at===null,Icon=kind.Icon;
   return <article key={n.notification_id} style={{display:'flex',gap:12,padding:14,margin:'10px 0',
    border:'1px solid #e2e7ed',borderLeft:'4px solid '+(unread?'#ed7e20':'#e2e7ed'),
    borderRadius:10,alignItems:'flex-start',background:unread?'#fffbf6':'#fff'}}>
    <div style={{padding:10,borderRadius:10,background:kind.background,color:kind.color,flexShrink:0}}><Icon size={20}/></div>
    <div style={{flex:1,minWidth:0,overflowWrap:'anywhere'}}><div style={{display:'flex',flexWrap:'wrap',gap:8,alignItems:'center'}}><strong>{kind.label}</strong>{unread&&<span className="badge">NEW</span>}</div>
     <p style={{margin:'7px 0',lineHeight:1.5}}>{n.message}</p>
     <time className="muted small" dateTime={n.created_at}>{new Date(n.created_at).toLocaleString()}</time>
     {unread&&<div style={{marginTop:9}}><button className="mini-btn" type="button" disabled={busy} onClick={()=>void mark(n.notification_id)}>Mark as read</button></div>}
    </div>
   </article>;
  })}
  <p className="muted small">Latest 100 authorized notifications. Refreshes every minute.</p>
 </section>;
}
