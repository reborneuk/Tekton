// Directional mesh warp. All triangles use the same subdivision level so shared
// edges remain coincident. Reject incomplete coverage rather than tearing a solid.
export function deformRelief(source,target,depth,maxTriangles=600000){
  let lo=Infinity,hi=-Infinity,x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity,maxEdge=0;
  for(let i=0;i<source.length;i+=3){const [x,y,z]=source.slice(i,i+3);lo=Math.min(lo,z);hi=Math.max(hi,z);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);}
  if(!(hi-lo>1e-7&&x1>x0&&y1>y0))throw Error('Artwork must have nonzero thickness and footprint.');
  const N=32, bins=Array.from({length:N*N},()=>[]), ix=x=>Math.max(0,Math.min(N-1,Math.floor((x-x0)/(x1-x0)*N))),iy=y=>Math.max(0,Math.min(N-1,Math.floor((y-y0)/(y1-y0)*N)));
  for(let i=0;i<target.length;i+=9){const a=target.slice(i,i+3),b=target.slice(i+3,i+6),c=target.slice(i+6,i+9),det=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(det<=1e-10)continue;
    const xs=[a[0],b[0],c[0]],ys=[a[1],b[1],c[1]];if(Math.max(...xs)<x0||Math.min(...xs)>x1||Math.max(...ys)<y0||Math.min(...ys)>y1)continue;
    const t=[a,b,c,det];for(let y=iy(Math.min(...ys));y<=iy(Math.max(...ys));y++)for(let x=ix(Math.min(...xs));x<=ix(Math.max(...xs));x++)bins[y*N+x].push(t);
  }
  const cache=new Map();const warp=p=>{const [x,y,z]=p;const key=x+','+y;let h=cache.get(key);if(h===undefined){h=-Infinity;for(const [a,b,c,d] of bins[iy(y)*N+ix(x)]){const u=((x-a[0])*(c[1]-a[1])-(y-a[1])*(c[0]-a[0]))/d,v=((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))/d;if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7)h=Math.max(h,a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]));}if(!Number.isFinite(h))throw Error('Preserve Geometry requires the entire artwork to overlap the target.');cache.set(key,h);}return [x,y,h-0.05+(z-lo)/(hi-lo)*(depth+0.05)];};
  for(let i=0;i<source.length;i+=9)for(let j=0;j<3;j++){const a=i+3*j,b=i+3*((j+1)%3);maxEdge=Math.max(maxEdge,Math.hypot(source[a]-source[b],source[a+1]-source[b+1]));}
  const desired=Math.max(1,Math.ceil(maxEdge/0.35)),limit=Math.floor(Math.sqrt(maxTriangles/(source.length/9)));if(limit<1)throw Error('Artwork too detailed for Preserve Geometry.');const n=Math.min(desired,limit,32),out=[];
  for(let i=0;i<source.length;i+=9){const a=source.slice(i,i+3),b=source.slice(i+3,i+6),c=source.slice(i+6,i+9),rows=[];for(let u=0;u<=n;u++){const row=[];for(let v=0;v<=n-u;v++)row.push(warp([0,1,2].map(k=>(a[k]*(n-u-v)+b[k]*u+c[k]*v)/n)));rows.push(row);}for(let u=0;u<n;u++)for(let v=0;v<n-u;v++){out.push(...rows[u][v],...rows[u+1][v],...rows[u][v+1]);if(v<n-u-1)out.push(...rows[u+1][v],...rows[u+1][v+1],...rows[u][v+1]);}}
  return new Float32Array(out);
}
