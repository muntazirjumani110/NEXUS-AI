// Supabase Edge Function. Deploy with JWT verification OFF, as publishable-key
// projects may use asymmetric Auth JWTs. This handler verifies every bearer token
// using Supabase Auth getUser(), and checks the admin profile BEFORE any write.
import {createClient} from 'npm:@supabase/supabase-js@2';
const url=Deno.env.get('SUPABASE_URL')!;
const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const publishable=Deno.env.get('SUPABASE_ANON_KEY')!;
const svc=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Vary':'Origin'};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json','Cache-Control':'no-store'}});
Deno.serve(async request=>{
 if(request.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(request.method!=='POST')return reply(405,{error:'Method not allowed'});
 const bearer=request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!bearer)return reply(401,{error:'Authentication required'});
 const {data:account,error:authError}=await svc.auth.getUser(bearer);
 if(authError||!account.user||!account.user.email_confirmed_at)return reply(401,{error:'Verified Admin sign-in required'});
 const {data:admin,error:profileError}=await svc.from('nexus_profiles').select('id').eq('auth_user_id',account.user.id).eq('role','admin').eq('status','active').maybeSingle();
 if(profileError||!admin)return reply(403,{error:'Active Admin only'});
 let p:Record<string,unknown>;
 try{p=await request.json();if(!p||typeof p!=='object'||Array.isArray(p))throw Error();}catch{return reply(400,{error:'Invalid request body'});}
 const str=(k:string)=>typeof p[k]==='string'?(p[k] as string).trim():'';
 const name=str('name'),username=str('username'),email=str('email').toLowerCase(),password=str('password'),gender=str('gender'),dob=str('dob'),classCode=str('classCode'),parentName=str('parentName'),parentPhone=str('parentPhone'),parentEmail=str('parentEmail');
 if(name.length<3||name.length>90||!/^[A-Za-z0-9_.-]{3,40}$/.test(username)||email.length>254||!/^\S+@\S+\.\S+$/.test(email)||password.length<8||password.length>128||!['Male','Female','Other','Prefer not to say'].includes(gender)||!/^\d{4}-\d{2}-\d{2}$/.test(dob)||!/^[0-9]{1,2}-[A-Z]$/.test(classCode)||parentName.length<3||parentName.length>90||!/^\+[1-9][0-9]{7,14}$/.test(parentPhone)||parentEmail.length>254||(parentEmail&&!/^\S+@\S+\.\S+$/.test(parentEmail)))return reply(400,{error:'Check required student and parent details'});
 const now=new Date().toISOString().slice(0,10);if(dob>now||dob<'1900-01-01')return reply(400,{error:'Invalid date of birth'});
 // Auth admin creates a verified student. The dashboard continues to use email login.
 const {data:created,error:creationError}=await svc.auth.admin.createUser({email,password,email_confirm:true});
 if(creationError||!created.user)return reply(409,{error:'Account could not be created. Email may already exist.'});
 const id=created.user.id;
 const {data:record,error:dbError}=await svc.rpc('nexus_admin_create_student_record',{
   p_actor_auth_id:account.user.id,p_auth_user_id:id,p_name:name,p_class_code:classCode,p_username:username,
   p_gender:gender,p_dob:dob,p_parent_name:parentName,p_parent_phone:parentPhone,p_parent_email:parentEmail||null
 });
 if(dbError||record?.status!=='active'){
  // Compensation: avoid leaving an orphan login when DB transaction fails.
  const {error:deleteError}=await svc.auth.admin.deleteUser(id);
  return reply(409,{error:deleteError?'Account created but profile creation failed. Contact Admin; do not retry automatically.':'Student profile could not be created. Check username and class, then retry.'});
 }
 return reply(201,record);
});
