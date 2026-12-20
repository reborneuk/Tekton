import {h,button} from './dom.js';
export class SilhouettePanel {
  constructor(app,p){
    this.p=p;const ed=app.editor,close=()=>ed.setTool('select');
    this.el=h('div',{class:'modal',style:{position:'absolute',width:'290px',zIndex:30,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between'}},h('strong',{},'Silhouette'),button({icon:'close',title:'Cancel',onClick:close}));
    this.value=h('span',{},`${p.detail}%`);this.info=h('div',{class:'insp-note'});
    const slider=h('input',{type:'range',min:0,max:100,step:1,value:p.detail,style:{width:'100%'},oninput:e=>{p.detail=+e.target.value;this.value.textContent=`${p.detail}%`;ed.clearSilhouettePreview();this.apply.disabled=true;clearTimeout(this.timer);this.timer=setTimeout(()=>{if(ed.silhouettePick!==p)return;ed.previewSilhouette();this.refresh();},100);try{localStorage.setItem('tekton.silhouette.detail',String(p.detail));}catch{}}});
    this.apply=button({label:'Apply',cls:'btn-primary',onClick:()=>ed.applySilhouette()});
    this.el.append(title,h('div',{class:'row',style:{justifyContent:'space-between'}},'Outline detail',this.value),slider,h('div',{class:'row',style:{justifyContent:'space-between'}},'Simplified','Exact'),this.info,h('div',{class:'modal-actions'},button({label:'Cancel',onClick:close}),this.apply));
    app.viewEl.append(this.el);let pos=[20,20];try{pos=JSON.parse(localStorage.getItem('tekton.silhouette.position'))||pos;}catch{}
    const place=(x,y)=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-this.el.offsetWidth,x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-this.el.offsetHeight,y))+'px';};place(...pos);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>place(m.clientX-x,m.clientY-y);title.onpointerup=title.onpointercancel=()=>{title.onpointermove=null;try{localStorage.setItem('tekton.silhouette.position',JSON.stringify([this.el.offsetLeft,this.el.offsetTop]));}catch{}};});this.refresh();
  }
  refresh(){this.info.textContent=this.p.error||'2 mm backing. Lower detail closes wider gaps.';this.apply.disabled=!this.p.result;}
  dispose(){clearTimeout(this.timer);this.el.remove();}
}
