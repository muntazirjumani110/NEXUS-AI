// Local simulation of the component's submit handler with synthetic responses.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import * as checks from './src/step17.js';
import * as evidence from './src/step15-auto.js';
const src=readFileSync(new URL('./src/FaceAttendance.jsx',import.meta.url),'utf8');
const slice=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
const ref=current=>({current}),noop=()=>{},saved=[],flags=[];
let result,paused=false,blocked=false;
const box={x:0,y:0,width:1,height:1};
const context={...checks,...evidence,useRef:ref,students:['A','B','C'].map(id=>({id,rollNumber:id,name:id})),
  scanBusy:ref(false),sessionEpoch:ref(0),stable:ref(2),guard:ref(null),autoEvidence:ref(null),
  active:true,consent:true,faceReady:true,autoMode:true,strict:false,soundOn:false,
  onConfirmedLatest:ref(id=>{saved.push(id);return {status:'saved'}}),
  onCheckMarkedLatest:ref(id=>saved.includes(id)),maybeFlag:r=>flags.push(r),
  captureFrame:async()=>new Blob(),fetch:async()=>{if(!result)throw Error('offline');return result},
  feedback:x=>x,setMessage:noop,setBusy:noop,setTiming:noop,setFaceReady:noop,setPrompt:noop,
  setAutoDiagnostic:noop,setLiveScan:()=>paused=true,setCandidate:()=>blocked=true,playScanSound:noop};
const submit=Function(...Object.keys(context),slice('const held=','const sessionEpoch=')+slice('async function submit(','function confirm(')+';return submit')(...Object.values(context));
const match=id=>({status:'candidate_for_staff_review',candidate_id:id,distance:.1,sample_count:2,face_box:box});
async function scan(value){
  result=value;await submit('identify',{live:true});
  assert.equal(paused||blocked||context.scanBusy.current,false);
}
await scan(null);await scan({status:'unknown'});await scan(match('outside'));
await scan({...match('A'),distance:.29});await scan(match('A'));
assert.equal(context.autoEvidence.current,null);
async function pair(id,frozen){
  await scan(match(id));const g=context.guard.current;assert.ok(g,flags.join(','));
  for(let i=0;i<4;i++)checks.observe(g,box,[frozen?0:i]);
  context.autoEvidence.current.seenAt-=1000;
  await scan(match(id));
}
await pair('B',true);assert.deepEqual(saved,[]);
await pair('C',false);await scan(match('C'));assert.deepEqual(saved,['C']);
assert.ok(flags.some(x=>x.includes('Frozen')));
console.log('PASS: error, unknown, outside class, weak, held, frozen, valid pair, duplicate');
