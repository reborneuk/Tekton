'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js');
const near=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-4,msg||a+' != '+b);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const eqPoint=(a,b)=>distance(a,b)<1e-6;
let count=0;
function verify(settings,expect={}){
 const l=G.build(settings),s=l.settings;
 if(expect.sheets)assert.equal(l.sheets.length,expect.sheets);
 if(expect.pieces)assert.equal(l.pieceCount,expect.pieces);
 const faces=[],tabs=[],labels=[],pieceByFace=new Map();
 for(const sh of l.sheets){
  const xml=G.svg(sh);assert(xml.includes('width="'+sh.width+'mm"'));assert(xml.includes('height="'+sh.height+'mm"'));assert(xml.includes('viewBox="0 0 '+sh.width+' '+sh.height+'"'));assert(xml.includes('id="cut"')&&xml.includes('id="score"'));
  const all=[];
  for(const p of sh.pieces){
   faces.push(...p.faces);tabs.push(...p.tabs);labels.push(...p.labels);
   p.faces.forEach(f=>pieceByFace.set(f.name,p.id));
   const polygons=[...p.faces.map(f=>f.poly),...p.tabs.map(t=>t.poly)];
   let cutArea=0;
   for(const c of p.cut){assert(eqPoint(c[0],c.at(-1)),'cut contour closed');cutArea+=G.area(c);}
   near(cutArea,polygons.reduce((a,b)=>a+G.area(b),0),'cut contour area equals material');
   for(const t of p.tabs){
    const [a,b,c,d]=t.poly;
    const length=distance(a,d),area=G.area(t.poly),taper=s.tab/Math.tan(s.angle*Math.PI/180);
    near(distance(b,c),length-2*taper,'taper angle');near(area,s.tab*(length-taper),'tab depth');
    assert(p.score.some(q=>(eqPoint(q[0],a)&&eqPoint(q[1],d))||(eqPoint(q[1],a)&&eqPoint(q[0],d))),'tab base scored');
   }
   for(const q of [...p.cut,...p.score,...polygons])for(const [x,y] of q){assert(x>=s.margin-1e-6&&x<=sh.width-s.margin+1e-6,'x outside sheet');assert(y>=s.margin-1e-6&&y<=sh.height-s.margin+1e-6,'y outside sheet');}
   for(const poly of polygons)all.push({poly,pid:p.id});
  }
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)assert(!G.overlap(all[i].poly,all[j].poly),'overlapping material');
 }
 assert.equal(faces.length,6);assert.equal(new Set(faces.map(f=>f.name)).size,6);
 const [w,d,h]=l.dimensions;
 for(const f of faces){const [a,b]=['Front','Back'].includes(f.name)?[w,h]:['Left','Right'].includes(f.name)?[d,h]:[w,d];near(f.w,a);near(f.h,b);near(G.area(f.poly),a*b);}
 assert.equal(l.seams.length,12);assert.equal(tabs.length,12-l.seams.filter(j=>j.hinge).length);
 for(const j of l.seams){
  const f=faces.find(f=>f.name===j.faces[0]),g=faces.find(f=>f.name===j.faces[1]);const a=G.edge(f,j.ae),b=G.edge(g,j.be);near(distance(...a),distance(...b),'matching seam lengths');
  const entries=labels.filter(t=>t.seam===j.code),tm=tabs.filter(t=>t.seam===j.code);
  if(j.hinge){assert.equal(entries.length,0);assert.equal(tm.length,0);assert.equal(pieceByFace.get(f.name),pieceByFace.get(g.name));assert(a.every(v=>b.some(u=>eqPoint(u,v))));}
  else{assert.equal(entries.length,2);assert.equal(entries.filter(t=>t.tab).length,1);assert.equal(tm.length,1);near(distance(tm[0].poly[0],tm[0].poly[3]),distance(...a));}
 }
 assert.equal(l.sheets.flatMap(sh=>sh.pieces).flatMap(p=>p.score).length,12,'all 12 box seams scored exactly once');
 assert(l.utilisation>0&&l.utilisation<=100+1e-6);
 count++;return l;
}
const base=verify({}, {sheets:2,pieces:2});
verify({width:30,depth:25,height:40},{sheets:1,pieces:1});
verify({width:30,depth:25,height:40,mode:'Single piece'},{pieces:1});
verify({mode:'Individual panels'},{pieces:6});
verify({width:180,depth:160,height:210},{sheets:6,pieces:6});
verify({sheet:'A3',orientation:'Landscape'});
verify({sheet:'Letter',orientation:'Portrait'});
verify({sheet:'Cricut 12 × 12 in'});
verify({sheet:'Cricut 12 × 24 in'});
verify({sheet:'Custom',sheetWidth:260,sheetHeight:390,margin:0,gap:0});
verify({width:100,depth:60,height:105,thickness:1,dimension:'External'});
verify({width:100,depth:60,height:105,thickness:1,dimension:'Internal'});
verify({angle:25,tab:5});verify({angle:80,tab:20});
assert.throws(()=>G.build({width:500}),/No valid layout/);
assert.throws(()=>G.build({mode:'Single piece'}),/No valid layout/);
assert.throws(()=>G.build({margin:150}),/Margins/);
assert.throws(()=>G.build({width:0}),/positive/);
assert.throws(()=>G.build({width:.1,thickness:.3,dimension:'External'}),/Thickness/);
assert.throws(()=>G.build({angle:0}),/angle/);
assert.throws(()=>G.build({width:NaN}),/finite/);
assert.throws(()=>G.build({width:5,depth:5,height:5,tab:10}),/No valid layout/);
let seed=2048;const random=()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
for(let i=0;i<30;i++)verify({width:35+random()*105,depth:35+random()*105,height:35+random()*105,tab:3+random()*7,angle:40+random()*35,margin:random()*8,gap:random()*5,thickness:random(),dimension:i%2?'Internal':'External',sheet:i%3?'A4':'A3',mode:i%5?'Automatic':'Individual panels'});
assert.deepEqual(G.build(),base,'repeatable layout');
if(process.argv[2])fs.writeFileSync(process.argv[2],G.exportZip(base));
console.log(count+' successful geometry/layout scenarios; 8 invalid-input checks; deterministic output.');
