// Read-only, mesh-accurate contact queries. All distances are millimetres.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { kernel, toSolid } from './solid.js';

export const CONTACT_TOLERANCE = 0.01;
const EPS=1e-6, MAX_SOLID_TRIANGLES=12000;
const tris=g=>(g.index?.count??g.attributes.position.count)/3;
const pos=g=>g.attributes.position;
const eligible=n=>!n.hidden&&!n.hole;
const metricCache=new WeakMap();
const localTrees=new WeakMap();
function tree(g){
  if(g.boundsTree)return g.boundsTree;
  if(!localTrees.has(g))localTrees.set(g,new MeshBVH(g,{indirect:true}));
  return localTrees.get(g);
}
function rigid(m){
  const e=m.elements,a=new THREE.Vector3(e[0],e[1],e[2]),b=new THREE.Vector3(e[4],e[5],e[6]),c=new THREE.Vector3(e[8],e[9],e[10]);
  return [a,b,c].every(v=>Math.abs(v.lengthSq()-1)<1e-8)&&Math.abs(a.dot(b))<1e-8&&Math.abs(a.dot(c))<1e-8&&Math.abs(b.dot(c))<1e-8;
}
function metric(mesh){
  const geometry=mesh.geometry, matrix=mesh.matrixWorld;
  if(rigid(matrix))return {geometry,matrix,bvh:tree(geometry)};
  // Bake the linear part for a true world-mm distance even under nonuniform scale
  // or shear. Translation remains outside the BVH, so moving does not rebuild it.
  const linear=matrix.clone().setPosition(0,0,0),key=linear.elements.join(',');
  let c=metricCache.get(mesh);
  if(!c||c.source!==geometry||c.key!==key){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',pos(geometry).clone());
    if(geometry.index)g.setIndex(geometry.index.clone());
    g.applyMatrix4(linear);
    g.boundsTree=new MeshBVH(g,{indirect:true});
    c={source:geometry,key,geometry:g,bvh:g.boundsTree};metricCache.set(mesh,c);
  }
  return {...c,matrix:new THREE.Matrix4().makeTranslation(matrix.elements[12],matrix.elements[13],matrix.elements[14])};
}
function bounds(mesh){
  if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
  return mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
}
function overlapDepth(a,b){
  return Math.min(...['x','y','z'].map(k=>Math.min(a.max[k],b.max[k])-Math.max(a.min[k],b.min[k])));
}
// Small, closed solids: exact volumetric intersection, including containment.
function overlapVolume(a,b){
  const api=kernel();
  if(!api||tris(a.geometry)+tris(b.geometry)>MAX_SOLID_TRIANGLES)return null;
  let s,t,sa,sb,r;
  try{
    s=toSolid(a.geometry);t=toSolid(b.geometry);
    if(!s||!t)return null;
    // Express both solids relative to A's translation for numeric stability.
    const offset=new THREE.Vector3().setFromMatrixPosition(a.matrixWorld);
    const mat=m=>{const q=m.clone();q.elements[12]-=offset.x;q.elements[13]-=offset.y;q.elements[14]-=offset.z;return q.elements;};
    sa=s.transform(mat(a.matrixWorld));sb=t.transform(mat(b.matrixWorld));
    r=api.Manifold.intersection(sa,sb);
    return r.status()==='NoError'?(r.isEmpty()?0:Math.abs(r.volume())):null;
  }catch{return null;}
  finally{for(const x of new Set([r,sa,sb,s,t]))if(x)try{x.delete();}catch{}}
}
// For large/non-manifold surfaces, a strict interior witness gives useful
// overlap evidence without running an expensive boolean. Ambiguous contact
// is reported separately; surface intersection alone is not volume overlap.
function interiorWitness(a,b,relative,tol){
  const p=pos(a.geometry),sample=Math.min(36,p.count);
  const directions=[new THREE.Vector3(1,.317,.193).normalize(),new THREE.Vector3(.233,1,.419).normalize()];
  const point=new THREE.Vector3();
  const box=b.geometry.boundingBox||(b.geometry.computeBoundingBox(),b.geometry.boundingBox);
  for(let i=0;i<sample;i++){
    point.fromBufferAttribute(p,Math.floor(i*p.count/sample)).applyMatrix4(relative);
    if(!box.containsPoint(point))continue;
    const d=b.bvh.closestPointToPoint(point,{},tol,tol+EPS);
    if(d&&d.distance<=tol)continue;
    let inside=true;
    for(const direction of directions){
      const hits=b.bvh.raycast(new THREE.Ray(point,direction),THREE.DoubleSide,0,Infinity).sort((x,y)=>x.distance-y.distance);
      let count=0,last=-Infinity;
      for(const hit of hits){if(hit.distance>EPS&&hit.distance-last>EPS){count++;last=hit.distance;}}
      if(count%2===0){inside=false;break;}
    }
    if(inside)return true;
  }
  return false;
}
export function classifyContact(a,b,boxA=bounds(a),boxB=bounds(b),tol=CONTACT_TOLERANCE){
  const depth=overlapDepth(boxA,boxB);
  if(depth < -tol-EPS)return 'clear';
  if(Math.abs(a.matrixWorld.determinant())<1e-12||Math.abs(b.matrixWorld.determinant())<1e-12)return 'unknown';
  const A=metric(a),B=metric(b);
  const rel=A.matrix.clone().invert().multiply(B.matrix);
  // Nearest point in world-mm metric; tests actual triangles, not AABBs.
  const near=A.bvh.closestPointToGeometry(B.geometry,rel,{}, {},tol+EPS,tol+EPS);
  const close=!!near&&near.distance<=tol+EPS;
  // At least one world axis has no volumetric overlap.
  if(depth<=EPS)return close?'touching':'clear';
  const volume=overlapVolume(a,b);
  if(volume!==null)return volume>1e-8?'overlapping':close?'touching':'clear';
  const inverse=rel.clone().invert();
  if(interiorWitness(B,A,rel,tol)||interiorWitness(A,B,inverse,tol))return 'likely';
  // Intersecting skins or a near surface without a solid-volume result.
  if(close)return 'contact';
  // No surface contact, but containment could not be conclusively ruled out.
  // If the bounds cannot contain either mesh and surfaces are separate, clear.
  if(!boxA.containsBox(boxB)&&!boxB.containsBox(boxA))return 'clear';
  return 'unknown';
}
export function detectContacts(nodes,selected,meshes,{maxPairs=24,budget=45,now=()=>performance.now()}={}){
  const candidates=nodes.filter(eligible).map(n=>({node:n,mesh:meshes.get(n.id)})).filter(x=>x.mesh&&x.mesh.geometry?.attributes.position?.count>=3&&x.mesh.visible!==false);
  const moving=candidates.filter(x=>selected.has(x.node.id)&&!x.node.locked);
  const targets=candidates.filter(x=>!selected.has(x.node.id));
  if(!moving.length)return {state:'inactive',hits:[],incomplete:false};
  for(const x of [...moving,...targets])x.box=bounds(x.mesh);
  const hits=new Map(),rank={touching:1,contact:2,likely:3,overlapping:4};
  let checked=0,incomplete=false;
  const start=now();
  let stop=false;
  for(const a of moving){
    for(const b of targets){
      if(overlapDepth(a.box,b.box)<-CONTACT_TOLERANCE-EPS)continue;
      if(checked>=maxPairs||(checked>0&&now()-start>budget)){incomplete=true;stop=true;break;}
      checked++;
      let state;try{state=classifyContact(a.mesh,b.mesh,a.box,b.box);}catch{state='unknown';}
      if(state==='unknown'){incomplete=true;continue;}
      if(state==='clear')continue;
      if(!hits.has(b.node.id)||rank[state]>rank[hits.get(b.node.id).state])hits.set(b.node.id,{id:b.node.id,name:b.node.name||b.node.kind||'Object',state});
    }
    if(stop)break;
  }
  const list=[...hits.values()];
  const state=list.some(h=>h.state==='overlapping')?'overlapping':list.some(h=>h.state==='likely')?'likely':list.some(h=>h.state==='contact')?'contact':list.some(h=>h.state==='touching')?'touching':incomplete?'unknown':'clear';
  return {state,hits:list,incomplete};
}
