// Face alignment: exact projected bounds and tangent-only translation.
export function faceBasis(n, up=[0,0,1], forward=[0,1,0]) {
  const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0);
  const unit=a=>{const l=Math.hypot(...a);return a.map(v=>v/l);};
  const project=a=>a.map((v,i)=>v-dot(a,n)*n[i]);
  n=unit(n); let y=project(up); if(Math.hypot(...y)<1e-6)y=project(forward);
  y=unit(y); const x=[y[1]*n[2]-y[2]*n[1],y[2]*n[0]-y[0]*n[2],y[0]*n[1]-y[1]*n[0]];
  return [x,y];
}
export function projectedBounds(points, axes) {
  const b=axes.map(()=>[Infinity,-Infinity]);
  for(const p of points) axes.forEach((a,i)=>{const v=p.reduce((s,x,j)=>s+x*a[j],0);b[i][0]=Math.min(b[i][0],v);b[i][1]=Math.max(b[i][1],v);});
  return b;
}
export function alignmentDelta(source,target,axes,modes) {
  const at=(b,m)=>m==='min'?b[0]:m==='max'?b[1]:(b[0]+b[1])/2;
  const d=modes.map((m,i)=>m==='keep'?0:at(target[i],m)-at(source[i],m));
  return axes[0].map((v,i)=>v*d[0]+axes[1][i]*d[1]);
}
