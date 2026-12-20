const assert=require('node:assert/strict'),G=require('../src/renderer/public/craft/craft-geometry-v0.03.js');
const near=(a,b)=>assert(Math.abs(a-b)<1e-5,a+' != '+b),dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const pieces=l=>l.sheets.flatMap(s=>s.pieces);
let count=0;
function properCross(a,b,c,d){
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 return cross(a,b,c)*cross(a,b,d)<-1e-9&&cross(c,d,a)*cross(c,d,b)<-1e-9;
}
function check(l){
 count++;const s=l.settings,pp=pieces(l);assert.equal(pp.length,l.pieceCount);
 assert.equal(new Set(pp.flatMap(p=>p.faces).map(f=>f.id)).size,pp.flatMap(p=>p.faces).length);
 let material=0;
 for(const sh of l.sheets){
  const boxes=[];
  for(const p of sh.pieces){
   const holes=p.holes||[],ha=holes.reduce((n,q)=>n+G.area(q),0);
   const expected=[...p.faces.map(f=>f.outline||f.poly),...p.tabs.map(t=>t.poly),...p.flaps.map(f=>f.poly)].reduce((n,q)=>n+G.area(q),0)-ha;
   const actual=p.cut.reduce((n,q)=>n+G.area(q),0)-2*ha;
   near(actual,expected);material+=actual;
   for(const q of p.cut){
    near(dist(q[0],q.at(-1)),0);
    for(let i=0;i<q.length-1;i++)for(let j=i+2;j<q.length-1;j++)assert(!properCross(q[i],q[i+1],q[j],q[j+1]),'self-intersection');
   }
   for(const q of [...p.cut,...p.score])for(const [x,y] of q)assert(Number.isFinite(x)&&Number.isFinite(y)&&x>=s.margin-1e-6&&y>=s.margin-1e-6&&x<=sh.width-s.margin+1e-6&&y<=sh.height-s.margin+1e-6,'out of bounds');
   const b=G.bounds(p.cut);boxes.push(b);
   for(const hole of holes){assert(p.cut.some(q=>q.length===hole.length+1&&q.slice(0,-1).every((v,i)=>dist(v,hole[i])<1e-6)));}
   assert(p.score.length>0);
  }
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
   const a=boxes[i],b=boxes[j];assert(a.x+a.w+s.gap<=b.x+1e-6||b.x+b.w+s.gap<=a.x+1e-6||a.y+a.h+s.gap<=b.y+1e-6||b.y+b.h+s.gap<=a.y+1e-6,'packed parts overlap');
  }
  if(s.centreSheet){const b=G.bounds(sh.pieces.flatMap(p=>p.cut));near(b.x+b.w/2,sh.width/2);near(b.y+b.h/2,sh.height/2);}
  const svg=G.svg(sh);assert(svg.includes('id="cut"')&&svg.includes('id="score"')&&!/NaN|Infinity/.test(svg));assert.equal((svg.split('id="cut"')[1].split('</g>')[0].match(/ Z"\/>/g)||[]).length,sh.pieces.reduce((n,p)=>n+p.cut.length,0));
 }
 near(l.utilisation,100*material/l.sheets.reduce((n,s)=>n+s.width*s.height,0));
 assert(G.exportZip(l).length>0);return l;
}
const build=(id,o)=>check(G.buildDecorative(o,id));
const modes=['Automatic','Single piece','Individual panels'];
for(const mode of modes)for(const pillowEnds of ['Tuck both ends','Glue one end'])for(const centreSheet of [false,true]){
 const l=build('pillow-box',{mode,pillowEnds,centreSheet,pillowWidth:90,pillowLength:105,pillowDepth:32,pillowNotch:14});
 assert.equal(l.pieceCount,mode==='Individual panels'?2:1);
 assert.equal(pieces(l).flatMap(p=>p.score).filter(q=>q.length>20).length,4);
}
const big=build('pillow-box',{pillowWidth:140,pillowLength:170,pillowDepth:36,pillowNotch:12,centreSheet:true});
assert.equal(big.pieceCount,2);assert.throws(()=>G.buildDecorative({pillowWidth:140,pillowLength:170,pillowDepth:36,mode:'Single piece'},'pillow-box'));
for(const bagBase of ['Glued flaps','Glued panel'])for(const bagHandle of ['None','Cord holes','Hand slot'])for(const mode of modes){
 const l=build('gift-bag',{mode,bagBase,bagHandle,centreSheet:true});const p=pieces(l);
 const holes=p.flatMap(p=>p.holes||[]);
 assert.equal(holes.length,bagHandle==='None'?0:bagHandle==='Cord holes'?8:4);
 if(mode==='Individual panels')assert.equal(p.length,bagBase==='Glued panel'?5:4);
 assert(p.flatMap(p=>p.score).some(q=>dist(...q)>100));
}
for(const bagRim of [0,18])for(const bagHoleOffset of [9,28]){
 const l=build('gift-bag',{bagRim,bagHoleOffset,bagHandle:'Cord holes',centreSheet:true});assert.equal(pieces(l).flatMap(p=>p.holes||[]).length,bagRim&&bagHoleOffset===9?8:4);
}
for(const envShape of ['Pointed','Straight','Rounded'])for(const envDepth of [0,12])for(const mode of modes){
 const l=build('envelope',{envShape,envDepth,mode,envNotch:18,centreSheet:true});assert.equal(l.pieceCount,mode==='Individual panels'?2:1);
 assert.equal(pieces(l).flatMap(p=>p.faces).filter(f=>f.name==='Pocket front').length,1);
 if(envDepth)assert(pieces(l).flatMap(p=>p.faces).filter(f=>f.name.includes('gusset')).length===4);
}
const env=build('envelope',{envWidth:170,envHeight:115,envFlap:60,envSide:10,envDepth:4,centreSheet:true});assert.equal(env.pieceCount,2);
for(const [id,o] of [
 ['pillow-box',{pillowDepth:80}],['pillow-box',{pillowNotch:28}],['pillow-box',{pillowWidth:0}],
 ['gift-bag',{bagHoleOffset:17}],['gift-bag',{bagSlotWidth:90,bagHandle:'Hand slot'}],['gift-bag',{bagRim:80}],
 ['gift-bag',{bagDepth:10,bagOverlap:20}],['envelope',{envFlap:100}],['envelope',{envDepth:-1}],['envelope',{envSide:65}],['envelope',{envNotch:100}]
])assert.throws(()=>G.buildDecorative(o,id),id+' '+JSON.stringify(o));
console.log(count+' decorative geometry/layout scenarios, 12 invalid or impossible inputs passed.');
