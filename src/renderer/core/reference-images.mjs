// Reference images are document annotations, never 3D model nodes.
export const REFERENCE_PLANES=['XY','XZ','YZ'];
const validImage=s=>typeof s==='string'&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/i.test(s);
const positive=n=>Number.isFinite(n)&&n>0&&n<=1e6;
export function normaliseReference(r){
  if(!r||typeof r.id!=='string'||!validImage(r.data)||!positive(r.width)||!positive(r.height))return null;
  const centre=Array.isArray(r.centre)&&r.centre.length===3&&r.centre.every(Number.isFinite)?[...r.centre]:[0,0,.03];
  return {id:r.id,name:String(r.name||'Reference image'),data:r.data,plane:REFERENCE_PLANES.includes(r.plane)?r.plane:'XY',
    width:r.width,height:r.height,centre,opacity:Number.isFinite(r.opacity)?Math.max(0,Math.min(1,r.opacity)):.5,
    hidden:!!r.hidden,locked:!!r.locked,keepAspect:r.keepAspect!==false};
}
export const cloneReferences=refs=>(refs||[]).map(r=>({...r,centre:[...r.centre]}));
export function restoreReferences(records,assets=[]){
  return (Array.isArray(records)?records:[]).map(r=>normaliseReference({...r,data:r?.data||assets[r?.asset]})).filter(Boolean);
}
// Intern the immutable image bytes once across the active document and all undo states.
export function referenceSerializer(){
  const assets=[],ids=new Map();
  return {assets,pack(list){
    return (list||[]).map(r=>{
      const {data,...rest}=r;
      if(!ids.has(data)){ids.set(data,assets.length);assets.push(data);}
      return {...rest,asset:ids.get(data)};
    });
  }};
}
export function referenceSize(r,axis,value){
  if(!positive(value))throw Error('Enter a positive dimension in millimetres.');
  const other=axis==='width'?'height':'width';
  const next={...r,[axis]:value};
  if(r.keepAspect)next[other]=r[other]*value/r[axis];
  if(!positive(next[other]))throw Error('Reference image is too large.');
  return next;
}
export function calibrateReference(r,a,b,distance){
  if(!positive(distance)||![a,b].every(p=>Array.isArray(p)&&p.length===2&&p.every(x=>Number.isFinite(x)&&x>=0&&x<=1)))throw Error('Choose two image points and enter a positive distance.');
  const old=Math.hypot((a[0]-b[0])*r.width,(a[1]-b[1])*r.height);
  if(old<1e-8)throw Error('Choose two different points.');
  const scale=distance/old,width=r.width*scale,height=r.height*scale;
  if(!positive(width)||!positive(height))throw Error('Calibrated image is too large.');
  return {...r,width,height};
}
export function changeReferencePlane(r,plane){
  if(!REFERENCE_PLANES.includes(plane))throw Error('Invalid reference plane.');
  if(r.plane===plane)return r;
  const centre=[...r.centre];
  // Place vertical references upright on the workplane, horizontal ones just above it.
  if(plane==='XY')centre[2]=.03;
  else {centre[2]=r.height/2;if(plane==='XZ')centre[1]=0;else centre[0]=0;}
  return {...r,plane,centre};
}
