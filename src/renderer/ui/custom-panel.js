// Custom tool tiles: independently persisted slots and muted background tints.
import {h,modal,button,toast} from './dom.js';

const KEY='tekton.customToolLayout.v1';
export const CUSTOM_COLOURS=Object.freeze([
  {id:'slate',name:'Slate',hex:'#8695a3'},
  {id:'blue',name:'Blue',hex:'#648cbc'},
  {id:'teal',name:'Teal',hex:'#539e9c'},
  {id:'green',name:'Green',hex:'#80a275'},
  {id:'olive',name:'Olive',hex:'#a4a46a'},
  {id:'amber',name:'Amber',hex:'#be9664'},
  {id:'rose',name:'Rose',hex:'#b77985'},
  {id:'violet',name:'Violet',hex:'#9a82b4'}
]);
const colourMap=new Map(CUSTOM_COLOURS.map(c=>[c.id,c]));
const COLS=3, MIN_SLOTS=27, MAX_SLOTS=300;
const trimSlots=slots=>{while(slots.length&&slots.at(-1)===null)slots.pop();return slots;};
export function normaliseCustomLayout(entries,value){
  const ids=new Set(entries.map(e=>e.id));
  const order=[],seen=new Set();
  for(const id of (Array.isArray(value?.order)?value.order:[]).slice(0,MAX_SLOTS)){
    if(id===null){order.push(null);continue;}
    if(ids.has(id)&&!seen.has(id)){order.push(id);seen.add(id);}
  }
  trimSlots(order);
  for(const {id} of entries)if(!seen.has(id))order.push(id);
  const colours=Object.fromEntries(Object.entries(value?.colours||{}).filter(([id,c])=>ids.has(id)&&colourMap.has(c)));
  return {order,colours};
}
export class CustomPanel{
  constructor(host,entries,storage=globalThis.localStorage){
    this.entries=entries;this.storage=storage;
    let saved=null;
    try{saved=JSON.parse(storage?.getItem(KEY)||'null');}catch{}
    this.layout=normaliseCustomLayout(entries,saved);
    this.grid=h('div',{class:'custom-grid'});
    const heading=h('div',{class:'mesh-head'},'Custom modelling tools');
    heading.title='Drag the grip into any space, or onto another tool to swap; right-click to choose its colour.';
    host.append(h('div',{class:'custom-body'},heading,this.grid));
    this.tiles=new Map();
    for(const entry of entries)this.createTile(entry);
    this.render();
  }
  save(){
    try{this.storage?.setItem(KEY,JSON.stringify(this.layout));}catch{toast('Could not save Custom menu layout','warn');}
  }
  slotCount(){
    return Math.min(MAX_SLOTS,Math.max(MIN_SLOTS,Math.ceil(this.layout.order.length/COLS)*COLS+COLS*2));
  }
  render(){
    const children=[];
    for(let i=0;i<this.slotCount();i++){
      const id=this.layout.order[i],tile=this.tiles.get(id);
      if(!tile){children.push(h('div',{class:'custom-slot custom-empty',dataset:{slot:String(i)},'aria-hidden':'true'}));continue;}
      tile.dataset.slot=String(i);
      const colour=colourMap.get(this.layout.colours[id]);
      tile.classList.toggle('has-colour',!!colour);
      if(colour)tile.style.setProperty('--custom-tint',colour.hex);
      else tile.style.removeProperty('--custom-tint');
      children.push(tile); // Retain existing button, listeners and disabled state.
    }
    this.grid.replaceChildren(...children);
  }
  move(source,target){
    const from=this.layout.order.indexOf(source);
    if(from<0||!Number.isInteger(target)||target<0||target>=this.slotCount()||target>=MAX_SLOTS||from===target)return;
    const slots=this.layout.order.slice();
    while(slots.length<=target)slots.push(null);
    slots[from]=slots[target]??null;
    slots[target]=source;
    this.layout.order=trimSlots(slots);
    this.save();this.render();
  }
  setColour(id,colour){
    if(!this.tiles.has(id))return;
    if(colourMap.has(colour))this.layout.colours[id]=colour;else delete this.layout.colours[id];
    this.save();this.render();
  }
  resetOrder(){
    this.layout.order=this.entries.map(e=>e.id);this.save();this.render();
  }
  createTile(entry){
    const {id,button:tool}=entry,name=tool.querySelector('.btn-label')?.textContent||id;
    const tile=h('div',{class:'custom-tool custom-slot',dataset:{customId:id}});
    const grip=h('button',{class:'shape-reorder custom-reorder',type:'button',title:'Drag into any space; arrow keys also move this tool','aria-label':'Reorder '+name},'⠿');
    const colour=h('button',{class:'custom-colour-button',type:'button',title:'Choose background colour','aria-label':'Background colour for '+name},'●');
    tile.append(tool,grip,colour);this.tiles.set(id,tile);
    const open=e=>{e.preventDefault();e.stopPropagation();this.chooseColour(id,name);};
    tile.addEventListener('contextmenu',open);
    colour.addEventListener('pointerdown',e=>e.stopPropagation());
    colour.addEventListener('click',open);
    grip.addEventListener('click',e=>e.stopPropagation());
    grip.addEventListener('keydown',e=>{
      e.stopPropagation();
      const offset={ArrowLeft:-1,ArrowRight:1,ArrowUp:-3,ArrowDown:3}[e.key];
      if(offset==null)return;
      e.preventDefault();
      const target=this.layout.order.indexOf(id)+offset;
      this.move(id,target);grip.focus();
    });
    grip.addEventListener('pointerdown',e=>{
      e.stopPropagation();if(e.button!==0)return;e.preventDefault();
      const pointer=e.pointerId;let target=null;
      grip.setPointerCapture(pointer);tile.classList.add('reordering');this.grid.classList.add('placing-tile');
      const move=ev=>{
        if(ev.pointerId!==pointer)return;
        target?.classList.remove('reorder-target');
        const hit=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.custom-slot');
        target=hit&&hit!==tile&&this.grid.contains(hit)?hit:null;
        target?.classList.add('reorder-target');
      };
      const stop=ev=>{
        if(ev.pointerId!==pointer)return;
        grip.removeEventListener('pointermove',move);grip.removeEventListener('pointerup',stop);
        grip.removeEventListener('pointercancel',stop);grip.removeEventListener('lostpointercapture',stop);
        tile.classList.remove('reordering');this.grid.classList.remove('placing-tile');target?.classList.remove('reorder-target');
        if(ev.type==='pointerup'&&target)this.move(id,Number(target.dataset.slot));
      };
      grip.addEventListener('pointermove',move);grip.addEventListener('pointerup',stop);
      grip.addEventListener('pointercancel',stop);grip.addEventListener('lostpointercapture',stop);
    });
  }
  chooseColour(id,name){
    const m=modal({title:name+' — Background colour',width:340});
    const swatches=h('div',{class:'custom-swatches'});
    for(const c of CUSTOM_COLOURS){
      const selected=this.layout.colours[id]===c.id;
      const swatch=h('button',{class:'custom-swatch'+(selected?' selected':''),type:'button',title:c.name,'aria-pressed':String(selected),onclick:()=>{this.setColour(id,c.id);m.close();}},
        h('span',{class:'custom-swatch-sample',style:{background:c.hex}}),h('span',{},c.name));
      swatches.append(swatch);
    }
    m.body.append(swatches,h('div',{class:'modal-actions'},
      button({label:'Reset order',onClick:()=>{this.resetOrder();m.close();}}),
      button({label:'No colour',cls:'btn-outline',onClick:()=>{this.setColour(id,null);m.close();}})));
  }
}
