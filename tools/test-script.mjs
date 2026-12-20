import assert from 'node:assert/strict';
import {parseScript} from '../src/renderer/script/parser.mjs';
const [g]=parseScript('BOX "Plate" 80 50 5\nCOLOUR Blue\nCYLINDER "Hole" 3 7\nMOVE -30 0 -1\nHOLE\nGROUP ALL');
assert.equal(g.children.length,2);assert.deepEqual(g.children[1].size,[6,6,7]);assert.equal(g.children[1].hole,true);assert.deepEqual(g.children[1].position,[-30,0,-1]);assert.equal(g.children[0].color,'#1e88e5');
for(const s of ['BOX "a" -1 2 3','BOX "a 1 2 3','MOVE 1 2 3','BOX a 1 2 3\nalert(1)','BOX a 1 2 3\nGROUP ALL','BOX a 1 2 3\nCOLOUR constructor',''])assert.throws(()=>parseScript(s));
assert.equal(parseScript('SPHERE Ball 10\nROTATE 0 90 0 // comment')[0].rotation[1],90);
console.log('Tekton Script parser tests passed');
const pair='BOX a 10 10 10\nBOX b 10 10 10\n';
for(const cmd of ['GROUP','BUNDLE']) {
  const named=parseScript(pair+cmd+' ALL "Fred Smith" // comment')[0];
  assert.equal(named.name,'Fred Smith'); assert.equal(named.explicitName,true);
  assert.equal(parseScript(pair+cmd+' ALL')[0].explicitName,false);
  for(const bad of [' ALL ""',' ALL "   "',' ALL Fred',' ALL "Fred" extra',' ALL "Fred']) assert.throws(()=>parseScript(pair+cmd+bad),/Line 3:/);
}
import {applyScriptNames} from '../src/renderer/script/names.mjs';
const native = s => s.children ? {type:'group',mode:s.mode,name:s.name,groupNameAssigned:s.explicitName,children:s.children.map(native)} : {type:'shape',name:s.name};
const existing={Group:2,Bundle:4};
const run=s=>{const nodes=parseScript(s).map(native);return {nodes,counters:applyScriptNames(nodes,existing)};};
assert.equal(run(pair+'GROUP ALL').nodes[0].name,'Group 3');
assert.equal(run(pair+'BUNDLE ALL').nodes[0].name,'Bundle 5');
for(const name of ['Group','Group 999','FRED']) {const r=run(pair+`GROUP ALL "${name}"`);assert.equal(r.nodes[0].name,name);assert.equal(r.counters.Group,2);}
const nested=run(pair+'GROUP ALL "Fred"\nBOX c 10 10 10\nGROUP ALL');assert.equal(nested.nodes[0].name,'Fred');assert.equal(nested.nodes[0].children[0].name,'Fred');
assert.equal(run(pair+'GROUP ALL\nBOX c 10 10 10\nGROUP ALL').nodes[0].name,'Group 3');
assert.equal(run(pair+'GROUP ALL "Fred"\nBOX c 10 10 10\nGROUP ALL "New"').nodes[0].name,'New');
assert.deepEqual(existing,{Group:2,Bundle:4});
console.log('Optional script names and native naming integration tests passed');
