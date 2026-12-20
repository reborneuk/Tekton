// Feature edges, independent of rendering and mesh mutation.
export function featureEdges(vertices, indices, angle = 25) {
  let lo=[Infinity,Infinity,Infinity], hi=[-Infinity,-Infinity,-Infinity];
  for(const p of vertices) for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],p[k]);hi[k]=Math.max(hi[k],p[k]);}
  const tol=Math.max(1e-9,Math.hypot(...hi.map((v,k)=>v-lo[k]))*1e-6);
  const weld=new Map(), points=[], ids=vertices.map(p=>{const key=p.map(v=>Math.round(v/tol)).join(',');if(!weld.has(key)){weld.set(key,points.length);points.push(p);}return weld.get(key);});
  const edges=new Map(), limit=Math.cos(angle*Math.PI/180);
  for(let i=0;i<indices.length;i+=3){
    const t=indices.slice(i,i+3).map(j=>ids[j]); if(new Set(t).size!==3)continue;
    const [a,b,c]=t.map(j=>points[j]), u=b.map((v,k)=>v-a[k]),v=c.map((x,k)=>x-a[k]);
    const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]], l=Math.hypot(...n);if(!l)continue;
    for(let k=0;k<3;k++){const pair=[t[k],t[(k+1)%3]].sort((a,b)=>a-b),key=pair.join(':');if(!edges.has(key))edges.set(key,{key,a:points[pair[0]],b:points[pair[1]],normals:[]});edges.get(key).normals.push(n.map(x=>x/l));}
  }
  return [...edges.values()].filter(e=>e.normals.length===2 && e.normals[0].reduce((s,x,k)=>s+x*e.normals[1][k],0)<limit);
}

// Traverse only unbranched feature edges whose tangent remains continuous.
export function edgeChains(edges, angle = 30) {
  const incident=new Map(), result=new Map(), limit=Math.cos(angle*Math.PI/180);
  const ends=e=>e.key.split(':');
  for(const e of edges) for(const id of ends(e)){if(!incident.has(id))incident.set(id,[]);incident.get(id).push(e);}
  const direction=(e,id)=>{const [a,b]=ends(e), p=id===a?e.a:e.b,q=id===a?e.b:e.a;const d=q.map((x,k)=>x-p[k]),l=Math.hypot(...d);return d.map(x=>x/l);};
  for(const seed of edges){if(result.has(seed))continue;const chain=[], queue=[seed];result.set(seed,chain);
    for(let i=0;i<queue.length;i++){const e=queue[i];chain.push(e);for(const id of ends(e)){const list=incident.get(id);if(list.length!==2)continue;const next=list[0]===e?list[1]:list[0];if(result.has(next))continue;const a=direction(e,id),b=direction(next,id);if(a.reduce((s,x,k)=>s-x*b[k],0)>=limit-1e-12){result.set(next,chain);queue.push(next);}}}
  }return result;
}
