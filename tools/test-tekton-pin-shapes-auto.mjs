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
const {autoTransferTarget,autoTransferAnchor}=await import('../src/renderer/core/pin-transfer.js');
const {linkFrame,findPinLink,matingMatrix}=await import('../src/renderer/core/pin-links.js');
const {registerCut,addPinPair,pinSpec}=await import('../src/renderer/core/pins.js');
const {pinFrustum}=await import('../src/renderer/core/pin-profile.js');
const params1={...pinDefaults,shape:'round',diameter:4,length:4};
const params2={...pinDefaults,shape:'square',diameter:4,length:4};
const params3={...pinDefaults,shape:'pyramid',diameter:4,length:4,taper:7};
for(const params of [params1,params2,params3]){
 const s=pinSpec(params),g=pinFrustum(new THREE.Matrix4(),{x:0,y:0},1,0,s.length,s.r,s.tip,0,s.shape);
 g.computeBoundingBox();const size=g.boundingBox.getSize(new THREE.Vector3());
 assert.ok(Math.abs(size.x-4)<1e-5&&Math.abs(size.y-4)<1e-5);
 const m=ops.soupToMesh(g.toNonIndexed().attributes.position.array);assert.ok(ops.edgeTable(m).cnt.every(c=>c===2));g.dispose();
}
assert.equal(pinSpec(params2).slope,0);assert.ok(pinSpec(params3).tip<2);
console.log('PASS round and across-flats square sizes, straight square and tapered pyramid');
for(const [x,y,params] of [[-10,-6,params1],[8,-5,params2],[-3,8,params3]])pattern.push(validatePinPlacement(source,{x,y},params,pattern));
let [aa,bb]=applyTransfer(source,target,pattern,{x:2,y:-1},37);
let nodes=[aa,bb],lookup=id=>nodes.find(n=>n.id===id);
const tipHit=(n,l)=>{const f=linkFrame(n,l),point=new THREE.Vector3(0,0,l.params.length).applyMatrix4(f),normal=new THREE.Vector3().setFromMatrixColumn(f,2);return hitAt(n,sceneMesh(n),point,normal);};
for(const l of aa.pinLinks){const m=findPinLink(tipHit(aa,l),lookup);assert.ok(m);assert.equal(m.pin.id,l.id);}
const pose=matingMatrix(findPinLink(tipHit(aa,aa.pinLinks[0]),lookup));
function collisionVolume(a,b,matrix){
 const sa=ops.meshToSolid(ops.nodeToMesh(a)),sb=ops.meshToSolid(ops.nodeToMesh({...b,matrix})),c=sa.intersect(sb),v=c.volume();c.delete();sa.delete();sb.delete();return v;
}
assert.ok(collisionVolume(aa,bb,pose.toArray())<.001);
console.log('PASS mixed shapes transferred at 37 degrees, identification and mating without volume collision');
// Choose a flat area free of sockets on the receiver after independently
// moving both nodes; auto transfer should find the original mating object.
const amove=new THREE.Matrix4().makeRotationX(.4).setPosition(11,7,3),bmove=new THREE.Matrix4().makeRotationZ(.8).setPosition(-9,18,5);
aa.matrix=amove.clone().multiply(new THREE.Matrix4().fromArray(aa.matrix)).toArray();
bb.matrix=bmove.clone().multiply(new THREE.Matrix4().fromArray(bb.matrix)).toArray();
let meshes=new Map(nodes.map(n=>[n.id,sceneMesh(n)]));
const receiverFrame=bmove.clone().multiply(target.frame);
let sf,tf,reversePattern;
for(const [x,y] of [[0,12],[12,10],[-12,-10],[0,-12],[12,-10],[-12,10]]){
 const point=new THREE.Vector3(x,y,0).applyMatrix4(receiverFrame),normal=new THREE.Vector3().setFromMatrixColumn(receiverFrame,2);
 try{
   sf=transferFace(hitAt(bb,meshes.get(bb.id),point,normal));tf=autoTransferTarget(sf,lookup,id=>meshes.get(id));
   if(!tf)continue;
   const q=validatePinPlacement(sf,{x:0,y:0},{...params3,diameter:3,length:3},[]);
   if(fitsSockets(tf,[q])){reversePattern=[q];break;}
 }catch{}
}
assert.ok(tf&&reversePattern,'automatic existing socket relationship not found');
assert.equal(tf.node.id,aa.id);
const [newB,newA]=applyTransfer(sf,tf,reversePattern,autoTransferAnchor(reversePattern),0);
nodes=[newA,newB];assert.equal(newB.pinLinks.length,4);assert.equal(newA.pinLinks.length,4);
const oldPin=newA.pinLinks.find(l=>l.role==='pin'),newPin=newB.pinLinks.find(l=>l.role==='pin');
const forward=matingMatrix(findPinLink(tipHit(newA,oldPin),lookup));
const reverse=matingMatrix(findPinLink(tipHit(newB,newPin),lookup));
assert.ok(collisionVolume(newA,newB,forward.toArray())<.001);
assert.ok(collisionVolume(newB,newA,reverse.toArray())<.001);
console.log('PASS reverse pin automatically aligned to existing socket face after independent moves; both directions interlock');
// Plane cut pairs can also use each new shape.
for(const params of [params2,params3]){
 let pair=ops.planeCut(ops.nodeToMesh(box(30,30,30)),[0,0,1],0,{keep:'both'}).map(x=>ops.meshNode(x));
 registerCut(pair,new THREE.Matrix4());pair=addPinPair(pair[0],pair[1],{x:0,y:0},params);
 assert.ok(collisionVolume(pair[0],pair[1],pair[1].matrix)<.001);
}
console.log('PASS square and truncated pyramid on Plane Cut pairs');
// Real editor auto route: the mating face is chosen at source-face selection,
// the socket is previewed immediately and Apply commits both objects.
const {Editor}=await import('../src/renderer/editor.js');
const vp={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(vp,{});ed._syncMesh=()=>{};ed.highlightFace=()=>{};
ed.doc.nodes=[aa,bb];ed.meshes=meshes;ed.selection=new Set([bb.id]);ed.history.reset(ed._snapshot());
const point=new THREE.Vector3().setFromMatrixPosition(sf.frame),normal=new THREE.Vector3().setFromMatrixColumn(sf.frame,2);
const hit=hitAt(bb,meshes.get(bb.id),point,normal);ed.pickNode=()=>hit;
ed.beginPinTransfer();ed.clickPinTransfer({});assert.ok(ed.pinTransfer.autoTarget);assert.equal(ed.pinTransfer.autoTarget.node.id,aa.id);
ed.pinTransfer.params={...reversePattern[0].params};ed.hoverPinTransfer({});assert.equal(vp.helpers.children.length,2);
ed.clickPinTransfer({});assert.equal(ed.pinTransfer.pattern.length,1);assert.equal(vp.helpers.children.length,2);assert.equal(ed.history.index,0);
const stub=()=>({nodeType:1,setAttribute(){},append(){},classList:{add(){}},remove(){}});
globalThis.document={createElement:stub,createTextNode:stub,body:stub()};
const timer=globalThis.setTimeout;globalThis.setTimeout=()=>0;
try{ed.advancePinTransfer();}finally{globalThis.setTimeout=timer;}
assert.equal(ed.tool,'select');assert.equal(ed.history.index,1);assert.equal(ed.doc.nodes[0].pinLinks.length,4);assert.equal(ed.doc.nodes[1].pinLinks.length,4);
ed.undo();assert.equal(ed.doc.nodes[0].pinLinks.length,3);assert.equal(ed.doc.nodes[1].pinLinks.length,3);
console.log('PASS automatic editor preview and one-step Apply/Undo, no second face selection');
