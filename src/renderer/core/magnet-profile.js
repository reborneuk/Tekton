// Magnet recess dimensions are physical millimetres; clearance is per side.
import * as THREE from 'three';
export const magnetDefaults={kind:'magnet',shape:'round',diameter:6,width:6,height:3,thickness:2,clearance:.15,setback:0};
export function magnetSpec(p){
  const {shape,diameter,width,height,thickness,clearance,setback}=p;
  if(!['round','rectangle'].includes(shape)||![diameter,width,height,thickness,clearance,setback].every(Number.isFinite)||
    Math.min(diameter,width,height,thickness)<.5||clearance<0||setback<0)throw Error('Check magnet dimensions and clearance.');
  const x=(shape==='round'?diameter:width)/2+clearance,y=(shape==='round'?diameter:height)/2+clearance,depth=thickness+setback;
  return {shape,x,y,depth,r:shape==='round'?x:Math.hypot(x,y)};
}
export function magnetGeometry(frame,p,dir=-1,angle=0,from=-.08,to=null,margin=0){
  const s=magnetSpec(p.params),end=to??s.depth;
  const g=s.shape==='round'?new THREE.CylinderGeometry(s.x+margin,s.x+margin,end-from,64).rotateX(Math.PI/2)
    :new THREE.BoxGeometry(2*(s.x+margin),2*(s.y+margin),end-from);
  if(angle)g.rotateZ(angle*Math.PI/180);
  g.translate(p.x,p.y,dir*(from+end)/2);g.applyMatrix4(frame);return g;
}
export function magnetHit(params,p,dir){
  const s=magnetSpec(params),z=dir*p.z,tol=Math.max(.025,s.r*.004);
  if(z<=.005||z>s.depth+tol)return Infinity;
  const x=Math.abs(p.x),y=Math.abs(p.y),r=Math.hypot(x,y);
  const inside=s.shape==='round'?r<=s.x+tol:x<=s.x+tol&&y<=s.y+tol;
  if(!inside)return Infinity;
  const edge=s.shape==='round'?Math.abs(r-s.x):Math.min(Math.abs(x-s.x),Math.abs(y-s.y));
  const d=Math.min(edge,Math.abs(z-s.depth));
  return d<=tol?d:Infinity;
}
export const hasMagnetRecess=n=>!!(n.magnetRecesses||n.pinLinks?.some(l=>l.params?.kind==='magnet')||n.children?.some(hasMagnetRecess));
const key='tekton.magnetSettings.v1';
let prefs={...magnetDefaults};
export function readMagnetSettings(){
  try{const obj=JSON.parse(globalThis.localStorage?.getItem(key)||'null');if(obj){const p={...magnetDefaults,...obj,kind:'magnet'};magnetSpec(p);prefs=p;}}catch{}
  return {...prefs};
}
export function saveMagnetSettings(p){magnetSpec(p);prefs={...p,kind:'magnet'};try{globalThis.localStorage?.setItem(key,JSON.stringify(prefs));}catch{}}
