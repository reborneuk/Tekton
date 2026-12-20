import assert from 'node:assert/strict';
import {junctionShift,junctionDepth} from '../src/renderer/core/fillet-junction.js';
for(const deg of [30,45,72,90,108,135,144])for(const sign of [-1,1]){
 const a=[1,0,0], b=[Math.cos(deg*Math.PI/180),sign*Math.sin(deg*Math.PI/180),0];
 for(const r of [.1,.9,2]){
 const offset=[0,r,0], s=junctionShift(a,b,offset);
 assert.ok(Number.isFinite(s));
 const point=[s,r,0];
 assert.ok(Math.abs(point.reduce((sum,x,i)=>sum+x*(a[i]-b[i]),0))<1e-9);
 const projection=point.reduce((sum,x,i)=>sum+x*b[i],0);
 const otherOffset=point.map((x,i)=>x-projection*b[i]);
 assert.ok(Math.abs(junctionShift(b,a,otherOffset)-projection)<1e-9);
 }
}
assert.equal(junctionShift([1,0,0],[-1,0,0],[0,1,0]),null);
assert.equal(junctionShift([1,0,0],[1,0,0],[0,1,0]),null);
console.log('PASS 42 mirrored miter plane cases and straight/reversal exclusions');

// Both ends and both material-side orientations must terminate on the
// common bisector, including acute cavity corners.
for(const deg of [30,45,72,90,108,135,144])for(const sign of [-1,1])for(const end of [0,1]){
 const a=[1,0,0], b=[Math.cos(deg*Math.PI/180),sign*Math.sin(deg*Math.PI/180),0];
 for(const r of [.1,.9,2])for(const side of [-1,1]){
  const offset=[0,side*r,0], shift=junctionShift(a,b,offset), ext=r*.03, length=20;
  const z=junctionDepth(end,length,ext,shift);
  const axial=end===0?z-ext:length+ext-z;
  assert.ok(Math.abs(axial-shift)<1e-9);
  assert.ok(Math.abs(axial*(1-b[0])-offset[1]*b[1])<1e-9);
 }
}
console.log('PASS 168 cap placement cases, both ends and material sides');
