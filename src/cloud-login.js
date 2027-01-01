// NEXUS AI Step 22.4: separate, local-only cloud authentication smoke test.
// No localStorage/sessionStorage access; no existing app data or role changes.
import React, {useState, useRef} from 'react';
import {createRoot} from 'react-dom/client';
const h=React.createElement;
const PROFILE='id,auth_user_id,name,role,status,class_id,roll_number';
const PROFILE_PATH='/rest/v1/nexus_profiles?select='+PROFILE+'&limit=2';

// Only hosted Supabase project URLs and browser-safe publishable keys.
export function validateConfig(url,key) {
  const base=url.trim().replace(/\/$/,'');
  if(!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(base))
    throw Error('Use the HTTPS Project URL from your NEXUS-AI Supabase dashboard.');
  const publishable=key.trim();
  if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishable))
    throw Error('Use the sb_publishable_ key only. Never enter a secret or service_role key.');
  return {base,key:publishable};
}
export async function request(config,path,{token,method='GET',body}={}) {
  const headers={apikey:config.key,Accept:'application/json'};
  if(token)headers.Authorization='Bearer '+token;
  if(body!==undefined)headers['Content-Type']='application/json';
  const response=await fetch(config.base+path,{
    method,headers,body:body===undefined?undefined:JSON.stringify(body),
    redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    signal:AbortSignal.timeout(20000)
  });
  // Never render raw errors or auth responses: they may contain sensitive fields.
  let data=null;
  try{data=await response.json()}catch{}
  return {status:response.status,ok:response.ok,data};
}
export async function verifyLogin(config,email,password,requestFn=request) {
  const anonymous=await requestFn(config,PROFILE_PATH);
  if(![401,403].includes(anonymous.status)&&!(anonymous.ok&&Array.isArray(anonymous.data)&&anonymous.data.length===0))
    throw Error('Anonymous profile isolation check failed (HTTP '+anonymous.status+'). Stop and review RLS.');
  const auth=await requestFn(config,'/auth/v1/token?grant_type=password',{method:'POST',body:{email,password}});
  if(!auth.ok)throw Error('Sign-in failed (HTTP '+auth.status+'). Check your Supabase user, password and email confirmation.');
  const token=auth.data?.access_token;
  const userId=auth.data?.user?.id;
  if(!token||!userId)throw Error('Unexpected authentication response.');
  try {
    const profiles=await requestFn(config,PROFILE_PATH,{token});
    if(!profiles.ok)throw Error('Profile access failed (HTTP '+profiles.status+'). Check Step 22.3.');
    if(!Array.isArray(profiles.data)||profiles.data.length!==1||profiles.data[0].auth_user_id!==userId||profiles.data[0].status!=='active')
      throw Error('Expected exactly one active profile linked to this account. Review Step 22.2 and 22.3.');
    return {token,profile:profiles.data[0]};
  }catch(err){
    try{await requestFn(config,'/auth/v1/logout?scope=local',{method:'POST',token})}catch{}
    throw err;
  }
}
function CloudLogin(){
  const [url,setUrl]=useState('');
  const [key,setKey]=useState('');
  const [email,setEmail]=useState('');
  const [password,setPassword]=useState('');
  const [busy,setBusy]=useState(false);
  const [profile,setProfile]=useState(null);
  const [message,setMessage]=useState('');
  const [good,setGood]=useState(false);
  const session=useRef(null);
  async function login(e){
    e.preventDefault();
    if(busy||session.current)return;
    setBusy(true);setMessage('');setGood(false);
    try{
      const cfg=validateConfig(url,key);
      const result=await verifyLogin(cfg,email.trim(),password);
      session.current={config:cfg,token:result.token};
      setProfile(result.profile);setGood(true);setMessage('Cloud sign-in and own-profile access verified. Anonymous profile access blocked.');
    }catch(err){setMessage(err instanceof Error&&err.name==='Error'?err.message:'Request failed. Check the network and project settings.')}
    finally{setPassword('');setBusy(false)}
  }
  async function logout(){
    if(busy)return;
    setBusy(true);
    const old=session.current;
    session.current=null;setProfile(null);setPassword('');setGood(false);
    try{
      const response=await request(old.config,'/auth/v1/logout?scope=local',{method:'POST',token:old.token});
      if(!response.ok)throw Error();
      setMessage('Signed out of this cloud test session.');
    }catch{setMessage('Local test session cleared. Server sign-out could not be confirmed.')}
    finally{setBusy(false)}
  }
  const field=(title,value,setter,attrs)=>h('label',null,title,h('input',{...attrs,value,onChange:e=>setter(e.target.value),disabled:busy,required:true}));
  return h('main',null,h('div',{className:'panel'},
    h('header',null,h('b',null,'NEXUS ',h('span',null,'AI')),h('p',null,'SMART CLASSROOM')),
    h('div',{className:'body'},
      h('h1',null,profile?'Cloud account connected':'Cloud login test'),
      h('p',null,'Step 22.4 — separate read-only test. The existing local demo is unchanged.'),
      profile?h(React.Fragment,null,
        h('div',{className:'details'},h('p',null,'Name: ',profile.name),h('p',null,'Role: ',profile.role.toUpperCase()),h('p',null,'Status: ',profile.status)),
        h('button',{onClick:logout,disabled:busy},'Sign out')):
        h('form',{onSubmit:login,autoComplete:'off'},
          field('Supabase Project URL',url,setUrl,{type:'url',placeholder:'https://your-project.supabase.co',autoComplete:'off'}),
          field('Publishable key',key,setKey,{placeholder:'sb_publishable_...',autoComplete:'off',spellCheck:false}),
          field('Admin email',email,setEmail,{type:'email',autoComplete:'off'}),
          field('Admin account password',password,setPassword,{type:'password',autoComplete:'off'}),
          h('button',{type:'submit',disabled:busy},busy?'Connecting…':'Sign in and verify')),
      message&&h('div',{className:'msg'+(good?' good':''),role:'status'},message),
      h('p',{style:{marginTop:18,marginBottom:0}},h('a',{href:'/'},'Return to local demo'))
    )),h('footer',null,'Muntazir Jumani & Mehdi Channa • Test mode only'));
}
// Do not expose the test form on production or mobile/tunnel origins.
if(typeof document!=='undefined'){
  const root=createRoot(document.getElementById('cloud-root'));
  if(import.meta.env.DEV&&['localhost','127.0.0.1'].includes(location.hostname))
    root.render(h(CloudLogin));
  else root.render(h('main',null,'Cloud login test is available only on local Vite development.'));
}
