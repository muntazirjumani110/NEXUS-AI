// Optional hosted model loader. The private bucket must contain a reviewed,
// licensed manifest and original ONNX bytes. No model or biometric data is
// uploaded by this client, and no external URL can be provided by staff.
import {CLOUD_URL,CLOUD_KEY} from './cloud-api.js';
const BUCKET='nexus-face-models',MAX_PART=40*1024*1024,MAX_MODEL=350*1024*1024,MAX_PACK=520*1024*1024;
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
const isHash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s);
const digest=async b=>hex(await crypto.subtle.digest('SHA-256',b));
function ensure(session,check){
 if(!session||Date.now()>=session.expiresAt||!check())throw Error('AI model loading cancelled or session expired.');
}
async function hostedFetch(session,path,check){
 ensure(session,check);
 const r=await fetch(CLOUD_URL+'/storage/v1/object/authenticated/'+BUCKET+'/'+path,{headers:{apikey:CLOUD_KEY,Authorization:'Bearer '+session.token},credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(120000)});
 ensure(session,check);
 if(!r.ok)throw Error('Hosted AI model pack not ready (HTTP '+r.status+'). Admin must configure licensed original weights. Local files are a temporary validation fallback.');
 return r;
}
export function validateModelManifest(manifest,mode,names){
 if(!manifest||manifest.version!==1||manifest.mode!==mode||!Array.isArray(manifest.files)||manifest.files.length!==names.length)throw Error('Hosted model manifest is invalid.');
 let total=0;
 for(const name of names){
  const f=manifest.files.find(x=>x.name===name);
  if(!f||!Number.isSafeInteger(f.bytes)||f.bytes<1||f.bytes>MAX_MODEL||!isHash(f.sha256)||!Array.isArray(f.parts)||f.parts.length<1||f.parts.length>32)throw Error('Invalid hosted model: '+name);
  let bytes=0;
  for(const part of f.parts){
   if(!Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>MAX_PART||!isHash(part.sha256))throw Error('Invalid hosted model chunk.');
   bytes+=part.bytes;
  }
  if(bytes!==f.bytes)throw Error('Hosted model size does not match manifest.');
  total+=bytes;
 }
 if(total>MAX_PACK)throw Error('Hosted model pack too large.');
 return true;
}
export async function loadHostedFaceModels(session,mode,names,progress=()=>{},check=()=>true){
 if(!['classic','walk'].includes(mode)||!names.every(n=>/^[a-zA-Z0-9_.-]+\.onnx$/.test(n)))throw Error('Invalid model selection.');
 const root=mode+'/v1';
 const response=await hostedFetch(session,root+'/manifest.json',check);
 const blob=await response.blob();
 if(blob.size>64*1024)throw Error('Hosted model manifest is oversized.');
 const manifest=JSON.parse(await blob.text());
 validateModelManifest(manifest,mode,names);
 const buffers=[];
 for(const name of names){
  const f=manifest.files.find(x=>x.name===name),target=new Uint8Array(f.bytes);
  let offset=0;
  for(let i=0;i<f.parts.length;i++){
   const part=f.parts[i];
   progress('Loading '+name+' · '+Math.round(offset/f.bytes*100)+'%');
   const r=await hostedFetch(session,root+'/'+name+'.part'+String(i).padStart(3,'0'),check);
   const chunk=await r.arrayBuffer();
   if(chunk.byteLength!==part.bytes||await digest(chunk)!==part.sha256)throw Error('Hosted model chunk integrity check failed.');
   ensure(session,check);target.set(new Uint8Array(chunk),offset);offset+=chunk.byteLength;
  }
  if(await digest(target.buffer)!==f.sha256)throw Error('Original model checksum mismatch: '+name);
  ensure(session,check);buffers.push(target.buffer);
 }
 progress('Hosted model weights verified. Initializing browser AI…');
 return buffers;
}
