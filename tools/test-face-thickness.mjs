import assert from 'node:assert/strict';
import fs from 'node:fs';
import {localThickness,formatThickness} from '../src/renderer/core/face-thickness.mjs';
const hit=(distance,dot)=>({distance,dot});
const eq=(crossings,want)=>assert.equal(localThickness(crossings),want);
eq([hit(0,-1),hit(2,1)],2);
eq([hit(0,-1),hit(1.75,1),hit(36.1,-1),hit(38,1)],1.75);
eq([hit(0,-1),hit(0,-1),hit(2,1),hit(2.000001,1)],2);
eq([hit(20,1),hit(0,-1),hit(2,1),hit(18,-1)],2);
eq([hit(0,-1),hit(0.5,0),hit(1.25,1)],1.25);
eq([hit(-0.000001,-1),hit(0.000001,-1),hit(2,1)],2);
eq([hit(0,-1),hit(0.000001,1)],null);
eq([hit(0,-1),hit(4,-1),hit(6,1)],null);
eq([hit(0,-1),hit(4,1),hit(4,-1),hit(6,1)],null);
eq([hit(0,-1)],null);
eq([hit(0,1),hit(2,-1)],null);
eq([hit(2,1)],null);
eq([hit(0,-1),hit(Infinity,1),hit(NaN,1)],null);
assert.equal(formatThickness(2),'2 mm');assert.equal(formatThickness(1.750),'1.75 mm');assert.equal(formatThickness(0.005),'0.005 mm');assert.equal(formatThickness(0.00001),'0.00001 mm');
// Independent plane ray intersections on analytically transformed walls:
// signed world-space distances must remain valid after rotation and scale.
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const add=(a,b,k=1)=>a.map((x,i)=>x+k*b[i]);
const unit=a=>a.map(x=>x/Math.hypot(...a));
const normal=unit([1,2,3]),inward=normal.map(x=>-x),start=[12,-6,7];
const offset=1e-4,origin=add(start,normal,offset);
const planes=[{d:0,s:-1},{d:3.5,s:1},{d:60,s:-1},{d:63.5,s:1}];
const samples=planes.map(({d,s})=>{
 const point=add(start,inward,d),n=inward.map(x=>x*s);
 const t=dot(add(point,origin,-1),n)/dot(inward,n);
 return hit(dot(add(add(origin,inward,t),start,-1),inward),dot(n,inward));
});
assert.ok(Math.abs(localThickness(samples)-3.5)<1e-10);
// A sloping inner face: local thickness along the clicked outer normal varies.
const slope=unit([0.5,0,1]);
for(const x of [0,2,6]){
 const pos=[x,0,0],dir=[0,0,-1],plane=[0,0,-4];
 const t=dot(add(plane,pos,-1),slope)/dot(dir,slope);
 eq([hit(0,-1),hit(t,1)],4+0.5*x);
}
// Controller routing/cleanup stays read-only and uses the picked mesh.
const editor=fs.readFileSync(new URL('../src/renderer/editor.js',import.meta.url),'utf8');
const view=fs.readFileSync(new URL('../src/renderer/view/face-thickness.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/renderer/app.js',import.meta.url),'utf8');
assert.match(editor,/if \(this.tool === 'faceThickness'\) return this.faceThickness\?\.hover\(e\)/);
assert.match(editor,/if \(this.tool==='faceThickness'\)return this.faceThickness\?\.click\(e\)/);
assert.match(editor,/if\(this.tool==='faceThickness'\)this.faceThickness\?\.clear\(\)/);
assert.match(view,/side:THREE.DoubleSide/);
assert.match(view,/this.proxy.matrixWorld.copy\(mesh.matrixWorld\)/);
assert.match(view,/getNormalMatrix\(mesh.matrixWorld\)/);
assert.doesNotMatch(view,/\.commit\(|\.replaceNodes\(|\.addNode\(/);
assert.match(app,/tb\('faceThickness', 'ruler'.*'Face Thickness'\)/);
console.log('PASS solid, hollow wall, duplicate intersections, tangencies, open and ambiguous surfaces, rotated/scaled wall, tapered wall, formatting and read-only tool wiring.');
