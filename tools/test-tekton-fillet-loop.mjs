import fs from 'node:fs';
import Module from 'manifold-3d';
import {loopCutter} from '../src/renderer/core/fillet-loop.js';
import {featureEdges} from '../src/renderer/core/fillet-edges.js';
import {cornerProfile} from '../src/renderer/core/fillet-profile.js';
const m=await Module();m.setup();const b=fs.readFileSync(process.argv[2] || 'STAR.stl'),v=[];for(let i=0;i<b.readUInt32LE(80);i++)for(let j=0;j<3;j++)v.push([0,1,2].map(k=>b.readFloatLE(84+i*50+12+j*12+k*4)));
const solid=p=>{const mesh=new m.Mesh({numProp:3,vertProperties:Float32Array.from(p),triVerts:Uint32Array.from({length:p.length/3},(_,i)=>i)});mesh.merge();return new m.Manifold(mesh);};
const src=solid(v.flat());console.log('source',src.status(),src.volume());const z=Math.max(...v.map(p=>p[2]));const pending=new Set(featureEdges(v,v.map((_,i)=>i)).filter(e=>Math.abs(e.a[2]-z)<1e-5&&Math.abs(e.b[2]-z)<1e-5).map(e=>({...e,n:e.normals})));
while(pending.size){const seed=pending.values().next().value,chain=[seed];pending.delete(seed);for(let i=0;i<chain.length;i++)for(const e of pending)if([e.a,e.b].some(p=>[chain[i].a,chain[i].b].some(q=>Math.hypot(...p.map((x,k)=>x-q[k]))<1e-5))){chain.push(e);pending.delete(e);}for(const r of [.3,.9]){const p=loopCutter(chain,r,cornerProfile(r));if(!p){console.log('fallback',chain.length,r);continue;}const c=solid(p),out=src.subtract(c);if(c.status()!=='NoError'||out.status()!=='NoError'||out.volume()>=src.volume())throw Error('Boolean failed'); console.log(chain.length,r,c.status(),out.status(),out.volume(),out.numTri());}}
