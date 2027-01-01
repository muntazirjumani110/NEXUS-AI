// Isolated online entry point. Do not import local data.js or demo auth modules.
import React,{useState,useRef,useEffect} from 'react';
import {createRoot} from 'react-dom/client';
import {openCloudSession,readCloudDashboard,closeCloudSession,recordCloudAttendance,MAX_ROWS} from './cloud-api.js';
import './cloud-dashboard.css';
const h=React.createElement;
const roles={admin:'All student attendance and results',teacher:'Your assigned class',student:'Your own records',parent:'Your verified linked children'};
const label=(v)=>String(v||'').replace(/^./,s=>s.toUpperCase());
const brand=()=>h('div',{className:'brand'},h('strong',null,'NEXUS ',h('em',null,'AI')),h('small',null,'SMART CLASSROOM'));
const ref=(row,p,roster)=>roster.find(s=>s.student_id===row.student_id)?.student_name||(row.student_id===p.id?p.name:'Student '+String(row.student_id).slice(0,8));
const table=(headers,rows,empty)=>rows.length?h('div',{className:'tablewrap'},h('table',null,
 h('thead',null,h('tr',null,headers.map(x=>h('th',{key:x},x)))),
 h('tbody',null,rows.map(({id,cells})=>h('tr',{key:id},cells.map((c,i)=>h('td',{key:i},c))))))):h('p',{className:'empty'},empty);
