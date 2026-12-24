import assert from 'node:assert/strict';
import fs from 'node:fs';
import {History,MAX_HISTORY_CHANGES} from '../src/renderer/core/history.mjs';
// doc.js imports Three only for mat4; these tests run the actual production
// codec without requiring the viewport dependencies in a source-only checkout.
const base=new URL('../src/renderer/core/',import.meta.url);
const docSrc=fs.readFileSync(new URL('doc.js',base),'utf8').replace("import * as THREE from 'three';","const THREE={};")
  .replaceAll("'./group-names.mjs'",JSON.stringify(new URL('group-names.mjs',base).href))
  .replaceAll("'./history.mjs'",JSON.stringify(new URL('history.mjs',base).href))
  .replaceAll("'./reference-images.mjs'",JSON.stringify(new URL('reference-images.mjs',base).href));
const docModule='data:text/javascript;base64,'+Buffer.from(docSrc).toString('base64');
const {newDoc,makeShape,makeGroup,cloneNode,serializeDoc,deserializeDoc}=await import(docModule);
const transferSrc=fs.readFileSync(new URL('project-transfer.js',base),'utf8').replace("'./doc.js'",JSON.stringify(docModule))
  .replaceAll("'./reference-images.mjs'",JSON.stringify(new URL('reference-images.mjs',base).href));
