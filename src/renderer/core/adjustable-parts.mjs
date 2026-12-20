// Adjustable parts are immutable definitions on a bundle, referencing direct
// child slots. Changing an offset produces new children/matrices and metadata,
// so document clones, history snapshots and library instances stay independent.
const AXES = { X:[1,0,0], '+X':[1,0,0], '-X':[-1,0,0],
  Y:[0,1,0], '+Y':[0,1,0], '-Y':[0,-1,0], Z:[0,0,1], '+Z':[0,0,1], '-Z':[0,0,-1] };
export function adjustmentAxis(value) { return AXES[String(value).toUpperCase()]?.slice(); }
export function adjustmentInfo(node, index) {
  if (node?.type !== 'group' || node.mode !== 'bundle' || node.params?.mesh) return null;
  const a = node.adjustments?.[index];
  if (!a || typeof a.label !== 'string' || !Array.isArray(a.axis) || a.axis.length!==3 ||
      !a.axis.every(Number.isFinite) || Math.abs(Math.hypot(...a.axis)-1)>1e-6 ||
      ![a.min,a.max,a.value].every(Number.isFinite) || a.min>a.value || a.value>a.max ||
      !Array.isArray(a.targets) || !a.targets.length ||
      new Set(a.targets.map(t=>t.index)).size!==a.targets.length ||
      !a.targets.every(t=>Number.isInteger(t.index) && node.children[t.index]?.name===t.name &&
        !node.children[t.index].hole && node.children[t.index].matrix?.length===16)) return null;
  const [x,y,z]=a.axis,m=node.matrix;
  const scale=Math.hypot(m[0]*x+m[4]*y+m[8]*z,m[1]*x+m[5]*y+m[9]*z,m[2]*x+m[6]*y+m[10]*z);
  if(!Number.isFinite(scale)||scale<1e-9)return null;
  return {label:a.label,min:a.min*scale,max:a.max*scale,value:a.value*scale,scale};
}
export function adjustmentPatch(node,index,requestedMm) {
  const info=adjustmentInfo(node,index);
  if(!info||node.locked||!Number.isFinite(requestedMm))return null;
  const a=node.adjustments[index],value=Math.min(a.max,Math.max(a.min,requestedMm/info.scale));
  const delta=value-a.value;
  if(Math.abs(delta)<1e-9)return null;
  const targets=new Set(a.targets.map(t=>t.index));
  const children=node.children.map((child,i)=>{
    if(!targets.has(i))return child;
    const matrix=child.matrix.slice();
    for(let k=0;k<3;k++)matrix[12+k]+=a.axis[k]*delta;
    return {...child,matrix};
  });
  const adjustments=node.adjustments.map((def,i)=>i===index?{...def,value}:def);
  return {children,adjustments};
}
// Group editing can change the shoulder or reorder/delete target parts; never
// silently retain a stale datum after manual construction edits.
export function discardAdjustmentsAfterEdit(group) {
  if(group.adjustments?.length)delete group.adjustments;
}
