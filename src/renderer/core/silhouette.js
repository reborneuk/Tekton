import { bakedWorldGeometry } from './geometry.js';
import { kernel, fromSolid } from './solid.js';
import { meshNode, soupToMesh } from './meshops.js';

export function signedArea(loop) {
  return loop.reduce((a,p,i)=>{const q=loop[(i+1)%loop.length];return a+p[0]*q[1]-q[0]*p[1];},0)/2;
}
// Use the flat artwork's XY cap triangles, including disconnected SVG pieces.
export function capTriangles(p) {
  const result=[];
  for(let i=0;i<p.count;i+=3){
    const loop=[i,i+1,i+2].map(j=>[p.getX(j),p.getY(j)]);
    const area=signedArea(loop);
    if(Math.abs(area)<=1e-9)continue;
    if(area<0)loop.reverse();
    result.push(loop);
  }
  return result;
}
export function detailRadius(detail, span) {
  return Math.max(0, Math.min(100, 100-detail))/100 * span * 0.08;
}
export function createSilhouette(source, detail=75) {
  const api=kernel();if(!api)throw Error('Solid kernel unavailable.');
  const g=bakedWorldGeometry(source,false), made=new Set();let out;
  const keep=s=>{made.add(s);return s;};
  try {
    g.computeBoundingBox();const b=g.boundingBox;
    const loops=capTriangles(g.attributes.position);
    if(!loops.length)throw Error('Select flat artwork lying in the XY plane.');
    // Positive winding unions overlapping caps without cancelling opposite faces.
    const profile=keep(new api.CrossSection(loops,'Positive'));
    const r=detailRadius(detail,Math.max(b.max.x-b.min.x,b.max.y-b.min.y));
    const closed=r>0?keep(keep(profile.offset(r,'Round',2,32)).offset(-r,'Round',2,32)):profile;
    const outer=closed.toPolygons().filter(p=>signedArea(p)>0);
    if(!outer.length)throw Error('No usable silhouette outline.');
    const filled=keep(new api.CrossSection(outer,'Positive'));
    const solid=keep(api.Manifold.extrude(filled,2));
    if(solid.isEmpty()||solid.status()!=='NoError')throw Error('Silhouette could not form a solid.');
    out=fromSolid(solid);out.translate(0,0,b.min.z-2);
    return meshNode(soupToMesh(out.attributes.position.array),{color:'#90a4ae'},{name:`${source.name || 'Artwork'} silhouette`});
  } finally {out?.dispose();g.dispose();for(const s of made)s.delete();}
}