const {appendTransferred}=await import('data:text/javascript;base64,'+Buffer.from(transferSrc).toString('base64'));
const snapshot=doc=>({nodes:doc.nodes.map(n=>cloneNode(n)),notes:doc.notes.map(n=>({...n,pos:[...n.pos]})),selection:doc.nodes.map(n=>n.id)});
const apply=(doc,state)=>{doc.nodes=state.nodes.map(n=>cloneNode(n));doc.notes=state.notes.map(n=>({...n,pos:[...n.pos]}));};
const doc=newDoc('History test'),h=new History();
const mesh={id:'mesh1',positions:new Float32Array(9000).fill(1.25),colors:new Float32Array(9000).fill(.5),groups:new Int32Array([0,3,0]),smooth:true};
const part=makeShape('mesh',{mesh},'#111111','Part');
const nut=makeShape('box',{},'#333333','Nut');
const group=makeGroup([part,nut],'bundle');group.name='Socket';group.groupNameAssigned=true;
group.adjustments=[{label:'Mounting clearance',axis:[0,0,1],min:0,max:6,value:0,targets:[{index:1,name:'Nut'}]}];
doc.nodes=[group];h.reset(snapshot(doc));
for(let i=1;i<=125;i++){doc.nodes[0].matrix[12]=i;h.push(snapshot(doc));}
assert.equal(h.stack.length,MAX_HISTORY_CHANGES+1);assert.equal(h.stack[0].nodes[0].matrix[12],25);
for(let i=0;i<5;i++)apply(doc,h.undo());
assert.equal(doc.nodes[0].matrix[12],120);
const json=serializeDoc(doc,h),raw=JSON.parse(json);
assert.equal(raw.operationHistory.index,95);assert.equal(raw.operationHistory.states.length,101);
assert.equal(Object.keys(raw.meshes).length,1);assert.equal(raw.operationHistory.pool.length,103); // one nut, one mesh, 101 group transforms
assert.ok(json.length<serializeDoc(doc).length*1.7);
const reopened=deserializeDoc(json),r=reopened.operationHistory;
assert.ok(r instanceof History);assert.equal(r.index,95);assert.equal(r.serial,h.serial);assert.equal(r.canRedo,true);
assert.equal(r.entries[95].label,'Move');assert.equal(reopened.nodes[0].matrix[12],120);
assert.equal(r.redo().nodes[0].matrix[12],121);
assert.equal(r.jump(0).nodes[0].matrix[12],25);
assert.equal(r.jump(100).nodes[0].matrix[12],125);
assert.equal(reopened.nodes[0].children[0].params.mesh,r.stack[0].nodes[0].children[0].params.mesh);
assert.deepEqual(reopened.nodes[0].adjustments,group.adjustments);
assert.deepEqual(reopened.nodes[0].children[0].params.mesh.groups,mesh.groups);
assert.deepEqual(reopened.nodes[0].children[0].params.mesh.colors,mesh.colors);
assert.equal(reopened.nodes[0].children[0].params.mesh.smooth,true);
// Unrelated projects retain independent cursors and history. On an undone
// branch, a fresh edit discards only that project's redo tail.
const other=deserializeDoc(json);other.operationHistory.jump(20);
assert.equal(r.index,100);assert.equal(other.operationHistory.index,20);
apply(other,other.operationHistory.stack[20]);other.nodes[0].matrix[13]=8;other.operationHistory.push(snapshot(other));
assert.equal(other.operationHistory.canRedo,false);assert.equal(r.stack.length,101);
const stash={doc:deserializeDoc(json)};stash.history=stash.doc.operationHistory;
const before=stash.history.index;appendTransferred(stash,[part]);assert.equal(stash.history.index,before+1);assert.equal(stash.history.canRedo,false);
const transferred=deserializeDoc(serializeDoc(stash.doc,stash.history));
assert.equal(transferred.nodes.length,2);assert.equal(transferred.operationHistory.undo().nodes.length,1);
// Selective reversals keep operation identity, including after round-trip.
const d=newDoc('Selective'),s=new History();d.nodes=[makeShape('box',{},'#111111','Box')];s.reset(snapshot(d));
d.nodes[0].matrix[12]=5;s.push(snapshot(d));d.nodes[0].color='#ff0000';s.push(snapshot(d));
apply(d,s.selective(1,snapshot(d)));assert.equal(s.reversed(s.entries[1].id),true);assert.equal(d.nodes[0].matrix[12],0);
const rs=deserializeDoc(serializeDoc(d,s)),hs=rs.operationHistory;
assert.equal(hs.reversed(hs.entries[1].id),true);
apply(rs,hs.selective(1,snapshot(rs)));assert.equal(rs.nodes[0].matrix[12],5);assert.equal(rs.nodes[0].color,'#ff0000');
assert.equal(hs.reversed(hs.entries[1].id),false);
// Removed mesh payloads are retained in older states, even if absent now.
const deleted=newDoc(),dh=new History();deleted.nodes=[part];dh.reset(snapshot(deleted));deleted.nodes=[];dh.push(snapshot(deleted));
const rd=deserializeDoc(serializeDoc(deleted,dh));assert.equal(rd.nodes.length,0);assert.equal(rd.operationHistory.undo().nodes[0].params.mesh.positions.length,9000);
// Clear history removes history-only meshes, retains current geometry and is backward-compatible.
dh.reset(snapshot(deleted));const cleared=JSON.parse(serializeDoc(deleted,dh));assert.equal(cleared.operationHistory,undefined);assert.equal(Object.keys(cleared.meshes).length,0);
assert.equal(deserializeDoc(serializeDoc(doc)).operationHistory,undefined);
// Malformed or mismatched histories never replace the current design.
const bad=JSON.parse(json);bad.operationHistory.states[0].nodes=[999999];const fallback=deserializeDoc(bad);assert.equal(fallback.nodes[0].matrix[12],120);assert.equal(fallback.operationHistory,undefined);
const stale=JSON.parse(json);stale.nodes[0].matrix[12]=999;assert.equal(deserializeDoc(stale).operationHistory,undefined);
console.log('PASS 100-change cap, redo cursor, mesh/node deduplication, colour/group/adjustment metadata, branch truncation, tab isolation, transfer, selective reversal, deleted mesh, Clear History, old files, corrupt history fallback.');
// Actual application save methods with filesystem/UI boundaries mocked.
const appSrc=fs.readFileSync(new URL('../src/renderer/app.js',import.meta.url),'utf8');
const start=appSrc.indexOf('  async flushSave(force = false)');
const end=appSrc.indexOf('  // ---------------------------------------------------------------- version history',start);
let release;const saved=[];
const platform={saveDesign:async(id,json)=>{saved.push({id,json});if(saved.length===1)await new Promise(resolve=>{release=resolve;});return true;}};
const Controller=new Function('platform','serializeDoc','countShapes','return class {\n'+appSrc.slice(start,end)+'\n}')(platform,serializeDoc,ns=>ns.length);
const c=Object.assign(new Controller(),{editor:{doc:newDoc('Autosave'),history:new History()},designId:'A',dirty:true,settings:{},laser:{getDoc:()=>null},cnc:{getDoc:()=>null},vcnc:{getDoc:()=>null},viewport:{projectSnapshot:()=>''},gizmo:{dragging:false},_autoVersion:async()=>{},_setSaveState:()=>{}});
c.editor.doc.nodes=[makeShape('box',{},'#000000','Box')];
c.editor.history.reset(snapshot(c.editor.doc));
c.editor.doc.nodes[0].matrix[12]=1;c.editor.history.push(snapshot(c.editor.doc));
const firstSave=c.flushSave();await Promise.resolve();await Promise.resolve();
assert.equal(saved.length,1);
c.editor.doc.nodes[0].matrix[12]=2;c.editor.history.push(snapshot(c.editor.doc));c.dirty=true;
const secondSave=c.flushSave();await Promise.resolve();assert.equal(saved.length,1);
release();assert.equal(await firstSave,true);assert.equal(await secondSave,true);
assert.equal(saved.length,2);assert.equal(deserializeDoc(saved[0].json).operationHistory.index,1);assert.equal(deserializeDoc(saved[1].json).operationHistory.index,2);
assert.equal(deserializeDoc(saved[1].json).nodes[0].matrix[12],2);
assert.match(appSrc,/serializeDoc\(s.doc,s.history\)/);
assert.match(appSrc,/this.editor.load\(doc,history\)/);
assert.match(appSrc,/await this._loadDoc\(s.doc, tab.id, s.history\)/);
const editorSrc=fs.readFileSync(new URL('../src/renderer/editor.js',import.meta.url),'utf8');
assert.match(editorSrc,/this.history=history\|\|new History\(\)/);
assert.match(editorSrc,/clearOperationHistory\(\)[\s\S]*?this.emit\('doc', \{\}\)/);
console.log('PASS real autosave controller serialization and concurrent-save ordering, tab/load and Clear History wiring.');
