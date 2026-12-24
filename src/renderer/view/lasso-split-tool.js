// Interactive 3D lasso. All chosen vertices and paths are world-space,
// independent of subsequent viewport rotations.
import * as THREE from 'three';
import {prepareLasso,lassoSurfaceSegment,splitLassoSmooth,autoLassoView} from '../core/lasso-split.js';
import {nodeToMesh,meshNode,meshToGeo} from '../core/meshops.js';
import {toast} from '../ui/dom.js';
export class LassoSplitTool{
  constructor(editor,node){
    this.ed=editor;this.node=node;this.mesh=editor.meshes.get(node.id);
    if(!this.mesh)throw Error('Select a visible solid.');
    this.matrix=[...node.matrix];this.geometry=this.mesh.geometry;
    this.prepared=prepareLasso(nodeToMesh(node),{continuous:true});
    this.anchors=[];this.guides=[];this.closedGuide=null;this.closedPath=null;this.result=null;this.helpers=[];
    this.autoRotate=false;this.sensitivity=1;this.smoothing=.7;this.keep='both';this.swapped=false;this.error='';
  }
  emit(){this.ed.emit('tool');this.ed.viewport.requestRender();}
  valid(){return this.ed.node(this.node.id)===this.node&&!this.node.locked&&this.ed.meshes.get(this.node.id)===this.mesh&&this.mesh.geometry===this.geometry&&this.matrix.every((x,i)=>x===this.node.matrix[i]);}
  addHelper(obj){obj.raycast=()=>{};this.ed.viewport.helpers.add(obj);this.helpers.push(obj);}
  clearHelpers(){
    for(const h of this.helpers){this.ed.viewport.helpers.remove(h);h.geometry.dispose();h.material.dispose();}
    this.helpers=[];
  }
  clearResult(){
    if(this.result){this.result.capGeo.dispose();this.result=null;}
    if(this.hidden){this.mesh.visible=this.wasVisible;this.hidden=false;}
  }
  draw(){
    this.clearHelpers();
    const points=this.guides.flatMap((g,i)=>i?g.slice(1):g);
    if(this.closedGuide)points.push(...this.closedGuide.slice(1));
    if(!this.result&&points.length>1){
      const g=new THREE.BufferGeometry().setFromPoints(points),line=new THREE.Line(g,new THREE.LineBasicMaterial({color:0x55e9ff,depthTest:false,transparent:true,opacity:.9}));
      line.renderOrder=90;this.addHelper(line);
    }
    if(!this.result&&this.anchors.length){
      if(this.anchors.length>1){
        const g=new THREE.BufferGeometry().setFromPoints(this.anchors.slice(1).map(a=>a.point));
        const dots=new THREE.Points(g,new THREE.PointsMaterial({color:0xffcf64,size:7,sizeAttenuation:false,depthTest:false}));dots.renderOrder=91;this.addHelper(dots);
      }
      const g=new THREE.BufferGeometry().setFromPoints([this.anchors[0].point]);
      const first=new THREE.Points(g,new THREE.PointsMaterial({color:0xff47c8,size:12,sizeAttenuation:false,depthTest:false}));first.renderOrder=92;this.addHelper(first);
    }
    if(this.result){
      if(!this.hidden){this.wasVisible=this.mesh.visible;this.mesh.visible=false;this.hidden=true;}
      const parts=this.swapped?[...this.result.parts].reverse():this.result.parts;
      for(let i=0;i<2;i++){
        if(this.keep==='selected'&&i===1||this.keep==='remainder'&&i===0)continue;
        const geo=meshToGeo(parts[i]);geo.computeVertexNormals();
        const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color:i?0x7e9eb7:0x44d9a3,transparent:this.keep==='both',opacity:this.keep==='both'?(i?.32:.6):1,depthWrite:this.keep!=='both',side:THREE.DoubleSide}));
        m.renderOrder=51+i;this.addHelper(m);
      }
      if(this.keep==='both'){
        const seam=new THREE.Mesh(this.result.capGeo.clone(),new THREE.MeshBasicMaterial({color:0x74eaff,transparent:true,opacity:.42,depthWrite:false,side:THREE.DoubleSide}));
        seam.renderOrder=54;this.addHelper(seam);
      }
    }
    this.ed.viewport.requestRender();
  }
  click(e){
    if(this.ed.busy||this.closedPath)return;
    if(!this.valid()){this.ed.setTool('select');return;}
    const hit=this.ed.pickNode(e);if(hit?.node!==this.node)return;
    try{
      const last=this.anchors.at(-1),first=this.anchors[0],eps=this.prepared.diag*1e-5;
      if(first&&this.anchors.length>=3&&hit.point.distanceTo(first.point)<this.prepared.diag*.012){this.close();return;}
      if(last&&hit.point.distanceTo(last.point)<eps)return;
      if(this.anchors.some(a=>a.point.distanceTo(hit.point)<eps))throw Error('That point is already on the lasso. Undo or choose another point.');
      const anchor={point:hit.point.clone(),normal:hit.normal.clone()};
      if(last)this.guides.push(lassoSurfaceSegment(this.prepared,last,anchor));
      this.anchors.push(anchor);this.error='';
      this.draw();
      if(last&&this.autoRotate){const vp=this.ed.viewport,view=autoLassoView(vp.theta,vp.phi,last,anchor,this.sensitivity);if(view)vp.animateTo(view,200);}
    }catch(err){this.error=err.message;}
    this.emit();
  }
  undoPoint(){
    if(this.closedPath){this.reopen();return;}
    this.anchors.pop();this.guides.pop();this.error='';this.draw();this.emit();
  }
  close(){
    if(this.anchors.length<3||this.closedPath)return;
    try{
      const guide=lassoSurfaceSegment(this.prepared,this.anchors.at(-1),this.anchors[0]);
      this.closedGuide=guide;this.closedPath=this.guides.flatMap((g,i)=>i?g.slice(1):g).concat(guide.slice(1));
      this.preview();
    }catch(err){this.error=err.message;this.emit();}
  }
  preview(){
    if(!this.closedPath)return;
    this.clearResult();this.error='';
    try{this.result=splitLassoSmooth(this.prepared,null,this.anchors.map(a=>a.point),{smoothing:this.smoothing,guide:this.closedPath});}
    catch(err){this.error=err.message;}
    this.draw();this.emit();
  }
  reopen(){this.clearResult();this.closedPath=null;this.closedGuide=null;this.error='';this.draw();this.emit();}
  setKeep(keep){this.keep=keep;this.draw();this.emit();}
  swap(){this.swapped=!this.swapped;this.draw();this.emit();}
  apply(){
    if(!this.result||!this.valid())return;
    let parts=this.swapped?[...this.result.parts].reverse():this.result.parts;
    if(this.keep==='selected')parts=parts.slice(0,1);
    else if(this.keep==='remainder')parts=parts.slice(1);
    const base=this.node.name||'Shape',suffix=this.keep==='remainder'?['Remainder']:['Lasso part','Remainder'];
    const nodes=parts.map((m,i)=>meshNode(m,this.node,{name:base+' — '+suffix[i],smooth:false}));
    this.ed.setTool('select');this.ed.replaceNodes([this.node.id],nodes);toast('Lasso split applied');
  }
  dispose(){this.clearResult();this.clearHelpers();this.ed.viewport.requestRender();}
}
