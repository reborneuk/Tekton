const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/renderer/view/gizmo.js','utf8');
class V {constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}}
const b={min:new V(0,0,0),max:new V(75,52,25),clone(){return this},getCenter:()=>new V(37.5,26,12.5),getSize:()=>new V(75,52,25)};
const g=vm.runInNewContext('({'+src.slice(src.indexOf('  _scaleDrag('),src.indexOf('  _thicknessDrag('))+'})',{THREE:{Vector3:V},MIN_SIZE:.01,S:(...s)=>s,about:(p,s)=>({p,s})});
let result, label, move,end;
Object.assign(g,{box:b,editor:{movableNodes:()=>[1],scaleTargets:nodes=>({nodes,linked:false}),startMatrices:()=>[],snap:0,snapValue:v=>v,planePoint:e=>e.p,applyScale:(n,s,r)=>result=r},_drag:(e,k,m,f)=>{move=m;end=f},_editLabel:(...a)=>label=a});
const handles=vm.runInNewContext('(function(){'+src.slice(src.indexOf('    for (const i of [0, 1]) {\n      const ex'),src.indexOf('    // seen from below the shape'))+'})',{ });
const items=[]; const host={_handle:()=>({addEventListener:(k,f)=>items.at(-1).click=f}),_scaleDrag:g._scaleDrag.bind(g)};
// Inject the local add helper used by _build.
vm.runInNewContext('('+handles.toString().replace('function(){','function(){const add=(el,pos)=>{const item={pos};items.push(item);return item;};')+')',{items}).call(host);
for(const item of items){const p=item.pos(b,b.getCenter());const axis=p[0]===37.5?'y':'x';const e={p:new V(...p)};item.click(e);end({type:'pointerup'},false);assert.equal(label[0],axis);move(e);assert.deepEqual(Array.from(result.s),[1,1,1]);for(const delta of [-5,5]){const q=new V(...p);q[axis]+=delta;move({p:q});const expected=1+2*delta*(p[axis==='x'?0:1]<b.getCenter()[axis]?-1:1)/b.getSize()[axis];assert.deepEqual(Array.from(result.s),axis==='x'?[expected,1,1]:[1,expected,1]);assert.equal(result.p[axis],b.getCenter()[axis]);move({p:q,shiftKey:true});assert.deepEqual(Array.from(result.s),[expected,expected,expected]);assert.equal(result.p.z,12.5);}}
console.log('PASS: all four midpoint mappings, click, zero displacement, both drag directions and uniform centre');
