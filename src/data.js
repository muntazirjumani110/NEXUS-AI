/**
 * NEXUS AI - Sample data and helper utilities.
 * Roman Urdu: Demo students, teachers, parents, exams aur saved results yahan hain.
 * Real backend/database ya secure login is file mein nahi hai.
 */
import {emailDemoConfig,captureEmailChanges} from './email-demo.js';
export const APP_KEY = 'nexus-ai-demo-v1';
// Generate a class-specific, non-reused roll number in this browser demo.
// A production system needs an atomic server transaction and database uniqueness constraint.
export function assignRollNumber(data, className) {
  const code=String(className||'GENERAL').replace(/[^A-Za-z0-9]/g,'').toUpperCase()||'GENERAL';
  const prefix=`NEX-${code}-`;
  if (!data.rollCounters || typeof data.rollCounters!=='object') data.rollCounters={};
  const existing=new Set((data.users||[]).filter(u=>u.role==='student').map(u=>String(u.rollNumber||'').toUpperCase()));
  let sequence=Number(data.rollCounters[code])||0;
  for(const roll of existing){
    if(roll.startsWith(prefix) && /^\d+$/.test(roll.slice(prefix.length))) sequence=Math.max(sequence,Number(roll.slice(prefix.length)));
  }
  let roll;
  do { sequence++; roll=prefix+String(sequence).padStart(3,'0'); } while(existing.has(roll));
  data.rollCounters[code]=sequence;
  return roll;
}
// Migrate existing approved demo students with a missing roll number, preserving all other records.
export function fillMissingStudentRollNumbers(data){
  let count=0;
  for(const user of data.users||[]){
    if(user.role!=='student'||['pending','rejected','disabled'].includes(user.status)||String(user.rollNumber||'').trim())continue;
    user.rollNumber=assignRollNumber(data,user.className);
    count++;
  }
  return count;
}

