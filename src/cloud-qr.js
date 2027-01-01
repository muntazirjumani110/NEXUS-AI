// Permanent QR RPCs. No camera frames, secrets, or QR identifiers are persisted here.
import {cloudRequest} from './cloud-api.js';
export const validQrToken=value=>typeof value==='string'&&/^[0-9a-f]{64}$/.test(value);
const validId=value=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
async function rpc(session,endpoint,body,request){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const secure=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co'?{nexus_qr_card_preview:'nexus_security_qr_preview_v1',nexus_qr_card_confirm:'nexus_security_qr_confirm_v1'}[endpoint]:null;
 const options={token:session.token,method:'POST',body};
 let r=await request('/rest/v1/rpc/'+(secure||endpoint),options);
 // Only a verified missing RPC may fall back. Never retry an ambiguous write.
 if(secure&&r.status===404&&r.data?.code==='PGRST202')r=await request('/rest/v1/rpc/'+endpoint,options);
 if(!r.ok){
  if(r.status===401||r.status===403)throw Error('QR access denied. Check your assigned class or account.');
  if(r.data?.code==='22023')throw Error('Invalid, replaced or unavailable QR card.');
  throw Error('QR request failed (HTTP '+r.status+'). Refresh and verify before retrying.');
 }
 if(r.data?.security_error==='qr_unavailable')throw Error('Invalid, replaced or unavailable QR card.');
 if(r.data?.security_error==='qr_access_denied')throw Error('QR access denied. Check your assigned class or account.');
 if(!r.data||typeof r.data!=='object'||Array.isArray(r.data))throw Error('Invalid QR response.');
 return r.data;
}
export async function getCloudCard(session,studentId=null,replace=false,request=cloudRequest){
 if(studentId!==null&&!validId(studentId))throw Error('Select a student.');
 if(typeof replace!=='boolean')throw Error('Invalid replacement request.');
 const r=await rpc(session,'nexus_qr_card',{p_student_id:studentId,p_replace:replace},request);
 if(!validQrToken(r.token)||r.permanent!==true||typeof r.student_name!=='string'||typeof r.class_code!=='string')throw Error('Card response could not be verified.');
 return r;
}
export async function previewCloudQr(session,token,request=cloudRequest){
 if(!validQrToken(token))throw Error('Scan a valid NEXUS student ID QR.');
 const r=await rpc(session,'nexus_qr_card_preview',{p_token:token},request);
 if(typeof r.student_name!=='string'||typeof r.class_code!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||![null,'present','absent','late'].includes(r.existing_status))throw Error('Preview response could not be verified.');
 return r;
}
export async function confirmCloudQr(session,token,request=cloudRequest){
 if(!validQrToken(token))throw Error('Scan a valid NEXUS student ID QR.');
 const r=await rpc(session,'nexus_qr_card_confirm',{p_token:token},request);
 if(!['saved','duplicate'].includes(r.outcome)||!/^\d{4}-\d{2}-\d{2}$/.test(r.date)|| (r.outcome==='saved'&&!validId(r.id)))throw Error('Save outcome unknown. Refresh attendance before retrying.');
 return r;
}

// Fast staging RPC: one authorized request. Only a proven missing function
// permits the existing two-request path. Ambiguous writes must never retry.
export async function fastSupervisedCloudQr(session,token,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!validQrToken(token))throw Error('Scan a valid NEXUS student ID QR.');
 if(import.meta.env.VITE_NEXUS_CLOUD_URL!=='https://iqmvemekkdwrelruiidx.supabase.co')return null;
 const r=await request('/rest/v1/rpc/nexus_supervised_qr_fast_v1',{token:session.token,method:'POST',body:{p_token:token}});
 if(r.status===404&&r.data?.code==='PGRST202')return null;
 if(r.status===401||r.status===403||r.data?.security_error==='qr_access_denied')throw Error('QR access denied. Check your assigned class or account.');
 if(r.data?.security_error==='qr_unavailable'||r.data?.code==='22023')throw Error('Invalid, replaced or unavailable QR card.');
 if(!r.ok)throw Error('QR request failed (HTTP '+r.status+'). Check attendance before retrying.');
 const {row,result,outcome}=r.data||{};
 if(typeof row?.student_name!=='string'||typeof row?.class_code!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.date)||
 !['saved','duplicate'].includes(outcome)||result?.outcome!==outcome||!/^\d{4}-\d{2}-\d{2}$/.test(result.date)||
 (outcome==='saved'&&!validId(result.id))||(outcome==='duplicate'&&!['present','absent','late'].includes(result.existing_status)))throw Error('Save outcome unknown. Refresh attendance before retrying.');
 return {row,result,outcome};
}
