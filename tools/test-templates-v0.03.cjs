'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js');
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-4,msg||a+' != '+b);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const same=(a,b)=>dist(a,b)<1e-6;
const expected={'open-top':[5,8,0,1],'separate-lid':[10,16,0,2],'hinged-lid':[6,9,3,1],'tuck-end':[6,6,6,1],'sleeve-box':[9,12,0,2]};
let count=0;
function test(t,settings={}){
 const l=t.build(settings),s=l.settings,[faceCount,seamCount,flapCount,components]=expected[t.id];
 const pieces=l.sheets.flatMap(sh=>sh.pieces),faces=pieces.flatMap(p=>p.faces),tabs=pieces.flatMap(p=>p.tabs),flaps=pieces.flatMap(p=>p.flaps),labels=pieces.flatMap(p=>p.labels);
 assert.equal(faces.length,faceCount);assert.equal(new Set(faces.map(f=>f.name)).size,faceCount);assert.equal(l.seams.length,seamCount);assert.equal(flaps.length,flapCount);
 assert.equal(new Set(faces.map(f=>f.component)).size,components);
 if(s.mode==='Single piece')assert.equal(pieces.length,components);
 for(const sh of l.sheets){
  const xml=G.svg(sh);assert(xml.includes('width="'+sh.width+'mm"')&&xml.includes('height="'+sh.height+'mm"')&&xml.includes('id="cut"')&&xml.includes('id="score"'));
  const all=[];
  for(const p of sh.pieces){
   const polygons=[...p.faces.map(f=>f.poly),...p.tabs.map(t=>t.poly),...p.flaps.map(t=>t.poly)];
   assert(p.faces.every(f=>f.component===p.faces[0].component),'separate assemblies must never be joined');
   for(const c of p.cut)assert(same(c[0],c.at(-1)),'cut contour closed');
   near(p.cut.reduce((a,b)=>a+G.area(b),0),polygons.reduce((a,b)=>a+G.area(b),0),'cut/material area mismatch');
   for(const q of [...p.cut,...p.score,...polygons])for(const [x,y] of q)assert(x>=s.margin-1e-6&&y>=s.margin-1e-6&&x<=sh.width-s.margin+1e-6&&y<=sh.height-s.margin+1e-6,'out of bounds');
   for(const flap of p.flaps){
    const [a,b,c,d]=flap.poly;
    assert(p.score.some(q=>(same(q[0],a)&&same(q[1],d))||(same(q[1],a)&&same(q[0],d))),'flap base score missing');
    const base=dist(a,d),height=Math.abs((d[0]-a[0])*(b[1]-a[1])-(d[1]-a[1])*(b[0]-a[0]))/base;
    near(height,flap.name==='Tuck flap'?s.tuckDepth:s.dustDepth);
   }
   all.push(...polygons);
  }
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)assert(!G.overlap(all[i],all[j]),'material overlap');
 }
 assert.equal(tabs.length,l.seams.filter(j=>!j.hinge).length);
 assert.equal(pieces.flatMap(p=>p.score).length,seamCount+flapCount);
 for(const j of l.seams){
  const a=G.edge(faces.find(f=>f.name===j.faces[0]),j.ae),b=G.edge(faces.find(f=>f.name===j.faces[1]),j.be);
  near(dist(...a),dist(...b));
  const entries=labels.filter(t=>t.seam===j.code);
  if(j.hinge){assert.equal(entries.length,0);assert(a.every(v=>b.some(u=>same(v,u))));}
  else {assert.equal(entries.length,2);assert.equal(entries.filter(e=>e.tab).length,1);assert.equal(tabs.filter(t=>t.seam===j.code).length,1);}
  if(j.kind==='fixed')assert(j.hinge,'closure hinge separated');
 }
 if(t.id==='separate-lid'){
  const base=faces.find(f=>f.name==='Bottom'),lid=faces.find(f=>f.name==='Lid Bottom');
  near(lid.w-s.thickness,base.w+s.thickness+2*s.clearance);near(lid.h-s.thickness,base.h+s.thickness+2*s.clearance);
  near(faces.find(f=>f.name==='Lid Front').h,s.lidDepth+s.thickness/2);
 }
 if(t.id==='sleeve-box'){
  const base=faces.find(f=>f.name==='Bottom'),front=faces.find(f=>f.name==='Front');
  near(faces.find(f=>f.name==='Sleeve top').w-s.thickness,base.w+s.thickness+2*s.clearance);
  near(faces.find(f=>f.name==='Sleeve right').w-s.thickness,front.h+s.thickness/2+2*s.clearance);
  near(faces.find(f=>f.name==='Sleeve top').h,base.h+s.thickness);
 }
 count++;return l;
}
for(const t of G.templates.slice(1)){
 const l=test(t);if(process.argv[2])fs.writeFileSync(process.argv[2]+'/'+t.id+'.zip',G.exportZip(l));
 test(t,{width:55,depth:38,height:45,tuckDepth:10,dustDepth:12,tab:5,mode:'Single piece',sheet:'A3'});
 test(t,{mode:'Individual panels'});
 test(t,{width:65,depth:50,height:90,dustDepth:15,tab:6,dimension:'External',thickness:.9,clearance:1.2,sheet:'Letter'});
 test(t,{width:75,depth:55,height:85,dustDepth:18,tab:6,dimension:'Internal',thickness:.7,clearance:.2,sheet:'Cricut 12 × 12 in'});
 test(t,{width:130,depth:95,height:140,tab:8,sheet:'A3',orientation:'Landscape'});
}
for(const id of ['separate-lid','sleeve-box'])assert.throws(()=>G.templates.find(t=>t.id===id).build({clearance:-1}),/clearance/);
for(const id of ['hinged-lid','tuck-end']){
 const t=G.templates.find(t=>t.id===id);assert.throws(()=>t.build({dustDepth:75}),/Dust flap/);assert.throws(()=>t.build({tuckDepth:200}),/Tuck depth/);
}
assert.throws(()=>G.templates.find(t=>t.id==='separate-lid').build({lidDepth:0}),/Lid wall depth/);
console.log(count+' new-template scenarios passed; 7 invalid-input checks.');
