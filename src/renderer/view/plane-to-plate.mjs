import * as THREE from 'three';

// Rigid world-space rotation about the picked point, then place that point on Z=0.
export function planeToPlateMatrix(geometry, matrix, normal, point) {
  if (!geometry?.attributes.position?.count || !normal.lengthSq()) throw new Error('Select a valid face');
  const q = new THREE.Quaternion().setFromUnitVectors(normal.clone().normalize(), new THREE.Vector3(0,0,-1));
  const result = new THREE.Matrix4().makeTranslation(point.x,point.y,0)
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
    .multiply(new THREE.Matrix4().makeTranslation(-point.x,-point.y,-point.z))
    .multiply(matrix);
  const pos = geometry.attributes.position, v = new THREE.Vector3();
  let min = Infinity;
  for(let i=0;i<pos.count;i++) min=Math.min(min,v.fromBufferAttribute(pos,i).applyMatrix4(result).z);
  if (!Number.isFinite(min) || min < -1e-4) throw new Error('This face cannot rest on the build plate without another part penetrating it');
  return result;
}
