const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class V{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}clone(){return new V(this.x,this.y,this.z)}dot(v){return this.x*v.x+this.y*v.y+this.z*v.z}length(){return Math.sqrt(this.dot(this))}normalize(){return this.multiplyScalar(1/this.length())}multiplyScalar(k){this.x*=k;this.y*=k;this.z*=k;return this}negate(){return this.multiplyScalar(-1)}addScaledVector(v,k){this.x+=v.x*k;this.y+=v.y*k;this.z+=v.z*k;return this}sub(v){return this.addScaledVector(v,-1)}applyMatrix4(m){return this.addScaledVector(m,1)}}
class Box{setFromObject(m){return this}isEmpty(){return false}getSize(){return new V(100,100,100)}}
class Ray{set(o,d){this.o=o;this.d=d}intersectObject(m){const x=m.surface(this.o.y,this.o.z);return x===null?[]:[{point:new V(x,this.o.y,this.o.z)}]}}
const s=fs.readFileSync('src/renderer/editor.js','utf8');const ed=vm.runInNewContext('(new class {'+s.slice(s.indexOf('  _snapEmbedDepth('),s.indexOf('  clearSnapPoint('))+'})',{THREE:{Vector3:V,Box3:Box,Raycaster:Ray}});
const hit={normal:new V(1,0,0),mesh:{surface:()=>20}};const p={footprint:[new V(0,-4,0),new V(0,4,0),new V(0,0,4)],ghost:{matrix:new V(20,0,0)}};
assert.equal(ed._snapEmbedDepth(p,hit),0);let count=1;
for(const r of [5,10,20,40,100])for(const a of [0.5,1,2,4]){p.footprint=[new V(0,-a,0),new V(0,a,0),new V(0,0,a)];p.ghost.matrix=new V(r,0,0);hit.mesh.surface=y=>Math.abs(y)>r?null:Math.sqrt(r*r-y*y);assert.ok(Math.abs(ed._snapEmbedDepth(p,hit)-(r-Math.sqrt(r*r-a*a)))<1e-9);count++;}
p.footprint=[new V(0,101,0)];assert.equal(ed._snapEmbedDepth(p,hit),null);count++;p.footprint=[];assert.equal(ed._snapEmbedDepth(p,hit),null);count++;
console.log(`PASS: ${count} embed depth cases (analytic mock ray intersections)`);
