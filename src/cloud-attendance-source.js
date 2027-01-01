// Record the source of a staff-confirmed attendance, not an AI identity assertion.
import {cloudRequest} from './cloud-api.js';
export function attendanceMethodName(method){
 if(typeof method!=='string'||!method.trim())return '';
 if(/^qr\b/i.test(method))return 'QR';
 if(/^face\b.*walk/i.test(method)||/^walk[- ]through\b/i.test(method))return 'Face (Walk-through)';
 if(/^face\b.*classic/i.test(method))return 'Face (Classic)';
 if(/^face\b/i.test(method))return 'Face';
 if(/^manual\b/i.test(method))return 'Manual';
 return method;
}
export function duplicateAttendanceText(method,status){
 const label=attendanceMethodName(method);
 const known=['present','late','absent'].includes(status)?' ('+status.toUpperCase()+')':'';
 return 'Attendance already recorded'+(label?' via '+label:'')+known;
}
export async function recordReviewedFaceAttendance(session,studentId,mode,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentId)||!['classic','walk'].includes(mode))throw Error('Select an authorized student and face mode.');
 const secure=import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';
 const options={token:session.token,method:'POST',body:{p_student_id:studentId,p_mode:mode,p_confirmed:true}};
 let r=await request('/rest/v1/rpc/'+(secure?'nexus_security_face_save_v1':'nexus_record_reviewed_face_attendance'),options);
 if(secure&&r.status===404&&r.data?.code==='PGRST202')r=await request('/rest/v1/rpc/nexus_record_reviewed_face_attendance',options);
 if(!r.ok)throw Error('Face attendance save rejected (HTTP '+r.status+'). Check staff access.');
 if(!['saved','duplicate'].includes(r.data?.outcome)||!/^\d{4}-\d{2}-\d{2}$/.test(r.data?.date||'')||(r.data.outcome==='saved'&&!r.data.id))throw Error('Save outcome unknown. Refresh attendance before retrying.');
 return r.data;
}
