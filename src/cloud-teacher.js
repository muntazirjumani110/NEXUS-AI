// Admin-only teacher endpoints. Auth passwords stay with Supabase Auth.
import {cloudRequest} from './cloud-api.js';
async function rpc(session,name,body={}){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!r.ok)throw Error('Teacher request failed (HTTP '+r.status+'). Check access or refresh.');
 return r.data;
}
export async function teacherDirectory(s){
 const [teachers,invites,classes]=await Promise.all([
  rpc(s,'nexus_admin_teacher_directory'),rpc(s,'nexus_admin_teacher_invites'),rpc(s,'nexus_registration_classes')
 ]);
 if(![teachers,invites,classes].every(Array.isArray))throw Error('Teacher management data unavailable.');
 return {teachers,invites,classes};
}
export async function inviteTeacher(s,email,name,classCode){
 const a=await rpc(s,'nexus_admin_invite_teacher',{p_email:email,p_name:name,p_class_code:classCode});
 if(a?.status!=='pending')throw Error('Invitation outcome unknown. Refresh.');
 return a;
}
export async function cancelTeacherInvite(s,email){
 const a=await rpc(s,'nexus_admin_cancel_teacher_invite',{p_email:email});
 if(a?.status!=='cancelled')throw Error('Cancellation outcome unknown. Refresh.');
 return a;
}
export async function updateTeacher(s,id,classCode,status){
 if(!['active','disabled'].includes(status))throw Error('Choose valid status.');
 const a=await rpc(s,'nexus_admin_update_teacher',{p_teacher_id:id,p_class_code:classCode,p_status:status});
 if(a?.status!==status||a?.class_code!==classCode)throw Error('Update outcome unknown. Refresh.');
 return a;
}
export async function claimTeacher(s){
 const a=await rpc(s,'nexus_claim_teacher_invite');
 if(a?.status!=='active')throw Error('Teacher activation unavailable. Refresh.');
 return a;
}
