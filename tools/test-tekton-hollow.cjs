const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const src = fs.readFileSync('src/renderer/core/meshops.js','utf8');
const body = src.slice(src.indexOf('export function hollow('),src.indexOf('// ------------------------------------------------------------------ tubes, patterns, slices')).replace('export function','function');
function run(options, failBase=false, failOpening=false, disconnected=false) {
  const calls=[], made=[];
  const shape=(name)=>{const s={name,delete(){calls.push('free:'+name)},status:()=> 'NoError',isEmpty:()=>false,boundingBox:()=>({min:[0,0,name==='inner'||name==='placed'||name==='component'&&!disconnected?0:5],max:[20,20,name==='inner'||name==='placed'||name==='component'&&!disconnected?30:25]}),decompose:()=>[shape('component')],slice(z){calls.push(['slice',name,z]);return section(name==='outer'?failBase:failOpening)},translate(x,y,z){calls.push(['translate',x,y,z]);return shape('placed')},add(){calls.push('extend');return shape('extended')},subtract(s){calls.push(['subtract',s.name]);return shape('result')},getMesh:()=>({numProp:3,vertProperties:[0,0,7,10,0,7]})};made.push(s);return s;};
  const section=(empty)=>{const s=shape('section');s.isEmpty=()=>empty;s.area=()=>empty?0:100;s.offset=(d,j)=>{calls.push(['offset',d,j]);return section(empty)};s.intersect=()=>section(empty);return s;};
  const api={Manifold:{extrude(s,h){calls.push(['extrude',h]);return shape('prism')},cylinder(){calls.push('drain');return shape('cylinder')}}};
  const M={name:'original'};
  const ctx={needKernel:()=>api,cellFor:()=>.5,distanceField:(m)=>{calls.push(['field',m.name]);return m},meshToSolid:()=>shape('outer'),fieldSolid:(a,f,l)=>{calls.push(['level',f.name,l]);return shape('inner')},solidToMesh:s=>({name:s.name}),free:ss=>ss.forEach(s=>s.delete())};
  vm.createContext(ctx);vm.runInContext(body+';this.hollow=hollow',ctx);
  let error;try{assert.equal(ctx.hollow(M,options).name,'result')}catch(e){error=e;}
  assert.equal(calls.filter(c=>typeof c==='string'&&c.startsWith('free:')).length,made.length);
  return {calls,error};
}
for(const drains of [0,1,2]){const {calls,error}=run({drains});assert.ifError(error);assert.equal(calls.filter(c=>c==='drain').length,drains);assert.ok(!calls.includes('extend'));assert.deepEqual(calls.find(c=>Array.isArray(c)&&c[0]==='field'),['field','original']);}
const {calls,error}=run({openBottom:true,drains:2});assert.ifError(error);assert.ok(calls.includes('extend'));assert.ok(!calls.includes('drain'));assert.deepEqual(calls.find(c=>Array.isArray(c)&&c[0]==='level'),['level','extended',2]);assert.ok(calls.some(c=>Array.isArray(c)&&c[0]==='slice'&&c[1]==='inner'&&c[2]===5));
assert.match(run({openBottom:true},true).error.message,/flat base/);assert.match(run({openBottom:true},false,true).error.message,/No bottom opening/);
console.log('PASS hollow routing, closed and drain modes, footprint extension, opening checks and cleanup (mock kernel)');

const tube = run({tube:true,drains:2});assert.ifError(tube.error);assert.equal(tube.calls.filter(c=>c==='extend').length,0);assert.ok(!tube.calls.some(c=>Array.isArray(c)&&c[0]==='field'));assert.deepEqual(tube.calls.find(c=>Array.isArray(c)&&c[0]==='offset'),['offset',-2,'Miter']);assert.deepEqual(tube.calls.find(c=>Array.isArray(c)&&c[0]==='extrude'),['extrude',24]);assert.ok(tube.calls.some(c=>Array.isArray(c)&&c[0]==='slice'&&c[1]==='outer'&&c[2]===15));assert.ok(!tube.calls.includes('drain'));assert.ok(tube.calls.some(c=>Array.isArray(c)&&c[0]==='slice'&&c[1]==='placed'&&c[2]===25));assert.match(run({tube:true},false,false,true).error.message,/do not connect/);
console.log('PASS tube routing, both openings, connected cavity guard and cleanup (mock kernel)');
