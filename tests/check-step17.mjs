import assert from 'node:assert/strict';
import {startGuard,observe,concern} from '../src/step17.js';
const b={x:.2,y:.3,width:.25,height:.3};
function run(values,strict=false,dir=1,offset=0){
 const g=startGuard(b,strict,dir,0);
 values.forEach((value,i)=>observe(g,{...b,y:b.y+(i===1?offset:0)},Uint8Array.of(value)));
 return concern(g,950);
}
assert.match(run([8,8,8]),/Frozen/);
assert.match(run([1,5,1,5]),/repeated/);
assert.match(run([1]),/Insufficient/);
assert.equal(run([1,4,7]),'');
assert.equal(run([1,4,7],true,1,.06),'');
assert.match(run([1,4,7],true,-1,.06),/incomplete/);
assert.equal(run([1,4,7],true,-1,-.06),'');
assert.match(run([1,4,7],false,1,.45),/left/);
assert.match(concern(startGuard(b,false,1,0),13000),/expired/);
console.log('Step 17 preview tests PASS');
