// This static module worker is not transformed by Vite. No network requests
// carry model bytes, frames or embeddings. The only network reads are runtime assets.
import * as ort from './ort.webgpu.bundle.min.mjs';
import {decodeYuNet,choosePrimary,normalize,addSample,candidate} from './face-math.mjs';
ort.env.wasm.numThreads=1;
ort.env.wasm.proxy=false;
// Same release as the bundled runtime; Pages cannot serve the >25 MB JSEP/asyncify WASM files.
ort.env.wasm.wasmPaths=location.hostname.endsWith('.nexus-ai-smart-classroom.pages.dev')?'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/':new URL('./',import.meta.url).href;

// Model-specific hashes protect the original preprocessing/recognition compatibility.
const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function modelFingerprint(label,...parts){
 const hashes=await Promise.all(parts.map(p=>crypto.subtle.digest('SHA-256',p).then(hex)));
 return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(label+'|'+hashes.join('|'))));
}
const savedGallery=new Map();
let modelKey='';
function validateTemplate(vector){
 if(!Array.isArray(vector)||vector.length!==512||vector.some(x=>typeof x!=='number'||!Number.isFinite(x)||Math.abs(x)>1.001))throw Error('Invalid saved template');
 const norm=vector.reduce((s,x)=>s+x*x,0);
 if(norm<.95||norm>1.05)throw Error('Invalid saved template normalization');
 return Float32Array.from(vector);
}

