import assert from 'node:assert/strict';
import {prismTriangles,projectedArea} from '../src/renderer/core/conform-prism.js';
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
for(const heights of [[4,4,4],[4,8,4],[8,4,6],[-2,3,9]]){
 const pts=[[0,0,heights[0]],[4,0,heights[1]],[0,3,heights[2]]],base=-5;
 const soup=prismTriangles(...pts,base),edges=new Map();let volume=0;
 assert.equal(soup.length,72);assert.equal(projectedArea(...pts),6);
 for(let i=0;i<soup.length;i+=9){const vs=[0,3,6].map(j=>soup.slice(i+j,i+j+3));volume+=dot(vs[0],cross(vs[1],vs[2]))/6;
 for(let j=0;j<3;j++){const a=vs[j].join(','),b=vs[(j+1)%3].join(','),key=[a,b].sort().join('|');const e=edges.get(key)||[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(key,e);}}
 assert.ok(Math.abs(volume-6*(heights.reduce((a,b)=>a+b)/3-base))<1e-8);
 for(const e of edges.values())assert.deepEqual(e,[2,0]);
 assert.equal(projectedArea(pts[0],pts[2],pts[1]),-6);
}
console.log('PASS: four planar/sloped prism volumes, closed oriented edges, facing direction');
