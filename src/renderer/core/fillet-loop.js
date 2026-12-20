// Closed planar right-angle perimeter: construct one welded swept cutter.
// All profiles use the same face normal, so adjacent sections match exactly.
export function loopCutter(edges, radius, profile) {
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0), sub=(a,b)=>a.map((x,i)=>x-b[i]), add=(a,b)=>a.map((x,i)=>x+b[i]), mul=(a,k)=>a.map(x=>x*k), norm=a=>mul(a,1/Math.hypot(...a));
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const near=(a,b)=>Math.hypot(...sub(a,b))<1e-5;
  if(edges.length<3)return null;
  const face=edges[0].n.find(n=>edges.every(e=>e.n.some(m=>dot(n,m)>0.99999)));
  if(!face||edges.some(e=>Math.abs(dot(e.n[0],e.n[1]))>1e-5))return null;
  const remaining=edges.slice(), first=remaining.shift(), points=[first.a], sides=[first.n.find(n=>dot(n,face)<0.01)], end=first.b;
  let current=end;
  while(remaining.length){const matches=remaining.filter(e=>near(e.a,current)||near(e.b,current));if(matches.length!==1)return null;const e=matches[0];remaining.splice(remaining.indexOf(e),1);points.push(current);sides.push(e.n.find(n=>dot(n,face)<0.01));current=near(e.a,current)?e.b:e.a;}
  if(!near(current,points[0]))return null;
  const rings=points.map((p,i)=>{const a=sides[(i+points.length-1)%points.length],b=sides[i],den=1+dot(a,b);if(den<0.05)return null;const m=mul(add(a,b),-1/den);return profile.map(([x,y])=>add(p,add(mul(face,-x),mul(m,y))));});
  if(rings.some(r=>!r))return null;
  // Reject collapsed or reversed longitudinal strips rather than create a self-intersecting cutter.
  for(let i=0;i<points.length;i++){const j=(i+1)%points.length,t=norm(sub(points[j],points[i]));if(rings[i].some((p,k)=>dot(sub(rings[j][k],p),t)<=1e-5))return null;}
  const out=[], count=profile.length;
  for(let i=0;i<rings.length;i++){const j=(i+1)%rings.length;for(let k=0;k<count;k++){const l=(k+1)%count,a=rings[i][k],b=rings[j][k],c=rings[j][l],d=rings[i][l];out.push(...a,...b,...c,...a,...c,...d);}}
  let volume=0;for(let i=0;i<out.length;i+=9)volume+=dot(out.slice(i,i+3),cross(out.slice(i+3,i+6),out.slice(i+6,i+9)))/6;
  if(volume<0)for(let i=0;i<out.length;i+=9)for(let k=0;k<3;k++)[out[i+3+k],out[i+6+k]]=[out[i+6+k],out[i+3+k]];
  return out;
}
