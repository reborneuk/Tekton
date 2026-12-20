import * as THREE from 'three';
import { solidBoolean, inspectSolid } from '../core/solid.js';
import { soupToMesh, meshNode } from '../core/meshops.js';
import { ownColors, cloneNode, mat4 } from '../core/doc.js';
import { angledCornerProfile } from '../core/fillet-profile.js';
import { loopCutter } from '../core/fillet-loop.js';
import { filletRadiusLimit } from '../core/fillet-limit.js';
import { junctionShift, junctionDepth } from '../core/fillet-junction.js';
// Angle-aware convex corner cutter.
export function filletPreview(pick,radius, capture){
  const mesh=pick.mesh, matrix=mesh.matrixWorld, normalMatrix=new THREE.Matrix3().getNormalMatrix(matrix);
  const source=mesh.geometry.clone().applyMatrix4(matrix), cutters=[];
  try {
    const edges=[...pick.selected].map(edge=>({
      a:new THREE.Vector3().fromArray(edge.a).applyMatrix4(matrix),
      b:new THREE.Vector3().fromArray(edge.b).applyMatrix4(matrix),
      n:edge.normals.map(x=>new THREE.Vector3().fromArray(x).applyNormalMatrix(normalMatrix))
    }));
    source.computeBoundingBox();
    const size=source.boundingBox.getSize(new THREE.Vector3()), pos=source.attributes.position;
    const points=Array.from({length:pos.count},(_,i)=>[pos.getX(i),pos.getY(i),pos.getZ(i)]);
    const limit=filletRadiusLimit(points,edges.map(e=>({a:e.a.toArray(),b:e.b.toArray(),n:e.n.map(n=>n.toArray())})),Math.min(size.x,size.y,size.z)/2);
    if(!(radius>0)||radius>=limit)throw Error(`Radius must be positive and below ${Number(limit.toPrecision(6))} mm.`);
    const pending=new Set(edges), swept=new Set();
    while(pending.size){
      const seed=pending.values().next().value, chain=[seed];pending.delete(seed);
      for(let i=0;i<chain.length;i++)for(const e of pending){if([e.a,e.b].some(p=>[chain[i].a,chain[i].b].some(q=>p.distanceTo(q)<1e-5))){chain.push(e);pending.delete(e);}}
      const positions=loopCutter(chain.map(e=>({a:e.a.toArray(),b:e.b.toArray(),n:e.n.map(n=>n.toArray())})),radius,angledCornerProfile(radius,Math.PI/2));
      if(positions){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.computeVertexNormals();if(inspectSolid(g).closed){cutters.push(g);chain.forEach(e=>swept.add(e));}else g.dispose();}
    }
    for(const edge of edges){
      if(swept.has(edge))continue;
      const {a,b,n}=edge;
      const beta=Math.acos(THREE.MathUtils.clamp(n[0].dot(n[1]),-1,1));
      const t=b.clone().sub(a).normalize(), extension=Math.max(0.0001,radius*0.03);
      const profile=angledCornerProfile(radius,beta).map(([x,y])=>new THREE.Vector2(x,y));
      const shape=new THREE.Shape(profile);const g=new THREE.ExtrudeGeometry(shape,{depth:a.distanceTo(b)+2*extension,bevelEnabled:false});
      const u=n[0].clone().negate(),v=n[1].clone().negate();
      // Orthogonalise the profile axes and orient the extrusion along the edge.
      v.addScaledVector(u,-v.dot(u)).normalize();
      const z=u.clone().cross(v);const start=z.dot(t)>0?a.clone().addScaledVector(t,-extension):b.clone().addScaledVector(t,extension);
      // Miter only unambiguous two-edge junctions sharing a face and face angle.
      const forward=z.dot(t)>0, ends=forward?[a,b]:[b,a], length=a.distanceTo(b);
      const pos=g.attributes.position;
      for(let end=0;end<2;end++){
        const point=ends[end], outgoing=ends[1-end].clone().sub(point).normalize();
        const adjacent=edges.filter(e=>e!==edge&&(e.a.distanceTo(point)<1e-5||e.b.distanceTo(point)<1e-5));
        if(adjacent.length!==1)continue;
        const other=adjacent[0];
        if(!n.some(x=>other.n.some(y=>x.dot(y)>0.99999))||Math.abs(n[0].dot(n[1])-other.n[0].dot(other.n[1]))>1e-5)continue;
        const neighbour=(other.a.distanceTo(point)<1e-5?other.b:other.a).clone().sub(point).normalize();
        const shifts=profile.map(p=>junctionShift(outgoing.toArray(),neighbour.toArray(),u.clone().multiplyScalar(p.x).addScaledVector(v,p.y).toArray()));
        if(shifts.some(x=>x===null||Math.abs(x)>length*0.4||Math.abs(x)>other.a.distanceTo(other.b)*0.4))continue;
        for(let i=0;i<pos.count;i++){
          const old=pos.getZ(i), depth=length+2*extension;
          if(end===0?old>depth/2:old<depth/2)continue;
          const offset=u.clone().multiplyScalar(pos.getX(i)).addScaledVector(v,pos.getY(i));
          const shift=junctionShift(outgoing.toArray(),neighbour.toArray(),offset.toArray());
          pos.setZ(i,junctionDepth(end,length,extension,shift));
        }
      }
      pos.needsUpdate=true;
      g.applyMatrix4(new THREE.Matrix4().makeBasis(u,v,z).setPosition(start));g.computeVertexNormals();cutters.push(g);
    }

    const before=inspectSolid(source);if(!before.closed)throw Error('Source must be a closed solid.');
    const result=solidBoolean([source],cutters,'union');if(!result)throw Error('Fillet Boolean failed. Try a smaller radius.');
    const after=inspectSolid(result);if(!after.closed||after.parts!==before.parts||!(after.volume<before.volume-1e-8)){result.dispose();throw Error('No valid selective cut. Try a smaller radius or another edge.');}
    result.computeVertexNormals();if(capture) capture(cutters);return result;
  }finally{source.dispose();for(const g of cutters)g.dispose();}
}
export function filletNode(geo,node,cutters=[]){
  const fresh=meshNode(soupToMesh(geo.attributes.position.array,ownColors(node)?geo.attributes.color?.array:null),node,{name:node.name});
  if(node.type!=='group') return fresh;
  const group=cloneNode(node);
  const rebase=mat4(fresh.matrix).invert().multiply(mat4(node.matrix));
  for(const child of group.children) rebase.clone().multiply(mat4(child.matrix)).toArray(child.matrix);
  group.matrix=fresh.matrix;
  group.params={mesh:fresh.params.mesh};
  if(cutters.length || node.params?.filletCutters?.length){
    const transform=mat4(fresh.matrix).invert();
    const convert=(positions,m)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.applyMatrix4(m);const out=Array.from(g.attributes.position.array);g.dispose();return out;};
    group.params.filletCutters=[...(node.params?.filletCutters||[]).map(p=>convert(p,rebase)),...cutters.map(p=>convert(p,transform))];
  }
  group.round=0; group.fillet=0;
  return group;
}
