import * as THREE from 'three';
import { localThickness,formatThickness } from '../core/face-thickness.mjs';

// Raycast against the exact evaluated geometry, not its display material.
// A private double-sided proxy avoids changing the visible mesh/material,
// works with the existing BVH acceleration and sees internal wall surfaces.
export class FaceThickness {
  constructor(editor){
    this.ed=editor;this.vp=editor.viewport;
    this.proxy=new THREE.Mesh(undefined,new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    this.proxy.geometry.dispose();
    this.proxy.geometry=null;
    this.proxy.matrixAutoUpdate=false;
    this.ray=new THREE.Raycaster();
    this.ray.firstHitOnly=false;
    this.line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]),new THREE.LineBasicMaterial({color:0xffd54f,depthTest:false,depthWrite:false}));
    this.points=new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(),new THREE.Vector3()]),new THREE.PointsMaterial({color:0xffd54f,size:7,sizeAttenuation:false,depthTest:false,depthWrite:false}));
    for(const o of [this.line,this.points]){o.visible=false;o.frustumCulled=false;o.renderOrder=45;o.raycast=()=>{};this.vp.helpers.add(o);}
    this.label=document.createElement('div');
    Object.assign(this.label.style,{position:'absolute',pointerEvents:'none',zIndex:'8',display:'none',padding:'5px 9px',background:'#20242d',color:'#ffdf71',border:'1px solid #d5aa38',borderRadius:'5px',font:'600 13px system-ui',whiteSpace:'nowrap',boxShadow:'0 2px 6px #0006'});
    this.vp.container.append(this.label);this.vp.onRender(()=>this.layout());
    this.locked=false;this.result=null;
  }
  measure(hit){
    if(!hit?.node||hit.node.hole||hit.faceIndex==null)return null;
    const start=hit.point.clone(), normal=hit.normal.clone().normalize();
    if(!normal.lengthSq())return null;
    // A bundle is a concatenation, not a Boolean solid. Its intersecting
    // parts can have internal surfaces which do not represent actual walls.
    if(hit.node.type==='group'&&hit.node.mode==='bundle'&&!hit.node.params?.mesh)
      return {start,error:'Edit bundle to measure a solid part'};
    const mesh=hit.mesh;
    if(mesh.material?.clippingPlanes?.length)return {start,error:'Disable section or slice view'};
    const bb=mesh.geometry.boundingBox??(mesh.geometry.computeBoundingBox(),mesh.geometry.boundingBox);
    const diagonal=bb.clone().applyMatrix4(mesh.matrixWorld).getSize(new THREE.Vector3()).length();
    if(!Number.isFinite(diagonal)||diagonal<=0)return null;
    const tolerance=Math.max(1e-6,Math.min(1e-4,diagonal*1e-7));
    const offset=tolerance*8;
    this.proxy.geometry=mesh.geometry;
    this.proxy.matrixWorld.copy(mesh.matrixWorld);
    const inward=normal.clone().negate();
    this.ray.set(start.clone().addScaledVector(normal,offset),inward);
    this.ray.near=0;this.ray.far=diagonal+offset*2;
    const normalMatrix=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    let intersections;
    try{intersections=this.ray.intersectObject(this.proxy,false);}
    finally{this.proxy.geometry=null;}
    const hits=intersections.map(h=>({
      distance:h.point.clone().sub(start).dot(inward),
      dot:h.face?h.face.normal.clone().applyNormalMatrix(normalMatrix).normalize().dot(inward):0
    }));
    const value=localThickness(hits,tolerance);
    if(value===null)return {start,error:'No reliable exit surface'};
    return {start,end:start.clone().addScaledVector(inward,value),value};
  }
  show(hit){
    this.result=null;
    if(!hit?.node||hit.node.hole||hit.faceIndex==null){this.clearVisual();return;}
    try{
      this.ed.highlightFace(hit);
      this.result=this.measure(hit);
    }catch{this.result={start:hit.point.clone(),error:'Unable to measure this surface'};}
    const r=this.result;
    if(!r){this.clearVisual();return;}
    this.label.textContent=r.error||formatThickness(r.value);
    if(r.end){
      for(const o of [this.line,this.points]){
        const p=o.geometry.attributes.position;
        p.setXYZ(0,r.start.x,r.start.y,r.start.z);p.setXYZ(1,r.end.x,r.end.y,r.end.z);p.needsUpdate=true;o.visible=true;
      }
    }else{this.line.visible=false;this.points.visible=false;}
    this.layout();this.vp.requestRender();
  }
  hover(e){if(!this.locked)this.show(this.ed.pickNode(e));}
  click(e){
    const hit=this.ed.pickNode(e);
    this.locked=false;this.show(hit);
    this.locked=!!this.result;
    this.ed.emit('tool');
  }
  leave(){if(!this.locked)this.clearVisual();}
  clearVisual(){
    this.result=null;this.line.visible=false;this.points.visible=false;this.label.style.display='none';
    this.ed.highlightFace(null);this.vp.requestRender();
  }
  clear(){this.locked=false;this.clearVisual();}
  layout(){
    if(!this.result||this.ed.tool!=='faceThickness'){this.label.style.display='none';return;}
    const r=this.result;
    const position=r.end?r.start.clone().lerp(r.end,0.5):r.start;
    const p=this.vp.project(position);
    if(p.behind||p.x<0||p.x>this.vp.width||p.y<0||p.y>this.vp.height){this.label.style.display='none';return;}
    this.label.style.display='block';
    this.label.style.left=Math.max(4,Math.min(p.x+12,this.vp.width-this.label.offsetWidth-4))+'px';
    this.label.style.top=Math.max(4,Math.min(p.y-30,this.vp.height-this.label.offsetHeight-4))+'px';
  }
}
