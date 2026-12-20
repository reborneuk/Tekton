import assert from 'node:assert/strict';
import {faceBasis,projectedBounds,alignmentDelta} from '../src/renderer/view/face-align.js';
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0), near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
let count=0;
for(const n of [[0,0,1],[0,0,-1],[0,1,0],[1,0,0],[0,Math.SQRT1_2,Math.SQRT1_2],[.6,0,.8]]){
 const axes=faceBasis(n);near(dot(axes[0],n),0);near(dot(axes[1],n),0);near(dot(...axes),0);
 const point=(x,y,z)=>n.map((v,i)=>v*z+axes[0][i]*x+axes[1][i]*y);
 const s=projectedBounds([point(3,4,2),point(7,8,6)],axes),t=projectedBounds([point(-10,-20,0),point(10,20,0)],axes);
 for(const a of ['min','centre','max','keep'])for(const b of ['min','centre','max','keep']){
 const d=alignmentDelta(s,t,axes,[a,b]);near(dot(d,n),0);
 const expected=(i,m)=>m==='keep'?0:m==='min'?t[i][0]-s[i][0]:m==='max'?t[i][1]-s[i][1]:(t[i][0]+t[i][1]-s[i][0]-s[i][1])/2;
 near(dot(d,axes[0]),expected(0,a));near(dot(d,axes[1]),expected(1,b));count++;
 }
}
console.log(`PASS ${count} alignment combinations, tangent-only translation`);
