import * as THREE from 'three';
import { ownColors } from '../core/doc.js';
const ownColorsForPreview=(app,pick)=>ownColors(app.editor.node(pick.mesh.userData.id));
import { h, button } from './dom.js';
import { filletPreview, filletNode } from '../view/fillet-preview.js';
export class FilletPanel {
  constructor(app,pick){
    this.app=app;this.pick=pick;this.radius=0;this.frame=0;this.result=null;
    let saved={};try{saved=JSON.parse(localStorage.getItem('tekton.fillet.settings'))||{};}catch{}
    this.radius=Number.isFinite(saved.radius)?Math.max(0,Math.min(10,saved.radius)):0;
    pick.configure(typeof saved.follow==='boolean'?saved.follow:true,Number.isFinite(saved.angle)?Math.max(1,Math.min(89,saved.angle)):30);
    const ed=app.editor, close=()=>ed.setTool('select');
    this.el=h('div',{class:'modal',style:{position:'absolute',width:'310px',zIndex:30,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px',boxShadow:'0 6px 20px #0005'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between',marginBottom:'12px'}},h('strong',{},'Fillet'),button({icon:'close',title:'Cancel',onClick:close}));
    this.count=h('div',{});this.info=h('div',{class:'insp-note'});
    this.follow=button({label:'Follow edge',onClick:()=>{pick.configure(!pick.follow,pick.angle);this.refresh();}});
    this.tolerance=h('input',{type:'number',min:1,max:89,value:pick.angle,style:{width:'65px'},onchange:e=>{pick.configure(pick.follow,Math.max(1,Math.min(89,Number(e.target.value)||30)));this.refresh();}});
    this.field=h('input',{type:'number',min:0,max:10,step:0.1,value:this.radius,style:{width:'75px'},oninput:e=>this.setRadius(Number(e.target.value),false)});
    this.slider=h('input',{type:'range',min:0,max:10,step:0.1,value:this.radius,style:{width:'100%'},oninput:e=>this.setRadius(Number(e.target.value))});
    this.apply=button({label:'Apply',cls:'btn-primary',onClick:()=>{this.update();if(!this.result)return;const node=ed.node(pick.mesh.userData.id);if(!node)return;const fresh=filletNode(this.result,node,this.cutters);close();ed.replaceNodes([node.id],[fresh]);}});
    this.el.append(title,h('div',{class:'row'},this.count,button({label:'Clear',onClick:()=>{pick.selected.clear();pick.draw(pick.lines[1],[]);this.refresh();}})),h('div',{class:'insp-note'},'Click an edge; Shift-click to toggle.'),this.follow,h('div',{class:'row'},'Corner tolerance °',this.tolerance),h('div',{class:'row'},'Radius (mm)',this.field),this.slider,button({label:'Reset radius',onClick:()=>this.setRadius(0)}),this.info,h('div',{class:'modal-actions'},button({label:'Cancel',onClick:close}),this.apply));
    app.viewEl.append(this.el);let pos=[20,20];try{pos=JSON.parse(localStorage.getItem('tekton.fillet.position'))||pos;}catch{}
    const place=(x,y)=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-this.el.offsetWidth,x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-this.el.offsetHeight,y))+'px';};place(...pos);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>place(m.clientX-x,m.clientY-y);title.onpointerup=title.onpointercancel=()=>{title.onpointermove=null;try{localStorage.setItem('tekton.fillet.position',JSON.stringify([this.el.offsetLeft,this.el.offsetTop]));}catch{}};});
    this.el.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}});this.refresh();
  }
  setRadius(v,field=true){this.radius=Math.max(0,Math.min(10,v||0));if(field)this.field.value=this.radius;this.slider.value=this.radius;this.saveSettings();this.schedule();}
  saveSettings(){try{localStorage.setItem('tekton.fillet.settings',JSON.stringify({radius:this.radius,follow:this.pick.follow,angle:this.pick.angle}));}catch{}}
  refresh(){this.count.textContent=`${this.pick.count} selected`;this.follow.classList.toggle('active',this.pick.follow);this.tolerance.disabled=!this.pick.follow;this.field.disabled=this.slider.disabled=!this.pick.count;this.saveSettings();this.schedule();}
  schedule(){this.apply.disabled=true;if(!this.frame)this.frame=requestAnimationFrame(()=>this.update());}
  update(){cancelAnimationFrame(this.frame);this.frame=0;this.clearPreview();this.apply.disabled=true;this.info.textContent='Select edges and adjust radius.';if(!this.pick.count||!this.radius)return;
    try{this.result=filletPreview(this.pick,this.radius,gs=>{this.cutters=gs.map(g=>Array.from(g.attributes.position.array));});const material=this.pick.mesh.material.clone();material.vertexColors=!!ownColorsForPreview(this.app,this.pick); this.preview=new THREE.Mesh(this.result,material);this.preview.raycast=()=>{};this.app.editor.viewport.helpers.add(this.preview);this.pick.mesh.visible=false;this.apply.disabled=false;this.info.textContent='Experimental preview; inspect before applying.';}catch(e){this.info.textContent=e.message;}this.app.editor.viewport.requestRender();}
  clearPreview(){if(this.preview){this.app.editor.viewport.helpers.remove(this.preview);this.preview.material.dispose();this.preview=null;}if(this.result){this.result.dispose();this.result=null;}this.pick.mesh.visible=true;this.app.editor.viewport.requestRender();}
  dispose(){cancelAnimationFrame(this.frame);this.clearPreview();this.el.remove();this.app.editor.viewport.requestRender();}
}
