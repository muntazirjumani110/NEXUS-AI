// Online report data: use existing attendance RLS, not the dashboard's latest-200 limit.
import {cloudRequest} from './cloud-api.js';
const PAGE=200,MAX=10000;
export function schoolToday(now=new Date()){
 const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const v=t=>p.find(x=>x.type===t)?.value;
 return v('year')+'-'+v('month')+'-'+v('day');
}
export async function readAttendanceDate(session,date,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw Error('Select a date.');
 const rows=[],seen=new Set();
 for(let offset=0;offset<=MAX;offset+=PAGE){
  const q='/rest/v1/nexus_attendance?select=id,student_id,attendance_date,status,method,recorded_at&attendance_date=eq.'+encodeURIComponent(date)+'&order=recorded_at.desc,id.asc&limit='+PAGE+'&offset='+offset;
  const r=await request(q,{token:session.token});
  if(!r.ok||!Array.isArray(r.data)||r.data.length>PAGE)throw Error('Attendance report unavailable (HTTP '+r.status+'). Refresh and retry.');
  for(const row of r.data){
   if(typeof row.id!=='string'||typeof row.student_id!=='string'||row.attendance_date!==date||!['present','absent','late'].includes(row.status)||seen.has(row.id))throw Error('Attendance changed while loading. Refresh the report.');
   seen.add(row.id);rows.push(row);
  }
  if(rows.length>MAX)throw Error('Report exceeds 10,000 records. Contact Admin for a full export.');
  if(r.data.length<PAGE)return rows;
 }
 throw Error('Report exceeds safe size. Contact Admin.');
}
export function reportRows(rows,roster,filterClass){
 const map=new Map(roster.map(s=>[s.student_id,s]));
 return rows.map(a=>({...a,student_name:map.get(a.student_id)?.student_name||'Student (not in active roster)',roll_number:map.get(a.student_id)?.roll_number||'',class_code:map.get(a.student_id)?.class_code||''}))
 .filter(a=>filterClass==='all'||a.class_code===filterClass);
}
function escapeCell(value){
 let s=String(value??'');
 // Prevent spreadsheet formula injection, including leading whitespace and control chars.
 if(/^[\s\u0000-\u001f]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replace(/"/g,'""')+'"';
}
export function attendanceCsv(rows){
 const header=['Date','Student','Roll Number','Class','Status','Method','Recorded At (UTC)'];
 return '\ufeff'+[header,...rows.map(a=>[a.attendance_date,a.student_name,a.roll_number,a.class_code,a.status,a.method,a.recorded_at])].map(r=>r.map(escapeCell).join(',')).join('\r\n');
}

const validUuid=id=>typeof id==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
// Active staff see only attendance IDs they are allowed to undo today.
export async function readUndoEligibility(session,date,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))throw Error('Select a date.');
 const r=await request('/rest/v1/rpc/nexus_test_attendance_undo_eligibility',{token:session.token,method:'POST',body:{p_date:date}});
 if(!r.ok||!Array.isArray(r.data)||r.data.length>MAX||!r.data.every(validUuid))throw Error('Undo eligibility unavailable. Reports remain available; refresh to retry.');
 return r.data;
}
// A single confirmed test row, never a whole date or class.
export async function undoTestAttendance(session,id,request=cloudRequest){
 if(!session||Date.now()>=session.expiresAt)throw Error('Session expired. Sign in again.');
 if(!validUuid(id))throw Error('Select an attendance record.');
 const r=await request('/rest/v1/rpc/nexus_undo_test_attendance',{token:session.token,method:'POST',body:{p_attendance_id:id,p_confirmed:true}});
 if(!r.ok)throw Error('Undo not completed (HTTP '+r.status+'). Only today’s authorized online test records can be undone. Refresh before retrying.');
 if(r.data?.status!=='undone'||r.data.attendance_id!==id)throw Error('Undo outcome unknown. Refresh attendance before retrying.');
 return r.data;
}
