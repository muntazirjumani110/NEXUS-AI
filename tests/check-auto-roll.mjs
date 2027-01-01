import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {assignRollNumber,fillMissingStudentRollNumbers,readData,APP_KEY,initialData} from '../src/data.js';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const demo={users:[
 {id:'a',role:'student',className:'10-A',status:'active',rollNumber:''},
 {id:'b',role:'student',className:'10-A',status:'pending',rollNumber:''},
 {id:'c',role:'student',className:'10-A',status:'active',rollNumber:'NEX-10A-004'},
 {id:'d',role:'student',className:'9-B',status:'active',rollNumber:''},
 {id:'e',role:'student',className:'9-B',status:'rejected',rollNumber:''},
 {id:'f',role:'student',className:'10-A',status:'active',rollNumber:'ST-09'},
 {id:'parent',role:'parent',name:'Demo Parent'}
]};
assert.equal(fillMissingStudentRollNumbers(demo),2);
assert.equal(demo.users[0].rollNumber,'NEX-10A-005');
assert.equal(demo.users[1].rollNumber,'');
assert.equal(demo.users[2].rollNumber,'NEX-10A-004');
assert.equal(demo.users[3].rollNumber,'NEX-9B-001');
assert.equal(demo.users[4].rollNumber,'');
assert.equal(demo.users[5].rollNumber,'ST-09');
assert.equal(fillMissingStudentRollNumbers(demo),0);
assert.equal(assignRollNumber(demo,'10-A'),'NEX-10A-006');
assert.equal(assignRollNumber(demo,'9-B'),'NEX-9B-002');
// Delete student: the next number must not be reissued.
demo.users=demo.users.filter(u=>u.id!=='a');
assert.equal(assignRollNumber(demo,'10-A'),'NEX-10A-007');
// Approving a pending registration: the same shared helper used by the Admin screen.
demo.users[0].rollNumber=assignRollNumber(demo,demo.users[0].className);
demo.users[0].status='active';
assert.equal(demo.users[0].rollNumber,'NEX-10A-008');
// Simulate an existing browser's saved student data and ensure no parent or other state is cleared.
const store=new Map(); globalThis.localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)};
const old=structuredClone(initialData);old.users.push({id:'custom',name:'Test',role:'student',className:'10-A',status:'active',parentId:'parent1',rollNumber:''});
store.set(APP_KEY,JSON.stringify(old));
const migrated=readData();
assert.ok(migrated.users.find(x=>x.id==='custom').rollNumber.startsWith('NEX-10A-'));
assert.equal(migrated.users.find(x=>x.id==='custom').parentId,'parent1');
assert.equal(migrated.attendance.length,old.attendance.length);
assert.equal(readData().users.find(x=>x.id==='custom').rollNumber,migrated.users.find(x=>x.id==='custom').rollNumber);
const signup=readFileSync(resolve(root,'src/Step8.jsx'),'utf8');
assert.ok(!signup.includes('Roll number (if known)'));
assert.ok(signup.includes('assignRollNumber(d,u.className)'));
const students=readFileSync(resolve(root,'src/App.jsx'),'utf8');
assert.ok(students.includes('assignRollNumber(d,student.className)'));
console.log('PASS: class-wise roll allocation, no duplicates or reissue, pending approval behavior, existing-record migration, parent links preserved, form updated.');
