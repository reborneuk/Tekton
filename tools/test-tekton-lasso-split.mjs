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



const {prepareLasso,snapLassoVertex,lassoPath,lassoSurfaceSegment,splitLasso,splitLassoSmooth,autoLassoView}=await import('../src/renderer/core/lasso-split.js');
function makeLoop(P,points){
 const anchors=points.map(p=>snapLassoVertex(P,p)),loop=[anchors[0]];
 for(let i=1;i<=anchors.length;i++){
  const path=lassoPath(P,loop.at(-1),anchors[i%anchors.length],new Set(loop));
  loop.push(...path.slice(1));
 }
 loop.pop();return loop;
}
const sphere=ops.soupToMesh(new THREE.SphereGeometry(20,64,40).toNonIndexed().attributes.position.array);
const P=prepareLasso(sphere);
const pts=Array.from({length:24},(_,i)=>{const a=i*Math.PI*2/24,z=3+3*Math.sin(a*2),r=Math.sqrt(400-z*z);return new THREE.Vector3(r*Math.cos(a),r*Math.sin(a),z);});
const loop=makeLoop(P,pts),result=splitLasso(P,loop,{smoothing:.8});
assert.equal(result.parts.length,2);assert.ok(result.parts.every(m=>ops.edgeTable(m).cnt.every(n=>n===2)));
assert.ok(Math.abs(result.parts.reduce((s,m)=>s+ops.signedVolume(m),0)-ops.signedVolume(P.mesh))<.1);
assert.ok(result.capGeo.attributes.position.count>loop.length*3);result.capGeo.dispose();
console.log('PASS nonplanar closed contour, shared smoothed cap, exact complementary watertight parts');
const cube=ops.soupToMesh(new THREE.BoxGeometry(20,20,20).toNonIndexed().attributes.position.array);
const Q=prepareLasso(cube),cpts=[[-10,-10,0],[0,-10,0],[10,-10,0],[10,0,0],[10,10,0],[0,10,0],[-10,10,0],[-10,0,0]].map(p=>new THREE.Vector3(...p));
const cloop=makeLoop(Q,cpts),split=splitLasso(Q,cloop);
assert.ok(split.parts.every(m=>Math.abs(ops.signedVolume(m)-4000)<1e-3));
split.capGeo.dispose();assert.throws(()=>splitLasso(Q,[cloop[0],cloop[1],cloop[0]]),/simple closed/);
console.log('PASS coarse cube refinement, collinear boundary vertices, planar volume and invalid-loop guard');
// Reproduce the reported cylinder: sparse anchors through triangle interiors,
// an exactly level cut, then an intentionally nonplanar one.
const cylinder=ops.soupToMesh(new THREE.CylinderGeometry(15,15,30,32).rotateX(Math.PI/2).toNonIndexed().attributes.position.array);
const C=prepareLasso(cylinder),r=15,angleStep=2*Math.PI/32;
const cylinderPoints=fn=>Array.from({length:12},(_,i)=>{
 const a=(i+.37)*2*Math.PI/12,sector=Math.floor(a/angleStep),mid=(sector+.5)*angleStep,rr=r*Math.cos(angleStep/2)/Math.cos(a-mid);
 return new THREE.Vector3(rr*Math.cos(a),rr*Math.sin(a),fn(a));
});
// Off-grid path endpoints and exact surface-plane intersections: no
// vertical stairs on a sparsely triangulated cylinder, even on a slope.
const makeAnchor=p=>{const angle=Math.atan2(p.y,p.x),sector=Math.floor(angle/angleStep),mid=(sector+.5)*angleStep;return {point:p,normal:new THREE.Vector3(Math.cos(mid),Math.sin(mid),0)};};
for(const fn of [()=>2.37,a=>1+2*Math.sin(2*a)]){
 const anchors=cylinderPoints(fn).map(makeAnchor);
 for(let i=0;i<anchors.length;i++){
  const a=anchors[i],b=anchors[(i+1)%anchors.length],guide=lassoSurfaceSegment(C,a,b);
  assert.ok(guide[0].distanceTo(a.point)<1e-8&&guide.at(-1).distanceTo(b.point)<1e-8);
  const low=Math.min(a.point.z,b.point.z),high=Math.max(a.point.z,b.point.z);
  assert.ok(guide.every(p=>p.z>=low-.03&&p.z<=high+.03),'no vertical detour');
  const distance=guide.slice(1).reduce((sum,p,j)=>sum+p.distanceTo(guide[j]),0);
  assert.ok(distance<a.point.distanceTo(b.point)*1.08,'take the short surface route');
  const plane=new THREE.Plane().setFromNormalAndCoplanarPoint(b.point.clone().sub(a.point).cross(a.normal.clone().add(b.normal)).normalize(),a.point);
  assert.ok(guide.every(p=>Math.abs(plane.distanceToPoint(p))<1e-4));
 }
}
console.log('PASS continuous cylinder guides cross triangle interiors, preserve exact clicks and avoid vertical/backtracking detours');
const level=2.37,flat=cylinderPoints(()=>level),flatLoop=makeLoop(C,flat),flatCut=splitLassoSmooth(C,flatLoop,flat);
assert.ok(flatCut.parts.every(m=>ops.edgeTable(m).cnt.every(n=>n===2)));
for(const m of flatCut.parts){
 const zs=Array.from(m.v).filter((_,i)=>i%3===2),middle=zs.filter(z=>Math.abs(z)<14.99);
 assert.ok(middle.length>0);assert.ok(middle.every(z=>Math.abs(z-level)<2e-4),'planar seam must not inherit the stepped surface mesh');
}
assert.ok(Math.abs(flatCut.parts.reduce((s,m)=>s+ops.signedVolume(m),0)-ops.signedVolume(cylinder))<.1);
flatCut.capGeo.dispose();
const wave=cylinderPoints(a=>1+2*Math.sin(2*a)),waveLoop=makeLoop(C,wave),waveCut=splitLassoSmooth(C,waveLoop,wave,{smoothing:1});
assert.ok(waveCut.parts.every(m=>ops.edgeTable(m).cnt.every(n=>n===2)));
assert.ok(Math.abs(waveCut.parts.reduce((s,m)=>s+ops.signedVolume(m),0)-ops.signedVolume(cylinder))<.1);
const cap=waveCut.capGeo.attributes.position;let nearCentre=0;
for(let i=0;i<cap.count;i++)if(Math.hypot(cap.getX(i),cap.getY(i))<2){nearCentre++;assert.ok(Math.abs(cap.getZ(i)-1)<.25);}
assert.ok(nearCentre>0);waveCut.capGeo.dispose();
console.log('PASS cylinder seam exact at off-grid level, nonplanar cut blends to smooth common centre and conserves volume');
const sphereCut=splitLassoSmooth(P,loop,pts,{smoothing:.8});
assert.ok(sphereCut.parts.every(m=>ops.edgeTable(m).cnt.every(n=>n===2)));sphereCut.capGeo.dispose();
console.log('PASS smooth cutter on curved sphere');
// Dense, irregular contours no longer need distinct snapped vertices.
const dense=Array.from({length:28},(_,i)=>{
 const a=(i===9?8.025:i+.15)*Math.PI*2/28,sector=Math.floor(a/angleStep),mid=(sector+.5)*angleStep,rr=r*Math.cos(angleStep/2)/Math.cos(a-mid);
 // The close pair is intentionally ordered below.
 return new THREE.Vector3(rr*Math.cos(a),rr*Math.sin(a),1+2*Math.sin(2*a)+.4*Math.cos(3*a));
});
dense[9]=dense[8].clone().lerp(dense[10],.025);
// Project the close point back to the exact cylinder face.
const d9=dense[9],a9=Math.atan2(d9.y,d9.x),mid9=(Math.floor(a9/angleStep)+.5)*angleStep,rr9=r*Math.cos(angleStep/2)/Math.cos(a9-mid9);
d9.x=rr9*Math.cos(a9);d9.y=rr9*Math.sin(a9);
const denseAnchors=dense.map(makeAnchor),continuous=prepareLasso(cylinder,{continuous:true});
assert.equal(continuous.mesh,cylinder);assert.equal(continuous.neighbors,undefined);
const denseGuide=denseAnchors.flatMap((a,i)=>{const g=lassoSurfaceSegment(continuous,a,denseAnchors[(i+1)%denseAnchors.length]);return i?g.slice(1):g;});
assert.equal(snapLassoVertex(C,dense[8]),snapLassoVertex(C,dense[9]),'reproduce two clicks in one legacy mesh cell');
const denseCut=splitLassoSmooth(continuous,null,dense,{guide:denseGuide});
assert.ok(denseCut.parts.every(m=>ops.edgeTable(m).cnt.every(n=>n===2)));
assert.ok(Math.abs(denseCut.parts.reduce((s,m)=>s+ops.signedVolume(m),0)-ops.signedVolume(cylinder))<.1);
denseCut.capGeo.dispose();
assert.throws(()=>splitLassoSmooth(continuous,null,dense,{guide:denseGuide.map(p=>p.clone().add(new THREE.Vector3(0,0,8)))}),/leave the drawn contour/);
console.log('PASS 28-point cylinder closes with same-cell anchors; rejects unrelated seam');
const view=autoLassoView(0,Math.PI/2,{point:new THREE.Vector3(1,0,0),normal:new THREE.Vector3(1,0,0)},{point:new THREE.Vector3(.7,.7,0),normal:new THREE.Vector3(.7,.7,0)},1);
assert.ok(view.theta>0&&view.theta<=Math.PI/15+1e-8);
console.log('PASS bounded auto orbit follows surface progression');
// Actual editor click and preview route, including cleanup and one history step.
const {Editor}=await import('../src/renderer/editor.js');
const vp={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){},theta:0,phi:Math.PI/2,animateTo(view){this.theta=view.theta;this.phi=view.phi;this.rotated=(this.rotated||0)+1;}};
const ed=new Editor(vp,{});ed._syncMesh=()=>{};
const node=ops.meshNode(cube,{name:'Cube',color:'#ff0000'}),mesh=sceneMesh(node);
ed.doc.nodes=[node];ed.meshes.set(node.id,mesh);ed.selection=new Set([node.id]);ed.history.reset(ed._snapshot());
const stub=()=>({nodeType:1,setAttribute(){},append(){},classList:{add(){}},remove(){}});
globalThis.document={createElement:stub,createTextNode:stub,body:stub()};
const timer=globalThis.setTimeout;globalThis.setTimeout=()=>0;
function clickLocal(x,y,z,n){
 const pt=new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrixWorld),normal=new THREE.Vector3(...n).transformDirection(mesh.matrixWorld);
 const hit=hitAt(node,mesh,pt,normal);ed.pickNode=()=>hit;ed._leftDown({});
}
try{
 ed.beginLassoSplit();assert.ok(ed.lassoSplit);
 const p=ed.lassoSplit,b=mesh.geometry.boundingBox,z=(b.min.z+b.max.z)/2;
 p.autoRotate=true;
 clickLocal(0,b.min.y,z,[0,-1,0]);
 clickLocal(b.max.x,0,z,[1,0,0]);
 clickLocal(0,b.max.y,z,[0,1,0]);
 clickLocal(b.min.x,0,z,[-1,0,0]);
 assert.equal(p.anchors.length,4);assert.equal(p.guides.length,3);assert.ok(p.helpers.some(h=>h.isPoints&&h.material.color.getHex()===0xff47c8&&h.material.size===12));assert.ok(vp.rotated>0);p.undoPoint();assert.equal(p.anchors.length,3);
 clickLocal(b.min.x,0,z,[-1,0,0]);
 // Mid-face points on a cuboid need corner points for a horizontal loop.
 p.undoPoint();p.undoPoint();p.undoPoint();p.undoPoint();
 assert.equal(p.anchors.length,0);assert.equal(p.guides.length,0);
 // Points slightly away from each corner, on both adjoining faces.
 for(const [x,y,n] of [[-9.5,-10,[0,-1,0]],[9.5,-10,[0,-1,0]],[10,-9.5,[1,0,0]],[10,9.5,[1,0,0]],[9.5,10,[0,1,0]],[-9.5,10,[0,1,0]],[-10,9.5,[-1,0,0]],[-10,-9.5,[-1,0,0]]])clickLocal(x,y,z,n);
 p.close();assert.ok(p.result,p.error);assert.equal(mesh.visible,false);assert.equal(ed.history.index,0);
 p.setKeep('selected');assert.ok(p.result);p.setKeep('both');p.swap();p.swap();
 p.reopen();assert.equal(p.closedGuide,null);assert.equal(mesh.visible,true);assert.equal(p.result,null);p.close();assert.ok(p.result,p.error);
 ed.setTool('select');assert.equal(mesh.visible,true);assert.equal(vp.helpers.children.length,0);assert.equal(ed.history.index,0);
 ed.beginLassoSplit();const q=ed.lassoSplit;
 for(const [x,y,n] of [[-9.5,-10,[0,-1,0]],[9.5,-10,[0,-1,0]],[10,-9.5,[1,0,0]],[10,9.5,[1,0,0]],[9.5,10,[0,1,0]],[-9.5,10,[0,1,0]],[-10,9.5,[-1,0,0]],[-10,-9.5,[-1,0,0]]])clickLocal(x,y,z,n);
 clickLocal(-9.5,-10,z,[0,-1,0]);assert.ok(q.result,q.error);q.apply();assert.equal(ed.doc.nodes.length,2);assert.equal(ed.history.index,1);assert.equal(vp.helpers.children.length,0);
 ed.undo();assert.equal(ed.doc.nodes.length,1);assert.equal(ed.doc.nodes[0].id,node.id);
 console.log('PASS real editor surface clicks, auto orbit, point undo, keep/swap, preview cleanup, cancel, apply and document undo');
}finally{globalThis.setTimeout=timer;}
