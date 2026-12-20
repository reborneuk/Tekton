import {h,button} from './dom.js';
export class FaceAlignPanel {
  constructor(app,p){
    this.p=p; const ed=app.editor,close=()=>ed.setTool('select');
    this.el=h('div',{class:'modal',style:{position:'absolute',width:'280px',zIndex:30,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between'}},h('strong',{},'Align to Face'),button({icon:'close',title:'Cancel',onClick:close}));
    this.info=h('div',{class:'insp-note'});this.buttons=[];
    const axis=(i,labels,modes)=>{const row=h('div',{class:'row'});modes.forEach((m,j)=>{const b=button({icon:['faceAlignMin','faceAlignCentre','faceAlignMax','lock'][j],title:labels[j],onClick:()=>{p.modes[i]=m;ed.previewFaceAlign();this.refresh();}});if(i===1&&j<3)b.style.transform='rotate(-90deg)';this.buttons.push([b,i,m]);row.append(b);});return row;};
    this.apply=button({label:'Apply',cls:'btn-primary',onClick:()=>ed.applyFaceAlign()});
    this.el.append(title,this.info,h('div',{},'Horizontal'),axis(0,['Left','Centre','Right','Unchanged'],['min','centre','max','keep']),h('div',{},'Vertical'),axis(1,['Bottom','Centre','Top','Unchanged'],['min','centre','max','keep']),h('div',{class:'modal-actions'},button({label:'Cancel',onClick:close}),this.apply));
    app.viewEl.append(this.el);let pos=[20,20];try{pos=JSON.parse(localStorage.getItem('tekton.faceAlign.position'))||pos;}catch{}
    const place=(x,y)=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-this.el.offsetWidth,x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-this.el.offsetHeight,y))+'px';};place(...pos);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>place(m.clientX-x,m.clientY-y);title.onpointerup=title.onpointercancel=()=>{title.onpointermove=null;try{localStorage.setItem('tekton.faceAlign.position',JSON.stringify([this.el.offsetLeft,this.el.offsetTop]));}catch{}};});
    this.refresh();
  }
  refresh(){this.info.textContent=this.p.target?'Face selected. Click another face to change target.':'Click a target face.';this.apply.disabled=!this.p.target;for(const [b,i,m] of this.buttons){b.disabled=!this.p.target;b.classList.toggle('active',this.p.modes[i]===m);}}
  dispose(){this.el.remove();}
}
