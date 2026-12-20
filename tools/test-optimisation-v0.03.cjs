'use strict';
const assert=require('node:assert/strict'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js'),fs=require('node:fs');
const modes=['Easy assembly','Save material','Balanced'],near=(a,b)=>assert.ok(Math.abs(a-b)<1e-4,a+' != '+b);
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),pts=(l)=>l.sheets.flatMap(s=>s.pieces);
let count=0;
function checked(t,s){
 const l=t.build({preferAttached:false,...s}),pieces=pts(l),faces=pieces.flatMap(p=>p.faces),tabs=pieces.flatMap(p=>p.tabs),flaps=pieces.flatMap(p=>p.flaps);
 assert.equal(pieces.length,l.pieceCount);assert.equal(faces.length,new Set(faces.map(f=>f.id)).size);
 for(const sh of l.sheets){
  const all=[];
  for(const p of sh.pieces){
   const polygons=[...p.faces.map(f=>f.poly),...p.tabs.map(t=>t.poly),...p.flaps.map(f=>f.poly)];
   near(p.cut.reduce((n,c)=>n+G.area(c),0),polygons.reduce((n,c)=>n+G.area(c),0));
   for(const c of p.cut)near(dist(c[0],c.at(-1)),0);
   for(const poly of [...polygons,...p.cut,...p.score])for(const [x,y] of poly)assert(x>=l.settings.margin-1e-6&&y>=l.settings.margin-1e-6&&x<=sh.width-l.settings.margin+1e-6&&y<=sh.height-l.settings.margin+1e-6);
   all.push(...polygons);
  }
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)assert(!G.overlap(all[i],all[j]));
 }
 for(const j of l.seams){
  const a=G.edge(faces.find(f=>f.id===j.a),j.ae),b=G.edge(faces.find(f=>f.id===j.b),j.be);
  near(dist(...a),dist(...b));
  if(j.hinge){assert(a.every(v=>b.some(u=>dist(v,u)<1e-6)));assert(!tabs.some(t=>t.seam===j.code));}
  else assert.equal(tabs.filter(t=>t.seam===j.code).length,1);
  if(j.kind==='fixed')assert(j.hinge);
 }
 assert.equal(pieces.flatMap(p=>p.score).length,l.seams.length+flaps.length);
 count++;return l;
}
const lid=G.templates.find(t=>t.id==='separate-lid');
const sample=checked(lid,{});
assert.equal(sample.settings.optimisation,'Easy assembly');assert.equal(sample.sheets.length,2);assert.equal(sample.pieceCount,3);
assert.equal(sample.netStyles.Lid,'cross');
const lidPieces=pts(sample).filter(p=>p.faces.some(f=>f.component==='Lid'));assert.equal(lidPieces.length,1);assert.equal(lidPieces[0].faces.length,5);
assert.equal(sample.seams.filter(j=>!j.hinge&&j.faces.every(f=>f.startsWith('Lid '))).length,4);
if(process.argv[2])fs.writeFileSync(process.argv[2],G.exportZip(sample));
const s={width:60,depth:50,height:80,tab:7};
const easy=checked(lid,{...s,optimisation:modes[0]}),save=checked(lid,{...s,optimisation:modes[1]}),balanced=checked(lid,{...s,optimisation:modes[2]});
assert.equal(easy.pieceCount,2);assert.equal(easy.sheets.length,2);assert.equal(save.sheets.length,1);assert.equal(save.pieceCount,3);
assert.equal(balanced.pieceCount,2);assert.equal(balanced.sheets.length,2);
assert.equal(checked(lid,{height:20,mode:'Single piece'}).pieceCount,2);
for(const t of G.templates)for(const dims of [{},{width:65,depth:50,height:90,tab:6,dustDepth:15,dimension:'External',thickness:.8}]){
 const layouts=modes.map(optimisation=>checked(t,{...dims,optimisation}));
 assert(layouts[0].pieceCount<=layouts[1].pieceCount);
 assert(layouts[1].sheets.length<=layouts[0].sheets.length);
 assert(layouts[2].sheets.length+layouts[2].pieceCount<=Math.min(...layouts.slice(0,2).map(l=>l.sheets.length+l.pieceCount)));
}
assert.deepEqual(lid.build({preferAttached:false}),sample);
assert.throws(()=>lid.build({optimisation:'Unknown'}),/optimisation/);
console.log(count+' optimisation scenarios passed, including intact lid and deliberate one-sheet/extra-join trade-off.');
