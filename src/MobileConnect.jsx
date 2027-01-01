/** NEXUS AI Step 16: browser-to-browser mobile camera + QR relay.
 * Roman Urdu: Phone sirf camera / QR text bhejta hai. Laptop ka staff-host
 * attendance validate aur local demo record save karta hai.
 * Requires HTTPS on PHONE (localhost is safe only for same-device testing).
 * Pairing/WebRTC over local Wi-Fi is best effort; no TURN; not production-secure.
 */
import React,{useEffect,useRef,useState} from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import {Camera,QrCode,Smartphone,Link2,RefreshCw,ShieldAlert} from 'lucide-react';
import {unlockSounds,playScanSound,soundsEnabled} from './step15-sounds';

const wsUrl=(room,role,key)=>`${location.protocol==='https:'?'wss':'ws'}://${location.host}/api/mobile/ws/${encodeURIComponent(room)}?role=${role}&key=${encodeURIComponent(key)}`;
const send=(ws,msg)=>{if(ws?.readyState===WebSocket.OPEN)ws.send(JSON.stringify(msg));};
const rtcOptions={iceServers:[]}; // Same-LAN test; STUN/TURN deployment not provided.

export function useMobileHost(onMobileQR){
  const [session,setSession]=useState(null);
  const [status,setStatus]=useState('Not connected');
  const [remoteStream,setRemoteStream]=useState(null);
  const [phoneOnline,setPhoneOnline]=useState(false);
  const socket=useRef(null),peer=useRef(null),candidateQueue=useRef([]);
  const handler=useRef(onMobileQR);
  useEffect(()=>{handler.current=onMobileQR},[onMobileQR]);

  function closePeer(){
    candidateQueue.current=[];
    peer.current?.close();peer.current=null;
    setRemoteStream(null);
  }
  function disconnect(){
    closePeer();
    socket.current?.close();socket.current=null;
    setSession(null);setPhoneOnline(false);setStatus('Not connected');
  }
  useEffect(()=>()=>{socket.current?.close();peer.current?.close()},[]);

  async function signalFromPhone(message){
    if(!message||typeof message!=='object')return;
    if(!peer.current && message.type!=='offer')return;
    if(message.type==='offer'){
      closePeer();
      const pc=new RTCPeerConnection(rtcOptions);peer.current=pc;
      pc.ontrack=event=>{const feed=event.streams?.[0]||new MediaStream([event.track]);setRemoteStream(feed);setStatus('Mobile video connected');};
      pc.onicecandidate=event=>{if(event.candidate)send(socket.current,{type:'signal',data:{type:'candidate',candidate:event.candidate}})};
      pc.onconnectionstatechange=()=>{
        if(['failed','closed','disconnected'].includes(pc.connectionState)){
          setRemoteStream(null);setStatus('Video disconnected. Reopen mobile camera to reconnect.');
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(message));
      for(const candidate of candidateQueue.current.splice(0))await pc.addIceCandidate(candidate).catch(()=>{});
      const answer=await pc.createAnswer();await pc.setLocalDescription(answer);
      send(socket.current,{type:'signal',data:pc.localDescription.toJSON()});
    }else if(message.type==='candidate'){
      if(peer.current?.remoteDescription)await peer.current.addIceCandidate(message.candidate).catch(()=>{});
      else candidateQueue.current.push(message.candidate);
    }
  }
  async function createSession(){
    disconnect();setStatus('Creating secure one-time pairing code...');
    try{
      const response=await fetch('/api/mobile/session',{method:'POST'});
      if(!response.ok)throw Error(`Pairing server HTTP ${response.status}`);
      const next=await response.json();
      const ws=new WebSocket(wsUrl(next.room,'host',next.host_key));
      socket.current=ws;setSession(next);
      ws.onopen=()=>setStatus('Pairing code ready. Open the HTTPS QR link on phone.');
      ws.onclose=()=>{if(socket.current===ws){setStatus('Pairing disconnected');setPhoneOnline(false);closePeer();}};
      ws.onerror=()=>setStatus('Pairing server WebSocket failed. Check backend / Vite proxy.');
      ws.onmessage=async event=>{
        let message;try{message=JSON.parse(event.data)}catch{return;}
        if(message.type==='peer-joined'&&message.role==='phone'){setPhoneOnline(true);setStatus('Phone paired. Start its Face or QR camera.');}
        if(message.type==='peer-left'&&message.role==='phone'){setPhoneOnline(false);closePeer();setStatus('Phone disconnected');}
        if(message.type==='signal')try{await signalFromPhone(message.data)}catch(error){setStatus('Video negotiation failed: '+error.message);}
        if(message.type==='qr'){
          let result;try{result=await handler.current?.(message.code)||{status:'invalid'};}catch{result={status:'invalid'};}
          send(ws,{type:'qr-result',status:result.status,name:result.name||'',method:result.method||''});
        }
      };
    }catch(error){setStatus('Could not create pairing: '+error.message);}
  }
  return {session,status,phoneOnline,remoteStream,createSession,disconnect};
}

export function MobileConnectPanel({mobileHost}){
  const [base,setBase]=useState(()=>location.protocol==='https:'?location.origin:'');
  const [qr,setQR]=useState('');
  const [pairURL,setPairURL]=useState('');
  const {session,status,phoneOnline,remoteStream,createSession,disconnect}=mobileHost;
  useEffect(()=>{
    if(!session){setQR('');setPairURL('');return;}
    let valid=true;
    try{
      const url=new URL(base.trim());
      if(url.protocol!=='https:' && !['localhost','127.0.0.1'].includes(url.hostname))throw Error('HTTPS is required for phone camera');
      url.pathname='/';url.search='';url.hash='';
      url.searchParams.set('mobile-room',session.room);url.searchParams.set('mobile-key',session.phone_key);
      const target=url.toString();setPairURL(target);
      QRCode.toDataURL(target,{width:240,margin:2}).then(value=>{if(valid)setQR(value)}).catch(()=>setQR(''));
    }catch{setPairURL('');setQR('');}
    return()=>{valid=false};
  },[session,base]);
  return <section className="panel step16-panel">
    <h2><Smartphone size={21}/> Step 16 — Connect Android / iPhone</h2>
    <p className="callout"><strong>Adult-volunteer local demo only.</strong> Phone sends its live video and demo QR text to this laptop. The laptop alone saves attendance. No separate phone app needed. CCTV: <strong>Optional — Not Connected</strong>.</p>
    <label className="step10-label">Trusted HTTPS address that your phone can open (not localhost on phone)
      <input className="full-input" type="url" value={base} placeholder="https://your-secure-demo.example" onChange={event=>setBase(event.target.value)} />
    </label>
    <p className="muted small">Same Wi-Fi required for direct WebRTC video. Phone camera permissions require trusted HTTPS; an http://192.168.x.x address will not work. For a same-computer test, localhost is supported. A temporary tunnel can provide HTTPS, but never expose real student data or face templates through this demo.</p>
    <div className="button-row"><button className="btn" type="button" onClick={()=>{unlockSounds();createSession()}}><Link2 size={16}/> Generate Phone Pairing QR</button><button className="btn secondary" type="button" onClick={disconnect}>Disconnect / Expire Session</button></div>
    <p role="status" className="muted small">Connection: {status} · Phone: {phoneOnline?'paired':'not paired'} · Stream: {remoteStream?'live':'not yet'}</p>
    {session&&<div className="step16-pair">
      {qr?<div className="step16-qr"><img src={qr} alt="One-time mobile pairing QR code"/><small>QR expires after five minutes for new connections.</small></div>:<p className="callout">Enter a trusted HTTPS URL above to generate the phone connection QR. HTTP Wi-Fi URLs cannot use mobile browser cameras.</p>}
      <div><strong>Phone instructions</strong><p>1. Phone aur laptop same Wi-Fi par rakho. Phone par QR scan karke HTTPS page kholo.</p><p>2. Tap <b>Start Face Camera</b> or <b>Start QR Scanner</b> and allow camera.</p><p>3. Laptop par <b>Live Face Attendance</b> mein Mobile Camera source select karo, then demo consent + Start Full Auto.</p><p>4. QR phone scanner sends only scanned demo text to laptop; Undo/Reset attendance controls are on laptop.</p>{pairURL&&<div className="step16-url"><small>HTTPS pairing link (do not share):</small><code>{pairURL}</code></div>}</div>
    </div>}
    {remoteStream&&<p className="muted"><Camera size={16}/> Mobile video is connected. Open Live Face Attendance and choose <b>Mobile camera</b> to process the stream.</p>}
  </section>;
}

export function MobileSender({room,pairKey}){
  const [status,setStatus]=useState('Connecting to laptop...');
  const [mode,setMode]=useState('face');
  const [connected,setConnected]=useState(false);
  const [active,setActive]=useState(false);
  const [result,setResult]=useState('');
  const [facing,setFacing]=useState('environment');
  const [sound,setSound]=useState(soundsEnabled);
  const video=useRef(null),stream=useRef(null),socket=useRef(null),pc=useRef(null),scanLoop=useRef(null);
  const previous=useRef({code:'',at:0});
  const canvas=useRef(null);
  const started=useRef(false);
  const soundLatest=useRef(sound);
  const qrLastFrame=useRef(0);
  const pendingIce=useRef([]);
  useEffect(()=>{soundLatest.current=sound},[sound]);
  function stopVideo(){
    if(scanLoop.current)cancelAnimationFrame(scanLoop.current);
    scanLoop.current=null;
    stream.current?.getTracks().forEach(track=>track.stop());stream.current=null;
    pc.current?.close();pc.current=null;pendingIce.current=[];
    if(video.current){video.current.pause();video.current.srcObject=null}
    started.current=false;setActive(false);
  }
  useEffect(()=>{
    if(!room||!pairKey){setStatus('Missing phone pairing code. Scan a fresh QR from the laptop.');return;}
    // StrictMode mounts effects twice in development. Debounce the first socket.
    let cancelled=false;
    const setup=setTimeout(()=>{if(cancelled)return;
    const ws=new WebSocket(wsUrl(room,'phone',pairKey));socket.current=ws;
    ws.onopen=()=>{if(socket.current===ws)setStatus('Waiting for staff laptop...')};
    ws.onclose=()=>{if(socket.current!==ws)return;setConnected(false);setStatus('Disconnected. Ask laptop to generate a fresh QR.');};
    ws.onerror=()=>{if(socket.current===ws)setStatus('Cannot reach pairing server. Check HTTPS link, laptop backend and Wi-Fi.')};
    ws.onmessage=async event=>{
      if(socket.current!==ws)return;
      let message;try{message=JSON.parse(event.data)}catch{return;}
      if(message.type==='peer-joined'&&message.role==='host'){setConnected(true);setStatus('Connected to laptop. Choose Face or QR.');}
      if(message.type==='peer-left'){setConnected(false);stopVideo();setStatus('Laptop disconnected.');}
      if(message.type==='qr-result'){
        const label=message.status==='saved'?`PRESENT: ${message.name||'Demo student'}`:message.status==='duplicate'?`Already Present via ${message.method||'other scanner'}`: 'Not marked — invalid or unauthorized QR';
        setResult(label);
        if(message.status==='saved')playScanSound('qr-success',soundLatest.current);
      }
      if(message.type==='signal' && pc.current){
        try{
          const data=message.data;
          if(data.type==='answer'){
            await pc.current.setRemoteDescription(new RTCSessionDescription(data));
            for(const candidate of pendingIce.current.splice(0))await pc.current.addIceCandidate(candidate).catch(()=>{});
          }
          if(data.type==='candidate'&&data.candidate){
            if(pc.current.remoteDescription)await pc.current.addIceCandidate(data.candidate);
            else pendingIce.current.push(data.candidate);
          }
        }catch(error){setStatus('Video signaling issue: '+error.message)}
      }
    };
    },40);
    return()=>{cancelled=true;clearTimeout(setup);socket.current?.close();socket.current=null;stopVideo()};
  },[room,pairKey]);

  async function begin(nextMode=mode,nextFacing=facing){
    unlockSounds();
    if(!connected){setStatus('Laptop must be paired first.');return;}
    if(!window.isSecureContext || !navigator.mediaDevices?.getUserMedia){setStatus('Phone camera requires a trusted HTTPS page, not ordinary HTTP Wi-Fi.');return;}
    stopVideo();setMode(nextMode);setFacing(nextFacing);setResult('');
    try{
      const feed=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:nextFacing},width:{ideal:720},height:{ideal:540},frameRate:{ideal:20,max:24}},audio:false});
      stream.current=feed;
      if(video.current){video.current.srcObject=feed;await video.current.play()}
      started.current=true;setActive(true);
      const peer=new RTCPeerConnection(rtcOptions);pc.current=peer;
      peer.onicecandidate=event=>{if(event.candidate)send(socket.current,{type:'signal',data:{type:'candidate',candidate:event.candidate}})};
      peer.onconnectionstatechange=()=>{if(peer.connectionState==='failed')setStatus('WebRTC could not connect. Verify both devices are on the same Wi-Fi.');};
      for(const track of feed.getTracks())peer.addTrack(track,feed);
      const offer=await peer.createOffer();await peer.setLocalDescription(offer);
      send(socket.current,{type:'signal',data:peer.localDescription.toJSON()});
      setStatus(nextMode==='qr'?'QR scanner active — point at a local or cloud demo QR':'Face video streaming — laptop runs recognition');
    }catch(error){stopVideo();setStatus('Camera could not start: '+(error.message||'permission unavailable'))}
  }
  useEffect(()=>{
    if(!active||mode!=='qr')return;
    let alive=true;
    const scan=(now)=>{
      const feed=video.current, target=canvas.current;
      if(!alive)return;
      if(now-qrLastFrame.current>180 && feed?.readyState>=2 && feed.videoWidth>0 && target){
        qrLastFrame.current=now;
        const scale=Math.min(1,640/feed.videoWidth);
        target.width=Math.round(feed.videoWidth*scale);target.height=Math.max(1,Math.round(feed.videoHeight*scale));
        const context=target.getContext('2d',{willReadFrequently:true});
        context.drawImage(feed,0,0,target.width,target.height);
        const pixels=context.getImageData(0,0,target.width,target.height);
        const code=jsQR(pixels.data,pixels.width,pixels.height,{inversionAttempts:'attemptBoth'})?.data?.trim();
        if(code && (code!==previous.current.code || (!code.startsWith('NEXUS-CLOUD-DEMO:')&&now-previous.current.at>3500))){
          previous.current={code,at:now};setResult('Checking QR on laptop...');send(socket.current,{type:'qr',code});
        }
      }
      scanLoop.current=requestAnimationFrame(scan);
    };
    scanLoop.current=requestAnimationFrame(scan);
    return()=>{alive=false;if(scanLoop.current)cancelAnimationFrame(scanLoop.current)};
  },[active,mode]);
  return <div className="step16-mobile-shell">
    <header><h1>NEXUS AI · Phone Camera</h1><p>Step 16 — paired adult-volunteer demo · no official school attendance</p></header>
    <p role="status" className="callout">{status}</p>
    <div className="step16-mobile-actions">
      <button className="btn" disabled={!connected} onClick={()=>begin('face',facing)}><Camera size={16}/> Start Face Camera</button>
      <button className="btn secondary" disabled={!connected} onClick={()=>begin('qr','environment')}><QrCode size={16}/> Start QR Scanner</button>
      <button className="mini-btn" disabled={!active} onClick={()=>begin(mode,facing==='user'?'environment':'user')}><RefreshCw size={14}/> Switch front/back</button>
      <button className="mini-btn" onClick={()=>{stopVideo();setStatus('Camera stopped')}}>Stop</button>
    </div>
    <video ref={video} autoPlay muted playsInline className="step16-mobile-video" />
    <canvas ref={canvas} style={{display:'none'}}/>
    <p>Mode: <strong>{mode==='face'?'Face video to laptop':'QR scan to laptop'}</strong> · Camera: {facing==='user'?'Front':'Back'}</p>
    <p role="status"><strong>{result}</strong></p>
    <label className="step10-consent"><input type="checkbox" checked={sound} onChange={e=>{setSound(e.target.checked);if(e.target.checked)unlockSounds()}}/> Professional QR success beep</label>
    <p className="muted small"><ShieldAlert size={15}/> Do not scan real student IDs or use real faces. For Face attendance, staff must enable the adult-consent demo on the laptop. HTTPS and browser permission are required. One phone at a time.</p>
  </div>;
}
