import assert from 'node:assert/strict';
import { ensureGroupNames, retainGroupName } from '../src/renderer/core/group-names.mjs';
const group = (mode='union',name='',children=[]) => ({type:'group',mode,name,children});
const a=group(), b=group(), c=group('bundle');
const doc={nodes:[a,b,c]};
ensureGroupNames(doc); assert.deepEqual(doc.nodes.map(n=>n.name),['Group 1','Group 2','Bundle 1']);
a.name='Fred'; doc.nodes.shift(); ensureGroupNames(doc); assert.equal(b.name,'Group 2');
const d=group(); doc.nodes.push(d); ensureGroupNames(doc); assert.equal(d.name,'Group 3');
const saved=JSON.parse(JSON.stringify(doc)); saved.nodes=[]; ensureGroupNames(saved); saved.nodes.push(group(),group('bundle')); ensureGroupNames(saved); assert.deepEqual(saved.nodes.map(n=>n.name),['Group 4','Bundle 2']);
const legacy={nodes:[group('union','Group 7'),group('union','Group'),group('bundle','Bundle'),group('union','Custom')]}; ensureGroupNames(legacy); assert.deepEqual(legacy.nodes.map(n=>n.name),['Group 7','Group 8','Bundle 1','Custom']);
const nested={nodes:[group('union','',[group(),group('bundle')])]}; ensureGroupNames(nested); assert.equal(nested.nodes[0].name,'Group 2'); assert.equal(nested.nodes[0].children[0].name,'Group 1');
const snapshot=structuredClone(doc.nodes); doc.nodes.push(group()); ensureGroupNames(doc); doc.nodes=snapshot; ensureGroupNames(doc); doc.nodes.push(group()); ensureGroupNames(doc); assert.equal(doc.nodes.at(-1).name,'Group 5');
const duplicate=structuredClone(b); doc.nodes.push(duplicate); ensureGroupNames(doc); assert.equal(duplicate.name,'Group 2');
console.log('Group and bundle naming tests passed');
// User names that happen to look numbered do not alter the sequence.
const renamed={nodes:[group()]}; ensureGroupNames(renamed); renamed.nodes[0].name='Group 999'; renamed.nodes.push(group()); ensureGroupNames(renamed); assert.equal(renamed.nodes[1].name,'Group 2');

// Extending a container preserves its name without allocating a new number.
for (const mode of ['union', 'bundle']) {
  const label = mode === 'bundle' ? 'Bundle' : 'Group';
  const original = group(mode), loose = {type:'shape'};
  const project = {nodes:[original,loose]};
  ensureGroupNames(project);
  original.name = 'Fred';
  const parent = group(mode,'',[structuredClone(original),loose]);
  retainGroupName(parent,project.nodes);
  project.nodes = [parent]; ensureGroupNames(project);
  assert.equal(parent.name,'Fred');
  assert.equal(project.groupNameCounters[label],1);
  assert.equal(parent.children[0].name,'Fred');
  const second = group(mode); project.nodes.push(second); ensureGroupNames(project);
  assert.equal(second.name,`${label} 2`);
  const combined = group(mode,'',[parent,second]);
  retainGroupName(combined,project.nodes); project.nodes=[combined]; ensureGroupNames(project);
  assert.equal(combined.name,`${label} 3`);
  assert.equal(combined.children[0].name,'Fred');
  assert.equal(combined.children[1].name,`${label} 2`);
  const rebuilt = group(mode); retainGroupName(rebuilt,[parent,loose],'Explicit');
  assert.equal(rebuilt.name,'Explicit');
  const cross = group(mode === 'bundle' ? 'union' : 'bundle');
  retainGroupName(cross,[original,loose]); assert.equal(cross.name,'');
  const fresh = group(mode); retainGroupName(fresh,[loose,loose]); assert.equal(fresh.name,'');
  const saved = JSON.parse(JSON.stringify(project)); ensureGroupNames(saved);
  assert.equal(saved.nodes[0].children[0].name,'Fred');
}
console.log('Name retention tests passed');
