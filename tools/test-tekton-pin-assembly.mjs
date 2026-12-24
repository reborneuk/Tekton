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
const {newDoc,serializeDoc,deserializeDoc,cloneNode}=await import('../src/renderer/core/doc.js');
const {registerCut,addPinPair,readPinSettings,savePinSettings}=await import('../src/renderer/core/pins.js');
const {linkFrame,findPinLink,matingMatrix,socketHighlight}=await import('../src/renderer/core/pin-links.js');
const anchor={x:2,y:-1},angle=37;
const [aa,bb]=applyTransfer(source,target,pattern,anchor,angle);
assert.equal(aa.pinLinks.length,3);assert.equal(bb.pinLinks.length,3);
const nodes=[aa,bb],lookup=id=>nodes.find(n=>n.id===id);
const getTip=(n,l)=>new THREE.Vector3(0,0,l.params.length).applyMatrix4(linkFrame(n,l));
function pinHit(n,l){
 const mesh=sceneMesh(n),tip=getTip(n,l),normal=new THREE.Vector3().setFromMatrixColumn(linkFrame(n,l),2);
 return hitAt(n,mesh,tip,normal);
}
function match(n,l){const m=findPinLink(pinHit(n,l),lookup);assert.ok(m);assert.equal(m.pin.id,l.id);return m;}
const poses=aa.pinLinks.map(l=>matingMatrix(match(aa,l)));
for(const m of poses)assert.ok(m.elements.every((v,i)=>Math.abs(v-poses[0].elements[i])<1e-8));
const placed={...bb,matrix:poses[0].toArray()};let sa=ops.meshToSolid(ops.nodeToMesh(aa)),sb=ops.meshToSolid(ops.nodeToMesh(placed)),collision=sa.intersect(sb);assert.ok(collision.volume()<.001);collision.delete();sa.delete();sb.delete();
console.log('PASS every pin in asymmetric transfer retrieves the same exact mating pose and collision-free assembly');
const sourceMove=new THREE.Matrix4().makeRotationZ(.41).setPosition(10,11,12),targetMove=new THREE.Matrix4().makeRotationX(.55).setPosition(-15,9,3);
aa.matrix=sourceMove.clone().multiply(new THREE.Matrix4().fromArray(aa.matrix)).toArray();
bb.matrix=targetMove.clone().multiply(new THREE.Matrix4().fromArray(bb.matrix)).toArray();
const movedPose=matingMatrix(match(aa,aa.pinLinks[0])),expected=sourceMove.clone().multiply(poses[0]);
assert.ok(movedPose.elements.every((v,i)=>Math.abs(v-expected.elements[i])<1e-8));
const doc=newDoc();doc.nodes=[aa,bb];const loaded=deserializeDoc(serializeDoc(doc));nodes.splice(0,2,...loaded.nodes);
const m=match(nodes[0],nodes[0].pinLinks[1]);assert.equal(m.other.id,nodes[1].id);
const highlight=socketHighlight(m);assert.ok(highlight.attributes.position.count>0);highlight.dispose();
const copy=cloneNode(nodes[0],true);assert.equal(findPinLink({node:copy,point:getTip(copy,copy.pinLinks[0])},lookup),null);
const edited={...nodes[1],params:{mesh:{...nodes[1].params.mesh,id:'newmesh'}}};assert.equal(findPinLink(pinHit(nodes[0],nodes[0].pinLinks[0]),id=>id===edited.id?edited:null),null);
const scaled={...m,other:{...m.other,matrix:new THREE.Matrix4().makeScale(2,1,1).multiply(new THREE.Matrix4().fromArray(m.other.matrix)).toArray()}};
assert.throws(()=>matingMatrix(scaled),/unscaled/);
console.log('PASS moving both objects, save/load, exact socket identity, cloned/stale link rejection and scaled-preview guard');
let pair=ops.planeCut(ops.nodeToMesh(box(30,30,30)),[0,0,1],0,{keep:'both'}).map(x=>ops.meshNode(x));
registerCut(pair,new THREE.Matrix4());
pair=addPinPair(pair[0],pair[1],{x:-6,y:0},pinDefaults);
const first=pair[0].pinLinks[0].id;
pair=addPinPair(pair[1],pair[0],{x:6,y:0},pinDefaults);
assert.ok(pair[0].pinLinks.some(l=>l.id===first));assert.ok(pair[1].pinLinks.some(l=>l.id===first));
for(const n of pair){const l=n.pinLinks.find(l=>l.role==='pin'),other=pair.find(x=>x!==n),hit=pinHit(n,l);assert.equal(findPinLink(hit,id=>id===other.id?other:null).pin.id,l.id);}
console.log('PASS split pins from both sides and persistent links after further mesh booleans');
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)};
const prefs={...pinDefaults,diameter:3,length:3};savePinSettings(prefs);assert.deepEqual(readPinSettings(),prefs);assert.equal(JSON.parse([...storage.values()][0]).diameter,3);
const read=readPinSettings();read.diameter=12;assert.equal(readPinSettings().diameter,3);
console.log('PASS last used settings saved and copied independently');
const {Editor}=await import('../src/renderer/editor.js');
const viewport={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(viewport,{});ed._syncMesh=()=>{};ed.highlightFace=()=>{};
ed.doc.nodes=[...nodes];ed.history.reset(ed._snapshot());const selected=ed.doc.nodes[0],receiver=ed.doc.nodes[1],original=[...receiver.matrix],sourceBefore=[...selected.matrix];
const click=pinHit(selected,selected.pinLinks[0]);ed.pickNode=()=>click;
ed.beginPinInspect('identify');ed.clickPinInspect({});assert.equal(viewport.helpers.children.length,1);assert.deepEqual(receiver.matrix,original);
ed.beginPinInspect('preview');ed.clickPinInspect({});assert.equal(viewport.helpers.children.length,2);assert.deepEqual(receiver.matrix,original);assert.deepEqual(selected.matrix,sourceBefore);assert.equal(ed.history.index,0);
ed.setTool('select');assert.equal(viewport.helpers.children.length,0);assert.deepEqual(receiver.matrix,original);
ed.beginPinInspect('preview');ed.clickPinInspect({});const wanted=[...ed.pinInspect.pose];ed.acceptPinPreview();assert.deepEqual(receiver.matrix,wanted);assert.deepEqual(selected.matrix,sourceBefore);assert.equal(ed.history.index,1);
ed.undo();assert.deepEqual(ed.node(receiver.id).matrix,original);
ed.redo();assert.deepEqual(ed.node(receiver.id).matrix,wanted);
console.log('PASS Identify highlight, transparent preview, cancel, accept moves receiver only, one-step undo/redo');
// Both creation tools use the same saved settings.
ed.doc.nodes=pair;ed.select([pair[0].id]);ed.beginPins();assert.equal(ed.pins.params.diameter,3);ed.setTool('select');
ed.beginPinTransfer();assert.equal(ed.pinTransfer.params.diameter,3);ed.setTool('select');
// Exercise the combined chooser in isolation using the production method.
const appCode=readFileSync(new URL('../src/renderer/app.js',import.meta.url),'utf8'),start=appCode.indexOf('  showPinsMenu(){'),end=appCode.indexOf('  _rotatePinTransfer',start);
let items=[],closed=0,action=null;
const modal=()=>({close(){closed++},body:{append(v){items.push(v)}}}),button=opts=>({...opts,style:{}}),h=(tag,props,...children)=>({tag,children});
const Picker=new Function('modal','button','h',`return class Picker {${appCode.slice(start,end)}}`)(modal,button,h);
const app=new Picker();app.editor={canPins:()=>false,canPinTransfer:()=>true,beginPinTransfer(){action='transfer'},beginPinInspect(mode){action=mode},tool:'select'};
app.meshMode={active:false};app.section={on:false};app.meshPanel={sliceOn:false};app.explode={on:false};app.showPinsMenu();
const buttons=items.filter(v=>v.children[0]?.label).map(v=>v.children[0]);assert.deepEqual(buttons.map(b=>b.label),['Plane Cut Pins','Pin Transfer','Magnet Recesses','Paired Magnets','Magnet Transfer','Identify','Preview']);assert.equal(buttons[0].disabled,true);assert.equal(buttons[1].disabled,false);
buttons[5].onClick();assert.equal(action,'identify');assert.equal(closed,1);
console.log('PASS shared creation preferences and unified pin and magnet menu');
