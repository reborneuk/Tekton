// Extract a single upright, closed, constant-section prism from baked triangles.
export function extractOutline(vertices) {
 const fail=()=>{throw Error('Craft requires one closed, upright extrusion with a single outline and constant cross-section.');};
 if(vertices.length<12||vertices.length%3||vertices.some(p=>p.some(v=>!Number.isFinite(v))))fail();
 let lo=Infinity,hi=-Infinity;for(const p of vertices){lo=Math.min(lo,p[2]);hi=Math.max(hi,p[2]);}const h=hi-lo;
 const eps=1e-4;if(h<=eps)fail();
 const key=p=>p.map(v=>Math.round(v/eps)).join(',');
 const edges=new Map(),caps=[new Map(),new Map()];
 const put=(map,a,b)=>{const ka=key(a),kb=key(b);if(ka===kb)return;const k=[ka,kb].sort().join('|');const e=map.get(k)||{a,b,n:0};e.n++;map.set(k,e);};
 for(let i=0;i<vertices.length;i+=3){const t=vertices.slice(i,i+3);if(new Set(t.map(key)).size!==3)continue;
  const level=t.every(p=>Math.abs(p[2]-lo)<eps)?0:t.every(p=>Math.abs(p[2]-hi)<eps)?1:-1;
  for(let j=0;j<3;j++){put(edges,t[j],t[(j+1)%3]);if(level>=0)put(caps[level],t[j].slice(0,2),t[(j+1)%3].slice(0,2));}
  if(level<0){const xy=new Set(t.map(p=>key(p.slice(0,2))));if(xy.size>2||t.some(p=>Math.abs(p[2]-lo)>=eps&&Math.abs(p[2]-hi)>=eps))fail();}
 }
 if([...edges.values()].some(e=>e.n!==2))fail();
 const boundary=m=>[...m.values()].filter(e=>e.n===1);
 const a=boundary(caps[0]),b=boundary(caps[1]);const ek=e=>[key(e.a),key(e.b)].sort().join('|');
 const bs=new Set(b.map(ek));if(a.length!==b.length||a.some(e=>!bs.has(ek(e))))fail();
 const adj=new Map();for(const e of a)for(const [p,q] of [[e.a,e.b],[e.b,e.a]]){const k=key(p);if(!adj.has(k))adj.set(k,[]);adj.get(k).push(q);}
 if(!a.length||[...adj.values()].some(v=>v.length!==2))fail();
 const start=a[0].a;let p=start,prev=null;const poly=[];do{poly.push(p);const next=adj.get(key(p)).find(q=>key(q)!==prev);prev=key(p);p=next;if(poly.length>a.length)fail();}while(key(p)!==key(start));if(poly.length!==a.length)fail();
 let changed=true;while(changed&&poly.length>3){changed=false;for(let i=0;i<poly.length;i++){const a=poly[(i+poly.length-1)%poly.length],b=poly[i],c=poly[(i+1)%poly.length];if(Math.abs((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))<eps*Math.hypot(c[0]-a[0],c[1]-a[1])){poly.splice(i,1);changed=true;break;}}}
 if(poly.length>15)throw Error('This outline has more than 15 corners. Simplify the outline before sending to Craft.');
 const signed=poly.reduce((n,p,i)=>n+p[0]*poly[(i+1)%poly.length][1]-p[1]*poly[(i+1)%poly.length][0],0);if(Math.abs(signed)<eps)fail();if(signed<0)poly.reverse();
 const x=Math.min(...poly.map(p=>p[0])),y=Math.min(...poly.map(p=>p[1]));return {outline:poly.map(p=>[p[0]-x,p[1]-y]),height:h,width:Math.max(...poly.map(p=>p[0]))-x,depth:Math.max(...poly.map(p=>p[1]))-y};
}
