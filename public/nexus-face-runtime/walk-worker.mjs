import * as ort from './ort.webgpu.bundle.min.mjs';
import {decode,align,unit,add,match} from './walk-math.mjs';
ort.env.wasm.numThreads=1;ort.env.wasm.proxy=false;ort.env.wasm.wasmPaths=location.hostname.endsWith('.nexus-ai-smart-classroom.pages.dev')?'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/':new URL('./',import.meta.url).href;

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

const gallery=new Map();let det,arc,pad,busy=false,provider='WASM CPU';
const cvs=(w,h)=>new OffscreenCanvas(w,h);
function ctx(c){return c.getContext('2d',{willReadFrequently:true})}
function frameOf(m){if(!Number.isInteger(m.width)||!Number.isInteger(m.height)||m.width*m.height>1000000||m.width<120||m.height<120||m.frame.byteLength!==m.width*m.height*4)throw Error('Invalid frame');const c=cvs(m.width,m.height);ctx(c).putImageData(new ImageData(new Uint8ClampedArray(m.frame),m.width,m.height),0,0);return c}
function tensor(c,mean,std,swap=true){const p=ctx(c).getImageData(0,0,c.width,c.height).data,n=c.width*c.height,a=new Float32Array(n*3);for(let i=0;i<n;i++){a[i]=(p[i*4+(swap?0:2)]-mean)/std;a[n+i]=(p[i*4+1]-mean)/std;a[2*n+i]=(p[i*4+(swap?2:0)]-mean)/std}return new ort.Tensor('float32',a,[1,3,c.height,c.width])}
async function run(s,t,fn){let out;try{out=await s.run({[s.inputNames[0]]:t});return fn(out)}finally{t.dispose?.();for(const o of Object.values(out||{}))o.dispose?.()}}
async function make(b,ep){return ort.InferenceSession.create(new Uint8Array(b),{executionProviders:ep})}
async function detect(f){const scale=480/Math.max(f.width,f.height),c=cvs(480,480),x=ctx(c);x.fillStyle='black';x.fillRect(0,0,480,480);x.drawImage(f,0,0,Math.round(f.width*scale),Math.round(f.height*scale));return run(det,tensor(c,127.5,128),o=>decode(o,scale,f.width,f.height))}
async function embedding(f,b){
 if(b.score<.62||Math.min(b.w,b.h)<55)throw Error('Face too small or unclear');
 const c=cvs(112,112),x=ctx(c);x.fillStyle='black';x.fillRect(0,0,112,112);x.setTransform(...align(b.lm));x.drawImage(f,0,0);
 const px=x.getImageData(0,0,112,112).data;let mean=0;for(let i=0;i<px.length;i+=4)mean+=(px[i]+px[i+1]+px[i+2])/3;mean/=112*112;
 if(mean<28||mean>235)throw Error('Lighting unsuitable');
 return run(arc,tensor(c,127.5,127.5),o=>unit(o[arc.outputNames[0]].data));
}
async function padTry(f,b){
 if(!pad)return null;
 const scale=Math.min(2.7,f.width/b.w,f.height/b.h),w=Math.floor(scale*b.w),h=Math.floor(scale*b.h),x=Math.max(0,Math.min(f.width-w,Math.floor(b.x+b.w/2-w/2))),y=Math.max(0,Math.min(f.height-h,Math.floor(b.y+b.h/2-h/2)));
 if(w<1||h<1)return null;
 const c=cvs(80,80);ctx(c).drawImage(f,x,y,w,h,0,0,80,80);
 // Original two input conventions: display diagnostics only, not a live/spoof verdict.
 const output=async std=>run(pad,tensor(c,0,std,false),o=>{const logits=Array.from(o[pad.outputNames[0]].data);if(logits.length!==3||!logits.every(Number.isFinite))throw Error('Invalid PAD output');const m=Math.max(...logits),ex=logits.map(v=>Math.exp(v-m)),n=ex.reduce((a,b)=>a+b,0);return ex.map(v=>Number((v/n).toFixed(3)))});
 return {a:await output(255),b:await output(1)};
}
function box(b,f){return {x:b.x/f.width,y:b.y/f.height,w:b.w/f.width,h:b.h/f.height}}
async function handle(m){
 if(m.action==='load'){
  if(det||arc)throw Error('Already loaded');
  modelKey=await modelFingerprint('walk-scrfd-arcface-rgb127-v1',m.det,m.arc);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',m.pad)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hash!=='d7b3cd9ba8a7ceb13baa8c4720902e27ca3112eff52f926c08804af6b6eecc7b')throw Error('MiniFASNet SHA-256 differs from original. Stop and review.');
  try{if(m.cpu||!navigator.gpu)throw Error('WASM requested or no GPU');det=await make(m.det,['webgpu','wasm']);arc=await make(m.arc,['webgpu','wasm']);provider='WebGPU + WASM fallback'}catch{await det?.release().catch(()=>{});det=await make(m.det,['wasm']);arc=await make(m.arc,['wasm']);provider='WASM CPU'}
  pad=await make(m.pad,['wasm']);return {provider,modelKey};
 }
 if(m.action==='clear'){gallery.delete(m.studentId);return {count:0}}
 if(!det||!arc||!pad)throw Error('Load all three models first.');
 if(m.action==='syncSaved'){
  if(m.modelKey!==modelKey||!Array.isArray(m.rows))throw Error('Saved template model mismatch');
  const next=new Map();for(const row of m.rows){if(!Array.isArray(row.vectors)||row.vectors.length<2||row.vectors.length>5)throw Error('Invalid saved enrollment');for(const v of row.vectors)add(next,row.student_id,validateTemplate(v));}
  savedGallery.clear();for(const [id,v] of next){if(!Array.isArray(v)||v.length<2)throw Error('Invalid or insufficient saved template samples');savedGallery.set(id,v);}
  return {count:savedGallery.size,ids:[...savedGallery.keys()]};
 }
 if(m.action==='processEnrollment'){
  if(!Array.isArray(m.frames)||m.frames.length!==5)throw Error('Five enrollment frames required');
  const temporary=new Map();let accepted=0;
  for(const f of m.frames){try{const image=frameOf(f),boxes=await detect(image);if(boxes.length!==1)throw Error('Exactly one face required');accepted=add(temporary,'signup',await embedding(image,boxes[0]));}catch{}}
  if(accepted<2)throw Error('Fewer than two distinct quality-approved Walk-through samples. Recapture.');
  return {vectors:temporary.get('signup').map(v=>Array.from(v)),accepted};
 }
 const start=performance.now(),f=frameOf(m),bs=await detect(f),detMs=Math.round(performance.now()-start),faces=bs.map(b=>({box:box(b,f)}));
 if(m.action==='preview')return {faces,detMs};
 if(m.action==='enroll'){
  if(bs.length!==1)throw Error('Enrollment requires exactly one consenting adult.');
  return {faces,count:add(gallery,m.studentId,await embedding(f,bs[0])),detMs,totalMs:Math.round(performance.now()-start)};
 }
 if(m.action==='pad'){
  if(bs.length!==1)throw Error('PAD diagnostics require exactly one consenting adult.');
  return {faces,pad:await padTry(f,bs[0]),detMs};
 }
 if(m.action!=='identify')throw Error('Unknown action');
 if(bs.length>4)return {faces:faces.map(f=>({...f,reason:'Too many faces; maximum four for review'})),detMs};
 for(let i=0;i<bs.length;i++){try{const found=match(new Map([...gallery,...savedGallery]),await embedding(f,bs[i]));Object.assign(faces[i],found,{savedFace:Boolean(found.id&&savedGallery.has(found.id))})}catch(e){faces[i].reason=e.message}}
 // If the same enrollment is proposed for more than one box, all are ambiguous.
 const ids=faces.map(f=>f.id);for(const face of faces)if(face.id&&ids.filter(id=>id===face.id).length>1){delete face.id;face.reason='Duplicate candidate in frame'}
 return {faces,detMs,totalMs:Math.round(performance.now()-start)};
}
self.onmessage=async({data:m})=>{if(busy){self.postMessage({id:m.id,error:'Busy'});return}busy=true;try{self.postMessage({id:m.id,result:await handle(m)})}catch(e){self.postMessage({id:m.id,error:e.message||'Walk inference failed'})}finally{busy=false}};
