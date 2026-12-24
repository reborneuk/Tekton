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
const {magnetDefaults,magnetSpec,magnetGeometry,magnetHit,readMagnetSettings,saveMagnetSettings}=await import('../src/renderer/core/magnet-profile.js');
const {applyMagnets,validateMagnetPlacement}=await import('../src/renderer/core/magnets.js');
const {linkFrame,findPinLink,matingMatrix,socketHighlight,linkedPinNodes}=await import('../src/renderer/core/pin-links.js');
const {newDoc,serializeDoc,deserializeDoc}=await import('../src/renderer/core/doc.js');
const circ={...magnetDefaults},rect={...magnetDefaults,shape:'rectangle',width:8,height:4,thickness:3,setback:.5};
const a=box(),b=box(45,40,15,new THREE.Matrix4().makeRotationY(.6).setPosition(70,5,9));
let af=transferFace(topHit(a,sceneMesh(a))),bf=transferFace(topHit(b,sceneMesh(b)));
const p1=validateMagnetPlacement(af,{x:-8,y:-5},circ),p2=validateMagnetPlacement(af,{x:8,y:5},rect,[p1]);
assert.throws(()=>validateMagnetPlacement(af,{x:-8,y:-5},rect,[p1]),/separation/);
assert.throws(()=>validateMagnetPlacement(af,{x:19,y:0},circ),/boundary/);
const volume=n=>{const s=ops.meshToSolid(ops.nodeToMesh(n));try{return s.volume();}finally{s.delete();}};
const [single]=applyMagnets(af,null,[p1,p2]);
const cSpec=magnetSpec(circ),rSpec=magnetSpec(rect);
const expected=(64/2)*cSpec.x*cSpec.x*Math.sin(Math.PI*2/64)*cSpec.depth+4*rSpec.x*rSpec.y*rSpec.depth;
assert.ok(Math.abs(volume(a)-volume(single)-expected)<.01);
assert.ok(single.magnetRecesses);assert.equal(single.pinLinks,undefined);
const thin=box(30,30,2),tf=transferFace(topHit(thin,sceneMesh(thin)));
assert.throws(()=>applyMagnets(tf,null,[validateMagnetPlacement(tf,{x:0,y:0},rect)]),/Not enough material/);
console.log('PASS exact circular and rectangular recess volumes, flush/setback depth, overlap and wall rejection');
let [aa,bb]=applyMagnets(af,bf,[p1,p2],{x:2,y:-1},37);
assert.ok(Math.abs(volume(a)-volume(aa)-expected)<.01);
assert.ok(Math.abs(volume(b)-volume(bb)-expected)<.01);
const doc=newDoc();doc.nodes=[aa,bb];[aa,bb]=deserializeDoc(serializeDoc(doc)).nodes;
const lookup=id=>[aa,bb].find(n=>n.id===id);
for(const n of [aa,bb])for(const l of n.pinLinks){
 const z=magnetSpec(l.params).depth*(l.role==='pin'?-1:1),f=linkFrame(n,l),point=new THREE.Vector3(0,0,z).applyMatrix4(f);
 const hit=findPinLink({node:n,point},lookup);assert.ok(hit);assert.equal(hit.pin.id,l.id);
 const h=socketHighlight(hit);assert.ok(h.attributes.position.count>0);h.dispose();
 const pose=matingMatrix(hit),sa=ops.meshToSolid(ops.nodeToMesh(n)),sb=ops.meshToSolid(ops.nodeToMesh({...hit.other,matrix:pose.toArray()})),col=sa.intersect(sb);
 assert.ok(col.volume()<.01);col.delete();sa.delete();sb.delete();
 assert.equal(findPinLink({node:n,point:new THREE.Vector3(0,0,0).applyMatrix4(f)},lookup),null);
}
assert.equal(linkedPinNodes([aa],lookup).nodes.length,2);
console.log('PASS rotated mixed pattern, links persisted, Identify from either recess, exact assembly pose');
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
saveMagnetSettings(rect);assert.deepEqual(readMagnetSettings(),rect);
const fresh=await import('../src/renderer/core/magnet-profile.js?fresh=1');assert.deepEqual(fresh.readMagnetSettings(),rect);
const vp={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(vp,{linkedScaling:true});ed._syncMesh=()=>{};ed.highlightFace=()=>{};
const stub=()=>({nodeType:1,setAttribute(){},append(){},classList:{add(){}},remove(){}});
globalThis.document={createElement:stub,createTextNode:stub,body:stub()};
const timer=globalThis.setTimeout;globalThis.setTimeout=()=>0;
try{
 ed.doc.nodes=[aa,bb];ed.selection=new Set([aa.id]);ed.history.reset(ed._snapshot());
 assert.equal(ed.scaleTargets([aa]),null);
 assert.equal(ed.scaleTargets([single]),null);
 const start=ed.startMatrices([aa,bb]);
 ed.settings.scaleMagnetRecesses=true;
 const w=ed.bounds([aa]).getSize(new THREE.Vector3()).x;ed.setSize('x',2*w);
 for(const n of [aa,bb])for(const i of [0,1,2,4,5,6,8,9,10])assert.ok(Math.abs(n.matrix[i]-2*start.get(n.id)[i])<1e-7);
 ed.undo();assert.deepEqual(ed.node(aa.id).matrix,start.get(aa.id));
 console.log('PASS saved preferences, default resize protection, optional linked scaling and undo');
 // Drive actual placement actions without rendering.
 ed.doc.nodes=[a,b];ed.meshes=new Map([[a.id,sceneMesh(a)],[b.id,sceneMesh(b)]]);ed.selection=new Set([a.id]);ed.history.reset(ed._snapshot());
 let hit=topHit(a,ed.meshes.get(a.id));ed.pickNode=()=>hit;
 ed.beginPinTransfer('single');ed.clickPinTransfer({});assert.equal(ed.pinTransfer.stage,1);
 ed.hoverPinTransfer({});assert.equal(vp.helpers.children.length,1);
 ed.clickPinTransfer({});assert.equal(ed.pinTransfer.pattern.length,1);
 ed.advancePinTransfer();assert.equal(ed.tool,'select');assert.ok(ed.node(a.id).magnetRecesses);assert.equal(ed.history.index,1);
 ed.undo();assert.ok(!ed.node(a.id).magnetRecesses);
 const x=ed.node(a.id),y=ed.node(b.id);ed.meshes=new Map([[x.id,sceneMesh(x)],[y.id,sceneMesh(y)]]);ed.selection=new Set([x.id]);
 hit=topHit(x,ed.meshes.get(x.id));ed.beginPinTransfer('paired');ed.clickPinTransfer({});ed.clickPinTransfer({});assert.equal(ed.pinTransfer.stage,2);
 hit=topHit(y,ed.meshes.get(y.id));ed.clickPinTransfer({});assert.equal(ed.pinTransfer.stage,3);
 ed.clickPinTransfer({});assert.equal(ed.tool,'select');assert.equal(ed.node(x.id).pinLinks.length,1);assert.equal(ed.node(y.id).pinLinks.length,1);
 console.log('PASS single and paired editor placement, preview, commit and undo');
}finally{globalThis.setTimeout=timer;}
