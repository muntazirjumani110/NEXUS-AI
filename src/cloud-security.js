import {cloudRequest} from './cloud-api.js';
import {validSecurityResponse} from './security-core.mjs';
async function rpc(session,name,body={}){
 if(import.meta.env.VITE_NEXUS_CLOUD_URL!=='https://iqmvemekkdwrelruiidx.supabase.co')throw Error('Security Center is available on staging only.');
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!r.ok)throw Error('Security request unavailable (HTTP '+r.status+'). Check staff access or staging SQL setup.');
 return r.data;
}
export async function readSecurityCenter(session){
 const data=await rpc(session,'nexus_security_center_v1');
 if(!validSecurityResponse(data))throw Error('Security Center response could not be verified.');
 return data;
}
export async function resolveSecurityEvent(session,id){
 if(typeof id!=='string'||!/^\d{1,19}$/.test(id))throw Error('Invalid event.');
 const x=await rpc(session,'nexus_security_resolve_v1',{p_event_id:id});
 if(x?.status!=='resolved'||x.event_id!==id)throw Error('Review status unavailable. Refresh and verify.');
}
export async function staffCameraReport(session){
 const x=await rpc(session,'nexus_security_staff_report_v1');
 if(x?.status!=='recorded')throw Error('Report outcome unavailable. Refresh.');
}
