import React,{useEffect,useRef,useState} from 'react';
import {cloudRequest} from './cloud-api.js';

// Normalize the selected image to an actual small JPEG; do not retain EXIF or original file.
export async function prepareCardPhoto(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8*1024*1024)throw Error('Choose a JPG, PNG or WEBP image under 8 MB.');
 const url=URL.createObjectURL(file);
 try{
  const img=new Image();img.src=url;await img.decode();
  if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth*img.naturalHeight>40000000)throw Error('Photo is too large. Choose a smaller image.');
  const scale=Math.min(1,640/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Photo processing unavailable.');
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  for(const quality of [0.86,0.72,0.55,0.4]){
   const photo=canvas.toDataURL('image/jpeg',quality);
   if(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)&&photo.length<=409623)return photo;
  }
  throw Error('Cannot compress this photo. Choose a smaller image.');
 }catch(e){throw Error(e.message||'Invalid photo file.');}
 finally{URL.revokeObjectURL(url);}
}
async function rpc(session,name,body){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 const res=await cloudRequest('/rest/v1/rpc/'+name,{token:session.token,method:'POST',body});
 if(!res.ok)throw Error('Private ID photo unavailable (HTTP '+res.status+'). Refresh or contact Admin.');
 return res.data;
}
export async function getCardPhoto(session,studentId=null){
 const res=await rpc(session,'nexus_get_card_photo',{p_student_id:studentId});
 if(res?.photo===null)return null;
 if(typeof res?.photo!=='string'||res.photo.length>409623||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(res.photo))throw Error('Invalid ID photo response.');
 return res.photo;
}
export async function saveOwnCardPhoto(session,photo){
 const res=await rpc(session,'nexus_save_own_card_photo',{p_photo:photo});
 if(res?.status!=='saved')throw Error('Photo save unverified. Refresh before retrying.');
}
export function CardPhotoPreview({session,studentId}){
 const [state,setState]=useState({status:'idle',photo:null});const life=useRef(0);
 useEffect(()=>{setState({status:'idle',photo:null});return()=>{life.current++;};},[session,studentId]);
 async function load(){
  const n=++life.current;setState({status:'loading',photo:null});
  try{const photo=await getCardPhoto(session,studentId);if(life.current===n)setState({status:'ready',photo});}
  catch(e){if(life.current===n)setState({status:'error',photo:null,error:e.message});}
 }
 return <div style={{margin:'8px 0'}}>
  {state.photo?<><img src={state.photo} alt="Application ID photo" style={{maxWidth:100,maxHeight:120,objectFit:'cover',borderRadius:6}}/><button className="mini-btn" type="button" onClick={()=>setState({status:'idle',photo:null})}>Hide photo</button></>:<>
   <button type="button" className="mini-btn" disabled={state.status==='loading'} onClick={load}>{state.status==='loading'?'Loading…':'View application photo'}</button>
   {state.status==='ready'&&<p className="muted small">No photo saved.</p>}{state.status==='error'&&<p role="alert">{state.error}</p>}
  </>}
 </div>;
}
