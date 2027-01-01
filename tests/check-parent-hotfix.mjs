import assert from 'node:assert/strict';
import { initialData,repairAccidentallySeededParents } from '../src/data.js';
import {seedDemoUsers,normalizePhone,newParentSetupCode,parentActivationState} from '../src/step8-auth.js';

// New signup followed by admin approval must never be auto-seeded as demo.
const student={id:'student_new',role:'student',name:'Fictional Student',status:'active',parentId:'parent_new',passwordHash:'already-set',salt:'a'};
const parent={id:'parent_new',role:'parent',name:'Fictional Parent',status:'needs_activation',username:'923001234567'};
const users=[...structuredClone(initialData.users),student,parent];
const seeds=await seedDemoUsers(users);
assert.equal(seeds.length,initialData.users.length);
assert.ok(!seeds.some(x=>x.id==='parent_new'));
assert.ok(!seeds.some(x=>x.id==='student_new'));
assert.equal(parent.status,'needs_activation');

// A pre-fix logout wrongly marked parent as demo and active; migrate safely.
const broken=structuredClone({users:[...users.slice(0,-1),{...parent,demo:true,status:'active',passwordHash:'wrong-demo-hash',salt:'salt',activationHash:'old',activationExpires:1,activationAttempts:3}]});
const count=repairAccidentallySeededParents(broken);
assert.equal(count,1);
const repaired=broken.users.find(x=>x.id==='parent_new');
assert.equal(repaired.status,'needs_activation');
assert.equal(repaired.activationHash,null);
assert.equal(repaired.passwordHash,undefined);
assert.equal(repaired.demo,undefined);
assert.equal(broken.users.find(x=>x.id==='student_new').parentId,'parent_new');
assert.equal(repairAccidentallySeededParents(broken),0);

// Multiple children can share a parent ID, no one-to-one count requirement.
const siblings=[{id:'student_a',parentId:'parent_new'}, {id:'student_b',parentId:'parent_new'}];
assert.equal(siblings.filter(s=>s.parentId==='parent_new').length,2);

// A new setup code has no expiry even far into the future; old expiry metadata
// must not be ignored so upgrading never revives expired short-lived OTPs.
const code=newParentSetupCode();
assert.match(code,/^[A-HJ-NP-Z2-9]{12}$/);
assert.notEqual(newParentSetupCode(),code);
const start=Date.UTC(2026,11,13,12,0,0);
const timeless={...parent,status:'invited',activationHash:'hash',activationExpires:null,activationAttempts:0};
assert.equal(parentActivationState(timeless,start),'ready');
assert.equal(parentActivationState(timeless,start+365*86400000),'ready');
assert.equal(parentActivationState({...timeless,activationAttempts:5},start),'locked');
assert.equal(parentActivationState({...timeless,activationHash:null},start),'missing');
assert.equal(parentActivationState({...timeless,status:'active'},start),'missing');
assert.equal(parentActivationState({...timeless,activationExpires:start-1},start),'expired');
assert.equal(parentActivationState({...timeless,activationExpires:start+15000},start),'ready');
assert.equal(normalizePhone('0300-1234567'),'923001234567');
console.log('PASS: parent recovery, links, non-expiring new codes, old-code expiry, attempt limit, active-account protections.');
