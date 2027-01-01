import {calculateAnalytics} from './cloud-analytics.mjs';
// Only the portal's RLS-authorized roster can appear. Student is further restricted to self.
// No prediction/model API receives any of these recorded values.
export function accessibleMLStudents(data,profile){
 if(!profile||!['admin','teacher','student','parent'].includes(profile.role)||profile.status!=='active')return [];
 let rows=Array.isArray(data?.roster)?data.roster:[];
 if(profile.role==='student')rows=rows.filter(x=>x.student_id===profile.id);
 const seen=new Set();return rows.filter(x=>x?.student_id&&!seen.has(x.student_id)&&seen.add(x.student_id));
}
export function recordedMLStats(data,profile,id){
 const student=accessibleMLStudents(data,profile).find(x=>x.student_id===id);
 if(!student)return null;
 const stats=calculateAnalytics({...data,roster:[student]}).students[0];
 return {name:stats.name,classCode:stats.classCode,attendanceRate:stats.rate,days:stats.attendanceCount,averageMarks:stats.average,tests:stats.resultCount};
}
