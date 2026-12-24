import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
const wasm='data:application/wasm;base64,'+readFileSync(new URL('../node_modules/manifold-3d/manifold.wasm',import.meta.url)).toString('base64');
registerHooks({resolve(s,c,next){if(s==='manifold-3d/manifold.wasm?url')return {url:'data:text/javascript,export default '+JSON.stringify(wasm),shortCircuit:true};return next(s,c);}});
const {initSolid}=await import('../src/renderer/core/solid.js');assert.ok(await initSolid());
const {classifyContact,detectContacts}=await import('../src/renderer/core/contact-detection.mjs');
function box(x=0,y=0,z=0,w=20,h=20,d=20){
 const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d));m.position.set(x,y,z);m.updateMatrixWorld(true);return m;
}
const a=box();
for(const [name,b,expected] of [
 ['separate',box(21),'clear'],
 ['tolerance',box(20.005),'touching'],
 ['outside tolerance',box(20.011),'clear'],
 ['face touch',box(20),'touching'],
 ['edge touch',box(20,20),'touching'],
 ['corner touch',box(20,20,20),'touching'],
 ['penetrate',box(19.999),'overlapping'],
 ['intersect',box(15),'overlapping'],
 ['containment',box(0,0,0,5,5,5),'overlapping'],
 ['identical',box(),'overlapping'],
 ['vertical face touch',box(0,0,20),'touching'],
]){
 const actual=classifyContact(a,b);assert.equal(actual,expected,name);console.log('PASS',name,actual);
}
const sa=box();sa.scale.set(2,.5,1);sa.updateMatrixWorld(true);
assert.equal(classifyContact(sa,box(30.005)),'touching');assert.equal(classifyContact(sa,box(30.03)),'clear');assert.equal(classifyContact(sa,box(29)),'overlapping');
console.log('PASS nonuniform world-mm tolerance');
const c=box(25,25);c.rotation.z=Math.PI/4;c.updateMatrixWorld(true);assert.equal(classifyContact(a,c),'clear');
const ring=new THREE.Mesh(new THREE.TorusGeometry(10,2,16,40));ring.updateMatrixWorld(true);
assert.equal(classifyContact(ring,box(0,0,0,2,2,2)),'clear');
console.log('PASS rotated and hollow geometry false-positive checks');
const meshes=new Map([['a',a],['b',box(20)],['h',box()],['hidden',box()]]);
const nodes=[{id:'a'},{id:'b',name:'Target'},{id:'h',hole:true},{id:'hidden',hidden:true}];
assert.deepEqual(detectContacts(nodes,new Set(['a']),meshes).hits,[{id:'b',name:'Target',state:'touching'}]);
assert.equal(detectContacts(nodes,new Set(['a','b']),meshes).state,'clear');
assert.equal(detectContacts(nodes,new Set(),meshes).state,'inactive');
console.log('PASS selected targets and hidden/hole filtering');
// Real controller update with fake DOM; verify no model material/matrix is changed.
globalThis.document={createElement(tag){return {tag,style:{},setAttribute(){},append(){},textContent:''};}};
const {ContactIndicator}=await import('../src/renderer/view/contact-indicator.js');
const events=new Map();
const ed={doc:{nodes},selection:new Set(['a']),meshes,tool:'select',on(evt,fn){(events.get(evt)||events.set(evt,[]).get(evt)).push(fn);}};
const vp={helpers:new THREE.Group(),onRender(fn){this.listener=fn;},requestRender(){}};
const app={editor:ed,viewport:vp,settings:{},viewEl:{append(){}}};
const ui=new ContactIndicator(app);const original=meshes.get('b').material;
const update=()=>{ui.clear();ui.update();};
update();assert.match(ui.el.textContent,/Touching/);assert.equal(ui.group.children.length,1);
assert.equal(meshes.get('b').material,original);
a.position.x=1;a.updateMatrixWorld(true);update();assert.match(ui.el.textContent,/Overlapping/);
a.position.x=-2;a.updateMatrixWorld(true);update();assert.match(ui.el.textContent,/Clear/);assert.equal(ui.group.children.length,0);
app.settings.contactDetection=false;ui.schedule();assert.equal(ui.el.style.display,'none');
console.log('PASS status, highlight and toggle without modifying model material');
