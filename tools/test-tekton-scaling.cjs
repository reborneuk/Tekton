const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync('src/renderer/view/gizmo.js','utf8');
const method = source.slice(source.indexOf('  _editLabel(key,'),source.indexOf('  // ---------------------------------------------------------------- notes'));
function run(key, uniform, value, action='Enter', changed=false, centred=false) {
 const calls=[]; let input; let timer;
 const box={min:{x:0,y:0,z:0},max:{x:10,y:20,z:30}};
 const ed={selection:new Set(['a']), movableNodes:()=>[1], movementAxes:()=>({local:false}), units:'mm', ruler:{x:2,y:3},setSize:(...a)=>calls.push(['size',...a]),setPosition:(...a)=>calls.push(['pos',...a])};
 const el={append(){},classList:{add(){},remove(){}}};
 const ctx={h:()=>input={events:{},addEventListener(k,f){this.events[k]=f},focus(){},select(){},remove(){}},formatLength:String,parseLength:Number,clearTimeout(){timer=null},setTimeout(f){timer=f;return 1},LIVE_MS:1000};
 const obj=vm.runInNewContext('({'+method+'})',ctx); Object.assign(obj,{editor:ed,box,labels:{[key]:{el}},refresh(){}});
 obj._editLabel(key,uniform,centred); input.value=value; input.events.input(); if(changed) ed.selection=new Set(['b']);
 if(action==='timer') timer(); else if(action==='blur') input.events.blur(); else input.events.keydown({key:action,stopPropagation(){},preventDefault(){}});
 return calls;
}
for(const axis of ['x','y','z']) {assert.deepEqual(run(axis,true,'40'),[['size',axis,40,true,false]]);assert.deepEqual(run(axis,false,'40'),[['size',axis,40,false,false]]);}
assert.deepEqual(run('x',true,'40','timer'),[['size','x',40,true,false]]);
assert.deepEqual(run('x',true,'40','blur'),[['size','x',40,true,false]]);
assert.deepEqual(run('x',true,'40','Escape'),[]);
assert.deepEqual(run('x',true,'40','Enter',true),[]);
assert.deepEqual(run('x',true,'-1'),[]);
assert.deepEqual(run('x',true,'10'),[]);
assert.deepEqual(run('e',true,'40'),[['pos','z',40]]);
assert.deepEqual(run('rx',true,'40'),[['pos','x',42]]);
assert.match(source,/this\._editLabel\(key, e\.shiftKey, e\.altKey\)/);
console.log('PASS: typed scaling event paths (14 cases plus click wiring)');

for(const axis of ['x','y','z']) {assert.deepEqual(run(axis,true,'40','Enter',false,true),[['size',axis,40,true,true]]);assert.deepEqual(run(axis,false,'40','Enter',false,true),[['size',axis,40,false,true]]);}
console.log('PASS: centred numerical event paths');
