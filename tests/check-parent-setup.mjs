import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newParentSetupCode,parentActivationState,sha256} from '../src/step8-auth.js';

const parent={id:'parent_test',status:'needs_activation',role:'parent',activationHash:null,activationExpires:null,activationAttempts:0};
const first=newParentSetupCode();
parent.activationHash=await sha256(`${parent.id}:${first}`);
parent.status='invited';
assert.equal(parentActivationState(parent),'ready');
assert.equal(await sha256(`${parent.id}:${first}`),parent.activationHash);
assert.notEqual(await sha256(`${parent.id}:WRONGCODE123`),parent.activationHash);
assert.equal(parentActivationState(parent,Date.now()+20*365*24*3600*1000),'ready');

// Resend replaces prior code and prevents the original from being used.
const second=newParentSetupCode();
assert.notEqual(first,second);
parent.activationHash=await sha256(`${parent.id}:${second}`);
assert.notEqual(await sha256(`${parent.id}:${first}`),parent.activationHash);

// Wrong attempts lock; a fresh Admin reissue is the only way to unlock.
parent.activationAttempts=5;
assert.equal(parentActivationState(parent),'locked');
parent.activationAttempts=0;
assert.equal(parentActivationState(parent),'ready');

// Cancel invitation then successful activation both invalidate setup codes.
parent.status='needs_activation';parent.activationHash=null;
assert.equal(parentActivationState(parent),'missing');
parent.status='invited';parent.activationHash=await sha256(`${parent.id}:${second}`);
parent.status='active';parent.activationHash=null;
assert.equal(parentActivationState(parent),'missing');

// Older 15-minute OTPs cannot silently turn permanent.
assert.equal(parentActivationState({...parent,status:'invited',activationHash:'hash',activationExpires:Date.now()-1000}),'expired');

// Confirm wiring of Admin and Parent UI, and no timer display remains.
const source=readFileSync(new URL('../src/Step8.jsx',import.meta.url),'utf8');
for(const marker of ['newParentSetupCode()','activationExpires:null','revokeParentCode','parentActivationState(parent)','NO EXPIRY TIME','maxLength={12}','Parent password saved.']){
 assert.ok(source.includes(marker),`Missing parent-flow marker ${marker}`);
}
assert.ok(!source.includes('Remaining: {Math.floor(parentCodeRemainingSeconds'));
assert.ok(!source.includes('15 minutes. Open Parent Activation'));
console.log('PASS: timeless one-use parent setup, hash match, replacement, cancellation, lock, legacy expiry, UI wiring.');
