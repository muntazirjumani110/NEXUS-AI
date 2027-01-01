/**
 * STEP 8: Browser-only demo authentication utilities.
 * Roman Urdu: Password ko plain text save nahin karte; salted PBKDF2 hash use hota hai.
 * WARNING: localStorage users/roles can be altered with browser devtools. This is NOT
 * real authentication or server authorization. Never use actual children data here.
 */
export function normalizeUsername(value){return String(value||'').trim().toLowerCase()}
export function normalizePhone(value){
 const digits=String(value||'').replace(/[^0-9]/g,'');
 if(digits.startsWith('92')&&digits.length===12)return digits;
 if(digits.startsWith('0')&&digits.length===11)return '92'+digits.slice(1);
 return digits;
}
export function checkPhone(value){return /^92[0-9]{10}$/.test(normalizePhone(value))}
const bytes=n=>Array.from(crypto.getRandomValues(new Uint8Array(n)));
const hex=arr=>arr.map(x=>x.toString(16).padStart(2,'0')).join('');
export function newCode(){return String(crypto.getRandomValues(new Uint32Array(1))[0]%1000000).padStart(6,'0')}
export function newTemporaryPassword(){return 'Nexus@'+hex(bytes(7))}
// Local demonstration: users can pick their own non-empty length (including 5 or 6).
// For real online deployment, enforce long unique passwords and account protections.
export function validUserPassword(password){return typeof password==='string'&&password.trim().length>0}
// Both teacher creation and Admin resets use the same PBKDF2 credentials as LoginPortal.
export async function makeTeacherAccount({id,name,username,className}){
 const normalized=normalizeUsername(username);
 if(!id||!normalized||!name?.trim())throw Error('Teacher identity is incomplete');
 const password=newTemporaryPassword();
 const hashed=await hashPassword(password);
 return {password,account:{id,name:name.trim(),role:'teacher',username:normalized,email:normalized,className,status:'active',mustChangePassword:true,createdAt:new Date().toISOString(),...hashed}};
}
export async function newTeacherPasswordReset(){
 const password=newTemporaryPassword();
 return {password,credentials:{...await hashPassword(password),mustChangePassword:true,passwordResetAt:new Date().toISOString()}};
}
export function canOpenDashboard(user){return Boolean(user&&user.status!=='disabled'&&user.status!=='rejected'&&user.status!=='pending'&&user.status!=='invited'&&user.status!=='needs_activation')}

export async function sha256(text){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return hex(Array.from(new Uint8Array(d)))}
export async function hashPassword(password,salt=hex(bytes(16))){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const derived=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:110000,hash:'SHA-256'},key,256);
 return {salt,passwordHash:hex(Array.from(new Uint8Array(derived)))};
}
export async function verifyPassword(user,password){
 if(!user?.salt||!user?.passwordHash)return false;
 const x=await hashPassword(password,user.salt);return x.passwordHash===user.passwordHash;
}
export function classOptions(){return Array.from({length:12},(_,i)=>i+1).flatMap(n=>['A','B','C'].map(s=>`${n}-${s}`))}
export async function shrinkImage(file){
 if(!file||!file.type.startsWith('image/')||file.size>3*1024*1024)throw Error('Photo should be JPG/PNG/WebP below 3 MB');
 const url=URL.createObjectURL(file);
 try{const img=await new Promise((resolve,reject)=>{const v=new Image();v.onload=()=>resolve(v);v.onerror=reject;v.src=url});
 const max=240,scale=Math.min(1,max/Math.max(img.width,img.height));const canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.floor(img.width*scale));canvas.height=Math.max(1,Math.floor(img.height*scale));
 canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
 return canvas.toDataURL('image/jpeg',0.66);
 }finally{URL.revokeObjectURL(url)}
}
// Prevent registration accounts from being mistaken for the bundled sample accounts.
export const BUNDLED_DEMO_USER_IDS=new Set(['admin1','teacher1','student1','student2','student3','parent1','parent2']);
// Non-expiring *single-use* setup code for the offline demo. 12 symbols = 60 bits,
// much harder to guess than a six-digit OTP when there is no expiry.
// Real deployments must generate, store, verify and rate-limit invitations on a server.
const PARENT_CODE_ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 unambiguous characters
export function newParentSetupCode(){
 const raw=crypto.getRandomValues(new Uint8Array(12));
 return Array.from(raw,n=>PARENT_CODE_ALPHABET[n&31]).join('');
}
// Older 15-minute invitations retain their old expiry; an Admin must issue a NEW
// setup code to gain no-expiry semantics. Never silently revive old expired OTPs.
export function parentActivationState(parent,now=Date.now()){
 if(!parent||parent.status!=='invited'||!parent.activationHash)return 'missing';
 if(Number(parent.activationAttempts||0)>=5)return 'locked';
 if(parent.activationExpires!=null && now>Number(parent.activationExpires))return 'expired';
 return 'ready';
}
export const DEMO_PASSWORD='DemoOnly@2026';
export const DEMO_ACCOUNTS=[['admin','admin@nexus.demo'],['teacher','teacher@nexus.demo'],['student','student@nexus.demo'],['parent','parent@nexus.demo']];
// One-time migration of Step 7 sample users into local Step 8 demo accounts.
export async function seedDemoUsers(users){
 const updates=[];
 for(const user of users){
  if(!BUNDLED_DEMO_USER_IDS.has(user.id)||user.passwordHash)continue;
  const password=await hashPassword(DEMO_PASSWORD);
  updates.push({id:user.id,username:normalizeUsername(user.email||user.id),status:'active',demo:true,...password});
 }
 return updates;
}
