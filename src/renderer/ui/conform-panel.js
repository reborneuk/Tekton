import {h,button} from './dom.js';
export class ConformPanel {
  constructor(app,p){
    this.p=p;const ed=app.editor,close=()=>ed.setTool('select');
    this.el=h('div',{class:'modal',style:{position:'absolute',width:'290px',zIndex:30,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between'}},h('strong',{},'Conform to Surface'),button({icon:'close',title:'Cancel',onClick:close}));
    this.info=h('div',{class:'insp-note'});
    const change=()=>{ed.clearConformPreview();this.refresh();};
    const select=(items,key)=>h('div',{style:{display:'flex',flexWrap:'wrap',gap:'8px'}},items.map(([value,label])=>h('label',{style:{display:'flex',alignItems:'center',gap:'3px'}},h('input',{type:'radio',name:'conform-'+key,value,checked:value===p[key],onchange:e=>{if(e.target.checked){p[key]=value;change();}}}),label)));
    const depth=h('input',{type:'number',min:0.01,max:100,step:0.1,value:p.depth,oninput:e=>{p.depth=Number(e.target.value);change();}});
    this.preview=button({label:'Preview',onClick:()=>{ed.previewConform();this.refresh();}});
    this.apply=button({label:'Apply',cls:'btn-primary',onClick:()=>ed.applyConform()});
    this.restore=button({label:'Restore Original Profile',onClick:()=>ed.restoreConform()});
    this.restore.disabled=!p.source.conformOriginal;
    this.preserve=h('input',{type:'checkbox',checked:!!p.preserveGeometry,onchange:e=>{p.preserveGeometry=e.target.checked;change();}});
    this.auto=button({label:'Auto',title:'Automatically detect artwork geometry',onClick:()=>{p.preserveGeometry=null;change();}});
    this.el.append(title,this.info,this.restore,h('label',{},'Mode'),select([['raised','Raised'],['engraved','Engraved (negative)'],['inlaid','Inlaid']],'mode'),h('label',{style:{display:'flex',alignItems:'center',gap:'6px'}},this.preserve,'Preserve Geometry',this.auto),h('label',{},'Projection direction'),select([['intelligent','Intelligent'],['z','Z'],['x','X'],['y','Y'],['workplane','Workplane normal']],'axis'),h('label',{style:{display:'flex',alignItems:'center',gap:'6px'}},h('input',{type:'checkbox',checked:!!p.reverse,onchange:e=>{p.reverse=e.target.checked;change();}}),'Reverse direction'),h('label',{},'Depth along projection (mm)'),depth,h('div',{class:'insp-note'},'Drag or use handles to reposition artwork, then Preview again. Shift-click to pick a target behind artwork. Profile mode requires flat extrusions and clips uncovered areas. Preserve Geometry requires full coverage and retains rounded details; projection follows the surface facing the artwork. Reverse direction selects the opposite side.'),h('div',{class:'modal-actions'},button({label:'Cancel',onClick:close}),this.preview,this.apply));
    app.viewEl.append(this.el);let pos=[20,20];try{pos=JSON.parse(localStorage.getItem('tekton.conform.position'))||pos;}catch{}
    const place=(x,y)=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-this.el.offsetWidth,x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-this.el.offsetHeight,y))+'px';};place(...pos);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>place(m.clientX-x,m.clientY-y);title.onpointerup=title.onpointercancel=()=>{title.onpointermove=null;try{localStorage.setItem('tekton.conform.position',JSON.stringify([this.el.offsetLeft,this.el.offsetTop]));}catch{}};});this.refresh();
  }
  refresh(){this.preserve.disabled=this.auto.disabled=this.p.mode!=='raised';this.preserve.checked=this.p.mode==='raised'&&(this.p.preserveGeometry??(!!this.p.result&&this.p.resolvedPreserve));this.preserve.indeterminate=this.p.mode==='raised'&&this.p.preserveGeometry==null&&!this.p.result;this.info.textContent=this.p.error|| (this.p.result?'Projection: '+this.p.resolvedAxis.toUpperCase()+(this.p.resolvedPreserve?' · Preserve Geometry':''):this.p.source.conformOriginal?'Restore Original Profile before conforming again.':this.p.target?'Target: '+this.p.target.name+' — Preview to calculate.':'Click the target object.');this.preview.disabled=!!this.p.source.conformOriginal||!this.p.target||!(this.p.depth>0&&this.p.depth<=100);this.apply.disabled=!this.p.result;}
  dispose(){this.el.remove();}
}
