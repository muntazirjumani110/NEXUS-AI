// Supabase recovery with PKCE: only a short-lived random verifier and
// salted email digest are stored to support confirmation in another tab of
// the same browser. Passwords, access tokens and refresh tokens stay out of storage.
import {cloudRequest,closeCloudSession} from './cloud-api.js';
const KEY='nexus.cloud.recovery.v1',TTL=30*60*1000;
const AUTH_KEYS=['code','flow','sb_flow_id','error','error_code','error_description','access_token','refresh_token','token_type','expires_in','expires_at','type'];
function b64url(bytes){return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');}
async function digest(value){
 return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))));
}
const emailDigest=(verifier,email)=>digest(verifier+':'+email.trim().toLowerCase());
function readPending(storage){
 try{const p=JSON.parse(storage.getItem(KEY)||'null');
  return p&&/^[a-f0-9]{64}$/.test(p.verifier)&&typeof p.emailDigest==='string'&&Number.isFinite(p.expiresAt)&&p.expiresAt>Date.now()?p:null;
 }catch{return null;}
}
export async function requestRecovery(email,redirect,storage=localStorage,request=cloudRequest){
 if(!email||!email.includes('@'))throw Error('Enter your email address.');
 const verifier=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const p={verifier,emailDigest:await emailDigest(verifier,email),expiresAt:Date.now()+TTL};
 try{storage.setItem(KEY,JSON.stringify(p));}catch{throw Error('Allow browser storage for this one-time reset.');}
 try{
  const r=await request('/auth/v1/recover?redirect_to='+encodeURIComponent(redirect),{
   method:'POST',body:{email,code_challenge:await digest(verifier),code_challenge_method:'s256'}
  });
  if(!r.ok){
   if(r.status===429)throw Error('Too many requests. Please wait before retrying.');
   throw Error('Password reset request failed. Check the email or contact Admin.');
  }
  return 'If your account is eligible, a reset email will arrive. Open the newest link in this same browser within 30 minutes. Check Spam if needed.';
 }catch(e){if(readPending(storage)?.verifier===verifier)storage.removeItem(KEY);throw e;}
}
export function takeRecoveryCallback(location,history){
 const url=new URL(location.href);
 if(url.searchParams.get('mode')!=='cloud'||url.searchParams.get('flow')!=='recovery')return null;
 const hash=new URLSearchParams(url.hash.slice(1));
 const code=url.searchParams.get('code');
 const failed=url.searchParams.has('error')||url.searchParams.has('error_code')||hash.has('error')||hash.has('error_code');
 for(const k of AUTH_KEYS)url.searchParams.delete(k);
 url.hash='';
 history.replaceState(history.state,'',url.pathname+url.search);
 return {code:failed?null:code};
}
export async function exchangeRecovery(callback,storage=localStorage,request=cloudRequest){
 const p=readPending(storage);
 // Consume exactly once even when exchange fails.
 storage.removeItem(KEY);
 if(!callback?.code||!p)throw Error('Reset link invalid, expired, or opened in a different browser. Request a new link.');
 const r=await request('/auth/v1/token?grant_type=pkce',{method:'POST',body:{auth_code:callback.code,code_verifier:p.verifier}});
 if(!r.ok)throw Error('Reset link is invalid or expired. Request a new one.');
 const token=r.data?.access_token,user=r.data?.user,seconds=Number(r.data?.expires_in);
 const session={token,userId:user?.id,expiresAt:Date.now()+Math.min(seconds,600)*1000};
 if(!token||!user?.id||!user?.email||!Number.isFinite(seconds)||seconds<=0||
    await emailDigest(p.verifier,user.email)!==p.emailDigest){
  if(token)await closeCloudSession({token},request);
  throw Error('Reset account could not be verified. Request a new link.');
 }
 return session;
}
export async function finishRecovery(s,password,request=cloudRequest){
 if(!s?.token||Date.now()>=s.expiresAt)throw Error('Reset session expired. Request a new link.');
 if(typeof password!=='string'||password.length<8)throw Error('Use at least 8 password characters.');
 const r=await request('/auth/v1/user',{token:s.token,method:'PUT',body:{password}});
 if(!r.ok){
  if(r.status===401||r.status===403)throw Error('Reset session is no longer valid. Request a new link.');
  throw Error('Password could not be changed. Choose a strong, different password or request a new link.');
 }
 // Password changed. Revoke refresh sessions globally if possible.
 let revoked=false;
 try{revoked=(await request('/auth/v1/logout?scope=global',{method:'POST',token:s.token})).ok;}catch{}
 return revoked?'Password updated. Sign in with your new password.':'Password updated. Sign in again. Other session revocation could not be confirmed.';
}
