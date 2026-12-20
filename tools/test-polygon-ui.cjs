// Execute the real Craft UI with a small DOM adapter (no extra packages).
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../src/renderer/public/craft'),G=require(path.join(root,'craft-geometry-v0.03.js'));
const ids=new Map(),all=new Set();
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.value='';this.textContent='';this.style={};this.validity={valid:true};this.clientWidth=800;this.clientHeight=600;all.add(this);}
 set value(v){this._value=String(v);}get value(){return this._value;}
 set id(v){this._id=v;ids.set(v,this);}get id(){return this._id;}
 append(...els){for(const el of els){el.parent=this;this.children.push(el);}}
 replaceChildren(){const clean=e=>{if(e.id&&ids.get(e.id)===e)ids.delete(e.id);all.delete(e);e.children.forEach(clean);};this.children.forEach(clean);this.children=[];}
 setAttribute(k,v){this[k]=v;}addEventListener(k,f){this['on'+k]=f;}
 closest(){return this.parent?.parent;}querySelector(){return this.children[0];}
}
for(const m of fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/id="([^"]+)"/g)){const e=new Element('div');e.id=m[1];}
ids.get('labels').checked=true;
const document={getElementById:id=>ids.get(id)||null,createElement:t=>new Element(t),createElementNS:(n,t)=>new Element(t),querySelectorAll:s=>[...all].filter(e=>s==='.'+e.className)};
const window={};window.parent=window;
const context=vm.createContext({CraftGeometry:G,document,window,location:{search:''},URLSearchParams,ResizeObserver:class{observe(){}},setTimeout:()=>1,clearTimeout(){},console});
vm.runInContext(fs.readFileSync(path.join(root,'craft-ui-v0.03.js'),'utf8'),context);
const $=id=>ids.get(id),run=s=>vm.runInContext(s,context),ready=()=>{run('update()');assert.equal($('warning').hidden,true,$('warning').textContent);assert.equal($('one').disabled,false);};
const select=(id,val)=>{const e=$(id);assert(e,id);e.value=String(val);e.onchange();ready();};
ready();assert.equal($('templates').children.length,6);
select('shapePreset','Hexagon');assert.equal($('sides').value,'6');
select('boxStyle','Separate lid');assert($('lidDepth'));assert($('clearance'));
select('unit','in');assert(Math.abs(Number($('width').value)-90/25.4)<1e-5);
select('unit','mm');select('boxStyle','Tuck lid');assert($('tuckDepth'));assert(!$('dustDepth'));
select('shapePreset','Square');assert.equal($('sides').value,'4');assert($('dustDepth'));
select('boxStyle','Tuck end');select('sides',5);assert.equal($('boxStyle').value,'Tuck lid');
$('tab').value='200';run('update()');assert.equal($('warning').hidden,false);assert.equal($('one').disabled,true);
$('tab').value='4';ready();
$('templates').children[1].onclick();ready();assert(!$('sides'));
$('templates').children[0].onclick();ready();assert.equal($('sides').value,'5');
$('reset').onclick();ready();assert.equal($('sides').value,'4');assert.equal($('boxStyle').value,'Closed');
select('boxStyle','Tuck lid');select('baseStyle','Tuck flap');select('flapShape','Rounded');assert($('flapRadius'));select('flapShape','Tapered');assert($('flapAngle'));select('dustFlaps','Off');assert(!$('dustDepth'));
select('boxStyle','Interlocking flaps');assert($('lockWidth'));assert($('flapOverlap'));assert($('clearance'));
$('centreSheet').checked=true;$('centreSheet').onchange();ready();
assert.equal(run('layout.settings.centreSheet'),true);
assert(run('layout.sheets.every(s=>{const b=G.bounds(s.pieces.flatMap(p=>p.cut));return Math.abs(b.x+b.w/2-s.width/2)<1e-6&&Math.abs(b.y+b.h/2-s.height/2)<1e-6;})'));
select('sides',6);assert.equal($('boxStyle').value,'Tuck lid');assert(!$('lockWidth'));
select('boxStyle','Separate lid');assert($('thumbNotch'));assert.equal($('baseStyle').value,'Automatic');$('thumbNotch').value='10';ready();assert(run('layout.sheets.some(s=>s.pieces.some(p=>p.removedArea>0))'));
$('templates').children[1].onclick();ready();assert.equal($('centreSheet').checked,true);
$('reset').onclick();ready();assert.equal($('centreSheet').checked,false);
const tile=id=>{$('templates').children.find(t=>t.dataset.template===id).onclick();ready();};
tile('pillow-box');assert($('pillowWidth'));assert(!$('width'));assert($('pillowNotch'));
select('pillowEnds','Glue one end');assert.equal(run('layout.settings.pillowEnds'),'Glue one end');
select('unit','in');assert(Math.abs(Number($('pillowWidth').value)-75/25.4)<1e-5);select('unit','mm');
$('pillowWidth').value='85';ready();
tile('gift-bag');assert($('bagHoleDiameter'));assert($('bagOverlap'));
select('bagHandle','Hand slot');assert($('bagSlotWidth'));assert(!$('bagHoleDiameter'));assert.equal(run('layout.sheets.flatMap(s=>s.pieces).flatMap(p=>p.holes||[]).length'),4);
select('bagHandle','None');assert(!$('bagSlotWidth'));assert(!$('bagHoleOffset'));
select('bagBase','Glued panel');assert(!$('bagOverlap'));
tile('envelope');assert($('envDepth'));select('envShape','Rounded');assert($('envRadius'));
$('envDepth').value='8';$('envNotch').value='12';ready();
$('centreSheet').checked=true;$('centreSheet').onchange();ready();
assert.equal(run('layout.settings.centreSheet'),true);
tile('pillow-box');assert.equal($('pillowWidth').value,'85');assert.equal($('pillowEnds').value,'Glue one end');
$('reset').onclick();ready();assert.equal($('pillowWidth').value,'75');assert.equal($('centreSheet').checked,false);
tile('polygon-box');assert.equal($('sides').value,'4');
tile('round-box');assert($('roundWidth'));assert(!$('roundDepth'));assert($('roundLidDepth'));
select('roundShape','Ellipse');assert($('roundDepth'));$('roundWidth').value='80';$('roundDepth').value='50';ready();
select('roundClosure','Open top');assert(!$('roundLidDepth'));assert.equal(run('layout.pieceCount'),1);$('preferAttached').checked=false;$('preferAttached').onchange();ready();assert.equal(run('layout.pieceCount'),2);$('preferAttached').checked=true;$('preferAttached').onchange();ready();
select('roundClosure','Separate lid');assert($('roundNotch'));$('roundNotch').value='10';ready();
select('unit','in');assert(Math.abs(Number($('roundWidth').value)-80/25.4)<1e-5);select('unit','mm');
$('centreSheet').checked=true;$('centreSheet').onchange();ready();
tile('polygon-box');tile('round-box');assert.equal($('roundWidth').value,'80');assert.equal($('roundDepth').value,'50');assert.equal($('roundShape').value,'Ellipse');
$('reset').onclick();ready();assert.equal($('roundShape').value,'Circle');assert.equal($('roundWidth').value,'60');assert(!$('roundDepth'));
console.log('Round box controls, units, closure, template retention and reset passed.');
console.log('Decorative controls, separate dimensions, switch retention, unit conversion, centring and reset passed.');
console.log('Craft UI adapter passed: preset, side count, closure controls, unit conversion, invalid values, sleeve switching, reset.');
