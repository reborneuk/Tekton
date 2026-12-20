import * as THREE from 'three';
import { bakedWorldGeometry } from '../core/geometry.js';
import { featureEdges } from '../core/fillet-edges.js';
import { filletPreview, filletNode } from '../view/fillet-preview.js';
import { selectEdges } from './selectors.mjs';
import { pickRim, createRim } from '../core/rim.js';
export function mirrorNode(node, axis) {
  const g=bakedWorldGeometry(node,false);
  try {g.computeBoundingBox();const c=g.boundingBox.getCenter(new THREE.Vector3());
    const scale=[1,1,1];scale['xyz'.indexOf(axis)]=-1;
    node.matrix=new THREE.Matrix4().makeTranslation(...c.toArray()).multiply(new THREE.Matrix4().makeScale(...scale)).multiply(new THREE.Matrix4().makeTranslation(...c.clone().negate().toArray())).multiply(new THREE.Matrix4().fromArray(node.matrix)).toArray();return node;
  } finally {g.dispose();}
}
export function rimNode(source,spec) {
  const r=spec.rim, profile=pickRim(source,new THREE.Vector3(...r.point),r.axis,null);
  const n=createRim(source,profile,r.thickness,r.height,r.clearance);n.name=spec.name;n.color=spec.color;n.hole=spec.hole;return n;
}
function fillet(node,op) {
  const g=bakedWorldGeometry(node,false);
  try {const p=g.attributes.position, vertices=Array.from({length:p.count},(_,i)=>[p.getX(i),p.getY(i),p.getZ(i)]);
    const edges=featureEdges(vertices,vertices.map((_,i)=>i));g.computeBoundingBox();
    const selected=selectEdges(edges,g.boundingBox.min.toArray(),g.boundingBox.max.toArray(),op.selector);
    if(!selected.length)throw Error('No matching feature edges: '+node.name);
    const result=filletPreview({mesh:{geometry:g,matrixWorld:new THREE.Matrix4()},selected:new Set(selected)},op.radius);
    try{return filletNode(result,node);}finally{result.dispose();}
  }finally{g.dispose();}
}
import { nodeToMesh, meshNode, meshBounds, hollow } from '../core/meshops.js';
import { deformMesh, prepareDeformMesh } from '../core/printtools.js';
function transformMesh(mesh, matrix) {
  const v = Float32Array.from(mesh.v), point = new THREE.Vector3();
  for(let i=0;i<v.length;i+=3) point.fromArray(v,i).applyMatrix4(matrix).toArray(v,i);
  return {...mesh,v};
}
export function applyMeshOperation(node, op) {
  if(op.type==='fillet')return fillet(node,op);
  const world=nodeToMesh(node);
  let result;
  if(op.type==='bend') {
    const rotation=new THREE.Matrix4().extractRotation(new THREE.Matrix4().fromArray(node.matrix));
    const q=new THREE.Quaternion().setFromRotationMatrix(rotation).normalize();
    const frame=new THREE.Matrix4().makeRotationFromQuaternion(q);
    frame.setPosition(new THREE.Vector3().fromArray(meshBounds(world).center));
    const source=transformMesh(world,frame.clone().invert());
    result=transformMesh(deformMesh(source,'bend',{axis:op.axis,angle:op.angle,prepared:prepareDeformMesh(source)}),frame);
  } else if(op.type==='hollow') {
    result=hollow(world,{wall:op.wall,resolution:op.resolution,openBottom:op.openBottom,tube:op.tube});
  } else throw Error('Unknown mesh operation');
  if(!result.v.length||!result.t.length||!result.v.every(Number.isFinite)) throw Error('Invalid mesh result: '+node.name);
  return meshNode(result,node,{name:node.name,smooth:op.type==='bend'});
}
