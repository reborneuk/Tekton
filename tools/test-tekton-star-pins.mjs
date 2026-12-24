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

const {pinSpec,starContour,pinFrustum,socketInradius}=await import('../src/renderer/core/pin-profile.js');
const {registerCut,addPinPair,savePinSettings,readPinSettings}=await import('../src/renderer/core/pins.js');
const {linkFrame,findPinLink,matingMatrix,socketHighlight}=await import('../src/renderer/core/pin-links.js');
const {autoTransferTarget,autoTransferAnchor}=await import('../src/renderer/core/pin-transfer.js');
const params={...pinDefaults,shape:'star',diameter:8,length:5,taper:4};
const spec=pinSpec(params);
const geo=pinFrustum(new THREE.Matrix4(),{x:0,y:0},1,0,spec.length,spec.r,spec.tip,0,spec.shape);
geo.computeBoundingBox();assert.ok(Math.abs(geo.boundingBox.max.x-4)<1e-5);
assert.equal(starContour(spec.r).length,16);assert.ok(socketInradius(spec)<spec.r);
assert.ok(ops.edgeTable(ops.soupToMesh(geo.attributes.position.array)).cnt.every(n=>n===2));
geo.dispose();
function collisionVolume(a,b,matrix){
 const sa=ops.meshToSolid(ops.nodeToMesh(a)),sb=ops.meshToSolid(ops.nodeToMesh({...b,matrix})),c=sa.intersect(sb),v=c.volume();c.delete();sa.delete();sb.delete();return v;
}
const a=box(),b=box(40,40,15,new THREE.Matrix4().makeRotationY(.6).setPosition(70,5,9));
const source=transferFace(topHit(a,sceneMesh(a))),target=transferFace(topHit(b,sceneMesh(b)));
const p=validatePinPlacement(source,{x:0,y:0},params,[]);
const [aa,bb]=applyTransfer(source,target,[p],{x:0,y:0},27);
const lookup=id=>[aa,bb].find(n=>n.id===id),meshLookup=id=>sceneMesh(lookup(id));
const frame=linkFrame(aa,aa.pinLinks[0]);
const tip=new THREE.Vector3(0,0,spec.length).applyMatrix4(frame);
const normal=new THREE.Vector3().setFromMatrixColumn(frame,2);
const match=findPinLink(hitAt(aa,sceneMesh(aa),tip,normal),lookup);assert.ok(match);
const z=spec.length/2,side=new THREE.Vector3(spec.r-spec.slope*z,0,z).applyMatrix4(frame);
assert.ok(findPinLink({node:aa,point:side},lookup));
assert.equal(findPinLink({node:aa,point:new THREE.Vector3(.95*spec.r*Math.cos(Math.PI/8),.95*spec.r*Math.sin(Math.PI/8),z).applyMatrix4(frame)},lookup),null);
const highlight=socketHighlight(match);assert.ok(ops.edgeTable(ops.soupToMesh(highlight.attributes.position.array)).cnt.every(n=>n===2));highlight.dispose();
const pose=matingMatrix(match);
for(let i=0;i<8;i++){
 const rotated=frame.clone().multiply(new THREE.Matrix4().makeRotationZ(i*Math.PI/4)).multiply(frame.clone().invert()).multiply(pose);
 assert.ok(collisionVolume(aa,bb,rotated.toArray())<.001,'collision at '+i*45+' degrees');
}
const misaligned=frame.clone().multiply(new THREE.Matrix4().makeRotationZ(Math.PI/8)).multiply(frame.clone().invert()).multiply(pose);
assert.ok(collisionVolume(aa,bb,misaligned.toArray())>.01,'must index rather than rotate freely');
console.log('PASS star tip-to-tip diameter, watertight geometry, pin identification, socket highlight and all 8 indexed rotations');
let receiver,reverse,reversePattern;
for(const [x,y] of [[0,10],[10,0],[-10,0],[0,-10],[8,8],[-8,-8]]){
 try{
  receiver=transferFace(topHit(bb,sceneMesh(bb),x,y));
  reverse=autoTransferTarget(receiver,lookup,meshLookup);
  if(!reverse)continue;
  const q=validatePinPlacement(receiver,{x:0,y:0},params,[]);
  if(fitsSockets(reverse,transferredPattern([q],autoTransferAnchor([q]),0))){reversePattern=[q];break;}
 }catch{}
}
assert.ok(reverse&&reversePattern,'star socket must be recognised automatically with room for a reverse pin');
const [newB,newA]=applyTransfer(receiver,reverse,reversePattern,autoTransferAnchor(reversePattern),0);
assert.ok(newA.pinLinks.length===2&&newB.pinLinks.length===2);
const newLookup=id=>[newA,newB].find(n=>n.id===id);
const newLink=newA.pinLinks.find(l=>l.role==='pin'),newFrame=linkFrame(newA,newLink);
const newMatch=findPinLink({node:newA,point:new THREE.Vector3(0,0,spec.length).applyMatrix4(newFrame)},newLookup);
assert.ok(newMatch&&collisionVolume(newA,newB,matingMatrix(newMatch).toArray())<.001);
let pair=ops.planeCut(ops.nodeToMesh(box(30,30,30)),[0,0,1],0,{keep:'both'}).map(x=>ops.meshNode(x));
registerCut(pair,new THREE.Matrix4());pair=addPinPair(pair[0],pair[1],{x:0,y:0},params);
assert.ok(collisionVolume(pair[0],pair[1],pair[1].matrix)<.001);
console.log('PASS star reverse auto-interlock and Plane Cut Pins');
const store=new Map();
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
savePinSettings(params);assert.deepEqual(readPinSettings(),params);
const fresh=await import('../src/renderer/core/pins.js?restart=1');assert.deepEqual(fresh.readPinSettings(),params);
const editorSource=readFileSync(new URL('../src/renderer/editor.js',import.meta.url),'utf8');
assert.match(editorSource,/this\.pins=\{[^\n]+params:readPinSettings\(\)/);
assert.match(editorSource,/this\.pinTransfer=\{[^\n]+params:readPinSettings\(\)/);
console.log('PASS last-used star and all dimensions restored from persistent storage on fresh module load; both tools use shared settings');
