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
const {kernel}=await import('../src/renderer/core/solid.js');
const {solidifyOutline,pickFill,createInsert}=await import('../src/renderer/core/fill.js');
const {rimFrame}=await import('../src/renderer/core/rim-loop.js');
assert.equal(await initSolid(),true);
const api=kernel();
const outer=[[0,0],[30,0],[30,12],[22,12],[22,24],[12,24],[12,17],[0,17]];
const hole=[[2,2],[2,15],[14,15],[14,22],[20,22],[20,10],[28,10],[28,2]];
function outline(axis='Z',scaleTop=[1,1]){
 const cross=new api.CrossSection([outer,hole],'Positive'),s=api.Manifold.extrude(cross,5,0,0,scaleTop);
 const node=ops.meshNode(ops.solidToMesh(s),{name:'Cloud',color:'#00aaff'});
 if(axis!=='Z')node.matrix=new THREE.Matrix4().makeBasis(...rimFrame(axis).map(v=>new THREE.Vector3(...v))).multiply(new THREE.Matrix4().fromArray(node.matrix)).toArray();
 s.delete();cross.delete();return node;
}
function volume(node){const s=ops.meshToSolid(ops.nodeToMesh(node));assert.ok(s);const v=s.volume();s.delete();return v;}
function assertClosed(node){assert.ok(ops.edgeTable(ops.nodeToMesh(node)).cnt.every(c=>c===2));}
const a=outline(),v=volume(a);
const r=solidifyOutline(a);assert.equal(r.axis,'Z');assert.equal(r.height,5);assert.equal(r.node.id,a.id);assert.equal(r.node.name,a.name);assert.equal(r.node.color,a.color);
assert.ok(volume(r.node)>v);const cross=new api.CrossSection([outer],'Positive'),expected=cross.area()*5;cross.delete();assert.ok(Math.abs(volume(r.node)-expected)<.001);
assertClosed(r.node);
const bounds=n=>ops.meshBounds(ops.nodeToMesh(n));assert.deepEqual(bounds(r.node),bounds(a));assert.throws(()=>solidifyOutline(r.node,'Z'),/No enclosed opening/);
console.log('PASS concave 5 mm outline, exact external bounds and filled volume, preserved ID, name and colour');
for(const axis of ['X','Y']){
 const a=outline(axis),r=solidifyOutline(a,axis);assert.equal(r.axis,axis);assert.ok(Math.abs(volume(r.node)-expected)<.001);assert.deepEqual(bounds(r.node),bounds(a));assertClosed(r.node);
}
console.log('PASS X/Y extrusions');
const profile=pickFill(a,new THREE.Vector3(2,7,4),'Z',new THREE.Vector3(1,0,0));
const insert=createInsert(a,profile,2,.2);assert.notEqual(insert.id,a.id);assert.equal(bounds(insert).size[2],2);assertClosed(insert);assert.ok(bounds(insert).min[0]>2.1);
assert.throws(()=>pickFill(a,new THREE.Vector3(0,7,4),'Z',new THREE.Vector3(-1,0,0)),/inside/);
const sa=ops.meshToSolid(ops.nodeToMesh(a)),sb=ops.meshToSolid(ops.nodeToMesh(insert)),overlap=sa.intersect(sb);assert.ok(overlap.volume()<.001);overlap.delete();sb.delete();sa.delete();
console.log('PASS removable insert, clearance, thickness and inside-wall restriction');
assert.throws(()=>solidifyOutline(outline('Z',[.5,.5]),'Z'),/outer profile changes|exterior/);
console.log('PASS tapered outline rejected to preserve its exterior');
// Real editor lifecycle (headless scene): preview, switch, apply, undo/redo.
const {Editor}=await import('../src/renderer/editor.js');
const viewport={handlers:{},canvas:{style:{}},helpers:new THREE.Group(),objects:new THREE.Group(),requestRender(){}};
const ed=new Editor(viewport,{});ed._syncMesh=()=>{};ed.highlightFace=()=>{};
ed.doc.nodes=[a];ed.selection=new Set([a.id]);ed.history.reset(ed._snapshot());
ed.beginFill();assert.equal(ed.tool,'fill');assert.equal(ed.rimPick.mode,'insert');
ed.pickNode=()=>({node:ed.doc.nodes[0],point:new THREE.Vector3(2,7,4),normal:new THREE.Vector3(1,0,0)});
ed._leftDown({});assert.ok(ed.rimPick.result);assert.equal(viewport.helpers.children.length,1);
ed.setFillMode('solidify');assert.ok(ed.rimPick.result);assert.equal(viewport.helpers.children.length,1);assert.equal(ed.rimPick.result.id,a.id);
ed.setFillMode('insert');assert.ok(ed.rimPick.result);assert.notEqual(ed.rimPick.result.id,a.id);
ed.setFillMode('solidify');ed.applyRim();assert.equal(ed.doc.nodes.length,1);assert.equal(ed.history.index,1);assert.equal(ed.tool,'select');assert.equal(viewport.helpers.children.length,0);
ed.undo();assert.ok(Math.abs(volume(ed.doc.nodes[0])-v)<.001);
ed.redo();assert.ok(Math.abs(volume(ed.doc.nodes[0])-expected)<.001);
ed.undo();ed.beginFill();ed._leftDown({});ed.applyRim();assert.equal(ed.doc.nodes.length,2);assert.equal(ed.doc.nodes[0].id,a.id);
ed.undo();assert.equal(ed.doc.nodes.length,1);ed.beginFill();ed.setFillMode('solidify');ed.setTool('select');assert.equal(viewport.helpers.children.length,0);assert.equal(ed.doc.nodes.length,1);
console.log('PASS mode switching, preview cleanup, one-step replacement/undo/redo, separate insert and cancel');
