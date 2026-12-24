// Tekton's interactive texture tool. The original remains untouched until Apply.
import * as THREE from 'three';
import {nodeToMesh, meshNode, meshToGeo, indexedGeo} from '../core/meshops.js';
import {looksRound, textureMesh, textureSurfaceSelector, validateTexture} from '../core/texture.js';
import {findTextureRepeat} from '../core/texture-repeat.js';
import {toast} from '../ui/dom.js';

const KEY='tekton.texture.settings.v1';
export class TextureTool {
  constructor(ed,node) {
    this.ed=ed;this.node=node;this.source=ed.meshes.get(node.id);this.matrix=[...node.matrix];
    if(!this.source)throw Error('Select a visible solid.');
    this.M=nodeToMesh(node);if(this.M.t.length/3>700000)throw Error('Mesh too dense for Texture. Reduce its triangle count first.');
    validateTexture(this.M,{checkIntersections:false});
    this.selectPatch=textureSurfaceSelector(this.M);
    this.mask=new Uint8Array(this.M.t.length/3);
    this.state={kind:'knurl',size:3,depth:.6,rotation:0,faces:'selected',raised:true,wrap:looksRound(this.M,node.matrix)?'round':'flat'};
    try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved)Object.assign(this.state,saved);}catch{}
    this.pickMesh=new THREE.Mesh(indexedGeo(this.M),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    this.picture=null;this.pictureName='';this.error='';this.result=null;this.helper=null;this.previewed=false;this.repeatSearch=null;this.repeatHint=null;
  }
  valid(){return this.ed.node(this.node.id)===this.node&&!this.node.locked&&this.ed.meshes.get(this.node.id)===this.source&&this.matrix.every((x,i)=>x===this.node.matrix[i]);}
  emit(){this.ed.viewport.requestRender();this.ed.emit('tool');}
  clearHelper(){if(this.helper){this.ed.viewport.helpers.remove(this.helper);this.helper.geometry.dispose();this.helper.material.dispose();this.helper=null;}if(this.previewed){this.source.visible=this.wasVisible;this.previewed=false;}}
  show(g,mat){this.helper=new THREE.Mesh(g,mat);this.helper.raycast=()=>{};this.ed.viewport.helpers.add(this.helper);}
  invalidate(){this.cancelRepeatSearch();this.repeatHint=null;this.clearHelper();this.result=null;this.error='';this.drawSelection();this.emit();}
  drawSelection(){
    if(this.state.faces!=='selected'||!this.mask.some(Boolean))return;
    const pos=[];
    for(let i=0;i<this.mask.length;i++)if(this.mask[i])for(let j=0;j<3;j++){const v=this.M.t[i*3+j]*3;pos.push(this.M.v[v],this.M.v[v+1],this.M.v[v+2]);}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    this.show(g,new THREE.MeshBasicMaterial({color:0x35d8ff,transparent:true,opacity:.40,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  }
  click(e){
    if(this.ed.busy||this.previewed||this.state.faces!=='selected'||!this.valid())return;
    const hit=this.ed.pickNode(e);if(hit?.node!==this.node)return;
    const ray=new THREE.Raycaster(hit.point.clone().addScaledVector(hit.normal,.015),hit.normal.clone().negate(),0,.035);
    const h=ray.intersectObject(this.pickMesh)[0];if(!h)return;
    const patch=this.selectPatch(h.faceIndex),value=this.mask[h.faceIndex]?0:1;
    for(let i=0;i<this.mask.length;i++)if(patch[i])this.mask[i]=value;
    this.invalidate();
  }
  clearSelection(){this.mask.fill(0);this.invalidate();}
  cancelRepeatSearch(){if(this.repeatSearch){this.repeatSearch.cancelled=true;this.repeatSearch=null;}}
  async findRepeat(){
    if(!this.valid()||this.ed.busy||this.repeatSearch)return;
    const token={cancelled:false,size:null,trials:0};
    this.repeatSearch=token;this.repeatHint=null;this.emit();
    const state={...this.state,selectedMask:this.mask.slice(),picture:this.picture};
    const cancelled=()=>token.cancelled||this.repeatSearch!==token||!this.valid();
    try{
      const result=await findTextureRepeat(state.size,size=>{
        try{validateTexture(textureMesh(this.M,this.matrix,{...state,size}).mesh);return true;}
        catch{return false;}
      },{cancelled,onTrial:(size,trials)=>{token.size=size;token.trials=trials;this.emit();}});
      if(!cancelled()){this.repeatHint=result;this.repeatSearch=null;this.emit();}
    }catch(err){
      if(!cancelled()){this.repeatSearch=null;this.repeatHint={size:null,trials:token.trials};this.emit();}
    }
  }
  useRepeat(){
    if(this.repeatHint?.size==null||!this.valid())return;
    this.state.size=this.repeatHint.size;this.invalidate();this.preview();
  }
  preview(){
    if(!this.valid()||this.ed.busy||this.repeatSearch)return;
    this.clearHelper();this.result=null;this.error='';
    try{
      const r=textureMesh(this.M,this.matrix,{...this.state,selectedMask:this.mask,picture:this.picture});
      validateTexture(r.mesh);
      const g=meshToGeo(r.mesh);g.computeVertexNormals();
      this.show(g,new THREE.MeshStandardMaterial({color:g.attributes.color?0xffffff:this.node.color||'#90a4ae',vertexColors:!!g.attributes.color,roughness:.85,side:THREE.DoubleSide}));
      this.wasVisible=this.source.visible;this.source.visible=false;this.previewed=true;this.result=r;
    }catch(err){this.error=err.message||String(err);this.drawSelection();}
    this.emit();
  }
  apply(){
    if(!this.result||!this.valid()||this.repeatSearch)return;
    const fresh=meshNode(this.result.mesh,this.node,{keepId:true,name:this.node.name,smooth:false});
    try{localStorage.setItem(KEY,JSON.stringify(this.state));}catch{}
    this.ed.setTool('select');this.ed.replaceNodes([this.node.id],[fresh]);toast('Texture applied — real printable geometry.');
  }
  dispose(){this.cancelRepeatSearch();this.clearHelper();this.pickMesh.geometry.dispose();this.pickMesh.material.dispose();this.ed.viewport.requestRender();}
}
