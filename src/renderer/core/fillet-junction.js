// A shared miter plane bisects the two outgoing edge directions.
// Return axial displacement for a profile point relative to the endpoint.
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
export function junctionShift(outgoing, neighbour, offset) {
  const cosine=dot(outgoing,neighbour);
  // Leave gently curved chains and near-reversals on the original cutter path.
  if(cosine < -Math.cos(25*Math.PI/180) || cosine > Math.cos(15*Math.PI/180)) return null;
  const plane=outgoing.map((x,i)=>x-neighbour[i]);
  return -dot(plane,offset)/dot(plane,outgoing);
}

// The extrusion starts one extension before the true endpoint. At a matched
// junction both caps must terminate on the same plane, not overlap across it.
export function junctionDepth(end, length, extension, shift) {
  return extension + (end === 0 ? shift : length - shift);
}
