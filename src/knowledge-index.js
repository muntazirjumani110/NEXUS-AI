// Browser memory only. This new demo guide describes confirmed NEXUS features;
// it is not an export of the existing SQLite database.
export const DEMO_DOCUMENTS=[
 {id:'profile',title:'NEXUS AI Project Profile — Cloud Demo',builtin:true,chunks:[
  {part:1,text:'NEXUS AI — Smart Classroom is an educational project presented by Muntazir Jumani and Mehdi Channa. It connects classrooms through role-based portals for administrators, teachers, students and parents. The web frontend uses React and Vite, and the online database and authentication use Supabase.'},
  {part:2,text:'NEXUS AI includes account registration and approval, permanent student QR identity cards, staff-confirmed QR attendance, AI-generated MCQ exams, timed exam attempts, results, parent portal notifications and opt-in email alerts. Existing attendance records are protected against duplicate submissions.'},
  {part:3,text:'Classic browser face review uses YuNet and FaceNet512. Walk-through browser review uses SCRFD and ArcFace R100. Both use ONNX Runtime Web with WebGPU and WASM fallback. They are supervised adult-demo experiments, not validated biometric identity or automatic attendance systems. MiniFASNet diagnostics do not prove liveness.'},
  {part:4,text:'AI Studio cloud chat uses Qwen 3.8 27B through a Cloudflare Workers AI binding with a private access key and verified staff login. The browser Knowledge Assistant indexes reviewed educational material using TF-IDF and sends selected excerpts to Qwen. Local Qwen3/Ollama Studio and SQLite knowledge features remain separate.'}
 ]},
 {id:'guide',title:'NEXUS AI Portal Guide — Cloud Demo',builtin:true,chunks:[
  {part:1,text:'Sign in through Online Login. The administrator approves eligible accounts, manages teachers and checks attendance and results. Students use My Profile, My Attendance, My Exams, Results and their digital identity card. Parents see authorized linked children and notifications.'},
  {part:2,text:'For QR attendance, use the student digital identity card containing a permanent QR. Authorized staff scan the QR and independently verify the student in person before confirmation. The server checks authorization and prevents duplicate daily attendance. A permanent QR can be replaced or disabled by the account administrator.'},
  {part:3,text:'The AI Quiz Maker generates MCQs from a topic. Staff review the questions and correct answers, save a draft and publish to the selected class. Students have one timed attempt; approved answers are saved online and server grading produces the result. Archiving exams preserves completed results.'},
  {part:4,text:'Parents connected through verified student-parent links receive portal notifications for attendance and exam results. Parents can opt in to generic email alerts; private student details and marks remain inside the authorized portal. Email sending is scheduled and may take several minutes.'},
  {part:5,text:'For supervised face attendance demo, use consenting adult volunteers only. Load original ONNX models from local files in the browser; the temporary sample gallery stays in memory. Independently confirm a candidate in person before saving Manual attendance. No automatic marking or verified liveness guarantee is provided by these browser demos.'}
 ]}
];
export function chunkText(text){
 const clean=text.replace(/\r\n/g,'\n').replace(/\u0000/g,'').trim();
 if(!clean||clean.length>100000)throw Error('Choose readable educational text up to 100,000 characters.');
 const chunks=[];let pos=0;
 while(pos<clean.length){
  let end=Math.min(pos+900,clean.length);
  if(end<clean.length){const space=clean.lastIndexOf(' ',end);if(space>pos+450)end=space}
  const part=clean.slice(pos,end).trim();if(part)chunks.push({part:chunks.length+1,text:part});
  if(end===clean.length)break;pos=Math.max(pos+1,end-100);
 }
 return chunks;
}
const STOP=new Set('a an and are as at be been but by can could did do does for from had has have how i in is it me of on or our should that the their them there these they this to us was were what when where which who why will with would you your'.split(' '));
function terms(text){const words=text.toLowerCase().match(/[a-z0-9]+/g)||[];return words.filter(w=>w.length>1&&!STOP.has(w))}
function counts(words){const map=new Map();for(const w of words)map.set(w,(map.get(w)||0)+1);return map}
export function retrieve(documents,selected,question){
 const docs=documents.filter(d=>selected==='all'||selected===d.id);
 const rows=docs.flatMap(d=>d.chunks.map(c=>({title:d.title,part:c.part,text:c.text,doc:d.id,terms:counts(terms(d.title+' '+c.text))})));
 if(!rows.length)return [];
 // Generic summary/MCQ/lesson plan requests use representative excerpts.
 if(selected!=='all'&&/\b(summarize|summary|mcqs?|lesson plan)\b/i.test(question)){
  const n=Math.min(4,rows.length);return Array.from({length:n},(_,i)=>rows[Math.floor(i*rows.length/n)]).map((r,i)=>({ref:'S'+(i+1),title:r.title,part:r.part,text:r.text}));
 }
 const q=counts(terms(question)),df=new Map();
 for(const r of rows)for(const word of r.terms.keys())df.set(word,(df.get(word)||0)+1);
 const idf=w=>Math.log((rows.length+1)/((df.get(w)||0)+1))+1;
 const weight=(w,n)=>(1+Math.log(n))*idf(w);
 const qn=Math.sqrt([...q].reduce((sum,[w,n])=>sum+weight(w,n)**2,0));
 if(!qn)return [];
 const ranked=rows.map(r=>{
  let dot=0,rn=0;for(const [w,n] of r.terms){const v=weight(w,n);rn+=v*v;if(q.has(w))dot+=v*weight(w,q.get(w))}
  return {...r,score:rn?dot/(Math.sqrt(rn)*qn):0};
 }).filter(r=>r.score>=.035).sort((a,b)=>b.score-a.score).slice(0,4);
 return ranked.map((r,i)=>({ref:'S'+(i+1),title:r.title,part:r.part,text:r.text}));
}