// Fictional demo records jo first launch par load hote hain.
export const initialData = {
  users: [
    { id: 'admin1', name: 'Muntazir Jumani', role: 'admin', email: 'admin@nexus.demo', className: '' },
    { id: 'teacher1', name: 'Mehdi Channa', role: 'teacher', email: 'teacher@nexus.demo', className: '10-A' },
    { id: 'student1', name: 'Ayesha Khan', role: 'student', email: 'student@nexus.demo', className: '10-A', parentId: 'parent1' },
    { id: 'student2', name: 'Ali Ahmed', role: 'student', email: 'ali@nexus.demo', className: '10-A', parentId: 'parent1' },
    { id: 'student3', name: 'Sara Malik', role: 'student', email: 'sara@nexus.demo', className: '9-B', parentId: 'parent2' },
    { id: 'parent1', name: 'Mr. Khan', role: 'parent', email: 'parent@nexus.demo', className: '' },
    { id: 'parent2', name: 'Mrs. Malik', role: 'parent', email: 'parent2@nexus.demo', className: '' }
  ],
  attendance: [
    { id: 'a1', studentId: 'student1', date: '2026-12-10', status: 'present', method: 'QR' },
    { id: 'a2', studentId: 'student2', date: '2026-12-10', status: 'present', method: 'Manual' },
    { id: 'a3', studentId: 'student3', date: '2026-12-10', status: 'absent', method: 'Manual' },
    { id: 'a4', studentId: 'student1', date: '2026-12-11', status: 'present', method: 'QR' },
    { id: 'a5', studentId: 'student2', date: '2026-12-11', status: 'present', method: 'Manual' }
  ],
  exams: [
    { id:'exam1', title: 'Computer Science Basics', className: '10-A', duration: 10, passing: 50, status:'published', questions: [
      {id:'q1', text:'What does CPU stand for?', options:['Central Processing Unit','Computer Personal Unit','Central Program Utility','Core Process User'], answer:0},
      {id:'q2', text:'Which one is a web browser?', options:['Python','Chrome','Windows','MySQL'], answer:1},
      {id:'q3', text:'What does HTML stand for?', options:['Hyper Text Markup Language','High Tech Main Link','Home Tool Markup Language','Hyper Transfer Machine Logic'], answer:0},
      {id:'q4', text:'Which is a programming language?', options:['CSS','JPEG','JavaScript','PDF'], answer:2},
      {id:'q5', text:'Which component stores data permanently?', options:['RAM','SSD','Cache','CPU'], answer:1}
    ] },
    { id:'exam2', title:'General Knowledge Quiz', className:'9-B', duration:5, passing:40, status:'published', questions:[
      {id:'q6', text:'How many days are in a leap year?', options:['365','364','366','360'], answer:2},
      {id:'q7', text:'Which planet is known as the Red Planet?', options:['Venus','Mars','Jupiter','Earth'], answer:1}
    ] }
  ],
  results: [
    { id:'r1', examId:'exam1', studentId:'student2', correct:4, total:5, percentage:80, passed:true, submittedAt:'2026-12-10T09:00:00.000Z' }
  ],
  alerts: [ {id:'alert1', text:'Demo alert: possible duplicate attendance submission', date:'2026-12-11', type:'review'} ],
  notifications: [ {id:'note1', text:'Welcome to NEXUS AI demo. Sample data is fictional.', date:'2026-12-12'} ]
};
// Step 8 hotfix: the previous demo-login migration accidentally changed newly
// created parents into sample accounts, hiding them from Admin and rejecting OTPs.
// Repair only non-fixture parent records marked demo=true. Their old OTP is invalidated
// and admin must issue a new one. Keep student and child links untouched.
export function repairAccidentallySeededParents(data){
 let fixed=0;
 for(const u of data?.users||[]){
  if(u.role!=='parent'||u.demo!==true||u.id==='parent1'||u.id==='parent2')continue;
  delete u.demo;delete u.passwordHash;delete u.salt;
  u.status='needs_activation';u.activationHash=null;u.activationExpires=null;u.activationAttempts=0;
  fixed++;
 }
 return fixed;
}
// Browser localStorage se purana sample data load karta hai; error par default records deta hai.
export function readData() {
  try { const raw = localStorage.getItem(APP_KEY); const data=raw?JSON.parse(raw):structuredClone(initialData); const repaired=repairAccidentallySeededParents(data); const assigned=fillMissingStudentRollNumbers(data); if(repaired||assigned)writeData(data); return data; }
  catch { return structuredClone(initialData); }
}
// Browser localStorage mein demo records save karta hai.
export function writeData(data) {
  // Roman Urdu: save pehle. Email service fail hone se attendance fail nahi hogi.
  let config=null, previousRaw=null;
  try {
    config=emailDemoConfig();
    if(config) previousRaw=localStorage.getItem(APP_KEY);
  } catch {}
  const nextRaw=JSON.stringify(data);
  localStorage.setItem(APP_KEY,nextRaw);
  if(config) setTimeout(()=>{
    try {
      captureEmailChanges(previousRaw?JSON.parse(previousRaw):initialData,JSON.parse(nextRaw),config);
    } catch {} // original save remains successful
  },0);
}
// Demo records ke liye temporary unique ID generate karta hai.
export function uid(prefix) { return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2,7)}`; }
// Aaj ki local date nikalta hai attendance record ke liye.
export function today() { return new Date().toLocaleDateString('en-CA'); }
// Student ID se display name dhoondta hai.
export function getStudentName(data,id) { return data.users.find(u=>u.id===id)?.name ?? 'Unknown'; }
// Marks ko percentage mein convert karta hai; zero total ko handle karta hai.
export function percent(part,total) { return total ? Math.round(part / total * 100) : 0; }
// Demo role ke mutabiq student list filter karta hai; production security nahi.
export function canSeeStudent(user, student) {
  if (!user || !student) return false;
  if (user.role==='admin') return true;
  if (user.role==='teacher') return student.className === user.className;
  if (user.role==='student') return student.id === user.id;
  return student.parentId === user.id;
}
