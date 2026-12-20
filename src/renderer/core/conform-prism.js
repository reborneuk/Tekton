// Positive-Z oriented triangle, extended down to a common base.
export function prismTriangles(a,b,c,z) {
  const A=[a[0],a[1],z], B=[b[0],b[1],z], C=[c[0],c[1],z];
  return [a,b,c,A,C,B,A,B,b,A,b,a,B,C,c,B,c,b,C,A,a,C,a,c].flat();
}
export function projectedArea(a,b,c){return ((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))/2;}

// Compare artwork and target centres along the original projection axis.
// A proper 180-degree rotation reverses the axis without reflecting geometry.
export function projectionSign(sourceMin,sourceMax,targetMin,targetMax,reverse=false){
  const sign=sourceMin+sourceMax < targetMin+targetMax ? -1 : 1;
  return reverse ? -sign : sign;
}
