const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/renderer/editor.js','utf8');
class V {constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}}
const b={min:new V(2,4,6),max:new V(12,24,36),isEmpty:()=>false,getCenter:()=>new V(7,14,21)};
let result; const ed=vm.runInNewContext('({'+src.slice(src.indexOf('  setSize(axis,'),src.indexOf('  setPosition(axis,'))+'})',{THREE:{Vector3:V},S:(...a)=>a,about:(p,s)=>({p,s})});
Object.assign(ed,{movableNodes:()=>[1],bounds:()=>b,scaleTargets:nodes=>({nodes,linked:false}),scaleSelection:r=>result=r});
for(const [axis,size] of [['x',10],['y',20],['z',30]]) for(const uniform of [false,true]) for(const centred of [false,true]) {ed.setSize(axis,size*2,uniform,centred);assert.deepEqual(result.p,centred?new V(7,14,21):b.min);assert.deepEqual(Array.from(result.s),['x','y','z'].map(a=>uniform||a===axis?2:1));}
console.log('PASS: 12 pivot and scale combinations');
