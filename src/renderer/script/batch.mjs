// One parser scope and one geometry build per file. Never concatenate scripts.
export const isScriptFile = file => /\.(tks|txt)$/i.test(file.name);
const message = error => error?.message || String(error);

export async function prepareScriptBatch(files, {parse, count, maxBytes, progress = ()=>{}, active = ()=>true}) {
  const ready = [], errors = [];
  for (let i=0;i<files.length;i++) {
    if (!active()) return null;
    const file = files[i];
    progress(i+1,files.length,file.name);
    try {
      if (!isScriptFile(file)) throw Error('Not a script file.');
      if (file.size > maxBytes) throw Error('Script file is too large.');
      const specs = parse(await file.text());
      if (!active()) return null;
      if (!specs.length) throw Error('Script contains no objects.');
      ready.push({name:file.name,specs,count:count(specs)});
    } catch (error) { errors.push(file.name+': '+message(error)); }
  }
  return active() ? {ready,errors,count:ready.reduce((sum,item)=>sum+item.count,0)} : null;
}

export async function buildScriptBatch(prepared, {build, bounds, progress=()=>{}, active=()=>true, pause=()=>Promise.resolve()}) {
  const items=[], errors=[...prepared.errors];
  for (let i=0;i<prepared.ready.length;i++) {
    if (!active()) return null;
    const item=prepared.ready[i];
    progress(i+1,prepared.ready.length,item.name);
    await pause();
    if (!active()) return null;
    try {
      const nodes=build(item.specs);
      const box=bounds(nodes);
      if (!box || ![box.min.x,box.min.y,box.min.z,box.max.x,box.max.y,box.max.z].every(Number.isFinite) ||
          box.max.x<box.min.x || box.max.y<box.min.y || box.max.z<box.min.z) throw Error('Generated objects have invalid bounds.');
      items.push({name:item.name,nodes,box});
    } catch (error) { errors.push(item.name+': '+message(error)); }
  }
  return active() ? {items,errors} : null;
}

// Lay out each script as one footprint, not each root individually. Only XY
// translations are applied, leaving internal offsets and authored Z intact.
export function arrangeScriptBatch(items, occupied, gap=5) {
  if (!items.length) return [];
  const widths=items.map(({box})=>box.max.x-box.min.x);
  const heights=items.map(({box})=>box.max.y-box.min.y);
  const rowWidth=Math.max(...widths,Math.sqrt(widths.reduce((sum,w,i)=>sum+(w+gap)*(heights[i]+gap),0))*1.35);
  let x=0,y=0,rowHeight=0,spanX=0,spanY=0;
  const placements=items.map((item,i)=>{
    if(x>0 && x+widths[i]>rowWidth){x=0;y+=rowHeight+gap;rowHeight=0;}
    const p={x,y};
    spanX=Math.max(spanX,x+widths[i]);spanY=Math.max(spanY,y+heights[i]);
    x+=widths[i]+gap;rowHeight=Math.max(rowHeight,heights[i]);
    return p;
  });
  const occupiedValid=occupied && Number.isFinite(occupied.max.x) && Number.isFinite(occupied.min.y) && Number.isFinite(occupied.max.y);
  const ox=occupiedValid ? occupied.max.x+gap : -spanX/2;
  const oy=occupiedValid ? (occupied.min.y+occupied.max.y-spanY)/2 : -spanY/2;
  return items.flatMap(({nodes,box},i)=>nodes.map(node=>{
    node.matrix[12]+=ox+placements[i].x-box.min.x;
    node.matrix[13]+=oy+placements[i].y-box.min.y;
    return node;
  }));
}
