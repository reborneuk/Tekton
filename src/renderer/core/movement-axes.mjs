// Orthonormal movement basis in active workplane coordinates. Ignore scale/shear.
export const dot = (a,b) => a.reduce((s,v,i)=>s+v*b[i],0);
const norm = a => { const l=Math.hypot(...a); return l>1e-9?a.map(v=>v/l):null; };
const cross = (a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const world = ()=>[[1,0,0],[0,1,0],[0,0,1]];
export function basis(m) {
  const z=norm(m.slice(8,11)); if(!z)return world();
  const raw=m.slice(0,3), d=dot(raw,z), x=norm(raw.map((v,i)=>v-d*z[i]));
  if(!x)return world();
  const y=cross(z,x); return [x,y,z];
}
const same=(a,b)=>a.every((v,i)=>dot(v,b[i])>1-1e-8);
export function movementBasis(mode, matrices) {
  const w=world(); if(mode==='world'||!matrices.length)return {local:false,axes:w};
  const axes=basis(matrices[0]);
  if(mode!=='local'&&(same(axes,w)||matrices.some(m=>!same(axes,basis(m)))))return {local:false,axes:w};
  return {local:true,axes};
}
export function displacement(axes, delta) {return [0,1,2].map(i=>axes.reduce((s,a,j)=>s+a[i]*delta[j],0));}
