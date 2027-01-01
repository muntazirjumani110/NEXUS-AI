// Confirmed-account registration. Database RPCs enforce all authorizations.
import {cloudRequest,readCloudDashboard,closeCloudSession} from './cloud-api.js';
const PROFILE='/rest/v1/nexus_profiles?select=id,auth_user_id,name,role,status,class_id,roll_number&limit=2';
async function rpc(s,name,body={},request=cloudRequest){
 if(!s||Date.now()>=s.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await request('/rest/v1/rpc/'+name,{token:s.token,method:'POST',body});
 if(!r.ok)throw Error('Registration request failed (HTTP '+r.status+'). Refresh or contact Admin.');
 return r.data;
}
export async function readApplication(s,request=cloudRequest){
 const a=await rpc(s,'nexus_my_student_application',{},request);
 if(!a||!['not_applied','pending','rejected','active'].includes(a.status))throw Error('Student application unavailable. Contact Admin.');
 return a;
}
export async function openRegistrationSession(email,password,request=cloudRequest){
 const r=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
 if(!r.ok)throw Error('Sign-in failed (HTTP '+r.status+'). Check email and password.');
 const token=r.data?.access_token,userId=r.data?.user?.id,seconds=Number(r.data?.expires_in);
 if(!token||!userId||!Number.isFinite(seconds)||seconds<=0)throw Error('Invalid authentication response.');
 const session={token,userId,expiresAt:Date.now()+seconds*1000};
 try{
  const p=await request(PROFILE,{token});
  if(!p.ok||!Array.isArray(p.data)||p.data.length>1||p.data.some(x=>x.auth_user_id!==userId))throw Error('Profile could not be verified.');
  if(p.data[0]?.status==='active')return {session,data:await readCloudDashboard(session,request),application:null};
  const application=await readApplication(session,request);
  if(application.status==='active')throw Error('Active profile unavailable. Sign in again.');
  return {session,data:null,application};
 }catch(e){await closeCloudSession(session,request);throw e;}
}
export async function registrationClasses(s){
 const rows=await rpc(s,'nexus_registration_classes');
 if(!Array.isArray(rows))throw Error('Class list unavailable.');
 return rows;
}
export async function submitApplication(s,name,classCode){
 const a=await rpc(s,'nexus_apply_student',{p_name:name,p_class_code:classCode});
 if(!a||!['pending','active','rejected'].includes(a.status))throw Error('Application outcome unknown. Refresh.');
 return a;
}
export async function pendingApplications(s){
 const rows=await rpc(s,'nexus_pending_student_applications');
 if(!Array.isArray(rows))throw Error('Approval list unavailable.');
 return rows;
}
export async function decideApplication(s,id,decision){
 if(!['approve','reject'].includes(decision))throw Error('Invalid decision.');
 const a=await rpc(s,'nexus_decide_student_application',{p_student_id:id,p_decision:decision});
 if(!a||a.status!==(decision==='approve'?'active':'rejected'))throw Error('Decision outcome unknown. Refresh.');
 return a;
}

// Step 25.3: protected full application RPC. The server sets student and pending.
export async function submitFullApplication(s,details){
 const fields={p_name:details.name,p_class_code:details.classCode,p_username:details.username,
  p_gender:details.gender,p_dob:details.dob,p_parent_name:details.parentName,
  p_parent_phone: String(details.parentPhone).trim().replace(/^0(?=3[0-9]{9}$)/, '+92'),p_parent_email:details.parentEmail||null};
 const a=details.faceSamples?await rpc(s,'nexus_apply_student_with_enrollment',{...fields,p_photo:details.photo||null,p_samples:details.faceSamples}):await rpc(s,details.photo?'nexus_apply_student_with_photo':'nexus_apply_student_full',details.photo?{...fields,p_photo:details.photo}:fields);
 if(!a||a.status!=='pending')throw Error('Application not pending. Refresh application status.');
 return a;
}
export async function pendingStudentDetails(s){
 const rows=await rpc(s,'nexus_pending_student_details');
 if(!Array.isArray(rows))throw Error('Pending student detail list unavailable.');
 return rows;
}

// Secure Edge Function: service key exists ONLY on the server.
export async function adminCreateStudent(s,details){
 if(!s||Date.now()>=s.expiresAt)throw Error('Session expired. Sign in again.');
 const {CLOUD_URL,CLOUD_KEY}=await import('./cloud-api.js');
 const response=await fetch(CLOUD_URL+'/functions/v1/nexus-admin-create-student',{
  method:'POST',headers:{Authorization:'Bearer '+s.token,apikey:CLOUD_KEY,'Content-Type':'application/json'},
  body:JSON.stringify(details),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(25000)
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw Error(data.error||'Student creation unavailable (HTTP '+response.status+').');
 if(data.status!=='active'||!data.roll_number)throw Error('Account status not verified. Refresh before retrying.');
 return data;
}

export async function unlinkOwnFaceConsent(s){return rpc(s,'nexus_face_own_unlink');}
