// Persistent feature links for paired pins and sockets. Frames are local
// to each mesh node and use +Z as the pin's insertion direction.
import * as THREE from 'three';
import {mat4,uid} from './doc.js';
import {magnetGeometry,magnetHit} from './magnet-profile.js';
import {pinSpec,pinFrustum,starContour,contourDistance} from './pin-profile.js';

const translation=(x,y,z=0)=>new THREE.Matrix4().makeTranslation(x,y,z);
const flip=()=>new THREE.Matrix4().makeRotationX(Math.PI);
export function featureFrame(frame,point,inward=false,angle=0){
  const m=frame.clone().multiply(translation(point.x,point.y));
  if(angle)m.multiply(new THREE.Matrix4().makeRotationZ(angle*Math.PI/180));
  if(inward)m.multiply(flip());
  return m;
}
export function preservePinLinks(old,node){
  if(old.magnetRecesses)node.magnetRecesses=true;
  const links=(old.pinLinks||[]).filter(l=>l.self===old.id&&l.meshId===old.params?.mesh?.id);
  if(!links.length)return;
  const rebase=mat4(node.matrix).invert().multiply(mat4(old.matrix));
  node.pinLinks=links.map(l=>({...l,meshId:node.params?.mesh?.id,frame:rebase.clone().multiply(mat4(l.frame)).toArray()}));
}
export function registerPinLink(pinNode,socketNode,pinFrame,socketFrame,params){
  const id=uid('pin'),make=(node,partner,frame,role)=>({
    id,self:node.id,partner:partner.id,role,meshId:node.params?.mesh?.id,frame:mat4(node.matrix).invert().multiply(frame).toArray(),params:{...params}
  });
  pinNode.pinLinks=[...(pinNode.pinLinks||[]),make(pinNode,socketNode,pinFrame,'pin')];
  socketNode.pinLinks=[...(socketNode.pinLinks||[]),make(socketNode,pinNode,socketFrame,'socket')];
}
export const linkFrame=(node,link)=>mat4(node.matrix).multiply(mat4(link.frame));
export function rigid(m){
  const v=[0,1,2].map(i=>new THREE.Vector3().setFromMatrixColumn(m,i));
  return v.every(x=>Math.abs(x.length()-1)<1e-4)&&Math.abs(v[0].dot(v[1]))<1e-4&&Math.abs(v[0].dot(v[2]))<1e-4&&Math.abs(v[1].dot(v[2]))<1e-4&&Math.abs(m.determinant()-1)<1e-4;
}
// Traverse only live, reciprocal feature links. Never follow copies or stale
// records from another mesh. A visited set handles cycles and many pins.
export function linkedPinNodes(seeds,lookup){
  const found=new Map(seeds.map(n=>[n.id,n]));
  let linked=false;
  for(const node of found.values()){
    for(const l of node.pinLinks||[]){
      if(l.self!==node.id||l.meshId!==node.params?.mesh?.id||!['pin','socket'].includes(l.role))continue;
      const other=lookup(l.partner);
      if(!other||other===node||!other.pinLinks?.some(k=>k.id===l.id&&k.self===other.id&&k.partner===node.id&&k.meshId===other.params?.mesh?.id&&k.role===(l.role==='pin'?'socket':'pin')))continue;
      linked=true;found.set(other.id,other);
    }
  }
  return {nodes:[...found.values()],linked};
}
// A feature's world frame may have been uniformly enlarged or reduced.
// Its local profile remains in original units, including all clearances.
export function uniformFrameScale(m){
  const v=[0,1,2].map(i=>new THREE.Vector3().setFromMatrixColumn(m,i));
  const s=v[0].length();
  if(!(s>0&&Number.isFinite(s)))return null;
  const normal=m.clone().scale(new THREE.Vector3(1/s,1/s,1/s));
  return rigid(normal)?s:null;
}
export function matchingFeatureScale(a,b){
  const sa=uniformFrameScale(a),sb=uniformFrameScale(b);
  return sa!==null&&sb!==null&&Math.abs(sa-sb)<=1e-5*Math.max(sa,sb)?sa:null;
}
// Hit the actual tapered side or its end cap, not the face surrounding it.
export function findPinLink(hit,lookup){
  const node=hit?.node;if(!node||!hit.point)return null;
  let best=null,score=Infinity;
  for(const l of node.pinLinks||[]){
    const magnet=l.params?.kind==='magnet';
    if((l.role!=='pin'&&!(magnet&&l.role==='socket'))||l.self!==node.id||l.meshId!==node.params?.mesh?.id)continue;
    const other=lookup(l.partner),socket=other?.pinLinks?.find(s=>s.id===l.id&&s.self===other.id&&s.partner===node.id&&s.role===(l.role==='pin'?'socket':'pin')&&s.meshId===other.params?.mesh?.id);
    if(!other||!socket||other===node)continue;
    if(magnet){
      const p=hit.point.clone().applyMatrix4(linkFrame(node,l).invert()),d=magnetHit(l.params,p,l.role==='pin'?-1:1);
      if(d<score){score=d;best={node,pin:l,other,socket};}
      continue;
    }
    const {r,length,slope,shape}=pinSpec(l.params);
    const p=hit.point.clone().applyMatrix4(linkFrame(node,l).invert()),radial=shape==='round'?Math.hypot(p.x,p.y):Math.max(Math.abs(p.x),Math.abs(p.y)),tol=Math.max(.025,r*.004);
    if(p.z<=.005||p.z>length+tol)continue;
    const tip=Math.abs(p.z-length);
    let side=Math.abs(radial-(r-slope*p.z)),onCap=radial<=r-slope*length+tol;
    if(shape==='star'){
      side=contourDistance(p,starContour(r-slope*Math.min(length,p.z))).distance;
      const cap=contourDistance(p,starContour(r-slope*length));
      onCap=cap.inside||cap.distance<=tol;
    }
    const d=Math.min(side,onCap?tip:Infinity);
    if(d<=tol&&d<score){score=d;best={node,pin:l,other,socket};}
  }
  return best;
}
export function matingMatrix(match){
  const {node,pin,other,socket}=match;
  const a=linkFrame(node,pin),b=linkFrame(other,socket),local=mat4(socket.frame);
  if(matchingFeatureScale(a,b)===null)throw Error('Assembly preview requires unscaled or equally proportionally scaled, unmirrored paired objects.');
  return a.multiply(local.invert());
}
export function socketHighlight(match){
  if(match.socket.params?.kind==='magnet')return magnetGeometry(linkFrame(match.other,match.socket),{x:0,y:0,params:match.socket.params},match.socket.role==='pin'?-1:1,0,0);
  const s=pinSpec(match.socket.params),r=s.r+s.clearance;
  return pinFrustum(linkFrame(match.other,match.socket),{x:0,y:0},1,0,s.depth,r,r-s.slope*s.depth,0,s.shape,s.clearance);
}
