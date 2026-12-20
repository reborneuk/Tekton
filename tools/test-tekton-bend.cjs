const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync('src/renderer/core/printtools.js','utf8');
const bounds=M=>{const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];M.v.forEach((x,i)=>{let a=i%3;min[a]=Math.min(min[a],x);max[a]=Math.max(max[a],x)});return {min,max,size:max.map((x,i)=>x-min[i]),center:max.map((x,i)=>(x+min[i])/2)}};
const code=core.slice(core.indexOf('export function deformMesh'),core.indexOf('// ------------------------------------------------------------------ wrap round a cylinder')).replace('export function','function');
const f=vm.runInNewContext(code+'\ndeformMesh',{meshBounds:bounds,AX:{x:0,y:1,z:2},prepareDeformMesh:M=>M,Float32Array,Uint32Array,Int32Array});
const near=(a,b)=>assert(Math.abs(a-b)<0.00002,`${a} != ${b}`);let count=0;
for(let a=0;a<3;a++){const b=a===2?0:2,c=3-a-b;const v=[];for(const x of [-18.5,0,18.5])for(const h of [-4,0,4])for(const w of [-3,0,3]){let p=[0,0,0];p[a]=x;p[b]=h;p[c]=w;v.push(...p)}const M={v:Float32Array.from(v),t:Uint32Array.from([0,1,2])};for(const angle of [-350,-180,-90,-1,0,1,90,180,350]){const out=f(M,'bend',{axis:'xyz'[a],angle,prepared:M});const R=37/(angle*Math.PI/180);for(let i=0;i<v.length;i+=3){const phi=v[i+a]/R;near(out.v[i+a],angle?(R+v[i+b])*Math.sin(phi):v[i+a]);near(out.v[i+b],angle?-R+(R+v[i+b])*Math.cos(phi):v[i+b]);near(out.v[i+c],v[i+c]);}assert.deepEqual(Array.from(M.v),v);count++;}}
// Thick cross-section must not cross the centre of curvature, for either sign.
for(const angle of [-350,350]){const M={v:Float32Array.from([-2,0,-4,2,0,4,0,0,0]),t:Uint32Array.from([0,1,2])};const o=f(M,'bend',{axis:'x',angle,prepared:M});assert(o.v.every(Number.isFinite));near(o.v[6],0);near(o.v[8],0);count++;}
console.log(`PASS ${count} planar bend cases: centreline, cross-section, untouched transverse coordinate, both signs, source immutability`);
