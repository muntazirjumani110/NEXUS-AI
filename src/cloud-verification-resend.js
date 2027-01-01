// Existing signup verification only. No account creation, password, role or secret.
import {cloudRequest} from './cloud-api.js';
export const RESEND_WAIT_SECONDS=60;
const STAGING_REDIRECT='https://step253-registration-preview.nexus-ai-smart-classroom.pages.dev/?mode=cloud';
export async function resendSignupVerification(email,request=cloudRequest){
 if(import.meta.env.VITE_NEXUS_CLOUD_URL!=='https://iqmvemekkdwrelruiidx.supabase.co')throw Error('Open the staging online login.');
 const address=String(email||'').trim();
 if(address.length>254||!/^\S+@\S+\.\S+$/.test(address))throw Error('Enter a valid email address.');
 const r=await request('/auth/v1/resend?redirect_to='+encodeURIComponent(STAGING_REDIRECT),{method:'POST',body:{type:'signup',email:address}});
 if(r.status===429)throw Error('Too many requests. Wait before requesting another confirmation email.');
 if(r.status>=500)throw Error('Email service unavailable. Wait and try later or contact Admin.');
 // Do not reveal whether an account exists; do not sign in from this response.
 return 'If the address has an unconfirmed account, a new verification email will arrive. Open only the newest link. If you already verified, sign in instead. Check Spam and All Mail.';
}
