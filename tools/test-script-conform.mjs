import assert from 'node:assert/strict';
import {parseScript} from '../src/renderer/script/parser.mjs';
import {buildScriptNodes} from '../src/renderer/script/conform.mjs';
const base='CYLINDER "Body" 15 40\nBOX "Artwork" 5 5 1\n';
const parse=s=>parseScript(base+s);
for(const mode of ['RAISED','ENGRAVED','INLAID']) {
 const specs=parse(`CONFORM "Body" X 1 ${mode} REVERSE`);
 const op=specs[1].conform;assert.equal(op.targetIndex,0);assert.equal(op.mode,mode.toLowerCase());assert.equal(op.reverse,true);
 const nodes=buildScriptNodes(specs,s=>({...s}), (a,b,o)=>{assert.equal(b.name,'Body');assert.equal(o.engravingClearance,mode==='ENGRAVED'?0.1:undefined);return [...(o.mode==='inlaid'?[{...b,recess:true}]:[]),{...a,relief:true,hole:o.mode==='engraved'}];},(a,b)=>{b.history=a.name;});
 assert.equal(nodes[1].history,'Artwork');assert.equal(!!nodes[0].recess,mode==='INLAID');assert.equal(nodes[1].hole,mode==='ENGRAVED');
}
for(const s of ['CONFORM "Missing" X 1','CONFORM "Body" Q 1','CONFORM "Body" X 0','CONFORM "Body" X 101','CONFORM "Body" X 1 BAD','CONFORM "Body" X 1 RAISED BAD','CONFORM "Body" X 1\nMOVE 1 2 3'])assert.throws(()=>parse(s));
assert.throws(()=>parseScript('BOX A 1 1 1\nBOX A 1 1 1\nBOX B 1 1 1\nCONFORM "A" Z 1'));
assert.equal(parse('CONFORM "Body" X 1\nBUNDLE ALL "Assembly"')[0].children[1].conform.targetIndex,0);
console.log('PASS conform parsing, scope, modes, routing and history (simulated geometry)');
