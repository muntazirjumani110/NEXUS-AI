// Data validation and export. School settings are server-validated again.
export function validSettings(x){
 return x&&Number.isSafeInteger(x.revision)&&x.revision>=0&&typeof x.school_name==='string'&&x.school_name.trim().length>=1&&x.school_name.length<=120&&typeof x.school_address==='string'&&x.school_address.length<=300&&typeof x.school_contact==='string'&&x.school_contact.length<=120&&typeof x.academic_session==='string'&&x.academic_session.length<=40&&typeof x.start_time==='string'&&(/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(x.start_time)||x.start_time==='')&&Number.isInteger(x.late_grace)&&x.late_grace>=0&&x.late_grace<=120&&typeof x.logo==='string'&&x.logo.length<=150000&&(!x.logo||/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(x.logo));
}
const safeCell=value=>{
 let text=String(value??'');
 // Prevent spreadsheet formula and control-character injection, including leading whitespace.
 if(/^[\s\u0000-\u001f]*[=+\-@]/u.test(text)||/^[\t\r\n]/u.test(text))text="'"+text;
 return '"'+text.replaceAll('"','""')+'"';
};
export function authorizedCSV(data,kind){
 if(data?.profile?.role!=='admin'||data.profile.status!=='active')throw Error('Admin export only.');
 const roster=new Map((data.roster||[]).map(s=>[s.student_id,s]));
 let titles,rows;
 if(kind==='attendance'){
  titles=['Student','Class','Date','Status','Method'];
  rows=(data.attendance||[]).filter(a=>roster.has(a.student_id)).map(a=>[roster.get(a.student_id).student_name,roster.get(a.student_id).class_code,a.attendance_date,a.status,a.method]);
 }else if(kind==='results'){
  titles=['Student','Class','Exam','Correct','Total','Percentage','Result'];
  rows=(data.results||[]).filter(r=>roster.has(r.student_id)).map(r=>[roster.get(r.student_id).student_name,roster.get(r.student_id).class_code,r.exam_title_snapshot,r.correct_count,r.total_count,r.percentage,r.passed?'PASS':'FAIL']);
 }else throw Error('Unknown report type.');
 return [titles,...rows].map(row=>row.map(safeCell).join(',')).join('\r\n');
}
export const DEFAULT_NOTICE_PREFS={welcome:true,exam:true,records:true};
export function filterSessionNotices(center,prefs){
 const notices=center.notices.filter(n=>n.kind==='welcome'?prefs.welcome:n.kind==='exam'?prefs.exam:['attendance','result'].includes(n.kind)?prefs.records:true);
 return {...center,notices,markAll:()=>center.mark(notices.map(n=>n.id))};
}
