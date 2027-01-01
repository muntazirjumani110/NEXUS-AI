// NEXUS AI: all online exam authorization, deadlines and grading live in Supabase.
import {cloudRequest} from './cloud-api.js';
async function rpc(s,name,body={},request=cloudRequest){
 if(!s||Date.now()>=s.expiresAt)throw Error('Session expired. Sign in again.');
 const r=await request('/rest/v1/rpc/'+name,{token:s.token,method:'POST',body});
 if(!r.ok)throw Error('Exam request rejected (HTTP '+r.status+'). Check access, class and exam status, then refresh.');
 return r.data;
}
function rows(x){if(!Array.isArray(x))throw Error('Exam list unavailable.');return x;}
function state(x,allowed){if(!allowed.includes(x?.status))throw Error('Unexpected exam response. Refresh before retrying.');return x;}
export async function staffExams(s){return rows(await rpc(s,'nexus_staff_exam_list'));}
export async function examClasses(s){return rows(await rpc(s,'nexus_registration_classes'));}
export async function staffDetail(s,id){return state(await rpc(s,'nexus_staff_exam_detail',{p_exam_id:id}),['draft','published','archived']);}
export async function saveDraft(s,d){
 const questions=validateQuestions(d.questions);
 if(!d.title.trim()||d.title.trim().length>300||!d.class_code||!Number.isInteger(+d.duration_minutes)||+d.duration_minutes<1||+d.duration_minutes>180||!Number.isInteger(+d.passing_percentage)||d.passing_percentage===''||+d.passing_percentage<0||+d.passing_percentage>100)throw Error('Enter valid title, class, duration and passing marks.');
 return state(await rpc(s,'nexus_staff_save_exam',{p_exam_id:d.exam_id||null,p_class_code:d.class_code,p_title:d.title.trim(),p_duration_minutes:+d.duration_minutes,p_passing_percentage:+d.passing_percentage,p_questions:questions}),['draft']);
}
export async function transitionExam(s,id,status){
 if(!['published','archived'].includes(status))throw Error('Invalid exam status.');
 return state(await rpc(s,'nexus_staff_exam_transition',{p_exam_id:id,p_status:status}),[status]);
}
export async function studentExams(s){return rows(await rpc(s,'nexus_student_exam_list'));}
export async function startExam(s,id){
 const a=state(await rpc(s,'nexus_student_start_exam',{p_exam_id:id}),['in_progress','completed','expired']);
 if(a.status!=='completed'&&(!a.attempt_id||!Number.isFinite(Date.parse(a.deadline_at))||!Number.isFinite(Date.parse(a.server_now))))throw Error('Invalid exam deadline.');
 if(a.status==='in_progress'&&(!Array.isArray(a.questions)||!a.questions.length||!a.questions.every(q=>q.question_id&&typeof q.question_text==='string'&&Array.isArray(q.options)&&q.options.length===4&&q.options.every(o=>typeof o==='string')&&(q.selected_option===null||(Number.isInteger(q.selected_option)&&q.selected_option>=0&&q.selected_option<=3))&&!Object.hasOwn(q,'correct_option'))))throw Error('Invalid question response.');
 return a;
}
export async function saveAnswer(s,attempt,question,selected){
 if(selected!==null&&(!Number.isInteger(selected)||selected<0||selected>3))throw Error('Choose a valid answer.');
 const a=state(await rpc(s,'nexus_student_save_answer',{p_attempt_id:attempt,p_question_id:question,p_selected_option:selected}),['saved','completed','expired']);
 if(a.status==='saved'&&a.selected_option!==selected)throw Error('Save outcome unclear. Resume the exam to check saved answers.');
 return a;
}
export async function submitExam(s,attempt){return state(await rpc(s,'nexus_student_submit_exam',{p_attempt_id:attempt}),['completed']);}
export const LEVELS=['Primary (Grades 1–5)','Middle (Grades 6–8)','Secondary (Grades 9–10)','Intermediate','Undergraduate'];
function validateQuestions(items){
 if(!Array.isArray(items)||items.length<1||items.length>50)throw Error('An exam needs 1–50 valid questions.');
 return items.map((q,i)=>{
  const t=typeof q.question_text==='string'?q.question_text.trim():'',opts=Array.isArray(q.options)?q.options.map(o=>typeof o==='string'?o.trim():''):[];
  if(!t||t.length>1000||opts.length!==4||opts.some(o=>!o||o.length>500)||new Set(opts.map(o=>o.toLowerCase())).size!==4||!Number.isInteger(q.correct_option)||q.correct_option<0||q.correct_option>3)throw Error('Review question '+(i+1)+': four distinct options and one correct answer required.');
  return {question_text:t,options:opts,correct_option:q.correct_option};
 });
}
// Reuse existing demo AI Worker. Never send Supabase session or student records to the Worker.
export async function generateQuiz(config,request=fetch){
 let url;try{url=new URL(config.endpoint.trim());}catch{throw Error('Enter your deployed Worker URL.');}
 if(!((url.protocol==='https:'&&url.hostname.endsWith('.workers.dev'))||(url.protocol==='http:'&&url.hostname==='localhost'&&url.port))||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Use your own workers.dev HTTPS origin (or local Worker).');
 const topic=config.topic.trim(),count=Number(config.count),key=config.key.trim();
 if(topic.length<3||topic.length>120||!key||!config.class_code||!LEVELS.includes(config.level)||!['Easy','Medium','Hard'].includes(config.difficulty)||!['English','Urdu','Hindi'].includes(config.language)||!Number.isInteger(count)||count<2||count>15)throw Error('Enter topic, class, level, difficulty, language, 2–15 questions and Worker key.');
 const r=await request(url.origin+'/api/generate-quiz',{method:'POST',headers:{'Content-Type':'application/json','X-Demo-Key':key},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000),body:JSON.stringify({topic,className:config.class_code,level:config.level,difficulty:config.difficulty,language:config.language,count,notes:config.notes.slice(0,1500)})});
 if(!r.ok)throw Error('AI Worker returned HTTP '+r.status+'. Check Worker key, deployment and quota.');
 const payload=await r.json();
 if(!Array.isArray(payload?.questions)||payload.questions.length>count)throw Error('Invalid AI quiz response.');
 const questions=validateQuestions(payload.questions.map(q=>({question_text:q.text,options:q.options,correct_option:q.answer})));
 return {title:typeof payload.title==='string'?payload.title.trim().slice(0,300)||topic:topic,questions};
}

