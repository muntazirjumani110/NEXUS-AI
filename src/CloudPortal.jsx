/** Step 23.1: original-layout cloud portal, separate from the local demo.
 * Supabase Auth and RLS/RPC are authoritative. No localStorage or demo data.
 */
import React,{useEffect,useRef,useState} from 'react';
import {School,LogIn,LayoutDashboard,Users,QrCode,GraduationCap,Menu,RefreshCw,Bell,Bot,BrainCircuit,ClipboardCheck,BarChart3,ScanFace,Smartphone,Sparkles,CheckCircle2,Settings,ShieldCheck,UserRound,X,LogOut} from 'lucide-react';
import {closeCloudSession,readCloudDashboard,recordCloudAttendance,MAX_ROWS} from './cloud-api.js';

import {submitFullApplication} from './cloud-registration.js';
import {AdminApprovalBell,useAdminApprovalCount,AdminFaceApprovalQueue} from './CloudAdminApprovalBell.jsx';
import CloudAdminStudent from './CloudAdminStudent.jsx';
import CloudStudentDirectory from './CloudStudentDirectory.jsx';
import {OwnFaceEnrollment,ParentFacePermissions} from './CloudFaceEnrollment.jsx';
import {CloudStudentApplication,CloudAdminApprovals} from './CloudRegistration.jsx';
import {requestStudentSignup,consumeCloudConfirmation} from './cloud-signup.js';
import {resendSignupVerification,RESEND_WAIT_SECONDS} from './cloud-verification-resend.js';
import {openPortalSession,resolvePortalState,submitParentApplication} from './cloud-parent.js';
import {CloudApplicationChoice,CloudParentApplication,CloudParentApprovals} from './CloudParent.jsx';
import {CloudTeacherActivation,CloudTeacherManagement} from './CloudTeacher.jsx';
import {claimTeacher} from './cloud-teacher.js';
import {requestRecovery,takeRecoveryCallback,exchangeRecovery,finishRecovery} from './cloud-recovery.js';
import CloudStudentExams from './CloudStudentExams.jsx';
import CloudStaffExams from './CloudStaffExams.jsx';
import {useParentNotifications,ParentNotificationBell,ParentNotificationInbox} from './CloudNotifications.jsx';
import CloudParentEmail from './CloudParentEmail.jsx';
import {useOnlineNotifications,OnlineNotificationBell,OnlineNotificationCenter} from './CloudOnlineNotifications.jsx';
import CloudSettings from './CloudSettings.jsx';
import CloudSecurity from './CloudSecurity.jsx';
import CloudStudent360 from './CloudStudent360.jsx';
import './nexus-mobile.css';
import {DEFAULT_NOTICE_PREFS,filterSessionNotices} from './settings-core.mjs';
import {CloudStudentId,CloudQrScanner} from './CloudQr.jsx';
import CloudFaceWorkspace from './CloudFaceWorkspace.jsx';
import CloudAnalytics from './CloudAnalytics.jsx';
import CloudStudio from './CloudStudio.jsx';
import CloudAgent from './CloudAgent.jsx';
import CloudML from './CloudML.jsx';
import CloudMLRecords from './CloudMLRecords.jsx';
import {useCloudAttendanceFeedback} from './CloudAttendanceFeedback.jsx';

const ROLE_LABEL={admin:'Administrator',teacher:'Teacher',student:'Student',parent:'Parent'};
const PAGES=[['overview','Overview',LayoutDashboard],['students','Students',Users],['attendance','Attendance',QrCode],['results','Results',GraduationCap]];
function Panel({title,children}){return <section className="panel"><header className="panel-head"><h2>{title}</h2></header>{children}</section>;}
function nameFor(data,id){return data.roster.find(x=>x.student_id===id)?.student_name||'Student (name unavailable)';}
function AttendanceTable({data}){return <div className="table-wrap"><table><thead><tr><th>Student</th><th>Date</th><th>Status</th><th>Method</th></tr></thead><tbody>{data.attendance.map(a=><tr key={a.id}><td>{nameFor(data,a.student_id)}</td><td>{a.attendance_date}</td><td><span className="badge">{String(a.status).toUpperCase()}</span></td><td>{a.method}</td></tr>)}</tbody></table>{!data.attendance.length&&<p className="muted">No cloud attendance records yet.</p>}</div>;}
function ResultsTable({data}){return <div className="table-wrap"><table><thead><tr><th>Student</th><th>Exam</th><th>Score</th><th>Percentage</th><th>Status</th></tr></thead><tbody>{data.results.map(r=><tr key={r.id}><td>{nameFor(data,r.student_id)}</td><td>{r.exam_title_snapshot}</td><td>{r.correct_count}/{r.total_count}</td><td>{r.percentage}%</td><td>{r.passed?'PASS':'FAIL'}</td></tr>)}</tbody></table>{!data.results.length&&<p className="muted">No cloud exam results yet.</p>}</div>;}
function Count({label,value,Icon}){return <div className="metric"><Icon size={22}/><strong>{value}</strong><span>{label}</span></div>;}

