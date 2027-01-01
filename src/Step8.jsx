/**
 * STEP 8 - Role login, self registration, approval, parent activation and ID card.
 * Roman Urdu: Student ka signup 'pending' hota hai, sirf admin approve karta hai.
 * IMPORTANT: Browser localStorage demo hai. Real users ke liye server auth, RLS,
 * secure OTP delivery aur a separate encrypted photo store required honge.
 */
import React,{useState,useEffect} from 'react';
import QRCode from 'qrcode';
import {School,ShieldCheck,UserPlus,LockKeyhole,LogIn,Camera,Printer,Send,CheckCircle2,Clock,Users,AlertTriangle,GraduationCap,UserCheck,UserX,RefreshCw,Trash2} from 'lucide-react';
import {uid,percent,assignRollNumber,today} from './data';
import {normalizePhone,normalizeUsername,checkPhone,newParentSetupCode,sha256,hashPassword,verifyPassword,classOptions,shrinkImage,seedDemoUsers,parentActivationState,makeTeacherAccount,newTeacherPasswordReset,validUserPassword,DEMO_PASSWORD,DEMO_ACCOUNTS} from './step8-auth';
import {recoveryAccount,requestRecovery,issueRecovery,cancelRecovery,completeRecovery,editParentRecord,deleteUnlinkedParent,linkedChildren,duplicateParentsByPhone,chooseParentKeeper,mergeDuplicateParents,recoveryBlockReason,canRequestRecovery,deleteDisabledTeacher} from './step8-account-management';
import {whatsAppDraftUrl,parentActivationMessage,passwordResetMessage} from './step8-whatsapp.js';
import {GENDER_OPTIONS,validDateOfBirth} from './student-profile.js';

import {cleanParentEmail,recordApprovedParentEmail} from './parent-notifications.js';

