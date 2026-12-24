// Reuse the flat-face/pattern coordinate system, but cut two blind recesses.
import * as THREE from 'three';
import {magnetSpec,magnetGeometry} from './magnet-profile.js';
import {fitsFace,transferredPattern,validTransferNode} from './pin-transfer.js';
import {featureFrame,preservePinLinks,registerPinLink} from './pin-links.js';
import {mat4,ownColors} from './doc.js';
import {nodeToMesh,meshToSolid,solidToMesh,meshNode,edgeTable} from './meshops.js';
import {toSolid} from './solid.js';
const wall=.4;
export function validateMagnetPlacement(face,p,params,pattern=[]){
  const s=magnetSpec(params);
  if(!fitsFace(face,p,s.r+wall))throw Error('Magnet recess is too close to the flat face boundary.');
  if(pattern.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<s.r+magnetSpec(q.params).r+wall))throw Error('Magnet recesses need more separation.');
  return {x:p.x,y:p.y,params:{...params,kind:'magnet'}};
}
export const fitsMagnets=(face,positions)=>positions.every(p=>fitsFace(face,p,magnetSpec(p.params).r+wall));
export const magnetPreview=(face,p,socket=false,angle=0)=>magnetGeometry(face.frame,p,-1,angle);
export function applyMagnets(source,target,pattern,anchor=null,angle=0){
  if(!pattern.length||!validTransferNode(source.node)||target&&(!validTransferNode(target.node)||source.node===target.node))throw Error('Choose unlocked solid faces on different objects.');
  const faces=target?[source,target]:[source];
  if(faces.some(f=>f.matrix.some((v,i)=>v!==f.node.matrix[i])||f.mesh.geometry!==f.geometry))throw Error('An object changed; restart Magnet Recesses.');
  const checked=[];
  for(const p of pattern)checked.push(validateMagnetPlacement(source,p,p.params,checked));
  const positions=target?transferredPattern(checked,anchor,angle):null;
  if(target&&!fitsMagnets(target,positions))throw Error('The magnet pattern does not fit the receiving face.');
  const all=new Set(),geos=[],keep=s=>{if(!s)throw Error('Magnet recesses require closed solid objects.');all.add(s);return s;};
  const make=(g,node)=>{
    geos.push(g);
    if(node&&ownColors(node)){const c=new THREE.Color(node.color),v=new Float32Array(g.attributes.position.count*3);for(let i=0;i<v.length;i+=3)c.toArray(v,i);g.setAttribute('color',new THREE.BufferAttribute(v,3));}
    return keep(toSolid(g));
  };
  try{
    const result=faces.map((f,i)=>{
      const mesh=nodeToMesh(f.node),original=keep(meshToSolid(mesh)),items=i?positions:checked,rotation=i?angle:0;
      let solid=original;
      for(const p of items){
        const s=magnetSpec(p.params),probe=make(magnetGeometry(f.frame,p,-1,rotation,.025,s.depth+wall,wall)),inside=keep(original.intersect(probe));
        if(inside.volume()<probe.volume()*.9995)throw Error('Not enough material behind or around a magnet recess.');
        const cutter=make(magnetPreview(f,p,false,rotation),f.node),cut=keep(solid.subtract(cutter));
        if(cut.status()!=='NoError'||cut.isEmpty()||cut.volume()>=solid.volume()-.001)throw Error('Could not create the complete magnet recess.');
        solid=cut;
      }
      const m=solidToMesh(solid,!!mesh.c);
      if(edgeTable(m).cnt.some(n=>n!==2))throw Error('Magnet recess result was not watertight.');
      const n=meshNode(m,f.node,{keepId:true});
      if(f.node.pinCut)n.pinCut={...f.node.pinCut,frame:mat4(n.matrix).invert().multiply(mat4(f.node.matrix)).multiply(mat4(f.node.pinCut.frame)).toArray()};
      preservePinLinks(f.node,n);n.magnetRecesses=true;
      return n;
    });
    if(target)for(let i=0;i<checked.length;i++)registerPinLink(result[0],result[1],featureFrame(source.frame,checked[i]),featureFrame(target.frame,positions[i],true,angle),checked[i].params);
    return result;
  }finally{for(const s of all)s.delete();for(const g of geos)g.dispose();}
}
