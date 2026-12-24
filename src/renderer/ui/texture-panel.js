// Floating controls permit clicking and orbiting the model without a modal blocking the view.
import {h,button} from './dom.js';
import {TEXTURES,FACE_SETS} from '../core/texture.js';
import {imageToHeights,smoothHeights} from '../core/relief.js';
export class TexturePanel {
  constructor(app,p){
    this.p=p;const close=()=>app.editor.setTool('select');
    this.el=h('div',{class:'modal',style:{position:'absolute',left:'20px',top:'20px',width:'320px',maxHeight:'calc(100% - 40px)',overflowY:'auto',zIndex:30,pointerEvents:'auto',padding:'12px',background:'var(--panel, #20242d)',border:'1px solid var(--border, #444)',borderRadius:'8px'}});
    const title=h('div',{class:'row',style:{cursor:'move',justifyContent:'space-between'}},h('strong',{},'Texture'),button({icon:'close',title:'Cancel',onClick:close}));
    const change=(key,value)=>{p.state[key]=value;p.invalidate();};
    const field=(name,input)=>h('label',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'8px',marginTop:'8px'}},name,input);
    const select=(k,label,choices)=>field(label,h('select',{style:{maxWidth:'190px'},onchange:e=>change(k,e.target.value)},...choices.map(([v,n])=>h('option',{value:v,selected:p.state[k]===v},n))));
    const number=(k,label,min,max,step)=>field(label,h('input',{type:'number',min,max,step,value:p.state[k],style:{width:'86px'},oninput:e=>change(k,e.target.valueAsNumber)}));
    this.repeatInput=h('input',{type:'number',min:.1,max:100,step:.1,value:p.state.size,style:{width:'86px'},oninput:e=>change('size',e.target.valueAsNumber)});
    this.findRepeat=button({label:'Find usable repeat',onClick:()=>{if(p.repeatSearch){p.cancelRepeatSearch();p.emit();}else p.findRepeat();}});
    this.useRepeat=button({label:'Use size & preview',onClick:()=>{this.repeatInput.value=p.repeatHint.size;p.useRepeat();}});
    this.repeatInfo=h('div',{class:'insp-note',style:{whiteSpace:'normal'}});
    this.pic=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/bmp',style:{width:'100%'},onchange:async e=>{
      const file=e.target.files?.[0];if(!file)return;
      p.picture=null;p.pictureName='';p.invalidate();
      if(file.size>40*1024*1024){p.error='Choose an image under 40 MB.';this.refresh();return;}
      try{const image=smoothHeights(await imageToHeights(await file.arrayBuffer(),160),1);if(app.editor.textureTool!==p)return;p.picture=image;p.pictureName=file.name;p.invalidate();}
      catch(err){if(app.editor.textureTool!==p)return;p.error=err.message;this.refresh();}
    }});
    this.picRow=h('div',{style:{marginTop:'8px'}},this.pic,this.picName=h('div',{class:'insp-note'}));
    this.clear=button({label:'Clear faces',onClick:()=>p.clearSelection()});
    this.preview=button({label:'Preview',cls:'btn-primary',onClick:()=>p.preview()});
    this.edit=button({label:'Edit selection',onClick:()=>p.invalidate()});
    this.apply=button({label:'Apply',cls:'btn-primary',onClick:()=>p.apply()});
    this.info=h('div',{class:'insp-note',style:{marginTop:'8px',whiteSpace:'normal'}});
    this.el.append(title,select('kind','Pattern',TEXTURES),this.picRow,select('faces','Surfaces',FACE_SETS),select('wrap','Mapping',[['flat','Flat / by face'],['round','Cylindrical']]),field('Repeat size (mm)',this.repeatInput),number('depth','Depth (mm)',.01,10,.05),number('rotation','Rotation (°)',-360,360,5),field('Direction',h('select',{onchange:e=>change('raised',e.target.value==='raised')},h('option',{value:'raised',selected:p.state.raised},'Raised'),h('option',{value:'recessed',selected:!p.state.raised},'Recessed'))),this.info,h('div',{style:{marginTop:'8px'}},this.repeatInfo,h('div',{class:'row',style:{flexWrap:'wrap',marginTop:'4px'}},this.findRepeat,this.useRepeat)),h('div',{class:'row',style:{flexWrap:'wrap',marginTop:'8px'}},this.clear,this.edit,this.preview),h('div',{class:'modal-actions'},button({label:'Cancel',onClick:close}),this.apply));
    app.viewEl.append(this.el);
    title.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;title.onpointermove=m=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-this.el.offsetWidth,m.clientX-x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-this.el.offsetHeight,m.clientY-y))+'px';};title.onpointerup=title.onpointercancel=()=>title.onpointermove=null;});
    this.refresh();
  }
  refresh(){
    const p=this.p,selected=p.state.faces==='selected',n=p.mask.reduce((a,b)=>a+b,0);
    this.picRow.style.display=p.state.kind==='picture'?'':'none';this.picName.textContent=p.pictureName;
    this.info.textContent=p.error||(p.result?p.result.triangles.toLocaleString()+' triangles. Solid check passed. Apply to convert the shape into a mesh.':selected?(n?n.toLocaleString()+' surface triangles selected. Click again to deselect.':'Click one or more surfaces on the selected shape. Right-drag to orbit.'):'Preview the selected surface set.');
    this.info.style.color=p.error?'#f38b82':'';
    const unavailable=(selected&&!n)||(p.state.kind==='picture'&&!p.picture)||!Number.isFinite(p.state.size)||p.state.size<.1||p.state.size>100||!Number.isFinite(p.state.depth)||p.state.depth<=.005||!Number.isFinite(p.state.rotation);
    this.clear.disabled=!selected||!n;this.edit.style.display=p.previewed?'':'none';this.apply.disabled=!p.result||!!p.repeatSearch;
    this.preview.disabled=!!p.repeatSearch||unavailable;
    this.findRepeat.disabled=!p.repeatSearch&&unavailable;
    this.findRepeat.querySelector('.btn-label').textContent=p.repeatSearch?'Stop search':'Find usable repeat';
    this.useRepeat.style.display=p.repeatHint?.size!=null?'':'none';
    this.repeatInfo.textContent=p.repeatSearch?('Checking '+(p.repeatSearch.size??p.state.size)+' mm (test '+p.repeatSearch.trials+')…'):p.repeatHint?(p.repeatHint.size!=null?'Smallest verified repeat found: '+p.repeatHint.size.toFixed(1)+' mm ('+p.repeatHint.trials+' tests).':'No passing size found in '+p.repeatHint.trials+' tests. Try less depth or fewer surfaces.'):'';

  }
  dispose(){this.el.remove();}
}
