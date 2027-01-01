// Parent self-service consent only. Never accept a recipient address from the browser.
import {cloudRequest} from './cloud-api.js';
async function requestPreference(session,endpoint,body={},request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const response=await request('/rest/v1/rpc/'+endpoint,{token:session.token,method:'POST',body});
 if(!response.ok)throw Error('Email preference unavailable (HTTP '+response.status+'). Refresh or sign in again.');
 const value=response.data;
 if(typeof value?.enabled!=='boolean'||typeof value.email!=='string'||!value.email.includes('@'))
  throw Error('Email preference response could not be verified.');
 return value;
}
export function getParentEmailPreference(session,request=cloudRequest){
 return requestPreference(session,'nexus_parent_email_preferences_get',{},request);
}
export async function setParentEmailPreference(session,enabled,request=cloudRequest){
 if(typeof enabled!=='boolean')throw Error('Choose an email alert preference.');
 const value=await requestPreference(session,'nexus_parent_email_preferences_set',{p_enabled:enabled},request);
 if(value.enabled!==enabled)throw Error('Preference outcome unclear. Refresh to verify.');
 return value;
}
