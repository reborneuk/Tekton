import * as THREE from 'three';
import { detectContacts } from '../core/contact-detection.mjs';
import { h } from '../ui/dom.js';

const colours={clear:'#a0a8b2',touching:'#38b96b',overlapping:'#ef5454',contact:'#e6a23c',likely:'#e6a23c',unknown:'#e6a23c'};
const labels={clear:'Clear',touching:'Touching',overlapping:'Overlapping',contact:'Contact · overlap unverified',likely:'Likely overlapping',unknown:'Contact check incomplete'};
export class ContactIndicator {
  constructor(app){
    this.app=app;this.timer=null;this.last=0;
    this.group=new THREE.Group();this.group.name='Contact indicator';app.viewport.helpers.add(this.group);
    this.materials=new Map();
    this.el=h('div',{role:'status',style:{position:'absolute',left:'50%',top:'12px',transform:'translateX(-50%)',zIndex:'10',maxWidth:'45%',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',pointerEvents:'none',background:'var(--panel)',border:'1px solid var(--border)',borderRadius:'8px',padding:'6px 10px',fontSize:'12px',fontWeight:'600',boxShadow:'var(--shadow)',display:'none'}});
    app.viewEl.append(this.el);
    const ed=app.editor;
    for(const event of ['transform','selection','doc','tool','busy','editing'])ed.on(event,()=>this.schedule());
    // Section/sculpt view toggles can change eligibility without editing the model.
    let wasActive=false;
    app.viewport.onRender(()=>{
      const active=this.active();
      if(active!==wasActive){wasActive=active;if(active)this.schedule();else this.clear();}
    });
  }
  active(){
    const a=this.app,e=a.editor;
    return a.settings.contactDetection!==false&&!e.disabled&&!e.busy&&e.tool==='select'&&!a.meshMode?.active&&!a.section?.on&&!a.explode?.on&&e.selection.size>0;
  }
  clear(){
    if(this.timer!==null){clearTimeout(this.timer);this.timer=null;}
    this.el.style.display='none';
    if(this.group.children.length){this.group.clear();this.app.viewport.requestRender();}
  }
  schedule(){
    if(!this.active()){this.clear();return;}
    if(this.timer!==null)return;
    // Throttle drag updates and always process the last pose after a nudge/drop.
    const delay=Math.max(0,100-(performance.now()-this.last));
    this.timer=setTimeout(()=>{this.timer=null;this.update();},delay);
  }
  update(){
    if(!this.active()){this.clear();return;}
    this.last=performance.now();
    const {editor:ed,viewport:vp}=this.app;
    const result=detectContacts(ed.doc.nodes,ed.selection,ed.meshes);
    if(result.state==='inactive'){this.clear();return;}
    this.group.clear();
    for(const hit of result.hits){
      const mesh=ed.meshes.get(hit.id);if(!mesh)continue;
      let mat=this.materials.get(hit.state);
      if(!mat){
        mat=new THREE.MeshBasicMaterial({color:colours[hit.state],transparent:true,opacity:.34,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
        this.materials.set(hit.state,mat);
      }
      const overlay=new THREE.Mesh(mesh.geometry,mat);
      overlay.matrixAutoUpdate=false;overlay.matrix.copy(mesh.matrixWorld);overlay.renderOrder=8;
      overlay.raycast=()=>{};this.group.add(overlay);
    }
    const names=result.hits.map(x=>x.name);
    this.el.textContent='● '+labels[result.state]+(names.length?' · '+names.slice(0,2).join(', ')+(names.length>2?' +'+(names.length-2):''):'')+(result.incomplete&&result.state!=='unknown'?' · partial':'');
    this.el.style.color=colours[result.state];this.el.style.display='';
    vp.requestRender();
  }
}
