import {cleanParentEmail,updateLinkedParentEmail,setParentNotificationEmail} from './parent-notifications.js';
/**
 * Admin-managed recovery and duplicate cleanup for the LOCAL BROWSER DEMO.
 * These helpers edit a cloned data object, and must only be called from the
 * corresponding Admin UI after a human checks identity/guardian relationship.
 * Real apps need a server, audit trail, access control, rate limiting and verified delivery.
 */
import {normalizePhone,normalizeUsername,checkPhone,newParentSetupCode,sha256,hashPassword,validUserPassword} from './step8-auth.js';

export function recoveryAccount(data,role,identifier){
 const value=role==='parent'?normalizePhone(identifier):normalizeUsername(identifier);
 if(!value||!['student','parent'].includes(role))return null;
 return (data.users||[]).find(u=>u.role===role&&(role==='parent'
  ?checkPhone(value)&&normalizePhone(u.username||u.phone)===value
  :normalizeUsername(u.username||u.email)===value))||null;
}
// Only approved/active accounts may receive a code. An admin-created student
// with no passwordHash can still receive an identity-verified first password.
export function canRequestRecovery(account){
 return Boolean(account&&['student','parent'].includes(account.role)&&
  !['rejected','disabled','pending','invited','needs_activation'].includes(account.status));
}
export function recoveryBlockReason(account){
 if(!account)return 'Account not found';
 if(account.status==='pending')return 'Student needs Admin approval first';
 if(account.status==='rejected'||account.status==='disabled')return 'Account is unavailable; Admin must investigate';
 if(account.status==='invited'||account.status==='needs_activation')return 'Parent must finish first-time activation';
 return '';
}
export function requestRecovery(data,role,identifier){
 // Never tell the public login page whether a username exists. For this local
 // demo, unmatched attempts also reach the ADMIN review inbox, but no reset
 // code can be generated for them without linking to a real account.
 const value=role==='parent'?normalizePhone(identifier):normalizeUsername(identifier);
 if(!['student','parent'].includes(role)||!value)return false;
 const account=recoveryAccount(data,role,value);
 const now=new Date().toISOString();
 if(!account){
  if(!Array.isArray(data.recoveryUnmatchedRequests))data.recoveryUnmatchedRequests=[];
  const existing=data.recoveryUnmatchedRequests.find(x=>x.role===role&&x.identifier===value);
  if(existing){existing.requestedAt=now;existing.attempts=(existing.attempts||1)+1;}
  else data.recoveryUnmatchedRequests.push({id:`unmatched_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,role,identifier:value,requestedAt:now,attempts:1});
  data.recoveryUnmatchedRequests=data.recoveryUnmatchedRequests.slice(-25);
  return false;
 }
 const user=data.users.find(u=>u.id===account.id);
 if(user.passwordResetHash&&user.passwordResetStatus==='issued')return true; // Preserve valid code.
 user.passwordResetRequestedAt=now;
 user.passwordResetStatus='requested';
 return true;
}
export function pendingAdminRequestCount(data){
 return (data.users||[]).filter(u=>u.role==='student'&&u.status==='pending').length+
  (data.users||[]).filter(u=>['student','parent'].includes(u.role)&&u.passwordResetStatus==='requested').length+
  (data.recoveryUnmatchedRequests||[]).length;
}
export function deleteDisabledTeacher(data,id){
 const teacher=(data.users||[]).find(u=>u.id===id&&u.role==='teacher');
 if(!teacher)throw Error('Teacher account not found');
 if(teacher.status!=='disabled')throw Error('Remove teacher access before permanent deletion');
 // Only the login record is removed; do not touch attendance, results or exams.
 data.users=data.users.filter(u=>u.id!==id);
 return true;
}
export function passwordResetState(user){
 if(!user?.passwordResetHash||user.passwordResetStatus!=='issued')return 'missing';
 if(Number(user.passwordResetAttempts||0)>=5)return 'locked';
 return 'ready'; // Demo codes don't expire automatically; Admin can revoke/replace.
}
export async function issueRecovery(data,id){
 const user=(data.users||[]).find(u=>u.id===id);
 if(!canRequestRecovery(user)||!user.passwordResetRequestedAt)throw Error('No eligible password reset request');
 const code=newParentSetupCode();
 const digest=await sha256(`${user.id}:password-reset:${code}`);
 const target=data.users.find(u=>u.id===id);
 Object.assign(target,{passwordResetHash:digest,passwordResetStatus:'issued',passwordResetAttempts:0,passwordResetIssuedAt:new Date().toISOString()});
 return code;
}
export function cancelRecovery(data,id){
 const u=(data.users||[]).find(x=>x.id===id);
 if(!u||!['parent','student'].includes(u.role))return false;
 delete u.passwordResetHash;delete u.passwordResetStatus;
 delete u.passwordResetAttempts;delete u.passwordResetRequestedAt;delete u.passwordResetIssuedAt;
 return true;
}
export async function completeRecovery(data,role,identifier,code,password){
 const u=recoveryAccount(data,role,identifier);
 if(passwordResetState(u)!=='ready')throw Error('No usable reset code. Request a new code from Admin.');
 const digest=await sha256(`${u.id}:password-reset:${String(code||'').trim().toUpperCase()}`);
 if(digest!==u.passwordResetHash){
  u.passwordResetAttempts=Number(u.passwordResetAttempts||0)+1;
  throw Error(u.passwordResetAttempts>=5?'Reset code locked. Ask Admin for a new one.':'Incorrect reset code.');
 }
 if(!validUserPassword(password))throw Error('Choose a non-empty password.');
 const hashed=await hashPassword(password);
 Object.assign(u,hashed,{passwordChangedAt:new Date().toISOString()});
 cancelRecovery(data,u.id);
 return u.id;
}
export function linkedChildren(data,parentId){return (data.users||[]).filter(u=>u.role==='student'&&u.parentId===parentId)}
export function editParentRecord(data,id,{name,phone,notificationEmail}){
 const parent=data.users.find(u=>u.id===id&&u.role==='parent'&&!u.demo);
 if(!parent)throw Error('Editable parent not found');
 const normalized=normalizePhone(phone);
 if(String(name||'').trim().length<2||!checkPhone(normalized))throw Error('Enter parent full name and a valid Pakistan mobile number');
 if(data.users.some(u=>u.role==='parent'&&u.id!==id&&normalizePhone(u.username||u.phone)===normalized))throw Error('This number is already used by another parent. Use the duplicate-merge option after verifying both records.');
 const email=notificationEmail===undefined?undefined:cleanParentEmail(notificationEmail);
 const changedPhone=normalizePhone(parent.username||parent.phone)!==normalized;
 parent.name=String(name).trim();parent.username=normalized;parent.phone=normalized;
 // Keep the child's own record linked; do not clear attendance or results.
 for(const student of linkedChildren(data,id)){
  student.parentName=parent.name;student.parentWhatsapp=normalized;
 }
 if(changedPhone){
  // A previous invitation must not be sent to an outdated number.
  parent.activationHash=null;parent.activationExpires=null;parent.activationAttempts=0;
  if(parent.status==='invited')parent.status='needs_activation';
  cancelRecovery(data,id);
 }
 if(email!==undefined)updateLinkedParentEmail(data,id,email);
 if(changedPhone){parent.notificationEmailVerified=false;delete parent.notificationEmailVerifiedAt;}
 return {changedPhone,children:linkedChildren(data,id).length};
}
export function deleteUnlinkedParent(data,id){
 const u=data.users.find(x=>x.id===id&&x.role==='parent'&&!x.demo);
 if(!u)throw Error('Parent record not found');
 if(linkedChildren(data,id).length)throw Error('This parent is linked to a student. Merge duplicate parents first; do not delete the child link.');
 data.users=data.users.filter(x=>x.id!==id);
 return true;
}
export function duplicateParentsByPhone(data,parent){
 const phone=normalizePhone(parent.username||parent.phone);
 return checkPhone(phone)?data.users.filter(u=>u.role==='parent'&&!u.demo&&normalizePhone(u.username||u.phone)===phone):[];
}
export function chooseParentKeeper(parents){
 return [...parents].sort((a,b)=>Number(b.status==='active')-Number(a.status==='active')||Number(Boolean(b.passwordHash))-Number(Boolean(a.passwordHash))||String(a.createdAt||'').localeCompare(String(b.createdAt||'')))[0]||null;
}
export function mergeDuplicateParents(data,keepId,removeId){
 if(keepId===removeId)throw Error('Choose two distinct parent records');
 const keep=data.users.find(u=>u.id===keepId&&u.role==='parent'&&!u.demo);
 const remove=data.users.find(u=>u.id===removeId&&u.role==='parent'&&!u.demo);
 if(!keep||!remove)throw Error('Parents not found');
 const phone=normalizePhone(keep.username||keep.phone);
 if(!checkPhone(phone)||normalizePhone(remove.username||remove.phone)!==phone)throw Error('Merge only verified duplicates with exactly the same mobile number');
 // Do not silently discard a different notification address during a parent merge.
 if(keep.notificationEmail&&remove.notificationEmail&&keep.notificationEmail!==remove.notificationEmail)throw Error('Parent emails differ. Verify and correct both contacts before merging.');
 if(!keep.notificationEmail&&remove.notificationEmail)setParentNotificationEmail(keep,remove.notificationEmail);
 const count=linkedChildren(data,removeId).length;
 for(const student of linkedChildren(data,removeId)){
  student.parentId=keepId;student.parentName=keep.name;
  student.parentWhatsapp=phone;
 }
 data.users=data.users.filter(u=>u.id!==removeId);
 return count;
}
