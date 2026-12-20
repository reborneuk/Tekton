// Directional shell thickness: fixed negative-facing skin, offset positive-facing skin.
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=a=>{const l=Math.hypot(...a);return l>1e-12?a.map(x=>x/l):null;};
// Reject intersections between non-neighbouring triangles. Coplanar overlaps
// are left to the solid validator; this is not a general mesh repair tool.
function crossing(a,b,c,d,e){const dir=sub(b,a),u=sub(d,c),v=sub(e,c),p=cross(dir,v),det=dot(u,p);if(Math.abs(det)<1e-10)return false;const q=sub(a,c),r=cross(q,u),x=dot(q,p)/det,y=dot(dir,r)/det,t=dot(v,r)/det;return x>=-1e-7&&y>=-1e-7&&x+y<=1+1e-7&&t>=-1e-7&&t<=1+1e-7;}
function checkCrossings(points,faces){const boxes=faces.map(f=>{const p=f.ids.map(i=>points[i]);return {ids:f.ids,p,min:[0,1,2].map(k=>Math.min(...p.map(v=>v[k]))),max:[0,1,2].map(k=>Math.max(...p.map(v=>v[k])))};}).sort((a,b)=>a.min[0]-b.min[0]);
  for(let i=0;i<boxes.length;i++){const a=boxes[i];for(let j=i+1;j<boxes.length&&boxes[j].min[0]<=a.max[0]+1e-7;j++){const b=boxes[j];if(a.ids.some(k=>b.ids.includes(k))||[1,2].some(k=>a.max[k]<b.min[k]-1e-7||b.max[k]<a.min[k]-1e-7))continue;for(let k=0;k<3;k++)if(crossing(a.p[k],a.p[(k+1)%3],...b.p)||crossing(b.p[k],b.p[(k+1)%3],...a.p))throw Error('Thickness would intersect another surface.');}}
}
// Recognise a directional extrusion of a curved skin. Unlike normal offsets,
// translating the duplicate skin preserves its exact profile and steep ends.
function translatedSkin(points,faces,axis){
  for(const threshold of [0.5,0.1,0.01]){
    const upper=new Set(),lower=new Set();
    for(const f of faces){const d=dot(f.n,axis);if(d>threshold)f.ids.forEach(i=>upper.add(i));else if(d< -threshold)f.ids.forEach(i=>lower.add(i));}
    if(!upper.size||upper.size!==lower.size||upper.size+lower.size!==points.length||[...upper].some(i=>lower.has(i)))continue;
    const low=[...lower], high=[...upper];
    const gap=Math.min(...high.map(i=>dot(points[i],axis)))-Math.min(...low.map(i=>dot(points[i],axis)));
    if(gap<=1e-5)continue;
    const tol=Math.max(2e-5,gap*1e-5), used=new Set();let valid=true;
    // A one-to-one match is required, not merely a nearby opposing surface.
    for(const i of high){const target=points[i].map((x,k)=>x-gap*axis[k]);let match=-1,best=tol*tol;
      for(const j of low){if(used.has(j))continue;const d=sub(points[j],target),sq=dot(d,d);if(sq<best){best=sq;match=j;}}
      if(match<0){valid=false;break;}used.add(match);
    }
    if(valid)return {moving:upper,minimum:gap};
  }
  return null;
}
export function prepareThickness(M,axis=[0,0,1]) {
  axis=unit(axis); if(!axis)throw Error('Invalid thickness axis.');
  const points=Array.from({length:M.v.length/3},(_,i)=>Array.from(M.v.slice(i*3,i*3+3)));
  const faces=[], edges=new Map(), normals=points.map(()=>[0,0,0]), fixed=new Set(), moving=new Set();
  if(M.t.length>30000) throw Error('Thickness adjustment currently supports up to 10,000 triangles.');
  for(let i=0;i<M.t.length;i+=3){
    const ids=Array.from(M.t.slice(i,i+3)), [a,b,c]=ids.map(j=>points[j]);
    const n=unit(cross(sub(b,a),sub(c,a))); if(!n) throw Error('Degenerate triangle.');
    const d=dot(n,axis); faces.push({ids,n});
    for(let k=0;k<3;k++){const u=ids[k],v=ids[(k+1)%3],key=u<v?`${u}:${v}`:`${v}:${u}`;const e=edges.get(key)||[0,0];e[0]++;e[1]+=u<v?1:-1;edges.set(key,e);}
    if(d>0.5) for(let k=0;k<3;k++){const j=ids[k];moving.add(j);const u=unit(sub(points[ids[(k+1)%3]],points[j])),v=unit(sub(points[ids[(k+2)%3]],points[j]));const w=Math.acos(Math.max(-1,Math.min(1,dot(u,v))));normals[j]=normals[j].map((x,l)=>x+n[l]*w);}
    else if(d< -0.5) ids.forEach(j=>fixed.add(j));
  }
  if([...edges.values()].some(([n,w])=>n!==2||w!==0)) throw Error('Thickness requires a closed, consistently wound mesh.');
  const translated=translatedSkin(points,faces,axis);
  if(translated){return {minimum:translated.minimum,apply(delta){
    if(!Number.isFinite(delta)||delta< -translated.minimum*0.8)throw Error('Thickness change exceeds safe preview range.');
    const v=Float32Array.from(M.v);for(const j of translated.moving)for(let k=0;k<3;k++)v[j*3+k]+=axis[k]*delta;
    for(const f of faces){const [a,b,c]=f.ids.map(j=>Array.from(v.slice(j*3,j*3+3)));const n=unit(cross(sub(b,a),sub(c,a)));if(!n||dot(n,f.n)<0.05)throw Error('Thickness would fold or collapse a face.');}
    checkCrossings(Array.from({length:v.length/3},(_,i)=>Array.from(v.slice(i*3,i*3+3))),faces);return {...M,v};
  }};}
  if(!moving.size||!fixed.size||[...moving].some(j=>fixed.has(j))) throw Error('Cannot distinguish fixed and adjustable skins.');
  const lower=faces.filter(f=>dot(f.n,axis)< -0.5); let min=Infinity;
  for(const j of moving){const n=unit(normals[j]);if(!n)throw Error('Ambiguous surface normal.');normals[j]=n;const dir=n.map(x=>-x);let nearest=Infinity;
    for(const f of lower){const [a,b,c]=f.ids.map(k=>points[k]);const e1=sub(b,a),e2=sub(c,a),p=cross(dir,e2),det=dot(e1,p);if(Math.abs(det)<1e-10)continue;const s=sub(points[j],a),u=dot(s,p)/det,q=cross(s,e1),v=dot(dir,q)/det,t=dot(e2,q)/det;if(u>=-1e-6&&v>=-1e-6&&u+v<=1+1e-6&&t>1e-5)nearest=Math.min(nearest,t);}
    if(!Number.isFinite(nearest)){ // Boundary normals can miss the finite inner skin by a fraction of a facet.
      for(const k of fixed){const d=sub(points[j],points[k]),l=Math.hypot(...d);if(l>1e-5 && dot(d,n)>l*0.95)nearest=Math.min(nearest,l);}
    }
    if(!Number.isFinite(nearest))throw Error('Cannot find an opposing fitting surface.');min=Math.min(min,nearest);
  }
  return {minimum:min, apply(delta){if(!Number.isFinite(delta)||delta< -min*0.8||delta>min*2)throw Error('Thickness change exceeds safe preview range.');const v=Float32Array.from(M.v);for(const j of moving)for(let k=0;k<3;k++)v[j*3+k]+=normals[j][k]*delta;
    for(const f of faces){const [a,b,c]=f.ids.map(j=>Array.from(v.slice(j*3,j*3+3)));const n=unit(cross(sub(b,a),sub(c,a)));if(!n||dot(n,f.n)<0.05)throw Error('Thickness would fold or collapse a face.');}checkCrossings(Array.from({length:v.length/3},(_,i)=>Array.from(v.slice(i*3,i*3+3))),faces);return {...M,v};}};
}
