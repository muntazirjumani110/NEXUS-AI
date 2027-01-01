import Assistant from './Assistant.jsx';
import CloudPortal from './CloudPortal.jsx';
import CloudDemoQR,{isCloudDemoQR,redeemCloudDemoQR} from './CloudDemoQR.jsx';
/**
 * NEXUS AI - Main React application.
 * Roman Urdu: Is file mein website ke screens, demo users, attendance, exams,
 * results, charts, chatbot aur camera preview ka interface bana hai.
 * NOTE: Is demo ka data sirf current browser ke localStorage mein save hota hai.
 */
import React,{useEffect,useMemo,useState,useRef} from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr'; // Browser mein QR pixels ko decode karne wali offline library.
import {LayoutDashboard,Users,GraduationCap,QrCode,ClipboardCheck,BarChart3,ShieldAlert,Bot,Camera,Bell,Settings,Menu,Plus,CheckCircle2,Timer,Printer,Sparkles,BookOpen,ShieldCheck,School,Pencil,Trash2,Search,Download,X,BrainCircuit,ScanFace,Smartphone} from 'lucide-react';
import {APP_KEY,initialData,readData,writeData,uid,today,getStudentName,canSeeStudent,percent,assignRollNumber,fillMissingStudentRollNumbers} from './data';
import {LoginPortal,PendingApproval,FirstLoginPassword,AdminAccounts,DigitalStudentCard,RoleHome} from './Step8';
import {pendingAdminRequestCount} from './step8-account-management';
import PersonalAttendance from './PersonalAttendance';
import MLPrediction from './MLPrediction';
import FaceAttendance from './Walk';
import {normalizeUsername,hashPassword,validUserPassword} from './step8-auth';
import {GENDER_OPTIONS,validDateOfBirth} from './student-profile';
import {soundsEnabled,saveSoundPreference,unlockSounds,playScanSound,playSuccessBeep} from './step15-sounds';
import {parseStudentQR,saveDemoAttendance,undoDemoAttendance,resetDemoAttendanceForDate} from './attendance-core';
import {MobileConnectPanel,MobileSender,useMobileHost} from './MobileConnect';
// Sidebar navigation list: har item mein route ID, visible name aur icon hai.
import EmailNotificationDemo from './EmailNotificationDemo.jsx';
const pages=[['overview','Overview',LayoutDashboard],['students','Students',Users],['attendance','QR Attendance',QrCode],['face','Live Face Attendance',ScanFace],['mobile','Mobile Camera Connect',Smartphone],['exams','MCQ Exams',ClipboardCheck],['results','Results',GraduationCap],['analytics','Analytics',BarChart3],['mlpredict','ML Prediction',BrainCircuit],['security','Security',ShieldAlert],['assistant','AI Studio',Bot],['camera','Camera Prototype',Camera],['notifications','Notifications',Bell],['settings','Settings',Settings],['approvals','Accounts & Approvals',ShieldCheck],['teachers','Teachers Management',Users],['idcard','Digital Student ID',QrCode]];
// Har screen ka reusable white section/card aur uski heading banata hai.
function Panel({title,children,side}){return <section className="panel"><header className="panel-head"><h2>{title}</h2>{side}</header>{children}</section>}
// Status ya total ko chhote colored badge mein dikhata hai.
function Badge({children}){return <span className="badge">{children}</span>}
// Dashboard ke ek metric card mein icon, number aur label dikhata hai.
function Metric({label,value,Icon}){return <div className="metric"><Icon size={22}/><strong>{value}</strong><span>{label}</span></div>}
// User ko batata hai ke ye real production nahi, local sample demo hai.
function DemoTag(){return <span className="demo-tag">LOCAL DEMO · SAMPLE DATA</span>}
// Puri website control karta hai: active screen, current demo account aur data.
function DashboardApp(){
 // Demo state: sample records, selected account, active page, sidebar aur toast.
 const [data,setData]=useState(readData);
 const [session,setSession]=useState(()=>{try{return sessionStorage.getItem('nexus-step8-session')||''}catch{return ''}});
 const [page,setPage]=useState('overview');
 const [sidebar,setSidebar]=useState(false);
 const [toast,setToast]=useState('');
 const [requestsOpen,setRequestsOpen]=useState(false);
 const lastPendingCount=useRef(null);
 // Role-based filtering sirf demo UI ke liye hai; secure authorization nahi.
 const current=data.users.find(u=>u.id===session)||null;
 // Student/Parent ko attendance report ka label; Staff ko purana QR label.
 const displayPageTitle=(id,label)=>id==='attendance' && current?.role==='student'?'My Attendance':id==='attendance' && current?.role==='parent'?'Children Attendance':label;
 const allowedPages=current?.role==='admin'?pages.map(p=>p[0]):current?.role==='teacher'?['overview','students','attendance','face','mobile','exams','results','analytics','mlpredict','idcard','notifications','assistant','camera']:current?.role==='student'?['overview','attendance','exams','results','mlpredict','idcard','notifications','assistant']:['overview','attendance','results','mlpredict','idcard','notifications','assistant'];
 const students=data.users.filter(u=>u.role==='student'&&(u.status==='active'||!u.status)&&canSeeStudent(current,u));
 const results=data.results.filter(r=>students.some(s=>s.id===r.studentId));
 const attendance=data.attendance.filter(a=>students.some(s=>s.id===a.studentId));
 // Step 16: ONLY laptop holds attendance records. Phone submits QR to this host.
 function refreshAttendance(){setData(readData());}
 function recordAttendance(studentId,method='Manual',status='present'){
  const outcome=saveDemoAttendance({studentId,method,status,actor:current,allowedIds:students.map(s=>s.id)});
  refreshAttendance();return outcome;
 }
 async function mobileQRResult(raw){
  if(isCloudDemoQR(raw)){
   const answer=await redeemCloudDemoQR(raw,{actor:current,students,flash,mark:id=>recordAttendance(id,'QR Mobile','present')});
   if(answer.status==='saved')playSuccessBeep(soundsEnabled());
   return {status:answer.status,name:answer.student?.name||'',method:answer.record?.method||''};
  }
  const id=parseStudentQR(raw);
  if(!id){flash('Invalid mobile demo QR');return {status:'invalid'};}
  const answer=recordAttendance(id,'QR Mobile','present');
  if(answer.status==='saved'){playSuccessBeep(soundsEnabled());flash(`${answer.student.name} PRESENT — mobile QR`)}
  if(answer.status==='duplicate')flash(`Already Present via ${answer.record.method}; mobile duplicate blocked`);
  return {status:answer.status,name:answer.student?.name||'',method:answer.record?.method||''};
 }
 const mobileHost=useMobileHost(mobileQRResult);
 const published=data.exams.filter(e=>e.status==='published'&&((current?.role==='student')?e.className===current?.className:current?.role==='parent'?students.some(s=>s.className===e.className):current?.role==='teacher'?e.className===current?.className:true));
 // Actual request counter, not an invented unread-message number. Cross-tab
 // updates from the same origin are picked up by the storage listener below.
 const pendingCount=pendingAdminRequestCount(data);
 const pendingApprovals=data.users.filter(u=>u.role==='student'&&u.status==='pending').length;
 const pendingResets=data.users.filter(u=>['student','parent'].includes(u.role)&&u.passwordResetStatus==='requested').length;
 const unmatchedResets=(data.recoveryUnmatchedRequests||[]).length;
 useEffect(()=>{
  if(current?.role!=='admin'){lastPendingCount.current=null;setRequestsOpen(false);return}
  if(lastPendingCount.current===null){if(pendingCount>0)setRequestsOpen(true)}
  else if(pendingCount>lastPendingCount.current)setRequestsOpen(true);
  lastPendingCount.current=pendingCount;
 },[current?.role,pendingCount]);
 // Demo data ko copy karke update aur browser localStorage mein save karta hai.
 // Read the freshest stored state before an update: prevents an old tab from
 // overwriting a newly issued parent invitation in another tab.
 function change(fn){const next=structuredClone(readData());fn(next);writeData(next);setData(next)}
 // localStorage is shared by browser tabs on the same origin (not other devices).
 useEffect(()=>{
  const sync=e=>{if(e.key===APP_KEY)setData(readData())};
  window.addEventListener('storage',sync);
  return()=>window.removeEventListener('storage',sync);
 },[]);
 // Screen par chhota success/error toast message show karta hai.
 function flash(t){setToast(t);setTimeout(()=>setToast(''),3800)}
 // Sidebar se page change karta hai aur mobile menu band karta hai.
 function navigate(p){
  if(allowedPages.includes(p)){
   if(['face','mobile','attendance','exams'].includes(p))unlockSounds();
   setPage(p);
  }
  setSidebar(false);
 }
 function logout(){try{sessionStorage.removeItem('nexus-step8-session')}catch{}setSession('');setPage('overview');setSidebar(false);setRequestsOpen(false)}
 function login(id){try{sessionStorage.setItem('nexus-step8-session',id)}catch{}setSession(id);setPage('overview')}
 if(!current)return <LoginPortal data={data} change={change} onLogin={login}/>;
 // A teacher whose access was removed must not retain a live dashboard in another tab.
 if(current.status==='disabled')return <div className="step8-entry"><div className="step8-pending"><h2>School access removed</h2><p>This account has been disabled by Admin. You can no longer access classes, attendance, quizzes or results.</p><button className="btn" onClick={logout}>Logout</button></div></div>;

 if(current.status==='pending'||current.status==='rejected'||current.status==='invited'||current.status==='needs_activation')return <PendingApproval user={current} onLogout={logout}/>;
 if(current.mustChangePassword)return <FirstLoginPassword user={current} change={change} onComplete={()=>setPage('overview')} onLogout={logout}/>;
 return <div className="app">
  <aside className={'sidebar '+(sidebar?'open':'')}><div className="brand"><span className="brand-mark"><School size={23}/></span><div><strong>NEXUS <em>AI</em></strong><small>SMART CLASSROOM</small></div></div><div className="nav-label">WORKSPACE</div><nav>{pages.filter(([id])=>allowedPages.includes(id)).map(([id,label,Icon])=><button key={id} className={'nav-link '+(page===id?'active':'')} onClick={()=>navigate(id)}><Icon size={19}/>{displayPageTitle(id,label)}</button>)}</nav><div className="sidebar-bottom"><div className="profile-letter">{current.name.charAt(0)}</div><div><strong>{current.name}</strong><small>{current.role.toUpperCase()} DEMO</small></div></div></aside>
  {sidebar&&<div className="overlay" onClick={()=>setSidebar(false)}/>}
  <main className="main"><header className="topbar"><button className="mobile-menu" onClick={()=>setSidebar(true)}><Menu/></button><div><strong>{displayPageTitle(page,pages.find(p=>p[0]===page)?.[1])}</strong><span className="top-sub">Connecting Classrooms, Powered by AI</span></div><div className="top-actions"><DemoTag/>{current.role==='admin'&&<button type="button" className="nexus-admin-bell" onClick={()=>setRequestsOpen(v=>!v)} aria-label={`${pendingCount} pending Admin requests`} aria-expanded={requestsOpen}><Bell size={19}/><span className="nexus-bell-count">{pendingCount}</span></button>}<span className="step8-role-label">{current.role.toUpperCase()} · {current.name}</span><button className="mini-btn" onClick={logout}>Logout</button></div></header>
  {current.role==='admin'&&requestsOpen&&<div className="nexus-request-popover" role="dialog" aria-label="Admin pending requests"><div className="nexus-request-popover-head"><strong>{pendingCount} pending request{pendingCount===1?'':'s'}</strong><button type="button" aria-label="Close requests" onClick={()=>setRequestsOpen(false)}><X size={17}/></button></div><p>{pendingApprovals} Student approval{pendingApprovals===1?'':'s'} · {pendingResets} Password reset{pendingResets===1?'':'s'} · {unmatchedResets} Unmatched</p><button type="button" className="btn block" onClick={()=>{navigate('approvals');setRequestsOpen(false)}}>Open Accounts & Approvals</button><small>Local browser demo; notifications appear while this Admin browser/tab receives updated data, not as real mobile push messages.</small></div>}
  <div className="content"><div className="hero"><div><span className="eyebrow">INTELLIGENT EDUCATION PLATFORM</span><h1>{page==='overview'?`Welcome back, ${current.role==='parent'?current.name:current.name.split(' ')[0]}!`:displayPageTitle(page,pages.find(p=>p[0]===page)?.[1])}</h1><p>School management, attendance and exams in one place.</p></div><div className="hero-glow"><Sparkles size={60}/></div></div>
  {page==='overview'&&<>{['admin','teacher'].includes(current.role)&&<Overview data={data} students={students} results={results} attendance={attendance} exams={published} navigate={navigate}/>}<RoleHome current={current} students={students} results={results} attendance={attendance}/></>}
  {page==='students'&&<Students current={current} data={data} students={students} change={change} flash={flash}/>}
  {page==='attendance'&&(['student','parent'].includes(current.role)
     ?<PersonalAttendance current={current} students={students} records={attendance}/>
     :<Attendance current={current} data={data} students={students} records={attendance} change={change} flash={flash} refresh={refreshAttendance}/>)}
  {page==='mobile'&&['admin','teacher'].includes(current.role)&&<MobileConnectPanel mobileHost={mobileHost}/>}
  {page==='face'&&['admin','teacher'].includes(current.role)&&<>
   <FaceAttendance key={current.id} isAdmin={current.role==='admin'} students={students} externalStream={mobileHost.remoteStream}
     onCheckMarked={id=>readData().attendance.find(a=>a.studentId===id&&a.date===today())||null}
     onConfirmed={(id,{automatic=false,arc=false}={})=>{
       const method=arc?(automatic?'ArcFace (auto demo)':'ArcFace (staff verified)'):automatic?'DL Face (auto demo)':'DL Face (staff verified)';
       const outcome=recordAttendance(id,method,'present');
       if(arc && outcome.status==='saved'){
        playSuccessBeep();
       }
       if(outcome.status==='saved')flash(`${outcome.student.name} PRESENT via Face`);
       if(outcome.status==='duplicate')flash(`Already Present via ${outcome.record.method}; no duplicate`);
       if(outcome.status==='invalid')flash('Student not authorized for your class');
       return outcome;
     }} onFlag={reason=>change(d=>d.alerts.unshift({id:uid('alert'),text:'DL face review: '+reason,date:today(),type:'review'}))}/>
   <Panel title="Today's Face + QR Attendance — Undo for Testing">
    <p className="muted">Shared record across QR, mobile QR and Face in this laptop browser. Undo a demo record before retesting. The correction stays in Security & audit review.</p>
    {attendance.filter(a=>a.date===today()).map(a=><div className="record" key={a.id}>
      <CheckCircle2 size={18}/><strong>{students.find(x=>x.id===a.studentId)?.name||a.studentId}</strong>
      <span>{a.status} · {a.time} · {a.method}</span>
      <button type="button" className="mini-btn" onClick={()=>{
        if(!window.confirm('UNDO this DEMO attendance record? History will note the correction.'))return;
        const outcome=undoDemoAttendance({recordId:a.id,actor:current,allowedIds:students.map(s=>s.id)});
        refreshAttendance();flash(outcome.status==='undone'?'Demo attendance undone — Face or QR can be tested again':'Could not undo');
      }}>Undo / Correct</button>
    </div>)}
   </Panel>
  </>}
  {page==='exams'&&<Exams current={current} data={data} students={students} exams={published} change={change} flash={flash}/>}
  {page==='results'&&<Results data={data} results={results}/>}
  {page==='analytics'&&<Analytics students={students} results={results} attendance={attendance}/>}
  {page==='mlpredict'&&['admin','teacher','student','parent'].includes(current.role)&&<MLPrediction key={current.id} current={current} students={students} results={results} attendance={attendance} change={change}/>}
  {page==='approvals'&&current.role==='admin'&&<AdminAccounts data={data} change={change} flash={flash}/>}
  {page==='teachers'&&current.role==='admin'&&<AdminAccounts data={data} change={change} flash={flash} teachersOnly/>}
  {page==='idcard'&&<DigitalStudentCard current={current} students={students}/>}
  {page==='security'&&current.role==='admin'&&<Panel title="Security & audit review"><p className="callout">Prototype security rules only. Real authentication, anti-spoofing and fraud detection require a secure backend.</p><div className="records">{data.alerts.map(a=><div className="record" key={a.id}><ShieldAlert size={19}/><span>{a.text}</span><small>{a.date}</small></div>)}</div></Panel>}
  {page==='assistant'&&<Assistant key={current.id} role={current.role} students={students} attendance={attendance} results={results}/>}
  {page==='camera'&&<CameraPreview/>}
  {page==='notifications'&&current.role==='admin'&&<EmailNotificationDemo/>}
  {page==='notifications'&&<Panel title="In-app notifications"><p className="muted">Local demo alerts stay in your browser. Admin can enable verified demo email recipients; real school delivery is not enabled.</p>{data.notifications.filter(n=>['admin','teacher'].includes(current.role)||(n.studentId?students.some(s=>s.id===n.studentId):n.text.includes('Welcome'))).map(n=><div className="record" key={n.id}><Bell size={18}/><span>{n.text}</span><small>{n.date}</small></div>)}</Panel>}
  {page==='settings'&&current.role==='admin'&&<Panel title="Project settings"><p><strong>NEXUS AI</strong> — Smart Classroom Management System</p><p>Presented by <strong>Muntazir Jumani</strong> & <strong>Mehdi Channa</strong></p><p className="callout">All records are fictional and saved only in your current browser. This is NOT a secure multi-user production app.</p><button className="danger-btn" onClick={()=>{if(confirm('Reset all sample data?')){const copy=structuredClone(initialData);fillMissingStudentRollNumbers(copy);writeData(copy);setData(copy);logout();flash('Demo reset')}}}>Reset demo data</button></Panel>}
  <footer>© 2026 NEXUS AI • Project by Muntazir Jumani & Mehdi Channa • Demonstration build</footer>
  </div></main>{toast&&<div className="toast"><CheckCircle2 size={18}/>{toast}</div>}</div>
}
// Dashboard statistics, quick action buttons aur latest exam results dikhata hai.
function Overview({data,students,results,attendance,exams,navigate}){
 const present=attendance.filter(a=>a.date===today()&&a.status==='present').length;
 return <><div className="metrics"><Metric label="Students" value={students.length} Icon={Users}/><Metric label="Present Today" value={present} Icon={QrCode}/><Metric label="Published Exams" value={exams.length} Icon={ClipboardCheck}/><Metric label="Exam Attempts" value={results.length} Icon={GraduationCap}/></div><div className="two-col"><Panel title="Quick actions"><div className="quick-grid">{[['students','Manage Students',Users],['attendance','Mark Attendance',QrCode],['exams','Online MCQ Exam',ClipboardCheck],['results','View Results',BarChart3]].map(([p,t,Icon])=><button key={p} className="quick" onClick={()=>navigate(p)}><Icon/><span>{t}</span></button>)}</div></Panel><Panel title="Recent exam results">{results.length?results.slice(-5).reverse().map(r=><div className="record" key={r.id}><GraduationCap size={19}/><span><b>{getStudentName(data,r.studentId)}</b><small>{data.exams.find(e=>e.id===r.examId)?.title}</small></span><Badge>{r.percentage}% {r.passed?'PASS':'FAIL'}</Badge></div>):<p className="muted">No exam attempts yet. Complete an exam from the Student demo account.</p>}</Panel></div><Panel title="Competition demonstration"><div className="steps"><span>01 Admin dashboard</span><span>02 QR attendance</span><span>03 Student MCQ exam</span><span>04 Instant result</span></div><p className="muted small">For a presentation, use Logout and sign in with one of the four sample accounts. Local login and role views are a demo; they are not secure server logins.</p></Panel></>
}
// STUDENT MODULE: registration, edit/delete, search, parent contact aur QR demo.
// Roman Urdu: Yeh sara data abhi browser localStorage mein hai, online database mein nahi.
import {cleanParentEmail} from './parent-notifications.js';
const blankStudent={name:'',username:'',password:'',rollNumber:'',className:'10-A',email:'',gender:'',dateOfBirth:'',parentName:'',parentWhatsapp:'',parentEmail:'',photo:''};
function Students({current,data,students,change,flash}){
 // Form state ko add aur edit dono ke liye reuse karte hain.
 const [form,setForm]=useState(blankStudent);
 const [editId,setEditId]=useState(null);
 const [search,setSearch]=useState('');
 const [qrStudent,setQrStudent]=useState(null);
 const [qrImage,setQrImage]=useState('');
 const [photoError,setPhotoError]=useState('');
 const [orphanRolls,setOrphanRolls]=useState(null);
 const [faceCleanupBusy,setFaceCleanupBusy]=useState(false);
 const isAdmin=current.role==='admin';
 const filtered=students.filter(s=>[s.name,s.rollNumber,s.className,s.email].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase().trim())));
 // Field edit hone par nayi form values store karte hain.
 function field(k,v){setForm(f=>({...f,[k]:v}))}
 // Student photo browser mein resize karke save hoti hai taake storage jaldi full na ho.
 async function loadPhoto(e){
   const file=e.target.files?.[0]; if(!file)return;
   if(!file.type.startsWith('image/')){setPhotoError('Please select an image file');return}
   if(file.size>3*1024*1024){setPhotoError('Image must be below 3 MB');return}
   try{
     const img=await new Promise((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=reject;im.src=URL.createObjectURL(file)});
     const canvas=document.createElement('canvas');const scale=Math.min(1,260/Math.max(img.width,img.height));
     canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
     canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
     const small=canvas.toDataURL('image/jpeg',0.65);
     field('photo',small);setPhotoError('');URL.revokeObjectURL(img.src);
   }catch{setPhotoError('Could not read image')}
 }
 // Unique roll number aur required details check karke student local data mein save karta hai.
 async function save(e){
   e.preventDefault();if(!isAdmin)return;
   const name=form.name.trim(),parentWhatsapp=form.parentWhatsapp.trim();
   const username=normalizeUsername(form.username||'');
   if(name.length<3){flash('Student name needs at least 3 characters');return}
   if(!GENDER_OPTIONS.includes(form.gender)){flash('Select Gender');return}
   if(!validDateOfBirth(form.dateOfBirth)){flash('Enter valid Date of Birth');return}
   if(parentWhatsapp&&!/^\+?[0-9\s-]{10,18}$/.test(parentWhatsapp)){flash('Check parent WhatsApp number');return}
   if(!/^[a-z0-9._@-]{4,80}$/.test(username)){flash('Username must have 4-80 valid characters');return}
   if(data.users.some(u=>u.id!==editId&&normalizeUsername(u.username||u.email)===username)){flash('Username already exists');return}
   if(!editId&&!validUserPassword(form.password)){flash('Set student password before creating the login');return}
   let parentEmail;
   try{parentEmail=cleanParentEmail(form.parentEmail)}catch(err){flash(err.message);return}
   const student={name,className:form.className,username,email:form.email.trim(),gender:form.gender,dateOfBirth:form.dateOfBirth,parentName:form.parentName.trim(),parentWhatsapp,parentEmail,photo:form.photo};
   try{
     const hashed=editId?null:await hashPassword(form.password);
     change(d=>{
       if(editId){const user=d.users.find(u=>u.id===editId&&u.role==='student');if(user){Object.assign(user,student);if(!user.rollNumber)user.rollNumber=assignRollNumber(d,user.className)}}
       else{const studentId=uid('student');d.users.push({id:studentId,role:'student',parentId:null,status:'active',rollNumber:assignRollNumber(d,student.className),createdByAdmin:true,createdAt:new Date().toISOString(),...student,...hashed});}
     });
     flash(editId?'Student details updated (password unchanged)':'Student account ACTIVE. Share username/password privately; no approval needed.');cancel();
   }catch(err){flash('Could not save student: '+(err?.message||'check browser storage'))}
 }
 // Existing student ka data form mein laata hai.
 function edit(s){setEditId(s.id);setForm({...blankStudent,...s,password:'',photo:s.photo||''});setPhotoError('');window.scrollTo({top:0,behavior:'smooth'})}
 // Delete karne se pehle confirmation lete hain; related demo attendance/results bhi remove hote hain.
 async function faceCleanupRequest(path,method='GET'){
   const res=await fetch(path,{
     method,
     headers:{'X-Local-Face':'1'},
     cache:'no-store'
   });

   const result=await res.json().catch(()=>null);

   if(!res.ok||!result){
     throw Error(typeof result?.detail==='string'?
       result.detail:'Open the private Step184 browser link.');
   }

   return result;
 }

 async function eraseTemplates(roll){
   await faceCleanupRequest(
     '/api/walk/student-templates/'+encodeURIComponent(roll),
     'DELETE'
   );
 }

 async function refreshOrphans(){
   if(!isAdmin||faceCleanupBusy)return;
   setFaceCleanupBusy(true);

   try{
     const arc=await faceCleanupRequest('/api/walk/rolls');
     const classic=await faceCleanupRequest('/api/face/enrollments');

     if(!Array.isArray(arc)||!Array.isArray(classic.enrollments)){
       throw Error('Invalid enrollment list.');
     }

     const linked=new Set(
       readData().users
        .filter(u=>u.role==='student')
        .flatMap(u=>[u.id,u.rollNumber])
        .filter(Boolean)
     );

     const orphans=[...new Set([
       ...arc,
       ...classic.enrollments.map(x=>x.student_id)
     ])].filter(roll=>!linked.has(roll));

     setOrphanRolls(orphans);
     flash(orphans.length+' unlinked face record(s) found.');
   }catch(err){
     flash(err.message);
   }finally{
     setFaceCleanupBusy(false);
   }
 }

 async function removeOrphan(roll){
   if(!isAdmin||faceCleanupBusy)return;

   if(readData().users.some(u=>u.role==='student'&&
      (u.id===roll||u.rollNumber===roll))){
     flash('Existing student template protected.');
     return;
   }

   if(!confirm('Permanently remove verified unlinked template '+roll+'?'))return;

   setFaceCleanupBusy(true);

   try{
     await eraseTemplates(roll);
     setOrphanRolls(old=>(old||[]).filter(r=>r!==roll));
     flash('Unlinked face templates removed: '+roll);
   }catch(err){
     flash(err.message);
   }finally{
     setFaceCleanupBusy(false);
   }
 }

 async function remove(s){
   if(!isAdmin||faceCleanupBusy)return;

   if(!confirm('Delete '+s.name+' and related attendance, results and face templates?'))return;

   setFaceCleanupBusy(true);

   try{
     const ids=[...new Set([s.rollNumber,s.id].filter(Boolean))];
     const db=readData();

     for(const roll of ids){
       if(db.users.some(u=>u.role==='student'&&u.id!==s.id&&
          (u.id===roll||u.rollNumber===roll))){
         throw Error('Another student owns this identifier.');
       }
     }

     for(const roll of ids){
       await eraseTemplates(roll);
     }

     change(d=>{
       d.users=d.users.filter(u=>u.id!==s.id);
       d.attendance=d.attendance.filter(r=>r.studentId!==s.id);
       d.results=d.results.filter(r=>r.studentId!==s.id);
     });

     if(editId===s.id)cancel();
     if(qrStudent?.id===s.id)setQrStudent(null);

     setOrphanRolls(null);
     flash('Student and both face enrollments deleted.');

   }catch(err){
     flash('Deletion incomplete: '+err.message);
   }finally{
     setFaceCleanupBusy(false);
   }
 }
 // Clear button form ko naye student registration par wapas laata hai.
 function cancel(){setEditId(null);setForm(blankStudent);setPhotoError('')}
 // Student ID ke liye demo QR generate karta hai; yeh secret/secure token nahi hai.
 async function showQR(s){setQrStudent(s);try{setQrImage(await QRCode.toDataURL(`NEXUS-DEMO:${s.id}`,{width:280,margin:2,color:{dark:'#14243A',light:'#FFFFFF'}}))}catch{flash('QR could not be generated')}}
 // QR PNG student ke naam se download karta hai.
 function downloadQR(){if(!qrImage||!qrStudent)return;const a=document.createElement('a');a.href=qrImage;a.download=`NEXUS_QR_${(qrStudent.rollNumber||qrStudent.id).replace(/[^a-z0-9_-]/gi,'_')}.png`;a.click()}
 return <>
   {isAdmin&&<Panel title={editId?'Edit student details':'Add Student & Create Login'} side={<Badge>Local demo only</Badge>}>
      <p className="callout">Admin-created student gets ACTIVE login immediately, with no approval. Student self-signup still needs Admin approval. Demo only: use fictional data and share credentials privately.</p>
      <form onSubmit={save}>
       <div className="form-grid student-form">
        <label>Student full name *<input value={form.name} onChange={e=>field('name',e.target.value)} placeholder="Student full name" required maxLength={90}/></label>
        <label>Login username *<input required value={form.username} onChange={e=>field('username',e.target.value)} placeholder="e.g. student10a" autoComplete="off"/></label>
        {!editId&&<label>Student login password *<input required type="password" minLength={1} value={form.password} onChange={e=>field('password',e.target.value)} autoComplete="new-password" placeholder="Choose a strong password"/></label>}
        <label>Gender *<select required value={form.gender} onChange={e=>field('gender',e.target.value)}><option value="">Select gender</option>{GENDER_OPTIONS.map(g=><option key={g} value={g}>{g}</option>)}</select></label>
        <label>Date of birth *<input required type="date" value={form.dateOfBirth} onChange={e=>field('dateOfBirth',e.target.value)} max={new Date().toISOString().slice(0,10)}/></label>
        <label>Roll number (auto assigned)<input value={editId?form.rollNumber:'Assigned when you register'} readOnly aria-label="Auto-assigned roll number"/></label>
        <label>Class / Section<select value={form.className} onChange={e=>field('className',e.target.value)}>{Array.from({length:12},(_,i)=>i+1).flatMap(n=>['A','B','C'].map(section=>`${n}-${section}`)).map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Student email<input type="email" value={form.email} onChange={e=>field('email',e.target.value)} placeholder="student@example.com"/></label>
        <label>Parent name<input value={form.parentName} onChange={e=>field('parentName',e.target.value)} placeholder="Parent or guardian name" maxLength={90}/></label>
        <label>Parent WhatsApp number<input type="tel" value={form.parentWhatsapp} onChange={e=>field('parentWhatsapp',e.target.value)} placeholder="+923001234567"/></label>
        <label>Parent email (contact proposal)<input type="email" maxLength={254} value={form.parentEmail} onChange={e=>field('parentEmail',e.target.value)} placeholder="parent@example.com"/><small>For linked parents, edit the delivery address in Accounts &amp; Approvals.</small></label><label>Student photo (optional)<input type="file" accept="image/*" onChange={loadPhoto}/></label>
        <div className="photo-preview">{form.photo?<img src={form.photo} alt="Student preview"/>:<span>No photo selected</span>}{form.photo&&<button type="button" className="btn secondary" onClick={()=>field('photo','')}>Remove photo</button>}</div>
       </div>
       {photoError&&<p className="form-error">{photoError}</p>}
       <div className="button-row"><button className="btn" type="submit"><Plus size={16}/>{editId?'Save changes':'Add Student & Create Login'}</button>{editId&&<button className="btn secondary" type="button" onClick={cancel}>Cancel editing</button>}</div>
      </form>
   </Panel>}
   {isAdmin&&<Panel title="Unlinked Face Records">

     <p className="muted">
       Find remaining face templates from deleted students.
       Verify the roll before removal.
     </p>

     <button
       className="btn secondary"
       disabled={faceCleanupBusy}
       onClick={refreshOrphans}
     >
       Refresh Face Records
     </button>

     {orphanRolls!==null&&(
       orphanRolls.length?
       orphanRolls.map(roll=><div key={roll}
         style={{display:'flex',justifyContent:'space-between',
         alignItems:'center',padding:'12px 0',gap:10}}>

         <strong>{roll}</strong>

         <button className="mini-btn"
           disabled={faceCleanupBusy}
           onClick={()=>removeOrphan(roll)}>
           Remove Unlinked Template
         </button>

       </div>):
       <p>No unlinked face records found.</p>
     )}

   </Panel>}

   <Panel title="Student directory" side={<Badge>{students.length} students</Badge>}>
     <div className="search-row"><Search size={18}/><input aria-label="Search students" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name, roll number, class or email"/></div>
     <div className="table-wrap"><table><thead><tr><th>Student</th><th>Roll No.</th><th>Class</th><th>Parent</th><th>Attendance</th><th>Actions</th></tr></thead><tbody>
      {filtered.map(s=><tr key={s.id}><td><div className="student-cell">{s.photo?<img className="student-avatar" src={s.photo} alt=""/>:<span className="avatar">{s.name.charAt(0)}</span>}<span><strong>{s.name}</strong><small>{s.email||'No email'}</small></span></div></td><td>{s.rollNumber||'—'}</td><td>{s.className}</td><td>{s.parentName||'—'}<small className="table-sub">{s.parentWhatsapp||'No WhatsApp number'}</small></td><td>{data.attendance.filter(a=>a.studentId===s.id&&a.status==='present').length} present</td><td><div className="row-actions"><button className="mini-btn" title="Generate demo QR" onClick={()=>showQR(s)}><QrCode size={15}/> QR</button>{isAdmin&&<><button className="mini-btn" onClick={()=>edit(s)} title="Edit student"><Pencil size={15}/> Edit</button><button className="mini-btn danger" onClick={()=>remove(s)} title="Delete student"><Trash2 size={15}/> Delete</button></>}</div></td></tr>)}
      {!filtered.length&&<tr><td colSpan="6">No students match your search.</td></tr>}
     </tbody></table></div>
     <p className="muted small">Saved in this browser only. Student self-signup and Admin Approvals are under Accounts & Approvals; a secure real multi-device login requires a backend.</p>
   </Panel>
   {qrStudent&&<Panel title={`Demo QR card — ${qrStudent.name}`} side={<button className="mini-btn" onClick={()=>setQrStudent(null)}><X size={16}/> Close</button>}>
     <div className="qr-box">{qrImage&&<img src={qrImage} alt={`Demo QR for ${qrStudent.name}`}/>}<strong>{qrStudent.name} · {qrStudent.rollNumber||qrStudent.className}</strong><span>NEXUS-DEMO:{qrStudent.id}</span><button className="btn" onClick={downloadQR}><Download size={16}/> Download QR PNG</button></div>
     <p className="callout">This is a static identifier for testing. It can be copied and is NOT fraud-resistant. Secure rotating QR codes need a backend.</p>
   </Panel>}
 </>
}
// STEP 3 - QR scanner: mobile/laptop camera ya uploaded QR image se code read karta hai.
// IMPORTANT: Is browser demo mein QR static hai. Identity verification aur fraud-proof system nahi hai.
function QRScanner({onScan,canScan}) {
 const videoRef=React.useRef(null);
 const canvasRef=React.useRef(null);
 const streamRef=React.useRef(null);
 const animationRef=React.useRef(null);
 const lastReadRef=React.useRef(0);
 const onScanRef=React.useRef(onScan);
 const [active,setActive]=useState(false);
 const [message,setMessage]=useState('Camera is off. Start the camera or upload a QR image.');

 // Parent attendance screen har update par naya scanner callback de sakti hai.
 useEffect(()=>{onScanRef.current=onScan},[onScan]);

 // Camera ki stream aur animation loop ko release karta hai, taake camera busy na rahe.
 function stopCamera(){
  if(animationRef.current)cancelAnimationFrame(animationRef.current);
  animationRef.current=null;
  streamRef.current?.getTracks().forEach(track=>track.stop());
  streamRef.current=null;
  if(videoRef.current){videoRef.current.pause();videoRef.current.srcObject=null;}
  setActive(false);
 }
 // Page change/unmount par camera hamesha stop hota hai.
 useEffect(()=>()=>{
  if(animationRef.current)cancelAnimationFrame(animationRef.current);
  streamRef.current?.getTracks().forEach(track=>track.stop());
 },[]);

 // Frames ko canvas par capture karke jsQR se QR text read karta hai.
 function scanFrame(now){
  const video=videoRef.current;
  if(!streamRef.current||!video)return;
  if(now-lastReadRef.current>180&&video.readyState>=2&&video.videoWidth>0){
   lastReadRef.current=now;
   const canvas=canvasRef.current;
   if(canvas){
    const scale=Math.min(1,640/video.videoWidth);
    canvas.width=Math.max(1,Math.round(video.videoWidth*scale));
    canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
    const context=canvas.getContext('2d',{willReadFrequently:true});
    context.drawImage(video,0,0,canvas.width,canvas.height);
    const pixels=context.getImageData(0,0,canvas.width,canvas.height);
    const result=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
    if(result?.data){
     const decoded=result.data.trim();
     stopCamera();
     setMessage('QR detected. Checking attendance...');
     onScanRef.current(decoded);
     return;
    }
   }
  }
  animationRef.current=requestAnimationFrame(scanFrame);
 }

 // Camera permission browser se maangta hai; localhost/HTTPS required hai.
 async function startCamera(){
  if(!canScan){setMessage('Select Admin or Teacher demo role to scan.');return;}
  if(!navigator.mediaDevices?.getUserMedia){setMessage('Camera requires localhost or HTTPS and a compatible browser.');return;}
  try{
   unlockSounds();
   stopCamera();
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   streamRef.current=stream;
   const video=videoRef.current;
   if(video){video.srcObject=stream;await video.play();}
   setActive(true);
   setMessage('Point your camera at a local or one-use cloud demo QR code.');
   animationRef.current=requestAnimationFrame(scanFrame);
  }catch(error){
   stopCamera();
   setMessage(`Camera could not start: ${error?.name||'permission/device issue'}. Try QR image upload.`);
  }
 }

 // QR screenshot / PNG file upload karke bina camera ke bhi decode karta hai.
 async function scanFile(event){
  const file=event.target.files?.[0];
  event.target.value='';
  if(!file||!canScan)return;
  unlockSounds();
  if(!file.type.startsWith('image/')){setMessage('Please select an image file (PNG/JPG).');return;}
  if(file.size>8*1024*1024){setMessage('Image too large. Maximum 8 MB.');return;}
  stopCamera();
  let objectUrl;
  try{
   objectUrl=URL.createObjectURL(file);
   const img=new Image();
   img.src=objectUrl;
   await img.decode();
   const canvas=canvasRef.current;
   const scale=Math.min(1,1200/Math.max(img.naturalWidth,img.naturalHeight));
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
   canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const ctx=canvas.getContext('2d',{willReadFrequently:true});
   ctx.drawImage(img,0,0,canvas.width,canvas.height);
   const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
   const result=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'});
   if(!result?.data){setMessage('QR code not found. Try a clearer, straight image.');return;}
   setMessage('QR found in image. Checking attendance...');
   onScanRef.current(result.data.trim());
  }catch{setMessage('Image could not be read. Try a PNG/JPG screenshot.');}
  finally{if(objectUrl)URL.revokeObjectURL(objectUrl);}
 }
 return <div className="qr-scanner">
  <div className="qr-video-frame"><video ref={videoRef} playsInline muted autoPlay style={{display:active?'block':'none'}}/>{!active&&<div className="qr-placeholder"><QrCode size={46}/><strong>Ready to Scan</strong><span>Use a real camera or upload a QR PNG</span></div>}</div>
  <canvas ref={canvasRef} style={{display:'none'}}/>
  <div className="button-row"><button type="button" className="btn" disabled={!canScan||active} onClick={startCamera}><Camera size={16}/> Start Camera Scanner</button><button type="button" className="btn secondary" disabled={!active} onClick={()=>{stopCamera();setMessage('Camera stopped.')}}>Stop Camera</button></div>
  <label className="qr-upload">Or scan a saved QR image <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!canScan} onChange={scanFile}/></label>
  <p role="status" className="muted small">{message}</p>
 </div>;
}