function Portal(){
 const [email,setEmail]=useState(''),[password,setPassword]=useState('');
 const [data,setData]=useState(null),[page,setPage]=useState('Overview'),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const active=useRef(null),lock=useRef(false);
 const [selected,setSelected]=useState(''),[status,setStatus]=useState('present');
 async function login(e){
  e.preventDefault();if(lock.current)return;
  lock.current=true;setBusy(true);setNotice('');
  try{const x=await openCloudSession(email.trim(),password);active.current=x.session;setData(x.data);setSelected('');setStatus('present');setPage('Overview')}
  catch(err){setNotice(err.name==='Error'?err.message:'Network request failed. Check your connection.')}
  finally{setPassword('');setBusy(false);lock.current=false}
 }
 async function logout(){
  if(lock.current)return;lock.current=true;setBusy(true);
  const s=active.current;active.current=null;setData(null);setPassword('');
  const ok=await closeCloudSession(s);
  setNotice(ok?'Signed out.':'Local session cleared; server sign-out could not be confirmed.');
  setBusy(false);lock.current=false;
 }
 async function refresh(){
  if(lock.current||!active.current)return;
  lock.current=true;setBusy(true);setNotice('');
  const s=active.current;
  try{const next=await readCloudDashboard(s);if(active.current===s)setData(next)}
  catch(err){active.current=null;setData(null);await closeCloudSession(s);setNotice(err.name==='Error'?err.message:'Connection lost. Sign in again.')}
  finally{setBusy(false);lock.current=false}
 }
 async function saveAttendance(e){
  e.preventDefault();
  if(lock.current||!active.current||!data||!['admin','teacher'].includes(data.profile.role))return;
  if(!data.roster.some(s=>s.student_id===selected)){setNotice('Select a student.');return;}
  lock.current=true;setBusy(true);setNotice('');
  const session=active.current;
  let saved;
  try{
   saved=await recordCloudAttendance(session,selected,status);
   setNotice(saved.outcome==='saved'?'Attendance saved online for '+saved.date+'.':'Already recorded for '+saved.date+'. No duplicate saved.');
  }catch(err){
   setNotice(err.name==='Error'?err.message:'Network response unknown. Refresh before retrying.');
  }
  try{
   const next=await readCloudDashboard(session);
   if(active.current===session)setData(next);
  }catch{
   active.current=null;setData(null);await closeCloudSession(session);
   setNotice(saved?.outcome==='saved'?'Attendance saved. Sign in again to refresh.':'Refresh failed. Sign in again and check existing attendance.');
  }finally{setBusy(false);lock.current=false}
 }
 // Access tokens are memory-only. Expiry clears the displayed data.
 useEffect(()=>{
  if(!data||!active.current)return;
  const s=active.current;
  const t=setTimeout(()=>{if(active.current===s){active.current=null;setData(null);setNotice('Session expired. Sign in again.')}},Math.max(0,s.expiresAt-Date.now()));
  return()=>clearTimeout(t);
 },[data]);
 if(!data)return h('main',{className:'entry'},
  h('div',{className:'login'},h('header',null,brand()),h('div',{className:'loginbody'},
    h('h1',null,'Online login'),h('p',null,'Sign in with your NEXUS AI cloud account.'),
    h('form',{onSubmit:login},h('label',null,'Email',h('input',{type:'email',required:true,value:email,onChange:e=>setEmail(e.target.value),autoComplete:'username',disabled:busy})),
      h('label',null,'Password',h('input',{type:'password',required:true,value:password,onChange:e=>setPassword(e.target.value),autoComplete:'current-password',disabled:busy})),
      h('button',{className:'primary',disabled:busy},busy?'Connecting…':'Sign in')),
    notice&&h('p',{className:'notice',role:'status'},notice),
    h('a',{href:'/'},'Return to local demo'))));
 const p=data.profile,att=data.attendance,results=data.results,roster=data.roster;
 const staff=['admin','teacher'].includes(p.role);
 const attTable=()=>table(['Student','Date','Status','Method'],att.map(a=>({id:a.id,cells:[ref(a,p,roster),a.attendance_date,label(a.status),a.method]})),'No cloud attendance records yet.');
 const resultTable=()=>table(['Student','Exam','Score','Percentage','Result'],results.map(r=>({id:r.id,cells:[ref(r,p,roster),r.exam_title_snapshot,r.correct_count+'/'+r.total_count,r.percentage+'%',r.passed?'Pass':'Fail']})),'No cloud exam results yet.');
 const metric=(n,t)=>h('div',{className:'metric'},h('strong',null,n),h('span',null,t));
 const section=(title,child)=>h('section',{className:'panel'},h('h2',null,title),child);
 return h('div',{className:'layout'},
  h('aside',null,brand(),h('nav',null,['Overview','Students','Attendance','Results'].map(x=>h('button',{key:x,onClick:()=>setPage(x),className:page===x?'active':''},x))),h('a',{href:'/'},'Local demo')),
  h('main',{className:'workspace'},h('header',{className:'top'},h('div',null,h('strong',null,page),h('small',null,'CLOUD · DEMO')),h('div',{className:'actions'},h('span',null,p.role.toUpperCase()+' · '+p.name),h('button',{onClick:refresh,disabled:busy},busy?'Loading…':'Refresh'),h('button',{onClick:logout,disabled:busy},'Logout'))),
   h('div',{className:'content'},h('div',{className:'hero'},h('h1',null,page==='Overview'?'Welcome, '+p.name:page),h('p',null,roles[p.role])),
    h('p',{className:'notice'},'Connected to Supabase. Manual attendance is online for authorized staff. Face/QR capture, exams, account management and AI features remain in local demo mode.'),
    notice&&h('p',{className:'notice',role:'status'},notice),
    page==='Overview'&&h(React.Fragment,null,h('div',{className:'metrics'},metric(att.length,'Loaded attendance records'),metric(results.length,'Loaded exam results'),metric(att.filter(x=>x.status==='present').length,'Present records loaded')),section('Recent attendance',attTable()),section('Recent results',resultTable())),
    page==='Students'&&section('Authorized students',table(['Student','Class'],roster.map(s=>({id:s.student_id,cells:[s.student_name,s.class_code||'Unassigned']})),'No visible students.')),
    page==='Attendance'&&staff&&section('Mark manual attendance',
      h('form',{className:'mark-form',onSubmit:saveAttendance},
        h('label',null,'Student',h('select',{value:selected,onChange:e=>setSelected(e.target.value),required:true,disabled:busy},
          h('option',{value:''},'Select student'),roster.map(s=>h('option',{key:s.student_id,value:s.student_id},s.student_name+' · '+(s.class_code||'Unassigned'))))),
        h('label',null,'Status',h('select',{value:status,onChange:e=>setStatus(e.target.value),disabled:busy},
          ['present','absent','late'].map(x=>h('option',{key:x,value:x},label(x))))),
        h('button',{className:'primary',disabled:busy||!selected},busy?'Saving…':'Save attendance'))),
    page==='Attendance'&&section('Attendance records',attTable()),
    page==='Results'&&section('Academic results',resultTable()),
    h('p',{className:'footnote'},'Latest '+MAX_ROWS+' attendance/results per table. Only authorized student names are shown.'),
    h('footer',null,'NEXUS AI · Muntazir Jumani & Mehdi Channa')
   )));
}
const root=createRoot(document.getElementById('cloud-dashboard-root'));
// Deliberately local preview only until production routes and write APIs are secured.
if(import.meta.env.DEV&&['localhost','127.0.0.1'].includes(location.hostname))root.render(h(Portal));
else root.render(h('p',null,'Online dashboard preview is available only on localhost development.'));
