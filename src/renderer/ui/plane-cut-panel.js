import * as THREE from 'three';
import { h, button, toast } from './dom.js';
import * as ops from '../core/meshops.js';
import { registerCut } from '../core/pins.js';

// The plane is a temporary viewport helper, never a document object.
export class PlaneCutPanel {
  constructor(panel, nodes) {
    this.panel = panel; this.ed = panel.ed; this.vp = panel.vp; this.nodes = nodes;
    this.centre = this.ed.bounds(nodes, true).getCenter(new THREE.Vector3());
    this.size = Math.max(10, this.ed.bounds(nodes, true).getSize(new THREE.Vector3()).length() * 1.2);
    this.offset = 0; this.angles = [0,0,0]; this.keep = 'both'; this.closed = false;
    this.gizmoLayer=panel.app.gizmo?.layer; this.oldVisibility=this.gizmoLayer?.style.visibility; if(this.gizmoLayer)this.gizmoLayer.style.visibility='hidden';
    this.group = new THREE.Group(); this.vp.helpers.add(this.group);
    const geo = new THREE.PlaneGeometry(this.size, this.size);
    this.plane = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({color:0x38c9ff, side:THREE.DoubleSide, transparent:true, opacity:.24, depthWrite:false}));
    this.group.add(this.plane, new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({color:0x38c9ff,depthTest:false})));
    this.arrow = new THREE.ArrowHelper(new THREE.Vector3(0,0,1), new THREE.Vector3(), this.size*.22, 0xffbd52); this.group.add(this.arrow);
    // Independent world-axis rings, sized in screen pixels rather than model units.
    this.handles = new THREE.Group(); this.vp.helpers.add(this.handles);
    this.rings = [0xff5555,0x55dd77,0x5599ff].map((color,i)=>{
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1,.035,8,96),new THREE.MeshBasicMaterial({color,depthTest:false,depthWrite:false}));
      if(i===0)ring.rotation.y=Math.PI/2;
      if(i===1)ring.rotation.x=Math.PI/2;
      ring.renderOrder=100+i; this.handles.add(ring); return ring;
    });
    this.moveHandle=new THREE.Mesh(new THREE.ConeGeometry(.13,.35,16),new THREE.MeshBasicMaterial({color:0xffbd52,depthTest:false,depthWrite:false}));
    this.moveHandle.renderOrder=104;this.handles.add(this.moveHandle);
    this.syncHandles=()=>{
      if(this.closed)return;
      const scale=Math.max(.001,this.vp.unitsPerPixel(this.group.position)*65);
      const changed=Math.abs(this.handles.scale.x-scale)>1e-6;
      this.handles.position.copy(this.group.position);this.handles.scale.setScalar(scale);
      this.moveHandle.position.copy(this.normal).multiplyScalar(1.3);
      this.moveHandle.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),this.normal);
      this.handles.updateMatrixWorld(true);
      if(changed)this.vp.requestRender();
    };
    this.vp.onRender(this.syncHandles);
    this.el = h('div',{class:'modal',style:{position:'absolute',left:'20px',top:'20px',width:'310px',zIndex:35,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between',touchAction:'none'}},h('strong',{},'Plane Cut'),button({icon:'close',title:'Cancel',onClick:()=>this.dispose()}));
    this.el.append(title,h('div',{class:'insp-note'},'Drag a coloured ring to rotate (Shift: 15° snap). Drag the orange handle or plane to move. Shift-drag plane to tilt. Right-drag to orbit.'));
    const radio=(name,items,value,change)=>h('div',{style:{display:'flex',gap:'8px',flexWrap:'wrap'}},items.map(([v,label])=>h('label',{class:'check'},h('input',{type:'radio',name,value:v,checked:v===value,onchange:()=>change(v)}),label)));
    this.el.append(radio('plane-cut-mode',[['both','Cut'],['above','Keep Top'],['below','Keep Bottom']],this.keep,v=>{this.keep=v;this.update();}));
    this.el.append(h('div',{class:'row'},...['X','Y','Z'].map((a,i)=>button({label:a,onClick:()=>{this.angles=i===0?[0,90,0]:i===1?[-90,0,0]:[0,0,0];this.update();}}))));
    const number=(label,value,change)=>{const input=h('input',{class:'input',type:'number',step:0.1,value,oninput:()=>{if(input.value!==''&&Number.isFinite(+input.value)){change(+input.value);this.update(input);}}});this.el.append(h('label',{class:'field'},h('span',{},label),input));return input;};
    this.pos=number('Offset from centre (mm)',0,v=>this.offset=v);
    this.rot=['X','Y','Z'].map((a,i)=>number('Rotation '+a+' (°)',0,v=>this.angles[i]=v));
    this.el.append(h('div',{class:'row'},button({label:'Centre Plane',onClick:()=>{this.offset=0;this.update();}}),button({label:'Flip Plane',onClick:()=>{const q=this.group.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI));const e=new THREE.Euler().setFromQuaternion(q);this.angles=[e.x,e.y,e.z].map(x=>THREE.MathUtils.radToDeg(x));this.offset=-this.offset;this.update();}})),h('div',{class:'modal-actions'},button({label:'Cancel',onClick:()=>this.dispose()}),button({label:'Apply',cls:'btn-primary',onClick:()=>this.apply()})));
    panel.app.viewEl.append(this.el);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>{this.el.style.left=Math.max(0,Math.min(panel.app.viewEl.clientWidth-this.el.offsetWidth,m.clientX-x))+'px';this.el.style.top=Math.max(0,Math.min(panel.app.viewEl.clientHeight-this.el.offsetHeight,m.clientY-y))+'px';};title.onpointerup=title.onpointercancel=()=>title.onpointermove=null;});
    this.down=e=>this.startDrag(e); this.key=e=>{if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();this.dispose();}};
    this.vp.canvas.addEventListener('pointerdown',this.down,true);window.addEventListener('keydown',this.key,true);
    this.update();
  }
  update(skip) {
    this.group.rotation.set(...this.angles.map(THREE.MathUtils.degToRad));
    this.normal=new THREE.Vector3(0,0,1).applyQuaternion(this.group.quaternion);
    this.group.position.copy(this.centre).addScaledVector(this.normal,this.offset);
    this.group.updateMatrixWorld(true);
    if(this.pos!==skip)this.pos.value=+this.offset.toFixed(3);
    this.rot.forEach((el,i)=>{if(el!==skip)el.value=+this.angles[i].toFixed(2);});
    this.syncHandles();
    this.plane.material.color.set(this.keep==='below'?0xff8d55:0x38c9ff);
    this.vp.requestRender();
  }
  startDrag(e) {
    if(e.button!==0||e.ctrlKey||this.closed)return;
    e.stopImmediatePropagation();e.preventDefault();
    const hit=this.vp.pick(e.clientX,e.clientY,[...this.rings,this.moveHandle])[0];
    const axisIndex=hit?this.rings.indexOf(hit.object):-1;
    if(!hit&&!this.vp.pick(e.clientX,e.clientY,[this.plane]).length)return;
    const canvas=this.vp.canvas;canvas.setPointerCapture(e.pointerId);
    const x=e.clientX,y=e.clientY,offset=this.offset,q=this.group.quaternion.clone(),normal=this.normal.clone();
    const p=this.vp.project(this.group.position),p2=this.vp.project(this.group.position.clone().add(normal));
    const dx=p2.x-p.x,dy=p2.y-p.y,den=dx*dx+dy*dy,upp=this.vp.unitsPerPixel(this.group.position);
    const right=new THREE.Vector3().setFromMatrixColumn(this.vp.camera.matrixWorld,0),up=new THREE.Vector3().setFromMatrixColumn(this.vp.camera.matrixWorld,1);
    // Project the tangent at the grabbed ring point into screen space. This
    // also works when the ring is viewed edge-on, unlike ray/plane intersection.
    let axis,tangentX=0,tangentY=0,pixelsPerRad=1;
    if(axisIndex>=0){
      axis=new THREE.Vector3().setComponent(axisIndex,1);
      const radial=hit.point.clone().sub(this.handles.position);
      radial.addScaledVector(axis,-radial.dot(axis)).normalize().multiplyScalar(this.handles.scale.x);
      const tangent=new THREE.Vector3().crossVectors(axis,radial);
      const a=this.vp.project(this.handles.position.clone().add(radial));
      const b=this.vp.project(this.handles.position.clone().add(radial).addScaledVector(tangent,.01));
      tangentX=(b.x-a.x)*100;tangentY=(b.y-a.y)*100;
      pixelsPerRad=Math.hypot(tangentX,tangentY);
      if(pixelsPerRad<5){tangentX=65;tangentY=0;pixelsPerRad=65;}
    }
    const move=m=>{if(m.pointerId!==e.pointerId)return;const a=m.clientX-x,b=m.clientY-y;if(axis){let angle=(a*tangentX+b*tangentY)/(pixelsPerRad*pixelsPerRad);if(m.shiftKey)angle=Math.round(angle/(Math.PI/12))*(Math.PI/12);const r=new THREE.Quaternion().setFromAxisAngle(axis,angle).multiply(q);const t=new THREE.Euler().setFromQuaternion(r);this.angles=[t.x,t.y,t.z].map(THREE.MathUtils.radToDeg);}else if(e.shiftKey&&!hit){const r=new THREE.Quaternion().setFromAxisAngle(up,a*.01).multiply(new THREE.Quaternion().setFromAxisAngle(right,b*.01)).multiply(q);const t=new THREE.Euler().setFromQuaternion(r);this.angles=[t.x,t.y,t.z].map(THREE.MathUtils.radToDeg);}else this.offset=offset+(den>0.04?(a*dx+b*dy)/den:-b*upp);this.update();};
    const stop=()=>{canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',stop);canvas.removeEventListener('pointercancel',stop);if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);this.stopDrag=null;};
    this.stopDrag=stop;canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',stop);canvas.addEventListener('pointercancel',stop);
  }
  async apply(){
    if(this.closed||this.ed.busy)return;
    const n=this.normal.toArray(),d=this.normal.dot(this.group.position),keep=this.keep,nodes=this.nodes,frame=this.group.matrixWorld.clone();
    this.dispose();
    try {const ids=[],fresh=[];await this.ed._busy(()=>{for(const node of nodes){if(this.ed.node(node.id)!==node||node.locked)throw Error('Selection changed; reopen Plane Cut');const M=ops.nodeToMesh(node);let lo=Infinity,hi=-Infinity;for(let i=0;i<M.v.length;i+=3){const s=n[0]*M.v[i]+n[1]*M.v[i+1]+n[2]*M.v[i+2]-d;lo=Math.min(lo,s);hi=Math.max(hi,s);}if(lo>=-1e-6||hi<=1e-6){if((keep==='above'&&hi<=1e-6)||(keep==='below'&&lo>=-1e-6))ids.push(node.id);continue;}const parts=ops.planeCut(M,n,d,{keep,cap:true});if(parts.length!==(keep==='both'?2:1)||parts.some(m=>ops.edgeTable(m).cnt.some(c=>c!==2)))throw Error('Could not complete capped cut');ids.push(node.id);const pair=parts.map((m,i)=>ops.meshNode(m,node,{keepId:i===0,name:keep==='both'?`${node.name||'Mesh'} ${i?'Bottom':'Top'}`:undefined}));if(keep==='both')registerCut(pair,frame);fresh.push(...pair);}});if(ids.length)this.ed.replaceNodes(ids,fresh);toast(ids.length?'Cut':'Plane does not cut the selection');}catch(err){toast(err.message||String(err),'warn',6000);}
  }
  dispose(){if(this.closed)return;this.closed=true;this.stopDrag?.();this.vp.canvas.removeEventListener('pointerdown',this.down,true);window.removeEventListener('keydown',this.key,true);this.el.remove();if(this.gizmoLayer)this.gizmoLayer.style.visibility=this.oldVisibility;this.vp.helpers.remove(this.group);this.vp.helpers.remove(this.handles);const listeners=this.vp.renderListeners;const index=listeners.indexOf(this.syncHandles);if(index>=0)listeners.splice(index,1);this.handles.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});this.group.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});if(this.panel.cutPanel===this)this.panel.cutPanel=null;this.vp.requestRender();}
}