// STEP 3 - QR Attendance: student identify, date-wise attendance aur CSV reports.
function Attendance({current,data,students,records,change,flash,refresh}) {
 const [studentId,setStudentId]=useState(students[0]?.id||'');
 const [code,setCode]=useState('');
 const [qr,setQr]=useState('');
 const [manualStatus,setManualStatus]=useState('present');
 const [selectedDate,setSelectedDate]=useState(today());
 const [filterClass,setFilterClass]=useState('all');
 const [soundOn,setSoundOn]=useState(soundsEnabled);
 const canMark=['admin','teacher'].includes(current.role);

 // Account / student list badalne par valid student select karta hai.
 useEffect(()=>{if(!students.some(s=>s.id===studentId))setStudentId(students[0]?.id||'')},[current.id,students.length]);
 // Selected student ka static sample QR card dikhata hai.
 useEffect(()=>{
  if(!studentId){setQr('');return;}
  let stale=false;
  QRCode.toDataURL(`NEXUS-DEMO:${studentId}`,{width:210,margin:2,color:{dark:'#14243A',light:'#FFFFFF'}}).then(url=>{if(!stale)setQr(url)}).catch(()=>{if(!stale)setQr('')});
  return()=>{stale=true};
 },[studentId]);

 // Roman Urdu: Face aur QR dono same saveDemoAttendance function use karte hain.
 async function verifyQR(raw){
  if(!canMark){flash('Only Admin/Teacher may scan QR');return {status:'forbidden'};}
  if(isCloudDemoQR(raw))return redeemCloudDemoQR(raw,{actor:current,students,flash,mark:id=>mark(id,'QR Scan','present')});
  const id=parseStudentQR(raw);
  if(!id){change(d=>d.alerts.unshift({id:uid('alert'),date:today(),type:'review',text:'Unrecognized demo QR scanned'}));flash('This is not a NEXUS demo QR');return {status:'invalid'};}
  return mark(id,'QR Scan','present');
 }
 function mark(id,method='Manual',status='present'){
  if(!canMark)return {status:'forbidden'};
  const result=saveDemoAttendance({studentId:id,method,status,actor:current,allowedIds:students.map(s=>s.id)});
  refresh();
  if(result.status==='saved'){flash(`${result.student.name}: ${status.toUpperCase()} via ${method}`);if(method==='QR Scan')playSuccessBeep(soundOn);}
  else if(result.status==='duplicate')flash(`Already ${result.record.status.toUpperCase()} via ${result.record.method} — no duplicate`);
  else flash('Invalid or unauthorized attendance');
  return result;
 }
 function undo(row){
  if(!window.confirm(`Undo ${row.method} attendance for ${getStudentName(data,row.studentId)} on ${row.date}? This is DEMO only.`))return;
  const answer=undoDemoAttendance({recordId:row.id,actor:current,allowedIds:students.map(s=>s.id)});
  refresh();flash(answer.status==='undone'?'Demo attendance undone. You may now retest Face or QR.':'Undo not permitted.');
 }
 function resetDate(){
  if(!window.confirm(`Reset ALL visible demo attendance for ${selectedDate}? This keeps an audit alert.`))return;
  const answer=resetDemoAttendanceForDate({date:selectedDate,actor:current,allowedIds:students.map(s=>filterClass==='all'||s.className===filterClass?s.id:null).filter(Boolean)});
  refresh();flash(`Reset ${answer.count||0} demo attendance records. See Security for audit note.`);
 }

 // Date aur class ke mutabiq attendance records filter karta hai.
 const visible=records.filter(a=>a.date===selectedDate&&students.some(s=>s.id===a.studentId&&(filterClass==='all'||s.className===filterClass)));
 const classes=[...new Set(students.map(s=>s.className).filter(Boolean))].sort();
 const count=status=>visible.filter(a=>a.status===status).length;
 // CSV file export ke liye fields ko quote/escape karta hai (Excel-safe output).
 function exportCSV(){
  const escapeCell=value=>{const text=String(value??'');const safe=/^[=+@\-\t\r]/.test(text)?"'"+text:text;return '"'+safe.replace(/"/g,'""')+'"'};
  const lines=[['Date','Student','Roll Number','Class','Status','Method','Time'],...visible.map(a=>{const s=data.users.find(u=>u.id===a.studentId)||{};return[a.date,s.name||'',s.rollNumber||'',s.className||'',a.status,a.method||'',a.time||'']})];
  const csv='\ufeff'+lines.map(row=>row.map(escapeCell).join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const link=document.createElement('a');link.href=url;link.download=`NEXUS_Attendance_${selectedDate}.csv`;link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 return <>
  <div className="two-col">
   <Panel title="Student QR Card" side={<Badge>Step 3</Badge>}>
    <p className="muted small">Select a registered student. Use the same QR from Students → QR, or the code below.</p>
    <select className="full-input" value={studentId} onChange={e=>setStudentId(e.target.value)}>{students.map(s=><option value={s.id} key={s.id}>{s.name} — {s.className}</option>)}</select>
    {qr&&<div className="qr-box"><img src={qr} alt="Demo student QR"/><strong>{getStudentName(data,studentId)}</strong><span>NEXUS-DEMO:{studentId}</span></div>}
    <p className="callout">Demo QR is a static student identifier. Copying or sharing it can cause proxy attendance; scanning does NOT verify identity.</p>
    <CloudDemoQR student={students.find(s=>s.id===studentId)} current={current}/>
   </Panel>
   <Panel title="Live QR Scanner"><QRScanner canScan={canMark} onScan={verifyQR}/><label className="step10-consent"><input type="checkbox" checked={soundOn} onChange={e=>{setSoundOn(e.target.checked);saveSoundPreference(e.target.checked);if(e.target.checked)unlockSounds();}}/><span>Grocery-style beep on successful QR attendance</span></label><p className="muted small">Sound plays only after valid QR attendance is saved, not for failed or duplicate scans. Camera scanning works on localhost or HTTPS.</p></Panel>
  </div>
  <Panel title="Attendance Controls">
   <div className="attendance-controls"><div><label className="control-label">Paste / type demo QR text</label><input className="full-input" value={code} onChange={e=>setCode(e.target.value)} placeholder="NEXUS-DEMO:student1"/></div><button className="btn" disabled={!canMark||!code.trim()} onClick={()=>{unlockSounds();verifyQR(code);setCode('')}}><QrCode size={16}/> Verify QR & Mark Present</button></div>
   <div className="attendance-controls"><div><label className="control-label">Manual attendance status</label><select className="full-input" value={manualStatus} onChange={e=>setManualStatus(e.target.value)}><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option></select></div><button className="btn secondary" disabled={!canMark||!studentId} onClick={()=>mark(studentId,'Manual',manualStatus)}>Mark Selected Student Manually</button></div>
   <p className="muted small">QR, Face and Mobile QR share the same laptop attendance record. You can Undo or Reset DEMO entries to retest. This is not an official register.</p>
  </Panel>
  <Panel title="Attendance History & Reports" side={<div className="button-row"><button className="mini-btn danger" onClick={resetDate}>Reset selected date (demo)</button><button className="btn secondary" onClick={exportCSV}><Download size={15}/> Export CSV</button></div>}>
   <div className="report-filters"><label>Attendance date<input type="date" value={selectedDate} onChange={e=>setSelectedDate(e.target.value)}/></label><label>Class<select value={filterClass} onChange={e=>setFilterClass(e.target.value)}><option value="all">All visible classes</option>{classes.map(c=><option key={c}>{c}</option>)}</select></label></div>
   <div className="attendance-summary"><div><strong>{visible.length}</strong><span>Total Records</span></div><div><strong>{count('present')}</strong><span>Present</span></div><div><strong>{count('late')}</strong><span>Late</span></div><div><strong>{count('absent')}</strong><span>Absent</span></div></div>
   <div className="table-wrap"><table><thead><tr><th>Student</th><th>Roll</th><th>Class</th><th>Date</th><th>Status</th><th>Method</th><th>Test action</th></tr></thead><tbody>{visible.map(a=>{const s=data.users.find(u=>u.id===a.studentId)||{};return <tr key={a.id}><td>{s.name||'Unknown'}</td><td>{s.rollNumber||'—'}</td><td>{s.className||'—'}</td><td>{a.date}</td><td><Badge>{a.status.toUpperCase()}</Badge></td><td>{a.method||'—'}</td><td><button type="button" className="mini-btn" onClick={()=>undo(a)}>Undo</button></td></tr>})}</tbody></table>{!visible.length&&<p className="muted small">No records for this date and class. Choose another date or mark attendance.</p>}</div>
  </Panel>
 </>;
}
// STEP 5 – MCQ EXAM SYSTEM: teacher exams create karta hai aur student timed MCQs attempt karta hai.
// NOTE: Browser localStorage/role switch sirf DEMO hai. Real online exam ko secure server, login aur server-side checking chahiye.
const ATTEMPT_PREFIX='nexus-mcq-attempt-v2:';
function Exams({current,data,students,exams,change,flash}){
 // Ek student ka in-progress exam browser mein save karne ke liye unique key.
 const attemptKey=ATTEMPT_PREFIX+current.id;
 // Page open hone par student ki pehle se ongoing attempt restore karne ki koshish.
 const [active,setActive]=useState(null);
 const [answers,setAnswers]=useState({});
 const [deadline,setDeadline]=useState(0);
 const [remaining,setRemaining]=useState(0);
 const [questionIndex,setQuestionIndex]=useState(0);
 // Roman Urdu: Existing exam edit karte waqt examId set hota hai, naya quiz banate waqt null.
 const [editingId,setEditingId]=useState(null);
 const classOptions=Array.from(new Set([
  ...Array.from({length:12},(_,i)=>`Class ${i+1}`),
  ...Array.from({length:12},(_,i)=>`${i+1}-A`),
  ...Array.from({length:12},(_,i)=>`${i+1}-B`),
  ...data.users.filter(u=>u.role==='student'||u.role==='teacher').map(u=>u.className).filter(Boolean),
  current.className
 ].filter(Boolean)));
 const defaultClass=current.role==='teacher'?current.className:'10-A';
 const emptyExam=(className=defaultClass)=>({title:'New MCQ Quiz',className,duration:10,passing:50,questions:[{id:uid('q'),text:'',options:['','','',''],answer:0}]});
 const [draft,setDraft]=useState(()=>emptyExam());
 // STEP 6: AI Quiz Maker settings — topic/class/level se REAL Cloudflare Workers AI ko request bhejte hain.
 // API secret browser localStorage mein nahi rakhte; page reload par dobara dena hoga.
 const [aiConfig,setAiConfig]=useState({topic:'Introduction to Python',className:current.role==='teacher'?current.className:'10-A',level:'Intermediate',difficulty:'Medium',count:5,language:'English',notes:'',endpoint:'',key:''});
 const [aiBusy,setAiBusy]=useState(false);
 const [aiError,setAiError]=useState('');
 const [aiNotice,setAiNotice]=useState('');
 // Teacher ke liye AI ka response existing editable exam draft mein copy hota hai.
 async function generateAIQuiz(event){
  event.preventDefault();
  if(!staffMode||aiBusy)return;
  setAiError('');setAiNotice('');
  const endpoint=aiConfig.endpoint.trim().replace(/\/$/,'');
  if(!/^https:\/\/[^\s]+$/.test(endpoint)&&!/^http:\/\/localhost:\d+$/.test(endpoint)){
   setAiError('Enter your deployed Cloudflare Worker HTTPS URL, or a localhost Worker URL.');return;
  }
  if(!aiConfig.key.trim()){setAiError('Enter your private demo access key.');return;}
  if(aiConfig.topic.trim().length<3){setAiError('Enter a topic (minimum 3 characters).');return;}
  setAiBusy(true);
  try{
   const reply=await fetch(endpoint+'/api/generate-quiz',{
    method:'POST',headers:{'Content-Type':'application/json','X-Demo-Key':aiConfig.key.trim()},
    body:JSON.stringify({topic:aiConfig.topic.trim(),level:aiConfig.level,difficulty:aiConfig.difficulty,
      count:Number(aiConfig.count),language:aiConfig.language,className:aiConfig.className,notes:aiConfig.notes.slice(0,1500)})
   });
   const payload=await reply.json().catch(()=>({error:'Server did not return valid JSON'}));
   if(!reply.ok)throw new Error(payload.error||'AI generation failed ('+reply.status+')');
   if(!Array.isArray(payload.questions)||payload.questions.length===0)throw new Error('No valid questions returned. Try again.');
   const generated=payload.questions.map(q=>({id:uid('q'),text:q.text,options:q.options,answer:q.answer}));
   // Roman Urdu: AI se naya paper aane par purane edit mode ko reset karte hain.
   setEditingId(null);
   setDraft(d=>({...d,title:payload.title||aiConfig.topic+' AI Quiz',
      className:current.role==='teacher'?current.className:aiConfig.className,questions:generated}));
   setAiNotice(`${generated.length} real AI questions generated. Scroll down, REVIEW EVERY ANSWER and then publish.`);
   flash('AI-generated questions added to editable exam draft');
  }catch(err){setAiError(err.message||'Could not contact the AI Worker.');}
  finally{setAiBusy(false);}
 }

 const studentMode=current.role==='student';
 const staffMode=['admin','teacher'].includes(current.role);
 const visibleExams=data.exams.filter(e=>e.status!=='archived'&&(current.role==='admin'||(current.role==='teacher'&&e.className===current.className)||e.className===current.className));
 const completed=new Set(data.results.filter(r=>r.studentId===current.id).map(r=>r.examId));
 const submissionLock=React.useRef(false);
 // Account change par doosre user ka paper ya answers screen par nahi rehte.
 useEffect(()=>{
  setActive(null);setAnswers({});setRemaining(0);setDeadline(0);setQuestionIndex(0);
  submissionLock.current=false;
  if(current.role!=='student')return;
  try{
   const saved=JSON.parse(localStorage.getItem(attemptKey)||'null');
   if(!saved)return;
   const exam=data.exams.find(e=>e.id===saved.examId&&e.className===current.className&&e.status==='published');
   if(!exam||data.results.some(r=>r.examId===saved.examId&&r.studentId===current.id)){
    localStorage.removeItem(attemptKey);return;
   }
   setAnswers(saved.answers||{});setDeadline(saved.deadline);setRemaining(Math.max(0,Math.ceil((saved.deadline-Date.now())/1000)));setActive(exam);
  }catch{localStorage.removeItem(attemptKey)}
 },[current.id,current.role,current.className,attemptKey]);
 // Timer actual end timestamp se calculate hota hai; refresh karke extra time nahi milta.
 useEffect(()=>{
  if(!active)return;
  const tick=()=>setRemaining(Math.max(0,Math.ceil((deadline-Date.now())/1000)));
  tick();const timer=setInterval(tick,250);return()=>clearInterval(timer);
 },[active,deadline]);
 // Exam ke selected answers localStorage mein save hote hain taake refresh ke baad resume ho saken.
 useEffect(()=>{
  if(!active||!studentMode)return;
  localStorage.setItem(attemptKey,JSON.stringify({examId:active.id,deadline,answers}));
 },[active,deadline,answers,attemptKey,studentMode]);
 // Naya exam attempt shuru karne se pehle existing result check hota hai.
 function begin(exam){
  unlockSounds();
  if(!studentMode||completed.has(exam.id)){flash('Exam already completed or account not allowed');return}
  if(active){flash('Finish the current exam first');return}
  const end=Date.now()+Number(exam.duration)*60000;
  submissionLock.current=false;setAnswers({});setDeadline(end);setRemaining(Number(exam.duration)*60);setQuestionIndex(0);setActive(exam);
  localStorage.setItem(attemptKey,JSON.stringify({examId:exam.id,deadline:end,answers:{}}));
 }
 // Exam result automatic MCQ marking se banta hai; 1 question = 1 mark.
 // WARNING: Demo client par answer key visible ho sakti hai; production mein backend marking mandatory hai.
 function submitExam(auto=false){
  if(!active||submissionLock.current)return;
  submissionLock.current=true;
  if(data.results.some(r=>r.examId===active.id&&r.studentId===current.id)){
   localStorage.removeItem(attemptKey);setActive(null);flash('Exam was already submitted');return;
  }
  const correct=active.questions.filter(q=>String(q.answer)===String(answers[q.id])).length;
  const score=percent(correct,active.questions.length);
  let examSaved=false;
  change(d=>{
   if(d.results.some(r=>r.examId===active.id&&r.studentId===current.id))return;
   examSaved=true;
   d.results.push({id:uid('r'),examId:active.id,studentId:current.id,correct,total:active.questions.length,percentage:score,passed:score>=Number(active.passing),submittedAt:new Date().toISOString(),autoSubmitted:auto});
   d.notifications.unshift({id:uid('note'),text:`${current.name}: ${active.title} exam submitted, result ${score}%`,date:today(),studentId:current.id});
  });
  if(examSaved)playSuccessBeep();
  localStorage.removeItem(attemptKey);setActive(null);setRemaining(0);
  flash(`Exam ${auto?'time ended — auto-submitted':'submitted'}: ${score}% — ${score>=Number(active.passing)?'PASS':'FAIL'}`);
 }
 // Expired timer par paper automatic submit hota hai.
 useEffect(()=>{if(active&&remaining<=0&&deadline&&Date.now()>=deadline)submitExam(true)},[remaining,active,deadline]);
 // Roman Urdu: Form ke saare MCQ, duration aur correct options save karne se pehle verify hotay hain.
 function saveExam(e,desiredStatus='published'){
  e?.preventDefault?.();
  if(!staffMode)return;
  if(!draft.title.trim()||!draft.questions.length||draft.questions.length>100){flash('Exam title and 1–100 questions required');return}
  if(draft.questions.some(q=>!q.text.trim()||q.options.length!==4||q.options.some(o=>!o.trim())||!Number.isInteger(Number(q.answer))||Number(q.answer)<0||Number(q.answer)>3)){flash('Fill every question, four options and the correct answer');return}
  const duration=Number(draft.duration),passing=Number(draft.passing);
  if(!Number.isInteger(duration)||duration<1||duration>180||!Number.isFinite(passing)||passing<0||passing>100){flash('Check duration (1–180) and passing percentage (0–100)');return}
  if(!classOptions.includes(draft.className)){flash('Select a valid student class');return}
  if(current.role==='teacher'&&draft.className!==current.className){flash('Teacher can create exams for own class only');return}
  if(editingId&&data.results.some(r=>r.examId===editingId)){flash('Exam with submitted results cannot be edited. Create a new quiz to protect results.');return}
  const sanitized={...draft,title:draft.title.trim(),status:desiredStatus,duration,passing,questions:draft.questions.map(q=>({...q,text:q.text.trim(),options:q.options.map(o=>o.trim()),answer:Number(q.answer)}))};
  change(d=>{
   if(editingId){const i=d.exams.findIndex(x=>x.id===editingId);if(i>=0)d.exams[i]={...d.exams[i],...sanitized,updatedAt:new Date().toISOString()};}
   else d.exams.push({...sanitized,id:uid('exam'),createdAt:new Date().toISOString()});
  });
  setDraft(emptyExam());setEditingId(null);
  flash(desiredStatus==='draft'?'Quiz saved as draft':'Quiz published successfully');
 }
 // Roman Urdu: Existing quiz ke questions editor mein load hotay hain; submitted results walay exams lock rehte hain.
 function editExam(exam){
  if(!staffMode)return;
  if(data.results.some(r=>r.examId===exam.id)){flash('This exam has student results. Editing is locked to preserve completed scores.');return}
  setEditingId(exam.id);
  setDraft({title:exam.title,className:exam.className,duration:exam.duration,passing:exam.passing,questions:structuredClone(exam.questions)});
  document.getElementById('nexus-exam-editor')?.scrollIntoView({behavior:'smooth',block:'start'});
 }
 // Roman Urdu: Class ke tamam tests mein status Draft/Published toggle kar sakte hain.
 function togglePublish(exam){
  if(!staffMode)return;
  change(d=>{const item=d.exams.find(x=>x.id===exam.id);if(item)item.status=item.status==='published'?'draft':'published'});
  flash(exam.status==='published'?'Exam moved to Draft':'Exam published');
 }
 // Roman Urdu: Delete se pehle confirmation; result wala exam archive hota hai taake student result na khoye.
 function deleteExam(exam){
  if(!staffMode)return;
  const hasResults=data.results.some(r=>r.examId===exam.id);
  const message=hasResults?`Archive "${exam.title}"? Student results will be kept, and the exam will disappear from the exams list.`:`Permanently delete "${exam.title}"? This cannot be undone.`;
  if(!window.confirm(message))return;
  change(d=>{if(hasResults){const x=d.exams.find(x=>x.id===exam.id);if(x)x.status='archived';}
   else d.exams=d.exams.filter(x=>x.id!==exam.id);
  });
  if(editingId===exam.id){setEditingId(null);setDraft(emptyExam())}
  flash(hasResults?'Exam archived; previous student results preserved':'Exam deleted');
 }
 // Roman Urdu: Editor reset karein jab user naya quiz banana chaahe.
 function newExam(){setEditingId(null);setDraft(emptyExam());flash('New quiz editor ready')}
 // Question editor mein selected field safely update karta hai.
 function changeQuestion(id,callback){setDraft(d=>({...d,questions:d.questions.map(q=>q.id===id?callback(q):q)}))}
 // Active exam ko question-by-question dikhata hai, answered progress ke saath.
 if(active){
  const q=active.questions[questionIndex]||active.questions[0];
  const answered=Object.keys(answers).filter(k=>answers[k]!==undefined).length;
  return <Panel title={active.title} side={<Badge><Timer size={13}/> {String(Math.floor(remaining/60)).padStart(2,'0')}:{String(remaining%60).padStart(2,'0')}</Badge>}>
   <p className="callout">Live MCQ test • One demo attempt • Questions auto-save in this browser. Timer ends at its original deadline after refresh. Production exams need server-side timing and grading.</p>
   <div className="exam-progress"><strong>Question {questionIndex+1} / {active.questions.length}</strong><span>{answered} answered · {active.questions.length-answered} remaining</span></div>
   <div className="exam-progress-track"><div style={{width:`${percent(answered,active.questions.length)}%`}}/></div>
   <div className="question" key={q.id}><h3>{questionIndex+1}. {q.text}</h3>{q.options.map((option,i)=><label className={'option '+(answers[q.id]===String(i)?'option-selected':'')} key={i}><input type="radio" name={q.id} checked={answers[q.id]===String(i)} onChange={()=>setAnswers(a=>({...a,[q.id]:String(i)}))}/>{option}</label>)}</div>
   <div className="exam-navigation"><button type="button" className="btn secondary" disabled={questionIndex===0} onClick={()=>setQuestionIndex(i=>i-1)}>Previous</button><button type="button" className="btn secondary" disabled={questionIndex===active.questions.length-1} onClick={()=>setQuestionIndex(i=>i+1)}>Next Question</button><button type="button" className="btn" onClick={()=>{if(window.confirm(`Submit exam? ${active.questions.length-answered} unanswered question(s).`))submitExam(false)}}>Submit Exam</button></div>
   <div className="question-pills">{active.questions.map((item,i)=><button type="button" key={item.id} className={'question-pill '+(i===questionIndex?'selected ':'')+(answers[item.id]!==undefined?'answered':'')} onClick={()=>setQuestionIndex(i)}>{i+1}</button>)}</div>
  </Panel>;
 }
 return <>
  <Panel title="MCQ Examinations" side={<Badge>{visibleExams.filter(e=>e.status==='published').length} published</Badge>}>
   <p className="muted small">Student account se exam attempt karo. Admin/Teacher account se naya test publish karo. Results tab mein automatic marks dekho.</p>
   <div className="exam-grid">{visibleExams.map(exam=><div className="exam-card" key={exam.id}><BookOpen color="#f47b20"/><h3>{exam.title}</h3><p className="muted">Class {exam.className} · {exam.questions.length} MCQs · {exam.duration} min</p><p>Passing: {exam.passing}% · {exam.status.toUpperCase()}</p>{studentMode?exam.status==='published'&&<button className="btn" disabled={completed.has(exam.id)} onClick={()=>begin(exam)}>{completed.has(exam.id)?'Attempt completed':'Start MCQ Exam'}</button>:<div className="button-row"><Badge>{exam.status}</Badge>{staffMode&&<>
    <button type="button" className="btn secondary" onClick={()=>editExam(exam)}><Pencil size={14}/> Edit</button>
    <button type="button" className="btn secondary" onClick={()=>togglePublish(exam)}>{exam.status==='published'?'Move to Draft':'Publish'}</button>
    <button type="button" className="btn secondary exam-delete" onClick={()=>deleteExam(exam)}><Trash2 size={14}/> Delete</button>
   </>}</div>}</div>)}</div>
   {!visibleExams.length&&<p className="muted">No exams for your class yet.</p>}
  </Panel>
  {staffMode&&<Panel title="AI Quiz Maker — Generate From Topic">
   <p className="callout">REAL AI via Cloudflare Workers AI (not fixed questions). Add topic, class level and difficulty, generate suggestions, then review/edit answers before publishing. Requires your own free-tier Cloudflare AI Worker setup.</p>
   <form onSubmit={generateAIQuiz}>
    <div className="form-grid">
     <label>Quiz topic<input required value={aiConfig.topic} maxLength={120} placeholder="e.g. Python Loops or Photosynthesis" onChange={e=>setAiConfig(c=>({...c,topic:e.target.value}))}/></label>
     <label>Student class / section<select value={current.role==='teacher'?current.className:aiConfig.className} disabled={current.role==='teacher'} onChange={e=>setAiConfig(c=>({...c,className:e.target.value}))}>{classOptions.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
     <label>Student level<select value={aiConfig.level} onChange={e=>setAiConfig(c=>({...c,level:e.target.value}))}><option>Primary (Grades 1–5)</option><option>Middle (Grades 6–8)</option><option>Secondary (Grades 9–10)</option><option>Intermediate</option><option>Undergraduate</option></select></label>
     <label>Difficulty<select value={aiConfig.difficulty} onChange={e=>setAiConfig(c=>({...c,difficulty:e.target.value}))}><option>Easy</option><option>Medium</option><option>Hard</option></select></label>
     <label>Number of MCQs (2–15)<input type="number" min="2" max="15" value={aiConfig.count} onChange={e=>setAiConfig(c=>({...c,count:e.target.value}))}/></label>
     <label>Question language<select value={aiConfig.language} onChange={e=>setAiConfig(c=>({...c,language:e.target.value}))}><option>English</option><option>Urdu</option><option>Hindi</option></select></label>
     <label>Cloudflare Worker URL<input required placeholder="https://nexus-quiz-ai.your-name.workers.dev" value={aiConfig.endpoint} onChange={e=>setAiConfig(c=>({...c,endpoint:e.target.value}))}/></label>
     <label>Private demo access key<input type="password" required placeholder="Secret from Cloudflare Worker setup" value={aiConfig.key} onChange={e=>setAiConfig(c=>({...c,key:e.target.value}))}/></label>
    </div>
    <label className="ai-notes-label">Optional syllabus context / instructions<textarea rows="3" maxLength={1500} placeholder="e.g. Focus on while loops and for loops; do not ask about recursion." value={aiConfig.notes} onChange={e=>setAiConfig(c=>({...c,notes:e.target.value}))}/></label>
    <div className="button-row"><button type="submit" className="btn" disabled={aiBusy}><Sparkles size={16}/>{aiBusy?'Generating with AI…':'Generate AI Questions'}</button><span className="muted small">Teacher must review AI answers before publication.</span></div>
    {aiError&&<p className="ai-error" role="alert">{aiError}</p>}
    {aiNotice&&<p className="ai-success" role="status">{aiNotice}</p>}
   </form>
  </Panel>}
  {staffMode&&<div id="nexus-exam-editor"><Panel title={editingId?'Edit MCQ Exam':'Review & Publish MCQ Exam'} side={<button type="button" className="btn secondary" onClick={newExam}><Plus size={15}/> New Quiz</button>}><form onSubmit={e=>saveExam(e,'published')}>
   <div className="form-grid"><label>Exam title<input value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})} maxLength={120} required/></label><label>Class / Section<select value={draft.className} onChange={e=>setDraft({...draft,className:e.target.value})} disabled={current.role==='teacher'}>{classOptions.map(c=><option key={c} value={c}>{c}</option>)}</select></label><label>Duration (minutes)<input type="number" min="1" max="180" value={draft.duration} onChange={e=>setDraft({...draft,duration:e.target.value})} required/></label><label>Passing percentage<input type="number" min="0" max="100" value={draft.passing} onChange={e=>setDraft({...draft,passing:e.target.value})} required/></label></div>
   {draft.questions.map((q,ix)=><div className="question" key={q.id}><div className="question-editor-top"><h3>Question {ix+1}</h3>{draft.questions.length>1&&<button type="button" className="mini-btn danger" onClick={()=>setDraft(d=>({...d,questions:d.questions.filter(z=>z.id!==q.id)}))}><Trash2 size={14}/> Remove</button>}</div><input className="full-input" placeholder="Write the question" value={q.text} onChange={e=>changeQuestion(q.id,old=>({...old,text:e.target.value}))} required/>{q.options.map((opt,oi)=><div className="answer-row" key={oi}><label><input type="radio" name={'correct'+q.id} checked={q.answer===oi} onChange={()=>changeQuestion(q.id,old=>({...old,answer:oi}))}/> Correct</label><input value={opt} placeholder={'Option '+(oi+1)} onChange={e=>changeQuestion(q.id,old=>({...old,options:old.options.map((value,j)=>j===oi?e.target.value:value)}))} required/></div>)}</div>)}
   <div className="button-row"><button type="button" className="btn secondary" disabled={draft.questions.length>=100} onClick={()=>setDraft(d=>({...d,questions:[...d.questions,{id:uid('q'),text:'',options:['','','',''],answer:0}]}))}><Plus size={16}/> Add Question</button><button className="btn secondary" type="button" onClick={()=>saveExam(null,'draft')}><BookOpen size={16}/> Save as Draft</button><button className="btn" type="submit">{editingId?'Save & Publish Changes':'Publish MCQ Exam'}</button></div>
   <p className="muted small">Note: Existing student results are protected. Exams with completed attempts cannot have their question keys changed in this demo.</p>
  </form></Panel></div>}
 </>;
}
// Obtained marks, percentage, pass/fail aur print-to-PDF view banata hai.
function Results({data,results}){return <Panel title="Academic results" side={<button className="btn secondary" onClick={()=>window.print()}><Printer size={16}/> Print / Save PDF</button>}><div className="table-wrap"><table><thead><tr><th>Student</th><th>Exam</th><th>Score</th><th>Percentage</th><th>Status</th></tr></thead><tbody>{results.map(r=><tr key={r.id}><td>{getStudentName(data,r.studentId)}</td><td>{data.exams.find(e=>e.id===r.examId)?.title}</td><td>{r.correct}/{r.total}</td><td><strong>{r.percentage}%</strong></td><td><span className={'result '+(r.passed?'pass':'fail')}>{r.passed?'PASS':'FAIL'}</span></td></tr>)}</tbody></table></div>{!results.length&&<p className="muted">No results for this demo account yet.</p>}<p className="muted small">Percentages are calculated automatically. In this MCQ system each question carries equal marks.</p></Panel>}
// Attendance aur MCQ results ke sample summary charts calculate karta hai.
function Analytics({students,results,attendance}){let total=attendance.length;let present=attendance.filter(a=>a.status==='present').length;let avg=results.length?Math.round(results.reduce((sum,r)=>sum+r.percentage,0)/results.length):0;return <><div className="metrics"><Metric label="Visible Students" value={students.length} Icon={Users}/><Metric label="Attendance Records" value={total} Icon={QrCode}/><Metric label="Attendance Rate" value={percent(present,total)+'%'} Icon={BarChart3}/><Metric label="Average Exam Score" value={avg+'%'} Icon={GraduationCap}/></div><Panel title="Student attendance overview"><div className="bar-chart">{students.map(s=>{let rows=attendance.filter(a=>a.studentId===s.id);let value=percent(rows.filter(a=>a.status==='present').length,rows.length);return <div className="bar-row" key={s.id}><span>{s.name}</span><div className="track"><div style={{width:value+'%'}}/></div><strong>{value}%</strong></div>})}</div><p className="muted small">Charts use only the current demo browser's sample records.</p></Panel></>}
// Browser se permission le kar live camera preview dikhata hai; face recognition nahi.
function CameraPreview(){const [stream,setStream]=useState(null);const video=React.useRef(null);useEffect(()=>{if(stream&&video.current)video.current.srcObject=stream;return()=>{if(stream)stream.getTracks().forEach(t=>t.stop())}},[stream]);async function start(){try{const s=await navigator.mediaDevices.getUserMedia({video:true,audio:false});setStream(s)}catch{alert('Camera access needs permission and HTTPS or localhost.')}}function stop(){stream?.getTracks().forEach(t=>t.stop());setStream(null)}return <Panel title="Camera preview prototype"><p className="callout">Camera preview only. Face recognition, liveness detection, identity verification and CCTV ingestion are NOT implemented. Ask for consent before filming anyone.</p><div className="camera-box">{stream?<video ref={video} autoPlay playsInline muted/>:<div className="camera-empty"><Camera size={45}/><span>Camera is offline</span></div>}</div><div className="button-row"><button className="btn" onClick={start} disabled={!!stream}>Enable camera</button><button className="btn secondary" onClick={stop} disabled={!stream}>Stop camera</button></div></Panel>}

// Phone QR pairing link deliberately opens a dedicated camera screen without a demo login.
// The phone never receives laptop users/face templates and cannot change attendance directly.
export default function App(){
 const params=new URLSearchParams(location.search);
 const room=params.get('mobile-room'),key=params.get('mobile-key');
 return room?<MobileSender room={room} pairKey={key||''}/>:params.get('mode')==='cloud'?<CloudPortal/>:<DashboardApp/>;
}
