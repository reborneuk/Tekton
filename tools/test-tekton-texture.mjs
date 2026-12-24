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
assert.equal(await initSolid(),true);
const {textureMesh,textureHeight,textureSurfaceSelector,validateTexture,TEXTURES,looksRound}=await import('../src/renderer/core/texture.js');
const M=ops.soupToMesh(new THREE.BoxGeometry(20,20,8).toNonIndexed().attributes.position.array);
const frame=new THREE.Matrix4().toArray(), original=M.v.slice();
assert.equal(validateTexture(M),true);
const pick=textureSurfaceSelector(M);
const top=Array.from({length:M.t.length/3},(_,i)=>i).find(i=>[0,1,2].every(k=>M.v[M.t[i*3+k]*3+2]===4));
const mask=pick(top);assert.equal(mask.reduce((a,b)=>a+b,0),2);
for(const [kind] of TEXTURES){
  const picture={data:new Float32Array([0,1,1,0]),w:2,h:2};
  const r=textureMesh(M,frame,{kind,size:4,depth:.3,faces:'selected',selectedMask:mask,picture,rotation:30});
  assert.ok(r.textured>0,kind);assert.ok(r.triangles>M.t.length/3,kind);
  assert.equal(validateTexture(r.mesh),true,kind);
  const bounds=ops.meshBounds(r.mesh);assert.equal(bounds.min[2],-4,kind);assert.ok(bounds.max[2]>4,kind);
  assert.equal(bounds.min[0],-10);assert.equal(bounds.max[0],10);assert.equal(bounds.min[1],-10);assert.equal(bounds.max[1],10);
}
const cut=textureMesh(M,frame,{kind:'ribs',size:4,depth:.5,raised:false,faces:'selected',selectedMask:mask});
assert.ok(validateTexture(cut.mesh));assert.equal(ops.meshBounds(cut.mesh).max[2],4);assert.ok(cut.mesh.v.some((v,i)=>i%3===2&&v>3.4&&v<3.999));
const r0=textureMesh(M,frame,{kind:'ribs',size:4,depth:.5,faces:'selected',selectedMask:mask});
const r90=textureMesh(M,frame,{kind:'ribs',size:4,depth:.5,faces:'selected',selectedMask:mask,rotation:90});
assert.notDeepEqual(r0.mesh.v,r90.mesh.v);assert.deepEqual(M.v,original);
const cylGeo=new THREE.CylinderGeometry(10,10,20,64).rotateX(Math.PI/2);
const C=ops.soupToMesh(cylGeo.toNonIndexed().attributes.position.array);
assert.ok(looksRound(C,frame));
const sides=textureSurfaceSelector(C)(0);assert.equal(sides.reduce((a,b)=>a+b,0),128);
const rr=textureMesh(C,frame,{kind:'weave',size:4,depth:.3,wrap:'round',faces:'selected',selectedMask:sides,rotation:35});
assert.ok(validateTexture(rr.mesh));assert.ok(rr.textured>0);
assert.throws(()=>textureMesh(M,frame,{faces:'selected',selectedMask:new Uint8Array(mask.length)}));
assert.throws(()=>textureMesh(M,frame,{kind:'picture'}));
assert.throws(()=>textureMesh(M,frame,{size:NaN}));
assert.throws(()=>validateTexture({...M,t:M.t.slice(3)}));
// A depression deeper than the thickness must not be accepted, even if the
// triangle connectivity remains manifold.
const tooDeep=textureMesh(M,frame,{kind:'ribs',size:4,depth:10,raised:false,faces:'selected',selectedMask:mask});
assert.throws(()=>validateTexture(tooDeep.mesh),/surface|solid|volume/);
const resultNode=ops.meshNode(r0.mesh,{id:'texture-test',name:'test',color:'#00aabb'},{keepId:true});assert.equal(resultNode.id,'texture-test');assert.equal(resultNode.color,'#00aabb');assert.equal(resultNode.kind,'mesh');
console.log('Texture: nine patterns, face selection, raised/recessed, rotation, round mapping, invalid inputs, watertightness and mesh output passed.');

// Interactive picking uses the actual world-space welded mesh, not a possibly
// reordered display triangle index. Preview/cancel must not edit the source.
const {TextureTool}=await import('../src/renderer/view/texture-tool.js');
const node=ops.meshNode(M,{name:'Test'});
const source=new THREE.Mesh(getGeometry(node),new THREE.MeshBasicMaterial());
source.matrixAutoUpdate=false;source.matrix.fromArray(node.matrix);source.updateMatrixWorld(true);
const helperGroup=new THREE.Group();
let hit={node,point:new THREE.Vector3(0,0,4),normal:new THREE.Vector3(0,0,1)};
const ed={meshes:new Map([[node.id,source]]),node:()=>node,pickNode:()=>hit,viewport:{helpers:helperGroup,requestRender(){}},emit(){},busy:false};
const tool=new TextureTool(ed,node);
tool.click({});assert.equal(tool.mask.reduce((a,b)=>a+b,0),2);assert.equal(helperGroup.children.length,1);
tool.click({});assert.equal(tool.mask.reduce((a,b)=>a+b,0),0);
tool.click({});tool.state.size=4;tool.state.depth=.2;tool.preview();assert.ok(tool.result,tool.error);assert.equal(source.visible,false);
tool.invalidate();assert.equal(source.visible,true);assert.equal(tool.result,null);
tool.preview();assert.ok(tool.result,tool.error);tool.dispose();assert.equal(source.visible,true);assert.equal(helperGroup.children.length,0);
console.log('Interactive face pick, toggle, preview and cancel passed.');

// The recommendation goes through the same validator as Preview, and using
// it may only change repeat size (not depth, selection or the source).
const small=ops.soupToMesh(new THREE.BoxGeometry(3,3,2).toNonIndexed().attributes.position.array);
const smallNode=ops.meshNode(small,{name:'Repeat test'});
const smallSource=new THREE.Mesh(getGeometry(smallNode),new THREE.MeshBasicMaterial());
const smallEd={...ed,meshes:new Map([[smallNode.id,smallSource]]),node:()=>smallNode};
const finder=new TextureTool(smallEd,smallNode);
Object.assign(finder.state,{kind:'ribs',size:1,depth:.05,faces:'top',wrap:'flat'});
await finder.findRepeat();
assert.ok(finder.repeatHint?.size!=null);
const suggestion=finder.repeatHint.size;
assert.equal(finder.state.size,1);assert.equal(smallSource.visible,true);
finder.useRepeat();assert.equal(finder.state.size,suggestion);assert.equal(finder.state.depth,.05);
assert.ok(finder.result,finder.error);assert.ok(validateTexture(finder.result.mesh));
finder.invalidate();assert.equal(finder.repeatHint,null);
const pending=finder.findRepeat();finder.invalidate();await pending;assert.equal(finder.repeatHint,null);
finder.dispose();
console.log('Geometry-backed repeat recommendation, use and cancellation passed.');
