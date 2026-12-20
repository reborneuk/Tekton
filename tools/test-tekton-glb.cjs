const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const read=p=>fs.readFileSync(p,'utf8');
const io=read('src/renderer/core/io.js'), ops=read('src/renderer/core/meshops.js'), doc=read('src/renderer/core/doc.js');
class Color {constructor(r=1,g=1,b=1){Object.assign(this,{r,g,b})} copy(c){Object.assign(this,c);return this}}
class Vector3 {fromBufferAttribute(a,i){this.x=a.getX(i);this.y=a.getY(i);this.z=a.getZ(i);return this} applyMatrix4(m){this.x*=m.scale;this.y*=m.scale;this.z*=m.scale;return this}}
const attr=a=>({count:a.length/3,array:a,getX:i=>a[3*i],getY:i=>a[3*i+1],getZ:i=>a[3*i+2]});
const matrix={scale:1,determinant:()=>1};
const ctx=vm.createContext({THREE:{Color,Vector3},Float32Array,Uint32Array,Int32Array,Float64Array,Uint8Array,Map,Math,Array,console,atob,btoa,bakedWorldGeometry:n=>n.geo,ownColors:n=>!!n.geo.attributes.color,uid:()=>String(Math.random())});
vm.runInContext(io.slice(io.indexOf('function flatten('),io.indexOf('function meshNode(')),ctx);
vm.runInContext(ops.replace(/^import .*;$/gm,'').replace(/export /g,''),ctx);
vm.runInContext(doc.slice(doc.indexOf('function toBase64('),doc.indexOf('export function deserializeDoc')).replace(/export /g,'')+doc.slice(doc.indexOf('export function deserializeDoc'),doc.indexOf('export function deserializeDoc')+doc.slice(doc.indexOf('export function deserializeDoc')).indexOf('\n}\n')+3).replace(/export /g,'')+'\nconst IDENT = []; const defaultWorkplane = () => ({});',ctx);
for(const path of process.argv.slice(2)){
 const b=fs.readFileSync(path),len=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+len)),start=28+len;
 const a=i=>{const ac=j.accessors[i],v=j.bufferViews[ac.bufferView];return new Float32Array(b.buffer.slice(b.byteOffset+start+(v.byteOffset||0)+(ac.byteOffset||0),b.byteOffset+start+(v.byteOffset||0)+(ac.byteOffset||0)+ac.count*12))};
 const p=a(0),c=a(2),geo={attributes:{position:attr(p),color:attr(c)},groups:[]};
 const root={updateMatrixWorld(){},traverse(fn){fn({isMesh:true,geometry:geo,matrixWorld:matrix,material:{color:new Color()}})}};
 const output={},positions=ctx.flatten(root,null,output);assert.deepEqual(positions,p);assert.deepEqual(output.colors,c);
 const n={geo,kind:'mesh',params:{mesh:{}},name:'Electronics',id:'original'};
 const parts=ctx.separateColoredNode(n);assert(parts.length>1);
 const histogram=(p,c)=>{const m=new Map();for(let i=0;i<p.length;i+=9){const key=Array.from(p.subarray(i,i+9)).join(',')+'|'+Array.from(c.subarray(i,i+9)).join(',');m.set(key,(m.get(key)||0)+1)}return m};
 const expected=histogram(p,c),actual=new Map();for(const part of parts){const m=part.params.mesh;for(const [k,v] of histogram(m.positions,m.colors))actual.set(k,(actual.get(k)||0)+v)}
 for(const [k,v] of actual)assert(v<=expected.get(k));
 const valid=ctx.soupToMesh(p);assert.equal(parts.reduce((s,n)=>s+n.params.mesh.positions.length/9,0),valid.t.length/3);
 const saved=ctx.serializeDoc({name:'test',nodes:parts,workplane:{}}),reopened=ctx.deserializeDoc(saved);for(let i=0;i<parts.length;i++)assert.deepEqual(reopened.nodes[i].params.mesh.colors,parts[i].params.mesh.colors);
 console.log('PASS',path,parts.length,'shells; original face colours and save/reopen');
}
