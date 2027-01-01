// NEXUS AI: project-scoped public configuration. This is a browser publishable key.
// Never place database passwords, secret keys or service_role keys here.
export const CLOUD_URL=import.meta.env.VITE_NEXUS_CLOUD_URL || '';
export const CLOUD_KEY=import.meta.env.VITE_NEXUS_CLOUD_KEY || '';
export const MAX_ROWS=200;
const PROFILE='/rest/v1/nexus_profiles?select=id,auth_user_id,name,role,status,class_id,roll_number&limit=2';
const ATT='/rest/v1/nexus_attendance?select=id,student_id,attendance_date,status,method,recorded_at&order=attendance_date.desc,recorded_at.desc&limit='+MAX_ROWS;
const RES='/rest/v1/nexus_results?select=id,exam_id,student_id,exam_title_snapshot,correct_count,total_count,percentage,passed,submitted_at&order=submitted_at.desc&limit='+MAX_ROWS;
export async function cloudRequest(path,{token,method='GET',body}={}){
 if(!CLOUD_URL||!CLOUD_KEY) throw Error('Set your authorized cloud configuration in .env.local first.');
 const headers={apikey:CLOUD_KEY,Accept:'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 if(body!==undefined)headers['Content-Type']='application/json';
 const r=await fetch(CLOUD_URL+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),
  credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
 let data=null;try{data=await r.json()}catch{}
 return {ok:r.ok,status:r.status,data};
}
function requireRows(r,label){
 if(!r.ok||!Array.isArray(r.data))throw Error(label+' failed (HTTP '+r.status+'). Contact the administrator.');
 return r.data;
}
export async function readCloudDashboard(session,request=cloudRequest){
 if(Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const profiles=requireRows(await request(PROFILE,{token:session.token}),'Profile access');
 if(profiles.length!==1||profiles[0].auth_user_id!==session.userId||profiles[0].status!=='active'||
    !['admin','teacher','student','parent'].includes(profiles[0].role))throw Error('Active online profile is unavailable.');
 const [att,res,roster]=await Promise.all([request(ATT,{token:session.token}),request(RES,{token:session.token}),request('/rest/v1/rpc/nexus_cloud_roster',{token:session.token,method:'POST',body:{}})]);
 return {profile:profiles[0],attendance:requireRows(att,'Attendance access'),results:requireRows(res,'Result access'),roster:requireRows(roster,'Roster access')};
}
export async function closeCloudSession(session,request=cloudRequest){
 if(!session)return true;
 try{return (await request('/auth/v1/logout?scope=local',{method:'POST',token:session.token})).ok}catch{return false}
}
export async function openCloudSession(email,password,request=cloudRequest){
 const r=await request('/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
 if(!r.ok)throw Error('Sign-in failed (HTTP '+r.status+'). Check email and password.');
 const token=r.data?.access_token,userId=r.data?.user?.id,seconds=Number(r.data?.expires_in);
 if(!token||!userId||!Number.isFinite(seconds)||seconds<=0)throw Error('Invalid authentication response.');
 const session={token,userId,expiresAt:Date.now()+seconds*1000};
 try{return {session,data:await readCloudDashboard(session,request)}}
 catch(e){await closeCloudSession(session,request);throw e}
}

// Only manual attendance can be submitted by this client. The database sets
// actor, school date, method and class authorization.
export async function recordCloudAttendance(session,studentId,status,request=cloudRequest){
 if(Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!/^[0-9a-f-]{36}$/i.test(studentId)||!['present','absent','late'].includes(status))
    throw Error('Select a student and attendance status.');
 const r=await request('/rest/v1/rpc/nexus_record_manual_attendance',{token:session.token,method:'POST',body:{p_student_id:studentId,p_status:status}});
 if(!r.ok)throw Error('Save rejected (HTTP '+r.status+'). Check staff and class authorization.');
 if(!['saved','duplicate'].includes(r.data?.outcome))throw Error('Save outcome unknown. Refresh before retrying.');
 return r.data;
}

