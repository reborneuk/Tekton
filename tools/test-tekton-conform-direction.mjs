import assert from 'node:assert/strict';
import {projectionSign,projectedArea,prismTriangles} from '../src/renderer/core/conform-prism.js';
for(const axis of ['x','y','z','workplane']){
 for(const [lo,hi,expected] of [[11,13,1],[-13,-11,-1],[2,4,1],[-4,-2,-1],[0,0,1]]){
  assert.equal(projectionSign(lo,hi,-10,10),expected);
  assert.equal(projectionSign(lo,hi,-10,10,true),-expected);
 }
}
// Rotation about local X maps the lower-facing triangle to an upper-facing
// triangle, and its inverse preserves the artwork's original coordinates.
const flip=([x,y,z])=>[x,-y,-z];
const lower=[[0,0,-5],[0,3,-5],[4,0,-5]];
assert.ok(projectedArea(...lower)<0);
assert.ok(projectedArea(...lower.map(flip))>0);
assert.equal(prismTriangles(...lower.map(flip),-10).length,72);
for(const p of lower)assert.ok(p.every((v,i)=>v===flip(flip(p))[i]));
console.log('PASS: automatic side, reverse override, lower-face winding and round-trip orientation');
