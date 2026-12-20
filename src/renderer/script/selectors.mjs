// World-axis feature edge selectors; exclude triangulation edges upstream.
export function selectEdges(edges,min,max,selector){
 const tol=Math.max(1e-5,Math.hypot(...max.map((v,i)=>v-min[i]))*1e-6);
 return edges.filter(({a,b})=>selector==='all'||(selector==='top'&&Math.abs(a[2]-max[2])<=tol&&Math.abs(b[2]-max[2])<=tol)||(selector==='bottom'&&Math.abs(a[2]-min[2])<=tol&&Math.abs(b[2]-min[2])<=tol)||(selector==='vertical'&&Math.hypot(a[0]-b[0],a[1]-b[1])<=tol&&Math.abs(a[2]-b[2])>tol));
}
