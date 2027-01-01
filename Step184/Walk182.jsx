import React,{useEffect,useRef,useState} from 'react';
import Legacy from './Classic';

// Mount one camera owner at a time. The mobile relay belongs to the parent.
export default function Modes(props){
  const [walk,setWalk]=useState(false);
  return <>
    {!window.nexus184Launch&&<p role="alert">For enrollment and Walk-through, close npm and run Step184/START.cmd from the project folder.</p>}
    <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap'}}>
      <button className={'btn '+(walk?'secondary':'primary')} onClick={()=>setWalk(false)}>FaceNet512 · Classic</button>
      <button className={'btn '+(walk?'primary':'secondary')} onClick={()=>setWalk(true)}>ArcFace · Walk-through</button>
    </div>
    {walk?<Walk {...props}/>:<Legacy {...props}/>}
  </>;
}

function Walk(props){
  const latest=useRef(props); latest.current=props;
  const {students,externalStream}=props;
  const video=useRef(),files=useRef(),run=useRef();
  const noticeSeen=useRef(new Map());
  const [source,choose]=useState('local'),[devices,list]=useState([]);
  const [consent,agree]=useState(false),[mode,enable]=useState('review');
  const [status,say]=useState('Ready for supervised testing'),[active,live]=useState(false);
  const [data,show]=useState(null),[rolls,refresh]=useState([]),[queue,review]=useState([]);
  const [selected,pick]=useState(''),[events,log]=useState([]);
  const roll=selected||students[0]?.rollNumber||students[0]?.id;
  const person=r=>latest.current.students.find(s=>(s.rollNumber||s.id)===r);
  async function request(path,body,method='POST'){

    const res=await fetch('/api/walk/'+path,{method,headers:{'X-Local-Face':'1'},body,cache:'no-store'});
    const x=await res.json().catch(()=>null);
    if(res.status===403)throw Error('Use the browser opened by Step184 START.cmd.');
    if(!res.ok||!x)throw Error(typeof x?.detail==='string'?x.detail:'Check the local walk server on port 8000.');
    return x;
  }
  function stop(){
    const s=run.current; run.current=null;
    if(s){
      clearTimeout(s.timer);
      s.owned?.getTracks().forEach(t=>t.stop());
      request('stop',new URLSearchParams({sid:s.id}),'POST').catch(()=>{});
    }
    if(video.current)video.current.srcObject=null;
    live(false); show(null);
  }
  useEffect(()=>()=>stop(),[]);
  // Display-only attendance feedback.
  function noteAttendance(p,status,record){
    if(!record||!['saved','duplicate'].includes(status))return;

    const previous=noticeSeen.current.get(p.id);
    const now=Date.now();

    if(previous?.status===status)return;

    if(
      status==='duplicate' &&
      previous?.status==='saved' &&
      now-previous.at<4000
    )return;

    noticeSeen.current.set(p.id,{status,at:now});

    log(old=>[{
      id:p.id,
      name:p.name,
      roll:p.rollNumber||p.id,
      status,
      recordStatus:record.status,
      time:record.time||''
    },...old.filter(e=>e.id!==p.id)].slice(0,6));
  }

  function mark(p,automatic){
    const result=latest.current.onConfirmed(p.id,{automatic,arc:true});
    noteAttendance(p,result.status,result.record);
    return result.status;
  }
  // One request in flight. Never submit a late response after Stop or a switch.
  async function start(forceReview=false){
    stop();review([]);noticeSeen.current.clear();log([]);
    const s={id:crypto.randomUUID(),seen:new Set(),marked:new Set()};
    s.phase=mode==='strict'?'live':mode;
    run.current=s; live(true); say('Loading local models…');
    function fail(e){if(run.current===s){stop();say(e.message);}}
    try{
      const v=video.current, canvas=document.createElement('canvas');
      if(source!=='rtsp'){
        const stream=source==='phone'?externalStream:await navigator.mediaDevices.getUserMedia({
          video:source==='local'?{width:{ideal:960}}:{deviceId:{exact:source}},audio:false});
        if(source!=='phone')s.owned=stream;
        if(run.current!==s){s.owned?.getTracks().forEach(t=>t.stop());return;}
        if(!stream)throw Error('Pair the phone in Mobile Camera first.');
        v.srcObject=stream; await v.play();
        list((await navigator.mediaDevices.enumerateDevices()).filter(d=>d.kind==='videoinput'));
      }
      async function frame(){
        if(run.current!==s)return;
        const t=performance.now(),form=new FormData();
        form.set('phase',s.phase);form.set('sid',s.id);form.set('consent','true');
        if(source!=='rtsp'){
          if(!v.videoWidth||!v.srcObject?.getVideoTracks().some(t=>t.readyState==='live'))throw Error('Camera disconnected');
          canvas.width=Math.min(v.videoWidth,960);canvas.height=Math.round(v.videoHeight*canvas.width/v.videoWidth);
          canvas.getContext('2d').drawImage(v,0,0,canvas.width,canvas.height);
          const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.86));
          form.set('image',blob,'camera.jpg');
        }
        if(run.current!==s)return;
        const result=await request('frame',form,'POST');
        if(run.current!==s)return;
        const elapsed=performance.now()-t;
        if(result.mode!=='walk183')throw Error('Stop the old backend and use Step184 START.cmd');
        if(result.check){
          const c=result.check;
          show(result);
          if(c.phase==='failed')throw Error('Controls failed. Automatic liveness unavailable. Use staff review.');
          if(c.phase==='ready'){s.phase='strict';say('Controls passed. Scanning…');}
          else {
            if(c.phase!==s.phase && !window.confirm('Prepare '+c.phase+' sample now. OK to capture five frames.')){stop();return;}
            s.phase=c.phase;say('Show '+c.phase+' · '+c.count+'/5 '+c.note);
          }
          s.timer=setTimeout(()=>frame().catch(fail),400);
          return;
        }
        for(const f of result.faces){
          const p=person(f.roll);
          if(f.roll&&!p)f.status='Outside class · review';
          if(f.auto && p && mode!=='review'){
            const existing=latest.current.onCheckMarked?.(p.id);
            if(existing){
              f.status=existing.status==='present'?'Already present':'Already marked';
              noteAttendance(p,'duplicate',existing);
            }else f.status='Auto \u00b7 '+mark(p,true);
            continue;
          }
          if(f.status.includes('review')||f.status==='Unknown'){
            if(f.status.startsWith('Held'))continue; // original risk already queued
            const id=[s.id,f.track,f.status,f.roll].join('/');
            if(!s.seen.has(id)&&f.track>=0){
              s.seen.add(id);
              review(old=>[{id,track:f.track,reason:f.status,roll:p?f.roll:null},...old].slice(0,40));
              if(!f.status.startsWith('Staff')&&!f.status.startsWith('Low quality'))
                latest.current.onFlag('Walk-through #'+f.track+' · '+f.status);
            }
          }
        }
        // No images or names in the rolling latency window.
        const n=result.faces.length;
        if(n && result.timing?.recognized){
          if(s.n!==n){s.n=n;s.window=[];}
          else s.window=[...s.window,{...result.timing,roundtrip:Math.round(elapsed)}].slice(-10);
          if(s.window.length){
            const median=k=>{const a=s.window.map(x=>x[k]).sort((a,b)=>a-b);return Math.round((a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2);};
            result.stats={count:s.window.length,det:median('det'),arc:median('arc'),pad:median('pad'),total:median('roundtrip')};
          }
        }else if(!n){s.n=0;}else if(s.n===n){result.stats=s.lastStats;}
        s.lastStats=result.stats;
        show({...result,fps:(1000/Math.max(125,elapsed)).toFixed(1)});
        say(mode==='demo'?'Auto Demo · no liveness':mode==='strict'?'Auto · experimental liveness':result.pad?'Liveness advisory only · verify in person':'Liveness OFF · verify each person in front of you');
        s.timer=setTimeout(()=>frame().catch(fail),Math.max(0,125-elapsed));
      }
      await frame();
    }catch(e){fail(e);}
  }
  async function manage(action,r){
    try{
      let rows;
      if(action==='delete'){
        if(!confirm('Erase only the ArcFace template for '+r+'?'))return;
        rows=await request('rolls/'+encodeURIComponent(r),undefined,'DELETE');
      }else if(action==='add'){
        if(rolls.includes(roll)&&!confirm('Replace ArcFace template for '+roll+'?'))return;
        const form=new FormData();form.set('roll',roll);form.set('consent',String(consent));
        for(const file of files.current.files)form.append('photos',file);
        rows=await request('enroll',form);files.current.value='';
      }else rows=await request('rolls',undefined,'GET');
      refresh(rows);review([]);say('ArcFace vault · '+rows.length+' enrolled');
    }catch(e){say(e.message);}
  }
  return <section className="panel step10-ai">
    <h2>Walk-through <small style={{color:'#e96b19'}}> / 18.4 · Automatic attendance</small></h2>
    <p className="callout">Fictional rolls and consenting adults only. Scores are cosine similarities. Spoof checks can fail. Verify doubtful cases in person.</p>
    <div style={{display:'flex',flexWrap:'wrap',gap:12,alignItems:'center'}}>
      <select aria-label="Attendance mode" disabled={active} value={mode} onChange={e=>enable(e.target.value)}>
        <option value="review">Staff review</option>
        <option value="demo">Auto Demo · no liveness</option>
        <option value="strict">Auto + liveness controls</option>
      </select>
      <select value={source} onChange={e=>{stop();choose(e.target.value);say('Camera changed · press Start');}}>
        <option value="local">Default webcam</option>
        {devices.map((d,i)=><option key={i} value={d.deviceId}>{d.label||'USB '+i}</option>)}
        <option value="phone">Paired Android / iPhone</option><option value="rtsp">IP camera · RTSP</option>
      </select>
      <label><input type="checkbox" checked={consent} onChange={e=>{stop();agree(e.target.checked);if(!e.target.checked)enable('review');review([]);}}/> All adults consent</label>
      <button className="btn primary" disabled={!consent} onClick={active?()=>{stop();say('Stopped');}:()=>start()}>{active?'Stop':'Start'}</button>
    </div>
    {mode==='demo'&&<p className="callout">Demo only. Two fresh matches with movement save to today's shared local list. Photos and video can fool this mode.</p>}
    <p role="status">{status}</p>

    <div
      role="status"
      aria-live="polite"
      style={{
        display:'grid',
        gridTemplateColumns:'repeat(auto-fit,minmax(230px,1fr))',
        gap:10,
        margin:'12px 0'
      }}
    >

      {events.map(e=>{

        const duplicate=e.status==='duplicate';
        const present=e.recordStatus==='present';

        return <div
          key={e.id}
          style={{
            border:'2px solid '+(duplicate?'#d97706':'#16a34a'),
            background:duplicate?'#fffbeb':'#ecfdf5',
            color:duplicate?'#92400e':'#065f46',
            borderRadius:12,
            padding:16
          }}
        >

          <strong style={{fontSize:25,display:'block'}}>
            {duplicate?
              (present?'ALREADY PRESENT':'ALREADY MARKED'):
              (present?'PRESENT':'ATTENDANCE SAVED')}
          </strong>

          <strong style={{fontSize:19,display:'block'}}>
            {e.name}
          </strong>

          <div>
            {e.roll} {e.time?' | '+e.time:''}
          </div>

          <small>
            {duplicate?
              'Existing record: '+e.recordStatus+' | No duplicate saved':
              'Attendance saved successfully'}
          </small>

        </div>
      })}

    </div>
    <div style={{position:'relative',background:'#171e29',borderRadius:16,overflow:'hidden'}}>
      <video muted playsInline ref={video} style={{width:'100%',display:active&&source!=='rtsp'?'block':'none'}}/>
      {data?.preview&&<img alt="IP camera" style={{display:'block',width:'100%'}} src={'data:image/jpeg;base64,'+data.preview}/>}
      {data?.faces.map((f,i)=><div key={i} style={{position:'absolute',left:f.box[0]*100+'%',top:f.box[1]*100+'%',width:f.box[2]*100+'%',height:f.box[3]*100+'%',border:'2px solid #38bdf8'}}>
        <b style={{background:'#191f28',color:'white',fontSize:12}}>#{f.track}</b></div>)}
    </div>
    {data&&!data.check&&<><p>{data.provider} · {data.timing?.recognized?'Recognition':'Tracking only'} · {data.ms} ms processing · ~{data.fps} scans/s · {data.faces.length} faces</p>
      {data.stats&&<p>Median of {data.stats.count}/10 recognition scans · detector {data.timing.size}px · SCRFD {data.stats.det} ms · ArcFace {data.stats.arc} ms · liveness {data.stats.pad} ms · round trip {data.stats.total} ms</p>}
      {data.faces.map((f,i)=><p key={i}>#{f.track} {person(f.roll)?.name||'—'} · {f.status} · cosine {f.score?.toFixed(3)??'—'} · live {f.live?.toFixed(4)??'—'}</p>)}</>}
    <p>Blue outline · tracking only. Check the attendance list for saved records.</p>
    <h3>Staff review ({queue.length})</h3>
    {queue.map(q=><p key={q.id}>#{q.track} · {q.reason} · {person(q.roll)?.name}
      {person(q.roll)&&<button className="btn secondary" onClick={()=>{if(confirm('Independently verified this person in front of you?')){mark(person(q.roll),false);review(a=>a.filter(x=>x.id!==q.id));}}}>Confirm in person</button>}
      <button className="btn secondary" onClick={()=>review(a=>a.filter(x=>x.id!==q.id))}>Dismiss</button></p>)}
    {!active&&props.isAdmin&&<details><summary>Walk rolls · R100 read-only · enrollment for optional MBF only</summary>
      <p>Use 2–5 distinct photos of one consenting adult. Classic templates are managed separately.</p>
      <button className="btn secondary" onClick={()=>manage('list')}>Refresh rolls</button>
      <select value={roll||''} onChange={e=>pick(e.target.value)}>{students.map(s=><option key={s.id} value={s.rollNumber||s.id}>{s.name} · {s.rollNumber||s.id}</option>)}</select>
      <input type="file" multiple accept="image/jpeg,image/png,image/webp" ref={files}/>
      <button disabled={!consent||!roll} className="btn primary" onClick={()=>manage('add')}>Enroll new MBF roll</button>
    </details>}
  </section>;
}
