import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {requestRecovery, issueRecovery,completeRecovery,recoveryAccount,canRequestRecovery,pendingAdminRequestCount,deleteDisabledTeacher} from '../src/step8-account-management.js';
import {verifyPassword} from '../src/step8-auth.js';

// This case reproduces the reported green success with no Admin request:
// previously a pending or passwordless student was silently ignored.
const data={users:[
 {id:'s-pending',role:'student',name:'Pending Student',username:'registerme',status:'pending'},
 {id:'s-approved',role:'student',name:'Approved Student',username:'muntazirjumanui',status:'active'},
 {id:'p-activation',role:'parent',username:'923001112233',status:'needs_activation'},
 {id:'t-disabled',role:'teacher',name:'Retired Teacher',username:'old@example.com',status:'disabled'},
 {id:'t-active',role:'teacher',name:'Active Teacher',username:'current@example.com',status:'active'},
 ],attendance:[{id:'a-1',method:'manual',status:'present'}],results:[{id:'r-1',percentage:90}],exams:[{id:'e-1',title:'Sample'}],notifications:[]};
assert.equal(requestRecovery(data,'student','REGISTERME'),true);
assert.equal(data.users[0].passwordResetStatus,'requested');
assert.equal(canRequestRecovery(data.users[0]),false);
await assert.rejects(issueRecovery(data,'s-pending'),/No eligible/);
assert.equal(requestRecovery(data,'student','muntazirjumani'),false); // typo vs actual saved username
assert.equal(data.recoveryUnmatchedRequests[0].identifier,'muntazirjumani');
assert.equal(requestRecovery(data,'student','muntazirjumani'),false);
assert.equal(data.recoveryUnmatchedRequests.length,1); // dedupe
assert.equal(data.recoveryUnmatchedRequests[0].attempts,2);
assert.equal(requestRecovery(data,'student','Muntazirjumanui'),true); // actual saved username
assert.equal(data.users[1].passwordResetStatus,'requested');
assert.equal(pendingAdminRequestCount(data),4); // pending student + two resets + unmatched
await assert.rejects(issueRecovery(data,'p-activation'),/No eligible/);
assert.equal(requestRecovery(data,'parent','03001112233'),true);
assert.equal(data.users[2].passwordResetStatus,'requested');
await assert.rejects(issueRecovery(data,'p-activation'),/No eligible/);
const code=await issueRecovery(data,'s-approved');
assert.equal(code.length,12);
assert.equal(pendingAdminRequestCount(data),4); // issued reset no longer awaiting Admin
await completeRecovery(data,'student','muntazirjumanui',code,'new-demo-password');
assert.equal(await verifyPassword(data.users[1],'new-demo-password'),true);
assert.equal(data.users[1].passwordResetStatus,undefined);
assert.equal(recoveryAccount(data,'student','muntazirjumanui').id,'s-approved');
assert.throws(()=>deleteDisabledTeacher(data,'t-active'),/Remove teacher access/);
assert.equal(deleteDisabledTeacher(data,'t-disabled'),true);
assert.equal(data.users.some(u=>u.id==='t-disabled'),false);
assert.equal(data.attendance.length,1);
assert.equal(data.results.length,1);
assert.equal(data.exams.length,1);

const jsx=readFileSync(new URL('../src/Step8.jsx',import.meta.url),'utf8');
const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
for(const marker of ['Unmatched reset requests','Student account usernames & statuses','Delete Teacher','pendingResets','Verify & generate code'])assert.ok(jsx.includes(marker),marker);
for(const marker of ['nexus-admin-bell','nexus-request-popover','pendingAdminRequestCount','storage'])assert.ok(app.includes(marker),marker);
console.log('PASS: typo mismatch Admin inbox, pending/non-password student recovery, teacher delete preserves history, popup UI markers.');
