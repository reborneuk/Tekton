import {h,clear,toast,confirmDialog} from './dom.js';
export class HistoryPanel {
  constructor(app){
    this.ed=app.editor;this.filter=false;this.collapsed=false;
    this.el=h('div',{style:{position:'absolute',top:'80px',left:'16px',width:'330px',maxWidth:'95%',background:'#252b35',color:'#eee',border:'1px solid #64748b',borderRadius:'6px',zIndex:'50',boxShadow:'0 4px 16px #0006',display:'none',fontSize:'12px'}});
    const btn=(label,fn)=>h('button',{type:'button',onClick:fn,style:{padding:'4px 7px',cursor:'pointer'}},label);
    this.btn=btn;
    this.action=(kind,label,fn)=>{
      const paths={pin:'<path d="M12 21s7-7 7-13a7 7 0 1 0-14 0c0 6 7 13 7 13Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="8" r="2.5" fill="currentColor"/>',undo:'<path d="M11 5 2 12l9 7V5Zm11 0-9 7 9 7V5Z" fill="currentColor"/>',redo:'<path d="m2 5 9 7-9 7V5Zm11 0 9 7-9 7V5Z" fill="currentColor"/>'};
      const b=h('button',{type:'button',title:label,'aria-label':label,onClick:fn,style:{display:'inline-flex',alignItems:'center',justifyContent:'center',width:'24px',height:'24px',minWidth:'24px',padding:'3px',margin:'0',border:'0',borderRadius:'3px',background:'transparent',color:'inherit',cursor:'pointer',boxShadow:'none'}});
      b.innerHTML='<svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style="pointer-events:none">'+paths[kind]+'</svg>';
      b.addEventListener('mouseenter',()=>b.style.background='#ffffff20');
      b.addEventListener('mouseleave',()=>b.style.background='transparent');
      return b;
    };
    const title=h('span',{style:{flex:'1',cursor:'move'}},'Operation History');
    const header=h('div',{style:{display:'flex',alignItems:'center',padding:'6px',touchAction:'none'}},title,btn('−',()=>{this.collapsed=!this.collapsed;this.body.style.display=this.collapsed?'none':'';}),btn('×',()=>this.toggle()));
    title.addEventListener('pointerdown',e=>{e.stopPropagation();title.setPointerCapture(e.pointerId);const x=e.clientX-this.el.offsetLeft,y=e.clientY-this.el.offsetTop;const move=v=>{this.el.style.left=Math.max(0,Math.min(app.viewEl.clientWidth-80,v.clientX-x))+'px';this.el.style.top=Math.max(0,Math.min(app.viewEl.clientHeight-30,v.clientY-y))+'px';};title.addEventListener('pointermove',move);title.addEventListener('lostpointercapture',()=>title.removeEventListener('pointermove',move),{once:true});});
    this.list=h('div',{style:{maxHeight:'340px',overflowY:'auto'}});
    this.count=h('span',{style:{opacity:'.75'}});
    this.clearButton=btn('Clear History',async()=>{
      const ed=this.ed, history=ed.history,doc=ed.doc;
      if(ed.editing||ed.busy||ed.tool!=='select'){toast('Finish the current editing tool first.');return;}
      if(!(await confirmDialog('Clear operation history?', 'Remove all Undo and Redo steps for this project? The current model will not change.', 'Clear History', true)))return;
      if(ed.doc!==doc||ed.history!==history||!ed.clearOperationHistory()){toast('Design or tool changed; history not cleared.','warn');return;}
      toast('Operation history cleared.');
    });
    this.body=h('div',{style:{padding:'6px'}},h('div',{style:{display:'flex',alignItems:'center',justifyContent:'space-between',gap:'6px',marginBottom:'5px'}},this.count,this.clearButton),h('label',{},h('input',{type:'checkbox',onChange:e=>{this.filter=e.target.checked;this.refresh();}}),' Selected objects only'),this.list);
    this.el.append(header,this.body);app.viewEl.append(this.el);
    for(const evt of ['pointerdown','dblclick','wheel','contextmenu'])this.el.addEventListener(evt,e=>e.stopPropagation());
    for(const evt of ['history','selection','editing'])this.ed.on(evt,()=>this.refresh());
  }
  toggle(){this.el.style.display=this.el.style.display==='none'?'':'none';this.refresh();}
  refresh(){
    if(this.el.style.display==='none')return;const ed=this.ed,H=ed.history;if(!H)return;clear(this.list);this.count.textContent=`${Math.max(0,H.stack.length-1)}/100 changes`;this.clearButton.disabled=H.stack.length<=1;
    const run=fn=>{if(ed.editing||ed.busy||ed.tool!=='select'){toast('Finish the current editing tool first.');return;}try{const s=fn();if(s)ed._restore(s);}catch(e){toast(e.message,'error');}};
    // Reversal snapshots remain in the engine but are not separate visible operations.
    let current=H.index;
    while(current>0&&H.entries[current]?.toggle)current--;
    for(let i=H.entries.length-1;i>=0;i--){const e=H.entries[i];if(e?.toggle)continue;if(this.filter&&(!e||!e.changes.some(c=>ed.selection.has(c.id))))continue;
      const reversed=e&&H.reversed(e.id), future=i>H.index;
      const label=e?e.label+(e.names?' · '+e.names:''):'Starting state';
      const text=(i===current?'▶ ':'')+label+(reversed?' (undone)':'');
      const row=h('div',{style:{display:'flex',alignItems:'center',gap:'4px',borderTop:'1px solid #48515d',padding:'2px 0',minHeight:'24px',opacity:future||reversed?'.55':'1',background:i===current?'#345369':''}},h('div',{title:text,style:{flex:'1',minWidth:'0',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}},text));
      const actions=h('div',{style:{display:'flex',flexShrink:'0',alignItems:'center',gap:'2px'}});
      actions.append(this.action('pin','Go here',()=>run(()=>H.jump(i===current?H.index:i))));
      if(e&&!e.toggle&&!future)actions.append(this.action(reversed?'redo':'undo',reversed?'Redo this':'Undo this',()=>run(()=>H.selective(i,ed._snapshot()))));
      else actions.append(h('span',{style:{width:'24px',flexShrink:'0'}}));
      row.append(actions);this.list.append(row);
    }
  }
}