// Step 24: cloud-only overview. All numbers come from authorized Supabase results.
// This is a presentation upgrade; authentication, RLS and attendance writes are unchanged.
function CloudOverview({data,profile,staff,go}){
  const today=new Date().toLocaleDateString('en-CA');
  const todayRows=data.attendance.filter(a=>a.attendance_date===today);
  const present=todayRows.filter(a=>a.status==='present').length;
  const visible=data.roster.length;
  const attendanceRate=visible?Math.round(present/visible*100):0;
  const avgScore=data.results.length?Math.round(data.results.reduce((sum,r)=>sum+Number(r.percentage||0),0)/data.results.length):0;
  const actions=staff?[
    ['students','Manage Students',Users],
    ['exams','AI Quiz & Exams',ClipboardCheck],['results','View Results',BarChart3],
    ['qrattendance','QR Attendance',QrCode],['classicface','Live Face Attendance',ScanFace],['idcards','Student ID Cards',GraduationCap]
  ]:profile.role==='student'?[['attendance','My Attendance',QrCode],['exams','My Exams',ClipboardCheck],['results','My Results',GraduationCap],['idcards','My ID Card',QrCode]]:[['students','My Children',Users],['attendance','Attendance',QrCode],['results','Results',GraduationCap],['notifications','Notifications',Bell]];
  return <>
    <div className="metrics">
      <Count label="Visible students" value={visible} Icon={Users}/>
      <Count label="Present today" value={present} Icon={CheckCircle2}/>
      <Count label="Today's attendance rate" value={attendanceRate+'%'} Icon={QrCode}/>
      <Count label="Average exam score" value={avgScore+'%'} Icon={GraduationCap}/>
    </div>
    <div className="two-col">
      <Panel title="Quick actions"><div className="quick-grid">
        {actions.map(([id,title,Icon])=><button type="button" key={id} className="quick" onClick={()=>go(id)}><Icon size={20}/><span>{title}</span></button>)}
      </div></Panel>
      <Panel title="Recent exam results"><ResultsTable data={{...data,results:data.results.slice(0,5)}}/></Panel>
    </div>
    <Panel title="Recent attendance"><AttendanceTable data={{...data,attendance:data.attendance.slice(0,5)}}/></Panel>
    <Panel title={staff?'Your assigned students':'Your linked students'}>
      <div className="metrics"><Count label="Students" value={visible} Icon={Users}/><Count label="Attendance records loaded" value={data.attendance.length} Icon={QrCode}/><Count label="Results loaded" value={data.results.length} Icon={GraduationCap}/></div>
      <div className="records">{data.roster.slice(0,6).map(s=><div className="record" key={s.student_id}><Users size={18}/><span><strong>{s.student_name}</strong> <small>{s.class_code||'Class not assigned'}</small></span></div>)}</div>
      {!visible&&<p className="muted">No authorized students linked to this account.</p>}
      {visible>6&&<button type="button" className="mini-btn" onClick={()=>go('students')}>View all students</button>}
    </Panel>
    <p className="muted small">Today's figures use your browser date and authorized loaded records (up to {MAX_ROWS}); they are not a full-school report.</p>
  </>;
}


