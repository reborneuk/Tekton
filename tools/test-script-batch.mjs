import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseScript,countScriptObjects,MAX_SCRIPT_BYTES} from '../src/renderer/script/parser.mjs';
import {prepareScriptBatch,buildScriptBatch,arrangeScriptBatch,isScriptFile} from '../src/renderer/script/batch.mjs';
import {applyScriptNames} from '../src/renderer/script/names.mjs';
const f=(name,src)=>({name,size:src.length,text:async()=>src});
const source='BOX "Body" 12 8 4\nCYLINDER "Nut" 3 2\nMOVE 0 0 4\nBUNDLE ALL "Socket"\nADJUST "Mounting clearance" +Z 0 4 0 "Nut"';
const files=[f('Black.tks',source),f('broken.tks','INVALID'),f('Red.TKS',source.replace('Socket','Red Socket')),f('White.txt',source.replace('Socket','White Socket'))];
const options={parse:parseScript,count:countScriptObjects,maxBytes:MAX_SCRIPT_BYTES};
let order=[];
const prepared=await prepareScriptBatch(files,{...options,progress:(i,n,name)=>order.push(name)});
assert.deepEqual(order,files.map(x=>x.name));assert.equal(prepared.count,9);assert.equal(prepared.errors.length,1);assert.match(prepared.errors[0],/broken.tks: Line 1/);
assert.equal(prepared.ready.length,3);
for(const item of prepared.ready){assert.equal(item.specs.length,1);assert.equal(item.specs[0].children.length,2);assert.equal(item.specs[0].adjustments[0].targets.length,1);}
const matrix=(pos)=>[1,0,0,0,0,1,0,0,0,0,1,0,...pos,1];
const node=(spec)=>({...spec,type:spec.children?'group':'shape',matrix:matrix(spec.position),children:spec.children?.map(node)});
const bounds=nodes=>({min:{x:Math.min(...nodes.map(n=>n.matrix[12]-6)),y:Math.min(...nodes.map(n=>n.matrix[13]-4)),z:Math.min(...nodes.map(n=>n.matrix[14]))},max:{x:Math.max(...nodes.map(n=>n.matrix[12]+6)),y:Math.max(...nodes.map(n=>n.matrix[13]+4)),z:Math.max(...nodes.map(n=>n.matrix[14]+6))}});
const built=await buildScriptBatch(prepared,{build:specs=>specs.map(node),bounds});
assert.equal(built.items.length,3);assert.equal(built.errors.length,1);
const kids=built.items.map(i=>JSON.stringify(i.nodes[0].children));
const occupied={min:{x:-20,y:-15,z:0},max:{x:20,y:15,z:5}};
const placed=arrangeScriptBatch(built.items,occupied);
for(let i=0;i<placed.length;i++){
 assert.equal(placed[i].matrix[14],0);assert.equal(JSON.stringify(placed[i].children),kids[i]);assert.equal(placed[i].adjustments[0].label,'Mounting clearance');
 const a=bounds([placed[i]]);assert.ok(a.min.x>=occupied.max.x+5);
 for(let j=0;j<i;j++){const b=bounds([placed[j]]);assert.ok(a.min.x>=b.max.x+5||b.min.x>=a.max.x+5||a.min.y>=b.max.y+5||b.min.y>=a.max.y+5);}
}
const noOverlap=await buildScriptBatch(prepared,{build:specs=>specs.map(node),bounds});
const centred=arrangeScriptBatch(noOverlap.items,null);
const cb=bounds(centred);assert.equal(cb.min.x+cb.max.x,0);assert.equal(cb.min.y+cb.max.y,0);
const separate=await prepareScriptBatch([f('a.tks','BOX "A" 2 2 2\nMOVE 1 2 3\nBOX "B" 2 2 2\nMOVE 11 22 33'),f('b.tks',source)],options);
const sep=arrangeScriptBatch((await buildScriptBatch(separate,{build:specs=>specs.map(node),bounds})).items,null);
assert.equal(sep[1].matrix[12]-sep[0].matrix[12],10);assert.equal(sep[1].matrix[13]-sep[0].matrix[13],20);assert.equal(sep[1].matrix[14]-sep[0].matrix[14],30);
const skipped=await buildScriptBatch(prepared,{build:specs=>{if(specs[0].name==='Red Socket')throw Error('geometry failed');return specs.map(node);},bounds});
assert.equal(skipped.items.length,2);assert.match(skipped.errors[1],/Red.TKS: geometry failed/);
let active=true;assert.equal(await prepareScriptBatch(files,{...options,active:()=>active,progress:()=>{active=false;}}),null);
active=true;assert.equal(await buildScriptBatch(prepared,{build:()=>assert.fail('should stop'),bounds,active:()=>active,pause:async()=>{active=false;}}),null);
const invalid=await prepareScriptBatch([f('empty.tks','// comment'),{...f('large.tks',source),size:MAX_SCRIPT_BYTES+1},{name:'unreadable.tks',size:1,text:async()=>{throw Error('read failed');}},f('bad.stl','')],options);
assert.equal(invalid.ready.length,0);assert.equal(invalid.errors.length,4);assert.equal(isScriptFile({name:'a.tks.bak'}),false);
assert.ok(applyScriptNames(placed,{}));
// Optional real-world files, e.g. the barrel jack pack; validate each separately.
if(process.argv.length>2){
 const samples=process.argv.slice(2).map(path=>f(path,fs.readFileSync(path,'utf8')));
 const real=await prepareScriptBatch(samples,options);
 assert.equal(real.errors.length,0);assert.equal(real.ready.length,samples.length);
 for(const item of real.ready)assert.ok(item.specs.length>0);
 console.log('PASS real scripts:',samples.length);
}
console.log('PASS independent parser scopes, file failures, sequential build, geometry failures, cancellation, relative placement, adjustment metadata, spacing, multiple roots, existing parts, name allocation.');
// Exercise the actual workspace controller with browser/geometry boundaries
// replaced by narrow test doubles. Parser, batch processing and naming are real.
const workspace=fs.readFileSync(new URL('../src/renderer/script/workspace.js',import.meta.url),'utf8')
 .replace(/^import .*;\s*$/gm,'').replace(/^export class /m,'class ');
