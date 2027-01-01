import {studioRoute,studioHeaders} from './cloud-studio.js';
export async function askKnowledge(session,key,question,sources,signal,fetcher=fetch){
 if(!session||!session.token||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const timeout=AbortSignal.timeout(90000);
 const res=await fetcher(studioRoute('knowledge'),{method:'POST',headers:studioHeaders(session,key),body:JSON.stringify({question,sources:sources.map(({ref,title,text})=>({ref,title,text}))}),signal:signal?AbortSignal.any([signal,timeout]):timeout,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
 const j=await res.json().catch(()=>null);
 if(!res.ok)throw Error(j?.error||'Knowledge request failed (HTTP '+res.status+').');
 if(typeof j?.text!=='string'||!j.text.trim())throw Error('No grounded answer received.');
 return j.text;
}
