import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseScript} from '../src/renderer/script/parser.mjs';
const catalogue=[{id:'frustum',kind:'cone',color:'#123456',params:{top:5}},{id:'tube',kind:'tube',color:'#abcdef',size:[20,20,6]},{id:'sketch',kind:'extrusion',special:'sketch'},{id:'box-hole',kind:'box',color:'#abcdef',hole:true}];
const specs=parseScript('SHAPE FRUSTUM "Transition"\nMOVE 1 2 3\nSHAPE tube "Tube"\nSHAPE box-hole "Hole"\nBUNDLE ALL "Test"',catalogue)[0].children;
assert.equal(specs[0].catalogId,'frustum');assert.deepEqual(specs[0].position,[1,2,3]);assert.equal(specs[2].hole,true);
for(const s of ['SHAPE sketch a','SHAPE missing a','SHAPE tube ""','SHAPE tube a 2'])assert.throws(()=>parseScript(s,catalogue));
const source=fs.readFileSync(new URL('../src/renderer/script/workspace.js',import.meta.url),'utf8');
const body=source.split('function nativeNode(spec) {')[1].split('\nconst buildNodes')[0].trim().slice(0,-1);
class Matrix4 {compose(p,q,s){this.s=s;return this;}toArray(){return this.s.v;}}
class Vector3 {constructor(...v){this.v=v;}}
class Quaternion {setFromEuler(){return this;}}
const THREE={Matrix4,Vector3,Quaternion,Euler:class{}};
const native=new Function('THREE','CATALOG','nodeFromCatalog','makeShape','defaultParams','makeGroup',`return function nativeNode(spec){${body}}`)(THREE,catalogue,e=>({params:e.params,matrix:[1,0,0,0,0,1,0,0,0,0,e.size?e.size[2]/20:1]}),()=>({}),()=>({}),()=>({}));
assert.equal(native(specs[0]).params.top,5);assert.deepEqual(native(specs[1]).matrix,[1,1,.3]);
console.log('Catalogue routing, preset parameters, native size and rejection tests passed (mock native factory)');
