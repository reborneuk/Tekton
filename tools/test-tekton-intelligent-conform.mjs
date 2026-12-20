import assert from 'node:assert/strict';
import {intelligentAxis,intelligentConform} from '../src/renderer/core/conform-intelligent.mjs';
for(const [size,n,axis] of [[[1,7,4],[1,0,0],'x'],[[7,1,4],[0,-1,0],'y'],[[7,4,1],[0,0,1],'z'],[[1,7,4],[.8,.6,0],'x']]) assert.equal(intelligentAxis(size,n),axis);
assert.throws(()=>intelligentAxis([4,4,4],[.707,.707,0]),/ambiguous/);
let calls=[];const run=o=>{calls.push(o.preserveGeometry);if(!o.preserveGeometry)throw Error('Artwork must be a straight, flat extrusion in the chosen direction.');return ['mesh'];};
assert.deepEqual(intelligentConform(run,{mode:'raised',axis:'x'}),{result:['mesh'],preserve:true});assert.deepEqual(calls,[false,true]);
for(const o of [{mode:'raised',preserveGeometry:false},{mode:'engraved'},{mode:'inlaid'}]){calls=[];assert.throws(()=>intelligentConform(run,o));assert.deepEqual(calls,[false]);}
assert.throws(()=>intelligentConform(()=>{throw Error('No overlap');},{mode:'raised'}),/No overlap/);
assert.equal(intelligentConform(()=>['flat'],{mode:'raised'}).preserve,false);
console.log('PASS: axis detection, ambiguity, geometry fallback, manual override, non-raised modes and unrelated errors');
