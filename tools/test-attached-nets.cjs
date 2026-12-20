const assert=require('node:assert/strict'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js');
const pieces=l=>l.sheets.flatMap(s=>s.pieces),near=(a,b)=>assert(Math.abs(a-b)<1e-4,a+' != '+b),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
let n=0;
function check(l){
 n++;for(const sh of l.sheets){
  const bbs=[];
  for(const p of sh.pieces){
   const polygons=[...p.faces.map(f=>f.outline||f.poly),...p.tabs.map(t=>t.poly),...p.flaps.map(t=>t.poly)];
   const holes=(p.holes||[]).reduce((n,q)=>n+G.area(q),0);
   near(p.cut.reduce((n,q)=>n+G.area(q),0),polygons.reduce((n,q)=>n+G.area(q),0)+holes);
   for(const c of p.cut)near(dist(c[0],c.at(-1)),0);
   for(const q of [...p.cut,...p.score])for(const [x,y] of q)assert(x>=l.settings.margin-1e-6&&y>=l.settings.margin-1e-6&&x<=sh.width-l.settings.margin+1e-6&&y<=sh.height-l.settings.margin+1e-6);
   bbs.push(G.bounds(p.cut));
  }
  for(let i=0;i<bbs.length;i++)for(let j=i+1;j<bbs.length;j++){const a=bbs[i],b=bbs[j],g=l.settings.gap;assert(a.x+a.w+g<=b.x+1e-6||b.x+b.w+g<=a.x+1e-6||a.y+a.h+g<=b.y+1e-6||b.y+b.h+g<=a.y+1e-6);}
  if(l.settings.centreSheet){const b=G.bounds(sh.pieces.flatMap(p=>p.cut));near(b.x+b.w/2,sh.width/2);near(b.y+b.h/2,sh.height/2);}
  assert(!/NaN|Infinity/.test(G.svg(sh)));
 }
 return l;
}
for(const shape of ['Circle','Ellipse'])for(const roundClosure of ['Open top','Closed','Separate lid'])for(const optimisation of ['Easy assembly','Balanced','Save material']){
 const l=check(G.build({roundShape:shape,roundClosure,roundWidth:60,roundDepth:45,roundNotch:8,optimisation,centreSheet:true},'round-box'));
 assert.equal(l.pieceCount,roundClosure==='Separate lid'?2:1);
 for(const p of pieces(l)){
  assert(p.faces.some(f=>f.name.includes('wall')));
  for(const f of p.faces.filter(f=>!f.name.includes('wall'))){
   assert(f.outline&&f.outline.length>300);
   const a=f.outline[0],b=f.outline.at(-1);
   assert(dist(a,b)>1&&dist(a,b)<=6.001);
   assert(p.score.some(q=>q.length===2&&(dist(q[0],a)<1e-5&&dist(q[1],b)<1e-5||dist(q[0],b)<1e-5&&dist(q[1],a)<1e-5)));
   // Disc and glue tabs cannot overlap.
   for(const t of p.flaps)assert(!G.overlap(f.outline,t.poly));
  }
 }
}
const large=check(G.build({roundShape:'Ellipse',roundWidth:140,roundDepth:90,centreSheet:true},'round-box'));
assert(pieces(large).filter(p=>p.faces.some(f=>!f.name.includes('wall'))).every(p=>p.faces.length>=2));
const fallback=check(G.build({roundClosure:'Open top',sheet:'Custom',sheetWidth:80,sheetHeight:80,roundWidth:60},'round-box'));
assert(fallback.pieceCount>1);assert(pieces(fallback).every(p=>p.faces.length===1));
const individual=check(G.build({mode:'Individual panels'},'round-box'));assert.equal(individual.pieceCount,4);
const optout=check(G.build({preferAttached:false},'round-box'));assert.equal(optout.pieceCount,4);
for(const sides of [3,4,5,6,8])for(const boxStyle of ['Open top','Separate lid','Closed']){
 const l=check(G.buildPolygon({sides,boxStyle,width:60,depth:50,height:20,tab:4,optimisation:'Save material',sheet:'A3'}));
 const caps=pieces(l).filter(p=>p.faces.some(f=>/^(Lid )?(Bottom|Top)$/.test(f.name)));
 assert(caps.every(p=>p.faces.length>1));
 if(boxStyle==='Separate lid'&&sides<8)assert.equal(l.pieceCount,2);
}
const x=check(G.build({width:60,depth:50,height:80,tab:7,optimisation:'Save material'},'separate-lid'));
const y=check(G.build({width:60,depth:50,height:80,tab:7,optimisation:'Save material',preferAttached:false},'separate-lid'));
assert.equal(x.pieceCount,2);assert.equal(y.sheets.length,1);assert.equal(y.pieceCount,3);
for(const id of ['pillow-box','gift-bag','envelope'])assert.equal(check(G.build({optimisation:'Save material'},id)).pieceCount,1);
console.log(n+' connected-net scenarios passed; explicit panel mode and opt-out verified.');
