// Signed intersections along an inward surface-normal ray, measured from the
// picked point (not the epsilon-offset origin). Negative dot = entering;
// positive dot = leaving. Merge triangle-edge duplicates, but never jump
// across a void to a later wall when the immediate crossing is ambiguous.
export function localThickness(hits,tolerance=1e-5){
  const groups=[];
  for(const hit of hits.filter(h=>Number.isFinite(h.distance)&&Number.isFinite(h.dot)&&h.distance>=-tolerance&&Math.abs(h.dot)>1e-5).sort((a,b)=>a.distance-b.distance)){
    let group=groups.at(-1);
    if(!group||Math.abs(hit.distance-group.distance)>tolerance){
      group={distance:hit.distance,enter:false,exit:false};groups.push(group);
    }
    if(hit.dot<0)group.enter=true;else group.exit=true;
  }
  const start=groups[0];
  if(!start||Math.abs(start.distance)>tolerance||!start.enter||start.exit)return null;
  const end=groups[1];
  if(!end||end.distance<=tolerance||end.enter||!end.exit)return null;
  return end.distance;
}
export function formatThickness(mm){
  if(!Number.isFinite(mm)||mm<=0)return '';
  return mm.toFixed(mm<0.001?6:mm<0.01?4:3).replace(/\.?0+$/,'')+' mm';
}
