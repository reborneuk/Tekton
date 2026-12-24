import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CustomPanel,CUSTOM_COLOURS,normaliseCustomLayout} from '../src/renderer/ui/custom-panel.js';
function element(tag){
 const classes=new Set(),listeners=new Map(),styles=new Map();
 const e={tag,nodeType:1,children:[],dataset:{},parent:null,disabled:false,
  style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k),getPropertyValue:k=>styles.get(k)||''},
  classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),toggle(k,v){if(v===undefined)v=!classes.has(k);v?classes.add(k):classes.delete(k);return v;}},
  setAttribute(k,v){this[k]=v;if(k==='class')for(const c of v.split(' '))if(c)classes.add(c);},
  append(...items){for(const n of items){if(n.parent)n.parent.children.splice(n.parent.children.indexOf(n),1);n.parent=this;this.children.push(n);}},
  replaceChildren(...items){for(const n of this.children)n.parent=null;this.children=[];this.append(...items);},
  querySelector(s){return this.children.find(n=>n.classList?.contains(s.slice(1)))||null;},
  closest(s){return classes.has(s.slice(1))?this:this.parent?.closest?.(s)||null;},
  contains(n){return n===this||this.children.some(c=>c.contains?.(n));},
  addEventListener(k,f){if(!listeners.has(k))listeners.set(k,new Set());listeners.get(k).add(f);},
  removeEventListener(k,f){listeners.get(k)?.delete(f);},
  setPointerCapture(){},focus(){this.focused=true;},fire(k,extra={}){const ev={type:k,pointerId:1,button:0,preventDefault(){},stopPropagation(){},...extra};for(const f of [...(listeners.get(k)||[])])f(ev);}
 };return e;
}
let hit=null;
globalThis.document={createElement:element,createTextNode:text=>({nodeType:3,textContent:String(text)}),elementFromPoint:()=>hit};
let calls=0;
const makeEntries=(ids)=>ids.map(id=>{const b=element('button'),label=element('span');label.classList.add('btn-label');label.textContent=id;b.append(label);b.addEventListener('click',()=>calls++);return {id,button:b};});
const entries=makeEntries(['plate','rim','pins','fill']);
assert.equal(CUSTOM_COLOURS.length,8);assert.equal(new Set(CUSTOM_COLOURS.map(c=>c.hex)).size,8);
assert.deepEqual(normaliseCustomLayout(entries,{order:['pins','pins','unknown','rim'],colours:{pins:'blue',rim:'BAD',unknown:'rose'}}),{order:['pins','rim','plate','fill'],colours:{pins:'blue'}});
assert.deepEqual(normaliseCustomLayout(entries,{order:'bad',colours:null}),{order:['plate','rim','pins','fill'],colours:{}});
const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
const panel=new CustomPanel(element('div'),entries,storage);
const order=p=>p.layout.order;
const slots=p=>p.grid.children.map(n=>n.dataset.customId??null);
assert.deepEqual(order(panel),['plate','rim','pins','fill']);
const disabled=entries[1].button;disabled.disabled=true;
const grip=panel.tiles.get('rim').children[1];
grip.fire('pointerdown');hit=panel.tiles.get('fill');grip.fire('pointermove');assert.ok(hit.classList.contains('reorder-target'));grip.fire('pointerup');
assert.deepEqual(order(panel),['plate','fill','pins','rim']);
assert.equal(panel.tiles.get('rim').children[0],disabled);assert.ok(disabled.disabled);
assert.equal(calls,0,'reordering must not launch tool');
panel.tiles.get('pins').children[0].fire('click');assert.equal(calls,1);
const cancel=panel.tiles.get('plate').children[1];cancel.fire('pointerdown');hit=panel.tiles.get('rim');cancel.fire('pointermove');cancel.fire('pointercancel');assert.deepEqual(order(panel),['plate','fill','pins','rim']);assert.ok(!hit.classList.contains('reorder-target'));
grip.fire('keydown',{key:'ArrowLeft'});assert.deepEqual(order(panel),['plate','fill','rim','pins']);
panel.setColour('rim','rose');assert.ok(panel.tiles.get('rim').classList.contains('has-colour'));
assert.equal(panel.tiles.get('rim').style.getPropertyValue('--custom-tint'),CUSTOM_COLOURS.find(c=>c.id==='rose').hex);
let chosen=null;panel.chooseColour=(id)=>{chosen=id;};
panel.tiles.get('rim').fire('contextmenu');assert.equal(chosen,'rim');
chosen=null;panel.tiles.get('pins').children[2].fire('click');assert.equal(chosen,'pins');
const fresh=new CustomPanel(element('div'),makeEntries(['plate','rim','pins','fill','assembly']),storage);
assert.deepEqual(order(fresh),['plate','fill','rim','pins','assembly']);
assert.equal(fresh.layout.colours.rim,'rose');
fresh.resetOrder();assert.deepEqual(order(fresh),['plate','rim','pins','fill','assembly']);assert.equal(fresh.layout.colours.rim,'rose');
fresh.setColour('rim',null);assert.ok(!fresh.tiles.get('rim').classList.contains('has-colour'));
assert.equal(fresh.tiles.get('rim').style.getPropertyValue('--custom-tint'),'');
const reread=new CustomPanel(element('div'),makeEntries(['plate','rim','pins','fill','assembly']),storage);
assert.deepEqual(reread.layout.colours,{});
panel.save();
// Existing layouts migrate with no visual changes; actual empty cells accept drops.
assert.equal(slots(panel).length,27);
assert.deepEqual(slots(panel).slice(0,4),order(panel));
const tile=panel.tiles.get('pins'),pinGrip=tile.children[1];
pinGrip.fire('pointerdown');assert.ok(panel.grid.classList.contains('placing-tile'));
hit=panel.grid.children[20];assert.ok(hit.classList.contains('custom-empty'));
pinGrip.fire('pointermove');assert.ok(hit.classList.contains('reorder-target'));
pinGrip.fire('pointerup');
assert.ok(!panel.grid.classList.contains('placing-tile'));
assert.equal(slots(panel)[3],null);assert.equal(slots(panel)[20],'pins');
assert.deepEqual(slots(panel).slice(0,3),['plate','fill','rim']);
assert.equal(panel.tiles.get('rim').children[0],disabled);assert.ok(disabled.disabled);
assert.equal(calls,1);
assert.equal(order(panel).length,21);
const withGaps=new CustomPanel(element('div'),makeEntries(['plate','rim','pins','fill','newTool']),storage);
assert.equal(slots(withGaps)[20],'pins');assert.equal(slots(withGaps)[21],'newTool');
assert.equal(slots(withGaps)[3],null);assert.equal(withGaps.layout.colours.rim,'rose');
const g=withGaps.tiles.get('pins').children[1];
g.fire('keydown',{key:'ArrowDown'});assert.equal(slots(withGaps)[23],'pins');
g.fire('keydown',{key:'ArrowUp'});assert.equal(slots(withGaps)[20],'pins');
g.fire('keydown',{key:'ArrowRight'});assert.equal(slots(withGaps)[21],'pins');assert.equal(slots(withGaps)[20],'newTool');
g.fire('pointerdown');hit=withGaps.grid.children[7];g.fire('pointermove');g.fire('lostpointercapture');
assert.equal(slots(withGaps)[21],'pins');assert.ok(!withGaps.grid.classList.contains('placing-tile'));assert.ok(!hit.classList.contains('reorder-target'));
withGaps.move('pins',2);assert.equal(slots(withGaps)[2],'pins');assert.equal(slots(withGaps)[21],'rim');
withGaps.move('rim',26);assert.ok(withGaps.slotCount()>27);assert.equal(slots(withGaps)[26],'rim');
withGaps.resetOrder();assert.deepEqual(order(withGaps),['plate','rim','pins','fill','newTool']);assert.equal(withGaps.layout.colours.rim,'rose');
const app=readFileSync(new URL('../src/renderer/app.js',import.meta.url),'utf8');
assert.match(app,/new CustomPanel\(this\.sidePanes\.custom,customEntries\)/);
assert.match(app,/this\.customToolIds=customEntries\.map/);
console.log('PASS Custom slots: migration, colours, drag/swap/cancel, blank drop, keyboard moves, gaps across restart, growing rows, reset, new tools, disabled buttons and original actions');
