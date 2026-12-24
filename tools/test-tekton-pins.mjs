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
const {registerCut,matchingCut,cutFrame,cutPoint,addPinPair,pinDefaults}=await import('../src/renderer/core/pins.js');
const {newDoc,serializeDoc,deserializeDoc,cloneNode}=await import('../src/renderer/core/doc.js');
assert.equal(await initSolid(),true);
function split(height=30,frame=new THREE.Matrix4()){
 const g=new THREE.BoxGeometry(30,30,height).toNonIndexed();g.applyMatrix4(frame);
 const n=new THREE.Vector3().setFromMatrixColumn(frame,2);
 const d=n.dot(new THREE.Vector3().setFromMatrixPosition(frame));
 const halves=ops.planeCut(ops.soupToMesh(g.attributes.position.array),n.toArray(),d,{keep:'both'}).map(m=>ops.meshNode(m));
 assert.equal(halves.length,2);registerCut(halves,frame);return halves;
}
const solidVolume=n=>{const s=ops.meshToSolid(ops.nodeToMesh(n));assert.ok(s);const v=s.volume();s.delete();return v;};
const closed=n=>assert.ok(ops.edgeTable(ops.nodeToMesh(n)).cnt.every(c=>c===2));
let [a,b]=split();
assert.ok(matchingCut(a,b));
assert.ok(!matchingCut(cloneNode(a,true),b));
const frame=cutFrame(a), p=new THREE.Vector3(4,2,0).applyMatrix4(frame);
assert.ok(cutPoint({node:a,point:p,normal:new THREE.Vector3(0,0,-1),faceIndex:0}));
assert.equal(cutPoint({node:a,point:p,normal:new THREE.Vector3(1,0,0),faceIndex:0}),null);
const av=solidVolume(a),bv=solidVolume(b);
let [aa,bb]=addPinPair(a,b,{x:4,y:2},pinDefaults);
assert.ok(solidVolume(aa)>av+70);assert.ok(solidVolume(bb)<bv-70);closed(aa);closed(bb);
{const sa=ops.meshToSolid(ops.nodeToMesh(aa)),sb=ops.meshToSolid(ops.nodeToMesh(bb)),collision=sa.intersect(sb);assert.ok(collision.volume()<1e-5);collision.delete();sa.delete();sb.delete();}
assert.throws(()=>addPinPair(aa,bb,{x:4,y:2},pinDefaults),/existing/);
assert.throws(()=>addPinPair(aa,bb,{x:14,y:0},pinDefaults),/enough/);
[bb,aa]=addPinPair(bb,aa,{x:-6,y:0},pinDefaults);closed(aa);closed(bb);
const doc=newDoc();doc.nodes=[aa,bb];const loaded=deserializeDoc(serializeDoc(doc));
assert.ok(matchingCut(...loaded.nodes));assert.equal(loaded.nodes[0].pinCut.pins.length,2);
console.log('PASS cut-face gating, both directions, watertight pair, overlap, edge rejection and save/load');
[a,b]=split(30,new THREE.Matrix4().makeRotationX(.36).setPosition(3,7,11));
a.matrix=new THREE.Matrix4().makeRotationY(.4).multiply(new THREE.Matrix4().fromArray(a.matrix)).toArray();
b.matrix=new THREE.Matrix4().makeTranslation(50,12,-10).multiply(new THREE.Matrix4().makeRotationZ(.7)).multiply(new THREE.Matrix4().fromArray(b.matrix)).toArray();
const fa=cutFrame(a),fb=cutFrame(b);
[aa,bb]=addPinPair(a,b,{x:1,y:3},pinDefaults);
assert.ok(cutFrame(aa).elements.every((v,i)=>Math.abs(v-fa.elements[i])<1e-8));
assert.ok(cutFrame(bb).elements.every((v,i)=>Math.abs(v-fb.elements[i])<1e-8));
closed(aa);closed(bb);
console.log('PASS oblique cut, independently rotated/translated halves and frame rebasing');
[a,b]=split(4);assert.throws(()=>addPinPair(a,b,{x:0,y:0},pinDefaults),/enough/);
console.log('PASS thin socket wall rejection');
// Exercise the real editor session, replacement and history using a headless viewport.
const {Editor}=await import('../src/renderer/editor.js');
const viewport={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(viewport,{});
ed._syncMesh=()=>{};ed.highlightFace=()=>{};
[a,b]=split();ed.doc.nodes=[a,b];ed.selection=new Set([a.id]);ed.history.reset(ed._snapshot());
const fakeHit=(node,x=0,y=0)=>({node,faceIndex:0,point:new THREE.Vector3(x,y,0).applyMatrix4(cutFrame(node)),normal:new THREE.Vector3().setFromMatrixColumn(cutFrame(node),2).multiplyScalar(-node.pinCut.side)});
let hit=fakeHit(a);ed.pickNode=()=>hit;
ed.beginPins();assert.equal(ed.pins.stage,0);ed.clickPins({});assert.equal(ed.pins.stage,1);
hit=fakeHit(b);ed.clickPins({});assert.equal(ed.pins.stage,2);
ed.hoverPins({});assert.equal(viewport.helpers.children.length,2);
const stub=()=>({nodeType:1,setAttribute(){},append(){},classList:{add(){}},remove(){}});
globalThis.document={createElement:stub,createTextNode:stub,body:stub()};
const timer=globalThis.setTimeout;globalThis.setTimeout=()=>0;
try{ed.clickPins({});}finally{globalThis.setTimeout=timer;}
assert.equal(ed.history.index,1);assert.equal(ed.pins.stage,2);assert.equal(viewport.helpers.children.length,0);
assert.equal(ed.doc.nodes[0].pinCut.pins.length,1);assert.equal(ed.doc.nodes[1].pinCut.pins.length,1);
ed.undo();assert.equal(ed.tool,'select');assert.equal(ed.doc.nodes[0].pinCut.pins.length,0);assert.equal(ed.doc.nodes[1].pinCut.pins.length,0);
ed.redo();assert.equal(ed.doc.nodes[0].pinCut.pins.length,1);assert.equal(ed.doc.nodes[1].pinCut.pins.length,1);
console.log('PASS editor face selection, preview, continuous placement, one-step undo/redo');
