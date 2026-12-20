import { deformRelief } from './conform-deform.js';
import * as THREE from 'three';
import { bakedWorldGeometry } from './geometry.js';
import { kernel,toSolid,fromSolid } from './solid.js';
import { soupToMesh,meshNode } from './meshops.js';
import { ownColors } from './doc.js';
import { prismTriangles,projectedArea,projectionSign } from './conform-prism.js';

// Directional relief on the upper envelope in the chosen projection frame.
export function conformArtwork(source,target,{axis='z',depth=1,mode='raised',frame,reverse=false,engravingClearance=0,preserveGeometry=false}={}) {
  const api=kernel(); if(!api)throw Error('Solid kernel unavailable.');
  if(!Number.isFinite(depth)||depth<=0||depth>100)throw Error('Choose a depth between 0 and 100 mm.');
  if(!['x','y','z','workplane'].includes(axis))throw Error('Invalid projection direction.');
  if(!['raised','engraved','inlaid'].includes(mode))throw Error('Invalid relief mode.');
  if(!Number.isFinite(engravingClearance)||engravingClearance<0||engravingClearance>1)throw Error('Invalid engraving clearance.');
  const clearance=mode==='engraved'?engravingClearance:0;
  const basis=axis==='workplane'?frame.clone():new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),new THREE.Vector3(axis==='x'?1:0,axis==='y'?1:0,axis==='z'?1:0)));
  const inv=basis.clone().invert(), made=new Set(), geos=[];
  const keep=(x,message='Relief geometry could not be constructed.')=>{if(!x)throw Error(message);made.add(x);return x;};
  const valid=x=>{keep(x);if(x.status()!=='NoError'||x.isEmpty())throw Error('Relief geometry is empty or invalid.');return x;};
  const geo=n=>{const g=bakedWorldGeometry(n,false);geos.push(g);g.applyMatrix4(inv);return g;};
  const node=(s,n,hole=false)=>{const g=fromSolid(s);geos.push(g);g.applyMatrix4(basis);const out=meshNode(soupToMesh(g.attributes.position.array,n===target&&ownColors(n)?g.attributes.color.array:null),n,{keepId:true});out.hole=hole;return out;};
  try {
    const sg=geo(source),tg=geo(target);
    sg.computeBoundingBox();tg.computeBoundingBox();
    const a=sg.boundingBox,b=tg.boundingBox;
    if(projectionSign(a.min.z,a.max.z,b.min.z,b.max.z,reverse)<0){
      const flip=new THREE.Matrix4().makeRotationX(Math.PI);
      basis.multiply(flip);
      sg.applyMatrix4(flip);tg.applyMatrix4(flip);
    }
    const ss=toSolid(sg); if(ss)keep(ss);
    if(preserveGeometry && mode==='raised'){
      if(!ss)throw Error('Preserve Geometry requires closed solid artwork.');
      const g=new THREE.BufferGeometry();geos.push(g);
      const clean=fromSolid(ss);geos.push(clean);
      g.setAttribute('position',new THREE.BufferAttribute(deformRelief(clean.attributes.position.array,tg.attributes.position.array,depth),3));
      const result=valid(keep(toSolid(g),'Deformed artwork is not a closed solid. Try a smaller artwork or smoother target.'));
      return [node(result,source)];
    }
    const ts=mode==='raised'?null:keep(toSolid(tg),'Target must be a closed solid for engraving or inlay.');
    const bounds=g=>{g.computeBoundingBox();return {min:g.boundingBox.min.toArray(),max:g.boundingBox.max.toArray()};};
    const sb=bounds(sg),tb=bounds(tg);
    // SVG triangle soups may contain disconnected or overlapping cap meshes.
    // Union their facing projected triangles instead of requiring a solid.
    let profile;
    if(ss)profile=keep(ss.slice((sb.min[2]+sb.max[2])/2));
    else {
      const p=sg.attributes.position, sections=[];
      for(let i=0;i<p.count;i+=3){
        const pts=[i,i+1,i+2].map(j=>[p.getX(j),p.getY(j),p.getZ(j)]);
        if(projectedArea(...pts)<=1e-9)continue;
        if(sections.length>=12000)throw Error('Artwork too detailed for projected outline recovery.');
        sections.push(keep(new api.CrossSection([pts.map(v=>v.slice(0,2))],'Positive')));
      }
      if(!sections.length)throw Error('Artwork has no facing outline in the chosen direction.');
      profile=keep(api.CrossSection.union(sections));
    }
    if(profile.isEmpty()||profile.area()<=0)throw Error('Artwork must have a usable extruded outline perpendicular to the projection direction.');
    if(ss)for(const fraction of [0.1,0.9]){
      const section=keep(ss.slice(sb.min[2]+fraction*(sb.max[2]-sb.min[2])));
      const common=keep(section.intersect(profile));
      if(Math.abs(section.area()-common.area())+Math.abs(profile.area()-common.area())>Math.max(1e-5,profile.area()*0.001))throw Error('Artwork must be a straight, flat extrusion in the chosen direction.');
    }
    const base=tb.min[2]-depth-2, top=tb.max[2]+depth+2;
    const column=valid(keep(api.Manifold.extrude(profile,top-base)).translate(0,0,base));
    const p=tg.attributes.position, prisms=[];
    for(let i=0;i<p.count;i+=3){
      const pts=[i,i+1,i+2].map(j=>[p.getX(j),p.getY(j),p.getZ(j)]);
      if(projectedArea(...pts)<=1e-9)continue;
      if([0,1].some(k=>Math.max(...pts.map(v=>v[k]))<sb.min[k]||Math.min(...pts.map(v=>v[k]))>sb.max[k]))continue;
      if(prisms.length>=12000)throw Error('Target too detailed for this first Surface Conform version.');
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(prismTriangles(...pts,base),3));
      try{prisms.push(valid(keep(toSolid(g),`Target projection triangle ${i/3+1} could not form a solid.`)));}finally{g.dispose();}
    }
    if(!prisms.length)throw Error('No facing surface under the artwork.');
    const envelope=valid(api.Manifold.union(prisms));
    const coverage=keep(envelope.slice(base+0.001)), covered=keep(coverage.intersect(profile));
    if(covered.isEmpty()||covered.area()<=1e-9)throw Error('Artwork does not overlap the target surface.');
    const upperOffset=mode==='raised'?depth:clearance;
    const upper=upperOffset>0?valid(envelope.translate(0,0,upperOffset)):envelope;
    const lower=valid(envelope.translate(0,0,mode==='raised'?-0.05:-depth));
    const band=valid(upper.subtract(lower));
    let relief=valid(band.intersect(column));
    if(mode!=='raised'&&clearance===0)relief=valid(relief.intersect(ts));
    if(mode==='inlaid'){
      const cut=valid(ts.subtract(relief));
      return [node(cut,target),node(relief,source)];
    }
    return [node(relief,source,mode==='engraved')];
  }finally{for(const s of made)s.delete();for(const g of geos)g.dispose();}
}