let detector=null,recognizer=null,recognizerBytes=null,requested='WASM CPU',gallery=new Map(),busy=false;
function canvas(w,h){const c=new OffscreenCanvas(w,h);return c}
function rgba(data,w,h){const c=canvas(w,h);c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data),w,h),0,0);return c}
function pixels(c){return c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,c.width,c.height).data}
function dispose(outputs){for(const x of Object.values(outputs||{}))x.dispose?.()}
async function infer(session,tensor){try{return await session.run({[session.inputNames[0]]:tensor})}finally{tensor.dispose?.()}}
async function recognize(input){
 const make=()=>new ort.Tensor('float32',input,[1,160,160,3]);
 try{return await infer(recognizer,make())}
 catch(e){
  if(requested!=='WebGPU + WASM fallback')throw e;
  const previous=recognizer;
  recognizer=await ort.InferenceSession.create(recognizerBytes,{executionProviders:['wasm']});
  requested='WASM CPU (WebGPU retry)';
  try{await previous.release()}catch{}
  return await infer(recognizer,make());
 }
}
async function detect(frame){
 const w=frame.width,h=frame.height,scale=Math.min(1,480/Math.max(w,h));
 const sw=Math.max(1,Math.round(w*scale)),sh=Math.max(1,Math.round(h*scale));
 const pw=Math.ceil(sw/32)*32,ph=Math.ceil(sh/32)*32,c=canvas(pw,ph),ctx=c.getContext('2d');
 ctx.fillStyle='rgb(96,96,96)';ctx.fillRect(0,0,pw,ph);ctx.drawImage(frame,0,0,sw,sh);
 const p=pixels(c),n=pw*ph,a=new Float32Array(n*3);
 for(let i=0;i<n;i++){a[i]=p[i*4+2];a[n+i]=p[i*4+1];a[n*2+i]=p[i*4]}
 let result;
 try{result=await infer(detector,new ort.Tensor('float32',a,[1,3,ph,pw]));return decodeYuNet(result,pw,ph,scale,w,h)}
 finally{dispose(result)}
}
async function embedding(frame,b){
 const x0=Math.max(0,Math.round(b.x-b.w*.17)),y0=Math.max(0,Math.round(b.y-b.h*.19));
 const x1=Math.min(frame.width,Math.round(b.x+b.w*1.17)),y1=Math.min(frame.height,Math.round(b.y+b.h*1.19));
 const w=x1-x0,h=y1-y0;if(Math.min(w,h)<70)throw Error('Face crop too small.');
 // Laplacian variance gate, on grayscale crop (not liveness).
 const crop=canvas(w,h);crop.getContext('2d').drawImage(frame,x0,y0,w,h,0,0,w,h);
 const p=pixels(crop),gray=new Float32Array(w*h);
 for(let i=0;i<gray.length;i++)gray[i]=p[4*i]*.299+p[4*i+1]*.587+p[4*i+2]*.114;
 let s=0,ss=0,n=0;for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x,l=gray[i-1]+gray[i+1]+gray[i-w]+gray[i+w]-4*gray[i];s+=l;ss+=l*l;n++;
 }
 if(ss/n-(s/n)**2<7)throw Error('Face is blurry. Hold the camera steady.');
 // Browser-specific RGB/255 letterboxed pipeline. Not claimed compatible with
 // historic Python/DeepFace templates; enroll again in this same browser session.
 const c=canvas(160,160),ctx=c.getContext('2d');ctx.fillStyle='black';ctx.fillRect(0,0,160,160);
 const ratio=Math.min(160/w,160/h),dw=Math.round(w*ratio),dh=Math.round(h*ratio);
 ctx.drawImage(crop,Math.floor((160-dw)/2),Math.floor((160-dh)/2),dw,dh);
 const pix=pixels(c),input=new Float32Array(160*160*3);
 for(let i=0;i<160*160;i++){input[3*i]=pix[4*i]/255;input[3*i+1]=pix[4*i+1]/255;input[3*i+2]=pix[4*i+2]/255}
 let out;try{out=await recognize(input);return normalize(out[recognizer.outputNames[0]].data)}finally{dispose(out)}
}
async function handle(m){
 if(m.action==='load'){
  if(detector||recognizer)throw Error('Models already loaded. Reopen page to change.');
  modelKey=await modelFingerprint('classic-yunet-facenet512-rgb255-v1',m.detector,m.recognizer);
  recognizerBytes=new Uint8Array(m.recognizer);
  detector=await ort.InferenceSession.create(new Uint8Array(m.detector),{executionProviders:['wasm']});
  try{
   if(!self.navigator.gpu)throw Error('WebGPU unavailable');
   recognizer=await ort.InferenceSession.create(recognizerBytes,{executionProviders:['webgpu','wasm']});requested='WebGPU + WASM fallback';
  }catch{recognizer=await ort.InferenceSession.create(recognizerBytes,{executionProviders:['wasm']});requested='WASM CPU'}
  if(detector.inputNames.length!==1||recognizer.inputNames.length!==1)throw Error('Unexpected model inputs.');
  return {provider:requested,modelKey};
 }
 if(m.action==='clear'){gallery.delete(m.studentId);return {count:0}}
 if(!detector||!recognizer)throw Error('Load both original models first.');
 if(m.action==='syncSaved'){
  if(m.modelKey!==modelKey||!Array.isArray(m.rows))throw Error('Saved template model mismatch');
  const next=new Map();for(const row of m.rows){if(!Array.isArray(row.vectors)||row.vectors.length<2||row.vectors.length>5)throw Error('Invalid saved enrollment');for(const v of row.vectors)addSample(next,row.student_id,validateTemplate(v));}
  savedGallery.clear();for(const [id,v] of next){if(!Array.isArray(v)||v.length<2)throw Error('Invalid or insufficient saved template samples');savedGallery.set(id,v);}
  return {count:savedGallery.size,ids:[...savedGallery.keys()]};
 }
 if(m.action==='processEnrollment'){
  if(!Array.isArray(m.frames)||m.frames.length!==5)throw Error('Five enrollment frames required');
  const temporary=new Map();let accepted=0;
  for(const f of m.frames){try{
   if(!Number.isInteger(f.width)||!Number.isInteger(f.height)||f.width<120||f.height<120||f.width*f.height>1000000||f.frame.byteLength!==f.width*f.height*4)throw Error('Invalid enrollment frame');
   const image=rgba(f.frame,f.width,f.height),boxes=await detect(image);
   if(boxes.length!==1)throw Error('Exactly one face required');
   const box=choosePrimary(boxes,f.width,f.height),probe=await embedding(image,box);
   accepted=addSample(temporary,'signup',probe);
  }catch{}}
  if(accepted<2)throw Error('Fewer than two distinct quality-approved Classic samples. Recapture.');
  return {vectors:temporary.get('signup').map(v=>Array.from(v)),accepted};
 }
 if(!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width<120||m.height<120||m.width*m.height>1000000||m.frame.byteLength!==m.width*m.height*4)throw Error('Invalid camera frame.');
 const start=performance.now(),frame=rgba(m.frame,m.width,m.height),boxes=await detect(frame),detectMs=Math.round(performance.now()-start);
 if(m.action==='preview')return {boxes:boxes.map(b=>({x:b.x/m.width,y:b.y/m.height,w:b.w/m.width,h:b.h/m.height})),detectMs};
 const box=choosePrimary(boxes,m.width,m.height),probe=await embedding(frame,box),embedMs=Math.round(performance.now()-start)-detectMs;
 if(m.action==='enroll')return {count:addSample(gallery,m.studentId,probe),detectMs,embedMs,provider:requested};
 if(m.action==='identify'){const found=candidate(new Map([...gallery,...savedGallery]),probe);return {...found,savedFace:Boolean(found.id&&savedGallery.has(found.id)),detectMs,embedMs,provider:requested};}
 throw Error('Unknown operation.');
}
self.onmessage=async({data:m})=>{
 if(busy){self.postMessage({id:m.id,error:'AI busy; retry.'});return}
 busy=true;try{self.postMessage({id:m.id,result:await handle(m)})}catch(e){self.postMessage({id:m.id,error:e.message||'AI request failed.'})}finally{busy=false}
};
