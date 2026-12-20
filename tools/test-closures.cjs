const assert=require('node:assert/strict'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js'),old=null;
const near=(a,b)=>assert(Math.abs(a-b)<1e-4,a+' != '+b),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const standard={width:80,depth:60,height:50,tab:5,tuckDepth:10,dustDepth:12};
const pieces=l=>l.sheets.flatMap(s=>s.pieces);
let count=0;
function check(l){
 count++;const pp=pieces(l),s=l.settings,faces=pp.flatMap(p=>p.faces),tabs=pp.flatMap(p=>p.tabs);
 assert.equal(pp.length,l.pieceCount);
 assert.equal(new Set(faces.map(f=>f.id)).size,faces.length);
 for(const sh of l.sheets){
  const all=[];
  for(const p of sh.pieces){
   const polys=[...p.faces.map(f=>f.poly),...p.flaps.map(f=>f.poly),...p.tabs.map(f=>f.poly)];
   near(p.cut.reduce((n,c)=>n+G.area(c),0),polys.reduce((n,c)=>n+G.area(c),0)-(p.removedArea||0));
   for(const c of p.cut)near(dist(c[0],c.at(-1)),0);
   for(const q of [...p.cut,...p.score,...(p.slits||[]),...polys])for(const [x,y] of q)assert(x>=s.margin-1e-6&&y>=s.margin-1e-6&&x<=sh.width-s.margin+1e-6&&y<=sh.height-s.margin+1e-6,'out of bounds');
   all.push(...polys);
   for(const slit of p.slits||[])assert(slit.length===2&&dist(...slit)>0);
   assert.equal(p.flaps.filter(f=>f.slit).length,(p.slits||[]).length);
  }
  if(s.centreSheet){const b=G.bounds(sh.pieces.flatMap(p=>p.cut));near(b.x+b.w/2,sh.width/2);near(b.y+b.h/2,sh.height/2);}
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)assert(!G.overlap(all[i],all[j]),'material overlap');
  const svg=G.svg(sh),cut=svg.split('<g id="cut"')[1].split('</g>')[0];
  assert.equal((cut.match(/<path d="/g)||[]).length,sh.pieces.reduce((n,p)=>n+p.cut.length+(p.slits||[]).length,0));
  assert.equal((cut.match(/ Z"\/>/g)||[]).length,sh.pieces.reduce((n,p)=>n+p.cut.length,0),'slits must remain open');
 }
 for(const j of l.seams){
  const a=G.edge(faces.find(f=>f.id===j.a),j.ae),b=G.edge(faces.find(f=>f.id===j.b),j.be);near(dist(...a),dist(...b));
  if(j.hinge)assert(a.every(v=>b.some(u=>dist(v,u)<1e-6)));else assert.equal(tabs.filter(t=>t.seam===j.code).length,1);
 }
 assert.equal(pp.flatMap(p=>p.score).length,l.seams.length+pp.flatMap(p=>p.flaps).length+pp.flatMap(p=>p.flaps).filter(f=>f.fold).length);
 return l;
}
for(const boxStyle of ['Closed','Open top','Hinged lid','Tuck lid','Glued flaps','Interlocking flaps'])for(const baseStyle of G.baseStyles){
 const l=check(G.buildPolygon({...standard,boxStyle,baseStyle,centreSheet:true})),f=pieces(l).flatMap(p=>p.flaps);
 const expected=+(boxStyle==='Interlocking flaps')+(baseStyle==='Interlocking flaps');
 assert.equal(f.filter(t=>t.slit).length,expected);
 assert.equal(f.filter(t=>t.fold).length,expected);
 for(const t of f.filter(t=>t.slit))near(dist(...t.slit),l.settings.lockWidth+2*l.settings.clearance);
 for(const t of f.filter(t=>t.fold))near(dist(...t.fold),l.settings.lockWidth);
}
for(const sides of [3,4,5,6,8])for(const flapShape of ['Straight','Tapered','Rounded']){
 const l=check(G.buildPolygon({...standard,sides,flapShape,baseStyle:'Tuck flap',boxStyle:'Tuck lid',dustFlaps:'Off',centreSheet:true}));
 const f=pieces(l).flatMap(p=>p.flaps);assert.equal(f.length,2);
 assert(f.every(t=>flapShape==='Rounded'?t.poly.length>8:t.poly.length===4));
}
for(const sides of [3,4,5,6,8]){
 const l=check(G.buildPolygon({...standard,sides,boxStyle:'Separate lid',thumbNotch:10,centreSheet:true}));
 assert.equal(pieces(l).flatMap(p=>p.faces).filter(f=>f.outline).length,1);
 const p=pieces(l).find(p=>p.removedArea);assert(p.removedArea>38&&p.removedArea<40);
}
for(const t of G.templates){
 const a=t.build(),b=check(t.build({centreSheet:true}));assert.equal(a.sheets.length,b.sheets.length);assert.equal(a.pieceCount,b.pieceCount);
 near(a.utilisation,b.utilisation);
 for(let i=0;i<a.sheets.length;i++){
  const aa=a.sheets[i],bb=b.sheets[i],x=G.bounds(aa.pieces.flatMap(p=>p.cut)),y=G.bounds(bb.pieces.flatMap(p=>p.cut));
  for(let j=0;j<aa.pieces.length;j++)for(const k of ['cut','score'])for(let m=0;m<aa.pieces[j][k].length;m++)for(let n=0;n<aa.pieces[j][k][m].length;n++){
   near(bb.pieces[j][k][m][n][0]-aa.pieces[j][k][m][n][0],y.x-x.x);near(bb.pieces[j][k][m][n][1]-aa.pieces[j][k][m][n][1],y.y-x.y);
  }
 }
}
for(const opts of [{sides:5,boxStyle:'Glued flaps'},{sides:6,baseStyle:'Interlocking flaps'},{boxStyle:'Interlocking flaps',lockWidth:100},{boxStyle:'Interlocking flaps',flapOverlap:2},{boxStyle:'Glued flaps',flapOverlap:0},{boxStyle:'Separate lid',thumbNotch:100},{boxStyle:'Separate lid',baseStyle:'Open'},{boxStyle:'Tuck lid',flapShape:'Tapered',flapAngle:10,tuckDepth:40}])assert.throws(()=>G.buildPolygon({...standard,...opts}));
console.log(count+' closure/centring scenarios passed; 8 incompatible-input checks.');
