// UI-only axis resolution. The solid kernel still receives its original options.
export function intelligentAxis(size, normal) {
  const axes=['x','y','z'];
  if(!normal || size.some(v=>!Number.isFinite(v)||v<=0)) throw Error('Choose X, Y or Z manually.');
  const min=Math.min(...size);
  const ranked=axes.map((axis,i)=>({axis,score:Math.abs(normal[i])*Math.sqrt(min/size[i]),alignment:Math.abs(normal[i])})).sort((a,b)=>b.score-a.score);
  if(ranked[0].alignment<0.5 || ranked[0].score<ranked[1].score*1.2 || ranked[0].score===0) throw Error('Projection direction is ambiguous. Choose X, Y or Z manually.');
  return ranked[0].axis;
}
export function intelligentConform(run, options){
  const preserve=options.mode==='raised' && options.preserveGeometry===true;
  try{return {result:run({...options,preserveGeometry:preserve}),preserve};}
  catch(e){
    if(options.mode!=='raised'||options.preserveGeometry!=null||! /Artwork must have a usable extruded outline|Artwork must be a straight, flat extrusion/.test(e.message)) throw e;
    return {result:run({...options,preserveGeometry:true}),preserve:true};
  }
}
