// Parallel, corresponding polygon sections. Coordinates in millimetres.
export const defaultLoft = `0 -5 -5 5 -5 5 5 -5 5\n20 -15 -10 15 -10 15 10 -15 10\n60 -20 -14 20 -14 20 14 -20 14\n100 -8 -5 8 -5 8 5 -8 5`;
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function check(p){
 const n=p.length; let area=0;
 const on=(a,b,c)=>Math.abs(cross(a,b,c))<1e-8&&c.every((v,i)=>v>=Math.min(a[i],b[i])&&v<=Math.max(a[i],b[i]));
 for(let i=0;i<n;i++){const a=p[i],b=p[(i+1)%n]; area+=a[0]*b[1]-a[1]*b[0]; if(Math.hypot(a[0]-b[0],a[1]-b[1])<1e-5)throw Error('Repeated outline point'); for(let j=i+2;j<n;j++){if(i===0&&j===n-1)continue;const c=p[j],d=p[(j+1)%n];if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0))throw Error('Crossing outline');}}
 if(area<=1e-7)throw Error('Profiles must be counter-clockwise with positive area');
}
function cap(p){const ids=p.map((_,i)=>i), out=[];while(ids.length>3){let found=false;for(let i=0;i<ids.length;i++){const a=ids[(i+ids.length-1)%ids.length],b=ids[i],c=ids[(i+1)%ids.length];if(cross(p[a],p[b],p[c])<=1e-9)continue;if(ids.some(j=>j!==a&&j!==b&&j!==c&&cross(p[a],p[b],p[j])>=-1e-9&&cross(p[b],p[c],p[j])>=-1e-9&&cross(p[c],p[a],p[j])>=-1e-9))continue;out.push(a,b,c);ids.splice(i,1);found=true;break;}if(!found)throw Error('Cannot triangulate cap');}out.push(...ids);return out;}
export function loftMesh(text, mode='smooth', steps=12, axis='z'){
 if(!['smooth','linear'].includes(mode)||!['x','y','z'].includes(axis)||!Number.isInteger(steps)||steps<1||steps>64)throw Error('Invalid loft settings');
 const sections=text.trim().split(/\n/).filter(s=>s.trim()).map(line=>{const a=line.trim().split(/\s+/).map(Number);if(a.length<7||a.length%2!==1||a.some(v=>!Number.isFinite(v)||Math.abs(v)>10000))throw Error('Each profile needs a station and at least three XY pairs');const z=a.shift(),p=[];while(a.length)p.push(a.splice(0,2));check(p);return {z,p};});
 if(sections.length<2||sections.length>64)throw Error('Use 2–64 profiles');const n=sections[0].p.length;if(n>128||sections.some((s,i)=>s.p.length!==n||(i&&s.z-sections[i-1].z<0.001)))throw Error('Use equal point counts (max 128) and increasing stations');if(n*steps*(sections.length-1)>50000)throw Error('Reduce resolution or profile count');
 const vertices=[],indices=[];const add=(p,z)=>{check(p);for(const [x,y] of p)vertices.push(...(axis==='x'?[z,x,y]:axis==='y'?[y,z,x]:[x,y,z]));};
 // Nonuniform cubic Hermite, monotone per coordinate to avoid overshoot.
 const slope=(i,j,k)=>{const v=q=>sections[q].p[j][k],d=q=>(v(q+1)-v(q))/(sections[q+1].z-sections[q].z);if(i===0)return d(0);if(i===sections.length-1)return d(i-1);const a=d(i-1),b=d(i);return a*b<=0?0:2*a*b/(a+b);};
 for(let i=0;i<sections.length-1;i++){const a=sections[i],b=sections[i+1],dz=b.z-a.z;for(let s=0;s<steps;s++){const t=s/steps;const p=a.p.map((v,j)=>v.map((x,k)=>{const y=b.p[j][k];return mode==='linear'?x+(y-x)*t:(2*t**3-3*t*t+1)*x+(t**3-2*t*t+t)*dz*slope(i,j,k)+(-2*t**3+3*t*t)*y+(t**3-t*t)*dz*slope(i+1,j,k);}));add(p,a.z+t*dz);}}
 add(sections.at(-1).p,sections.at(-1).z);const last=vertices.length/3-n;
 for(let r=0;r<last;r+=n)for(let j=0;j<n;j++){const a=r+j,b=r+(j+1)%n;indices.push(a,b,b+n,a,b+n,a+n);}
 const bottom=cap(sections[0].p),top=cap(sections.at(-1).p);for(let i=0;i<bottom.length;i+=3)indices.push(bottom[i+2],bottom[i+1],bottom[i]);indices.push(...top.map(i=>i+last));return {vertices,indices};
}
