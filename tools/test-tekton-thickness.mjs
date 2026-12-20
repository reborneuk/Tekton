import assert from 'node:assert/strict';
import {prepareThickness} from '../src/renderer/core/thickness.mjs';
// Closed strip, outer and inner circular skins, with radial end walls.
function strip(angle=0){const v=[],t=[];const n=12;for(let i=0;i<=n;i++){const a=(i/n-.5)*angle;for(const r of [10,12])for(const y of [-2,2])v.push(angle?r*Math.sin(a):i, y, angle?r*Math.cos(a):r);}
const quad=(a,b,c,d)=>t.push(a,b,c,a,c,d);
for(let i=0;i<n;i++){const a=i*4,b=a+4;quad(a+2,b+2,b+3,a+3);quad(a,a+1,b+1,b);quad(a,b,b+2,a+2);quad(a+1,a+3,b+3,b+1);}quad(0,2,3,1);const a=n*4;quad(a,a+1,a+3,a+2);return {v:Float32Array.from(v),t:Uint32Array.from(t)};}
for(const angle of [0,0.7]){const m=strip(angle),p=prepareThickness(m),r=p.apply(0.5),thin=p.apply(-0.5);for(let i=0;i<m.v.length;i+=12){assert.deepEqual([...r.v.slice(i,i+6)],[...m.v.slice(i,i+6)]);assert.ok(Math.abs(Math.hypot(...r.v.slice(i+6,i+9).map((x,k)=>x-m.v[i+6+k]))-.5)<1e-5);assert.ok(thin.v[i+8]<m.v[i+8]);}assert.throws(()=>p.apply(-100));assert.deepEqual(r.t,m.t);console.log('PASS strip',angle,p.minimum);}
const m=strip();assert.throws(()=>prepareThickness({...m,t:m.t.slice(3)}));console.log('PASS open mesh rejection');
// Regression fixture: user's original binary STL, supplied as an argument.
if(process.argv[2]){
  const {readFileSync}=await import('node:fs');const b=readFileSync(process.argv[2]);const count=b.readUInt32LE(80);assert.equal(b.length,84+50*count);
  const v=[],t=[],lookup=new Map();for(let i=0;i<count;i++)for(let j=0;j<3;j++){const p=[0,1,2].map(k=>b.readFloatLE(84+50*i+12+12*j+4*k));const key=p.join(',');if(!lookup.has(key)){lookup.set(key,v.length/3);v.push(...p);}t.push(lookup.get(key));}
  const mesh={v:Float32Array.from(v),t:Uint32Array.from(t)};const plan=prepareThickness(mesh);assert.ok(Math.abs(plan.minimum-1.05)<1e-5);
  for(const delta of [-.5,-.1,.1,.5,1,3,5,10,20,50]){const r=plan.apply(delta);let fixed=0,moved=0;for(let i=0;i<v.length;i+=3){assert.equal(r.v[i],v[i]);assert.equal(r.v[i+1],v[i+1]);const dz=r.v[i+2]-v[i+2];if(dz===0)fixed++;else{assert.ok(Math.abs(dz-delta)<1e-5);moved++;}}assert.equal(fixed,1200);assert.equal(moved,1200);assert.deepEqual(r.t,mesh.t);console.log('PASS bumper',delta,'fixed',fixed,'moved',moved);}
  assert.throws(()=>plan.apply(-1));assert.throws(()=>plan.apply(Infinity));console.log('PASS bumper range limits');
  const rotated={...mesh,v:Float32Array.from(v.map((_,i)=>i%3===0?v[i+2]:i%3===1?v[i-1]:v[i-1]))}; // cyclic axis permutation (z,x,y)
  const rp=prepareThickness(rotated,[1,0,0]);assert.ok(Math.abs(rp.minimum-1.05)<1e-5);rp.apply(.5);console.log('PASS rotated bumper');
}