export default function CloudPortal(){
  const feedback=useCloudAttendanceFeedback();
  const [data,setData]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false);
  const [page,setPage]=useState('overview'),[sidebar,setSidebar]=useState(false),[student,setStudent]=useState(''),[status,setStatus]=useState('present');
  const [profileTarget,setProfileTarget]=useState('');
  const menuButton=useRef(null),drawerClose=useRef(null),drawerWasOpen=useRef(false);
  const [application,setApplication]=useState(null),[approvalRefresh,setApprovalRefresh]=useState(0),[cardTarget,setCardTarget]=useState('');
  const [authView,setAuthView]=useState('login'),[applicationKind,setApplicationKind]=useState(null);
  const [verificationEmail,setVerificationEmail]=useState(''),[resendWait,setResendWait]=useState(0);
  const resendNextAt=useRef(0);
  const verificationResendEnabled=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';
  const session=useRef(null),recovery=useRef(null),live=useRef(true),locked=useRef(false);
  const notificationCenter=useParentNotifications(data?.profile.role==='parent'?session.current:null);
  const adminAlerts=useAdminApprovalCount(data?.profile.role==='admin'?session.current:null,approvalRefresh);
  const [noticePrefs,setNoticePrefs]=useState(DEFAULT_NOTICE_PREFS);
  const allOnlineNotices=useOnlineNotifications(session.current,data,import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co');
  const onlineNotices=filterSessionNotices(allOnlineNotices,noticePrefs);
  useEffect(()=>{
    if(authView!=='resend')return;
    const tick=()=>setResendWait(Math.max(0,Math.ceil((resendNextAt.current-Date.now())/1000)));
    tick();const timer=setInterval(tick,1000);return()=>clearInterval(timer);
  },[authView]);

  // Screen-only UX: drawer closes on Escape, restores focus and releases body scroll.
  useEffect(()=>{
    if(!sidebar){
      if(drawerWasOpen.current){drawerWasOpen.current=false;menuButton.current?.focus();}
      return;
    }
    const media=window.matchMedia('(max-width:960px)');
    if(!media.matches){setSidebar(false);return;}
    drawerWasOpen.current=true;
    const oldOverflow=document.body.style.overflow;
    document.body.style.overflow='hidden';
    const frame=requestAnimationFrame(()=>drawerClose.current?.focus());
    const closeOnEscape=e=>{
      if(e.key==='Escape'){setSidebar(false);return;}
      if(e.key!=='Tab')return;
      const focusable=Array.from(document.querySelectorAll('#nexus-cloud-drawer button:not([disabled])')).filter(el=>el.getClientRects().length>0);
      const first=focusable[0],last=focusable.at(-1);
      if(!first)return;
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    const closeOnResize=e=>{if(!e.matches)setSidebar(false);};
    document.addEventListener('keydown',closeOnEscape);
    media.addEventListener?.('change',closeOnResize);
    return()=>{cancelAnimationFrame(frame);document.body.style.overflow=oldOverflow;document.removeEventListener('keydown',closeOnEscape);media.removeEventListener?.('change',closeOnResize);};
  },[sidebar]);
  useEffect(()=>{if(window.matchMedia('(max-width:960px)').matches)window.scrollTo({top:0,behavior:'auto'});},[page]);

  useEffect(()=>{
    live.current=true;
    const callback=takeRecoveryCallback(window.location,window.history);
    if(callback){
      setAuthView('recovery-exchange');
      void task(async()=>{
        try{
          const s=await exchangeRecovery(callback);
          if(!live.current){await closeCloudSession(s);return;}
          recovery.current=s;setAuthView('reset');tell('Choose a new password for your verified account.');
        }catch(e){if(live.current){setAuthView('forgot');tell(e.message,true);}}
      });
    }else{
      const confirmation=consumeCloudConfirmation(window.location,window.history);
      if(confirmation){setMessage(confirmation.error&&verificationResendEnabled?'This verification link may have expired, already been used or been replaced. Try logging in first. If your email is not confirmed, request a new verification email below.':confirmation.message);setError(confirmation.error);}
    }
    return()=>{live.current=false;const old=session.current,reset=recovery.current;session.current=null;recovery.current=null;if(old)void closeCloudSession(old);if(reset)void closeCloudSession(reset);};
  },[]);
  function tell(msg,isError=false){if(live.current){setMessage(msg);setError(isError);}}
  async function task(fn){
    if(locked.current)return;
    locked.current=true;setBusy(true);tell('');
    try{await fn();}catch(e){tell(e instanceof Error?e.message:'Cloud request failed.',true);}
    finally{locked.current=false;if(live.current)setBusy(false);}
  }
  async function signOut(reason='',isError=false){
    const old=session.current;session.current=null;setProfileTarget('');setNoticePrefs(DEFAULT_NOTICE_PREFS);setData(null);setApplication(null);setApplicationKind(null);setAuthView('login');setStudent('');setSidebar(false);setPage('overview');
    tell(reason,isError);
    if(old)await closeCloudSession(old);
  }
  async function reload(s){
    try{
      const newer=await readCloudDashboard(s);
      if(!live.current||session.current!==s)return;
      setData(newer);
      setStudent(old=>newer.roster.some(x=>x.student_id===old)?old:newer.roster[0]?.student_id||'');
    }catch{
      if(live.current&&session.current===s)await signOut('Cloud session or access could not be verified. Sign in again.',true);
    }
  }
  async function updateApplication(s,a){
    if(!live.current||session.current!==s)return;
    if(a.status==='active'){
      await reload(s);
      if(session.current===s)setApplication(null);
    }else setApplication(a);
  }
  async function refreshApplication(s){
    try{
      const state=await resolvePortalState(s);
      if(!live.current||session.current!==s)return;
      setData(state.data);setApplication(state.application);
      if(state.data)setStudent(state.data.roster[0]?.student_id||'');
    }
    catch{if(live.current&&session.current===s)await signOut('Application access could not be verified. Sign in again.',true);}
  }
  useEffect(()=>{
    if((!data&&!application)||!session.current)return;
    const s=session.current;
    const expiry=setTimeout(()=>{if(session.current===s)void signOut('Session expired. Sign in again.',true);},Math.max(0,s.expiresAt-Date.now()));
    const refresh=setInterval(()=>{if(!locked.current&&session.current===s)void task(()=>data?reload(s):refreshApplication(s));},60000);
    return()=>{clearTimeout(expiry);clearInterval(refresh);};
  },[Boolean(data),Boolean(application)]);
  function forgot(e){
    e.preventDefault();
    if(locked.current)return;
    const form=e.currentTarget,values=new FormData(form),email=String(values.get('email')||'').trim();
    form.reset();
    void task(async()=>{
      const redirect=window.location.origin+'/?mode=cloud&flow=recovery';
      const notice=await requestRecovery(email,redirect);
      if(live.current)tell(notice);
    });
  }
  function resetPassword(e){
    e.preventDefault();
    if(locked.current)return;
    const form=e.currentTarget,values=new FormData(form),password=String(values.get('password')||'');
    if(password!==String(values.get('confirmPassword')||'')){tell('Passwords do not match.',true);return;}
    const s=recovery.current;
    if(!s||Date.now()>=s.expiresAt){cancelReset();tell('Reset session expired. Request a new link.',true);return;}
    form.reset();
    void task(async()=>{
      const notice=await finishRecovery(s,password);
      if(live.current&&recovery.current===s){recovery.current=null;setAuthView('login');tell(notice);}
    });
  }
  function cancelReset(){
    const old=recovery.current;recovery.current=null;setAuthView('forgot');tell('');
    if(old)void closeCloudSession(old);
  }
  function resendVerification(e){
    e.preventDefault();
    if(!verificationResendEnabled||locked.current)return;
    if(Date.now()<resendNextAt.current){tell('Please wait before resending verification.',true);return;}
    const email=verificationEmail.trim();
    resendNextAt.current=Date.now()+RESEND_WAIT_SECONDS*1000;setResendWait(RESEND_WAIT_SECONDS);
    void task(async()=>{const notice=await resendSignupVerification(email);if(live.current)tell(notice);});
  }
  function signup(e){
    e.preventDefault();
    if(locked.current)return;
    const form=e.currentTarget,values=new FormData(form);
    const email=String(values.get('email')||'').trim();
    const password=String(values.get('password')||'');
    if(password!==String(values.get('confirmPassword')||'')){tell('Passwords do not match.',true);return;}
    if(values.get('demoConsent')!=='yes'){tell('Confirm the online preview data requirement.',true);return;}
    form.reset();
    void task(async()=>{
      const redirectTo=window.location.origin+'/?mode=cloud';
      const notice=await requestStudentSignup(email,password,redirectTo);
      if(live.current){if(verificationResendEnabled){setVerificationEmail(email);resendNextAt.current=Date.now()+RESEND_WAIT_SECONDS*1000;setResendWait(RESEND_WAIT_SECONDS);setAuthView('resend');}else setAuthView('login');tell(notice);}
    });
  }
  function login(e){
    e.preventDefault();
    if(locked.current)return;
    const form=e.currentTarget,values=new FormData(form);
    const email=String(values.get('email')||'').trim(),password=String(values.get('password')||'');
    form.reset();
    void task(async()=>{
      const result=await openPortalSession(email,password);
      if(!live.current){await closeCloudSession(result.session);return;}
      session.current=result.session;setData(result.data);setApplication(result.application);setApplicationKind(null);setPage('overview');
      setStudent(result.data?.roster[0]?.student_id||'');
      if(import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co'&&result.data?.profile?.status==='active')tell('Welcome back, '+result.data.profile.name+'! You are signed in.');
    });
  }
  function refresh(){const s=session.current;if(s){if(data?.profile.role==='parent')void notificationCenter.refresh();void onlineNotices.refresh();void task(async()=>{await reload(s);if(session.current===s)setApprovalRefresh(n=>n+1);});}}
  function apply(details){
    const s=session.current;
    if(!s||application?.status!=='not_applied'||applicationKind!=='student')return;
    void task(async()=>{const a=await submitFullApplication(s,details);await updateApplication(s,{...a,role:'student'});if(session.current===s&&a.status==='pending')tell('Application submitted. Awaiting Admin approval.');});
  }
  function applyParent(name,roll){
    const s=session.current;
    if(!s||application?.status!=='not_applied'||applicationKind!=='parent')return;
    void task(async()=>{const a=await submitParentApplication(s,name,roll);await updateApplication(s,a);if(session.current===s&&a.status==='pending')tell('Parent request submitted. Awaiting Admin approval.');});
  }
  function activateTeacher(){
    const s=session.current;
    if(!s||application?.role!=='teacher'||application?.status!=='invited')return;
    void task(async()=>{
      await claimTeacher(s);
      if(!live.current||session.current!==s)return;
      await reload(s);
      if(session.current===s){setApplication(null);setApplicationKind(null);tell('Teacher account activated.');}
    });
  }
  function mark(e){
    e.preventDefault();
    const s=session.current,chosen=student,chosenStatus=status;
    if(!s||!data||!['admin','teacher'].includes(data.profile.role)||!data.roster.some(x=>x.student_id===chosen))return;
    const studentName=data.roster.find(x=>x.student_id===chosen)?.student_name;
    feedback.start();
    void task(async()=>{
      const result=await recordCloudAttendance(s,chosen,chosenStatus);
      if(!live.current||session.current!==s)return;
      feedback.show(result.outcome,studentName,chosenStatus);
      await reload(s);
      if(session.current===s)tell(result.outcome==='saved'?'Attendance saved online for '+result.date+'.':'Cloud already has attendance for '+result.date+'. Existing record unchanged.');
    });
  }
  if(!data&&application&&session.current){
    const props={session:session.current,application,busy,message,error,onRefresh:()=>{const s=session.current;if(s)void task(()=>refreshApplication(s));},onLogout:()=>void signOut()};
    const kind=application.role||applicationKind;
    if(!kind)return <div className="nexus-cloud-auth-shell"><CloudApplicationChoice {...props} onChoose={k=>{setApplicationKind(k);tell('');}}/></div>;
    if(kind==='teacher')return <div className="nexus-cloud-auth-shell"><CloudTeacherActivation {...props} onClaim={activateTeacher}/></div>;
    if(kind==='parent')return <div className="nexus-cloud-auth-shell"><CloudParentApplication {...props} onSubmit={applyParent} onBack={()=>{setApplicationKind(null);tell('');}}/></div>;
    return <div className="nexus-cloud-auth-shell"><CloudStudentApplication {...props} onSubmit={apply} onBack={()=>{setApplicationKind(null);tell('');}}/></div>;
  }
  if(!data)return <div className="step8-entry nexus-cloud-auth"><div className="step8-portal">
    <div className="step8-cover"><div className="step8-logo"><School size={30}/> NEXUS <span>AI</span></div><h1>One school.<br/>Four smart dashboards.</h1><p>Cloud attendance · Academic records · Parent portal</p><div className="step8-pill-row"><span>Admin</span><span>Teacher</span><span>Student</span><span>Parent</span></div><div className="step8-cover-foot">SMART CLASSROOM · ONLINE PORTAL</div></div>
    <div className="step8-auth-form"><p className="callout">Online preview. Use fictional records or consenting adult volunteers only; do not enter real pupils' personal information.</p>
      {!['reset','recovery-exchange'].includes(authView)&&<div className="step8-pill-row" role="group" aria-label="Account access"><button type="button" className={authView==='login'?'btn':'mini-btn'} disabled={busy} onClick={()=>{setAuthView('login');tell('');}}>Login</button>{' '}<button type="button" className={authView==='signup'?'btn':'mini-btn'} disabled={busy} onClick={()=>{setAuthView('signup');tell('');}}>Student Sign Up</button>{' '}<button type="button" className={authView==='parent-signup'?'btn':'mini-btn'} disabled={busy} onClick={()=>{setAuthView('parent-signup');tell('');}}>Parent Activation</button>{' '}<button type="button" className={authView==='teacher-signup'?'btn':'mini-btn'} disabled={busy} onClick={()=>{setAuthView('teacher-signup');tell('');}}>Teacher Activation</button></div>}
      {authView==='recovery-exchange'?<p role="status">Verifying password reset link…</p>:authView==='reset'?<form key="reset" onSubmit={resetPassword}>
        <h2>Set a new password</h2><p className="muted">This one-time recovery session will not open your dashboard. Sign in again after changing your password.</p>
        <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required disabled={busy}/></label>
        <label>Confirm new password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required disabled={busy}/></label>
        <button className="btn block" disabled={busy}>{busy?'Updating…':'Update password'}</button>
        <button className="mini-btn" type="button" disabled={busy} onClick={cancelReset}>Cancel reset</button>
      </form>:authView==='resend'?<form key="resend" onSubmit={resendVerification}>
        <h2>Verify your email</h2><p className="muted">Use the most recent confirmation link. Links are single-use. If you have already verified your email, go back to login instead.</p>
        <label>Email<input name="email" type="email" autoComplete="email" required value={verificationEmail} onChange={e=>setVerificationEmail(e.target.value)} disabled={busy}/></label>
        <button className="btn block" disabled={busy||resendWait>0}>{busy?'Sending…':resendWait>0?'Resend available in '+resendWait+'s':'Resend Verification Email'}</button>
        <button className="mini-btn" type="button" disabled={busy} onClick={()=>{setAuthView('login');tell('');}}>Back to login</button>
      </form>:authView==='forgot'?<form key="forgot" onSubmit={forgot}>
        <h2>Forgot password?</h2><p className="muted">Enter your online account email. Open the reset link in this same browser.</p>
        <label>Email<input name="email" type="email" autoComplete="email" required disabled={busy}/></label>
        <button className="btn block" disabled={busy}>{busy?'Sending…':'Send reset link'}</button>
        <button className="mini-btn" type="button" disabled={busy} onClick={()=>{setAuthView('login');tell('');}}>Back to login</button>
      </form>:authView!=='login'?<form key={authView} onSubmit={signup}>
        <h2>{authView==='teacher-signup'?'Create invited teacher account':authView==='parent-signup'?'Create parent account':'Create student account'}</h2><p className="muted">{authView==='teacher-signup'?'Admin must invite this exact email first. Verify email, sign in and activate your assigned teacher role.':'Verify your email, sign in, then choose your application for Admin approval.'}</p>
        <label>Email<input name="email" type="email" autoComplete="email" required disabled={busy}/></label>
        <label>Password<input name="password" type="password" autoComplete="new-password" minLength={8} required disabled={busy}/></label>
        <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" minLength={8} required disabled={busy}/></label>
        <label style={{display:'flex',alignItems:'center',gap:8}}><input style={{width:'auto',margin:0}} type="checkbox" name="demoConsent" value="yes" required disabled={busy}/> I am using a fictional record or a consenting adult volunteer.</label>
        <button className="btn block" disabled={busy}>{busy?'Sending…':'Create account'}</button>
      </form>:<form key="login" onSubmit={login}><h2>Welcome back</h2><p className="muted">Sign in with your confirmed online account. New student and parent accounts can submit an application.</p>
        <label>Email<input name="email" type="email" autoComplete="username" required disabled={busy}/></label>
        <label>Password<input name="password" type="password" autoComplete="current-password" required disabled={busy}/></label>
        <button className="btn block" disabled={busy}><LogIn size={16}/> {busy?'Connecting…':'Online Login'}</button>
        <button className="mini-btn" type="button" disabled={busy} onClick={()=>{setAuthView('forgot');tell('');}}>Forgot Password?</button>
        {verificationResendEnabled&&<button className="mini-btn" type="button" disabled={busy} onClick={e=>{const email=String(new FormData(e.currentTarget.form).get('email')||'').trim();if(email)setVerificationEmail(email);setAuthView('resend');tell('');}}>Resend Verification Email</button>}
      </form>}
      {message&&<p role={error?'alert':'status'} className="step8-status">{message}</p>}
      <p className="muted small">New student and parent accounts require email confirmation and Admin approval. Teachers need an Admin invitation. Use Forgot Password to reset your online account.</p>
      
    </div>
  </div></div>;
  const profile=data.profile,staff=['admin','teacher'].includes(profile.role);
  const basePages=staff?PAGES.flatMap(item=>item[0]==='attendance'?[['qrattendance','QR Attendance',QrCode],['classicface','Live Face Attendance',ScanFace]]:[item]):PAGES;
  const examPages=staff?basePages.flatMap(item=>item[0]==='results'?[['exams','AI Quiz & Exams',GraduationCap],item,['analytics','Analytics',BarChart3]]:[item]):profile.role==='parent'?[...basePages,['notifications','Notifications',Bell]]:[...basePages,['exams','My Exams',GraduationCap]];
  const linkedStudio=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';
  const qrPages=staff?[...examPages,['idcards','Student ID Cards',Users],['studio','AI Studio',Bot],['mlpredict','ML Prediction',BrainCircuit]]:profile.role==='student'?[...examPages,['idcards','My ID Card',QrCode],...(linkedStudio?[['studio','AI Studio',Bot],['mlpredict','ML Prediction',BrainCircuit]]:[])]:[...examPages,...(linkedStudio?[['studio','AI Studio',Bot],['mlpredict','ML Prediction',BrainCircuit]]:[])];
  const agentPages=linkedStudio?qrPages.flatMap(item=>item[0]==='studio'?[item,['agent','AI Agent',BrainCircuit]]:[item]):qrPages;
  const noticePages=linkedStudio&&!agentPages.some(item=>item[0]==='notifications')?[...agentPages,['notifications','Notifications',Bell]]:agentPages;
  const profilePages=linkedStudio?[...noticePages,['profile360',profile.role==='student'?'My Student Profile':'Student 360° Profiles',UserRound]]:noticePages;
  const securityPages=linkedStudio&&staff?[...profilePages,['security','Security',ShieldCheck]]:profilePages;
  const settingsPages=linkedStudio?[...securityPages,['settings','Settings',Settings]]:securityPages;
  const visiblePages=profile.role==='admin'?[...settingsPages,['approvals','Accounts & Approvals',Users],['teachers','Teacher Management',Users]]:settingsPages;
  const label=id=>id==='students'?(profile.role==='parent'?'My Children':profile.role==='student'?'My Profile':'Students'):id==='attendance'?(staff?'Attendance':'My Attendance'):id==='walkface'?'Live Face Attendance':visiblePages.find(x=>x[0]===id)?.[1];
  const go=id=>{setCardTarget('');setPage(staff&&id==='attendance'?'qrattendance':id);setSidebar(false);};
  const openStudentCard=id=>{setCardTarget(id);setPage('idcards');setSidebar(false);};
  const openStudentProfile=id=>{if(!linkedStudio||!data.roster.some(r=>r.student_id===id)||(profile.role==='student'&&id!==profile.id))return;setProfileTarget(id);setPage('profile360');setSidebar(false);};
  return <div className="app nexus-cloud-app">
    <aside id="nexus-cloud-drawer" className={'sidebar '+(sidebar?'open':'')} aria-label="Online workspace navigation"><div className="nexus-sidebar-brand-row"><div className="brand"><span className="brand-mark"><School size={23}/></span><div><strong>NEXUS <em>AI</em></strong><small>SMART CLASSROOM</small></div></div><button type="button" ref={drawerClose} className="nexus-drawer-close" aria-label="Close navigation" onClick={()=>setSidebar(false)}><X size={21}/></button></div><div className="nav-label">ONLINE WORKSPACE</div><nav>{visiblePages.map(([id,_,Icon])=><button key={id} type="button" className={'nav-link '+(page===id?'active':'')} onClick={()=>go(id)}><Icon size={19}/>{label(id)}</button>)}</nav>{linkedStudio?<button type="button" className="sidebar-bottom s360-account-button" title={profile.role==='student'?'Open my student profile':profile.role==='parent'?'View linked child profile':'Open account settings'} onClick={()=>{if(profile.role==='student'){setProfileTarget(profile.id);go('profile360');}else if(profile.role==='parent'){setProfileTarget('');go('profile360');}else go('settings');}}><div className="profile-letter">{profile.name.charAt(0)}</div><div><strong>{profile.name}</strong><small>{profile.role.toUpperCase()} · CLOUD</small></div></button>:<div className="sidebar-bottom"><div className="profile-letter">{profile.name.charAt(0)}</div><div><strong>{profile.name}</strong><small>{profile.role.toUpperCase()} · CLOUD</small></div></div>}</aside>
    {sidebar&&<button className="overlay nexus-drawer-overlay" type="button" aria-label="Close navigation overlay" tabIndex={-1} onClick={()=>setSidebar(false)}/>}
    <main className="main"><header className="topbar"><button type="button" ref={menuButton} className="mobile-menu" aria-label="Open menu" aria-expanded={sidebar} aria-controls="nexus-cloud-drawer" onClick={()=>setSidebar(v=>!v)}><Menu size={22}/></button><div className="nexus-mobile-title"><strong>{label(page)}</strong><span className="top-sub">Connecting Classrooms, Powered by AI</span></div><div className="top-actions"><span className="demo-tag">ONLINE</span>{linkedStudio?<OnlineNotificationBell center={onlineNotices} role={profile.role} approval={adminAlerts} parent={notificationCenter} onOpen={()=>{go('notifications');void onlineNotices.refresh();if(profile.role==='admin')void adminAlerts.refresh();if(profile.role==='parent')void notificationCenter.refresh();}}/>:<>{profile.role==='admin'&&<AdminApprovalBell state={adminAlerts} onOpen={()=>{go('approvals');adminAlerts.refresh();setApprovalRefresh(n=>n+1);}}/>}{profile.role==='parent'&&<ParentNotificationBell center={notificationCenter} onOpen={()=>go('notifications')}/>}</>}<button className="mini-btn" type="button" aria-label="Refresh dashboard" title="Refresh dashboard" disabled={busy} onClick={refresh}><RefreshCw size={16}/><span className="nexus-desktop-action-text">Refresh</span></button><button className="mini-btn" type="button" aria-label="Logout" title="Logout" onClick={()=>void signOut()}><span className="nexus-mobile-icon"><LogOut size={18}/></span><span className="nexus-desktop-action-text">Logout</span></button></div></header>
      <div className="content">
        {page!=='profile360'&&page!=='agent'&&<><div className="hero"><div><span className="eyebrow">{ROLE_LABEL[profile.role].toUpperCase()} · ONLINE</span><h1>{page==='overview'?'Welcome back, '+profile.name+'!':label(page)}</h1><p>{staff?'Authorized students, attendance and academic results.':profile.role==='parent'?'Attendance and results for your linked children.':'Your own attendance and academic results.'}</p></div></div>
        <p className="callout">Online services include account approvals, QR attendance, MCQ exams and in-app parent alerts. Face recognition is under validation and requires staff confirmation. AI Studio is available to approved online accounts.</p></>}
        {message&&<p role={error?'alert':'status'} className="callout">{message}</p>}
        {page==='overview'&&<CloudOverview data={data} profile={profile} staff={staff} go={go}/>}
        {page==='students'&&<>{profile.role==='admin'?<><CloudAdminStudent session={session.current} onCreated={refresh}/><CloudStudentDirectory key={profile.id} session={session.current} refreshKey={approvalRefresh} onUpdated={refresh} onQr={openStudentCard} onProfile={linkedStudio?openStudentProfile:undefined}/></>:<Panel title={label('students')}><div className="table-wrap"><table><thead><tr><th>Name</th><th>Class</th></tr></thead><tbody>{data.roster.map(s=><tr key={s.student_id}><td>{linkedStudio?<button className="s360-name-button" type="button" onClick={()=>openStudentProfile(s.student_id)}>{s.student_name}</button>:s.student_name}</td><td>{s.class_code||'—'}</td></tr>)}</tbody></table>{!data.roster.length&&<p className="muted">No authorized students linked to this account.</p>}</div></Panel>}</>}
        {page==='students'&&profile.role==='student'&&<OwnFaceEnrollment key={profile.id} session={session.current}/>}
        {page==='students'&&profile.role==='parent'&&<ParentFacePermissions key={profile.id} session={session.current} roster={data.roster}/>}
        {page==='attendance'&&!staff&&<Panel title="Cloud attendance records"><AttendanceTable data={data}/></Panel>}
        {page==='approvals'&&profile.role==='admin'&&<><CloudAdminApprovals session={session.current} busy={busy} refreshKey={approvalRefresh} run={task} onChanged={adminAlerts.refresh}/><CloudParentApprovals session={session.current} busy={busy} refreshKey={approvalRefresh} run={task}/><AdminFaceApprovalQueue key={profile.id} session={session.current} refreshKey={approvalRefresh} onChanged={adminAlerts.refresh}/></>}
        {page==='teachers'&&profile.role==='admin'&&<CloudTeacherManagement session={session.current} busy={busy} refreshKey={approvalRefresh} run={task}/>}
        {page==='exams'&&staff&&<CloudStaffExams key={profile.id} session={session.current} profile={profile} roster={data.roster}/>}
        {page==='exams'&&profile.role==='student'&&<CloudStudentExams key={profile.id} session={session.current} onCompleted={refresh}/>}
        {page==='profile360'&&linkedStudio&&<CloudStudent360 key={profile.id} session={session.current} data={data} profile={profile} selectedId={profileTarget} onSelect={setProfileTarget} onBack={()=>go(profile.role==='student'?'overview':'students')} onId={id=>profile.role==='student'?go('idcards'):openStudentCard(id)} onEnrollment={()=>go('students')} onExams={()=>go('exams')}/>}
        {page==='security'&&linkedStudio&&staff&&<CloudSecurity key={profile.id} profile={profile} session={session.current} approval={adminAlerts} onGo={go}/>}
        {page==='settings'&&linkedStudio&&<CloudSettings key={profile.id} session={session.current} data={data} prefs={noticePrefs} onPrefs={setNoticePrefs} onGo={go} onRefresh={refresh} onPasswordReset={()=>{if(window.confirm('Sign out and open verified email password reset?'))void signOut().then(()=>setAuthView('forgot'));}} limit={MAX_ROWS}/>}
        {page==='notifications'&&linkedStudio&&<OnlineNotificationCenter center={onlineNotices} role={profile.role} approval={adminAlerts} onGo={go} onRefresh={()=>{refresh();if(profile.role==='admin')void adminAlerts.refresh();}}/>}
        {page==='notifications'&&profile.role==='parent'&&<><CloudParentEmail key={profile.id} session={session.current}/><ParentNotificationInbox center={notificationCenter}/></>}
        {page==='idcards'&&(staff||profile.role==='student')&&<CloudStudentId key={profile.id+cardTarget} session={session.current} profile={profile} roster={data.roster} initialStudentId={cardTarget}/>}
        {page==='qrattendance'&&staff&&<CloudQrScanner key={profile.id} session={session.current} roster={data.roster} onSaved={refresh}/>}
        {['classicface','walkface'].includes(page)&&staff&&<CloudFaceWorkspace key={profile.id} session={session.current} profile={profile} roster={data.roster} initialMode={page==='walkface'?'walk':'classic'} refreshKey={approvalRefresh} onSaved={refresh}/>}
        {page==='studio'&&(staff||linkedStudio)&&<CloudStudio key={profile.id} session={session.current} role={profile.role}/>}
        {page==='agent'&&linkedStudio&&<CloudAgent key={profile.id} session={session.current} data={data} profile={profile} limit={MAX_ROWS} onGo={go}/> }
        {page==='mlpredict'&&(staff||linkedStudio)&&<>{linkedStudio&&<CloudMLRecords key={profile.id+'-records'} data={data} profile={profile} limit={MAX_ROWS}/>}<CloudML key={profile.id}/></>}
        {page==='results'&&<Panel title="Academic results"><ResultsTable data={data}/></Panel>}
        {page==='analytics'&&staff&&<CloudAnalytics key={profile.id} data={data} profile={profile} limit={MAX_ROWS}/>}
        <p className="muted small">Latest {MAX_ROWS} attendance and result rows per authorized account. Records refresh every minute; use Refresh for immediate updates.</p>
      </div>
    </main>
    {feedback.element}
  </div>;
}
