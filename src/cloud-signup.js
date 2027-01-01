// Cloud student sign-up: no client-selected role, no auto-login, no stored credentials.
import {cloudRequest,closeCloudSession} from './cloud-api.js';

export async function requestStudentSignup(email,password,redirectTo,request=cloudRequest){
 if(!email||typeof password!=='string'||password.length<8)throw Error('Enter a valid email and at least 8 password characters.');
 const r=await request('/auth/v1/signup?redirect_to='+encodeURIComponent(redirectTo),{
  method:'POST',body:{email,password}
 });
 if(!r.ok){
  if(r.status===429)throw Error('Too many requests. Wait before trying again.');
  if(r.status>=500)throw Error('Email service unavailable. Contact Admin; do not repeatedly submit.');
  throw Error('Sign-up could not be completed. Check your email and password, or sign in if already registered.');
 }
 if(r.data?.access_token){
  // A token at sign-up usually means email confirmation is disabled.
  // Do not open the application or dashboard from this response.
  await closeCloudSession({token:r.data.access_token},request);
  throw Error('Email verification configuration is unsafe. Contact Admin.');
 }
 if(!r.data?.id&&!r.data?.user?.id)throw Error('Sign-up outcome unknown. Check email before retrying.');
 // Generic response avoids disclosing whether an address already exists.
 return 'If your account is eligible, a confirmation email will arrive. Open the link on this computer, then sign in to apply. Also check Spam.';
}

// Consume only the cloud verification callback; never persist tokens or use
// a URL token to open the portal. Password login remains a separate step.
export function consumeCloudConfirmation(location,history){
 const url=new URL(location.href);
 if(url.searchParams.get('mode')!=='cloud')return null;
 const fragment=new URLSearchParams(url.hash.slice(1));
 const authKeys=['access_token','refresh_token','token_type','expires_in','expires_at','type','error','error_code','error_description','code'];
 const found=authKeys.some(k=>fragment.has(k)||url.searchParams.has(k));
 if(!found)return null;
 const failed=fragment.has('error')||fragment.has('error_code')||url.searchParams.has('error')||url.searchParams.has('error_code');
 const token=fragment.get('access_token');
 const type=fragment.get('type')||url.searchParams.get('type');
 for(const k of authKeys)url.searchParams.delete(k);
 url.hash='';
 history.replaceState(history.state,'',url.pathname+url.search);
 if(token)void closeCloudSession({token});
 return failed
  ? {error:true,message:'Email confirmation link could not be completed. It may have expired. Contact Admin or try signing in if already verified.'}
  : {error:false,message:type==='signup'?'Email confirmation returned. Sign in with your email and password to continue.':'Authentication link returned. Sign in with your email and password to continue.'};
}
