import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseScript} from '../src/renderer/script/parser.mjs';
import {adjustmentInfo,adjustmentPatch,discardAdjustmentsAfterEdit} from '../src/renderer/core/adjustable-parts.mjs';
import {History} from '../src/renderer/core/history.mjs';
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const testSrc='BOX "Body" 10 10 4\nCYLINDER "Nut" 3 2\nMOVE 0 0 5\nCYLINDER "Washer" 4 1\nMOVE 0 0 4\nBUNDLE ALL "Test"\nADJUST "Mounting clearance" +Z 0 7 0 "Nut" "Washer"';
function build(spec){
 const matrix=I.slice();matrix.splice(12,3,...spec.position);
 return {id:spec.name+Math.random(),type:spec.children?'group':'shape',name:spec.name,mode:spec.mode,matrix,hole:spec.hole,children:spec.children?.map(build),adjustments:spec.adjustments?structuredClone(spec.adjustments):undefined};
}
function change(n,i,v){const patch=adjustmentPatch(n,i,v);return patch?{...n,...patch}:n;}
const [spec]=parseScript(testSrc),orig=build(spec);
assert.equal(adjustmentInfo(orig,0).value,0);
const moved=change(orig,0,2);
assert.equal(moved.children[0],orig.children[0]);assert.equal(moved.children[1].matrix[14],7);assert.equal(moved.children[2].matrix[14],6);
assert.equal(orig.children[1].matrix[14],5);assert.equal(orig.adjustments[0].value,0);
assert.deepEqual(change(moved,0,0).children.map(n=>n.matrix),orig.children.map(n=>n.matrix));
assert.equal(adjustmentInfo(change(moved,0,100),0).value,7);
assert.equal(adjustmentInfo(change(moved,0,-100),0).value,0);
assert.equal(adjustmentPatch({...orig,locked:true},0,2),null);
assert.equal(adjustmentPatch(orig,0,NaN),null);
assert.equal(adjustmentPatch(moved,0,2),null);
// Rotation 90 degrees about X: local Z travels along world -Y, geometry local.
const rot={...orig,matrix:[1,0,0,0,0,0,1,0,0,-1,0,0,10,20,30,1]};
const r=change(rot,0,2);assert.equal(r.children[1].matrix[14]-rot.children[1].matrix[14],2);
assert.equal(r.matrix[9]*(r.children[1].matrix[14]-rot.children[1].matrix[14]),-2);
// Nonuniform scaling: physical field value reflects transformed axis length.
const scaled={...rot,matrix:rot.matrix.slice()};scaled.matrix[9]=-2;
const ss=change(scaled,0,4);assert.equal(ss.children[1].matrix[14],7);assert.equal(adjustmentInfo(ss,0).max,14);assert.equal(adjustmentInfo(ss,0).value,4);
// Actual history engine; clones share immutable definition without mutation.
const hist=new History();hist.reset({nodes:[orig],notes:[],selection:[]});hist.push({nodes:[moved],notes:[],selection:[]});assert.equal(hist.undo().nodes[0].adjustments[0].value,0);assert.equal(hist.redo().nodes[0].adjustments[0].value,2);
const saved=JSON.parse(JSON.stringify(moved));assert.equal(adjustmentInfo(saved,0).value,2);assert.equal(change(saved,0,4).children[2].matrix[14],8);
const dup={...moved,children:moved.children.map(c=>({...c,id:c.id+'copy',matrix:c.matrix.slice()}))};assert.equal(change(dup,0,3).adjustments[0].value,3);assert.equal(moved.adjustments[0].value,2);
discardAdjustmentsAfterEdit(dup);assert.equal(adjustmentInfo(dup,0),null);
assert.equal(adjustmentInfo({...orig,children:[orig.children[1],orig.children[0],orig.children[2]]},0),null);
const neg=build(parseScript(testSrc.replace('+Z','-Z'))[0]);assert.equal(change(neg,0,2).children[1].matrix[14],3);
for(const bad of [
 testSrc.replace('0 7 0','0 7 8'),testSrc.replace('+Z','Q'),testSrc.replace('"Nut" "Washer"','"Missing"'),
 testSrc.replace('BUNDLE ALL','GROUP ALL'),testSrc+'\nADJUST "Other" Z 0 1 0 "Nut"',
 testSrc.replace('"Nut" "Washer"','"Nut" "Nut"')
])assert.throws(()=>parseScript(bad));
assert.equal(parseScript(testSrc.split('\nADJUST')[0])[0].adjustments,undefined);
// Test every supplied script at 2 mm and both travel stops.
for(const file of fs.readdirSync(new URL('../Adjustable Parts/',import.meta.url))){
 const n=build(parseScript(fs.readFileSync(new URL('../Adjustable Parts/'+file,import.meta.url),'utf8'))[0]),a=n.adjustments[0];
 const m=change(n,0,2);
 assert.equal(adjustmentInfo(m,0).value,2);
 for(const {index} of a.targets)for(let k=0;k<3;k++)assert.ok(Math.abs(m.children[index].matrix[12+k]-n.children[index].matrix[12+k]-a.axis[k]*(2-a.value))<1e-8);
 assert.equal(change(n,0,999).adjustments[0].value,a.max);
 assert.equal(change(n,0,-999).adjustments[0].value,a.min);
 console.log('PASS',file);
}
console.log('PASS parser, positive/negative axis, rotated/scaled parent, clamp, copy isolation, history, saved JSON, manual-edit invalidation');
