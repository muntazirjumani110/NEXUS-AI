import React,{useEffect,useRef,useState} from 'react';
import {RefreshCw,ScanFace,Search,Volume2} from 'lucide-react';
import CloudFastFace from './CloudFastFace.jsx';
import {AttendanceHistory} from './CloudQr.jsx';
import {cloudRequest} from './cloud-api.js';
import {soundsEnabled,saveSoundPreference,unlockSounds} from './step15-sounds';
import './cloud-face-workspace.css';

const LIMIT=20;
const STATUSES={enrolled:'Both attendance modes enrolled',verified:'Admin verified · model processing needed',pending_review:'Awaiting Admin review',expired:'Samples expired',permission_required:'Permission required'};
const modelSamples=n=>Number.isSafeInteger(n)&&n>=0&&n<=5;
export async function getFaceDirectory(session,page,search,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await request('/rest/v1/rpc/nexus_staff_fast_face_directory',{token:session.token,method:'POST',body:{p_offset:page*LIMIT,p_limit:LIMIT,p_search:search.trim()}});
 const v=r.data;
 if(!r.ok||!v||!['total','matching','classic_enrolled','walk_enrolled','pending_review'].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)||
    !Array.isArray(v.rows)||v.rows.length>LIMIT||v.rows.some(x=>typeof x.student_id!=='string'||typeof x.student_name!=='string'||!STATUSES[x.status]||
       !['pending_samples','classic_samples','walk_samples'].every(k=>modelSamples(x[k]))||!['available','removed_after_processing','expired'].includes(x.raw_status)))throw Error('Enrollment records unavailable. Refresh to retry.');
 return v;
}
function EnrollmentDirectory({session,mode,revision}){
 const [state,setState]=useState(null),[search,setSearch]=useState(''),[page,setPage]=useState(0),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  let live=true,loading=false;
  setState(null);setError('');
  async function load(){
   if(loading||!live)return;loading=true;
   try{const v=await getFaceDirectory(session,page,search);if(live){if(page&&v.rows.length===0)setPage(0);else{setState(v);setError('');}}}
   catch(e){if(live){setState(null);setError(e.message);}}
   finally{loading=false;}
  }
  const wait=setTimeout(()=>void load(),search?250:0);
  const timer=setInterval(()=>void load(),15000);
  return()=>{live=false;clearTimeout(wait);clearInterval(timer);};
 },[session,page,search,revision,refresh]);
 return <section className="panel nexus-face-directory">
  <header className="panel-head"><h2>Enrolled Face Records</h2><button type="button" className="mini-btn" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={14}/> Refresh</button></header>
  <div className="nexus-face-stats">
   {[[state?.total,'Enrollment requests'],[state?.classic_enrolled,'Classic enrolled'],[state?.walk_enrolled,'Walk-through enrolled'],[state?.pending_review,'Pending Admin review']].map(([v,label])=><div key={label}><strong>{v??'—'}</strong><span>{label}</span></div>)}
  </div>
  <p className="muted small">Signup or My Profile samples are shared for review. The same verified model is used in both attendance modes. No raw photo or biometric vector is displayed here.</p>
  <div className="search-row"><Search size={17}/><input aria-label="Search enrolled students" maxLength={120} placeholder="Search student, roll number or class" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/></div>
  {error&&<p className="callout" role="alert">{error}</p>}{!state&&!error&&<p role="status" className="muted">Loading authorized enrollment records…</p>}
  {state&&<><div className="table-wrap"><table><thead><tr><th>Student</th><th>Roll</th><th>Class</th><th>Enrollment status</th><th>Five-sample request</th><th className={mode==='classic'?'nexus-face-selected-column':''}>Classic samples</th><th className={mode==='walk'?'nexus-face-selected-column':''}>Walk-through samples</th></tr></thead>
   <tbody>{state.rows.map(row=><tr key={row.student_id}><td><strong>{row.student_name}</strong></td><td>{row.roll_number||'—'}</td><td>{row.class_code||'—'}</td><td><span className={'nexus-face-enroll-status '+row.status}>{STATUSES[row.status]}</span></td><td>{row.raw_status==='available'?row.pending_samples+'/5 queued':row.raw_status==='removed_after_processing'?'5 submitted · originals removed':'Expired / unavailable'}</td><td className={mode==='classic'?'nexus-face-selected-column':''}>{row.classic_samples?row.classic_samples+'/5 accepted':'Not enrolled'}</td><td className={mode==='walk'?'nexus-face-selected-column':''}>{row.walk_samples?row.walk_samples+'/5 accepted':'Not enrolled'}</td></tr>)}</tbody></table>{!state.rows.length&&<p className="muted small">No authorized face enrollment records match this search.</p>}</div>
   <div className="button-row"><button type="button" className="mini-btn" disabled={!page} onClick={()=>setPage(n=>n-1)}>Previous</button><span className="muted small">{state.matching} matching</span><button type="button" className="mini-btn" disabled={(page+1)*LIMIT>=state.matching} onClick={()=>setPage(n=>n+1)}>Next</button></div></>}
  <p className="muted small">Stored model metadata is not proof that a model has loaded or recognized anyone. A separately verified attendance confirmation is always required.</p>
 </section>;
}
export default function CloudFaceWorkspace({session,profile,roster,initialMode='classic',refreshKey,onSaved}){
 const [mode,setMode]=useState(initialMode),[sounds,setSounds]=useState(soundsEnabled),[revision,setRevision]=useState(0);
 useEffect(()=>setMode(initialMode),[initialMode]);
 const update=()=>setRevision(x=>x+1);
 return <div className="nexus-face-workspace">
  <div className="nexus-face-toolbar"><div className="button-row" role="group" aria-label="Face attendance mode">
   <button className={mode==='classic'?'btn':'btn secondary'} type="button" aria-pressed={mode==='classic'} onClick={()=>setMode('classic')}>Classic · Single Face</button>
   <button className={mode==='walk'?'btn':'btn secondary'} type="button" aria-pressed={mode==='walk'} onClick={()=>setMode('walk')}>Walk-through · Multi-face</button>
  </div><label className="nexus-face-sounds"><Volume2 size={17}/><input type="checkbox" checked={sounds} onChange={e=>{setSounds(e.target.checked);saveSoundPreference(e.target.checked);if(e.target.checked)unlockSounds();}}/> Professional scan sounds</label></div>
  <CloudFastFace session={session} profile={profile} roster={roster} mode={mode} onSaved={onSaved} onEnrollmentChanged={update}/>
  <EnrollmentDirectory session={session} mode={mode} revision={revision+refreshKey}/>
  <div className="nexus-qr-workspace"><AttendanceHistory session={session} roster={roster} revision={refreshKey} onChanged={onSaved}/></div>
 </div>;
}
