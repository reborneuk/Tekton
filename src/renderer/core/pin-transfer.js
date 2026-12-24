// Tekton: rigid, handedness-correct transfer of a locating pin pattern.
import * as THREE from 'three';
import {flatRegion} from '../view/facehl.js';
import {faceBasis} from '../view/face-align.js';
import {pinSpec,boundRadius,pinFrustum,socketInradius} from './pin-profile.js';
import {featureFrame,preservePinLinks,registerPinLink,linkFrame,matchingFeatureScale} from './pin-links.js';
import {mat4,ownColors} from './doc.js';
import {nodeToMesh,meshToSolid,solidToMesh,meshNode,edgeTable} from './meshops.js';
import {toSolid} from './solid.js';

const overlap=.08,wall=.4;
export const validTransferNode=n=>!!(n&&!n.locked&&!n.hidden&&!n.hole);
const xy=(v)=>({x:v.x,y:v.y});
export function transferFace(hit,frameOverride=null){
  if(!validTransferNode(hit?.node)||hit.faceIndex==null||!hit.mesh?.geometry)throw Error('Choose an unlocked flat solid face.');
  const z=hit.normal.clone().normalize();
  if(z.lengthSq()<.99)throw Error('Invalid face normal.');
  const [x,y]=faceBasis(z.toArray()).map(v=>new THREE.Vector3(...v));
  const frame=frameOverride||new THREE.Matrix4().makeBasis(x,y,z).setPosition(hit.point),inv=frame.clone().invert();
  const region=flatRegion(hit.mesh.geometry,hit.faceIndex);
  const project=p=>{
    const v=new THREE.Vector3(...p).applyMatrix4(hit.mesh.matrixWorld).applyMatrix4(inv);
    if(Math.abs(v.z)>.005)throw Error('Choose a genuinely flat face.');
    return xy(v);
  };
  const triangles=[],edges=[];
  for(let i=0;i<region.fill.length;i+=9)triangles.push([0,3,6].map(k=>project(region.fill.slice(i+k,i+k+3))));
  for(let i=0;i<region.outline.length;i+=6)edges.push([0,3].map(k=>project(region.outline.slice(i+k,i+k+3))));
  if(!triangles.length||!edges.length)throw Error('Could not identify a bounded flat face.');
  return {node:hit.node,matrix:[...hit.node.matrix],mesh:hit.mesh,geometry:hit.mesh.geometry,frame,inv,region:region.tris,triangles,edges};
}
export function transferPoint(face,hit){
  if(!face||hit?.node!==face.node||hit.mesh!==face.mesh||!face.region.has(hit.faceIndex))return null;
  const p=hit.point.clone().applyMatrix4(face.inv);
  return Math.abs(p.z)<.005?xy(p):null;
}
const cross=(a,b,p)=>(b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
function edgeDistance(p,a,b){
  const dx=b.x-a.x,dy=b.y-a.y,l=dx*dx+dy*dy;
  const t=l?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/l)):0;
  return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);
}
export function fitsFace(face,p,r){
  const inFace=face.triangles.some(([a,b,c])=>{
    const d=[cross(a,b,p),cross(b,c,p),cross(c,a,p)];
    return d.every(v=>v>=-1e-7)||d.every(v=>v<=1e-7);
  });
  return inFace&&face.edges.every(([a,b])=>edgeDistance(p,a,b)>=r);
}
const pinRadius=s=>s.r+s.slope*overlap;
const socketRadius=s=>pinRadius(s)+s.clearance;
const socketBound=s=>boundRadius(s,socketRadius(s),s.clearance);
export function validatePinPlacement(face,p,params,pattern=[]){
  const s=pinSpec(params);
  if(!fitsFace(face,p,boundRadius(s,pinRadius(s))+wall))throw Error('Pin is too close to the flat face boundary.');
  if(pattern.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<socketBound(s)+socketBound(pinSpec(q.params))+wall))
    throw Error('Pins and their matching sockets need more separation.');
  return {x:p.x,y:p.y,params:{...params}};
}
export function transferredPattern(pattern,anchor,degrees=0){
  if(!pattern.length||!Number.isFinite(degrees)||!Number.isFinite(anchor.x)||!Number.isFinite(anchor.y))throw Error('Invalid pattern placement.');
  const c=pattern.reduce((s,p)=>({x:s.x+p.x/pattern.length,y:s.y+p.y/pattern.length}),{x:0,y:0});
  const t=degrees*Math.PI/180,cs=Math.cos(t),sn=Math.sin(t);
  // Flip Y between outward-facing frames; the mating faces oppose each other.
  return pattern.map(p=>{
    const x=p.x-c.x,y=c.y-p.y;
    return {x:anchor.x+cs*x-sn*y,y:anchor.y+sn*x+cs*y,params:{...p.params}};
  });
}
export function fitsSockets(face,positions){
  return positions.every(p=>fitsFace(face,p,socketBound(pinSpec(p.params))+wall));
}
export function transferPreview(face,p,socket=false,angle=0){
  const s=pinSpec(p.params);
  return socket?pinFrustum(face.frame,p,-1,-overlap,s.depth,socketRadius(s),s.r+s.clearance-s.slope*s.depth,angle,s.shape,s.clearance)
    :pinFrustum(face.frame,p,1,-overlap,s.length,pinRadius(s),s.tip,0,s.shape);
}
export function applyTransfer(source,target,pattern,anchor,angle){
  if(!validTransferNode(source.node)||!validTransferNode(target.node)||source.node===target.node)
    throw Error('Choose two different unlocked solid objects.');
  if([source,target].some(f=>f.matrix.some((v,i)=>v!==f.node.matrix[i])||f.mesh.geometry!==f.geometry))
    throw Error('An object changed; restart Pin Transfer.');
  const checked=[];
  for(const p of pattern)checked.push(validatePinPlacement(source,p,p.params,checked));
  const positions=transferredPattern(checked,anchor,angle);
  if(!fitsSockets(target,positions))throw Error('The socket pattern does not fit the flat face.');
  const all=new Set(),geos=[],keep=s=>{if(!s)throw Error('Pin Transfer requires closed solid objects.');all.add(s);return s;};
  const make=(g,node)=>{
    geos.push(g);
    if(node&&ownColors(node)){const c=new THREE.Color(node.color),v=new Float32Array(g.attributes.position.count*3);for(let i=0;i<v.length;i+=3)c.toArray(v,i);g.setAttribute('color',new THREE.BufferAttribute(v,3));}
    return keep(toSolid(g));
  };
  try{
    const ma=nodeToMesh(source.node),mb=nodeToMesh(target.node),sa=keep(meshToSolid(ma)),sb=keep(meshToSolid(mb));
    const probe=(solid,face,p,depth,r)=>{
      const test=make(pinFrustum(face.frame,p,-1,.025,depth,r,r)),inside=keep(solid.intersect(test));
      if(inside.volume()<test.volume()*.9995)throw Error('Not enough material behind a pin or socket.');
    };
    for(let i=0;i<checked.length;i++){
      const p=checked[i],q=positions[i],s=pinSpec(p.params);
      probe(sa,source,p,.5,boundRadius(s,pinRadius(s))+wall);
      probe(sb,target,q,s.depth+wall,socketBound(s)+wall);
      const protrusion=make(pinFrustum(source.frame,p,1,.025,s.length,s.r-s.slope*.025,s.tip,0,s.shape));
      const occupied=keep(sa.intersect(protrusion));
      if(occupied.volume()>Math.max(.001,protrusion.volume()*.0001))throw Error('A pin would collide with its own object.');
    }
    let a=sa,b=sb;
    for(let i=0;i<checked.length;i++){
      const p=make(transferPreview(source,checked[i]),source.node),q=make(transferPreview(target,positions[i],true,angle),target.node);
      const na=keep(a.add(p)),nb=keep(b.subtract(q));
      if(na.status()!=='NoError'||nb.status()!=='NoError'||na.isEmpty()||nb.isEmpty()||na.volume()<=a.volume()+.001||nb.volume()>=b.volume()-.001)
        throw Error('Could not create the complete pin and socket pattern.');
      a=na;b=nb;
    }
    const result=[source,target].map((f,i)=>{
      const mesh=solidToMesh(i?b:a,!!(i?mb:ma).c);
      if(edgeTable(mesh).cnt.some(n=>n!==2))throw Error('Pin Transfer result was not watertight.');
      const n=meshNode(mesh,f.node,{keepId:true});
      // Preserve cut identity if a previously cut object is used on another face.
      if(f.node.pinCut)n.pinCut={...f.node.pinCut,frame:mat4(n.matrix).invert().multiply(mat4(f.node.matrix)).multiply(mat4(f.node.pinCut.frame)).toArray()};
      preservePinLinks(f.node,n);
      return n;
    });
    for(let i=0;i<checked.length;i++)registerPinLink(result[0],result[1],featureFrame(source.frame,checked[i]),featureFrame(target.frame,positions[i],true,angle),checked[i].params);
    return result;
  }finally{for(const s of all)s.delete();for(const g of geos)g.dispose();}
}

