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

const {Editor}=await import('../src/renderer/editor.js');
const {Gizmo}=await import('../src/renderer/view/gizmo.js');
const {linkFrame,findPinLink,matingMatrix,linkedPinNodes,registerPinLink,uniformFrameScale}=await import('../src/renderer/core/pin-links.js');
const {autoTransferTarget}=await import('../src/renderer/core/pin-transfer.js');
const {cloneNode}=await import('../src/renderer/core/doc.js');
const vp={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(vp,{linkedScaling:true});ed._syncMesh=()=>{};
const params={...pinDefaults,shape:'star',diameter:5,length:4};
let a=box(),b=box(40,35,15,new THREE.Matrix4().makeRotationY(.6).setPosition(70,5,9)),c=box(40,35,15,new THREE.Matrix4().makeRotationX(.4).setPosition(-50,5,2)),other=box();
const firstSource=transferFace(topHit(a,sceneMesh(a),-8,0)),firstTarget=transferFace(topHit(b,sceneMesh(b),-8,0));
[a,b]=applyTransfer(firstSource,firstTarget,[validatePinPlacement(firstSource,{x:0,y:0},params)],{x:0,y:0},21);
const bm=sceneMesh(b),bottomPoint=new THREE.Vector3(0,0,bm.geometry.boundingBox.min.z).applyMatrix4(bm.matrixWorld),bottomNormal=new THREE.Vector3(0,0,-1).transformDirection(bm.matrixWorld);
const nextSource=transferFace(hitAt(b,bm,bottomPoint,bottomNormal)),nextTarget=transferFace(topHit(c,sceneMesh(c)));
[b,c]=applyTransfer(nextSource,nextTarget,[validatePinPlacement(nextSource,{x:0,y:0},params)],{x:0,y:0},37);
const stale=cloneNode(a,true);
ed.doc.nodes=[a,b,c,other,stale];ed.selection=new Set([b.id]);ed.history.reset(ed._snapshot());
const ids=[a,b,c].map(n=>n.id),lookup=id=>ed.node(id),initial=new Map(ed.doc.nodes.map(n=>[n.id,[...n.matrix]]));
const close=(a,b)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<1e-7));
// Linked followers must retain their own XY centre and ground clearance.
const footprint=id=>{const b=ed.bounds([lookup(id)]),c=b.getCenter(new THREE.Vector3());return [c.x,c.y,b.min.z];};
const followers=[a.id,c.id],originalFootprints=new Map(followers.map(id=>[id,footprint(id)]));
const extent=ed.bounds([b]).getSize(new THREE.Vector3()).x;
const pivot=ed.bounds([b]).min;
const resize=new THREE.Matrix4().makeTranslation(pivot.x,pivot.y,pivot.z).multiply(new THREE.Matrix4().makeScale(2,2,2)).multiply(new THREE.Matrix4().makeTranslation(-pivot.x,-pivot.y,-pivot.z));
ed.setSize('x',extent*2);
close(lookup(b.id).matrix,resize.clone().multiply(new THREE.Matrix4().fromArray(initial.get(b.id))).toArray());
for(const id of followers){
 close(footprint(id),originalFootprints.get(id));
 for(const i of [0,1,2,4,5,6,8,9,10])assert.ok(Math.abs(lookup(id).matrix[i]-initial.get(id)[i]*2)<1e-7);
}
for(const n of [other,stale])close(lookup(n.id).matrix,initial.get(n.id));
assert.deepEqual([...ed.selection],[b.id]);assert.equal(ed.history.index,1);
function checkMating(){
 for(const id of ids){
  const node=lookup(id);
  for(const l of node.pinLinks.filter(l=>l.role==='pin')){
   const f=linkFrame(node,l),point=new THREE.Vector3(0,0,l.params.length).applyMatrix4(f);
   const m=findPinLink({node,point},lookup);assert.ok(m);
   const pose=matingMatrix(m);
   const sa=ops.meshToSolid(ops.nodeToMesh(node)),sb=ops.meshToSolid(ops.nodeToMesh({...m.other,matrix:pose.toArray()})),overlap=sa.intersect(sb);
   assert.ok(overlap.volume()<.01,'mating collision '+overlap.volume());overlap.delete();sa.delete();sb.delete();
  }
 }
}
checkMating();
ed.undo();for(const id of ids)close(lookup(id).matrix,initial.get(id));
ed.redo();checkMating();for(const id of followers)close(footprint(id),originalFootprints.get(id));
console.log('PASS numerical resize follows body, legs and head; exact scale, unchanged selection, unrelated objects and copies untouched, mate/undo/redo');
ed.setSize('x',extent*.5);checkMating();for(const id of followers)close(footprint(id),originalFootprints.get(id));
for(const id of ids){const n=lookup(id);assert.ok(Math.abs(uniformFrameScale(linkFrame(n,n.pinLinks[0]))-.5)<1e-6);}
const receiver=lookup(b.id),mesh=sceneMesh(receiver);
const face=transferFace(topHit(receiver,mesh,0,-8));
assert.ok(autoTransferTarget(face,lookup,id=>sceneMesh(lookup(id))),'scaled socket should still auto-locate its mate');
console.log('PASS shrink and auto-interlock on proportionally scaled links');
const before=new Map(ed.doc.nodes.map(n=>[n.id,[...n.matrix]]));
ed.settings.linkedScaling=false;ed.setSize('x',extent*.6);
for(const id of [a.id,c.id])close(lookup(id).matrix,before.get(id));
ed.undo();ed.settings.linkedScaling=true;
const chosen=lookup(a.id);ed.selection=new Set([a.id,c.id]);const selected=ed.movableNodes();
const targets=ed.scaleTargets(selected);assert.equal(targets.nodes.length,3);
// A reciprocal extra edge closes the graph into a cycle; multiple routes must
// not scale any member again.
const third=lookup(c.id);registerPinLink(chosen,third,new THREE.Matrix4(),new THREE.Matrix4(),params);
assert.equal(linkedPinNodes(selected,lookup).nodes.length,3);
third.locked=true;
const stub=()=>({nodeType:1,setAttribute(){},append(){},classList:{add(){}},remove(){}});
globalThis.document={createElement:stub,createTextNode:stub,body:stub()};
const timer=globalThis.setTimeout;globalThis.setTimeout=()=>0;
try{assert.equal(ed.scaleTargets([chosen]),null);}finally{globalThis.setTimeout=timer;}
third.locked=false;
console.log('PASS toggle off, duplicate selection, cycles, and locked object guard');
// Exercise the actual drag method without rendering. Repeated pointer moves
// must always start from the original matrices, not compound the scale.
ed.doc.workplane.snap=0;ed.selection=new Set([b.id]);const dragBox=ed.bounds([lookup(b.id)]),size=dragBox.getSize(new THREE.Vector3());
let dragMove;const g={editor:ed,box:dragBox,_drag(e,kind,move){dragMove=move;}};
ed.planePoint=ev=>new THREE.Vector3(dragBox.min.x+ev.factor*size.x,dragBox.min.y,dragBox.min.z);
const dragBefore=new Map(ids.map(id=>[id,[...lookup(id).matrix]])),dragFootprints=new Map(followers.map(id=>[id,footprint(id)]));
Gizmo.prototype._scaleDrag.call(g,{}, {x:1});
dragMove({factor:1.5});for(const id of followers)close(footprint(id),dragFootprints.get(id));
dragMove({factor:2});
for(const id of ids){const n=lookup(id),orig=new THREE.Matrix4().fromArray(dragBefore.get(id));for(const i of [0,1,2,4,5,6,8,9,10])assert.ok(Math.abs(n.matrix[i]-orig.elements[i]*2)<1e-7);}
for(const id of followers)close(footprint(id),dragFootprints.get(id));
dragMove({factor:1});for(const id of ids)close(lookup(id).matrix,dragBefore.get(id));
console.log('PASS live handle drag preserves follower positions, scales from original matrices, and returns exactly to original size');

// Exercise custom workplane and one-shot scale route (also used by Units).
ed.frame.makeRotationZ(.47).setPosition(12,20,4);ed.frameInv.copy(ed.frame).invert();
ed.selection=new Set([a.id]);
const customFollowers=[b.id,c.id],customFootprints=new Map(customFollowers.map(id=>[id,footprint(id)]));
const pre=ed.bounds([lookup(a.id)]).getSize(new THREE.Vector3()).x;
ed.setSize('x',pre*1.5,true,true);
for(const id of customFollowers)close(footprint(id),customFootprints.get(id));
assert.ok(Math.abs(ed.bounds([lookup(a.id)]).getSize(new THREE.Vector3()).x-pre*1.5)<1e-7);
console.log('PASS scaling from an end part in a rotated workplane preserves other parts’ positions');
const appCode=readFileSync(new URL('../src/renderer/app.js',import.meta.url),'utf8');
assert.match(appCode,/tb\('linkedScale'/);assert.match(appCode,/patchSettings\(\{linkedScaling:!this.settings.linkedScaling\}\)/);
console.log('PASS toolbar toggle and persisted preference wiring');
