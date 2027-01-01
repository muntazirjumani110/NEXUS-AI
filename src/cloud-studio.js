import {CONNECTED_STUDIO_URL,STUDIO_ORIGIN} from './nexus-studio-config.js';
export function isLinkedStudio(){return import.meta.env.VITE_NEXUS_CLOUD_URL==='https://iqmvemekkdwrelruiidx.supabase.co';}
export function studioRoute(path){
 if(!isLinkedStudio())return STUDIO_URL.replace(/\/chat$/,'/'+path);
 if(location.origin!==STUDIO_ORIGIN)throw Error('Open the stable NEXUS AI staging website to use Studio.');
 const url=new URL(CONNECTED_STUDIO_URL);
 if(url.protocol!=='https:'||!/^nexus-ai-studio-staging-v1\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname)||url.port||url.pathname!=='/'||url.search||url.hash||url.username||url.password)throw Error('Studio connection unavailable.');
 return url.origin+'/'+path;
}
export function studioHeaders(session,key){
 if(!session?.token||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const headers={Authorization:'Bearer '+session.token,'Content-Type':'application/json'};
 if(!isLinkedStudio()){
  if(typeof key!=='string'||key.length<32||key.length>256)throw Error('Enter your private Studio access key.');
  headers['X-Nexus-Studio-Key']=key;
 }
 return headers;
}
// The endpoint belongs to the NEXUS owner; never accept arbitrary URLs with a login bearer token.
export const STUDIO_URL='https://royal-night-d5fbnexus-ai-studio.jumanimuntazirali.workers.dev/chat';
export function chatHistory(rows,prompt){
 const history=[...rows.filter(r=>r.content&&!r.error&&!r.stopped&&!r.pending&&['user','assistant'].includes(r.role)).map(r=>({role:r.role,content:r.content.slice(0,r.role==='user'?1500:4000)})),{role:'user',content:prompt}].slice(-9);
 while(history.length>1&&history.reduce((n,r)=>n+r.content.length,0)>7500)history.shift();
 return history;
}
export async function askStudio(session,key,history,language,answer_mode,signal,fetcher=fetch){
 if(!session||Date.now()>=session.expiresAt||!session.token)throw Error('Session expired. Sign in again.');
 const timeout=AbortSignal.timeout(90000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 const r=await fetcher(studioRoute('chat'),{method:'POST',headers:studioHeaders(session,key),body:JSON.stringify({history,language,answer_mode}),signal:combined,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
 const body=await r.json().catch(()=>null);
 if(!r.ok)throw Error(body?.error||'Cloud AI request failed (HTTP '+r.status+').');
 if(typeof body?.text!=='string'||!body.text.trim())throw Error('No text received.');
 return body.text;
}
