// Preserve the legacy limit except for verified rectangular corner geometry.
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const unit=a=>{const l=Math.hypot(...a);return l?a.map(x=>x/l):a;};
export function filletRadiusLimit(points,edges,legacy){
  if(!points.length||!edges.length)return legacy;
  const axes=[...edges[0].n,unit(sub(edges[0].b,edges[0].a))];
  if(axes.some((a,i)=>Math.abs(dot(a,a)-1)>1e-5||axes.some((b,j)=>i!==j&&Math.abs(dot(a,b))>1e-5)))return legacy;
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(const p of points)axes.forEach((a,i)=>{const x=dot(p,a);lo[i]=Math.min(lo[i],x);hi[i]=Math.max(hi[i],x);});
  const spans=hi.map((x,i)=>x-lo[i]),tol=Math.max(...spans)*1e-6;
  if(Math.min(...spans)<=tol)return legacy;
  const corner=p=>{let key=0;for(let i=0;i<3;i++){const x=dot(p,axes[i]);if(Math.abs(x-lo[i])<=tol)continue;if(Math.abs(x-hi[i])>tol)return -1;key|=1<<i;}return key;};
  const corners=new Set(points.map(corner));if(corners.has(-1)||corners.size!==8)return legacy;
  const mapped=[];
  for(const e of edges){const a=corner(e.a),b=corner(e.b),diff=a^b;if(a<0||b<0||![1,2,4].includes(diff))return legacy;const axis=Math.log2(diff);if(e.n.length!==2||e.n.some(n=>Math.abs(dot(n,axes[axis]))>1e-5)||Math.abs(dot(e.n[0],e.n[1]))>1e-5)return legacy;mapped.push({a,axis});}
  // Mixed-direction selections retain the old conservative junction guard.
  if(mapped.some(e=>e.axis!==mapped[0].axis))return legacy;
  let limit=Infinity;
  for(const e of mapped)for(let i=0;i<3;i++)if(i!==e.axis){const opposite=mapped.some(f=>( (f.a^e.a)&~(1<<e.axis))===(1<<i));limit=Math.min(limit,spans[i]/(opposite?2:1));}
  return limit;
}
