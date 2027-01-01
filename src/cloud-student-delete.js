import {cloudRequest} from './cloud-api.js';
const stage='https://iqmvemekkdwrelruiidx.supabase.co';
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const counts=x=>x&&['attendance','results','attempts','answers','face_enrollments','face_templates','photos','qr_cards','parent_links','parent_applications','notifications','undo_logs','security_events','audit_events'].every(k=>Number.isSafeInteger(x[k])&&x[k]>=0);
async function rpc(s,name,body,request=cloudRequest){
 if(import.meta.env.VITE_NEXUS_CLOUD_URL!==stage)throw Error('Permanent removal is enabled only on staging.');
 if(!s||Date.now()>=s.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await request('/rest/v1/rpc/'+name,{token:s.token,method:'POST',body});
 if(!r.ok){
  if(r.data?.code==='42501')throw Error('Active Admin session required. Sign in again.');
  if(r.data?.code==='55000')throw Error('Deletion blocked by a dependency, Storage photo or cross-account guard. No deletion was committed. Contact Admin for review.');
  if(r.data?.code==='22023')throw Error('Student or confirmation changed. Refresh the preview before retrying.');
  throw Error('Removal request failed (HTTP '+r.status+'). Refresh the directory and verify the account before retrying.');
 }
 return r.data;
}
export async function previewStudentDelete(s,id,request=cloudRequest){
 if(!uuid(id))throw Error('Select a valid student.');
 const p=await rpc(s,'nexus_admin_student_delete_preview_v1',{p_student_id:id},request);
 if(p?.status!=='confirmation_required'||p.student_id!==id||!uuid(p.token)||typeof p.student_name!=='string'||typeof p.roll_number!=='string'||!p.roll_number||!Number.isFinite(Date.parse(p.expires_at))||Date.parse(p.expires_at)<=Date.now()||!counts(p.counts))throw Error('Deletion review could not be verified.');
 return p;
}
export async function permanentStudentDelete(s,plan,typedRoll,confirmed,request=cloudRequest){
 if(!plan||!uuid(plan.student_id)||!uuid(plan.token)||!counts(plan.counts)||typedRoll!==plan.roll_number||confirmed!==true||Date.parse(plan.expires_at)<=Date.now())throw Error('Type the exact roll number and confirm before deleting.');
 const p=await rpc(s,'nexus_admin_student_permanent_delete_v1',{p_student_id:plan.student_id,p_token:plan.token,p_typed_roll:typedRoll,p_confirmed:true},request);
 if(p?.status!=='deleted'||p.student_id!==plan.student_id||typeof p.login_removed!=='boolean'||!counts(p.counts))throw Error('Deletion outcome could not be verified. Refresh the directory before retrying.');
 return p;
}