// Locate the flat region adjoining an existing pin without raycasting into
// its protruding tip. The target frame is fixed by the existing mate.
function linkedTargetFace(node,mesh,frame,base){
  const geo=mesh.geometry,pos=geo.attributes.position,index=geo.index;
  const inv=frame.clone().invert(),normal=new THREE.Vector3().setFromMatrixColumn(frame,2);
  const n=(index?index.count:pos.count)/3;
  let best=null,distance=Infinity;
  const triangle=new THREE.Triangle();
  for(let i=0;i<n;i++){
    const points=[0,1,2].map(j=>new THREE.Vector3().fromBufferAttribute(pos,index?index.getX(i*3+j):i*3+j).applyMatrix4(mesh.matrixWorld));
    if(points.some(v=>Math.abs(v.clone().applyMatrix4(inv).z)>.005))continue;
    triangle.set(...points);
    if(triangle.getNormal(new THREE.Vector3()).dot(normal)<.999)continue;
    const closest=triangle.closestPointToPoint(base,new THREE.Vector3()),d=closest.distanceToSquared(base);
    if(d<distance){distance=d;best={node,mesh,faceIndex:i,normal,point:closest};}
  }
  return best?transferFace(best,frame):null;
}
export function autoTransferTarget(source,lookup,meshLookup){
  const candidates=[];
  for(const l of source.node.pinLinks||[]){
    if(l.params?.kind==='magnet'||l.role!=='socket'||l.self!==source.node.id||l.meshId!==source.node.params?.mesh?.id)continue;
    const other=lookup(l.partner),mate=other?.pinLinks?.find(k=>k.id===l.id&&k.role==='pin'&&k.self===other.id&&k.partner===source.node.id&&k.meshId===other.params?.mesh?.id);
    if(!validTransferNode(other)||!mate||other===source.node)continue;
    const a=linkFrame(source.node,l),b=linkFrame(other,mate);
    const scale=matchingFeatureScale(a,b);if(scale===null)continue;
    const local=new THREE.Vector3().setFromMatrixPosition(a).applyMatrix4(source.inv);
    const outward=new THREE.Vector3().setFromMatrixColumn(source.frame,2),inward=new THREE.Vector3().setFromMatrixColumn(a,2).normalize();
    if(Math.abs(local.z)>.005||outward.dot(inward)>-.999)continue;
    const s=pinSpec(l.params),gap=source.edges.reduce((d,[u,v])=>Math.min(d,edgeDistance(local,u,v)),Infinity);
    // A socket centre lies in a hole, so identify its actual rim in this
    // connected flat region instead of treating the centre as solid material.
    if(Math.abs(gap-socketInradius(s)*scale)>Math.max(.08,s.r*.01*scale))continue;
    const map=b.clone().multiply(a.clone().invert());
    candidates.push({other,map,base:new THREE.Vector3().setFromMatrixPosition(b)});
  }
  if(!candidates.length)return null;
  const c=candidates[0];
  if(candidates.some(v=>v.other!==c.other||v.map.elements.some((x,i)=>Math.abs(x-c.map.elements[i])>1e-4)))return null;
  const mesh=meshLookup(c.other.id);if(!mesh)return null;
  // source outward maps into target; flip Y/Z to make a target outward frame.
  const frame=c.map.clone().multiply(source.frame).multiply(new THREE.Matrix4().makeRotationX(Math.PI));
  try{return linkedTargetFace(c.other,mesh,frame,c.base);}catch{return null;}
}
export function autoTransferAnchor(pattern){
  return pattern.reduce((s,p)=>({x:s.x+p.x/pattern.length,y:s.y-p.y/pattern.length}),{x:0,y:0});
}
