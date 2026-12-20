// Extract the boundary of a horizontal planar cap, including concave corners.
export function area(p){return p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;}
export function capLoops(positions,z,tol=0.0001){
 const pts=new Map(),edges=new Map();
 const key=p=>{const k=p.map(v=>Math.round(v/tol)).join(':');if(!pts.has(k))pts.set(k,p);return k;};
 for(let i=0;i<positions.length;i+=9){const t=[0,3,6].map(j=>[positions[i+j],positions[i+j+1],positions[i+j+2]]);if(t.some(p=>Math.abs(p[2]-z)>tol))continue;const p=t.map(v=>v.slice(0,2));if(area(p)<=tol*tol)continue;const ids=p.map(key);if(new Set(ids).size!==3)continue;for(let j=0;j<3;j++){const a=ids[j],b=ids[(j+1)%3],k=[a,b].sort().join('|');if(edges.has(k))edges.delete(k);else edges.set(k,[a,b]);}}
 const next=new Map(),incoming=new Set();for(const [a,b] of edges.values()){if(next.has(a)||incoming.has(b))throw Error('Ambiguous rim boundary.');next.set(a,b);incoming.add(b);}
 const loops=[];while(next.size){const start=next.keys().next().value;let a=start;const p=[];do{p.push(pts.get(a));const b=next.get(a);if(b===undefined)throw Error('Open rim boundary.');next.delete(a);a=b;}while(a!==start);if(p.length>=3)loops.push(p);}
 return loops;
}
export function nearestLoop(loops,x,y){let best=null,d=Infinity;for(const p of loops)for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],u=b[0]-a[0],v=b[1]-a[1],l=u*u+v*v;if(!l)continue;const t=Math.max(0,Math.min(1,((x-a[0])*u+(y-a[1])*v)/l));const q=Math.hypot(x-a[0]-t*u,y-a[1]-t*v);if(q<d){d=q;best=p;}}return {loop:best,distance:d};}

// Intersect oriented triangles with a horizontal plane. Half-open edge rule
// avoids double counting vertices on the plane; direction keeps solid on left.
export function sectionLoops(positions,z,tol=0.0001){
 const pts=new Map(),edges=new Map(),bins=new Map();
 function key(p){const x=Math.floor(p[0]/tol),y=Math.floor(p[1]/tol);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const k of bins.get(`${x+a}:${y+b}`)||[]){const q=pts.get(k);if(Math.hypot(q[0]-p[0],q[1]-p[1])<=tol)return k;}const k=pts.size;pts.set(k,p);const bin=`${x}:${y}`;if(!bins.has(bin))bins.set(bin,[]);bins.get(bin).push(k);return k;}
 for(let i=0;i<positions.length;i+=9){const t=[0,3,6].map(j=>[positions[i+j],positions[i+j+1],positions[i+j+2]]);const hits=[];for(let j=0;j<3;j++){const a=t[j],b=t[(j+1)%3];if((a[2]>z)===(b[2]>z))continue;const f=(z-a[2])/(b[2]-a[2]);hits.push([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])]);}if(hits.length!==2)continue;
 const [a,b,c]=t,u=b.map((v,j)=>v-a[j]),v=c.map((v,j)=>v-a[j]);const nx=u[1]*v[2]-u[2]*v[1],ny=u[2]*v[0]-u[0]*v[2];if((hits[1][0]-hits[0][0])*(-ny)+(hits[1][1]-hits[0][1])*nx<0)hits.reverse();const s=key(hits[0]),e=key(hits[1]);if(s===e)continue;const k=`${s}:${e}`,rev=`${e}:${s}`;if(edges.has(rev))edges.delete(rev);else edges.set(k,[s,e]);}
 const next=new Map(),incoming=new Set();for(const [a,b] of edges.values()){if(next.has(a)||incoming.has(b))throw Error('Ambiguous cross-section; click a little higher or lower.');next.set(a,b);incoming.add(b);}
 const loops=[];while(next.size){const start=next.keys().next().value;let a=start;const p=[];do{p.push(pts.get(a));const b=next.get(a);if(b===undefined)throw Error('Open cross-section; a closed solid is required.');next.delete(a);a=b;}while(a!==start);if(p.length>=3&&Math.abs(area(p))>tol*tol)loops.push(p);}return loops;
}
export function sectionProfile(positions,point){const {loop,distance}=nearestLoop(sectionLoops(positions,point.z),point.x,point.y);if(!loop||distance>0.01)throw Error('Click an inside or outside wall at the desired height.');return {loop,z:point.z,external:area(loop)>0};}

// Signed offsets from the selected boundary, ordered outer then inner.
export function rimOffsets(external,thickness,clearance){return external?[clearance+thickness,clearance]:[-clearance,-clearance-thickness];}

export function solidOffset(external,clearance){return external?clearance:-clearance;}

// Right-handed section frame; preserve the original Z frame exactly.
export function rimFrame(axis){const z=axis==='X'?[1,0,0]:axis==='Y'?[0,1,0]:[0,0,1];const x=axis==='X'?[0,1,0]:axis==='Y'?[0,0,1]:[1,0,0];const y=axis==='X'?[0,0,1]:axis==='Y'?[1,0,0]:[0,1,0];return [x,y,z];}
export function orientedProfile(positions,point,axis='Auto',normal=null){
 const candidates=axis==='Auto'?['Z','X','Y']:[axis];let best=null,last;
 for(const a of candidates){const frame=rimFrame(a),dot=(p,v)=>p[0]*v[0]+p[1]*v[1]+p[2]*v[2],p=[point.x,point.y,point.z];const q=frame.map(v=>dot(p,v));
 if(normal&&Math.abs(dot([normal.x,normal.y,normal.z],frame[2]))>0.95)continue;
 const data=new Float64Array(positions.length);for(let i=0;i<data.length;i+=3){const v=[positions[i],positions[i+1],positions[i+2]];for(let j=0;j<3;j++)data[i+j]=dot(v,frame[j]);}
 try{const profile=sectionProfile(data,{x:q[0],y:q[1],z:q[2]});const score=profile.external?1:0;if(!best||score<best.score)best={...profile,frame,axis:a,score};if(score===0)break;}catch(e){last=e;}}
 if(!best)throw Error(last?.message||'Click a wall parallel to the extrusion direction.');return best;
}
