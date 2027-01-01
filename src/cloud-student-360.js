import {cloudRequest} from './cloud-api.js';
import {selectedProfile} from './student-360-core.mjs';
const validId=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function readStudent360(session,data,profile,id,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!validId(id)||!selectedProfile(data,profile,id))throw Error('Student is outside your authorized roster.');
 const scope='&student_id=eq.'+encodeURIComponent(id)+'&limit=200';
 const [a,r]=await Promise.all([
 request('/rest/v1/nexus_attendance?select=id,student_id,attendance_date,status,method,recorded_at&order=attendance_date.desc,recorded_at.desc'+scope,{token:session.token}),
 request('/rest/v1/nexus_results?select=id,student_id,exam_id,exam_title_snapshot,correct_count,total_count,percentage,passed,submitted_at&order=submitted_at.desc'+scope,{token:session.token})
 ]);
 if(!a.ok||!r.ok||!Array.isArray(a.data)||!Array.isArray(r.data)||a.data.length>200||r.data.length>200||a.data.some(x=>x.student_id!==id)||r.data.some(x=>x.student_id!==id))throw Error('Your authorized student records could not be loaded. Refresh or sign in again.');
 return {attendance:a.data,results:r.data};
}
