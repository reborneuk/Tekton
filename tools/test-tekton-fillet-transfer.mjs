import assert from 'node:assert/strict';
import fs from 'node:fs';
const code=fs.readFileSync(new URL('../src/renderer/core/fillet-transfer.js',import.meta.url),'utf8').replace(/^import .*;\n/gm,'').replace('export function','function');
class Geo{setAttribute(){return this}applyMatrix4(){return this}dispose(){}clone(){return this}}
const THREE={BufferGeometry:Geo,Float32BufferAttribute:class{}};
const transfer=new Function('THREE','mat4','ownColors','solidBoolean','inspectSolid','meshNode','soupToMesh',code+'\nreturn transferComponentFillets')(THREE,x=>x,()=>false,([g])=>({volume:g.volume- (g.cut?2:0),attributes:{position:{array:[]}},dispose(){}}),g=>({closed:true,parts:1,volume:g.volume}),(_,k)=>({...k,modified:true}),()=>null);
const a={id:'a'},b={id:'b'},h={id:'h',hole:true},nested={type:'group'};const kids=[a,b,h,nested];const group={mode:'union',params:{filletCutters:[[0,0,0]]}};
const result=transfer(group,kids,k=>Object.assign(new Geo(),{volume:10,cut:k===a}));assert.equal(result.count,1);assert(result.kids[0].modified);assert.equal(result.kids[1],b);assert.equal(result.kids[2],h);assert.equal(result.kids[3],nested);assert.equal(transfer({mode:'union'},kids,()=>null).count,0);console.log('PASS component transfer routing, unchanged component, negatives, nested groups, legacy group (simulated kernel)');
const panel=fs.readFileSync(new URL('../src/renderer/ui/fillet-panel.js',import.meta.url),'utf8');let stored;const localStorage={setItem:(k,v)=>stored=JSON.parse(v)};const save=new Function('localStorage','return function '+panel.match(/saveSettings\(\)\{try\{.*?\}catch\{\}\}/)[0])(localStorage);save.call({radius:2.5,pick:{follow:false,angle:42}});assert.deepEqual(stored,{radius:2.5,follow:false,angle:42});console.log('PASS settings persistence payload');
