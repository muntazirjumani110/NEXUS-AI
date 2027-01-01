import {cloudRequest} from './cloud-api.js';
import {validSettings} from './settings-core.mjs';
const STAGE='https://iqmvemekkdwrelruiidx.supabase.co';
async function rpc(session,name,body){
 if(import.meta.env.VITE_NEXUS_CLOUD_URL!==STAGE)throw Error('Settings are available only in NEXUS-AI-STAGING.');
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!r.ok)throw Error('School settings unavailable (HTTP '+r.status+'). Admin must install the staging configuration once; refresh if already installed.');
 if(!validSettings(r.data))throw Error('Invalid school settings response.');
 return r.data;
}
export const readSchoolSettings=s=>rpc(s,'nexus_online_settings_read_v1',{});
export function saveSchoolSettings(s,d){
 if(!validSettings(d))throw Error('Check all school settings fields.');
 return rpc(s,'nexus_online_settings_save_v1',{p_revision:d.revision,p_school_name:d.school_name,p_school_address:d.school_address,p_school_contact:d.school_contact,p_academic_session:d.academic_session,p_start_time:d.start_time,p_late_grace:d.late_grace,p_logo:d.logo});
}
