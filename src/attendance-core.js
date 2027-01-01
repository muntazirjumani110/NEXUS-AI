/** NEXUS AI Step 16: one shared local-demo attendance gate for QR and Face.
 * Roman Urdu: Same browser (host laptop) mein QR aur Face ek hi record dekhte hain.
 * Mobile browser kabhi apni independent attendance list nahi banata.
 * NOT an authenticated or cross-browser database. Official school use unsupported.
 */
import {readData,writeData,today,uid} from './data.js';

export function parseStudentQR(value){
  const text=String(value||'').trim();
  return /^NEXUS-DEMO:[A-Za-z0-9_-]+$/.test(text)?text.slice('NEXUS-DEMO:'.length):null;
}

export function existingAttendance(data,studentId,date=today()){
  return (data.attendance||[]).find(row=>row.studentId===studentId&&row.date===date)||null;
}

// Only call from a staff-controlled host screen. This role check is DEMO UI only.
export function saveDemoAttendance({studentId,method='Manual',status='present',actor,allowedIds}){
  const data=readData();
  const student=data.users.find(s=>s.id===studentId&&s.role==='student'&&!['pending','rejected','disabled'].includes(s.status));
  if(!student||!allowedIds?.includes(studentId)||!['admin','teacher'].includes(actor?.role)){
    data.alerts.unshift({id:uid('alert'),date:today(),type:'review',text:`Invalid/unauthorized attendance attempt (${method})`});
    writeData(data);return {status:'invalid'};
  }
  const previous=existingAttendance(data,studentId);
  if(previous){
    // Don't log a new alert on every 480-ms face frame or repeated QR frame.
    return {status:'duplicate',record:previous,student};
  }
  const record={id:uid('att'),studentId,date:today(),status,method,time:new Date().toLocaleTimeString(),source:'step16_local_demo'};
  data.attendance.push(record);
  data.notifications.unshift({id:uid('note'),text:`${student.name}: ${status.toUpperCase()} (${method}). Local demo only.`,date:today(),studentId});
  writeData(data);
  return {status:'saved',record,student};
}

export function undoDemoAttendance({recordId,actor,allowedIds}){
  if(!['admin','teacher'].includes(actor?.role))return {status:'forbidden'};
  const data=readData();
  const row=data.attendance.find(a=>a.id===recordId);
  if(!row||!allowedIds?.includes(row.studentId))return {status:'not_found'};
  data.attendance=data.attendance.filter(a=>a.id!==recordId);
  data.alerts.unshift({id:uid('alert'),date:today(),type:'correction',text:`DEMO Undo: ${row.studentId} / ${row.date} / ${row.method}; by ${actor.name||actor.id}. Original record ${row.id}.`});
  writeData(data);
  return {status:'undone',record:row};
}

export function resetDemoAttendanceForDate({date=today(),actor,allowedIds}){
  if(!['admin','teacher'].includes(actor?.role))return {status:'forbidden',count:0};
  const data=readData(), allowed=new Set(allowedIds||[]);
  const remove=data.attendance.filter(a=>a.date===date&&allowed.has(a.studentId));
  data.attendance=data.attendance.filter(a=>!(a.date===date&&allowed.has(a.studentId)));
  data.alerts.unshift({id:uid('alert'),date:today(),type:'correction',text:`DEMO Reset: ${remove.length} attendance records for ${date}; by ${actor.name||actor.id}. IDs: ${remove.map(a=>a.id).join(', ').slice(0,500)}`});
  writeData(data);
  return {status:'reset',count:remove.length};
}
