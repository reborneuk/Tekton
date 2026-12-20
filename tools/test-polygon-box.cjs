const assert=require('node:assert/strict'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-4,a+' != '+b),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function check(l){
 const p=l.sheets.flatMap(s=>s.pieces),faces=p.flatMap(p=>p.faces),tabs=p.flatMap(p=>p.tabs),flaps=p.flatMap(p=>p.flaps),s=l.settings;
 assert.equal(p.length,l.pieceCount);assert.equal(faces.length,new Set(faces.map(f=>f.id)).size);
 for(const sh of l.sheets){
  const all=[];
  for(const piece of sh.pieces){
   const polygons=[...piece.faces.map(f=>f.poly),...piece.tabs.map(t=>t.poly),...piece.flaps.map(t=>t.poly)];
   near(piece.cut.reduce((sum,c)=>sum+G.area(c),0),polygons.reduce((sum,c)=>sum+G.area(c),0));
   for(const c of piece.cut)near(dist(c[0],c.at(-1)),0);
   for(const q of [...piece.cut,...piece.score,...polygons])for(const [x,y] of q)assert(x>=s.margin-1e-6&&y>=s.margin-1e-6&&x<=sh.width-s.margin+1e-6&&y<=sh.height-s.margin+1e-6,'out of bounds');
   all.push(...polygons);
  }
  for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++)assert(!G.overlap(all[i],all[j]),'material overlap');
 }
 for(const j of l.seams){
  const a=G.edge(faces.find(f=>f.id===j.a),j.ae),b=G.edge(faces.find(f=>f.id===j.b),j.be);near(dist(...a),dist(...b));
  if(j.hinge){assert(a.every(v=>b.some(u=>dist(v,u)<1e-6)));assert(!tabs.some(t=>t.seam===j.code));}
  else assert.equal(tabs.filter(t=>t.seam===j.code).length,1);
  if(j.kind==='fixed')assert(j.hinge);
 }
 assert.equal(p.flatMap(p=>p.score).length,l.seams.length+flaps.length);
 assert.equal(tabs.length,l.seams.filter(j=>!j.hinge).length);
 assert(G.svg(l.sheets[0]).includes('id="score"'));
 assert(G.exportZip(l).length>0);
 return l;
}
let count=0;
for(const sides of [3,4,5,6,8,12])for(const boxStyle of ['Open top','Separate lid','Closed','Hinged lid','Tuck lid']){
 const l=check(G.buildPolygon({sides,boxStyle,width:80,depth:65,height:50,tab:5,tuckDepth:10,dustDepth:12}));count++;
 const faces=l.sheets.flatMap(s=>s.pieces.flatMap(p=>p.faces));assert.equal(faces.length,(boxStyle==='Separate lid'?2*(sides+1):sides+(boxStyle==='Open top'?1:2)));
 if(boxStyle==='Separate lid'){
  const a=faces.find(f=>f.name==='Bottom'),b=faces.find(f=>f.name==='Lid Bottom');
  // The width/depth offsets must be positive, even on stretched polygons.
  assert(b.w>a.w);assert(b.h>a.h);
 }
}
for(const sides of [3,5,6,12])for(const mode of ['Single piece','Individual panels','Automatic']){
 const high=sides===12&&mode==='Single piece'?{width:80,depth:80,height:30,lidDepth:20,tab:2,angle:25}:{};
 const l=check(G.buildPolygon({sides,boxStyle:'Separate lid',width:55,depth:45,height:24,lidDepth:10,tab:3,mode,sheet:'A3',thickness:.6,clearance:.7,...high}));count++;
 if(mode==='Single piece')assert.equal(l.pieceCount,2);
 if(mode==='Individual panels')assert.equal(l.pieceCount,2*(sides+1));
}
for(const optimisation of ['Easy assembly','Save material','Balanced']){
 check(G.buildPolygon({sides:6,boxStyle:'Separate lid',width:120,depth:85,height:95,tab:6,optimisation}));count++;
}
for(const [style,id] of [['Closed','rectangular-box'],['Open top','open-top'],['Separate lid','separate-lid'],['Tuck lid','hinged-lid'],['Tuck end','tuck-end']]){
 const p=G.buildPolygon({boxStyle:style}),l=G.build({boxStyle:style},id);
 assert.deepEqual(p.sheets,l.sheets);count++;
}
for(const s of [{sides:2},{sides:3.5},{sides:13},{sides:5,boxStyle:'Tuck end'},{sides:6,boxStyle:'Separate lid',clearance:-1},{sides:6,dimension:'External',thickness:200}])assert.throws(()=>G.buildPolygon(s));
console.log(count+' polygon scenarios passed; original rectangular nets unchanged.');
