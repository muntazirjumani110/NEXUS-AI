// Derive notices from existing, authorized APIs only. No credentials or records
// are stored in the browser; mark-read state is scoped to the current login.
const roles=new Set(['admin','teacher','student','parent']);
export function examNotices(role,rows){
 if(!['admin','teacher','student'].includes(role)||!Array.isArray(rows))return [];
 const seen=new Set(),out=[];
 for(const row of rows){
  if(typeof row?.exam_id!=='string'||!row.exam_id||typeof row.title!=='string'||seen.has(row.exam_id))continue;
  const student=role==='student';
  if(student?!['available','in_progress','expired'].includes(row.attempt_status):row.status!=='published')continue;
  seen.add(row.exam_id);
  const title=student&&row.attempt_status!=='available'?'Exam awaiting completion':student?'Published exam available':'Exam published';
  out.push({id:'exam:'+row.exam_id,kind:'exam',title,text:row.title+(typeof row.class_code==='string'&&!student?' · '+row.class_code:''),page:'exams'});
 }
 return out.slice(0,100);
}
export function sessionNotices(data,exams){
 const p=data?.profile;
 if(!p||p.status!=='active'||!roles.has(p.role))return [];
 const notices=[{id:'welcome',kind:'welcome',title:'Welcome back!',text:'You are signed in to NEXUS AI as '+p.role+'.',page:'overview'},...examNotices(p.role,exams)];
 if(p.role==='student'){
  const unique=new Set();
  for(const a of (data.attendance||[]).filter(a=>a.student_id===p.id).slice(0,10)){
   if(typeof a.id!=='string'||unique.has('attendance:'+a.id)||!['present','absent','late'].includes(a.status))continue;
   unique.add('attendance:'+a.id);
   notices.push({id:'attendance:'+a.id,kind:'attendance',title:'Attendance recorded',text:String(a.attendance_date||'')+' · '+a.status,page:'attendance'});
  }
  for(const r of (data.results||[]).filter(r=>r.student_id===p.id).slice(0,10)){
   if(typeof r.id!=='string'||unique.has('result:'+r.id)||typeof r.exam_title_snapshot!=='string')continue;
   unique.add('result:'+r.id);
   notices.push({id:'result:'+r.id,kind:'result',title:'Exam result available',text:r.exam_title_snapshot,page:'results'});
  }
 }
 return notices;
}
export function unreadTotal(notices,read,role,approval,parent){
 const pending=role==='admin'&&Number.isSafeInteger(approval)&&approval>=0?approval:0;
 const parentUnread=role==='parent'&&Number.isSafeInteger(parent)&&parent>=0?parent:0;
 return notices.filter(n=>!read.has(n.id)).length+pending+parentUnread;
}