// Staging staff session only. The deployment writes a public endpoint once; never a secret.
import {QUIZ_WORKER_URL,STAGING_QUIZ_ORIGIN} from './nexus-quiz-config.js';
export async function generateLinkedQuiz(session,config,request=fetch){
 if(!session||Date.now()>=session.expiresAt||!session.token)throw Error('Sign in again.');
 if(location.origin!==STAGING_QUIZ_ORIGIN||import.meta.env.VITE_NEXUS_CLOUD_URL!=='https://iqmvemekkdwrelruiidx.supabase.co')throw Error('Linked AI is available only on its staging website.');
 const url=new URL(QUIZ_WORKER_URL);
 if(url.protocol!=='https:'||!/^nexus-ai-quiz-staging-v1\.[a-z0-9-]+\.workers\.dev$/.test(url.hostname)||url.port||url.pathname!=='/'||url.search||url.hash||url.username||url.password)throw Error('AI connection is not configured.');
 const topic=config.topic.trim(),count=Number(config.count);
 if(topic.length<3||topic.length>120||!config.class_code||!LEVELS.includes(config.level)||!['Easy','Medium','Hard'].includes(config.difficulty)||!['English','Urdu','Hindi'].includes(config.language)||!Number.isInteger(count)||count<2||count>15)throw Error('Enter valid quiz settings.');
 const response=await request(url.origin+'/api/generate-quiz',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.token},credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(90000),body:JSON.stringify({topic,className:config.class_code,level:config.level,difficulty:config.difficulty,language:config.language,count,notes:config.notes.slice(0,1500)})});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw Error(({401:'Sign in again.',403:'Only active staff can generate quizzes.',429:'AI usage limit reached; wait before retrying.',502:'AI returned incomplete output or is unavailable; try fewer questions.'})[response.status]||'AI connection failed (HTTP '+response.status+').');
 if(!Array.isArray(data?.questions)||data.questions.length!==count)throw Error('Invalid AI quiz response.');
 const questions=validateQuestions(data.questions.map(q=>({question_text:q.text,options:q.options,correct_option:q.answer})));
 return {title:typeof data.title==='string'?data.title.trim().slice(0,300)||topic:topic,questions};
}
