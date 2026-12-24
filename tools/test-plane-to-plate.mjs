import assert from 'node:assert/strict';
import * as THREE from 'three';
import {planeToPlateMatrix} from '../src/renderer/view/plane-to-plate.mjs';
const g=new THREE.BoxGeometry(10,20,30);
for(const n of [new THREE.Vector3(1,0,0),new THREE.Vector3(0,0,1),new THREE.Vector3(0,0,-1)]) {
 const m=new THREE.Matrix4().makeRotationX(.71).multiply(new THREE.Matrix4().makeScale(2,1,1));m.setPosition(10,20,30);
 const p=n.clone().multiply(new THREE.Vector3(5,10,15)).applyMatrix4(m);
 const normal=n.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(m));
 const r=planeToPlateMatrix(g,m,normal,p);
 const local=p.clone().applyMatrix4(m.clone().invert());assert.ok(Math.abs(local.applyMatrix4(r).z)<1e-8);
 const rn=n.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(r));assert.ok(rn.distanceTo(new THREE.Vector3(0,0,-1))<1e-8);
 assert.ok(Math.abs(r.determinant()-m.determinant())<1e-8);
}
assert.throws(()=>planeToPlateMatrix(g,new THREE.Matrix4(),new THREE.Vector3(0,0,-1),new THREE.Vector3()),/penetrating/);
console.log('Plane to Plate: 4 scenarios passed');
