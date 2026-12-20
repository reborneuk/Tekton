import * as THREE from 'three';
import { mat4, ownColors } from './doc.js';
import { solidBoolean, inspectSolid } from './solid.js';
import { meshNode, soupToMesh } from './meshops.js';
// Transfer the actual subtractive cutters, not the merged group mesh.
export function transferComponentFillets(group,kids,getGeometry){
  let count=0;const cutters=[];
  if(group.mode!=='union'||!group.params?.filletCutters?.length)return {kids,count};
  try{
    for(const p of group.params.filletCutters){const g=new THREE.BufferGeometry();cutters.push(g);g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.applyMatrix4(mat4(group.matrix));}
    kids=kids.map(k=>{
      if(k.hole||k.type==='group')return k;
      let source,result;
      try{
        source=getGeometry(k).clone().applyMatrix4(mat4(k.matrix));
        const before=inspectSolid(source);if(!before.closed)return k;
        result=solidBoolean([source],cutters,'union');if(!result)return k;
        const after=inspectSolid(result);
        if(!after.closed||after.parts!==before.parts||after.volume<=0||after.volume>=before.volume-1e-8)return k;
        const fresh=meshNode(soupToMesh(result.attributes.position.array,ownColors(k)?result.attributes.color?.array:null),k,{keepId:true});
        fresh.locked=k.locked;fresh.hidden=k.hidden;count++;return fresh;
      }catch(e){console.warn('Component fillet transfer failed',e);return k;}
      finally{source?.dispose();result?.dispose();}
    });
    return {kids,count};
  }finally{cutters.forEach(g=>g.dispose());}
}
