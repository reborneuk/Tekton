const equal = (a,b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (ArrayBuffer.isView(a) || ArrayBuffer.isView(b)) return false; // immutable mesh payloads
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every(k => Object.hasOwn(b,k) && equal(a[k],b[k]));
};
export const historyEqual = equal;
const fields = (a,b) => [...new Set([...Object.keys(a),...Object.keys(b)])].filter(k => !equal(a[k],b[k]));
const map = s => new Map(s.nodes.map(n=>[n.id,n]));
const cosmetic = new Set(['color','name','hidden','locked','transparent','shader']);
export function describe(a,b) {
  const A=map(a), B=map(b), changes=[];
  for(const id of new Set([...A.keys(),...B.keys()])) {
    const old=A.get(id), next=B.get(id), keys=old&&next?fields(old,next):[];
    if(!old||!next||keys.length) changes.push({id,old,next,keys});
  }
  const keys=new Set(changes.flatMap(c=>c.keys));
  let label='Edit';
  if(changes.every(c=>!c.old)) label='Create';
  else if(changes.every(c=>!c.next)) label='Delete';
  else if(changes.some(c=>!c.old||!c.next)) label='Structure change';
  else if(keys.size===1&&keys.has('matrix')) {
    label=changes.every(c=>c.old.matrix.every((v,i)=>i>=12||Math.abs(v-c.next.matrix[i])<1e-9))?'Move':'Transform';
  } else if(keys.has('params')) label='Resize / shape edit';
  else if(keys.size===1&&keys.has('color')) label='Colour';
  else if(keys.size===1&&keys.has('name')) label='Rename';
  const referenceChange=!equal(a.referenceImages||[],b.referenceImages||[]);
  if(!changes.length) label=referenceChange?'Reference images':'Notes / other edit';
  return {changes,label,names:changes.map(c=>{const n=c.next||c.old;return n.name||n.kind||n.type;}).join(', '),notes:!equal(a.notes,b.notes)||referenceChange};
}
export const MAX_HISTORY_CHANGES=100;
export class History {
  constructor(limit=MAX_HISTORY_CHANGES+1){this.limit=limit;this.stack=[];this.entries=[];this.index=-1;this.serial=0;this.endMovement();}
  endMovement(){this.movement=null;}
  // Entry 0 is the baseline, not a change. Preserve the redo branch and
  // selective-reversal IDs; regenerate the descriptions from the snapshots.
  static restore(states, index, metadata, serial){
    if(!Array.isArray(states)||!states.length||states.length>MAX_HISTORY_CHANGES+1||
       !Number.isInteger(index)||index<0||index>=states.length||
       !Array.isArray(metadata)||metadata.length!==states.length||metadata[0]!==null)
      throw Error('Invalid operation history');
    const h=new History();
    h.stack=states;h.index=index;h.entries=[null];
    let last=0;
    for(let i=1;i<states.length;i++){
      const e=metadata[i];
      if(!e||!Number.isSafeInteger(e.id)||e.id<=last||
        (e.toggle!=null&&(!Number.isSafeInteger(e.toggle)||e.toggle<=0||e.toggle>=e.id)))
        throw Error('Invalid operation history entry');
      last=e.id;
      h.entries.push({...describe(states[i-1],states[i]),id:e.id,toggle:e.toggle??null});
    }
    h.serial=Number.isSafeInteger(serial)&&serial>=last?serial:last;
    return h;
  }
  reset(state){this.stack=[state];this.entries=[null];this.index=0;this.endMovement();}
  push(state, movement=null, toggle=null){
    const now=Date.now();
    if(movement && this.movement?.key===movement && now-this.movement.time<=1000 && this.index===this.stack.length-1 && this.index>0){
      this.stack[this.index]=state; this.entries[this.index]={...describe(this.stack[this.index-1],state),id:this.entries[this.index].id};
    } else {
      this.stack.length=this.entries.length=this.index+1;
      this.entries.push({...describe(this.stack[this.index],state),id:++this.serial,toggle});this.stack.push(state);
      if(this.stack.length>this.limit){this.stack.shift();this.entries.shift();this.entries[0]=null;}
      this.index=this.stack.length-1;
    }
    this.movement=movement?{key:movement,time:now}:null;
  }
  get canUndo(){return this.index>0;} get canRedo(){return this.index<this.stack.length-1;}
  undo(){this.endMovement();return this.canUndo?this.stack[--this.index]:null;}
  redo(){this.endMovement();return this.canRedo?this.stack[++this.index]:null;}
  jump(i){this.endMovement();if(i<0||i>=this.stack.length)return null;this.index=i;return this.stack[i];}
  reversed(id){return this.entries.slice(1,this.index+1).filter(e=>e.toggle===id).length%2===1;}
  selective(i,current){
    this.endMovement();const e=this.entries[i];
    if(!e||i>this.index||e.toggle||e.notes||!e.changes.length) throw Error('This operation cannot be selectively reversed.');
    const reverse=!this.reversed(e.id), M=map(current), replacements=new Map();
    for(const c of e.changes){
      const from=reverse?c.next:c.old,to=reverse?c.old:c.next,n=M.get(c.id);
      if(!from||!to||!n||n.type!=='shape'||from.type!=='shape'||to.type!=='shape') throw Error('Structural or group changes require normal Undo.');
      // Only independent appearance changes may coexist with geometry edits.
      const later=fields(from,n);
      if(later.some(k=>c.keys.includes(k)||(!cosmetic.has(k)&&c.keys.some(x=>!cosmetic.has(x))))) throw Error('A later change conflicts with this operation.');
      const out={...n};for(const k of c.keys){if(Object.hasOwn(to,k))out[k]=to[k];else delete out[k];} replacements.set(c.id,out);
    }
    const state={...current,nodes:current.nodes.map(n=>replacements.get(n.id)||n)};
    this.push(state,null,e.id);return state;
  }
}
