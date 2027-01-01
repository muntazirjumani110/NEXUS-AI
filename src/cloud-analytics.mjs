// Read-only totals over the same authorized Supabase rows already loaded by the portal.
// Never assume unrecorded days are absent. Late counts as attended, not on time.
export function calculateAnalytics(data,selectedClass=''){
 const students=[],byId=new Map();
 for(const s of data?.roster||[]){
  if(!s?.student_id||byId.has(s.student_id)||(selectedClass&&s.class_code!==selectedClass))continue;
  const row={id:s.student_id,name:s.student_name||'Student',classCode:s.class_code||'—',present:0,late:0,absent:0,attendanceCount:0,scoreSum:0,resultCount:0};
  students.push(row);byId.set(row.id,row);
 }
 const seen=new Set();
 let present=0,late=0,absent=0,resultCount=0,scoreSum=0;
 for(const a of data?.attendance||[]){
  const student=byId.get(a?.student_id);
  if(!student||!['present','late','absent'].includes(a.status)||!a.attendance_date)continue;
  const key=a.student_id+'|'+a.attendance_date;
  if(seen.has(key))continue;seen.add(key);
  student[a.status]++;student.attendanceCount++;
  if(a.status==='present')present++;else if(a.status==='late')late++;else absent++;
 }
 const seenResults=new Set();
 for(const r of data?.results||[]){
  const student=byId.get(r?.student_id);
  if(!student||r.percentage===null||r.percentage===undefined||r.percentage==='')continue;
  const score=Number(r.percentage);
  if(!Number.isFinite(score)||score<0||score>100||(r.id&&seenResults.has(r.id)))continue;
  if(r.id)seenResults.add(r.id);
  scoreSum+=score;resultCount++;student.scoreSum+=score;student.resultCount++;
 }
 const total=present+late+absent;
 const rate=(num,den)=>den?Math.round(num/den*100):null;
 for(const s of students){s.rate=rate(s.present+s.late,s.attendanceCount);s.average=s.resultCount?Math.round(s.scoreSum/s.resultCount):null;}
 return {count:students.length,total,present,late,absent,rate:rate(present+late,total),average:resultCount?Math.round(scoreSum/resultCount):null,resultCount,students};
}