const commits=[],notifications=[];
let confirm=true;
const mocks={
 parseScript,countScriptObjects,MAX_SCRIPT_BYTES,WARN_OBJECTS:1000,CATALOG:[],KINDS:{},
 isScriptFile,prepareScriptBatch,buildScriptBatch,arrangeScriptBatch,applyScriptNames,
 buildScriptNodes:specs=>specs.map(node),conformArtwork:null,retainConformProfile:null,getGeometry:()=>({attributes:{position:{count:12}}}),
 toast:(...args)=>notifications.push(args),confirmDialog:async()=>confirm
};
const Controller=new Function(...Object.keys(mocks),workspace+'\nreturn ScriptWorkspace;')(...Object.values(mocks));
const doc={nodes:[],groupNameCounters:{}};
const ed={doc,busy:false,editing:false,bounds:(ns)=>ns.length?bounds(ns):{min:{x:Infinity,y:Infinity,z:Infinity},max:{x:-Infinity,y:-Infinity,z:-Infinity}},replaceNodes:(ids,ns)=>{commits.push({ids,ns});doc.nodes.push(...ns);}};
const app={editor:ed,designId:'A',viewMode:'design',setViewMode(mode){this.viewMode=mode;},meshMode:{active:false}};
const controller=Object.assign(Object.create(Controller.prototype),{app,editor:{value:'Unsaved scratch'},savedText:'Older script',status:{textContent:''},loading:false,generating:false});
await controller.openFiles(files);
assert.equal(commits.length,1);assert.equal(commits[0].ns.length,3);assert.equal(app.viewMode,'design');assert.equal(controller.editor.value,'Unsaved scratch');assert.match(controller.status.textContent,/broken.tks: Line 1/);
assert.equal(controller.generating,false);
await controller.openFiles([f('x.stl',''),files[0]]);assert.equal(commits.length,1);assert.match(notifications.at(-1)[0],/separately/);
confirm=false;await controller.openFiles([files[0]]);assert.equal(controller.editor.value,'Unsaved scratch');
confirm=true;await controller.openFiles([files[0]]);assert.equal(controller.editor.value,source);assert.equal(app.viewMode,'script');assert.equal(commits.length,1);
ed.busy=true;await controller.openFiles(files);assert.equal(commits.length,1);ed.busy=false;
await controller.openFiles([f('a.tks','bad'),f('b.tks','bad')]);assert.equal(commits.length,1);assert.match(controller.status.textContent,/Imported 0 of 2/);
const switching={name:'switch.tks',size:source.length,text:async()=>{app.designId='B';return source;}};
await controller.openFiles([switching,files[0]]);assert.equal(commits.length,1);assert.match(controller.status.textContent,/Nothing imported/);
console.log('PASS actual workspace controller: batch commit, errors, unsaved script preservation, single-file opening, mixed files, busy guard, all failures, design switch.');
