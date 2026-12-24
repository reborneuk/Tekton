// Fill: use the Rim profile for removable inserts, and close prismatic outlines.
import * as THREE from 'three';
import {bakedWorldGeometry} from './geometry.js';
import {kernel,toSolid,fromSolid} from './solid.js';
import {meshNode,soupToMesh,edgeTable} from './meshops.js';
import {area,rimFrame} from './rim-loop.js';
import {pickRim,createRim} from './rim.js';
import {ownColors} from './doc.js';

export function pickFill(source,point,axis,normal){
  const p=pickRim(source,point,axis,normal);
  if(p.external)throw Error('Click an inside wall of the opening.');
  return p;
}
export function createInsert(source,profile,height,clearance){
  if(!profile||profile.external)throw Error('Click an inside wall of the opening.');
  if(!Number.isFinite(height)||height<=0||!Number.isFinite(clearance)||clearance<0)throw Error('Invalid insert thickness or clearance.');
  const node=createRim(source,profile,1,height,clearance,'solid');
  node.name=`${source.name||'Object'} insert`;
  return node;
}

// Only fill a genuinely bounded extrusion. A narrow full-height band just
// inside the outer contour must already exist in the source. This prevents
// a tapered/stepped exterior being silently enlarged to a straight prism.
function solidifyAxis(source,axis){
  const api=kernel(),frame=new THREE.Matrix4().makeBasis(...rimFrame(axis).map(v=>new THREE.Vector3(...v)));
  const g=bakedWorldGeometry(source,false),made=new Set(),keep=s=>{if(s)made.add(s);return s;};let out;
  try{
    g.applyMatrix4(frame.clone().invert());g.computeBoundingBox();
    const bb=g.boundingBox,lo=bb.min.z,hi=bb.max.z,h=hi-lo;
    if(!Number.isFinite(h)||h<=1e-5)throw Error('The outline has no thickness.');
    const original=keep(toSolid(g));
    if(!original)throw Error('Solidify requires a closed, watertight outline.');
    const section=keep(original.slice((lo+hi)/2)),loops=section.toPolygons();
    const outer=loops.filter(p=>area(p)>0),holes=loops.filter(p=>area(p)<0);
    if(!holes.length)return null;
    if(outer.length!==1)throw Error('Solidify needs one connected exterior outline.');
    const cross=keep(new api.CrossSection([outer[0]],'Positive'));
    const prism=keep(keep(api.Manifold.extrude(cross,h)).translate([0,0,lo]));
    const excess=keep(original.subtract(prism));
    if(excess.volume()>Math.max(1e-6,original.volume()*1e-7))
      throw Error('The outer profile changes along this axis; use Insert instead.');
    const width=Math.min(.02,(bb.max.x-bb.min.x)/1000,(bb.max.y-bb.min.y)/1000);
    const inset=keep(cross.offset(-width,'Miter',2));
    if(inset.isEmpty())throw Error('Outline too small to verify a full-height fill.');
    const band=keep(cross.subtract(inset));
    const bandSolid=keep(keep(api.Manifold.extrude(band,h)).translate([0,0,lo]));
    const missing=keep(bandSolid.subtract(original));
    if(missing.volume()>Math.max(1e-6,bandSolid.volume()*1e-4))
      throw Error('The exterior is not a continuous straight outline along this axis. Use Insert instead.');
    // Union the missing interior with the source, not a second document object.
    const cavity=keep(prism.subtract(original));
    if(cavity.isEmpty()||cavity.volume()<=1e-6)throw Error('The outline is already solid.');
    const result=keep(original.add(cavity));
    if(result.status()!=='NoError'||result.isEmpty())throw Error('Could not create a watertight fill.');
    out=fromSolid(result);out.applyMatrix4(frame);
    const mesh=soupToMesh(out.attributes.position.array,ownColors(source)?out.attributes.color.array:null);
    if(edgeTable(mesh).cnt.some(n=>n!==2))throw Error('The filled outline is not watertight.');
    const node=meshNode(mesh,source,{keepId:true});
    return {node,axis,height:h};
  }finally{out?.dispose();g.dispose();for(const s of made)s.delete();}
}
export function solidifyOutline(source,axis='Auto'){
  if(!kernel())throw Error('Solid kernel unavailable.');
  if(source.hole)throw Error('Select a solid outline, not a subtractive hole.');
  for(const a of axis==='Auto'?['Z','X','Y']:[axis]){
    const result=solidifyAxis(source,a);
    if(result)return result;
  }
  throw Error('No enclosed opening found through this axis. Try another axis or Insert.');
}
