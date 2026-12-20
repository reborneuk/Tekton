const sub=(a,b)=>a.map((x,i)=>x-b[i]), dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0), cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]], unit=a=>{const l=Math.hypot(...a);if(l<1e-12)throw Error('Degenerate surface');return a.map(x=>x/l);};
const key=(a,b)=>a<b?`${a}:${b}`:`${b}:${a}`;
export function plateRegion(M,point,normal,angle){
 const v=Array.from({length:M.v.length/3},(_,i)=>Array.from(M.v.slice(i*3,i*3+3))), f=Array.from({length:M.t.length/3},(_,i)=>Array.from(M.t.slice(i*3,i*3+3)));if(f.length>50000)throw Error('Plate supports up to 50,000 triangles.');
 const n=f.map(([a,b,c])=>unit(cross(sub(v[b],v[a]),sub(v[c],v[a])))), edges=new Map();let seed=-1,best=Infinity;
 f.forEach((ids,i)=>{for(let k=0;k<3;k++){const e=key(ids[k],ids[(k+1)%3]);if(!edges.has(e))edges.set(e,[]);edges.get(e).push(i);}if(dot(n[i],normal)<.9)return;const [a,b,c]=ids.map(j=>v[j]),u=sub(b,a),w=sub(c,a),p=sub(point,a),uu=dot(u,u),ww=dot(w,w),uw=dot(u,w),den=uu*ww-uw*uw;const s=(ww*dot(p,u)-uw*dot(p,w))/den,t=(uu*dot(p,w)-uw*dot(p,u))/den;if(s<-.0001||t<-.0001||s+t>1.0001)return;const d=Math.abs(dot(p,n[i]));if(d<best){best=d;seed=i;}});
 if(seed<0||best>.01)throw Error('Click a surface on the selected object.');const selected=new Set([seed]),queue=[seed],limit=Math.cos(angle*Math.PI/180);for(let q=0;q<queue.length;q++){const i=queue[q],ids=f[i];for(let k=0;k<3;k++){const e=edges.get(key(ids[k],ids[(k+1)%3]));if(e.length!==2)continue;for(const j of e)if(!selected.has(j)&&dot(n[i],n[j])>=limit-1e-9&&dot(n[seed],n[j])>=limit-1e-9){selected.add(j);queue.push(j);}}}// Repair pinched boundary vertices by trimming the smallest selected fan.
 // Keep the seed and never remove the seed; reject unresolved topology.
 const incident=v.map(()=>[]);f.forEach((face,i)=>face.forEach(x=>incident[x].push(i)));
 for(let pass=0;pass<12;pass++){
  const degree=new Map();for(const es of edges.values()){if(es.length!==2||selected.has(es[0])===selected.has(es[1]))continue;const i=selected.has(es[0])?es[0]:es[1],j=i===es[0]?es[1]:es[0];for(const x of f[i])if(f[j].includes(x))degree.set(x,(degree.get(x)||0)+1);}
  const bad=[...degree].filter(([,d])=>d>2);if(!bad.length)break;let changed=false;
  for(const [x] of bad){const remaining=new Set(incident[x].filter(i=>selected.has(i))),fans=[];while(remaining.size){const start=remaining.values().next().value,fan=[start];remaining.delete(start);for(let k=0;k<fan.length;k++)for(const y of f[fan[k]])if(y!==x)for(const j of edges.get(key(x,y))||[])if(remaining.delete(j))fan.push(j);fans.push(fan);}fans.sort((a,b)=>a.length-b.length);if(fans.length>1&&fans[0].length<=8){if(!fans[0].includes(seed)){for(const i of fans[0])selected.delete(i);changed=true;}}}
  if(!changed)break;
 }
 const clean=[...selected];return {v,faces:clean.map(i=>f[i]),normals:clean.map(i=>n[i]),offsetNormal:n[seed]};
}
export function buildPlate(region,thickness,direction){
 if(!Number.isFinite(thickness)||thickness<=0)throw Error('Enter a positive thickness.');const {v,faces,normals}=region, ids=[...new Set(faces.flat())], map=new Map(ids.map((x,i)=>[x,i])), p=ids.map(i=>v[i]), count=p.length, sums=p.map(()=>[0,0,0]), edges=new Map();
 faces.forEach((face,i)=>{const f=face.map(x=>map.get(x));for(let k=0;k<3;k++){const a=f[k],b=f[(k+1)%3],c=f[(k+2)%3],angle=Math.acos(Math.max(-1,Math.min(1,dot(unit(sub(p[b],p[a])),unit(sub(p[c],p[a]))))));sums[a]=sums[a].map((x,j)=>x+normals[i][j]*angle);const e=key(a,b);if(!edges.has(e))edges.set(e,[]);edges.get(e).push([a,b]);}});
 const boundary=[...edges.values()].filter(e=>e.length===1).map(e=>e[0]);if(!boundary.length)throw Error('Selection covers a closed surface; reduce sensitivity.');if([...edges.values()].some(e=>e.length>2||e.length===2&&e[0][0]===e[1][0]))throw Error('Non-manifold selection.');const degree=new Map();for(const [a,b] of boundary)for(const x of [a,b])degree.set(x,(degree.get(x)||0)+1);if([...degree.values()].some(x=>x!==2))throw Error('Selection has a branching boundary.');
 const sign=direction==='in'? -1:1, offset=p.map((a,i)=>{const n=region.offsetNormal||unit(sums[i]);return a.map((x,j)=>x+sign*thickness*n[j]);}), all=[...p,...offset], t=[];const add=(a,b,c)=>{if(sign>0)t.push(a,c,b);else t.push(a,b,c);};
 faces.forEach((face,i)=>{const [a,b,c]=face.map(x=>map.get(x));if(dot(unit(cross(sub(offset[b],offset[a]),sub(offset[c],offset[a]))),normals[i])<=0)throw Error('Thickness folds the surface.');add(a,b,c);add(a+count,c+count,b+count);});for(const [a,b] of boundary){add(b,a,a+count);add(b,a+count,b+count);}return {v:Float32Array.from(all.flat()),t:Uint32Array.from(t)};
}
