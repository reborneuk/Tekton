// Shared pin sections: dimensions are tip-to-tip diameter for round and star, across flats for
// square and truncated pyramid. A square has no taper.
import * as THREE from 'three';
export const pinDefaults={shape:'round',diameter:5,length:5,taper:3,clearance:.15,depthClearance:.25};
export function pinSpec(p){
  const {diameter,length,taper,clearance,depthClearance}=p,shape=p.shape||'round';
  if(!['round','square','pyramid','star'].includes(shape)||
    ![diameter,length,taper,clearance,depthClearance].every(Number.isFinite)||
    diameter<.5||length<.5||taper<0||taper>20||clearance<0||depthClearance<0)
    throw Error('Check pin dimensions and clearances');
  const r=diameter/2,slope=shape==='square'?0:Math.tan(taper*Math.PI/180),tip=r-slope*length,depth=length+depthClearance;
  if(tip<.15||r+clearance-slope*depth<.15||(shape==='star'&&r-slope*depth<.15))throw Error('Taper too steep for this pin');
  return {shape,r,tip,slope,length,depth,clearance,depthClearance};
}
// Eight equally spaced teeth; an offset polygon gives the socket a genuine
// perpendicular clearance along the flanks rather than just larger tips.
export function starContour(radius,gap=0){
  const points=Array.from({length:16},(_,i)=>{
    const a=i*Math.PI/8,r=radius*(i%2?.65:1);
    return new THREE.Vector2(r*Math.cos(a),r*Math.sin(a));
  });
  if(!gap)return points;
  const normal=(a,b)=>new THREE.Vector2(b.y-a.y,a.x-b.x).normalize();
  return points.map((p,i)=>{
    const a=normal(points[(i+15)%16],p),b=normal(p,points[(i+1)%16]);
    return p.clone().addScaledVector(a.clone().add(b),gap/(1+a.dot(b)));
  });
}
export function contourDistance(p,contour){
  let distance=Infinity,inside=false;
  for(let i=0,j=contour.length-1;i<contour.length;j=i++){
    const a=contour[j],b=contour[i],dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
    distance=Math.min(distance,Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy));
    if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)inside=!inside;
  }
  return {distance,inside};
}
export const socketInradius=s=>s.shape==='star'?contourDistance({x:0,y:0},starContour(s.r,s.clearance)).distance:s.r+s.clearance;
export const boundRadius=(s,r,gap=0)=>s.shape==='star'?Math.max(...starContour(r-gap,gap).map(v=>v.length())):s.shape==='round'?r:r*Math.SQRT2;
function starFrustum(from,to,r0,r1,gap){
  const a=starContour(r0-gap,gap),b=starContour(r1-gap,gap),n=a.length;
  const vertices=[...a.flatMap(p=>[p.x,p.y,from]),...b.flatMap(p=>[p.x,p.y,to])],index=[];
  for(const [i,j,k] of THREE.ShapeUtils.triangulateShape(a,[]))index.push(k,j,i);
  for(const [i,j,k] of THREE.ShapeUtils.triangulateShape(b,[]))index.push(i+n,j+n,k+n);
  for(let i=0;i<n;i++){const j=(i+1)%n;index.push(i,j,j+n,i,j+n,i+n);}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(index);
  const flat=g.toNonIndexed();g.dispose();flat.computeVertexNormals();return flat;
}
export function pinFrustum(frame,p,dir,from,to,r0,r1,angle=0,shape='round',gap=0){
  if(shape==='star'){
    const g=starFrustum(from,to,r0,r1,gap);
    if(dir<0)g.rotateX(Math.PI);
    if(angle)g.rotateZ(angle*Math.PI/180);
    g.translate(p.x,p.y,0);g.applyMatrix4(frame);return g;
  }
  const square=shape!=='round',factor=square?Math.SQRT2:1;
  const g=new THREE.CylinderGeometry(r1*factor,r0*factor,to-from,square?4:48,1,false,square?Math.PI/4:0);
  g.rotateX(dir*Math.PI/2);
  if(angle)g.rotateZ(angle*Math.PI/180);
  g.translate(p.x,p.y,dir*(from+to)/2);g.applyMatrix4(frame);
  return g;
}
