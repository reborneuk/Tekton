// Convex corner cutter profile in coordinates measured inward from both faces.
export function cornerProfile(radius, steps=16) {
  if (!(radius>0)) throw Error('Radius must be positive');
  const e=radius*0.02;
  return [[-e,-e],[radius,-e],...Array.from({length:steps+1},(_,i)=>{const a=i*Math.PI/2/steps;return [radius*(1-Math.sin(a)),radius*(1-Math.cos(a))];}),[-e,radius]];
}

// beta is the angle between outward face normals (pi minus the interior angle).
// Coordinates use the first inward normal and the perpendicular towards the second.
export function angledCornerProfile(radius, beta, steps=16) {
  if (!(radius>0) || !Number.isFinite(beta) || beta<=1e-6 || beta>=Math.PI-1e-6) throw Error('Invalid fillet radius or face angle.');
  if (Math.abs(beta-Math.PI/2)<1e-10) return cornerProfile(radius,steps);
  const c=Math.cos(beta), s=Math.sin(beta), d=radius*Math.tan(beta/2), e=radius*0.02;
  const arc=Array.from({length:steps+1},(_,i)=>{
    const a=beta*(1-i/steps);
    return [radius*(1-Math.cos(a)),d-radius*Math.sin(a)];
  });
  const first=arc[0];
  return [[-e,-e*Math.tan(beta/2)],[first[0]-e*c,first[1]-e*s],...arc,[-e,d]];
}
