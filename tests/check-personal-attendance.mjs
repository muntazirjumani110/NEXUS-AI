import assert from 'node:assert/strict';
import {buildStudentAttendanceReport} from '../src/attendance-report.js';

const a=[
  {id:'1', studentId:'s1',date:'2026-12-01',status:'present'},
  {id:'2', studentId:'s1',date:'2026-12-02',status:'late'},
  {id:'3', studentId:'s1',date:'2026-12-03',status:'absent'},
  {id:'4', studentId:'s1',date:'2026-11-01',status:'present'},
  {id:'5', studentId:'s2',date:'2026-12-04',status:'present'},
];
const r=buildStudentAttendanceReport(a,'s1');
assert.deepEqual([r.recordedDays,r.present,r.late,r.absent,r.attendedDays,r.percentage],[4,2,1,1,3,75]);
assert.equal(r.history[0].date,'2026-12-03');
const december=buildStudentAttendanceReport(a,'s1','2026-12');
assert.deepEqual([december.recordedDays,december.present,december.late,december.absent,december.percentage],[3,1,1,1,67]);
const none=buildStudentAttendanceReport(a,'s0');
assert.deepEqual([none.recordedDays,none.percentage,none.history.length],[0,null,0]);
const dup=buildStudentAttendanceReport([...a,{id:'6',studentId:'s1',date:'2026-12-03',status:'present'}],'s1');
assert.deepEqual([dup.recordedDays,dup.present,dup.absent,dup.percentage],[4,3,0,100]);
console.log('Attendance student/parent report checks passed.');
