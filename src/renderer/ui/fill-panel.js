import {h,button} from './dom.js';

export class FillPanel {
  constructor(app,p){
    this.p=p;const ed=app.editor,close=()=>ed.setTool('select');
    this.el=h('div',{class:'modal',style:{position:'absolute',left:'20px',top:'20px',width:'300px',zIndex:30,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between'}},h('strong',{},'Fill'),button({icon:'close',title:'Cancel',onClick:close}));
    const radios=(name,options,current,change)=>h('div',{class:'row',role:'radiogroup','aria-label':name,style:{gap:'8px'}},...options.map(([value,text])=>h('label',{style:{display:'flex',alignItems:'center',gap:'4px',cursor:'pointer'}},h('input',{type:'radio',name:'tekton-fill-'+name,value,checked:current===value,style:{width:'auto',margin:'0'},onchange:e=>{if(e.target.checked){change(value);this.refresh();}}}),text)));
    this.mode=radios('mode',[['insert','Insert'],['solidify','Solidify']],p.mode,v=>ed.setFillMode(v));
    this.axis=radios('axis',['Auto','X','Y','Z'].map(v=>[v,v]),p.axis,v=>ed.setRimAxis(v));
    this.el.append(title,h('div',{class:'row',style:{justifyContent:'space-between'}},'Mode',this.mode),h('div',{class:'row',style:{justifyContent:'space-between'}},'Axis',this.axis));
    this.dimensions=h('div',{});
    for(const [key,label,min] of [['height','Thickness (mm)',.1],['clearance','Clearance per side (mm)',0]]){
      this.dimensions.append(h('div',{class:'row',style:{justifyContent:'space-between'}},label,h('input',{type:'number',min,step:.1,value:p[key],style:{width:'75px'},oninput:e=>{p[key]=e.target.valueAsNumber;ed.previewRim();this.refresh();}})));
    }
    this.info=h('div',{class:'insp-note'});
    this.apply=button({label:'Apply',cls:'btn-primary',onClick:()=>ed.applyRim()});
    this.el.append(this.dimensions,this.info,h('div',{class:'modal-actions'},button({label:'Cancel',onClick:close}),this.apply));
    app.viewEl.append(this.el);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-this.el.offsetWidth,m.clientX-x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-this.el.offsetHeight,m.clientY-y))+'px';};title.onpointerup=title.onpointercancel=()=>title.onpointermove=null;});
    this.refresh();
  }
  refresh(){
    const p=this.p,solid=p.mode==='solidify';
    this.dimensions.style.display=solid?'none':'';
    this.info.textContent=p.error||(solid?(p.solidInfo?`Fill the entire outline at its original ${Number(p.solidInfo.height.toFixed(3))} mm thickness (axis ${p.solidInfo.axis}). Replaces the outline with one solid.`:'Choose an axis to fill the selected outline.'):(p.profile?`Insert at ${p.profile.axis} ${p.profile.z.toFixed(2)} mm. Click another inside wall to change height.`:'Click an inside wall at the desired height. Thickness extends back from the selected section.'));
    this.apply.disabled=!p.result;
  }
  dispose(){this.el.remove();}
}
