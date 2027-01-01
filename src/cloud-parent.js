// Parent activation and unified confirmed-account routing. Browser never creates a verified link directly.
import {cloudRequest,readCloudDashboard,closeCloudSession} from './cloud-api.js';
const PROFILE='/rest/v1/nexus_profiles?select=id,auth_user_id,name,role,status,class_id,roll_number&limit=2';
async function raw(s,name,body={},request=cloudRequest){
 if(!s||Date.now()>=s.expiresAt)throw Error('Session expired. Sign in again.');
 return request('/rest/v1/rpc/'+name,{token:s.token,method:'POST',body});
}
async function rpc(s,name,body={},request=cloudRequest){
 const r=await raw(s,name,body,request);
 if(!r.ok)throw Error('Account request failed (HTTP '+r.status+'). Contact Admin or refresh.');
 return r.data;
}
function application(role,a){
 if(!a||!['not_applied','pending','rejected','active'].includes(a.status))throw Error('Application unavailable. Contact Admin.');
 return {...a,role};
}
export async function resolvePortalState(s,request=cloudRequest){
 if(Date.now()>=s.expiresAt)throw Error('Session expired.');
 const p=await request(PROFILE,{token:s.token});
 if(!p.ok||!Array.isArray(p.data)||p.data.length>1||p.data.some(x=>x.auth_user_id!==s.userId))throw Error('Profile could not be verified.');
 const own=p.data[0];
 if(own?.status==='active')return {data:await readCloudDashboard(s,request),application:null};
 if(own){
  if(!['student','parent'].includes(own.role)||!['pending','rejected'].includes(own.status))throw Error('Account is not active. Contact Admin.');
  const a=application(own.role,await rpc(s,'nexus_my_'+own.role+'_application',{},request));
  if(!['pending','rejected'].includes(a.status))throw Error('Application changed. Sign in again.');
  return {data:null,application:a};
 }
 // Some deployments hide non-active profiles via RLS. Both RPCs are
 // self-only and confirmed-email-only. No role is inferred from metadata.
 const [student,parent]=await Promise.all([raw(s,'nexus_my_student_application',{},request),raw(s,'nexus_my_parent_application',{},request)]);
 if(student.ok&&parent.ok&&student.data?.status==='not_applied'&&parent.data?.status==='not_applied'){
  const invite=await rpc(s,'nexus_my_teacher_invite',{},request);
  if(invite?.status==='invited')return {data:null,application:{...invite,role:'teacher'}};
  if(invite?.status==='not_invited')return {data:null,application:{status:'not_applied',role:null}};
  throw Error('Teacher invitation status could not be verified. Sign in again.');
 }
 for(const [role,allowed,denied] of [['student',student,parent],['parent',parent,student]]){
  if(allowed.ok&&[401,403].includes(denied.status)&&['pending','rejected'].includes(allowed.data?.status))
   return {data:null,application:application(role,allowed.data)};
 }
 throw Error('Account access could not be verified. Contact Admin.');
}
export async function openPortalSession(email,password,request=cloudRequest){
 const r=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
 if(!r.ok)throw Error('Sign-in failed (HTTP '+r.status+'). Check email and password.');
 const token=r.data?.access_token,userId=r.data?.user?.id,seconds=Number(r.data?.expires_in);
 if(!token||!userId||!Number.isFinite(seconds)||seconds<=0)throw Error('Invalid authentication response.');
 const session={token,userId,expiresAt:Date.now()+seconds*1000};
 try{return {session,...await resolvePortalState(session,request)};}
 catch(e){await closeCloudSession(session,request);throw e;}
}
export async function submitParentApplication(s,name,roll){
 return application('parent',await rpc(s,'nexus_apply_parent',{p_name:name,p_child_roll:roll}));
}
export async function pendingParentApplications(s){
 const rows=await rpc(s,'nexus_pending_parent_applications');
 if(!Array.isArray(rows))throw Error('Parent approval list unavailable.');
 return rows;
}
export async function decideParentApplication(s,row,decision,verified){
 if(!['approve','reject'].includes(decision))throw Error('Invalid decision.');
 if(decision==='approve'&&(!verified||!row.student_id))throw Error('Verify the relationship and student match first.');
 const a=await rpc(s,'nexus_decide_parent_application',{
  p_parent_id:row.parent_id,p_decision:decision,
  p_student_id:decision==='approve'?row.student_id:null,p_relationship_verified:decision==='approve'&&verified
 });
 if(a?.status!==(decision==='approve'?'active':'rejected'))throw Error('Decision outcome unknown. Refresh.');
 return a;
}
