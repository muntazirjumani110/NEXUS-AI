// Text-only FLUX request, with the same authenticated Studio Worker.
import {studioRoute,studioHeaders} from './cloud-studio.js';
export async function generateStudioImage(session,key,prompt,signal,fetcher=fetch){
 if(!session?.token||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(typeof prompt!=='string'||!prompt.trim()||prompt.length>1500)throw Error('Image prompt must contain 1–1500 characters.');
 const timeout=AbortSignal.timeout(90000);
 const r=await fetcher(studioRoute('image'),{method:'POST',headers:studioHeaders(session,key),body:JSON.stringify({prompt:prompt.trim()}),signal:signal?AbortSignal.any([signal,timeout]):timeout,credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer'});
 if(!r.ok){const j=await r.json().catch(()=>null);throw Error(j?.error||'Image generation failed (HTTP '+r.status+').')}
 const mime=r.headers.get('content-type')?.split(';')[0].trim();
 if(!['image/jpeg','image/png'].includes(mime))throw Error('Unexpected image response.');
 const blob=await r.blob();
 if(blob.size<8||blob.size>8000000)throw Error('Unexpected image size.');
 const signature=new Uint8Array(await blob.slice(0,8).arrayBuffer());
 if(mime==='image/png'?![137,80,78,71,13,10,26,10].every((n,i)=>signature[i]===n):!(signature[0]===255&&signature[1]===216&&signature[2]===255))throw Error('Invalid image signature.');
 return {blob,extension:mime==='image/png'?'png':'jpg'};
}
