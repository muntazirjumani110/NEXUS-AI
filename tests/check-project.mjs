/** NEXUS AI local smoke checks. Roman Urdu: is test mein koi real data use nahin hota. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import {normalizeUsername,normalizePhone,checkPhone,newCode,newTemporaryPassword,hashPassword,verifyPassword,seedDemoUsers,classOptions} from '../src/step8-auth.js';
import {initialData,canSeeStudent,percent} from '../src/data.js';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const source=name=>readFileSync(resolve(root,name),'utf8');
function hasIn(name,parts){const content=source(name);for(const p of parts)assert.ok(content.includes(p),`Missing ${p} in ${name}`)}

assert.equal(normalizePhone('0300 123 4567'),'923001234567');
assert.equal(normalizePhone('+92-300-1234567'),'923001234567');
assert.equal(checkPhone('03001234567'),true);
assert.equal(checkPhone('030012345'),false);
assert.equal(normalizeUsername('  Student.ONE  '),'student.one');
assert.equal(classOptions().length,36);
assert.equal(percent(4,5),80);
assert.equal(percent(0,0),0);

const secure=await hashPassword('ExamplePassword#42');
assert.ok(secure.salt.length>=32);
assert.ok(secure.passwordHash.length>=64);
assert.ok(!JSON.stringify(secure).includes('ExamplePassword#42'));
assert.equal(await verifyPassword(secure,'ExamplePassword#42'),true);
assert.equal(await verifyPassword(secure,'Incorrect'),false);
assert.match(newCode(),/^\d{6}$/);
assert.match(newTemporaryPassword(),/^Nexus@[0-9a-f]{14}$/);

const demos=await seedDemoUsers(structuredClone(initialData.users));
assert.equal(demos.length,initialData.users.length);
assert.equal(await verifyPassword(demos[0],'DemoOnly@2026'),true);
assert.equal(canSeeStudent(initialData.users[2],initialData.users[3]),false);
assert.equal(canSeeStudent(initialData.users[5],initialData.users[2]),true);
assert.equal(canSeeStudent(initialData.users[1],initialData.users[4]),false);

hasIn('src/Step8.jsx',['LoginPortal','Student Sign Up','Pending Approval','Parent Activation','AdminAccounts','DigitalStudentCard','window.print()','NEXUS-DEMO:','newParentSetupCode()','activationExpires','parentId','mustChangePassword','Parent WhatsApp number']);
hasIn('src/App.jsx',['LoginPortal','AdminAccounts','DigitalStudentCard','RoleHome','allowedPages','sessionStorage','current.role','NEXUS-DEMO:']);
hasIn('src/styles.css',['@media print','85.6mm','54mm']);
hasIn('ai-worker/src/index.js',['@cf/meta/llama-3.3-70b-instruct-fp8-fast','/api/generate-quiz','QUIZ_DEMO_KEY']);
console.log('PASS: password hashing, phone normalization, parent/student scoping, demo roles, registration/ID source markers.');
console.log('NOTE: smoke checks only; npm build and browser integration still require npm dependencies.');
