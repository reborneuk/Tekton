import assert from 'node:assert/strict';
import {parseScript} from '../src/renderer/script/parser.mjs';
const p=s=>parseScript(s)[0];
const a=p('EXTRUDE "Wing" 4 0 0 20 0 12 10 0 10\nMOVE 10 20 3\nCOLOUR Blue');
assert.equal(a.kind,'extrusion');assert.equal(a.sketch.depth,4);assert.equal(a.sketch.items[0].pts.length,4);assert.deepEqual(a.position,[10,20,3]);
assert.equal(p('EXTRUDE A 2 0 0 5 0 0 5 0 0').sketch.items[0].pts.length,3);
for(const s of ['EXTRUDE A 0 0 0 5 0 0 5','EXTRUDE A 2 0 0 5 0 10 0','EXTRUDE A 2 0 0 5 5 0 5 5 0','EXTRUDE A 2 0 0 5 0','EXTRUDE A 2 0 0 5 0 5 0 0 5'])assert.throws(()=>p(s));
assert.equal(p('EXTRUDE A 2 0 0 5 0 5 5 2 2 0 5').sketch.items[0].pts.length,5);
console.log('PASS extrusion parser, concave outline, closure, invalid geometry and transforms');
