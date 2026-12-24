// Surface-constrained lasso and shared, boundary-locked mating surface.
import * as THREE from 'three';
import {edgeTable,vertexNeighbors,splitLongEdges,compact,meshBounds,meshToSolid,solidToMesh,soupToMesh,signedVolume,flipNormals} from './meshops.js';

const v3=(v,i)=>new THREE.Vector3(v[i*3],v[i*3+1],v[i*3+2]);
const key=(a,b,n)=>Math.min(a,b)*n+Math.max(a,b);
export function prepareLasso(M,{continuous=false}={}){
  if(!M.t.length||edgeTable(M).cnt.some(n=>n!==2))throw Error('Lasso Split requires one closed, watertight solid.');
  if(M.t.length/3>350000)throw Error('Mesh too dense for Lasso Split. Reduce the triangle count first.');
  if(signedVolume(M)<0)M=flipNormals(M);
  const diag=Math.hypot(...meshBounds(M).size);
  if(!(diag>1e-5))throw Error('Empty solid.');
  if(continuous)return {mesh:M,original:M,diag};
  // Refine long edges without moving or smoothing the original exterior.
  const mesh=splitLongEdges(M,diag/55,null,7,100000).mesh;
  const table=edgeTable(mesh);
  return {mesh,original:M,table,neighbors:vertexNeighbors(mesh,table),diag};
}
// Restrict snapping to the actual clicked triangle when available. This
// prevents a click on the front of a thin part snapping to the rear surface.
export function snapLassoVertex(prepared,point,triangle=null){
  const {mesh,diag}=prepared,eps=Math.max(1e-5,diag*2e-6),p=new THREE.Vector3(),q=new THREE.Vector3();
  let best=-1,d=Infinity;
  for(let i=0;i<mesh.v.length/3;i++){
    p.fromArray(mesh.v,i*3);
    const dist=p.distanceToSquared(point);
    if(dist>=d)continue;
    if(triangle&&triangle.closestPointToPoint(p,q).distanceToSquared(p)>eps*eps)continue;
    d=dist;best=i;
  }
  if(best<0)throw Error('Could not snap to that surface. Try another point.');
  return best;
}
class Heap{
  constructor(){this.a=[];}
  push(i,c){let k=this.a.length;const item={i,c};this.a.push(item);while(k){const p=(k-1)>>1;if(this.a[p].c<=c)break;this.a[k]=this.a[p];k=p;}this.a[k]=item;}
  pop(){const top=this.a[0],last=this.a.pop();if(this.a.length){let k=0;while(k*2+1<this.a.length){let j=k*2+1;if(j+1<this.a.length&&this.a[j+1].c<this.a[j].c)j++;if(this.a[j].c>=last.c)break;this.a[k]=this.a[j];k=j;}this.a[k]=last;}return top;}
}
// Trace the actual intersections of a local plane with the original
// triangle faces. Unlike a vertex-edge walk, this crosses triangle interiors
// and retains the exact clicked endpoints.
export function lassoSurfaceSegment(P,start,end){
  const a=start.point,b=end.point,chord=b.clone().sub(a),eps=Math.max(1e-6,P.diag*2e-6);
  if(chord.length()<eps)return [a.clone(),b.clone()];
  const direction=chord.clone().normalize(),normal=direction.clone().cross(start.normal.clone().add(end.normal));
  if(normal.lengthSq()<1e-10)normal.copy(direction).cross(start.normal);
  if(normal.lengthSq()<1e-10)normal.copy(direction).cross(end.normal);
  if(normal.lengthSq()<1e-10)throw Error('Choose a closer point on the surface.');
  normal.normalize();
  const M=P.original||P.mesh,dist=new Float64Array(M.v.length/3);
  for(let i=0;i<dist.length;i++)dist[i]=v3(M.v,i).sub(a).dot(normal);
  const points=[],byKey=new Map(),adj=[],edges=[],seen=new Set();
  function vertex(id){const k='v'+id;if(!byKey.has(k)){byKey.set(k,points.length);points.push(v3(M.v,id));adj.push([]);}return byKey.get(k);}
  function crossing(i,j){
    if(Math.abs(dist[i])<=eps)return vertex(i);
    if(Math.abs(dist[j])<=eps)return vertex(j);
    const k='e'+Math.min(i,j)+':'+Math.max(i,j);
    if(!byKey.has(k)){byKey.set(k,points.length);points.push(v3(M.v,i).lerp(v3(M.v,j),dist[i]/(dist[i]-dist[j])));adj.push([]);}
    return byKey.get(k);
  }
  function connect(i,j,record=false){
    if(i===j)return;
    const k=Math.min(i,j)+':'+Math.max(i,j);if(seen.has(k))return;seen.add(k);
    const length=points[i].distanceTo(points[j]);adj[i].push([j,length]);adj[j].push([i,length]);if(record)edges.push([i,j]);
  }
  for(let i=0;i<M.t.length;i+=3){
    const ids=[M.t[i],M.t[i+1],M.t[i+2]],hits=new Set();
    if(ids.every(j=>Math.abs(dist[j])<=eps)){for(let k=0;k<3;k++)connect(vertex(ids[k]),vertex(ids[(k+1)%3]),true);continue;}
    for(let k=0;k<3;k++){
      const u=ids[k],v=ids[(k+1)%3];
      if(Math.abs(dist[u])<=eps)hits.add(vertex(u));
      if(dist[u]*dist[v]<0&&Math.abs(dist[u])>eps&&Math.abs(dist[v])>eps)hits.add(crossing(u,v));
    }
    const pair=[...hits];if(pair.length===2)connect(pair[0],pair[1],true);
  }
  function attach(p){
    const id=points.length;points.push(p.clone());adj.push([]);
    const q=new THREE.Vector3(),line=new THREE.Line3();let best=Infinity,edge=null;
    for(const e of edges){line.set(points[e[0]],points[e[1]]).closestPointToPoint(p,true,q);const d=q.distanceToSquared(p);if(d<best){best=d;edge=e;}}
    if(!edge||best>eps*eps*25)throw Error('Cannot trace that surface segment. Choose a closer point.');
    connect(id,edge[0]);connect(id,edge[1]);return {id,edge};
  }
  const A=attach(a),B=attach(b);
  if(A.edge===B.edge)connect(A.id,B.id);
  const cost=new Float64Array(points.length).fill(Infinity),prev=new Int32Array(points.length).fill(-1),heap=new Heap();
  cost[A.id]=0;heap.push(A.id,0);
  while(heap.a.length){const {i,c}=heap.pop();if(c>cost[i])continue;if(i===B.id)break;for(const [j,w] of adj[i])if(c+w<cost[j]){cost[j]=c+w;prev[j]=i;heap.push(j,c+w);}}
  if(!Number.isFinite(cost[B.id]))throw Error('No direct surface route. Add an intermediate point.');
  if(cost[B.id]>chord.length()*3.5+eps)throw Error('The surface route is too indirect. Add an intermediate point.');
  const path=[];for(let i=B.id;i!==-1;i=prev[i]){path.push(points[i]);if(i===A.id)break;}return path.reverse();
}
export function lassoPath(prepared,from,to,blocked=new Set(),guide=null){
  if(from===to)return [from];
  const {mesh,neighbors}=prepared,v=mesh.v,dist=new Float64Array(v.length/3).fill(Infinity),prev=new Int32Array(v.length/3).fill(-1),heap=new Heap();
  const length=(a,b)=>Math.hypot(v[a*3]-v[b*3],v[a*3+1]-v[b*3+1],v[a*3+2]-v[b*3+2]);
  const penalty=new Map(),line=new THREE.Line3(),q=new THREE.Vector3(),p=new THREE.Vector3();
  function deviation(i){
    if(!guide)return 0;if(penalty.has(i))return penalty.get(i);
    p.fromArray(v,i*3);let d=Infinity;
    for(let k=1;k<guide.length;k++){line.set(guide[k-1],guide[k]).closestPointToPoint(p,true,q);d=Math.min(d,p.distanceToSquared(q));}
    const value=Math.min(100,Math.sqrt(d)/(prepared.diag/55)*3);penalty.set(i,value);return value;
  }
  dist[from]=0;heap.push(from,length(from,to));
  while(heap.a.length){
    const {i,c}=heap.pop();if(c>dist[i]+length(i,to)+1e-9)continue;
    if(i===to)break;
    for(let k=neighbors.start[i];k<neighbors.start[i+1];k++){
      const j=neighbors.list[k];if(j!==to&&j!==from&&blocked.has(j))continue;
      const d=dist[i]+length(i,j)*(1+(deviation(i)+deviation(j))*.5);
      if(d<dist[j]){dist[j]=d;prev[j]=i;heap.push(j,d+length(j,to));}
    }
  }
  if(!Number.isFinite(dist[to]))throw Error('No surface path without crossing the previous lasso. Undo a point.');
  const path=[];for(let i=to;i!==-1;i=prev[i]){path.push(i);if(i===from)break;}
  return path.reverse();
}
export const lassoPoints=(prepared,ids)=>ids.map(i=>v3(prepared.mesh.v,i));
function splitFaces(P,loop){
  const {mesh:M,table:T}=P,n=M.v.length/3;
  if(loop.length<3||new Set(loop).size!==loop.length)throw Error('The lasso must be a simple closed loop.');
  const barriers=new Set();
  for(let i=0;i<loop.length;i++){
    const e=T.map.get(key(loop[i],loop[(i+1)%loop.length],n));
    if(e===undefined)throw Error('Lasso segments must follow the surface.');
    barriers.add(e);
  }
  const labels=new Int32Array(M.t.length/3).fill(-1),components=[];
  for(let i=0;i<labels.length;i++)if(labels[i]===-1){
    const id=components.length,queue=[i];labels[i]=id;
    for(let q=0;q<queue.length;q++)for(let k=0;k<3;k++){
      const e=T.te[queue[q]*3+k];if(barriers.has(e))continue;
      const other=T.ta[e]===queue[q]?T.tb[e]:T.ta[e];
      if(other>=0&&labels[other]===-1){labels[other]=id;queue.push(other);}
    }
    components.push(queue);
  }
  if(components.length!==2||[...barriers].some(e=>labels[T.ta[e]]===labels[T.tb[e]]))throw Error('The loop must separate one connected solid into exactly two regions.');
  return {labels,components};
}
// Project onto a stable mean plane, triangulate the contour, then restore
// all boundary vertices (Earcut can omit collinear points).
function sharedCap(P,loop,smoothing){
  const M=P.mesh,points=lassoPoints(P,loop),origin=points.reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/points.length);
  const normal=new THREE.Vector3();
  for(let i=0;i<points.length;i++)normal.add(points[i].clone().sub(origin).cross(points[(i+1)%points.length].clone().sub(origin)));
  if(normal.length()<P.diag*P.diag*1e-6)throw Error('The lasso has no usable cut plane. Draw a wider loop.');
  normal.normalize();
  const axis=(Math.abs(normal.z)<.9?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0)).cross(normal).normalize(),other=normal.clone().cross(axis);
  const xy=points.map(p=>{const q=p.clone().sub(origin);return new THREE.Vector2(q.dot(axis),q.dot(other));});
  const cross=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
  const eps=P.diag*P.diag*1e-10;
  const on=(a,b,p)=>Math.abs(cross(a,b,p))<=eps&&p.x>=Math.min(a.x,b.x)-1e-8&&p.x<=Math.max(a.x,b.x)+1e-8&&p.y>=Math.min(a.y,b.y)-1e-8&&p.y<=Math.max(a.y,b.y)+1e-8;
  for(let i=0;i<xy.length;i++)for(let j=i+2;j<xy.length;j++){
    if(i===0&&j===xy.length-1)continue;
    const a=xy[i],b=xy[(i+1)%xy.length],c=xy[j],d=xy[(j+1)%xy.length];
    if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0))
      throw Error('The cut contour folds over itself. Use a simpler loop or shorter segments.');
  }
  let tris=THREE.ShapeUtils.triangulateShape(xy,[]);
  if(!tris.length)throw Error('Cannot triangulate the lasso boundary.');
  const used=new Set(tris.flat()),N=loop.length;
  // Insert any skipped collinear boundary vertices into their actual edge.
  for(let i=0;i<N;i++)if(!used.has(i)){
    let a=(i+N-1)%N,b=(i+1)%N;
    while(!used.has(a))a=(a+N-1)%N;while(!used.has(b))b=(b+1)%N;
    const k=tris.findIndex(t=>t.includes(a)&&t.includes(b));
    if(k<0)throw Error('Unable to retain every lasso boundary vertex.');
    const t=tris[k],j=t.findIndex((x,k)=>x===a&&t[(k+1)%3]===b||x===b&&t[(k+1)%3]===a);
    if(j<0)throw Error('Invalid cut boundary.');
    const p=t[j],q=t[(j+1)%3],r=t[(j+2)%3];tris.splice(k,1,[p,i,r],[i,q,r]);used.add(i);
  }
  // Refine internal edges only; the actual exterior boundary is immutable.
  const pos=points.map(p=>p.clone()),height=points.map(p=>p.clone().sub(origin).dot(normal)),proj=xy.map(p=>p.clone());
  const capColour=M.c?loop.reduce((acc,i)=>[acc[0]+M.c[i*3]/N,acc[1]+M.c[i*3+1]/N,acc[2]+M.c[i*3+2]/N],[0,0,0]):null;
  const insert=ids=>{const k=pos.length,p=new THREE.Vector3(),q=new THREE.Vector2();let h=0;for(const i of ids){p.add(pos[i]);q.add(proj[i]);h+=height[i];}pos.push(p.multiplyScalar(1/ids.length));proj.push(q.multiplyScalar(1/ids.length));height.push(h/ids.length);return k;};
  const border=new Set(loop.map((_,i)=>key(i,(i+1)%N,N)));
  for(let round=0;round<2;round++){
    const mids=new Map(),out=[];
    const mid=(a,b)=>{
      if(a<N&&b<N&&border.has(key(a,b,N)))return null;
      const k=a<b?a+':'+b:b+':'+a;
      if(!mids.has(k))mids.set(k,insert([a,b]));return mids.get(k);
    };
    for(const t of tris){
      const rim=[];for(let i=0;i<3;i++){const a=t[i],b=t[(i+1)%3];rim.push(a);const m=mid(a,b);if(m!==null)rim.push(m);}
      const c=insert(t);for(let i=0;i<rim.length;i++)out.push([rim[i],rim[(i+1)%rim.length],c]);
    }
    tris=out;
  }
  // Relax only normal displacement; projected triangles cannot flip.
  const neighbors=Array.from({length:pos.length},()=>new Set());
  for(const t of tris)for(let k=0;k<3;k++){const a=t[k],b=t[(k+1)%3];neighbors[a].add(b);neighbors[b].add(a);}
  const iterations=Math.round(100*Math.max(0,Math.min(1,smoothing)));
  for(let iter=0;iter<iterations;iter++){
    const next=height.slice();
    for(let i=N;i<pos.length;i++){let sum=0,w=0;for(const j of neighbors[i]){const k=1/Math.max(1e-8,proj[i].distanceTo(proj[j]));sum+=height[j]*k;w+=k;}if(w)next[i]=height[i]*.25+.75*sum/w;}
    for(let i=N;i<pos.length;i++)height[i]=next[i];
  }
  for(let i=N;i<pos.length;i++)pos[i]=origin.clone().addScaledVector(axis,proj[i].x).addScaledVector(other,proj[i].y).addScaledVector(normal,height[i]);
  return {pos,tris,capColour};
}
export function splitLasso(P,loop,{smoothing=.7}={}){
  if(loop.length>4000)throw Error('The lasso is too complex; use a smaller or simpler contour.');
  const M=P.mesh,{labels,components}=splitFaces(P,loop),cap=sharedCap(P,loop,smoothing),N=loop.length;
  // Orient cap opposite the first surface's direction on a boundary edge.
  const T=P.table,n=M.v.length/3,e=T.map.get(key(loop[0],loop[1],n)),face=labels[T.ta[e]]===0?T.ta[e]:T.tb[e];
  const t0=Array.from(M.t.slice(face*3,face*3+3)),surfaceForward=t0.some((a,i)=>a===loop[0]&&t0[(i+1)%3]===loop[1]);
  const ct=cap.tris.find(t=>t.includes(0)&&t.includes(1));
  if(!ct)throw Error('Cut surface lost a boundary edge.');
  const capForward=ct.some((a,i)=>a===0&&ct[(i+1)%3]===1);
  const reverse=surfaceForward===capForward,v=Array.from(M.v),c=M.c?Array.from(M.c):null;
  for(let i=N;i<cap.pos.length;i++){v.push(...cap.pos[i].toArray());if(c)c.push(...cap.capColour);}
  const ids=i=>i<N?loop[i]:n+i-N;
  const capFaces=cap.tris.map(t=>t.map(ids));
  const vv=Float32Array.from(v),cc=c?Float32Array.from(c):null;
  const parts=components.map((faces,id)=>{
    const t=faces.flatMap(f=>Array.from(M.t.slice(f*3,f*3+3))),g=M.g?faces.map(f=>M.g[f]):null;
    for(const a of capFaces){t.push(...((reverse!==!!id)?[a[0],a[2],a[1]]:a));if(g)g.push(-1);}
    const result=compact({v:vv,c:cc,t:Uint32Array.from(t),g:g?Int32Array.from(g):null});
    if(edgeTable(result).cnt.some(n=>n!==2))throw Error('The cut could not create watertight mating parts.');
    return result;
  });
  const solids=[];
  try{
    for(const mesh of [M,...parts]){const s=meshToSolid(mesh);if(!s)throw Error('The cut surface is invalid. Try a simpler loop.');solids.push(s);}
    const [original,a,b]=solids,volume=original.volume(),tol=Math.max(.0001,volume*2e-5);
    if(a.volume()<=tol||b.volume()<=tol||Math.abs(a.volume()+b.volume()-volume)>tol)throw Error('The cut does not enclose two valid volumes.');
    const checks=[a.intersect(b),a.subtract(original),b.subtract(original)];solids.push(...checks);
    if(checks.some(s=>s.status()!=='NoError'||Math.abs(s.volume())>tol))throw Error('The cutting surface leaves the solid or overlaps itself. Redraw the contour.');
    if(a.volume()>b.volume())parts.reverse();
  }finally{for(const s of solids)s.delete();}
  const capGeo=new THREE.BufferGeometry();
  capGeo.setAttribute('position',new THREE.Float32BufferAttribute(cap.tris.flatMap(t=>t.flatMap(i=>cap.pos[i].toArray())),3));capGeo.computeVertexNormals();
  return {parts,capGeo};
}
// Validate the actual cutter/exterior intersection against the drawn
// continuous path. A single connected boundary ring is required, and
// both directions must agree within the smoothing allowance.
export function validateLassoSeam(P,positions,guide){
  if(!positions.length)throw Error('The cut has no identifiable mating surface.');
  const cap=soupToMesh(Float32Array.from(positions)),T=edgeTable(cap),edges=[],adj=new Map();
  const add=(a,b)=>{if(!adj.has(a))adj.set(a,[]);adj.get(a).push(b);};
  for(let i=0;i<T.cnt.length;i++){
    if(T.cnt[i]>2)throw Error('The cut surface is not manifold.');
    if(T.cnt[i]===1){const a=T.ea[i],b=T.eb[i];edges.push([v3(cap.v,a),v3(cap.v,b)]);add(a,b);add(b,a);}
  }
  if(!adj.size||[...adj.values()].some(a=>a.length!==2))throw Error('The cut does not make a single closed seam.');
  const seen=new Set(),queue=[adj.keys().next().value];seen.add(queue[0]);
  for(let i=0;i<queue.length;i++)for(const j of adj.get(queue[i]))if(!seen.has(j)){seen.add(j);queue.push(j);}
  if(seen.size!==adj.size)throw Error('The cut would create more than one seam. Redraw the contour.');
  const drawn=guide.slice(1).map((p,i)=>[guide[i],p]),line=new THREE.Line3(),q=new THREE.Vector3(),tol=Math.max(.0001,P.diag/30),tol2=tol*tol;
  function near(p,segments){for(const [a,b] of segments)if(line.set(a,b).closestPointToPoint(p,true,q).distanceToSquared(p)<=tol2)return true;return false;}
  function fits(a,b){for(const [p,q] of a){if(!near(p,b)||!near(p.clone().lerp(q,.5),b))return false;}return true;}
  if(!fits(drawn,edges)||!fits(edges,drawn))throw Error('The smooth cut would leave the drawn contour. Add intermediate points or reduce smoothing.');
}
// The graph path is useful for identifying the two exterior regions, but
// must not define the printed seam. Build an independent centre-blended
// cutting surface from the exact clicked points, then intersect the actual
// solid: the boolean inserts new vertices where the cut meets its exterior.
export function splitLassoSmooth(P,loop,anchors,{smoothing=.7,guide=null}={}){
  if((guide?.length??loop?.length??0)>12000||anchors?.length>1000)throw Error('The lasso is too complex; use a smaller or simpler contour.');
  if(!anchors||anchors.length<3)throw Error('At least three cut points are needed.');
  const labels=guide?null:splitFaces(P,loop).labels,points=anchors.map(p=>p.clone());
  const origin=points.reduce((a,p)=>a.add(p),new THREE.Vector3()).multiplyScalar(1/points.length);
  const normal=new THREE.Vector3();
  for(let i=0;i<points.length;i++)normal.add(points[i].clone().sub(origin).cross(points[(i+1)%points.length].clone().sub(origin)));
  if(normal.length()<P.diag*P.diag*1e-6)throw Error('The lasso has no usable cut plane.');
  normal.normalize();
  const axis=(Math.abs(normal.z)<.9?new THREE.Vector3(0,0,1):new THREE.Vector3(1,0,0)).cross(normal).normalize(),other=normal.clone().cross(axis);
  const polar=p=>{const q=p.clone().sub(origin),x=q.dot(axis),y=q.dot(other);return {a:Math.atan2(y,x),r:Math.hypot(x,y),h:q.dot(normal)};};
  const ring=points.map(polar),tau=2*Math.PI,eps=P.diag*1e-6;
  let winding=0;
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],delta=(b.a-a.a+tau)%tau;
    if(a.r<eps||delta<1e-6||delta>=Math.PI-1e-6)throw Error('The contour must surround a common centre without folding back. Try a simpler loop.');
    winding+=delta;
  }
  if(Math.abs(winding-tau)>1e-4)throw Error('The contour must surround a common centre once.');
  const sorted=ring.slice().sort((a,b)=>a.a-b.a),first=sorted[0].a;
  const wrap=a=>first+((a-first)%tau+tau)%tau;
  const smooth=Math.max(0,Math.min(1,smoothing));
  function sample(angle){
    const a=wrap(angle);
    let i=sorted.findIndex((p,j)=>j+1===sorted.length||a<sorted[j+1].a);
    if(i<0)i=sorted.length-1;
    const p=sorted[i],q=sorted[(i+1)%sorted.length],end=i+1===sorted.length?q.a+tau:q.a,t=(a-p.a)/(end-p.a);
    // Blend linear angular interpolation with a smooth monotone cubic.
    const u=t+(t*t*(3-2*t)-t)*smooth;
    return {r:p.r+(q.r-p.r)*t,h:p.h+(q.h-p.h)*u};
  }
  const angles=[];
  for(let i=0;i<sorted.length;i++){
    const a=sorted[i].a,b=i+1<sorted.length?sorted[i+1].a:first+tau,n=Math.max(1,Math.ceil((b-a)/(tau/160)));
    for(let j=0;j<n;j++)angles.push(a+(b-a)*j/n);
  }
  const A=angles.length,radial=16,M=P.original||P.mesh,outer=P.diag*3,depth=P.diag*3;
  if(A>4000)throw Error('The contour has too many points.');
  const samples=angles.map(sample),height=(r,b)=>{const t=Math.min(1,r/b.r);return b.h*(t+(t*t*(3-2*t)-t)*smooth);};
  // Preserve the actual click heights, with a flat extension outside the
  // contour radius. The far rim and bottom enclose a solid cutter.
  const v=[],t=[],cap=[];
  const add=(a,r,h)=>{const p=origin.clone().addScaledVector(axis,Math.cos(a)*r).addScaledVector(other,Math.sin(a)*r).addScaledVector(normal,h);v.push(...p.toArray());return v.length/3-1;};
  const center=add(0,0,0);
  for(let j=1;j<=radial+1;j++)for(let k=0;k<A;k++){const b=samples[k],r=j<=radial?b.r*j/radial:outer;add(angles[k],r,height(r,b));}
  const idx=(j,k)=>1+(j-1)*A+(k+A)%A;
  const face=(a,b,c,inner=false)=>{t.push(a,b,c);if(inner)cap.push(a,b,c);};
  for(let k=0;k<A;k++)face(center,idx(1,k),idx(1,k+1),true);
  for(let j=1;j<=radial;j++)for(let k=0;k<A;k++){
    const a=idx(j,k),b=idx(j+1,k),c=idx(j+1,k+1),d=idx(j,k+1);
    face(a,b,c,j<radial);face(a,c,d,j<radial);
  }
  const bottom=Array.from({length:A},(_,k)=>add(angles[k],outer,-depth)),base=add(0,0,-depth);
  for(let k=0;k<A;k++){const l=(k+1)%A,a=idx(radial+1,k),b=idx(radial+1,l);face(a,bottom[k],bottom[l]);face(a,bottom[l],b);face(base,bottom[l],bottom[k]);}
  const colour=M.c?Array.from(M.c.slice(0,3)):null,c=colour?Float32Array.from({length:v.length},(_,i)=>colour[i%3]):null;
  const cutter={v:Float32Array.from(v),t:Uint32Array.from(t),c};
  const solids=[];
  try{
    const original=meshToSolid(M),rawTool=meshToSolid(cutter);if(original)solids.push(original);if(rawTool)solids.push(rawTool);
    if(!original||!rawTool)throw Error('Could not create a smooth cutting surface.');
    const tool=rawTool.asOriginal();solids.push(tool);
    const pair=original.split(tool);solids.push(...pair);
    const volume=original.volume(),tol=Math.max(.0001,volume*2e-5);
    if(pair.some(s=>s.status()!=='NoError'||s.volume()<=tol)||Math.abs(pair[0].volume()+pair[1].volume()-volume)>tol)throw Error('The smooth cut does not enclose two valid volumes.');
    for(const s of pair){const pieces=s.decompose();solids.push(...pieces);if(pieces.length!==1)throw Error('The smooth cut would separate additional regions. Redraw the contour.');}
    // Ensure the new cutter selects the same exterior regions as the drawn
    // loop, apart from a narrow tolerance around the old stair-step path.
    if(labels){
    const counts=[[0,0],[0,0]],mesh=P.mesh,margin=P.diag/35;
    for(let i=0;i<labels.length;i++){
      const p=v3(mesh.v,mesh.t[3*i]).add(v3(mesh.v,mesh.t[3*i+1])).add(v3(mesh.v,mesh.t[3*i+2])).multiplyScalar(1/3);
      const q=polar(p),d=q.h-height(q.r,sample(q.a));
      if(Math.abs(d)>margin)counts[labels[i]][d>0?1:0]++;
    }
    const err=Math.min(counts[0][0]+counts[1][1],counts[0][1]+counts[1][0]),total=counts.flat().reduce((a,b)=>a+b,0);
    if(err>Math.max(3,total*.015))throw Error('The smooth cut would cross a different region of the model. Use a tighter contour.');
    }
    if(pair[0].volume()>pair[1].volume())pair.reverse();
    const parts=pair.map(s=>solidToMesh(s,!!M.c));
    if(parts.some(m=>edgeTable(m).cnt.some(n=>n!==2)))throw Error('The smooth cut produced an invalid mesh. Adjust the contour slightly.');
    // Use the kernel's cutter provenance to show the actual clipped mating
    // face, not the approximate graph path or the untrimmed cutter.
    const cutMesh=pair[0].getMesh(),cutID=tool.originalID(),positions=[];
    for(let i=0;i<cutMesh.runOriginalID.length;i++)if(cutMesh.runOriginalID[i]===cutID){
      for(let j=cutMesh.runIndex[i];j<cutMesh.runIndex[i+1];j++){const k=cutMesh.triVerts[j]*cutMesh.numProp;positions.push(cutMesh.vertProperties[k],cutMesh.vertProperties[k+1],cutMesh.vertProperties[k+2]);}
    }
    if(guide)validateLassoSeam(P,positions,guide);
    const capGeo=new THREE.BufferGeometry();capGeo.setAttribute('position',new THREE.Float32BufferAttribute(positions.length?positions:cap.flatMap(i=>v.slice(i*3,i*3+3)),3));capGeo.computeVertexNormals();
    return {parts,capGeo};
  }finally{for(const s of solids)s.delete();}
}
export function autoLassoView(theta,phi,last,current,sensitivity=1){
  const view=new THREE.Vector3(Math.sin(phi)*Math.cos(theta),Math.sin(phi)*Math.sin(theta),Math.cos(phi));
  const n=current.normal.clone().normalize(),prev=last.normal.clone().normalize(),delta=n.clone().sub(prev);
  if(n.dot(view)>.86&&delta.length()<.18)return null;
  const tangent=current.point.clone().sub(last.point).normalize();
  const aim=n.clone().addScaledVector(delta,.65).addScaledVector(tangent,.15).normalize();
  if(aim.dot(view)<-.95)return null;
  const angle=view.angleTo(aim),step=Math.min(angle,Math.PI/15*Math.max(0,Math.min(2,sensitivity)));
  if(step<.01)return null;
  const axis=view.clone().cross(aim).normalize(),next=view.clone().applyAxisAngle(axis,step);
  return {theta:Math.atan2(next.y,next.x),phi:Math.max(.001,Math.min(Math.PI-.001,Math.acos(THREE.MathUtils.clamp(next.z,-1,1))))};
}
