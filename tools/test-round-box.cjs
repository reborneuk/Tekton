const assert=require('node:assert/strict'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js');
const near=(a,b,t=1e-5)=>assert(Math.abs(a-b)<t,a+' != '+b),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
let count=0;
function check(input){
 count++;const l=G.build({preferAttached:false,...input},'round-box'),s=l.settings,pp=l.sheets.flatMap(s=>s.pieces),faces=pp.flatMap(p=>p.faces);
 assert.equal(pp.length,l.pieceCount);assert.equal(new Set(faces.map(f=>f.id)).size,faces.length);
 for(const sh of l.sheets){
  const bbs=[];
  for(const p of sh.pieces){
   const actual=p.cut.reduce((n,c)=>n+G.area(c),0);
   const expected=[...p.faces.map(f=>f.outline||f.poly),...p.flaps.map(f=>f.poly),...p.tabs.map(t=>t.poly)].reduce((n,q)=>n+G.area(q),0);
   near(actual,expected);
   for(const q of p.cut)near(dist(q[0],q.at(-1)),0);
   for(const q of [...p.cut,...p.score])for(const [x,y] of q)assert(Number.isFinite(x)&&Number.isFinite(y)&&x>=s.margin-1e-6&&y>=s.margin-1e-6&&x<=sh.width-s.margin+1e-6&&y<=sh.height-s.margin+1e-6,'out of bounds');
   bbs.push(G.bounds(p.cut));
   const f=p.faces[0],wall=f.name.includes('wall');
   if(wall){assert.equal(p.tabs.length,1);assert(p.flaps.length>=3);assert.equal(p.score.length, f.component==='Body'&&s.roundClosure==='Closed'?3:2);}
   else {assert(p.cut[0].length>360);assert.equal(p.score.length,0);}
  }
  for(let i=0;i<bbs.length;i++)for(let j=i+1;j<bbs.length;j++){const a=bbs[i],b=bbs[j];assert(a.x+a.w+s.gap<=b.x+1e-6||b.x+b.w+s.gap<=a.x+1e-6||a.y+a.h+s.gap<=b.y+1e-6||b.y+b.h+s.gap<=a.y+1e-6);}
  if(s.centreSheet){const b=G.bounds(sh.pieces.flatMap(p=>p.cut));near(b.x+b.w/2,sh.width/2);near(b.y+b.h/2,sh.height/2);}
  const svg=G.svg(sh);assert(!/Infinity|NaN/.test(svg));assert(svg.includes('id="cut"'));
 }
 let W=s.roundWidth,D=s.roundShape==='Circle'?W:s.roundDepth,t=s.roundThickness,k=s.dimension==='Internal'?t/2:-t/2;
 // Independent midpoint perimeter integration.
 let perimeter=0;const N=16384;for(let i=0;i<N;i++){const a=2*Math.PI*(i+.5)/N;perimeter+=Math.hypot(W/2*Math.sin(a),D/2*Math.cos(a))*2*Math.PI/N;}
 const wallLen=c=>faces.filter(f=>f.component===c&&f.name.includes('wall')).reduce((n,f)=>n+f.w,0);
 near(wallLen('Body'),perimeter+2*Math.PI*k,1e-4);
 const base=faces.find(f=>f.name==='Body base');
 near(base.w,W+2*k-t);near(base.h,D+2*k-t);
 if(s.roundClosure==='Separate lid'){
  const lid=faces.find(f=>f.name==='Lid top');
  near(lid.w,W+2*(k+t+s.roundClearance)-t);near(lid.h,D+2*(k+t+s.roundClearance)-t);
  near(lid.w-(W+2*k+t),2*s.roundClearance);near(lid.h-(D+2*k+t),2*s.roundClearance);
  near(wallLen('Lid'),wallLen('Body')+2*Math.PI*(t+s.roundClearance));
  assert.equal(faces.filter(f=>f.outline).length,s.roundNotch>0?1:0);
 }
 const codes=l.seams.map(j=>j.code);assert.equal(new Set(codes).size,codes.length);
 for(const c of codes){assert.equal(pp.flatMap(p=>p.tabs).filter(t=>t.seam===c).length,1);assert.equal(pp.flatMap(p=>p.labels).filter(t=>t.seam===c).length,2);}
 assert(G.exportZip(l).length>0);
 return l;
}
for(const roundShape of ['Circle','Ellipse'])for(const roundClosure of ['Open top','Separate lid','Closed'])for(const dimension of ['Internal','External'])for(const centreSheet of [false,true]){
 const l=check({roundShape,roundClosure,dimension,centreSheet,roundWidth:65,roundDepth:43,roundThickness:.6,roundNotch:8});
 assert.equal(l.pieceCount,roundClosure==='Open top'?2:roundClosure==='Separate lid'?4:3);
}
for(const optimisation of ['Easy assembly','Balanced','Save material']){
 const l=check({roundShape:'Ellipse',roundClosure:'Separate lid',roundWidth:140,roundDepth:90,roundNotch:12,optimisation,centreSheet:true});
 assert(l.pieceCount>=6);
}
for(const mode of ['Single piece','Individual panels'])check({roundClosure:'Separate lid',mode,roundWidth:50,roundNotch:8});
for(const o of [{roundWidth:0},{roundShape:'Ellipse',roundWidth:100,roundDepth:8},{roundRimTab:80},{roundPitch:.1},{roundClosure:'Separate lid',roundNotch:40},{roundClosure:'Separate lid',roundClearance:-1},{roundWidth:400},{roundWidth:100,mode:'Single piece'},{roundShape:'Ellipse',dimension:'External',roundWidth:100,roundDepth:20,roundThickness:3}])
 assert.throws(()=>G.build(o,'round-box'));
console.log(count+' circular/elliptical layout scenarios and 9 invalid inputs passed.');
