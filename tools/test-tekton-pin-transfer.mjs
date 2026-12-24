import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
// Resolve Vite's WASM URL import in a plain Node regression run.
const wasm='data:application/wasm;base64,'+readFileSync(new URL('../node_modules/manifold-3d/manifold.wasm',import.meta.url)).toString('base64');
registerHooks({resolve(s,c,next){if(s==='manifold-3d/manifold.wasm?url')return {url:'data:text/javascript,export default '+JSON.stringify(wasm),shortCircuit:true};if(/\.woff2?(\?(url|inline))?$/.test(s))return {url:"data:text/javascript,export default ''",shortCircuit:true};return next(s,c);},load(u,c,next){if(/\.woff2?(\?(url|inline))?$/.test(u))return {format:"module",source:"export default ''",shortCircuit:true};return next(u,c);}});
const {initSolid}=await import('../src/renderer/core/solid.js');
globalThis.window={};
const ops=await import('../src/renderer/core/meshops.js');
const {getGeometry}=await import('../src/renderer/core/geometry.js');
const {pinDefaults}=await import('../src/renderer/core/pins.js');
const {transferFace,transferPoint,validatePinPlacement,transferredPattern,fitsSockets,applyTransfer}=await import('../src/renderer/core/pin-transfer.js');
assert.equal(await initSolid(),true);
function box(w=40,h=35,d=15,transform=new THREE.Matrix4()){
 const geo=new THREE.BoxGeometry(w,h,d).toNonIndexed();
 const node=ops.meshNode(ops.soupToMesh(geo.attributes.position.array),{name:'Test block',color:'#ff0000'});
 node.matrix=transform.clone().multiply(new THREE.Matrix4().fromArray(node.matrix)).toArray();
 return node;
}
function sceneMesh(node){
 const mesh=new THREE.Mesh(getGeometry(node),new THREE.MeshBasicMaterial());
 mesh.matrixAutoUpdate=false;mesh.matrix.fromArray(node.matrix);mesh.updateMatrixWorld(true);return mesh;
}
function hitAt(node,mesh,world,normal){
 const ray=new THREE.Raycaster(world.clone().addScaledVector(normal,30),normal.clone().negate());
 const hit=ray.intersectObject(mesh)[0];assert.ok(hit);
 return {node,mesh,point:hit.point,faceIndex:hit.faceIndex,normal:hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize()};
}
function topHit(node,mesh,x=0,y=0){
 const z=mesh.geometry.boundingBox.max.z,point=new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld);
 const normal=new THREE.Vector3(0,0,1).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize();
 return hitAt(node,mesh,point,normal);
}
const a=box(),b=box(45,40,15,new THREE.Matrix4().makeRotationY(.6).multiply(new THREE.Matrix4().makeRotationZ(.23)).setPosition(70,5,9));
const am=sceneMesh(a),bm=sceneMesh(b);
const source=transferFace(topHit(a,am)),target=transferFace(topHit(b,bm));
const pattern=[];
for(const [x,y,diameter,length] of [[-10,-6,4,4],[8,-5,6,5],[-3,8,5,6]])pattern.push(validatePinPlacement(source,{x,y},{...pinDefaults,diameter,length},pattern));
assert.throws(()=>validatePinPlacement(source,{x:19,y:0},pinDefaults,pattern),/boundary/);
assert.throws(()=>validatePinPlacement(source,{x:-10,y:-6},pinDefaults,pattern),/separation/);
assert.ok(transferPoint(source,topHit(a,am,5,4)));
const original=JSON.stringify(pattern),anchor={x:2,y:-1},angle=37;
const sockets=transferredPattern(pattern,anchor,angle);assert.equal(JSON.stringify(pattern),original);
for(let i=0;i<3;i++)for(let j=0;j<3;j++){
 const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 assert.ok(Math.abs(d(pattern[i],pattern[j])-d(sockets[i],sockets[j]))<1e-8);
 assert.deepEqual(sockets[i].params,pattern[i].params);
}
const orient=p=>(p[1].x-p[0].x)*(p[2].y-p[0].y)-(p[1].y-p[0].y)*(p[2].x-p[0].x);
assert.ok(orient(pattern)*orient(sockets)<0);assert.ok(fitsSockets(target,sockets));
assert.ok(!fitsSockets(target,transferredPattern(pattern,{x:30,y:0},angle)));
console.log('PASS asymmetrical rigid mirrored pattern, dimensions locked, edge and overlap rejection');
const [aa,bb]=applyTransfer(source,target,pattern,anchor,angle);
const volume=n=>{const s=ops.meshToSolid(ops.nodeToMesh(n));assert.ok(s);const v=s.volume();s.delete();return v;};
assert.ok(volume(aa)>volume(a));assert.ok(volume(bb)<volume(b));assert.equal(aa.id,a.id);assert.equal(bb.id,b.id);
for(const n of [aa,bb])assert.ok(ops.edgeTable(ops.nodeToMesh(n)).cnt.every(c=>c===2));
// Physically bring the source face to the target face, applying the same rigid
// rotation and flip used for socket placement. Actual 3D volumes must not collide.
const c=pattern.reduce((s,p)=>({x:s.x+p.x/3,y:s.y+p.y/3}),{x:0,y:0});
const transform=target.frame.clone().multiply(new THREE.Matrix4().makeTranslation(anchor.x,anchor.y,0)).multiply(new THREE.Matrix4().makeRotationZ(angle*Math.PI/180)).multiply(new THREE.Matrix4().makeRotationX(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(-c.x,-c.y,0)).multiply(source.inv);
const placed={...aa,matrix:transform.multiply(new THREE.Matrix4().fromArray(aa.matrix)).toArray()};
const sa=ops.meshToSolid(ops.nodeToMesh(placed)),sb=ops.meshToSolid(ops.nodeToMesh(bb)),collision=sa.intersect(sb);
assert.ok(collision.volume()<.001,'collision '+collision.volume());collision.delete();sa.delete();sb.delete();
console.log('PASS watertight booleans on independently rotated objects; actual mating has no volume collision');
const thin=box(45,40,3),tm=sceneMesh(thin),tf=transferFace(topHit(thin,tm));
assert.throws(()=>applyTransfer(source,tf,pattern,{x:0,y:0},0),/material/);
assert.throws(()=>applyTransfer(source,target,pattern,{x:30,y:0},angle),/does not fit/);
console.log('PASS back-wall breakout and whole-pattern fit rejection');
// Actual editor session with a headless viewport. Geometry stays unmodified
// until the pattern is confirmed; cancel and undo are atomic.
const {Editor}=await import('../src/renderer/editor.js');
const viewport={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(viewport,{});ed._syncMesh=()=>{};ed.highlightFace=()=>{};
ed.doc.nodes=[a,b];ed.selection=new Set([a.id]);ed.meshes.set(a.id,am);ed.meshes.set(b.id,bm);ed.history.reset(ed._snapshot());
let hit=topHit(a,am);ed.pickNode=()=>hit;
const stub=()=>({nodeType:1,setAttribute(){},append(){},classList:{add(){}},remove(){}});
globalThis.document={createElement:stub,createTextNode:stub,body:stub()};
const timer=globalThis.setTimeout;globalThis.setTimeout=()=>0;
try{
 ed.beginPinTransfer();assert.equal(ed.pinTransfer.stage,0);ed.clickPinTransfer({});assert.equal(ed.pinTransfer.stage,1);
 hit=topHit(a,am,-8,-4);ed.hoverPinTransfer({});assert.equal(viewport.helpers.children.length,1);
 ed.clickPinTransfer({});assert.equal(ed.pinTransfer.pattern.length,1);
 hit=topHit(a,am,8,6);ed.clickPinTransfer({});assert.equal(ed.pinTransfer.pattern.length,2);assert.equal(ed.history.index,0);
 hit=topHit(b,bm);ed.clickPinTransfer({});assert.equal(ed.pinTransfer.stage,3);assert.equal(viewport.helpers.children.length,4);
 ed.pinTransfer.angle=25;ed.refreshPinTransferPreview();assert.equal(viewport.helpers.children.length,4);
 ed.clickPinTransfer({});assert.equal(ed.tool,'select');assert.equal(ed.history.index,1);assert.equal(viewport.helpers.children.length,0);
 assert.ok(volume(ed.node(a.id))>volume(a));assert.ok(volume(ed.node(b.id))<volume(b));
 ed.undo();assert.equal(ed.history.index,0);assert.ok(Math.abs(volume(ed.node(a.id))-volume(a))<.001);assert.ok(Math.abs(volume(ed.node(b.id))-volume(b))<.001);
 ed.redo();assert.ok(volume(ed.node(a.id))>volume(a));assert.ok(volume(ed.node(b.id))<volume(b));
 ed.undo();ed.select([a.id]);ed.beginPinTransfer();hit=topHit(ed.node(a.id),am);ed.clickPinTransfer({});ed.clickPinTransfer({});assert.equal(ed.pinTransfer.pattern.length,1);
 ed.setTool('select');assert.equal(viewport.helpers.children.length,0);assert.equal(ed.history.index,0);
}finally{globalThis.setTimeout=timer;}
console.log('PASS direct receiving-face selection, live preview, rotation, one-step undo/redo, cancel without geometry change');
