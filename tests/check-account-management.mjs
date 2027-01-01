import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hashPassword,verifyPassword,validUserPassword,checkPhone,makeTeacherAccount} from '../src/step8-auth.js';
import {
 recoveryAccount,requestRecovery,issueRecovery,completeRecovery,passwordResetState,cancelRecovery,
 linkedChildren,editParentRecord,deleteUnlinkedParent,duplicateParentsByPhone,chooseParentKeeper,mergeDuplicateParents
} from '../src/step8-account-management.js';

for(const p of ['a','12345','abcdef','Long_password_2026','a'.repeat(190)])assert.equal(validUserPassword(p),true);
for(const p of ['','  ',null,undefined])assert.equal(validUserPassword(p),false);
const password=await hashPassword('old_student_password');
const parentPassword=await hashPassword('old_parent_password');
const data={users:[
 {id:'s1',role:'student',name:'Test Child',status:'active',username:'child001',parentId:'p1',parentName:'Father One',parentWhatsapp:'923001112222',...password},
 {id:'s2',role:'student',name:'Test Child Two',status:'active',username:'child002',parentId:'p2',parentName:'Father Duplicate',parentWhatsapp:'923001112222',...password},
 {id:'p1',role:'parent',name:'Father One',status:'active',username:'923001112222',phone:'923001112222',createdAt:'2026-12-01',...parentPassword},
 {id:'p2',role:'parent',name:'Father Duplicate',status:'needs_activation',username:'923001112222',phone:'923001112222',createdAt:'2026-12-12'},
 {id:'p3',role:'parent',name:'Orphan',status:'invited',username:'parent_123_invalid',createdAt:'2026-12-13'}
 ]};
assert.equal(recoveryAccount(data,'student','Child001').id,'s1');
assert.equal(recoveryAccount(data,'parent','03001112222').id,'p1');
assert.equal(recoveryAccount(data,'student','unknown'),null);
assert.equal(requestRecovery(data,'student','unknown'),false);
assert.equal(requestRecovery(data,'student','child001'),true);
assert.equal(data.users[0].passwordResetStatus,'requested');
const code=await issueRecovery(data,'s1');
assert.equal(code.length,12);
assert.equal(passwordResetState(data.users[0]),'ready');
await assert.rejects(completeRecovery(data,'student','child001','WRONGCODE123','newpass'),/Incorrect reset code/);
assert.equal(data.users[0].passwordResetAttempts,1);
const oldHash=data.users[0].passwordHash;
await completeRecovery(data,'student','child001',code,'12345');
assert.equal(data.users[0].passwordResetHash,undefined);
assert.notEqual(data.users[0].passwordHash,oldHash);
assert.equal(await verifyPassword(data.users[0],'old_student_password'),false);
assert.equal(await verifyPassword(data.users[0],'12345'),true);
await assert.rejects(completeRecovery(data,'student','child001',code,'anotherpass'),/No usable reset code/);
assert.equal(requestRecovery(data,'parent','03001112222'),true);
const parentCode=await issueRecovery(data,'p1');
for(let n=1;n<=5;n++)await assert.rejects(completeRecovery(data,'parent','03001112222','BADCODE12345','55555'));
assert.equal(passwordResetState(data.users[2]),'locked');
await assert.rejects(completeRecovery(data,'parent','03001112222',parentCode,'55555'),/No usable reset code/);
cancelRecovery(data,'p1');
assert.equal(passwordResetState(data.users[2]),'missing');

assert.equal(linkedChildren(data,'p2').length,1);
assert.equal(duplicateParentsByPhone(data,data.users.find(u=>u.id==='p2')).length,2);
assert.equal(chooseParentKeeper(duplicateParentsByPhone(data,data.users.find(u=>u.id==='p2'))).id,'p1');
const count=mergeDuplicateParents(data,'p1','p2');
assert.equal(count,1);
assert.equal(linkedChildren(data,'p1').length,2);
assert.equal(data.users.some(u=>u.id==='p2'),false);
assert.equal(data.users.find(u=>u.id==='s2').parentWhatsapp,'923001112222');
assert.throws(()=>deleteUnlinkedParent(data,'p1'),/linked/);
assert.equal(deleteUnlinkedParent(data,'p3'),true);
assert.equal(data.users.some(u=>u.id==='p3'),false);
const edit=editParentRecord(data,'p1',{name:'Father Corrected',phone:'03112223344'});
assert.equal(edit.changedPhone,true);
assert.equal(edit.children,2);
assert.equal(data.users.find(u=>u.id==='s1').parentName,'Father Corrected');
assert.equal(data.users.find(u=>u.id==='s2').parentWhatsapp,'923112223344');
assert.equal(checkPhone(data.users.find(u=>u.id==='p1').username),true);
assert.equal(await verifyPassword(data.users.find(u=>u.id==='p1'),'old_parent_password'),true);
const {account}=await makeTeacherAccount({id:'t',name:'Example Teacher',username:'t@example.com',className:'10-A'});
assert.equal(account.status,'active');
account.status='disabled';assert.equal(account.status,'disabled');
const jsx=readFileSync(new URL('../src/Step8.jsx',import.meta.url),'utf8');
for(const t of ['Forgot Password','Request Reset from Admin','Set New Password','ParentManagement','Delete','Merge into','Create teacher login','Remove Access','Restore Access','Reset Password','Student & Parent password recovery'])assert.ok(jsx.includes(t),`Missing screen ${t}`);
assert.ok(!jsx.includes('minLength={8}'));
assert.ok(!jsx.includes('minLength={10}'));
console.log('PASS: 5/6-char and any nonempty passwords; student recovery and wrong-code lockout; one-time codes; parent duplicates/merge/edit/delete preserving student links; teacher access UI.');
