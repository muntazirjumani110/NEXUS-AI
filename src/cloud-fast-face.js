// The models are same-origin, version-pinned static assets. No frame or
// descriptor is sent to any model provider. Staging adult volunteers only.
import {cloudRequest} from './cloud-api.js';
import {validSamples,loadModelTemplates} from './CloudFaceEnrollment.jsx';
export const FAST_MODEL_KEY='28894e96fb1109db062e6636bc87a54975e672df5ef9fab307582237f0ebbcbb';
const ROOT='/nexus-fast-face/v1';
let pending=null, runtimePromise=null, importAttempt=0;
const ASSET_URL=ROOT+'/face-api.esm.js';
// Browsers can remember a failed module import for this document. Retrying
// the identical URL may return the old rejection without a new request.
const retryableImport=e=>e instanceof TypeError&&/fetch dynamically imported module|error loading dynamically imported module|importing a module script failed|failed to load module script|networkerror/i.test(e.message||'');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function fetchRuntime(importModule=path=>import(/* @vite-ignore */ path),wait=pause){
 for(let attempt=0;attempt<3;attempt++){
  const revision=importAttempt++;
  const url=revision===0?ASSET_URL:ASSET_URL+'?nexus-ai-load-retry='+Date.now()+'-'+revision;
  try{return await importModule(url)}
  catch(e){
   if(!retryableImport(e)||attempt===2)throw e;
   await wait(attempt===0?500:1250);
  }
 }
}
function getRuntime(){
 if(!runtimePromise)runtimePromise=fetchRuntime().catch(e=>{runtimePromise=null;throw e});
 return runtimePromise;
}
export function loadFastFace(){
 if(!pending)pending=(async()=>{
  const api=await getRuntime();
  if(!api.nets?.tinyFaceDetector||!api.nets?.faceLandmark68Net||!api.nets?.faceRecognitionNet)throw Error('Online model runtime unavailable.');
  if(api.tf?.ready){try{if(!await api.tf.setBackend('webgl'))throw Error('WebGL unavailable');await api.tf.ready()}catch{if(!await api.tf.setBackend('cpu'))throw Error('CPU backend unavailable');await api.tf.ready()}}
  await Promise.all([api.nets.tinyFaceDetector.loadFromUri(ROOT),api.nets.faceLandmark68Net.loadFromUri(ROOT),api.nets.faceRecognitionNet.loadFromUri(ROOT)]);
  return api;
 })().catch(e=>{pending=null;throw Error('Online AI could not initialize: '+(retryableImport(e)?'AI download interrupted. Retry this action or refresh the page. Existing enrollment is unchanged.':(e?.message||'retry after refresh')));});
 return pending;
}
export function normalizeFast(v){
 if(v?.length!==128||Array.from(v).some(x=>typeof x!=='number'||!Number.isFinite(x)))throw Error('Invalid face descriptor.');
 const n=Math.hypot(...v);if(n<1e-6)throw Error('Empty descriptor.');
 return Array.from(v,x=>x/n);
}
export const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export function validateFastRows(rows){
 if(!Array.isArray(rows))throw Error('Invalid enrollment roster.');
 const map=new Map();
 for(const r of rows){if(typeof r.student_id!=='string'||map.has(r.student_id)||!Array.isArray(r.vectors)||r.vectors.length<2||r.vectors.length>5)throw Error('Invalid template record.');
  map.set(r.student_id,r.vectors.map(v=>{if(!Array.isArray(v)||v.length!==128||Math.abs(Math.hypot(...v)-1)>.03)throw Error('Incompatible template. Fresh enrollment required.');return normalizeFast(v);}));
 }
 return map;
}
// Conservative, uncalibrated review-only threshold. Never auto-mark attendance.
// Require two reference samples and a clear margin; ambiguous faces are omitted.
export function candidateFast(probe,gallery){
 const q=normalizeFast(probe),ranking=[];
 for(const [id,samples] of gallery){if(samples.length<2)continue;const scores=samples.map(x=>dot(q,x)).sort((a,b)=>b-a);ranking.push({id,score:(scores[0]+scores[1])/2});}
 ranking.sort((a,b)=>b.score-a.score);const first=ranking[0],second=ranking[1];
 return first&&first.score>=.90&&(!second||first.score-second.score>=.05)?first:null;
}
export async function fastScan(api,canvas,mode){
 const results=await api.detectAllFaces(canvas,new api.TinyFaceDetectorOptions({inputSize:mode==='classic'?320:416,scoreThreshold:.65})).withFaceLandmarks().withFaceDescriptors();
 if((mode==='classic'&&results.length!==1)||(mode==='walk'&&results.length>4))return {count:results.length,faces:[]};
 return {count:results.length,faces:results.map(r=>{
  const b=r.detection.box,quality=b.width>=65&&b.height>=65&&r.detection.score>=.65;
  return {box:{x:b.x/canvas.width,y:b.y/canvas.height,w:b.width/canvas.width,h:b.height/canvas.height},vector:quality?normalizeFast(r.descriptor):null};
 })};
}
async function rpc(session,name,body){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!r.ok)throw Error('Face request rejected (HTTP '+r.status+'). Check approved enrollment and staff access.');
 return r.data;
}
export async function fastGallery(session,mode){
 return validateFastRows(await loadModelTemplates(session,mode,FAST_MODEL_KEY));
}
export async function processFastEnrollment(session,studentId,api,valid){
 const r=await rpc(session,'nexus_face_model_samples',{p_student_id:studentId});
 if(!valid()||typeof r?.request_id!=='string'||!validSamples(r.samples))throw Error('Verified samples missing, expired, or cancelled.');
 const vectors=[];
 for(const photo of r.samples){
  if(!valid())throw Error('Enrollment cancelled.');
  try{
   const image=new Image();image.src=photo;await image.decode();
   if(image.width<120||image.height<120||image.width*image.height>1000000)continue;
   const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
   canvas.getContext('2d').drawImage(image,0,0);const result=await fastScan(api,canvas,'classic');canvas.width=canvas.height=0;
   const v=result.faces[0]?.vector;
   if(v&&!vectors.some(w=>dot(v,w)>.99995))vectors.push(v);
  }catch{/* Quality failures never create a template. */}
 }
 if(!valid())throw Error('Enrollment cancelled.');
 if(vectors.length<2)throw Error('Fewer than two distinct accepted samples. Recapture five samples.');
 const saved=await rpc(session,'nexus_face_save_fast_model',{p_student_id:studentId,p_request_id:r.request_id,p_vectors:vectors});
 if(!saved?.classic||!saved?.walk)throw Error('Both-mode enrollment not confirmed. Refresh directory.');
 return vectors.length;
}
