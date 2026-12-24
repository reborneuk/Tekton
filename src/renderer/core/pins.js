// Tekton: paired locating pins for capped Plane Cut halves.
import * as THREE from 'three';
import { uid, mat4 } from './doc.js';
import { nodeToMesh, meshToSolid, solidToMesh, meshNode, edgeTable } from './meshops.js';
import { toSolid } from './solid.js';
import {featureFrame,preservePinLinks,registerPinLink} from './pin-links.js';

import {pinDefaults,pinSpec,boundRadius,pinFrustum} from './pin-profile.js';
export {pinDefaults,pinSpec};
const margin=.4, overlap=.08;

// Store the same physical plane in the local coordinates of each half.
export function registerCut(parts, worldFrame) {
  const id=uid('cut');
  parts.forEach((node,i)=>{
    node.pinCut={id,self:node.id,partner:parts[1-i].id,side:i===0?1:-1,
      frame:mat4(node.matrix).invert().multiply(worldFrame).toArray(),pins:[]};
  });
}
export function matchingCut(a,b) {
  const x=a?.pinCut,y=b?.pinCut;
  return !!(a&&b&&a!==b&&x&&y&&x.id===y.id&&x.self===a.id&&y.self===b.id&&
    x.partner===b.id&&y.partner===a.id&&x.side===-y.side&&Math.abs(x.side)===1&&
    !a.locked&&!b.locked&&!a.hidden&&!b.hidden&&!a.hole&&!b.hole);
}
export function cutFrame(n) {
  const m=mat4(n.matrix).multiply(mat4(n.pinCut.frame));
  const x=new THREE.Vector3().setFromMatrixColumn(m,0),y=new THREE.Vector3().setFromMatrixColumn(m,1),z=new THREE.Vector3().setFromMatrixColumn(m,2);
  if([x,y,z].some(v=>Math.abs(v.length()-1)>1e-4)||Math.abs(x.dot(y))>1e-4||
     Math.abs(y.dot(z))>1e-4||Math.abs(z.dot(x))>1e-4||Math.abs(m.determinant()-1)>1e-4)
    throw Error('Pins require unscaled, unmirrored cut halves');
  return m;
}
export function cutPoint(hit) {
  if(!hit?.node?.pinCut||hit.faceIndex==null)return null;
  try {
    const f=cutFrame(hit.node),p=hit.point.clone().applyMatrix4(f.clone().invert());
    const outward=new THREE.Vector3().setFromMatrixColumn(f,2).multiplyScalar(-hit.node.pinCut.side);
    return Math.abs(p.z)<.005&&hit.normal.dot(outward)>.999?{x:p.x,y:p.y}:null;
  } catch {return null;}
}
// The most recently committed pin settings are shared by both tools.
const pinSettingsKey='tekton.pinSettings.v1';
let lastPinSettings={...pinDefaults};
export function readPinSettings(){
  try{const saved=JSON.parse(globalThis.localStorage?.getItem(pinSettingsKey)||'null');if(saved){const v=Object.fromEntries(Object.keys(pinDefaults).map(k=>[k,saved[k]??pinDefaults[k]]));pinSpec(v);lastPinSettings=v;}}catch{/* Unavailable storage or invalid settings. */}
  return {...lastPinSettings};
}
export function savePinSettings(params){
  pinSpec(params);lastPinSettings=Object.fromEntries(Object.keys(pinDefaults).map(k=>[k,params[k]??pinDefaults[k]]));
  try{globalThis.localStorage?.setItem(pinSettingsKey,JSON.stringify(lastPinSettings));}catch{/* Session still retains the settings. */}
}
export function pinGeometries(a,b,point,params) {
  if(!matchingCut(a,b))throw Error('Select the matching half of the same Plane Cut');
  const s=pinSpec(params),fa=cutFrame(a),fb=cutFrame(b),dir=-a.pinCut.side;
  if(a.pinCut.pins.some(p=>Math.hypot(p.x-point.x,p.y-point.y)<p.r+boundRadius(s,s.r+s.clearance,s.clearance)+margin))
    throw Error('Too close to an existing pin or socket');
  return {pin:pinFrustum(fa,point,dir,-overlap,s.length,s.r+s.slope*overlap,s.tip,0,s.shape),
    socket:pinFrustum(fb,point,dir,-overlap,s.depth,s.r+s.clearance+s.slope*overlap,s.r+s.clearance-s.slope*s.depth,0,s.shape,s.clearance),s,fa,fb,dir};
}
export function addPinPair(a,b,point,params) {
  const {pin,socket,s,fa,fb,dir}=pinGeometries(a,b,point,params);
  const all=[],geos=[pin,socket];
  const keep=x=>{if(!x)throw Error('Pins require closed solid halves');all.push(x);return x;};
  const make=(g,node)=>{if(node?.params?.mesh?.colors){const col=new THREE.Color(node.color),v=new Float32Array(g.attributes.position.count*3);for(let i=0;i<v.length;i+=3)col.toArray(v,i);g.setAttribute('color',new THREE.BufferAttribute(v,3));}return keep(toSolid(g));};
  try{
    const ma=nodeToMesh(a),mb=nodeToMesh(b),sa=keep(meshToSolid(ma)),sb=keep(meshToSolid(mb));
    // Full-radius cylindrical safety probes prevent edge and back-wall breakout.
    const radius=boundRadius(s,s.r+s.clearance+s.slope*overlap,s.clearance)+margin;
    const probe=(solid,frame,direction,depth)=>{
      const g=pinFrustum(frame,point,direction,.025,depth,radius,radius);geos.push(g);
      const p=make(g),i=keep(solid.intersect(p));
      if(i.volume()<p.volume()*.9995)throw Error('Not enough solid material around this pin or socket');
    };
    probe(sa,fa,-dir,.5);
    probe(sb,fb,dir,s.depth+margin);
    const pa=make(pin,a),pb=make(socket,b);
    const ra=keep(sa.add(pa)),rb=keep(sb.subtract(pb));
    if(ra.status()!=='NoError'||rb.status()!=='NoError'||ra.isEmpty()||rb.isEmpty()||
      ra.volume()<=sa.volume()+.001||rb.volume()>=sb.volume()-.001)
      throw Error('Could not create a complete pin and socket');
    const meshes=[solidToMesh(ra,!!ma.c),solidToMesh(rb,!!mb.c)];
    if(meshes.some(m=>edgeTable(m).cnt.some(c=>c!==2)))throw Error('Pin result was not watertight');
    const pins=[...a.pinCut.pins,{x:point.x,y:point.y,r:boundRadius(s,s.r+s.clearance+s.slope*overlap,s.clearance)}];
    const result=[a,b].map((old,i)=>{
      const n=meshNode(meshes[i],old,{keepId:true});
      n.pinCut={...old.pinCut,frame:mat4(n.matrix).invert().multiply(i===0?fa:fb).toArray(),pins};
      preservePinLinks(old,n);
      return n;
    });
    registerPinLink(result[0],result[1],featureFrame(fa,point,dir<0),featureFrame(fb,point,dir<0),params);
    return result;
  }finally{for(const x of all)x.delete();for(const g of geos)g.dispose();}
}