const emptyForm={name:'',username:'',password:'',confirm:'',className:'10-A',gender:'',dateOfBirth:'',parentName:'',parentWhatsapp:'',parentEmail:'',photo:''};
function Note(){return <p className="step8-warning"><AlertTriangle size={17}/> LOCAL DEMO: Use fictional student records. Do not enter real children's photos, passwords or parent numbers. Separate devices do not share this data.</p>}
const fieldSetter=setter=>(key,value)=>setter(prev=>({...prev,[key]:value}));

// One-click FREE WhatsApp draft: this NEVER sends a message itself.
// Admin verifies the number, opens WhatsApp, checks the recipient and presses Send.
function WhatsAppOneClick({phone,message,flash}){
 const link=whatsAppDraftUrl(phone,message);
 if(!link)return <p className="step8-warning">No verified Pakistan WhatsApp number on this record. Correct the phone number and generate a fresh code before sharing.</p>;
 const normalized=normalizePhone(phone);
 async function copyMessage(){
  try{
   if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
   await navigator.clipboard.writeText(message);
   flash('WhatsApp message copied. Open the correct chat and press Send manually.');
  }catch{flash('Clipboard unavailable. Use the WhatsApp button or copy the code manually.');}
 }
 return <div className="step8-whatsapp-action">
  <p className="muted">Recipient: +{normalized.slice(0,2)}******{normalized.slice(-4)}. Check the number and recipient in WhatsApp first. No message is sent until you press Send.</p>
  <div className="button-row"><a className="btn" target="_blank" rel="noopener noreferrer" href={link}><Send size={15}/> Open WhatsApp with message (FREE)</a><button className="mini-btn" type="button" onClick={copyMessage}>Copy message</button></div>
 </div>;
}



// Private local-demo enrollment. Never store the five image files in localStorage.
async function signupFaceRequest(action,body){
 const r=await fetch('/api/walk/signup/'+action,{
  method:'POST',headers:{'X-Local-Face':'1'},body,cache:'no-store'
 });
 const result=await r.json().catch(()=>null);
 if(r.status===403)throw Error('Open the private Step184 Chrome login link.');
 if(!r.ok)throw Error(typeof result?.detail==='string'?result.detail:'Face enrollment service unavailable.');
 return result;
}
function signupPhotoBody(files,consent){
 const b=new FormData();
 b.set('consent',String(consent));
 for(const file of files)b.append('photos',file,file.name);
 return b;
}

export function LoginPortal({data,change,onLogin}){
 const [tab,setTab]=useState('login');
 const [login,setLogin]=useState({username:'',password:''});
 const [form,setForm]=useState(emptyForm);
 const [faceFiles,setFaceFiles]=useState([]),[faceConsent,setFaceConsent]=useState(false);
 const [activate,setActivate]=useState({phone:'',code:'',password:'',confirm:''});
 const [recovery,setRecovery]=useState({role:'student',identifier:'',code:'',password:'',confirm:''});
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [seeded,setSeeded]=useState(false);
 const f=fieldSetter(setForm),a=fieldSetter(setActivate),l=fieldSetter(setLogin),r=fieldSetter(setRecovery);
 const switchTab=value=>{setTab(value);setMessage('')};
 useEffect(()=>{let mounted=true;seedDemoUsers(data.users).then(updates=>{
  if(!mounted)return;
  if(updates.length)change(d=>{updates.forEach(p=>{const u=d.users.find(x=>x.id===p.id);if(u&&!u.passwordHash)Object.assign(u,p)})});
  setSeeded(true);
 }).catch(()=>setMessage('Secure local browser features unavailable. Open using localhost or HTTPS.'));
 return()=>{mounted=false}},[]);
 async function tryLogin(e){e.preventDefault();setBusy(true);setMessage('');try{
  const name=normalizeUsername(login.username);
  const user=data.users.find(u=>normalizeUsername(u.username||u.email)===name||u.role==='parent'&&normalizePhone(u.username)===normalizePhone(name)&&checkPhone(name));
  if(!user||!await verifyPassword(user,login.password))throw Error('Incorrect username/phone or password. Use Forgot Password if needed.');
  if(user.status==='rejected'||user.status==='disabled')throw Error('Account not available. Contact school admin.');
  onLogin(user.id);
 }catch(err){setMessage(err.message)}finally{setBusy(false)}}
 async function register(e){e.preventDefault();setBusy(true);setMessage('');try{
  const username=normalizeUsername(form.username),phone=normalizePhone(form.parentWhatsapp);
  // Parent email validate karo before staging any face photos.
  const parentEmail=cleanParentEmail(form.parentEmail,true);
  if(form.name.trim().length<3||!username||username.length<4)throw Error('Enter student name and username (at least 4 characters).');
  if(!/^[a-z0-9._@-]{4,80}$/.test(username))throw Error('Username: letters, numbers, dots, @ or underscore only.');
  if(data.users.some(x=>normalizeUsername(x.username||x.email)===username))throw Error('That username already exists');
  if(!validUserPassword(form.password)||form.password!==form.confirm)throw Error('Enter a non-empty password and matching confirmation. A longer password is safer.');
  if(!GENDER_OPTIONS.includes(form.gender))throw Error('Please select a gender option.');
  if(!validDateOfBirth(form.dateOfBirth))throw Error('Enter a real date of birth between 1900 and today.');
  if(!form.parentName.trim()||!checkPhone(phone))throw Error('Parent name and valid Pakistan mobile number required');
  if(!form.photo)throw Error('Upload a student photo for the digital ID');
  if(!faceConsent||faceFiles.length!==5)throw Error('Confirm adult volunteer consent and select five photos.');
  const hashed=await hashPassword(form.password);
  const staged=await signupFaceRequest('stage',signupPhotoBody(faceFiles,faceConsent));
  if(!staged?.pending_id)throw Error('No pending enrollment reference received.');
  try{change(d=>{
   if(d.users.some(x=>normalizeUsername(x.username||x.email)===username))throw Error('That username already exists');
   d.users.push({id:uid('student'),facePendingId:staged.pending_id,faceEnrollment:'pending',role:'student',name:form.name.trim(),username,className:form.className,gender:form.gender,dateOfBirth:form.dateOfBirth,rollNumber:'',parentName:form.parentName.trim(),parentWhatsapp:phone,parentEmail,photo:form.photo,parentId:null,status:'pending',createdAt:new Date().toISOString(),...hashed});
  });}catch(err){
   const cleanup=new FormData();cleanup.set('pending_id',staged.pending_id);
   await signupFaceRequest('discard',cleanup).catch(()=>{});
   throw err;
  }
  setFaceFiles([]);setFaceConsent(false);
  setForm(emptyForm);setTab('login');setLogin({username,password:''});setMessage('Registration submitted! Admin approval is required. Your roll number will be assigned after approval.');
 }catch(err){setMessage(err.message)}finally{setBusy(false)}}
 async function setParentPassword(e){e.preventDefault();setBusy(true);setMessage('');try{
  const phone=normalizePhone(activate.phone);
  const parent=data.users.find(u=>u.role==='parent'&&normalizePhone(u.username||u.phone)===phone);
  const state=parentActivationState(parent);
  if(state==='missing')throw Error('No active parent setup invitation. Ask Admin to issue a setup code.');
  if(state==='expired')throw Error('Old OTP expired. Ask Admin for a new setup code.');
  if(state==='locked')throw Error('Too many incorrect attempts. Ask Admin to generate a new setup code.');
  const digest=await sha256(`${parent.id}:${activate.code.trim().toUpperCase()}`);
  if(digest!==parent.activationHash){change(d=>{const p=d.users.find(u=>u.id===parent.id);if(p)p.activationAttempts=(p.activationAttempts||0)+1});throw Error('Invalid activation code');}
  if(!validUserPassword(activate.password)||activate.password!==activate.confirm)throw Error('Enter a non-empty password and matching confirmation.');
  const hashed=await hashPassword(activate.password);
  change(d=>{const p=d.users.find(u=>u.id===parent.id);if(p)Object.assign(p,{...hashed,status:'active',activationHash:null,activationExpires:null,activationAttempts:0})});
  setActivate({phone:'',code:'',password:'',confirm:''});setTab('login');setLogin({username:phone,password:''});setMessage('Parent password saved. Account activated; log in with your mobile number and new password.');
 }catch(err){setMessage(err.message)}finally{setBusy(false)}}
 function requestForgotPassword(e){e.preventDefault();setMessage('');
  try{
   // Valid and unmatched usernames are written to the Admin review inbox.
   // No public account-existence details are revealed.
   change(d=>requestRecovery(d,recovery.role,recovery.identifier));
   setMessage('Reset request sent for Admin review. Admin must check the exact registered username and account status, then verify identity before issuing a one-time code. Nothing is sent automatically.');
  }catch(err){setMessage('Could not save the request in this browser. Check browser storage permissions and use the same localhost address. '+(err.message||''));}
 }
 async function saveForgotPassword(e){e.preventDefault();setBusy(true);setMessage('');try{
  if(recovery.password!==recovery.confirm||!validUserPassword(recovery.password))throw Error('New password and confirmation must match and be non-empty.');
  let error=null;
  // Persist wrong-code attempts even though validation reports an error.
  const d=structuredClone(data);
  try{await completeRecovery(d,recovery.role,recovery.identifier,recovery.code,recovery.password)}catch(err){error=err}
  if(error){
   const candidate=recoveryAccount(d,recovery.role,recovery.identifier);
   if(candidate)change(latest=>{const target=latest.users.find(u=>u.id===candidate.id);if(target&&target.passwordResetHash===candidate.passwordResetHash)target.passwordResetAttempts=Math.max(Number(target.passwordResetAttempts||0),Number(candidate.passwordResetAttempts||0))});
   throw error;
  }
  const modified=recoveryAccount(d,recovery.role,recovery.identifier);
  if(!modified)throw Error('Recovery failed');
  change(latest=>{const target=latest.users.find(u=>u.id===modified.id);if(target){target.salt=modified.salt;target.passwordHash=modified.passwordHash;target.passwordChangedAt=modified.passwordChangedAt;cancelRecovery(latest,modified.id)}});
  const id=recovery.identifier;
  setRecovery({role:'student',identifier:'',code:'',password:'',confirm:''});setLogin({username:id,password:''});setTab('login');
  setMessage('Password changed successfully. Sign in with your new password. Your previous password no longer works.');
 }catch(err){setMessage(err.message)}finally{setBusy(false)}}
 return <div className="step8-entry"><div className="step8-portal">
  <div className="step8-cover"><div className="step8-logo"><School size={30}/> NEXUS <span>AI</span></div><h1>One school.<br/>Four smart dashboards.</h1><p>AI Quiz Maker · Attendance · Student Registration · Smart ID Card · Parent Portal</p><div className="step8-pill-row"><span>Admin</span><span>Teacher</span><span>Student</span><span>Parent</span></div><div className="step8-cover-foot">STEP 8 · School Management Demonstration</div></div>
  <div className="step8-auth-form"><Note/><div className="step8-tabs"><button className={tab==='login'?'selected':''} onClick={()=>switchTab('login')}>Login</button><button className={tab==='register'?'selected':''} onClick={()=>switchTab('register')}>Student Sign Up</button><button className={tab==='activate'?'selected':''} onClick={()=>switchTab('activate')}>Parent Activation</button><button className={tab==='forgot'?'selected':''} onClick={()=>switchTab('forgot')}>Forgot Password</button></div>
  {message&&<p role="status" className="step8-status">{message}</p>}
  {tab==='login'&&<form onSubmit={tryLogin}><h2>Welcome back</h2><p className="muted">Login opens the dashboard for your approved role.</p><label>Username / Email / Parent mobile<input value={login.username} onChange={e=>l('username',e.target.value)} autoComplete="username" required/></label><label>Password<input type="password" value={login.password} onChange={e=>l('password',e.target.value)} autoComplete="current-password" required/></label><button className="btn block" disabled={busy||!seeded}><LogIn size={16}/> {busy?'Checking...':'Login'}</button><button className="mini-btn" type="button" onClick={()=>{r('identifier',login.username);switchTab('forgot')}}>Forgot your password?</button><p style={{marginTop:12,marginBottom:4}}><a className="mini-btn" href="/?mode=cloud">Online Login</a></p><div className="demo-credentials"><strong>Try sample accounts</strong><p>Demo password: <code>{DEMO_PASSWORD}</code></p><div className="demo-account-grid">{DEMO_ACCOUNTS.map(([role,username])=><button type="button" key={role} onClick={()=>setLogin({username,password:DEMO_PASSWORD})}>{role}</button>)}</div></div></form>}
  {tab==='register'&&<form onSubmit={register}><h2>Register as Student</h2><p className="muted">Admin generates your roll number automatically after approval.</p><div className="form-grid"><label>Student full name *<input required maxLength={90} value={form.name} onChange={e=>f('name',e.target.value)}/></label><label>Class & section *<select value={form.className} onChange={e=>f('className',e.target.value)}>{classOptions().map(c=><option key={c}>{c}</option>)}</select></label><label>Gender *<select required value={form.gender} onChange={e=>f('gender',e.target.value)}><option value="">Select gender</option>{GENDER_OPTIONS.map(option=><option key={option} value={option}>{option}</option>)}</select></label><label>Date of birth *<input required type="date" min="1900-01-01" max={new Date().toLocaleDateString('en-CA')} value={form.dateOfBirth} onChange={e=>f('dateOfBirth',e.target.value)}/></label><label>Parent full name *<input required value={form.parentName} onChange={e=>f('parentName',e.target.value)} maxLength={90}/></label><label>Parent WhatsApp number *<input required type="tel" placeholder="03xxxxxxxxx" value={form.parentWhatsapp} onChange={e=>f('parentWhatsapp',e.target.value)}/></label><label>Parent email *<input required type="email" maxLength={254} autoComplete="email" value={form.parentEmail} onChange={e=>f('parentEmail',e.target.value)} placeholder="parent@example.com"/></label><label>Student username *<input required value={form.username} onChange={e=>f('username',e.target.value)} autoComplete="username"/></label><label>Student password *<input required type="password" value={form.password} onChange={e=>f('password',e.target.value)} autoComplete="new-password"/></label><label>Confirm password *<input required type="password" value={form.confirm} onChange={e=>f('confirm',e.target.value)}/></label><label>Student photo *<input type="file" accept="image/*" onChange={async e=>{try{const photo=await shrinkImage(e.target.files[0]);f('photo',photo);setMessage('Photo prepared for ID card')}catch(err){setMessage(err.message)}}}/></label>{form.photo&&<div className="step8-photo-preview"><img src={form.photo} alt="Student photo preview"/><span>Student photo selected</span></div>}</div><fieldset style={{margin:'12px 0',padding:12,border:'1px solid #ddd',borderRadius:8}}>
   <legend>Face Enrollment - 5 Samples</legend>
   <p className="muted">Five different photos of the same consenting adult volunteer. JPG, PNG or WebP, up to 4 MB each. The existing ID photo remains separate.</p>
   <input aria-label="Five face samples" type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>setFaceFiles(Array.from(e.target.files||[]))}/>
   <small>{faceFiles.length}/5 samples selected</small>
   <label><input type="checkbox" checked={faceConsent} disabled={busy} onChange={e=>setFaceConsent(e.target.checked)}/> I am a consenting adult volunteer using fictional student details for this local demo.</label>
   <p className="muted">Pending samples are encrypted on this laptop for up to seven days. Staff approval is required.</p>
  </fieldset><p className="muted">Password may be 5 or 6 characters or longer in this local demo. A long, unique password is strongly recommended for real use.</p><button className="btn block" disabled={busy}><UserPlus size={16}/> {busy?'Submitting...':'Submit Registration'}</button></form>}
  {tab==='activate'&&<form onSubmit={setParentPassword}><h2>Parent first-time activation</h2><p className="muted">Admin manually sends a one-use setup code via WhatsApp. The new demo code does not expire automatically; five incorrect attempts lock it.</p><label>Verified mobile number *<input type="tel" required value={activate.phone} placeholder="03xxxxxxxxx" onChange={e=>a('phone',e.target.value)}/></label><label>One-time setup code *<input required maxLength={12} autoCapitalize="characters" autoComplete="off" value={activate.code} onChange={e=>a('code',e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/></label><label>Create your password *<input type="password" required value={activate.password} onChange={e=>a('password',e.target.value)}/></label><label>Confirm new password *<input type="password" required value={activate.confirm} onChange={e=>a('confirm',e.target.value)}/></label><button className="btn block" disabled={busy}><LockKeyhole size={16}/> Activate Parent Account</button></form>}
  {tab==='forgot'&&<div><h2>Forgot Password</h2><p className="muted">For Students and Parents. Request a reset; Admin must verify identity before issuing a one-time code. This is a same-browser demo and sends no automatic WhatsApp or SMS.</p><form onSubmit={requestForgotPassword}><label>Account type<select value={recovery.role} onChange={e=>r('role',e.target.value)}><option value="student">Student</option><option value="parent">Parent</option></select></label><label>{recovery.role==='parent'?'Parent mobile':'Student username'}<input required value={recovery.identifier} onChange={e=>r('identifier',e.target.value)} placeholder={recovery.role==='parent'?'03xxxxxxxxx':'student username'}/></label><button className="btn secondary block" type="submit">Request Reset from Admin</button></form><form onSubmit={saveForgotPassword}><label>One-time reset code from Admin<input required value={recovery.code} maxLength={12} onChange={e=>r('code',e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/></label><label>New password<input type="password" required value={recovery.password} onChange={e=>r('password',e.target.value)}/></label><label>Confirm new password<input type="password" required value={recovery.confirm} onChange={e=>r('confirm',e.target.value)}/></label><button className="btn block" disabled={busy}>Set New Password</button></form><button type="button" className="mini-btn" onClick={()=>switchTab('login')}>Back to Login</button></div>}
  </div>
 </div></div>;
}

// Pending Approval screen for students waiting for Admin verification.
export function PendingApproval({user,onLogout}){return <div className="step8-entry"><div className="step8-pending"><Clock size={50} color="#f47b20"/><h1>{user.role==='parent'?'Parent account activation required':'Registration pending approval'}</h1><p>Welcome, <strong>{user.name}</strong>. {user.role==='parent'?'Ask Admin for a fresh one-time parent activation code, then use Parent Activation to set your own password.':'Your username and password are working, but the school admin must verify your student registration first.'}</p><p className="muted">Class: {user.className} · Username: {user.username}</p><p className="step8-warning">Your dashboard, exam results and Digital ID are locked until approval. No message or OTP has been sent.</p><button className="btn" onClick={onLogout}>Back to login</button></div></div>}

export function FirstLoginPassword({user,change,onComplete,onLogout}){
 const [pass,setPass]=useState(''),[confirm,setConfirm]=useState(''),[error,setError]=useState('');
 async function save(e){e.preventDefault();if(!validUserPassword(pass)||pass!==confirm){setError('Enter a non-empty password and matching confirmation. Longer is safer.');return}try{const hashed=await hashPassword(pass);change(d=>{let u=d.users.find(x=>x.id===user.id);if(u)Object.assign(u,{...hashed,mustChangePassword:false})});onComplete()}catch{setError('Could not set password')}}
 return <div className="step8-entry"><div className="step8-pending"><h2>Set your own password</h2><p>This is a temporary teacher account. Change its password before opening the dashboard.</p><form onSubmit={save}><label>New password<input type="password" value={pass}  onChange={e=>setPass(e.target.value)} required/></label><label>Confirm new password<input type="password" value={confirm}  onChange={e=>setConfirm(e.target.value)} required/></label>{error&&<p>{error}</p>}<button className="btn block">Save and continue</button></form><button className="mini-btn" onClick={onLogout}>Logout</button></div></div>}

export function AdminAccounts({data,change,flash,teachersOnly=false}){
 const requests=data.users.filter(u=>u.role==='student'&&u.status==='pending');
 const [teacherForm,setTeacherForm]=useState({name:'',username:'',className:'10-A'});
 const [temporary,setTemporary]=useState(null);
 const [invitation,setInvitation]=useState(null);
 const [resetInvitation,setResetInvitation]=useState(null);
 const [busy,setBusy]=useState(false);
 async function approve(student){
  if(busy)return;
  if(!window.confirm(`Have you checked school records and parent relationship for ${student.name}? Approve only after verification.${student.facePendingId?' Confirm that the five photos belong to the same verified consenting adult volunteer. Both models will enroll automatically.':''}`))return;
  const phone=normalizePhone(student.parentWhatsapp);
  if(!checkPhone(phone)){flash('Parent phone invalid. Edit registration before approving');return}
  const conflict=data.users.some(u=>u.role==='parent'&&normalizePhone(u.username||u.phone)===phone&&normalizeUsername(u.name)!==normalizeUsername(student.parentName));
  if(conflict){flash('Parent number belongs to a different parent name; manually verify before linking');return}
  setBusy(true);
  try{
   let roll=student.rollNumber;
   if(student.facePendingId){
    // Reserve the existing automatic roll without activating the account.
    change(d=>{
     const u=d.users.find(x=>x.id===student.id);
     if(!u||u.status!=='pending')throw Error('Registration is no longer pending.');
     if(!String(u.rollNumber||'').trim())u.rollNumber=assignRollNumber(d,u.className);
     roll=u.rollNumber;
    });
    const body=new FormData();
    body.set('pending_id',student.facePendingId);body.set('roll',roll);body.set('consent','true');
    flash('Enrolling both face models. Please wait.');
    const result=await signupFaceRequest('approve',body);
    if(result.status!=='enrolled'||result.roll!==roll)throw Error('Face enrollment did not finish.');
   }
   change(d=>{
    const u=d.users.find(x=>x.id===student.id);
    if(!u||u.status!=='pending')throw Error('Registration is no longer pending.');
    const existing=d.users.find(v=>v.role==='parent'&&normalizePhone(v.username||v.phone)===phone);
    if(existing&&normalizeUsername(existing.name)!==normalizeUsername(u.parentName))throw Error('Parent details changed; verify before approving.');
    const parentId=existing?.id||uid('parent');
    if(!existing)d.users.push({id:parentId,role:'parent',name:u.parentName,username:phone,phone,status:'needs_activation',parentOf:[],createdAt:new Date().toISOString()});
    if(!String(u.rollNumber||'').trim())u.rollNumber=assignRollNumber(d,u.className);
    // Sirf approved guardian account par email proposal store karo; existing address overwrite nahi karna.
    recordApprovedParentEmail(d.users.find(v=>v.id===parentId),u);
    u.status='active';u.parentId=parentId;u.approvedAt=new Date().toISOString();
    if(u.facePendingId){u.faceEnrollment='enrolled';delete u.facePendingId;}
    d.notifications.unshift({id:uid('note'),date:today(),text:'Admin approved student '+u.name+'. Parent activation pending.'});
   });
   flash(student.facePendingId?'Student approved and enrolled in both models. Generate parent activation code.':'Student approved. Now generate parent activation code.');
  }catch(err){flash('Approval pending: '+err.message)}finally{setBusy(false)}
 }
 async function reject(student){
  if(busy||!confirm('Reject registration for '+student.name+'?'))return;
  setBusy(true);try{
   if(student.facePendingId){const b=new FormData();b.set('pending_id',student.facePendingId);b.set('roll',student.rollNumber||'');await signupFaceRequest('discard',b);}
   change(d=>{let u=d.users.find(x=>x.id===student.id);if(u){u.status='rejected';delete u.facePendingId;}});flash('Registration rejected');
  }catch(err){flash(err.message)}finally{setBusy(false)}
 }
 async function replacePending(student,files){
  if(busy||!student.facePendingId||files.length!==5)return flash('Select five new samples.');
  if(!confirm('Confirm this is the same consenting adult volunteer. Replace pending photos only?'))return;
  setBusy(true);try{
   const body=signupPhotoBody(files,true);
   body.set('pending_id',student.facePendingId);body.set('roll',student.rollNumber||'');
   await signupFaceRequest('replace',body);flash('Pending photos replaced. Click Approve to retry.');
  }catch(err){flash(err.message)}finally{setBusy(false)}
 }
 async function generateParentCode(parent){
  if(parent.status==='active'){flash('Parent already has a password and can login anytime. Do not generate a new setup code for an active account.');return}
  if(!checkPhone(parent.username||parent.phone)){flash('Fix this parent mobile number before creating a setup code.');return}
  if(parent.status==='invited'&&!window.confirm(`Replace ${parent.name}'s previous code? It will stop working immediately.`))return;
  setBusy(true);try{
   const code=newParentSetupCode(),digest=await sha256(`${parent.id}:${code}`);
   change(d=>{const u=d.users.find(x=>x.id===parent.id);if(u)Object.assign(u,{status:'invited',activationHash:digest,activationExpires:null,activationCreatedAt:new Date().toISOString(),activationAttempts:0})});
   setInvitation({parentId:parent.id,phone:parent.username||parent.phone,name:parent.name,code});flash('Setup code created. Use the free WhatsApp button to prepare the message, then press Send inside WhatsApp.');
  }catch{flash('Could not generate code: use HTTPS or localhost')}finally{setBusy(false)}
 }
 function revokeParentCode(parent){
  if(!window.confirm(`Cancel the unused setup code for ${parent.name}?`))return;
  change(d=>{const u=d.users.find(x=>x.id===parent.id);if(u&&u.status==='invited')Object.assign(u,{status:'needs_activation',activationHash:null,activationExpires:null,activationCreatedAt:null,activationAttempts:0})});
  setInvitation(x=>x?.parentId===parent.id?null:x);flash('Parent setup code cancelled. Admin may issue another code.');
 }
 async function createTeacher(e){e.preventDefault();setBusy(true);try{
  const username=normalizeUsername(teacherForm.username);
  if(teacherForm.name.trim().length<3||!username||!username.includes('@'))throw Error('Teacher name and valid email/username are required');
  if(data.users.some(u=>normalizeUsername(u.username||u.email)===username))throw Error('Account already exists');
  const {password,account}=await makeTeacherAccount({id:uid('teacher'),name:teacherForm.name,username,className:teacherForm.className});
  // Temporary password is shown once, and the same salted hash is used by LoginPortal.
  change(d=>d.users.push(account));
  setTemporary({username,password});setTeacherForm({name:'',username:'',className:'10-A'});flash('Teacher created. Copy the one-time password exactly; teacher must change it on first login.')
 }catch(err){flash(err.message)}finally{setBusy(false)}}
 // Revoke access without deleting historic attendance, exams, or audit attribution.
 function removeTeacherAccess(teacher){
  if(!window.confirm(`Remove login access for ${teacher.name} (${teacher.username||teacher.email})? School history will be kept.`))return;
  change(d=>{const t=d.users.find(u=>u.id===teacher.id&&u.role==='teacher');if(t){t.status='disabled';t.disabledAt=new Date().toISOString()}});
  setTemporary(t=>t?.username===normalizeUsername(teacher.username||teacher.email)?null:t);
  flash(`${teacher.name}: teacher access removed. Their old password can no longer open the dashboard.`);
 }
 function permanentlyDeleteTeacher(teacher){
  if(teacher.status!=='disabled'){flash('First use Remove Access, then Delete Teacher.');return}
  if(!window.confirm(`PERMANENTLY delete disabled teacher ${teacher.name} (${teacher.username||teacher.email})? This removes their login account. Exams, attendance and student results will be kept. This cannot be undone.`))return;
  try{
   change(d=>deleteDisabledTeacher(d,teacher.id));
   flash(`Teacher account ${teacher.name} permanently deleted; school records preserved.`);
  }catch(err){flash(err.message)}
 }
 function restoreTeacherAccess(teacher){
  if(!window.confirm(`Restore ${teacher.name}'s teacher login access? If they forgot their password, reset it too.`))return;
  change(d=>{const t=d.users.find(u=>u.id===teacher.id&&u.role==='teacher');if(t){t.status='active';delete t.disabledAt}});
  flash(`${teacher.name}: access restored. Existing password still applies until reset.`);
 }
 async function resetTeacherPassword(teacher){
  if(teacher.status==='disabled'){flash('Restore teacher access before resetting their password.');return}
  if(!window.confirm(`Generate a NEW one-time password for ${teacher.name}? Their old password will immediately stop working.`))return;
  setBusy(true);
  try{
   const {password,credentials}=await newTeacherPasswordReset();
   change(d=>{const t=d.users.find(u=>u.id===teacher.id&&u.role==='teacher');if(t)Object.assign(t,credentials)});
   setTemporary({username:normalizeUsername(teacher.username||teacher.email),password});
   flash('Teacher password reset. Copy the new temporary password before closing this panel.');
  }catch(err){flash('Could not reset teacher password: '+err.message)}finally{setBusy(false)}
 }
 async function generateRecoveryCode(account){
  if(!window.confirm(`Have you verified ${account.name}'s identity/guardian relationship? Issue a one-time password reset code?`))return;
  setBusy(true);
  try{
   const snapshot=structuredClone(data);
   const code=await issueRecovery(snapshot,account.id);
   const updated=snapshot.users.find(u=>u.id===account.id);
   change(d=>{const u=d.users.find(x=>x.id===account.id);if(u&&u.passwordResetRequestedAt)Object.assign(u,{passwordResetHash:updated.passwordResetHash,passwordResetStatus:'issued',passwordResetAttempts:0,passwordResetIssuedAt:updated.passwordResetIssuedAt})});
   setResetInvitation({id:account.id,name:account.name,role:account.role,code,phone:account.role==='parent'?account.username||account.phone:account.parentWhatsapp});
   flash('One-time reset code created. Use the free WhatsApp button for the verified contact; Admin must press Send.');
  }catch(err){flash(err.message)}finally{setBusy(false)}
 }
 function cancelRecoveryRequest(account){
  if(!window.confirm(`Cancel/reset any outstanding password recovery code for ${account.name}?`))return;
  change(d=>cancelRecovery(d,account.id));
  setResetInvitation(prev=>prev?.id===account.id?null:prev);
  flash('Password recovery cancelled. Existing password is unchanged.');
 }
 const pendingResets=data.users.filter(u=>['parent','student'].includes(u.role)&&u.passwordResetStatus);
 const unmatchedRecovery=data.recoveryUnmatchedRequests||[];
 const registeredStudents=data.users.filter(u=>u.role==='student'&&!u.demo);
 const teachers=data.users.filter(u=>u.role==='teacher');
 return <div className={'step8-stack '+(teachersOnly?'nexus-only-teachers':'nexus-accounts-general')}><section className="panel"><header className="panel-head"><h2>Student registration approvals</h2><span className="badge">{requests.length} pending</span></header><p className="muted">Admin must verify real school records and the guardian relationship before approval. This local demo does not verify identity.</p>{requests.length?requests.map(s=><div className="step8-request" key={s.id}>{s.photo?<img src={s.photo} alt=""/>:<span className="avatar">{s.name.charAt(0)}</span>}<div className="step8-request-info"><strong>{s.name}</strong><small>{s.className} · {s.rollNumber||'Auto roll on approval'}</small><small>Parent: {s.parentName} · {s.parentWhatsapp}</small><small>Parent email: {s.parentEmail||'Not provided'} · Unverified</small><small>Username: {s.username}</small><small>Gender: {s.gender||'Not provided'} · DOB: {s.dateOfBirth||'Not provided'}</small></div><div className="button-row">{s.facePendingId&&<label className="mini-btn">Replace pending face samples<input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';replacePending(s,files);}}/></label>}<button className="btn" disabled={busy} onClick={()=>approve(s)}><CheckCircle2 size={16}/> Approve</button><button className="btn secondary" disabled={busy} onClick={()=>reject(s)}>Reject</button></div></div>):<p>No pending registrations.</p>}</section>
 <ParentManagement data={data} change={change} flash={flash} invitation={invitation} setInvitation={setInvitation} busy={busy} generateParentCode={generateParentCode} revokeParentCode={revokeParentCode}/>
 <section className="panel"><header className="panel-head"><h2>Student & Parent password recovery</h2><span className="badge">{pendingResets.length} request(s)</span></header><p className="step8-warning">Admin receives ALL matched account requests, including pending student registrations, plus a separate unmatched review inbox. Only active accounts may receive reset codes after identity verification. Reset codes work once, have no automatic expiry in this local demo, and lock after five wrong attempts. Free WhatsApp one-click prepares a message; Admin must press Send manually. No automatic message or verified delivery.</p>
 {pendingResets.length?pendingResets.map(u=><div className="step8-request" key={u.id}><LockKeyhole size={24}/><div className="step8-request-info"><strong>{u.name}</strong><small>{u.role.toUpperCase()} · {u.role==='parent'?u.username||u.phone:u.username||u.email||'(no username)'} · {u.passwordResetStatus==='issued'?'Code issued':recoveryBlockReason(u)||'Waiting for Admin verification'}</small><small>Requested: {new Date(u.passwordResetRequestedAt||Date.now()).toLocaleString()}</small>{!u.passwordHash&&canRequestRecovery(u)&&<small>No password set yet: verified reset will initialize the account password.</small>}</div><div className="button-row"><button type="button" className="btn secondary" disabled={busy||!canRequestRecovery(u)} title={recoveryBlockReason(u)||'Verify identity first'} onClick={()=>generateRecoveryCode(u)}>{u.passwordResetStatus==='issued'?'Replace reset code':'Verify & generate code'}</button><button type="button" className="mini-btn" onClick={()=>cancelRecoveryRequest(u)}>Cancel</button></div></div>):<p>No password recovery requests. A Student or Parent can request one through Forgot Password on the Login screen.</p>}
 {unmatchedRecovery.length>0&&<div className="step8-unmatched"><h3>Unmatched reset requests ({unmatchedRecovery.length})</h3><p className="muted small">The submitted username/phone did not match an account in this browser. Check the exact username in Student Accounts below; DO NOT issue a code to an unmatched request.</p>{unmatchedRecovery.map(item=><div className="step8-request" key={item.id}><AlertTriangle size={20}/><div className="step8-request-info"><strong>{item.role.toUpperCase()} · {item.identifier}</strong><small>Account not found · {new Date(item.requestedAt).toLocaleString()} · {item.attempts||1} attempt(s)</small></div><button type="button" className="mini-btn" onClick={()=>change(d=>{d.recoveryUnmatchedRequests=(d.recoveryUnmatchedRequests||[]).filter(x=>x.id!==item.id)})}>Dismiss</button></div>)}</div>}
 {registeredStudents.length>0&&<details className="step8-student-directory"><summary>Student account usernames & statuses ({registeredStudents.length})</summary><p className="muted small">Admin-only account lookup. Compare the username here with the one entered in Forgot Password. For pending students, approve registration before generating a reset code.</p>{registeredStudents.map(u=><div className="step8-request" key={u.id}><GraduationCap size={18}/><div className="step8-request-info"><strong>{u.name}</strong><small>Exact username: {u.username||u.email||'(not set)'} · {u.status||'active'} · {u.passwordHash?'Login password exists':'No login password'}</small></div>{canRequestRecovery(u)&&!u.passwordResetStatus&&<button type="button" className="mini-btn" onClick={()=>{if(window.confirm(`Have you verified ${u.name}'s identity? Start an Admin-managed password reset for the EXACT username shown here?`)){change(d=>requestRecovery(d,'student',u.username||u.email));flash('Admin-initiated reset request added. Verify and generate its one-time code above.')}}}>Start Verified Reset</button>}</div>)}</details>}
 {resetInvitation&&<div className="step8-invitation"><strong>One-time reset code for {resetInvitation.name}: {resetInvitation.code}</strong><p>After verifying identity and the guardian's WhatsApp number, prepare the free WhatsApp message below. The code is shown only until hidden/reload, and the old password works until the reset is completed.</p><WhatsAppOneClick phone={resetInvitation.phone} message={passwordResetMessage(resetInvitation)} flash={flash}/><button className="mini-btn" type="button" onClick={()=>setResetInvitation(null)}>Hide reset code</button></div>}</section>
 <div className="nexus-teacher-area"><section className="panel"><header className="panel-head"><h2>Create teacher login</h2></header><form onSubmit={createTeacher}><div className="form-grid"><label>Teacher name<input required value={teacherForm.name} onChange={e=>setTeacherForm(p=>({...p,name:e.target.value}))}/></label><label>Teacher email / username<input type="email" required value={teacherForm.username} onChange={e=>setTeacherForm(p=>({...p,username:e.target.value}))}/></label><label>Assigned class<select value={teacherForm.className} onChange={e=>setTeacherForm(p=>({...p,className:e.target.value}))}>{classOptions().map(c=><option key={c}>{c}</option>)}</select></label></div><button className="btn" type="submit" disabled={busy}>Create Teacher Account</button></form>{temporary&&<div className="step8-invitation"><strong>One-time teacher credentials</strong><p>Username: <code>{temporary.username}</code></p><p>Temporary password (case-sensitive): <code>{temporary.password}</code></p><p>Share privately with verified teacher; teacher must change it at first login. Do not add spaces to the copied password.</p><div className="button-row"><button type="button" className="mini-btn" onClick={()=>navigator.clipboard?.writeText(`Username: ${temporary.username}\nTemporary password: ${temporary.password}`).then(()=>flash('Credentials copied. Share privately.')).catch(()=>flash('Select and copy the credentials manually.'))}>Copy credentials</button><button type="button" className="mini-btn" onClick={()=>setTemporary(null)}>Hide credentials</button></div></div>}</section>
 <section className="panel"><header className="panel-head"><h2>Teacher access management</h2><span className="badge">{teachers.filter(t=>t.status!=='disabled').length} active</span></header><p className="muted">Remove Access disables login immediately. After disabling, Admin can permanently Delete Teacher's login account; school attendance, exams and results stay intact. If a teacher sees Incorrect Password, use Reset Password and give them the newly generated password exactly.</p>
 {teachers.length?teachers.map(t=><div className="step8-request" key={t.id}><Users size={24}/><div className="step8-request-info"><strong>{t.name}</strong><small>{t.username||t.email} · Class {t.className||'Not assigned'}</small><small>Status: {t.status==='disabled'?'ACCESS REMOVED':t.mustChangePassword?'Active · password change required':'Active'}{t.disabledAt?' · Removed '+new Date(t.disabledAt).toLocaleDateString():''}</small></div><div className="button-row">{t.status==='disabled'?<><button type="button" className="btn secondary" onClick={()=>restoreTeacherAccess(t)}><UserCheck size={16}/> Restore Access</button><button type="button" className="mini-btn danger" onClick={()=>permanentlyDeleteTeacher(t)}><Trash2 size={16}/> Delete Teacher</button></>:<><button type="button" className="btn secondary" disabled={busy} onClick={()=>resetTeacherPassword(t)}><RefreshCw size={16}/> Reset Password</button><button type="button" className="btn secondary" onClick={()=>removeTeacherAccess(t)}><UserX size={16}/> Remove Access</button></>}</div></div>):<p>No teachers yet. Create a teacher account above.</p>}
 </section></div></div>
}

// Admin-only editor: editing a parent updates linked student contact fields;
// deleting is blocked while children remain attached, to avoid orphaned records.
function ParentManagement({data,change,flash,invitation,setInvitation,busy,generateParentCode,revokeParentCode}){
 const [edit,setEdit]=useState(null);
 const parents=data.users.filter(u=>u.role==='parent'&&!u.demo);
 function save(e){e.preventDefault();if(!edit)return;
  try{
   if(!window.confirm(`Save the corrected name/number for this parent? Verify the recipient before sending another WhatsApp code.`))return;
   let result;
   change(d=>{result=editParentRecord(d,edit.id,{name:edit.name,phone:edit.phone,notificationEmail:edit.notificationEmail})});
   if(invitation?.parentId===edit.id)setInvitation(null);
   setEdit(null);flash(result.changedPhone?'Parent updated. Previous setup code cancelled; issue a fresh code if needed.':'Parent details updated for linked students.');
  }catch(err){flash(err.message)}
 }
 function remove(parent){
  const children=linkedChildren(data,parent.id);
  if(children.length){flash(`Cannot delete ${parent.name}: ${children.length} student(s) are linked. Merge duplicate parents instead.`);return}
  if(!window.confirm(`Permanently delete unlinked parent record ${parent.name}? Any invitation and password on that record will be removed.`))return;
  try{change(d=>deleteUnlinkedParent(d,parent.id));if(invitation?.parentId===parent.id)setInvitation(null);setEdit(null);flash('Unlinked parent record deleted.')}catch(err){flash(err.message)}
 }
 function merge(parent,keeper){
  if(!window.confirm(`Merge ${parent.name} into ${keeper.name}? Confirm the SAME parent owns this mobile number. Linked students will move to ${keeper.name}; the duplicate login and invitation will be removed.`))return;
  try{let count=0;change(d=>{count=mergeDuplicateParents(d,keeper.id,parent.id)});if(invitation?.parentId===parent.id)setInvitation(null);setEdit(null);flash(`Duplicate parent merged. ${count} student link(s) moved. No attendance/results were deleted.`)}catch(err){flash(err.message)}
 }
 return <section className="panel"><header className="panel-head"><h2>Parent accounts & WhatsApp invitations</h2><span className="badge">Admin edit / remove</span></header>
  <p className="step8-warning">Admin must verify guardians and phone numbers before editing or sending codes. New setup codes have NO EXPIRY TIME in this local demo, are one-use. The free WhatsApp button prepares a message; Admin presses Send manually. Old placeholder contacts can be corrected, or unlinked duplicate records deleted. Never erase a parent who still has linked children.</p>
  {parents.length?parents.map(p=>{
   const linked=linkedChildren(data,p.id),dupes=duplicateParentsByPhone(data,p),keeper=chooseParentKeeper(dupes),invalid=!checkPhone(p.username||p.phone);
   return <div className="step8-request" key={p.id}><Users size={25}/><div className="step8-request-info"><strong>{p.name}</strong><small>Mobile: {p.username||p.phone||'Missing'} {invalid?'· Invalid contact':''}</small><small>Notification email: {p.notificationEmail||'Not configured'}{p.notificationEmail?' · See Notifications for mailbox verification':''}</small>{linked.some(u=>u.parentEmail&&u.parentEmail!==p.notificationEmail)&&<small>Different student email proposal — review before delivery.</small>}<small>Account: {p.status||'needs activation'} · Linked children: {linked.map(u=>u.name).join(', ')||'None'}</small>{dupes.length>1&&<small>Duplicate contact detected: {dupes.length} parent accounts</small>}{p.status==='invited'&&<small>Setup code: {parentActivationState(p)==='locked'?'Locked: 5 wrong attempts':parentActivationState(p)==='expired'?'Old OTP expired — issue a new code':'Waiting for parent to activate'}</small>}{p.status==='active'&&<small>Parent has a password and may login.</small>}
    {edit?.id===p.id&&<form className="step8-inline-edit" onSubmit={save}><label>Correct parent full name<input required value={edit.name} onChange={e=>setEdit(v=>({...v,name:e.target.value}))}/></label><label>Correct WhatsApp number<input required type="tel" value={edit.phone} onChange={e=>setEdit(v=>({...v,phone:e.target.value}))} placeholder="03xxxxxxxxx"/></label><label>Parent notification email<input type="email" maxLength={254} value={edit.notificationEmail} onChange={e=>setEdit(v=>({...v,notificationEmail:e.target.value}))} placeholder="parent@example.com"/></label><div className="button-row"><button className="btn" type="submit">Save details</button><button type="button" className="mini-btn" onClick={()=>setEdit(null)}>Cancel</button></div></form>}
   </div><div className="button-row"><button className="btn secondary" type="button" onClick={()=>setEdit({id:p.id,name:p.name||'',phone:p.phone||p.username||'',notificationEmail:p.notificationEmail||''})}>Edit</button><button className="btn secondary" type="button" onClick={()=>remove(p)}>Delete</button>{dupes.length>1&&keeper?.id!==p.id&&<button className="btn secondary" type="button" onClick={()=>merge(p,keeper)}>Merge into {keeper.name}</button>}{p.status!=='active'&&<button className="btn secondary" type="button" disabled={busy||invalid} onClick={()=>generateParentCode(p)}>{p.status==='invited'?'Replace setup code':'Generate setup code'}</button>}{p.status==='invited'&&<button className="btn secondary" type="button" disabled={busy} onClick={()=>revokeParentCode(p)}>Cancel code</button>}</div></div>
  }):<p>No parent accounts yet. Approve a self-registered student first.</p>}
  {invitation&&<div className="step8-invitation"><strong>One-time setup code for {invitation.name}: {invitation.code}</strong><p>No automatic expiry; one-use until Admin cancels/replaces it. Verify the parent before sharing. The code disappears after reload.</p><WhatsAppOneClick phone={invitation.phone} message={parentActivationMessage(invitation)} flash={flash}/><button className="mini-btn" type="button" onClick={()=>setInvitation(null)}>Hide code</button></div>}
 </section>;
}

export function DigitalStudentCard({current,students}){
 const allowed=students.filter(s=>s.role==='student'&&s.status!=='pending'&&s.status!=='rejected');
 const [selected,setSelected]=useState(allowed[0]?.id||'');const [qr,setQr]=useState('');
 useEffect(()=>{if(!allowed.some(s=>s.id===selected))setSelected(allowed[0]?.id||'')},[allowed.map(s=>s.id).join('|')]);
 const student=allowed.find(s=>s.id===selected);
 useEffect(()=>{let alive=true;if(!student){setQr('');return}QRCode.toDataURL(`NEXUS-DEMO:${student.id}`,{width:420,margin:2,errorCorrectionLevel:'H',color:{dark:'#14243A',light:'#FFFFFF'}}).then(x=>{if(alive)setQr(x)}).catch(()=>setQr(''));return()=>{alive=false}},[student?.id]);
 return <section className="panel step8-id-panel"><header className="panel-head"><h2>My Digital Student ID Card</h2><span className="badge">Print / Save PDF</span></header><p className="muted">Approved students receive a printable ID with their photo, school class, roll number and QR for the existing scanner.</p>{allowed.length>1&&<label className="step8-card-choice">Choose student <select value={selected} onChange={e=>setSelected(e.target.value)}>{allowed.map(s=><option value={s.id} key={s.id}>{s.name} · {s.className}</option>)}</select></label>}
 {!student?<p className="callout">No approved student linked to this account. Student ID becomes available after Admin approval.</p>:<><div className="step8-print-area"><article className="step8-id-card"><div className="step8-id-head"><span>NEXUS <b>AI</b></span><span className="step8-school-line">SMART SCHOOL IDENTIFICATION</span></div><div className="step8-id-inner"><div className="step8-id-top">{student.photo?<img className="step8-id-photo" src={student.photo} alt="Student portrait"/>:<div className="step8-id-photo step8-id-fallback">{student.name?.charAt(0)}</div>}<div className="step8-id-fields"><strong>{student.name}</strong><span>STUDENT</span><div>Class <b>{student.className}</b></div><div>Roll No. <b>{student.rollNumber||'Pending assignment'}</b></div><div>Student ID <b>{student.id}</b></div></div></div><div className="step8-id-bottom"><div><small>Verified school record</small><strong>NEXUS AI DIGITAL ID</strong></div>{qr&&<img src={qr} alt="Scannable student QR code"/>}</div></div></article><article className="step8-id-card step8-id-back"><div className="step8-id-head"><span>NEXUS <b>AI</b></span><span className="step8-school-line">STUDENT INFORMATION</span></div><div className="step8-id-inner"><strong>STUDENT IDENTITY CARD</strong><p>Name: {student.name}</p><p>Class / Section: {student.className}</p><p>Parent / Guardian: {student.parentName||'On school record'}</p><p>In case of loss, please return the card to the school office.</p><small>Never share passwords or personal contact information on a printed card.</small></div></article></div><div className="button-row step8-print-button"><button className="btn" onClick={()=>window.print()}><Printer size={16}/> Print Card / Save as PDF</button></div><p className="step8-warning">QR uses an easily copied static demo ID, not a secure rotating token. Scanning alone does not prove identity; verify student photo or request staff review before marking attendance.</p></>}
 </section>
}

export function RoleHome({current,students,results,attendance}){
 const visibleIds = new Set(students.map(s => s.id));

 const presentIds = new Set(
  attendance
   .filter(a =>
    a.date === today() &&
    a.status === 'present' &&
    visibleIds.has(a.studentId)
   )
   .map(a => a.studentId)
 );

 const rate = percent(presentIds.size, visibleIds.size);
 const avg=results.length?Math.round(results.reduce((n,r)=>n+r.percentage,0)/results.length):0;
 return <section className="panel"><header className="panel-head"><h2>{current.role==='parent'?'Your children':current.role==='student'?'My academic summary':'Your assigned classes'}</h2></header><div className="step8-summary"><div><strong>{students.length}</strong><span>{current.role==='student'?'My Profile':current.role==='parent'?'Linked Children':'Students'}</span></div><div><strong>{rate}%</strong><span>Today's attendance rate</span></div><div><strong>{avg}%</strong><span>Average exam score</span></div></div>{students.map(s=><div className="step8-request" key={s.id}>{s.photo?<img src={s.photo} alt=""/>:<GraduationCap size={25}/>}<div className="step8-request-info"><strong>{s.name}</strong><small>{s.className} · {s.rollNumber||s.id}</small><small>Gender: {s.gender||'Not provided'} · DOB: {s.dateOfBirth||'Not provided'}</small></div></div>)}<p className="muted">Only linked students are listed in this demonstration. Server-side RLS is needed for real access control.</p></section>
}
