import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';
import * as THREE from 'three';
import assert from 'node:assert/strict';
globalThis.window={};
const server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),configFile:false,server:{middlewareMode:true,hmr:false}});
try{
 const {Editor}=await server.ssrLoadModule('/src/renderer/editor.js');
 const {makeShape}=await server.ssrLoadModule('/src/renderer/core/doc.js');
 const {detectContacts}=await server.ssrLoadModule('/src/renderer/core/contact-detection.mjs');
 const vp={handlers:{},objects:new THREE.Group(),requestRender(){}};
 const ed=new Editor(vp,{edges:false,movementAxes:'world'});
 const a=makeShape('box',{},'#ff0000'),b=makeShape('box',{},'#00ff00');a.matrix[14]=21;
 ed.doc.nodes.push(a,b);ed.sync();ed.select([a.id]);
 const read=()=>detectContacts(ed.doc.nodes,ed.selection,ed.meshes).state;
 assert.equal(read(),'clear');
 let transforms=0;ed.on('transform',()=>transforms++);
 ed.nudge(0,0,-1);assert.equal(read(),'touching');assert.ok(transforms>0);
 ed.nudge(0,0,1);assert.equal(read(),'clear');
 const start=ed.startMatrices([a]);ed.applyLocal([a],start,new THREE.Matrix4().makeTranslation(0,0,-1));assert.equal(read(),'touching');
 ed.finishTransform();assert.equal(read(),'touching');
 ed.setPosition('z',21);assert.equal(read(),'clear');
 console.log('PASS editor nudge, live drag matrix and typed position event path');
}finally{await server.close();}
