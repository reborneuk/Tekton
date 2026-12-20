import assert from 'node:assert/strict';
import {cornerProfile} from '../src/renderer/core/fillet-profile.js';
for(const r of [.1,1,2.4,10]){const p=cornerProfile(r);assert.equal(p.length,20);for(const [x,y] of p.slice(2,-1))assert.ok(Math.abs(Math.hypot(x-r,y-r)-r)<1e-9);assert.ok(Math.abs(p[2][0]-r)<1e-9);assert.ok(Math.abs(p.at(-2)[1]-r)<1e-9);}
assert.throws(()=>cornerProfile(0));console.log('PASS radius profile, tangent endpoints, invalid radius');
const {angledCornerProfile}=await import('../src/renderer/core/fillet-profile.js');
for(const degrees of [45,60,90,120,135])for(const r of [.1,1,2.4,10]){
 const beta=Math.PI-degrees*Math.PI/180,c=Math.cos(beta),s=Math.sin(beta),d=r*Math.tan(beta/2),p=angledCornerProfile(r,beta),arc=p.slice(2,-1);
 assert.equal(p.length,20);
 for(const [x,y] of arc){assert.ok(Math.abs(Math.hypot(x-r,y-d)-r)<1e-9);assert.ok(x>=-1e-9 && x*c+y*s>=-1e-9);}
 assert.ok(Math.abs(arc[0][0]*c+arc[0][1]*s)<1e-9);
 assert.ok(Math.abs(arc.at(-1)[0])<1e-9);assert.ok(Math.abs(arc.at(-1)[1]-d)<1e-9);
 assert.ok(Math.abs(Math.hypot(...arc[0])-d)<1e-9);
 assert.ok(p[0][0]<0 && p[0][0]*c+p[0][1]*s<0);
}
assert.deepEqual(angledCornerProfile(2,Math.PI/2),cornerProfile(2));
assert.throws(()=>angledCornerProfile(1,Math.PI));console.log('PASS 20 angle/radius combinations, tangent points, face containment, unchanged right-angle profile');
