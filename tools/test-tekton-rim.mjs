import assert from 'node:assert/strict';
import {capLoops,area,nearestLoop} from '../src/renderer/core/rim-loop.js';
const outer=[[0,0],[20,0],[20,20],[0,20]],inner=[[2,2],[18,2],[18,18],[2,18]],p=[];
for(let i=0;i<4;i++){const j=(i+1)%4;for(const v of [outer[i],outer[j],inner[j],outer[i],inner[j],inner[i]])p.push(...v,5);}
const loops=capLoops(p,5);assert.equal(loops.length,2);assert.deepEqual(loops.map(area).sort((a,b)=>a-b),[-256,400]);assert.equal(area(nearestLoop(loops,2,10).loop),-256);assert.equal(area(nearestLoop(loops,0,10).loop),400);assert.equal(capLoops(p,0).length,0);console.log('PASS cap boundary, inner/outer orientation, selection, wrong height');
// Concave opening with an inward step, triangulated as a union of grid cells.
const q=[];for(let x=0;x<8;x++)for(let y=0;y<8;y++){if(x>=1&&x<7&&y>=1&&y<7&&!(x>=4&&y>=4))continue;for(const v of [[x,y],[x+1,y],[x+1,y+1],[x,y],[x+1,y+1],[x,y+1]])q.push(...v,7);}
const concave=capLoops(q,7);assert.equal(concave.length,2);assert.equal(area(nearestLoop(concave,4,5).loop),-27);console.log('PASS concave opening across sharp corners');
import {sectionLoops,sectionProfile,rimOffsets} from '../src/renderer/core/rim-loop.js';
function walls(loop,z0,z1,top=loop){const p=[];for(let i=0;i<loop.length;i++){const j=(i+1)%loop.length,a=[...loop[i],z0],b=[...loop[j],z0],c=[...top[j],z1],d=[...top[i],z1];p.push(...a,...b,...c,...a,...c,...d);}return p;}
const body=[[2,2],[2,12],[18,12],[18,2]],head=[[2,2],[2,12],[7,12],[7,18],[13,18],[13,12],[18,12],[18,2]];
const stepped=[...walls([[0,0],[20,0],[20,20],[0,20]],0,10),...walls(body,0,5),...walls(head,5,10)];
assert.equal(area(sectionProfile(stepped,{x:2,y:6,z:3}).loop),-160);assert.equal(area(sectionProfile(stepped,{x:2,y:6,z:7}).loop),-196);assert.equal(sectionProfile(stepped,{x:0,y:6,z:7}).external,true);assert.equal(sectionProfile(stepped,{x:2,y:6,z:7}).external,false);assert.throws(()=>sectionProfile(stepped,{x:1,y:6,z:7}));
const tapered=walls(body,0,10,[[3,3],[3,11],[17,11],[17,3]]);assert.equal(area(sectionProfile(tapered,{x:2.5,y:6,z:5}).loop),-135);
const two=[...walls(body,0,10),...walls(body.map(([x,y])=>[x+30,y]),0,10)];assert.equal(sectionLoops(two,5).length,2);assert.ok(sectionProfile(two,{x:32,y:6,z:5}).loop.every(p=>p[0]>=32));console.log('PASS stepped A/B sections, outer wall selection, taper and disconnected cavities');

assert.deepEqual(rimOffsets(false,1.5,0.2),[-0.2,-1.7]);assert.deepEqual(rimOffsets(true,1.5,0.2),[1.7,0.2]);assert.deepEqual(rimOffsets(true,1.5,0),[1.5,0]);
const ext=walls([...head].reverse(),0,10);assert.equal(sectionProfile(ext,{x:7,y:15,z:5}).external,true);assert.equal(area(sectionProfile(ext,{x:7,y:15,z:5}).loop),196);console.log("PASS external concave contour, signed offsets and zero clearance");

import {solidOffset} from '../src/renderer/core/rim-loop.js';
assert.equal(solidOffset(false,0.2),-0.2);assert.equal(solidOffset(true,0.2),0.2);assert.equal(solidOffset(true,0),0);console.log('PASS solid profile clearance offsets');
import {orientedProfile,rimFrame} from '../src/renderer/core/rim-loop.js';
for(const axis of ['Z','X','Y']){const frame=rimFrame(axis);const world=p=>[0,1,2].map(i=>frame.reduce((s,v,j)=>s+v[i]*p[j],0));const data=[];for(let i=0;i<stepped.length;i+=3)data.push(...world(stepped.slice(i,i+3)));const [x,y,z]=world([2,6,3]);const [nx,ny,nz]=world([1,0,0]);const profile=orientedProfile(data,{x,y,z},axis,{x:nx,y:ny,z:nz});assert.equal(area(profile.loop),-160);assert.equal(profile.z,3);assert.deepEqual(profile.frame,frame);assert.equal(profile.external,false);}
console.log('PASS explicit X/Y/Z sections and frame mapping');
