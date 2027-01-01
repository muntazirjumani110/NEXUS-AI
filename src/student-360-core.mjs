import {calculateAnalytics} from './cloud-analytics.mjs';
import {accessibleMLStudents} from './ml-recorded-stats.mjs';
export const allowedProfiles=accessibleMLStudents;
export function selectedProfile(data,profile,id){
 return allowedProfiles(data,profile).find(s=>s.student_id===id)||null;
}
export function summarizeProfile(data,profile,id,records){
 const student=selectedProfile(data,profile,id);
 if(!student||!records)return null;
 const attendance=[],results=[],days=new Set(),seen=new Set();
 for(const a of records.attendance||[]){
  if(a.student_id!==id||!['present','absent','late'].includes(a.status)||!/^\d{4}-\d{2}-\d{2}$/.test(a.attendance_date)||days.has(a.attendance_date))continue;
  days.add(a.attendance_date);attendance.push(a);
 }
 for(const r of records.results||[]){
  if(r.student_id!==id||!r.id||seen.has(r.id)||r.percentage===null||r.percentage===undefined||r.percentage===''||!Number.isFinite(Number(r.percentage))||Number(r.percentage)<0||Number(r.percentage)>100)continue;
  seen.add(r.id);results.push(r);
 }
 const stats=calculateAnalytics({roster:[student],attendance,results}).students[0];
 return {student,stats,attendance,results,passed:results.filter(r=>r.passed===true).length};
}
export function examSummary(rows){
 if(!Array.isArray(rows))return null;
 const unique=new Map();
 for(const r of rows)if(typeof r?.exam_id==='string'&&typeof r.title==='string'&&['available','in_progress','expired','completed'].includes(r.attempt_status))unique.set(r.exam_id,r);
 const all=[...unique.values()];
 return {all,available:all.filter(r=>r.attempt_status==='available').length,unfinished:all.filter(r=>['in_progress','expired'].includes(r.attempt_status)).length,completed:all.filter(r=>r.attempt_status==='completed').length};
}
