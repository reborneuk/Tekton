/* Tekton Craft 0.08 - independent millimetre geometry engine. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.CraftGeometry=api;})(globalThis,function(){
'use strict';
const EPS=1e-7;
const presets={'A4':[210,297],'A3':[297,420],'Letter':[215.9,279.4],'Cricut 12 × 12 in':[304.8,304.8],'Cricut 12 × 24 in':[304.8,609.6],'Custom':null};
const params=[
 {key:'width',label:'Width',value:100},{key:'depth',label:'Depth',value:60},{key:'height',label:'Height',value:105},
 {key:'thickness',label:'Card thickness',value:0.3},{key:'tab',label:'Glue tab width',value:10},{key:'angle',label:'Tab taper angle',value:45,angle:true}
];
const defaults={preferAttached:true,centreSheet:false,baseStyle:'Automatic',flapShape:'Original',flapAngle:45,flapRadius:3,dustFlaps:'Automatic',flapOverlap:8,lockWidth:15,lockDepth:4,thumbNotch:0,sides:4,boxStyle:'Closed',lidDepth:25,clearance:0.5,tuckDepth:15,dustDepth:20,width:100,depth:60,height:105,thickness:.3,tab:10,angle:45,dimension:'Internal',sheet:'A4',sheetWidth:210,sheetHeight:297,orientation:'Auto',margin:5,gap:3,mode:'Automatic',optimisation:'Easy assembly'};
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
function bounds(polys){let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;for(const p of polys)for(const v of p){x=Math.min(x,v[0]);y=Math.min(y,v[1]);r=Math.max(r,v[0]);b=Math.max(b,v[1]);}return {x,y,w:r-x,h:b-y};}
const edges=['N','E','S','W'];
const faceEdges=f=>f.edgeNames||edges;
function edge(f,e){let i=faceEdges(f).indexOf(e);return [f.poly[i],f.poly[(i+1)%f.poly.length]];}
function convexOverlap(a,b){ // SAT: positive interior overlap; touching is allowed
 for(const p of [a,b])for(let i=0;i<p.length;i++){let u=p[i],v=p[(i+1)%p.length],nx=v[1]-u[1],ny=u[0]-v[0],l=Math.hypot(nx,ny);if(l<EPS)continue;nx/=l;ny/=l;
 const project=q=>q.map(z=>z[0]*nx+z[1]*ny),A=project(a),B=project(b);
 if(Math.max(...A)<=Math.min(...B)+EPS||Math.max(...B)<=Math.min(...A)+EPS)return false;}
 return true;
}
function triangles(p){
 const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const sign=Math.sign(p.reduce((n,a,i)=>n+a[0]*p[(i+1)%p.length][1]-a[1]*p[(i+1)%p.length][0],0));
 if(p.every((a,i)=>sign*turn(a,p[(i+1)%p.length],p[(i+2)%p.length])>=-EPS))return [p];
 const q=p.slice(),out=[];while(q.length>3){let found=false;for(let i=0;i<q.length;i++){const a=q[(i+q.length-1)%q.length],b=q[i],c=q[(i+1)%q.length];if(sign*turn(a,b,c)<=EPS)continue;if(q.some(v=>v!==a&&v!==b&&v!==c&&sign*turn(a,b,v)>=-EPS&&sign*turn(b,c,v)>=-EPS&&sign*turn(c,a,v)>=-EPS))continue;out.push([a,b,c]);q.splice(i,1);found=true;break;}if(!found)return [p];}out.push(q);return out;
}
function overlap(a,b){if(!convexOverlap(a,b))return false;return triangles(a).some(x=>triangles(b).some(y=>convexOverlap(x,y)));}
function geometry(s,id='rectangular-box',variant={}){
 const k=s.dimension==='Internal'?s.thickness:-s.thickness,t=s.thickness;
 const openHeight=['open-top','separate-lid','sleeve-box'].includes(id);
 const [w,d,h]=[s.width+k,s.depth+k,s.height+(openHeight?k/2:k)];
 if(Math.min(w,d,h)<=EPS)throw Error('Thickness leaves no usable panel dimension.');
 const faces=[],seams=[],flaps=[],fitNotes=[];let hingeCount=0;
 function face(name,x,y,w,h,component){const f={id:faces.length,name,w,h,poly:rect(x,y,w,h),component};faces.push(f);return f.id;}
 function seam(a,ae,b,be,kind='glue'){seams.push({a,ae,b,be,kind});}
 function flap(f,e,depth,name){
  const [a,b]=edge(faces[f],e),dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l;
  const taper=Math.min(depth*.3,l*.2);
  flaps.push({face:f,edge:e,name,poly:[a,[a[0]+ux*taper+uy*depth,a[1]+uy*taper-ux*depth],[b[0]-ux*taper+uy*depth,b[1]-uy*taper-ux*depth],b]});
 }
 function carton(W,D,H,kind,prefix='',component='Body',offset=0){
  // Cross net: all four walls hinge directly to the floor. The corner
  // seams remain gluable, with original panel edge identities preserved.
  if(variant[component]==='cross'&&['tray','sealed','hinged'].includes(kind)){
   const f=face(prefix+'Front',offset,-H,W,H,component),r=face(prefix+'Right',0,0,D,H,component),
    b=face(prefix+'Back',0,0,W,H,component),l=face(prefix+'Left',0,0,D,H,component);
   const poly=(id,vertices)=>{faces[id].poly=vertices.map(([x,y])=>[x+offset,y]);};
   poly(r,[[W+H,0],[W+H,D],[W,D],[W,0]]);
   poly(b,[[W,D+H],[0,D+H],[0,D],[W,D]]);
   poly(l,[[-H,D],[-H,0],[0,0],[0,D]]);
   let top=null;
   if(kind==='sealed')top=face(prefix+'Top',offset,D+H,W,D,component);
   else if(kind==='hinged'){
    top=face(prefix+'Lid',0,0,W,D,component);
    poly(top,[[W,D+H+D],[0,D+H+D],[0,D+H],[W,D+H]]);
    flap(top,'N',s.tuckDepth,'Tuck flap');
    for(const side of [r,l])flap(side,'N',s.dustDepth,'Dust flap');
   }
   const bottom=face(prefix+'Bottom',offset,0,W,D,component);
   seam(f,'S',bottom,'N','optional');seam(r,'S',bottom,'E','optional');
   seam(b,'S',bottom,'S','optional');seam(l,'S',bottom,'W','optional');
   if(kind==='sealed')seam(b,'N',top,'N','optional');
   if(kind==='hinged')seam(b,'N',top,'S','fixed');
   seam(f,'E',r,'W');seam(r,'E',b,'W');seam(b,'E',l,'W');seam(l,'E',f,'W');
   if(kind==='sealed'){seam(f,'N',top,'S');seam(r,'N',top,'E');seam(l,'N',top,'W');}
   return;
  }
  const f=face(prefix+'Front',offset,0,W,H,component), r=face(prefix+'Right',offset+W,0,D,H,component),
  b=face(prefix+'Back',offset+W+D,0,W,H,component), l=face(prefix+'Left',offset+2*W+D,0,D,H,component);
  seam(f,'E',r,'W','optional');seam(r,'E',b,'W','optional');seam(b,'E',l,'W','optional');
  let top=null,bottom=null;
  if(kind==='sealed'){
   top=face(prefix+'Top',offset,-D,W,D,component);bottom=face(prefix+'Bottom',offset,H,W,D,component);
   seam(f,'N',top,'S','optional');seam(f,'S',bottom,'N','optional');
  }else if(kind==='tray'){
   bottom=face(prefix+'Bottom',offset,H,W,D,component);seam(f,'S',bottom,'N','optional');
  }else if(kind==='hinged'||kind==='tuck'){
   top=face(prefix+'Lid',offset+W+D,-D,W,D,component);
   bottom=face(prefix+(kind==='tuck'?'Bottom closure':'Bottom'),offset,H,W,D,component);
   seam(b,'N',top,'S','fixed');seam(f,'S',bottom,'N',kind==='tuck'?'fixed':'optional');
   flap(top,'N',s.tuckDepth,'Tuck flap');
   for(const side of [r,l])flap(side,'N',s.dustDepth,'Dust flap');
   if(kind==='tuck'){flap(bottom,'S',s.tuckDepth,'Tuck flap');for(const side of [r,l])flap(side,'S',s.dustDepth,'Dust flap');}
  }
  seam(l,'E',f,'W');
  if(kind==='sealed'){seam(r,'N',top,'E');seam(b,'N',top,'N');seam(l,'N',top,'W');}
  if(kind==='sealed'||kind==='tray'||kind==='hinged'){seam(r,'S',bottom,'E');seam(b,'S',bottom,'S');seam(l,'S',bottom,'W');}
 }
 if(id==='rectangular-box')carton(w,d,h,'sealed');
 else if(id==='open-top')carton(w,d,h,'tray');
 else if(id==='separate-lid'||id==='sleeve-box'){
  if(!Number.isFinite(s.clearance)||s.clearance<0)throw Error('Fitting clearance must be non-negative.');
  const outer=[w+t,d+t,h+t/2],offset=2*(w+d)+100;
  carton(w,d,h,'tray','', 'Tray');
  if(id==='separate-lid'){
   if(!Number.isFinite(s.lidDepth)||s.lidDepth<=0)throw Error('Lid wall depth must be positive.');
   const lw=outer[0]+2*s.clearance+t,ld=outer[1]+2*s.clearance+t,lh=s.lidDepth+t/2;
   carton(lw,ld,lh,'tray','Lid ','Lid',offset);
   fitNotes.push('Lid internal width/depth: '+num(lw-t)+' × '+num(ld-t)+' mm; clearance '+num(s.clearance)+' mm per side. Invert lid over tray.');
  }else{
   const sw=outer[0]+2*s.clearance+t,sh=outer[2]+2*s.clearance+t,sl=outer[1];
   // Sleeve wraps the width and height; its two ends along depth are open.
   const a=face('Sleeve top',offset,0,sw,sl,'Sleeve'),b=face('Sleeve right',offset+sw,0,sh,sl,'Sleeve'),
   c=face('Sleeve base',offset+sw+sh,0,sw,sl,'Sleeve'),e=face('Sleeve left',offset+2*sw+sh,0,sh,sl,'Sleeve');
   seam(a,'E',b,'W','optional');seam(b,'E',c,'W','optional');seam(c,'E',e,'W','optional');seam(e,'E',a,'W');
   fitNotes.push('Sleeve internal cross-section: '+num(sw-t)+' × '+num(sh-t)+' mm; length '+num(sl)+' mm; clearance '+num(s.clearance)+' mm per side. Slide tray along depth.');
  }
 }else if(id==='hinged-lid'||id==='tuck-end'){
  if(!Number.isFinite(s.tuckDepth)||s.tuckDepth<=0||s.tuckDepth>=h-t)throw Error('Tuck depth must be positive and less than the usable box height.');
  if(!Number.isFinite(s.dustDepth)||s.dustDepth<=0||s.dustDepth*2>w-t+EPS)throw Error('Dust flap depth must be positive and no more than half the usable box width.');
  carton(w,d,h,id==='hinged-lid'?'hinged':'tuck');
  fitNotes.push('Fold the dust flaps inward first, then tuck the lid flap inside the opposite wall. Do not glue closure flaps.');
 }else throw Error('Unknown template.');
 // Optional hinges occupy the low bits; mandatory closure hinges cannot be split.
 const ordered=[...seams.filter(j=>j.kind==='optional'),...seams.filter(j=>j.kind==='fixed'),...seams.filter(j=>j.kind==='glue')];
 hingeCount=ordered.filter(j=>j.kind==='optional').length;
 ordered.forEach((j,i)=>{j.id=i;j.code='J'+String(i+1).padStart(2,'0');});
 return {faces,seams:ordered,flaps,hingeCount,dimensions:[w,d,h],fitNotes};
}
const isHinge=(j,mask)=>j.kind==='fixed'||(j.kind==='optional'&&!!(mask&(1<<j.id)));
function tabFor(f,e,s){
 const [a,b]=edge(f,e),dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l;
 const taper=s.tab/Math.tan(s.angle*Math.PI/180);
 if(2*taper>=l-EPS)return null;
 const p=[a,[a[0]+ux*taper+uy*s.tab,a[1]+uy*taper-ux*s.tab],
 [b[0]-ux*taper+uy*s.tab,b[1]-uy*taper-ux*s.tab],b];
 return p;
}
function orientedSheets(s){
 let [w,h]=presets[s.sheet]||[s.sheetWidth,s.sheetHeight];const portrait=[Math.min(w,h),Math.max(w,h)],landscape=[portrait[1],portrait[0]];
 return s.orientation==='Auto'?(w===h?[portrait]:[portrait,landscape]):[s.orientation==='Portrait'?portrait:landscape];
}
function validate(s){
 for(const k of ['width','depth','height','thickness','tab','angle','margin','gap'])if(!Number.isFinite(s[k]))throw Error('Enter a finite value for '+k+'.');
 if(Math.min(s.width,s.depth,s.height,s.tab)<=0||s.thickness<0||s.margin<0||s.gap<0)throw Error('Dimensions and tabs must be positive; thickness, margin and gap cannot be negative.');
 if(s.angle<10||s.angle>85)throw Error('Tab taper angle must be 10–85°.');
 if(!['Easy assembly','Save material','Balanced'].includes(s.optimisation))throw Error('Invalid optimisation option.');
 if(!['Internal','External'].includes(s.dimension)||!['Automatic','Single piece','Individual panels'].includes(s.mode)||!['Auto','Portrait','Landscape'].includes(s.orientation)||!Object.hasOwn(presets,s.sheet))throw Error('Invalid layout option.');
 if(!orientedSheets(s).every(([w,h])=>Number.isFinite(w)&&Number.isFinite(h)&&Math.min(w,h)>2*s.margin))throw Error('Margins leave no usable sheet area.');
}
function groups(g,mask){
 let p=g.faces.map(f=>f.id);
 const find=a=>p[a]===a?a:find(p[a]);
 for(const j of g.seams)if(isHinge(j,mask))p[find(j.a)]=find(j.b);
 const map=new Map();for(const f of g.faces){let k=find(f.id);if(!map.has(k))map.set(k,[]);map.get(k).push(f);}
 return [...map.values()];
}
// Prefer intact end assemblies, then walls connected to their end panel,
// then the number of actual end-panel hinges. Explicit panel splitting
// overrides this preference. The open sleeve has no end cap.
const endPanel=f=>/^(?:(?:Lid|Body) )?(?:Bottom(?: closure)?|Top|Lid|base)$/i.test(f.name)&&f.component!=='Sleeve'||f.name==='Pocket front';
function attachmentPriority(parts,seams=[]){
 const owner=new Map(),faces=parts.flatMap((p,i)=>p.faces.map(f=>{owner.set(f.id,i);return f;}));
 let isolated=0,detached=0,direct=0;
 for(const cap of faces.filter(endPanel)){
  const walls=faces.filter(f=>f.component===cap.component&&!endPanel(f));
  if(!walls.length)continue;
  const connected=walls.filter(w=>owner.get(w.id)===owner.get(cap.id));
  isolated+=+!connected.length;detached+=walls.length-connected.length;
 }
 for(const j of seams)if(j.hinge){const a=faces.find(f=>f.id===j.a),b=faces.find(f=>f.id===j.b);if(a&&b&&endPanel(a)!==endPanel(b))direct++;}
 // Pillow and open-sided wrappers have no end panel, but avoid splitting
 // their continuous body if a single net is available.
 for(const component of new Set(faces.map(f=>f.component))){const fs=faces.filter(f=>f.component===component);if(!fs.some(endPanel))detached+=Math.max(0,new Set(fs.map(f=>owner.get(f.id))).size-1);}
 return [isolated,detached,-direct];
}
const keepAttached=s=>s.preferAttached&&s.mode!=='Individual panels';
const maskPriority=(g,mask,s)=>keepAttached(s)?attachmentPriority(groups(g,mask).map(faces=>({faces})),g.seams.map(j=>({...j,hinge:isHinge(j,mask)}))):[];
function stitch(lines){
 const key=v=>v.map(n=>Math.round(n*1e7)).join(',');
 const remaining=lines.map(p=>p.slice()),out=[];
 while(remaining.length){
  const chain=remaining.pop();let start=key(chain[0]);
  while(key(chain.at(-1))!==start){
   const end=key(chain.at(-1)),i=remaining.findIndex(p=>key(p[0])===end||key(p.at(-1))===end);
   if(i<0)throw Error('Internal error: open cutting contour.');
   const p=remaining.splice(i,1)[0];if(key(p[0])!==end)p.reverse();chain.push(...p.slice(1));
  }
  out.push(chain);
 }
 return out;
}
function paths(g,mask,parts,assign){
 const lookup=new Map();for(const j of g.seams){lookup.set(j.a+j.ae,[j,j.a,j.ae]);lookup.set(j.b+j.be,[j,j.b,j.be]);}
 return parts.map((faces,i)=>{
 const tabs=[],flaps=[],cut=[],score=[],labels=[],slits=[],holes=[];let removedArea=0;
 for(const f of faces)for(const e of faceEdges(f)){
 const [a,b]=edge(f,e),entry=lookup.get(f.id+e);
 if(!entry){const flap=g.flaps.find(t=>t.face===f.id&&t.edge===e);if(flap){flaps.push(flap);cut.push(flap.poly);score.push([a,b]);if(flap.slit)slits.push(flap.slit);if(flap.fold)score.push(flap.fold);}else{
 const notch=g.notches?.find(n=>n.face===f.id&&n.edge===e);
 if(notch){cut.push(notch.path);removedArea+=area(notch.path);}else cut.push([a,b]);
 }continue;}
 const [j]=entry,hinge=isHinge(j,mask);
 if(hinge){if(f.id===j.a)score.push([a,b]);continue;}
 const chosen=assign.get(j.id);
 if(chosen.f===f.id){tabs.push({seam:j.code,face:f.id,poly:chosen.poly});cut.push(chosen.poly);score.push([a,b]);}
 else cut.push([a,b]);
 labels.push({seam:j.code,face:f.name,edge:e,tab:chosen.f===f.id,point:[(a[0]+b[0])/2,(a[1]+b[1])/2]});
 }
 for(const e of g.extraScores||[])if(faces.some(f=>f.id===e.face))score.push(e.path);
 for(const e of g.holes||[])if(faces.some(f=>f.id===e.face)){holes.push(e.path);removedArea+=area(e.path);}
 const shownFaces=faces.map(f=>{
 const notch=g.notches?.find(n=>n.face===f.id);
 if(!notch)return f;
 const outline=faceEdges(f).flatMap(e=>e===notch.edge?notch.path.slice(0,-1):[edge(f,e)[0]]);
 return {...f,outline};
 });
 return {id:i+1,faces:shownFaces,tabs,flaps,cut:[...stitch(cut),...holes.map(q=>[...q,q[0]])],score,labels,...(holes.length?{holes}:{}),...(slits.length?{slits}:{}),...(removedArea?{removedArea}:{}),bounds:bounds([...faces.map(f=>f.poly),...tabs.map(t=>t.poly),...flaps.map(t=>t.poly)])};
 });
}
function candidates(g,s,mask,W,H,limits={visits:18000,results:40}){
 const parts=groups(g,mask),membership=new Map(),polys=parts.map((p,i)=>p.map(f=>{membership.set(f.id,i);return f.poly;}));
 for(const p of polys)for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)if(overlap(p[i],p[j]))return [];
 for(const flap of g.flaps){const p=polys[membership.get(flap.face)];if(p.some(poly=>overlap(poly,flap.poly)))return [];p.push(flap.poly);}
 const joins=g.seams.filter(j=>!isHinge(j,mask));
 const choices=joins.map(j=>({j,opts:[[j.a,j.ae],[j.b,j.be]].map(([f,e])=>({f,poly:tabFor(g.faces[f],e,s)})).filter(a=>a.poly)}));
 if(choices.some(c=>!c.opts.length))return [];
 const fits=b=>(b.w<=W+EPS&&b.h<=H+EPS)||(b.h<=W+EPS&&b.w<=H+EPS);
 if(polys.some(p=>!fits(bounds(p))))return [];
 choices.sort((a,b)=>a.opts.length-b.opts.length||a.j.id-b.j.id);
 const assign=new Map(),out=[];let visits=0;
 function rec(n){
 if(++visits>limits.visits||out.length>=limits.results)return;
 if(n===choices.length){out.push(paths(g,mask,parts,assign));return;}
 const {j,opts}=choices[n],viable=[];
 for(const o of opts){const i=membership.get(o.f),p=polys[i];if(p.some(poly=>overlap(poly,o.poly)))continue;
 const before=bounds(p),after=bounds([...p,o.poly]);if(!fits(after))continue;
 viable.push({o,i,cost:after.w*after.h-before.w*before.h});}
 viable.sort((a,b)=>a.cost-b.cost||a.o.f-b.o.f);
 for(const {o,i} of viable){assign.set(j.id,o);polys[i].push(o.poly);rec(n+1);polys[i].pop();assign.delete(j.id);}
 }
 rec(0);return out;
}
function pack(parts,W,H,gap,order){
 // Deterministic guillotine-free MaxRects heuristic. Bounding boxes cannot overlap.
 const sheets=[];
 const sorted=[...parts].sort((a,b)=>order===0?b.bounds.w*b.bounds.h-a.bounds.w*a.bounds.h:Math.max(b.bounds.w,b.bounds.h)-Math.max(a.bounds.w,a.bounds.h));
 function fresh(){return {free:[{x:0,y:0,w:W+gap,h:H+gap}],items:[]};}
 for(const p of sorted){
 let best=null;
 function consider(sheet,si){for(const r of sheet.free)for(const rot of [false,true]){
 let w=(rot?p.bounds.h:p.bounds.w)+gap,h=(rot?p.bounds.w:p.bounds.h)+gap;
 if(w>r.w+EPS||h>r.h+EPS)continue;
 let rank=[si,Math.min(r.w-w,r.h-h),Math.max(r.w-w,r.h-h),r.y,r.x];
 if(!best||lex(rank,best.rank)<0)best={sheet,si,r,rot,w,h,rank};}}
 sheets.forEach(consider);if(!best){const sh=fresh();consider(sh,sheets.length);if(!best)return null;sheets.push(sh);}
 const {sheet,r,w,h,rot}=best,used={x:r.x,y:r.y,w,h};
 sheet.items.push({piece:p,x:r.x,y:r.y,rot});
 let next=[];for(const f of sheet.free){
 const rx=used.x+used.w,by=used.y+used.h,fr=f.x+f.w,fb=f.y+f.h;
 if(rx<=f.x+EPS||used.x>=fr-EPS||by<=f.y+EPS||used.y>=fb-EPS){next.push(f);continue;}
 if(used.x>f.x+EPS)next.push({x:f.x,y:f.y,w:used.x-f.x,h:f.h});
 if(rx<fr-EPS)next.push({x:rx,y:f.y,w:fr-rx,h:f.h});
 if(used.y>f.y+EPS)next.push({x:f.x,y:f.y,w:f.w,h:used.y-f.y});
 if(by<fb-EPS)next.push({x:f.x,y:by,w:f.w,h:fb-by});}
 sheet.free=next.filter((a,i)=>!next.some((b,j)=>i!==j&&a.x>=b.x-EPS&&a.y>=b.y-EPS&&a.x+a.w<=b.x+b.w+EPS&&a.y+a.h<=b.y+b.h+EPS&&(j<i||a.w<b.w-EPS||a.h<b.h-EPS)));
 }
 return sheets;
}
function lex(a,b){for(let i=0;i<a.length;i++){if(a[i]<b[i]-EPS)return -1;if(a[i]>b[i]+EPS)return 1;}return 0;}
function locate(item,margin){const {piece:p,rot,x,y}=item,b=p.bounds;const tr=v=>{let u=v[0]-b.x,t=v[1]-b.y;return [(rot?b.h-t:u)+x+margin,(rot?u:t)+y+margin];};
 return {id:p.id,faces:p.faces.map(f=>({...f,poly:f.poly.map(tr),...(f.outline?{outline:f.outline.map(tr)}:{})})),tabs:p.tabs.map(t=>({...t,poly:t.poly.map(tr)})),flaps:p.flaps.map(t=>({...t,poly:t.poly.map(tr),...(t.slit?{slit:t.slit.map(tr)}:{}),...(t.fold?{fold:t.fold.map(tr)}:{})})),...(p.slits?{slits:p.slits.map(q=>q.map(tr))}:{}),...(p.holes?{holes:p.holes.map(q=>q.map(tr))}:{}),...(p.removedArea?{removedArea:p.removedArea}:{}),cut:p.cut.map(a=>a.map(tr)),score:p.score.map(a=>a.map(tr)),labels:p.labels.map(l=>({...l,point:tr(l.point)}))};}
function finishSheets(packed,w,h,s){
 return packed.map((sh,i)=>{
  let pieces=sh.items.map(p=>locate(p,s.margin));
  if(s.centreSheet){
   const b=bounds(pieces.flatMap(p=>p.cut)),dx=(w-b.w)/2-b.x,dy=(h-b.h)/2-b.y;
   const tr=([x,y])=>[x+dx,y+dy],poly=o=>({...o,poly:o.poly.map(tr)});
   pieces=pieces.map(p=>({...p,faces:p.faces.map(f=>({...poly(f),...(f.outline?{outline:f.outline.map(tr)}:{})})),tabs:p.tabs.map(poly),flaps:p.flaps.map(t=>({...poly(t),...(t.slit?{slit:t.slit.map(tr)}:{}),...(t.fold?{fold:t.fold.map(tr)}:{})})),cut:p.cut.map(q=>q.map(tr)),score:p.score.map(q=>q.map(tr)),labels:p.labels.map(l=>({...l,point:tr(l.point)})),...(p.slits?{slits:p.slits.map(q=>q.map(tr))}:{}),...(p.holes?{holes:p.holes.map(q=>q.map(tr))}:{})}));
  }
  return {index:i+1,width:w,height:h,pieces};
 });
}
function build(input={},id='rectangular-box'){
 if(id==='polygon-box')return buildPolygon(input);
 if(['pillow-box','gift-bag','envelope','round-box'].includes(id))return buildDecorative(input,id);
 const s={...defaults,...input};validate(s);
 const variants=id==='separate-lid'?[{Tray:'cross',Lid:'cross'},{Lid:'cross'},{Tray:'cross'},{}]:
 id==='sleeve-box'?[{Tray:'cross'},{}]:
 ['open-top','rectangular-box','hinged-lid'].includes(id)?[{Body:'cross'},{}]:[{}];
 // Preserve old strip-first tie-break for material saving; otherwise try
 // compact one-piece cross nets first.
 if(s.optimisation==='Save material')variants.reverse();
 let best=null;
 function pop(v){let n=0;while(v){n+=v&1;v>>=1;}return n;}
 function rank(sheetCount,pieces,splitCount,area,priority=[]){
  if(s.optimisation==='Easy assembly')return [...priority,pieces,splitCount,sheetCount,area];
  if(s.optimisation==='Balanced')return [...priority,sheetCount+pieces,pieces,splitCount,sheetCount,area];
  return [...priority,sheetCount,pieces,splitCount,area];
 }
 for(const variant of variants){
 const g=geometry(s,id,variant);
 const full=(1<<g.hingeCount)-1,fixed=g.seams.filter(j=>j.kind==='fixed').length;
 const masks=s.mode==='Single piece'?[full]:s.mode==='Individual panels'?[0]:Array.from({length:full+1},(_,i)=>full-i).sort((a,b)=>pop(b)-pop(a));
 const baseArea=g.faces.reduce((n,f)=>n+area(f.poly),0)+g.flaps.reduce((n,f)=>n+area(f.poly),0);
 // Rotation is supported per piece, so portrait and landscape have
 // identical feasibility. Keep both for differences in packing.
 for(const [w,h] of orientedSheets(s)){
 const W=w-2*s.margin,H=h-2*s.margin;
 for(const mask of masks){
 const count=g.faces.length-fixed-pop(mask),priority=maskPriority(g,mask,s);
 // Every unhinged seam needs a tab of the same area on either face.
 // Include this unavoidable material in the sheet-count lower bound.
 const taper=s.tab/Math.tan(s.angle*Math.PI/180);
 let tabArea=0,possible=true;
 for(const j of g.seams)if(!isHinge(j,mask)){
 const [a,b]=edge(g.faces[j.a],j.ae),length=Math.hypot(a[0]-b[0],a[1]-b[1]);
 if(length<=2*taper+EPS){possible=false;break;}
 tabArea+=s.tab*(length-taper);
 }
 if(!possible)continue;
 const minimumSheets=Math.max(1,Math.ceil((baseArea+tabArea-EPS)/(W*H)));
 if(best&&lex(rank(minimumSheets,count,0,0,priority),best.rank)>0)continue;
 for(const parts of candidates(g,s,mask,W,H)){
 const byComponent=new Map();for(const p of parts){const c=p.faces[0].component;byComponent.set(c,(byComponent.get(c)||0)+1);}
 const splitCount=[...byComponent.values()].filter(n=>n>1).length;
 const envelope=parts.reduce((n,p)=>n+p.bounds.w*p.bounds.h,0);
 const lower=Math.max(minimumSheets,Math.ceil((envelope-EPS)/(W*H)));
 if(best&&lex(rank(lower,parts.length,splitCount,envelope,priority),best.rank)>=0)continue;
 for(const order of [0,1]){
 const packed=pack(parts,W,H,s.gap,order);if(!packed)continue;
 const r=rank(packed.length,parts.length,splitCount,envelope,priority);
 if(!best||lex(r,best.rank)<0)best={rank:r,w,h,mask,packed,g,pieceCount:parts.length,variant};
 }
 }
 }
 }
 }
 if(!best)throw Error('No valid layout found. Try larger sheets, a smaller margin or narrower glue tabs / steeper taper. A face cannot be split in this version.');
 const g=best.g;
 const sheets=finishSheets(best.packed,best.w,best.h,s);
 const material=sheets.flatMap(sh=>sh.pieces).flatMap(p=>[...p.faces.map(f=>f.poly),...p.tabs.map(t=>t.poly),...p.flaps.map(t=>t.poly)]).reduce((sum,p)=>sum+area(p),0);
 return {templateId:id,templateName:templates.find(t=>t.id===id).name,fitNotes:g.fitNotes,settings:s,dimensions:g.dimensions,sheets,seams:g.seams.map(j=>({...j,hinge:isHinge(j,best.mask),faces:[g.faces[j.a].name,g.faces[j.b].name]})),netStyles:best.variant,pieceCount:best.pieceCount,utilisation:100*material/(sheets.length*best.w*best.h)};
}
function area(p){return Math.abs(p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-a[1]*b[0];},0))/2;}
const num=n=>String(Math.round(n*1e6)/1e6);
const path=p=>p.map((v,i)=>(i?'L':'M')+num(v[0])+' '+num(v[1])).join(' ');
function svg(sheet){
 const paths=k=>sheet.pieces.flatMap(p=>p[k]).map(p=>'<path d="'+path(k==='cut'?p.slice(0,-1):p)+(k==='cut'?' Z':'')+'"/>').join('\n');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="'+num(sheet.width)+'mm" height="'+num(sheet.height)+'mm" viewBox="0 0 '+num(sheet.width)+' '+num(sheet.height)+'">\n<title>Tekton Craft — sheet '+sheet.index+'</title>\n<g id="cut" fill="none" stroke="#000000" stroke-width="0.1">\n'+paths('cut')+sheet.pieces.flatMap(p=>p.slits||[]).map(p=>'\n<path d="'+path(p)+'"/>').join('')+'\n</g>\n<g id="score" fill="none" stroke="#e00000" stroke-width="0.1">\n'+paths('score')+'\n</g>\n</svg>\n';
}
function manifest(layout){
 const lines=['Tekton Craft V0.08 - '+layout.templateName,'Dimensions (mm, '+layout.settings.dimension+'): '+[layout.settings.width,layout.settings.depth,layout.settings.height].join(' × '),'Panel centre-plane dimensions (mm): '+layout.dimensions.map(num).join(' × '),'Optimisation: '+layout.settings.optimisation,...(layout.settings.centreSheet?['Layout centred on each sheet.']:[]),'Cut black; score red (assign score operation in cutter). Do not resize.','Fold all scored joins as directed. Glue the tab for each J code to its matching edge. Glue only designated glue flaps; do not glue tuck, dust or locking flaps.',...layout.fitNotes,''];
 for(const sh of layout.sheets){lines.push('SHEET '+sh.index+' ('+sh.width+' × '+sh.height+' mm)');for(const p of sh.pieces){lines.push('  Piece '+p.id+': '+p.faces.map(f=>f.name).join(', '));for(const f of p.flaps)lines.push('    '+p.faces.find(panel=>panel.id===f.face).name+': '+f.name+(/glue flap/i.test(f.name)?' (fold and glue as directed)':' (fold, do not glue)'));for(const l of p.labels)lines.push('    '+l.seam+' '+l.face+' '+l.edge+(l.tab?' — glue tab':' — receiving edge'));}}
 return lines.join('\r\n');
}
// ZIP store method; no external packages or network calls.
function zip(files){const enc=new TextEncoder(),chunks=[],central=[];let offset=0;
 function crc(data){let c=0xffffffff;for(const b of data){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;}
 function header(n){let a=new Uint8Array(n),v=new DataView(a.buffer);return {a,u:(o,x)=>v.setUint16(o,x,true),d:(o,x)=>v.setUint32(o,x,true)};}
 for(const [name,content] of Object.entries(files)){const n=enc.encode(name),data=enc.encode(content),c=crc(data),l=header(30),r=header(46);
 l.d(0,0x04034b50);l.u(4,20);l.u(6,0x800);l.u(12,33);l.d(14,c);l.d(18,data.length);l.d(22,data.length);l.u(26,n.length);
 r.d(0,0x02014b50);r.u(4,20);r.u(6,20);r.u(8,0x800);r.u(14,33);r.d(16,c);r.d(20,data.length);r.d(24,data.length);r.u(28,n.length);r.d(42,offset);
 chunks.push(l.a,n,data);central.push(r.a,n);offset+=30+n.length+data.length;}
 const size=central.reduce((a,b)=>a+b.length,0),end=header(22);end.d(0,0x06054b50);end.u(8,Object.keys(files).length);end.u(10,Object.keys(files).length);end.d(12,size);end.d(16,offset);const result=new Uint8Array(offset+size+22);let pos=0;for(const a of [...chunks,...central,end.a]){result.set(a,pos);pos+=a.length;}return result;
}
function exportZip(layout){const files={};for(const sh of layout.sheets)files[(layout.templateId==='rectangular-box'?'box':layout.templateId)+'-sheet-'+String(sh.index).padStart(2,'0')+'.svg']=svg(sh);files['assembly.txt']=manifest(layout);return zip(files);}
const extra=(key,label)=>({key,label,value:defaults[key]});
const closures=[extra('tuckDepth','Tuck flap depth'),extra('dustDepth','Dust flap depth')];
const fit=[extra('clearance','Clearance per side')];
const templates=[
 ['rectangular-box','Rectangular box',[]],
 ['open-top','Open-top box',[]],
 ['separate-lid','Box with separate lid',[extra('lidDepth','Lid wall depth'),...fit]],
 ['hinged-lid','Hinged-lid box',closures],
 ['tuck-end','Tuck-end box',closures],
 ['sleeve-box','Sleeve box',fit]
].map(([id,name,extras])=>({id,name,params:[...params,...extras],build:input=>build(input,id)}));
// Original convex-prism nets. Width/depth are axis-aligned footprint extents;
// offset the fold polygon perpendicular to every edge for board/fit allowance.
const V=(a,b)=>[b[0]-a[0],b[1]-a[1]], cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const unit=v=>{const l=Math.hypot(...v);return v.map(x=>x/l);};
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k];
const outward=(a,b)=>{const [x,y]=unit(V(a,b));return [y,-x];};
const sideLen=(a,b)=>Math.hypot(...V(a,b));
function footprint(n,w,d){
 const raw=Array.from({length:n},(_,i)=>{const a=-Math.PI/2-Math.PI/n+i*2*Math.PI/n;return [Math.cos(a),Math.sin(a)];});
 const b=bounds([raw]);return raw.map(([x,y])=>[(x-b.x)*w/b.w,(y-b.y)*d/b.h]);
}
function offsetPoly(p,offset){
 const out=p.map((v,i)=>{
  const prev=p[(i+p.length-1)%p.length],next=p[(i+1)%p.length],u=V(prev,v),w=V(v,next);
  const a=add(v,outward(prev,v),offset),b=add(v,outward(v,next),offset);
  return add(a,u,cross(V(a,b),w)/cross(u,w));
 });
 if(out.some((v,i)=>!v.every(Number.isFinite)||V(v,out[(i+1)%out.length]).reduce((a,x,j)=>a+x*V(p[i],p[(i+1)%p.length])[j],0)<=EPS))throw Error('Card thickness leaves no usable polygon.');
 return out;
}
function mapEdge(poly,index,a,b){
 const p=poly[index],q=poly[(index+1)%poly.length],u=unit(V(p,q)),v=unit(V(a,b));
 return poly.map(z=>{const [x,y]=V(p,z),along=x*u[0]+y*u[1],perp=-x*u[1]+y*u[0];return [a[0]+along*v[0]-perp*v[1],a[1]+along*v[1]+perp*v[0]];});
}
const polygonStyles=['Closed','Open top','Separate lid','Hinged lid','Tuck lid','Tuck end','Glued flaps','Interlocking flaps'];
const baseStyles=['Automatic','Glued panel','Tuck flap','Glued flaps','Interlocking flaps','Open'];
const flapShapes=['Original','Straight','Tapered','Rounded'];
const effectiveBase=s=>s.baseStyle==='Automatic'?(s.boxStyle==='Tuck end'?'Tuck flap':'Glued panel'):s.baseStyle;
const isFourFlap=style=>['Glued flaps','Interlocking flaps'].includes(style);
function closureFlap(f,e,depth,name,s,options={}){
 const [a,b]=edge(f,e),L=sideLen(a,b),u=unit(V(a,b)),n=outward(a,b);
 const pt=(x,y)=>add(add(a,u,x),n,y);
 if(!Number.isFinite(depth)||depth<=0)throw Error('Flap depth must be positive.');
 const form=options.shape||s.flapShape;
 const taper=form==='Original'?Math.min(L*.3,depth*.3):form==='Tapered'?depth/Math.tan(s.flapAngle*Math.PI/180):0;
 if(taper*2>=L-EPS)throw Error('Flap taper is too wide for its edge. Increase taper angle or reduce depth.');
 let outline=[a];
 if(form==='Rounded'){
  const r=Math.min(s.flapRadius,depth,L/2);
  if(r<0||!Number.isFinite(r))throw Error('Corner radius must be non-negative.');
  outline.push(pt(0,depth-r));
  if(r>EPS)for(let i=0;i<=8;i++){const t=Math.PI-i*Math.PI/16;outline.push(pt(r+r*Math.cos(t),depth-r+r*Math.sin(t)));}
  outline.push(pt(L-r,depth));
  if(r>EPS)for(let i=0;i<=8;i++){const t=Math.PI/2-i*Math.PI/16;outline.push(pt(L-r+r*Math.cos(t),depth-r+r*Math.sin(t)));}
  outline.push(pt(L,depth-r));
 }else outline.push(pt(taper,depth),pt(L-taper,depth));
 outline.push(b);
 const clean=q=>q.filter((v,i)=>i===0||sideLen(v,q[i-1])>EPS);
 return {face:f.id,edge:e,name,poly:clean(outline)};
}
function polygonGeometry(poly,H,style,component,s,crossNet,base='Glued panel'){
 const faces=[],seams=[],flaps=[],notches=[],N=poly.length,capEdges=poly.map((_,i)=>'P'+i);
 const name=component==='Lid'?'Lid ':'';
 const face=(label,points,edgeNames)=>{const b=bounds([points]),f={id:faces.length,name:name+label,w:b.w,h:b.h,poly:points,component};if(edgeNames)f.edgeNames=edgeNames;faces.push(f);return f.id;};
 const seam=(a,ae,b,be,kind='glue')=>seams.push({a,ae,b,be,kind});
 const walls=[];let x=0;
 for(let i=0;i<N;i++){
  const a=poly[i],b=poly[(i+1)%N],L=sideLen(a,b),out=outward(a,b);
  const p=crossNet?[add(a,out,H),add(b,out,H),b,a]:rect(x,0,L,H);
  walls.push(face('Wall '+(i+1),p));x+=L;
 }
 const first=faces[walls[0]],bottomEdge=edge(first,'S');
 const dust=s.dustFlaps==='On'||(s.dustFlaps==='Automatic'&&N===4);
 function tuck(cap,hingeIndex,side){
  if(!Number.isFinite(s.tuckDepth)||s.tuckDepth<=0||s.tuckDepth>=H-s.thickness)throw Error('Tuck depth must be positive and less than box height.');
  const i=(hingeIndex+Math.floor(N/2))%N;
  // Preserve the previous polygon taper when the original style is selected.
  if(s.flapShape==='Original'&&N!==4){
   const [p,q]=edge(faces[cap],capEdges[i]),L=sideLen(p,q),normal=outward(p,q),u=unit(V(p,q)),taper=Math.min(L*.35,s.tuckDepth*.45);
   flaps.push({face:cap,edge:capEdges[i],name:'Tuck flap',poly:[p,add(add(p,u,taper),normal,s.tuckDepth),add(add(q,u,-taper),normal,s.tuckDepth),q]});
  }else flaps.push(closureFlap(faces[cap],capEdges[i],s.tuckDepth,'Tuck flap',s));
  if(dust&&N===4){
   const limit=sideLen(...edge(faces[walls[0]],side))/2;
   if(!Number.isFinite(s.dustDepth)||s.dustDepth<=0||s.dustDepth>limit+EPS)throw Error('Dust flap depth must be positive and no more than half the width.');
   for(const j of [1,3])flaps.push(closureFlap(faces[walls[j]],side,s.dustDepth,'Dust flap',s,{shape:'Original'}));
  }
 }
 function fourFlaps(side,locking){
  const W=sideLen(...edge(faces[walls[0]],side)),D=sideLen(...edge(faces[walls[1]],side));
  const ov=s.flapOverlap,minor=s.dustDepth;
  if(!Number.isFinite(ov)||ov<=0||ov>=D||locking&&ov<=s.lockDepth)throw Error('Flap overlap must be positive and less than box depth and, for a lock, greater than locking tab depth.');
  if(!Number.isFinite(minor)||minor<=0||minor>W/2+EPS)throw Error('Dust flap depth must be positive and no more than half the width.');
  const d=(D+ov)/2;
  for(const j of [1,3])flaps.push(closureFlap(faces[walls[j]],side,minor,'Dust flap',s,{shape:'Original'}));
  for(const j of [0,2]){
   const f=faces[walls[j]],[a,b]=edge(f,side),u=unit(V(a,b)),n=outward(a,b),L=sideLen(a,b),pt=(x,y)=>add(add(a,u,x),n,y);
   // Straight major flaps guarantee full-width coverage and lock geometry.
   const flap=closureFlap(f,side,d,locking?(j===0?'Locking flap':'Receiving flap'):(j===0?'Outer glue flap':'Inner glue flap'),s,{shape:'Straight'});
   if(locking){
    const w=s.lockWidth,t=s.lockDepth;
    if(!Number.isFinite(w)||!Number.isFinite(t)||w<=0||t<=0||w+2*s.clearance>=L||s.clearance<0||!Number.isFinite(s.clearance))throw Error('Locking tab and clearance must fit inside the flap.');
    const lo=(L-w)/2,hi=(L+w)/2;
    if(j===0){
     flap.poly=[a,pt(0,d),pt(lo,d),pt(lo,d+t),pt(hi,d+t),pt(hi,d),pt(L,d),b];
     flap.fold=[pt(lo,d),pt(hi,d)];
    }else{
     const y=D-d-t*.5,half=w/2+s.clearance;
     if(y<=EPS||y>=d-EPS)throw Error('Locking slot is outside its receiving flap.');
     flap.slit=[pt(L/2-half,y),pt(L/2+half,y)];
    }
   }
   flaps.push(flap);
  }
 }
 const floor=['Glued panel','Tuck flap'].includes(base)?face(base==='Tuck flap'?'Bottom closure':'Bottom',crossNet?poly:mapEdge(poly,0,bottomEdge[1],bottomEdge[0]),capEdges):null;
 for(let i=0;i<N;i++){
  seam(walls[i],'E',walls[(i+1)%N],'W',!crossNet&&i<N-1?'optional':'glue');
  if(floor!==null&&(base==='Glued panel'||i===0))seam(walls[i],'S',floor,capEdges[i],base==='Tuck flap'?'fixed':crossNet||i===0?'optional':'glue');
 }
 if(base==='Tuck flap')tuck(floor,0,'S');
 else if(isFourFlap(base))fourFlaps('S',base==='Interlocking flaps');
 if(['Closed','Hinged lid','Tuck lid','Tuck end'].includes(style)){
  const [a,b]=edge(first,'N'),lid=face('Top',mapEdge(poly,0,b,a),capEdges);
  seam(walls[0],'N',lid,capEdges[0],style==='Closed'?'optional':'fixed');
  if(style==='Closed')for(let i=1;i<N;i++)seam(walls[i],'N',lid,capEdges[i]);
  if(['Tuck lid','Tuck end'].includes(style))tuck(lid,0,'N');
 }else if(isFourFlap(style))fourFlaps('N',style==='Interlocking flaps');
 if(component==='Lid'&&s.thumbNotch>0){
  const f=faces[walls[Math.floor(N/2)]],[a,b]=edge(f,'N'),L=sideLen(a,b),r=s.thumbNotch/2,u=unit(V(a,b)),n=outward(a,b);
  if(r>=H-EPS||s.thumbNotch>=L-EPS)throw Error('Thumb notch must be narrower than the lid wall and shallower than its depth.');
  const path=[a];for(let i=0;i<=16;i++){const t=Math.PI-i*Math.PI/16;path.push(add(add(a,u,L/2+r*Math.cos(t)),n,-r*Math.sin(t)));}path.push(b);
  notches.push({face:f.id,edge:'N',path});
 }
 const ordered=[...seams.filter(j=>j.kind==='optional'),...seams.filter(j=>j.kind==='fixed'),...seams.filter(j=>j.kind==='glue')];
 ordered.forEach((j,i)=>{j.id=i;j.code='J'+String(i+1).padStart(2,'0');});
 return {faces,seams:ordered,flaps,notches,hingeCount:ordered.filter(j=>j.kind==='optional').length};
}
function polygonMasks(g,s){
 const n=g.hingeCount,full=(1<<n)-1;
 if(s.mode==='Single piece')return [full];
 if(s.mode==='Individual panels')return [0];
 // Bounded search: full, single cuts, evenly spaced cuts and contiguous
 // retained runs. Unlike exhaustive 2^N masks this remains interactive.
 const masks=new Set([full,0]);
 for(let i=0;i<n;i++)masks.add(full^(1<<i));
 for(let count=1;count<n;count++){
  for(const start of [0,Math.floor(n/2)]){
   let m=0;for(let j=0;j<count;j++)m|=1<<((start+j)%n);masks.add(m);
   m=full;for(let j=0;j<count;j++)m&=~(1<<((start+Math.floor(j*n/count))%n));masks.add(m);
  }
 }
 const pop=v=>{let k=0;while(v){v&=v-1;k++;}return k;};
 return [...masks].sort((a,b)=>pop(b)-pop(a)||b-a);
}
function polygonOptions(poly,H,style,component,s,W,SH,base){
 const options=[];
 for(const crossNet of base==='Glued panel'?[true,false]:[false]){
  const g=polygonGeometry(poly,H,style,component,s,crossNet,base),seen=new Set();
  let bestCount=Infinity,bestPriority=null;
  for(const mask of polygonMasks(g,s)){
   const pieces=groups(g,mask).length,priority=maskPriority(g,mask,s),key=priority.join(':')+':'+pieces;
   if(bestPriority&&lex(priority,bestPriority)>0)continue;
   if(!keepAttached(s)&&s.optimisation==='Easy assembly'&&pieces>bestCount)continue;
   if(seen.has(key)&&s.optimisation==='Easy assembly')continue;
   const choices=candidates(g,s,mask,W,SH,{visits:1200,results:3});
   if(!choices.length)continue;
   let best=null;
   for(const parts of choices)for(const order of [0,1]){
    const sheets=pack(parts,W,SH,s.gap,order);if(!sheets)continue;
    const envelope=parts.reduce((a,p)=>a+p.bounds.w*p.bounds.h,0);
    const r=[sheets.length,envelope];
    if(!best||lex(r,best.rank)<0)best={g,mask,parts,rank:r,crossNet,priority};
   }
   if(!best)continue;
   options.push(best);seen.add(key);bestCount=Math.min(bestCount,pieces);if(!bestPriority||lex(priority,bestPriority)<0)bestPriority=priority;
   if(pieces===1&&s.optimisation==='Easy assembly'&&!keepAttached(s))break;
  }
 }
 // Keep a small set of distinct piece-count / sheet-count alternatives.
 const bestBy=new Map();
 for(const o of options){const k=o.priority.join(':')+':'+o.parts.length+':'+o.rank[0];if(!bestBy.has(k)||lex(o.rank,bestBy.get(k).rank)<0)bestBy.set(k,o);}
 return [...bestBy.values()];
}
function buildPolygon(input={}){
 const s={...defaults,...input};validate(s);
 const customOutline=Array.isArray(s.outline);if(customOutline)s.sides=s.outline.length;
 if(!Number.isInteger(s.sides)||s.sides<3||s.sides>(customOutline?15:12))throw Error('Number of sides must be a whole number from 3 to 12.');
 if(!polygonStyles.includes(s.boxStyle))throw Error('Unknown box style.');
 if(!baseStyles.includes(s.baseStyle)||!flapShapes.includes(s.flapShape)||!['Automatic','On','Off'].includes(s.dustFlaps))throw Error('Unknown closure option.');
 if(!Number.isFinite(s.flapAngle)||s.flapAngle<10||s.flapAngle>85||!Number.isFinite(s.thumbNotch)||s.thumbNotch<0)throw Error('Invalid flap taper or thumb notch.');
 const base=effectiveBase(s),hasTuck=['Tuck lid','Tuck end'].includes(s.boxStyle)||base==='Tuck flap',custom=s.baseStyle!=='Automatic'||hasTuck&&(s.flapShape!=='Original'||s.dustFlaps!=='Automatic')||s.boxStyle==='Separate lid'&&s.thumbNotch>0;
 if(s.sides!==4&&(isFourFlap(s.boxStyle)||isFourFlap(base)||s.boxStyle==='Tuck end'))throw Error('Four-flap and tuck-end styles require four sides.');
 if(s.boxStyle==='Separate lid'&&base!=='Glued panel')throw Error('Separate lid requires a glued-panel tray base.');
 if(hasTuck&&s.dustFlaps==='On'&&s.sides!==4)throw Error('Dust flaps are available for four-sided tuck closures.');
 const legacy={'Closed':'rectangular-box','Open top':'open-top','Separate lid':'separate-lid','Tuck lid':'hinged-lid','Tuck end':'tuck-end'};
 if(s.boxStyle==='Tuck end'&&s.sides!==4)throw Error('Tuck end is available for four-sided boxes only.');
 if(!customOutline&&s.sides===4&&legacy[s.boxStyle]&&!custom){
  const l=build(s,legacy[s.boxStyle]);return {...l,templateId:'polygon-box',templateName:'4-sided box — '+s.boxStyle};
 }
 const separate=s.boxStyle==='Separate lid',k=s.dimension==='Internal'?s.thickness:-s.thickness;
 const H=s.height+((s.boxStyle==='Open top'||separate?0:.5)+(base==='Open'?0:.5))*k;
 if(H<=EPS)throw Error('Thickness leaves no usable height.');
 const source=customOutline?s.outline.map(p=>[p[0]*s.width/s.outlineWidth,p[1]*s.depth/s.outlineDepth]):footprint(s.sides,s.width,s.depth);
 const poly=offsetPoly(source,k/2);
 const components=[{poly,H,component:separate?'Tray':'Body',style:separate?'Open top':s.boxStyle,base}];
 const notes=['Width and depth define the footprint extents; unequal scaling stretches the polygon.'];
 if(custom||isFourFlap(s.boxStyle))notes.push('Base: '+base+'.');
 if(base==='Tuck flap')notes.push('Fold the bottom tuck flap inside the opposite wall.');
 if([base,s.boxStyle].includes('Glued flaps'))notes.push('Fold dust flaps first, then the inner major flap and glue the outer flap over it.');
 if([base,s.boxStyle].includes('Interlocking flaps'))notes.push('Fold dust flaps, then receiving flap; bend locking tab and insert through the slit. Test fit on scrap card.');
 if(separate){
  if(!Number.isFinite(s.clearance)||s.clearance<0||!Number.isFinite(s.lidDepth)||s.lidDepth<=0)throw Error('Use non-negative clearance and positive lid depth.');
  const lp=offsetPoly(poly,s.thickness+s.clearance);
  components.push({poly:lp,H:s.lidDepth+s.thickness/2,component:'Lid',style:'Open top',base:'Glued panel'});
  notes.push('Lid is offset perpendicular to each side by '+num(s.clearance)+' mm clearance beyond the tray exterior. Invert lid over tray.');
 }
 if(s.boxStyle==='Tuck lid')notes.push('Fold the tuck flap inside the opposite wall. Friction closure; do not glue the flap.');
 if(s.boxStyle==='Hinged lid')notes.push('Free hinged cover; no locking flap. Add a closure if required.');
 let best=null;
 const rank=(sheets,pieces,splits,area)=>s.optimisation==='Easy assembly'?[pieces,splits,sheets,area]:s.optimisation==='Balanced'?[sheets+pieces,pieces,splits,sheets,area]:[sheets,pieces,splits,area];
 for(const [w,h] of orientedSheets(s)){
  const W=w-2*s.margin,SH=h-2*s.margin;
  const options=components.map(c=>polygonOptions(c.poly,c.H,c.style,c.component,s,W,SH,c.base));
  if(options.some(o=>!o.length))continue;
  for(const one of options[0])for(const two of options[1]||[null]){
   const choices=two?[one,two]:[one],parts=choices.flatMap(o=>o.parts),splits=choices.filter(o=>o.parts.length>1).length;
   const envelope=parts.reduce((a,p)=>a+p.bounds.w*p.bounds.h,0);
   for(const order of [0,1]){
    const packed=pack(parts,W,SH,s.gap,order);if(!packed)continue;
    const priority=keepAttached(s)?[0,1,2].map(i=>choices.reduce((n,o)=>n+o.priority[i],0)):[];
    const r=[...priority,...rank(packed.length,parts.length,splits,envelope)];
    if(!best||lex(r,best.rank)<0)best={rank:r,w,h,choices,packed,parts};
   }
  }
 }
 if(!best)throw Error('No valid polygon layout found. Try larger sheets, smaller margins or narrower glue tabs. Whole faces cannot be split.');
 // Each component was planned individually. Rebase face/seam/piece IDs
 // into a single layout; packing stores references to these same parts.
 let faceOffset=0,seamOffset=0,pieceID=0;const seams=[],netStyles={};
 for(const o of best.choices){
  const codes=new Map(o.g.seams.map(j=>[j.code,'J'+String(j.id+seamOffset+1).padStart(2,'0')]));
  for(const j of o.g.seams)seams.push({...j,id:j.id+seamOffset,code:codes.get(j.code),a:j.a+faceOffset,b:j.b+faceOffset,hinge:isHinge(j,o.mask),faces:[o.g.faces[j.a].name,o.g.faces[j.b].name]});
  // Only copy packed parts that are used; don't mutate the candidate geometry.
  for(const p of o.parts){
   p.id=++pieceID;p.faces=p.faces.map(f=>({...f,id:f.id+faceOffset}));
   p.tabs=p.tabs.map(t=>({...t,face:t.face+faceOffset,seam:codes.get(t.seam)}));
   p.flaps=p.flaps.map(t=>({...t,face:t.face+faceOffset}));
   p.labels=p.labels.map(l=>({...l,seam:codes.get(l.seam)}));
  }
  netStyles[o.g.faces[0].component]=o.crossNet?'cross':'strip';faceOffset+=o.g.faces.length;seamOffset+=o.g.seams.length;
 }
 const sheets=finishSheets(best.packed,best.w,best.h,s);
 const material=sheets.flatMap(sh=>sh.pieces).flatMap(p=>[...p.faces.map(f=>f.poly),...p.tabs.map(t=>t.poly),...p.flaps.map(t=>t.poly)]).reduce((n,p)=>n+area(p),0);
 const b=bounds([poly]);
 const removed=sheets.flatMap(sh=>sh.pieces).reduce((n,p)=>n+(p.removedArea||0),0);
 return {templateId:customOutline?'custom-outline':'polygon-box',templateName:s.sides+'-sided box — '+s.boxStyle,fitNotes:notes,settings:s,dimensions:[b.w,b.h,H],sheets,seams,netStyles,pieceCount:best.parts.length,utilisation:100*(material-removed)/(sheets.length*best.w*best.h)};
}
const boxPresets=[['Rectangle',4,100,60],['Square',4,80,80],['Triangle',3,90],['Pentagon',5,90],['Hexagon',6,90],['Octagon',8,90]].map(([name,sides,width,depth])=>{if(depth===undefined){const p=Array.from({length:sides},(_,i)=>{const a=-Math.PI/2-Math.PI/sides+i*2*Math.PI/sides;return [Math.cos(a),Math.sin(a)];}),b=bounds([p]);depth=width*b.h/b.w;}return {name,sides,width,depth};});

// Decorative families use the same millimetre sheet packer and SVG exporter.
// They have independent input names and assembly-specific score paths.
const decorativeDefaults={
 pillowWidth:75,pillowLength:100,pillowDepth:24,pillowThickness:.3,pillowTab:8,pillowNotch:12,pillowEnds:'Tuck both ends',
 bagWidth:70,bagDepth:35,bagHeight:95,bagThickness:.3,bagTab:8,bagRim:18,bagBase:'Glued flaps',bagOverlap:8,bagHandle:'Cord holes',bagHoleDiameter:5,bagHoleSpacing:32,bagHoleOffset:9,bagSlotWidth:42,bagSlotHeight:10,
 envWidth:120,envHeight:80,envDepth:0,envThickness:.25,envSide:16,envFlap:40,envShape:'Pointed',envRadius:8,envNotch:0,
 roundShape:'Circle',roundClosure:'Separate lid',roundWidth:60,roundDepth:45,roundHeight:35,roundThickness:.3,roundSeamTab:8,roundRimTab:5,roundPitch:8,roundLidDepth:15,roundClearance:.5,roundNotch:0
};
Object.assign(defaults,decorativeDefaults);
const decorativeTemplates=[
 {id:'pillow-box',name:'Pillow box',params:[extra('pillowWidth','Flat panel width'),extra('pillowLength','Body length'),extra('pillowDepth','Nominal pillow depth'),extra('pillowThickness','Card thickness'),extra('pillowTab','Glue tab width'),extra('pillowNotch','Thumb notch diameter')]},
 {id:'gift-bag',name:'Gift bag',params:[extra('bagWidth','Bag width'),extra('bagDepth','Gusset depth'),extra('bagHeight','Bag height'),extra('bagThickness','Paper thickness'),extra('bagTab','Glue tab width'),extra('bagRim','Folded rim depth')]},
 {id:'envelope',name:'Envelope',params:[extra('envWidth','Pocket width'),extra('envHeight','Pocket height'),extra('envDepth','Pocket depth'),extra('envThickness','Paper thickness'),extra('envSide','Side glue flap width'),extra('envFlap','Closure flap depth'),extra('envNotch','Pocket thumb notch diameter')]},
 {id:'round-box',name:'Round / oval box',params:[extra('roundWidth','Diameter'),extra('roundHeight','Box height'),extra('roundThickness','Card thickness'),extra('roundSeamTab','Side glue tab width'),extra('roundRimTab','Rim tab depth'),extra('roundPitch','Rim tab pitch')]}
].map(t=>({...t,build:input=>buildDecorative(input,t.id)}));
const closePoly=p=>sideLen(p[0],p.at(-1))<EPS?p:[...p,p[0]];
const reversed=p=>p.slice().reverse();
const cleanPoints=p=>p.filter((v,i)=>!i||sideLen(v,p[i-1])>EPS);
const joinPaths=(...paths)=>cleanPoints(paths.flat());
const faceRecord=(id,name,poly,component)=>{const b=bounds([poly]);return {id,name,poly,w:b.w,h:b.h,component};};
function validNumber(v,name,min=0,strict=true){
 if(!Number.isFinite(v)||(strict?v<=min:v<min))throw Error(name+' must be '+(strict?'greater than ':'at least ')+min+'.');
 return v;
}
function paperAdjust(s,t){validNumber(t,'Material thickness',0,false);return s.dimension==='Internal'?t:-t;}
function makePiece(id,faces,tabs,flaps,outline,score,labels=[],holes=[]){
 const cut=[...outline.map(q=>closePoly(cleanPoints(q))),...holes.map(closePoly)];
 return {id,faces,tabs,flaps,cut,score,labels,...(holes.length?{holes,removedArea:holes.reduce((n,p)=>n+area(p),0)}:{}),bounds:bounds(outline)};
}
function decorativePack(s,id,dimensions,notes,variants){
 let best=null;
 for(const variant of variants){
  for(const [w,h] of orientedSheets(s)){
   const W=w-2*s.margin,H=h-2*s.margin;
   for(const order of [0,1]){
    const packed=pack(variant.parts,W,H,s.gap,order);if(!packed)continue;
    const count=variant.parts.length,sh=packed.length,env=variant.parts.reduce((n,p)=>n+p.bounds.w*p.bounds.h,0);
    const priority=keepAttached(s)?attachmentPriority(variant.parts,variant.seams):[];
    const rank=[...priority,...(s.optimisation==='Easy assembly'?[count,sh,env]:s.optimisation==='Save material'?[sh,count,env]:[sh+count,count,sh,env])];
    if(!best||lex(rank,best.rank)<0)best={variant,w,h,packed,rank};
   }
  }
 }
 if(!best)throw Error('No valid decorative layout fits the selected sheets. Try larger sheets, smaller margins, or Automatic splitting.');
 const {variant,w,h,packed}=best,sheets=finishSheets(packed,w,h,s);
 const material=sheets.flatMap(sh=>sh.pieces).reduce((a,p)=>a+p.cut.reduce((n,q)=>n+area(q),0)-2*(p.holes||[]).reduce((n,q)=>n+area(q),0),0);
 return {templateId:id,templateName:decorativeTemplates.find(t=>t.id===id).name,settings:s,dimensions,fitNotes:[...notes,...(variant.notes||[])],sheets,seams:variant.seams||[],pieceCount:variant.parts.length,utilisation:100*material/(sheets.length*w*h)};
}
// Circular lens profile: sagitta sets nominal maximum pillow depth.
function pillowVariant(s,split){
 const k=paperAdjust(s,s.pillowThickness),W=s.pillowWidth+k,L=s.pillowLength+k,h=s.pillowDepth/2,tab=s.pillowTab,r=s.pillowNotch/2;
 if(!(W>0&&L>0&&h>0&&h<W/2-EPS&&2*h<L-EPS))throw Error('Pillow depth must be less than flat panel width and body length.');
 if(tab<=0||tab>=W/2||!Number.isFinite(tab))throw Error('Pillow glue tab width must be positive and less than half the panel width.');
 if(!Number.isFinite(r)||r<0||r>=Math.min(h,W/4))throw Error('Thumb notch diameter must be smaller than the pillow depth and half its width.');
 if(!['Tuck both ends','Glue one end'].includes(s.pillowEnds))throw Error('Unknown pillow end closure.');
 const R=(W*W/4+h*h)/(2*h),samples=Array.from({length:65},(_,i)=>W*i/64);
 if(r>0)for(let i=0;i<=24;i++)samples.push(W/2-r+2*r*i/24);
 const xs=[...new Set(samples)].sort((a,b)=>a-b);
 function arc(x){return Math.max(0,Math.sqrt(Math.max(0,R*R-(x-W/2)**2))-(R-h));}
 function curves(x0,notched,bottom){
  const y=bottom?L:0,sign=bottom?-1:1;
  const inner=xs.map(x=>[x0+x,y+sign*arc(x)]);
  const outer=xs.map(x=>{const n=notched&&r>0&&Math.abs(x-W/2)<r?Math.sqrt(Math.max(0,r*r-(x-W/2)**2)):0;return [x0+x,y-sign*(arc(x)-n)];});
  return {inner,outer};
 }
 function panel(x0,id){
  const top=curves(x0,id===0,false),bottom=curves(x0,id===0&&s.pillowEnds==='Tuck both ends',true);
  const f=faceRecord(id,id===0?'Front':'Back',joinPaths(top.inner,reversed(bottom.inner)), 'Pillow');
  return {f,top,bottom,flaps:[{face:id,name:'Curved tuck flap',poly:joinPaths(top.outer,reversed(top.inner))},{face:id,name:id===1&&s.pillowEnds==='Glue one end'?'End glue flap':'Curved tuck flap',poly:joinPaths(bottom.inner,reversed(bottom.outer))}],score:[top.inner,bottom.inner]};
 }
 function glue(x,id,seam){const t=Math.min(tab*.5,L/4);return {face:id,seam,poly:[[x,0],[x+tab,t],[x+tab,L-t],[x,L]]};}
 const label=(face,seam,tab,x)=>({face,seam,tab,edge:tab?'right':'left',point:[x,L/2]});
 const a=panel(0,0),b=panel(split?0:W,1);
 const parts=[];
 if(split){
  for(const [d,id] of [[a,0],[b,1]]){
   const g=glue(W,id,id?'J02':'J01');
   parts.push(makePiece(id+1,[d.f],[g],d.flaps,[joinPaths(d.top.outer,g.poly,reversed(d.bottom.outer))],[...d.score,[[W,0],[W,L]]],[label(d.f.name,id?'J02':'J01',true,W),label(d.f.name,id?'J01':'J02',false,0)]));
  }
 }else{
  const g=glue(2*W,1,'J02');
  parts.push(makePiece(1,[a.f,b.f],[g],[...a.flaps,...b.flaps],[joinPaths(a.top.outer,b.top.outer,g.poly,reversed(b.bottom.outer),reversed(a.bottom.outer))],[...a.score,...b.score,[[W,0],[W,L]],[[2*W,0],[2*W,L]]],[label('Back','J02',true,2*W),label('Front','J02',false,0)]));
 }
 return {parts,seams:[{a:0,b:1,code:'J01',hinge:!split},{a:1,b:0,code:'J02',hinge:false}],notes:split?['Join both panel side seams by matching J01 and J02.']:['Fold along the straight middle score and glue the long side seam.']};
}
function pillowBuild(s){
 for(const [k,n] of [['pillowWidth','Flat panel width'],['pillowLength','Body length'],['pillowDepth','Pillow depth']])validNumber(s[k],n);
 const variants=s.mode==='Single piece'?[pillowVariant(s,false)]:s.mode==='Individual panels'?[pillowVariant(s,true)]:[pillowVariant(s,false),pillowVariant(s,true)];
 const notes=['Flat panel width is the unbowed panel span, not the assembled width. Nominal depth sets the arc sagitta; actual retained depth depends on the card and how it bows. Gently score the four curves without cutting through. Fold the end lens flaps inward, opposite each other.'];
 if(s.pillowEnds==='Glue one end')notes.push('Glue the marked bottom end flap over its mate once the pillow is formed; leave the other end openable.');
 return decorativePack(s,'pillow-box',[s.pillowWidth,s.pillowLength,s.pillowDepth],notes,variants);
}
// Circle and horizontal capsule holes are closed cutting contours, not scores.
const circle=(x,y,r)=>Array.from({length:48},(_,i)=>[x+r*Math.cos(i*2*Math.PI/48),y+r*Math.sin(i*2*Math.PI/48)]);
function capsule(x,y,w,h){
 const r=h/2,dx=w/2-r;
 return joinPaths(Array.from({length:25},(_,i)=>{const a=-Math.PI/2+i*Math.PI/24;return [x+dx+r*Math.cos(a),y+r*Math.sin(a)];}),Array.from({length:25},(_,i)=>{const a=Math.PI/2+i*Math.PI/24;return [x-dx+r*Math.cos(a),y+r*Math.sin(a)];}));
}
function bagGeometry(s){
 const k=paperAdjust(s,s.bagThickness),W=s.bagWidth+k,D=s.bagDepth+k,H=s.bagHeight+k,R=s.bagRim;
 if(Math.min(W,D,H)<=0)throw Error('Bag dimensions are too small for the thickness.');
 validNumber(R,'Folded rim',0,false);
 if(R>=H/2)throw Error('Folded rim must be less than half the bag height.');
 if(!['Glued flaps','Glued panel'].includes(s.bagBase)||!['None','Cord holes','Hand slot'].includes(s.bagHandle))throw Error('Unknown bag option.');
 const opt={...s,flapOverlap:s.bagOverlap,dustDepth:Math.min(D/2,W/2),dustFlaps:'Off',flapShape:'Straight',tab:s.bagTab};
 // Strip layout keeps both gussets in the correct order; automatic masks may split a side seam.
 const g=polygonGeometry(rect(0,0,W,D),H,'Open top','Bag',opt,false,s.bagBase);
 g.extraScores=[];g.holes=[];
 for(let i=0;i<4;i++)g.faces[i].name=['Front','Right gusset','Back','Left gusset'][i];
 for(let i=0;i<4;i++){
  const f=g.faces[i],[a,b]=edge(f,'N'),L=sideLen(a,b),u=unit(V(a,b)),n=outward(a,b),pt=(x,y)=>add(add(a,u,x),n,y);
  if(R>0){
   const taper=Math.min(.75,R/8,L/8);
   g.flaps.push({face:f.id,edge:'N',name:'Rim glue flap',poly:[a,pt(taper,R),pt(L-taper,R),b]});
  }
  if(i%2===1){
   g.extraScores.push({face:f.id,path:[pt(L/2,R),pt(L/2,-H)]});
   continue;
  }
  if(s.bagHandle==='None')continue;
  const off=validNumber(s.bagHoleOffset,'Handle offset');
  let halfH,halfW;
  if(s.bagHandle==='Cord holes'){
   halfH=validNumber(s.bagHoleDiameter,'Hole diameter')/2;
   halfW=validNumber(s.bagHoleSpacing,'Hole spacing')/2+halfH;
   if(s.bagHoleSpacing<=2*halfH)throw Error('Cord holes overlap.');
  }else{
   halfH=validNumber(s.bagSlotHeight,'Slot height')/2;halfW=validNumber(s.bagSlotWidth,'Slot width')/2;
   if(halfW<halfH)throw Error('Hand slot width must be at least its height.');
  }
  const margin=1;
  if(halfW+margin>=L/2||off-halfH<=margin||off+halfH>=H-margin)throw Error('Handle holes must fit inside the bag wall with at least 1 mm clearance.');
  if(R>0&&off-halfH<R+margin&&off+halfH>R-margin)throw Error('Handle holes cross the folded rim edge. Move the holes or increase the rim depth.');
  const addHole=y=>{
   const shapes=s.bagHandle==='Cord holes'?[circle(L/2-s.bagHoleSpacing/2,y,halfH),circle(L/2+s.bagHoleSpacing/2,y,halfH)]:[capsule(L/2,y,2*halfW,2*halfH)];
   for(const q of shapes)g.holes.push({face:f.id,path:q.map(([x,y])=>pt(x,y))});
  };
  addHole(-off);
  if(R>0&&off+halfH<R-margin)addHole(off); // mirrored holes align after hemming
 }
 return {g,opt,W,D,H};
}
function bagBuild(s){
 for(const [k,n] of [['bagWidth','Bag width'],['bagDepth','Gusset depth'],['bagHeight','Bag height'],['bagTab','Glue width']])validNumber(s[k],n);
 const {g,opt,W,D,H}=bagGeometry(s),options=[];
 const canFit=(W,H)=>{for(const mask of polygonMasks(g,s)){
  for(const parts of candidates(g,opt,mask,W,H,{visits:1000,results:3})){
   const seams=g.seams.map(j=>({...j,hinge:isHinge(j,mask),faces:[g.faces[j.a].name,g.faces[j.b].name]}));
   options.push({parts,seams});
  }
 }};
 for(const [w,h] of orientedSheets(s))canFit(w-2*s.margin,h-2*s.margin);
 return decorativePack(s,'gift-bag',[W,D,H],[(s.bagRim>0?'Fold the top rim inward and glue it down. If handle holes lie within the rim, their mirrored cutouts align when folded. ':'')+'Fold the gusset centre lines inward, and the wall corner lines outward. Glue matching side seams. '+(s.bagBase==='Glued flaps'?'Fold the short base flaps first, then overlap and glue the long flaps.':'Glue the base panel at the marked joins.')+' Use lightweight card or paper and test folds before cutting final material.'],options);
}
// Envelope cross net with integral gusset strips, pocket and closure.
// The pocket can be split off at its rear hinge when a sheet is too small.
function envelopeVariant(s,split){
 const k=paperAdjust(s,s.envThickness),W=s.envWidth+k,H=s.envHeight+k,D=s.envDepth===0?0:s.envDepth+k,S=s.envSide,F=s.envFlap,r=s.envNotch/2;
 if(!(W>0&&H>0&&D>=0&&S>0&&S<W/2&&F>0&&F<=H))throw Error('Envelope dimensions must fit: positive pocket, flap no longer than pocket height, and side flap less than half pocket width.');
 if(!Number.isFinite(r)||r<0||r>=Math.min(W/4,H/2))throw Error('Pocket notch must be less than half the pocket width and pocket height.');
 if(!['Pointed','Straight','Rounded'].includes(s.envShape))throw Error('Unknown envelope flap shape.');
 const component='Envelope',back=faceRecord(0,'Back',rect(0,0,W,H),component),faces=[back],flaps=[],score=[],labels=[];
 function panel(name,p){const f=faceRecord(faces.length+2,name,p,component);faces.push(f);return f;}
 const topY=-D,frontY=H+D;
 let lidOutline;
 if(s.envShape==='Pointed')lidOutline=[[0,topY],[W/2,topY-F],[W,topY]];
 else if(s.envShape==='Straight')lidOutline=[[0,topY],[0,topY-F],[W,topY-F],[W,topY]];
 else{
  const rad=Math.min(validNumber(s.envRadius,'Closure corner radius',0,false),F,W/2);
  lidOutline=joinPaths([[0,topY]],Array.from({length:17},(_,i)=>{const a=Math.PI+i*Math.PI/32;return [rad+rad*Math.cos(a),topY-F+rad+rad*Math.sin(a)];}),Array.from({length:17},(_,i)=>{const a=-Math.PI/2+i*Math.PI/32;return [W-rad+rad*Math.cos(a),topY-F+rad+rad*Math.sin(a)];}),[[W,topY]]);
 }
 const topAttach=D>0?panel('Top gusset',rect(0,-D,W,D)):back;
 flaps.push({face:topAttach.id,name:'Closure flap',poly:lidOutline});score.push([[0,topY],[W,topY]]);
 if(D>0)score.push([[0,0],[W,0]]);
 const t=Math.min(S*.5,H/4);
 const right=[[W+D,0],[W+D+S,t],[W+D+S,H-t],[W+D,H]],left=[[ -D,H],[-D-S,H-t],[-D-S,t],[-D,0]];
 const rightFace=D>0?panel('Right gusset',rect(W,0,D,H)):back,leftFace=D>0?panel('Left gusset',rect(-D,0,D,H)):back;
 flaps.push({face:rightFace.id,name:'Side glue flap',poly:right},{face:leftFace.id,name:'Side glue flap',poly:left});score.push([[W+D,0],[W+D,H]],[[-D,0],[-D,H]]);
 if(D>0)score.push([[W,0],[W,H]],[[0,0],[0,H]]);
 const frontOutline=(x,y)=>{
  const q=[[x+W,y+H]];
  if(r>0)for(let i=0;i<=24;i++){const a=i*Math.PI/24;q.push([x+W/2+r*Math.cos(a),y+H-r*Math.sin(a)]);}
  q.push([x,y+H]);return q;
 };
 const front=(y,id)=>{const f=faceRecord(id,'Pocket front',rect(0,y,W,H),component);f.outline=joinPaths([[0,y],[W,y]],frontOutline(0,y));return f;};
 let parts,seams=[];
 if(!split){
  const f=front(frontY,1);faces.push(f);
  if(D>0){panel('Bottom gusset',rect(0,H,W,D));score.push([[0,H],[W,H]]);}
  score.push([[0,frontY],[W,frontY]]);
  const cut=joinPaths([[0,0]],lidOutline,[[W,0]],right,[[W,H],[W,frontY]],frontOutline(0,frontY),[[0,frontY],[0,H]],left,[[0,0]]);
  parts=[makePiece(1,faces,[],flaps,[cut],score)];
 }else{
  const attach=Math.min(S,H/4),f=front(D,1),pf=[f],tab=[[0,0],[attach,-attach],[W-attach,-attach],[W,0]],ps=[[[0,0],[W,0]]];
  if(D>0){pf.push(faceRecord(100,'Bottom gusset',rect(0,0,W,D),component));ps.push([[0,D],[W,D]]);}
  const g={face:D>0?100:1,seam:'J01',poly:tab};
  parts=[makePiece(1,faces,[],flaps,[joinPaths([[0,0]],lidOutline,[[W,0]],right,[[W,H],[0,H]],left,[[0,0]])],score,[{seam:'J01',face:'Back',tab:false,edge:'bottom',point:[W/2,H]}]),makePiece(2,pf,[g],[],[joinPaths(tab,[[W,D]],frontOutline(0,D),[[0,D],[0,0]])],ps,[{seam:'J01',face:D>0?'Bottom gusset':'Pocket front',tab:true,edge:'top',point:[W/2,0]}])];
  seams=[{code:'J01',a:0,b:D>0?100:1,hinge:false}];
 }
 // The front notch is already integrated into the exterior cutting outline.
 return {parts,seams,notes:split?['Join the pocket to the back at J01 before folding the sides.']:[]};
}
function envelopeBuild(s){
 for(const [k,n] of [['envWidth','Pocket width'],['envHeight','Pocket height'],['envDepth','Pocket depth'],['envSide','Side flap'],['envFlap','Closure flap']])validNumber(s[k],n,0,k!=='envDepth');
 const variants=s.mode==='Single piece'?[envelopeVariant(s,false)]:s.mode==='Individual panels'?[envelopeVariant(s,true)]:[envelopeVariant(s,false),envelopeVariant(s,true)];
 return decorativePack(s,'envelope',[s.envWidth,s.envHeight,s.envDepth],['Fold the side flaps inward and glue them to the underside of the pocket front. Fold the closure flap over the pocket, leaving it unglued until filled. Pocket depth zero makes a flat envelope; positive depth adds four gusset strips. Individual panels separates the pocket front only.'],variants);
}
// Smooth circular/elliptical tube, developed along its neutral (centre) line.
// Parallel offsets use the ellipse's unit normals, not scaled ellipse axes.
function ellipseProfile(a,b,offset){
 const rho=Math.min(a,b)**2/Math.max(a,b);
 if(!Number.isFinite(rho)||rho+offset<=EPS)throw Error('Material thickness is too large for the tightest part of the ellipse.');
 const N=Math.max(360,Math.min(2048,4*Math.ceil(2*Math.PI*Math.sqrt((Math.max(a,b)+Math.abs(offset))/(8*.01))/4))),points=[];
 for(let i=0;i<N;i++){
  const th=2*Math.PI*i/N,c=Math.cos(th),s=Math.sin(th),nx=c/a,ny=s/b,L=Math.hypot(nx,ny);
  points.push([a*c+offset*nx/L,b*s+offset*ny/L]);
 }
 // Composite Simpson integral of the true ellipse speed. A parallel
 // convex offset adds exactly 2*pi*offset to its perimeter.
 const steps=1024,dt=2*Math.PI/steps,speed=t=>Math.hypot(a*Math.sin(t),b*Math.cos(t));
 let P=speed(0)+speed(2*Math.PI);
 for(let i=1;i<steps;i++)P+=(i%2?4:2)*speed(i*dt);
 return {points,perimeter:P*dt/3+2*Math.PI*offset,rho:rho+offset};
}
// An integral curved end can only hinge on a short straight chord.
// Clip a tiny arc at the hinge and replace the affected rim tab(s).
function roundHinge(disc,x,y,sign,maxWidth){
 const p=disc.points,N=p.length,mid=sign<0?N/4:3*N/4;
 let m=1;while(m+1<N/8&&Math.abs(p[mid-m-1][0]-p[mid+m+1][0])<=maxWidth)m++;
 const a=p[mid-m],b=p[mid+m],width=Math.abs(a[0]-b[0]);
 if(width>maxWidth||width<1)return null;
 const cy=(a[1]+b[1])/2,cx=(a[0]+b[0])/2,tr=q=>[q[0]-cx+x,q[1]-cy+y];
 const route=[];for(let i=mid+m;i!==mid-m+N;i++)route.push(tr(p[i%N]));route.push(tr(p[mid-m]));
 if(route[0][0]>route.at(-1)[0])route.reverse();
 route[0][1]=route.at(-1)[1]=y;
 return {route,nominal:p.map(tr),width};
}
// Clip the small trapezoid against the convex end contour. Linear
// in the sampled disc edges, much cheaper than general polygon SAT.
function rimCollision(tab,disc){
 const b=bounds([tab]),d=bounds([disc]);
 if(b.x+b.w<=d.x+EPS||d.x+d.w<=b.x+EPS||b.y+b.h<=d.y+EPS||d.y+d.h<=b.y+EPS)return false;
 const signed=disc.reduce((n,a,i)=>{const b=disc[(i+1)%disc.length];return n+a[0]*b[1]-a[1]*b[0];},0);
 let poly=tab.slice();
 for(let i=0;i<disc.length&&poly.length;i++){
  const a=disc[i],b=disc[(i+1)%disc.length],side=p=>Math.sign(signed)*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]));
  const out=[];for(let j=0;j<poly.length;j++){
   const p=poly[j],q=poly[(j+1)%poly.length],u=side(p),v=side(q);
   if(u>=-EPS)out.push(p);
   if((u>=-EPS)!==(v>=-EPS)){const t=u/(u-v);out.push([p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])]);}
  }
  poly=out;
 }
 return poly.length>=3&&area(poly)>EPS;
}
function roundComponent(s,component,count,idBase,seamBase,attachBottom=false,attachTop=false){
 const {profile,disc,H,bottom,top,notch,name}=component,L=profile.perimeter/count,tab=s.roundSeamTab,depth=s.roundRimTab,pitch=s.roundPitch;
 if(tab>=L/2)throw Error('Side glue tab must be less than half a wall strip length.');
 const parts=[],seams=[],caps=[];
 let nextId=idBase+count;
 for(const [present,label,connected,sign,y] of [[bottom,'base',attachBottom,1,H],[top,'top',attachTop,-1,0]])if(present){
  const id=nextId++,n=Math.max(3,Math.ceil(L/pitch)),step=L/n,j=Math.floor(n/2),x=(j+.5)*step;
  const h=connected?roundHinge(disc,x,y,sign,Math.min(6,step*.8)):null;
  if(connected&&!h)return null;
  const f=faceRecord(id,name+' '+label,h?h.nominal:disc.points,name);
  if(h)f.outline=h.route;
  caps.push({f,h,sign,y,j});
 }
 const code=i=>'J'+String(seamBase+i+1).padStart(2,'0');
 for(let i=0;i<count;i++){
  const id=idBase+i,label=name+' wall '+(i+1);
  const f=faceRecord(id,label,rect(0,0,L,H),name),flaps=[],score=[],faces=[f];
  function rim(y,sign,wanted){
   if(!wanted)return [[0,y],[L,y]];
   const cap=i===0?caps.find(c=>c.sign===sign&&c.h):null;
   if(cap)faces.push(cap.f);
   const n=Math.max(3,Math.ceil(L/pitch)),step=L/n;
   const taper=Math.min(step*.48,Math.max(step*.16,step*depth/(2*profile.rho)+.1));
   const outline=[];
   for(let j=0;j<n;j++){
    const x=j*step,x2=(j+1===n?L:(j+1)*step);
    const q=[[x,y],[x+taper,y+sign*depth],[x2-taper,y+sign*depth],[x2,y]];
    if(cap&&j===cap.j){
     outline.push([x,y],...cap.h.route,[x2,y]);score.push([cap.h.route[0],cap.h.route.at(-1)]);
    }else if(cap&&rimCollision(q,cap.h.route)){
     // No overlapping paper: omit only tabs occupied by the disc.
     outline.push([x,y],[x2,y]);
    }else{
     flaps.push({face:id,name:'Rim glue flap',poly:q});outline.push(...q);
     if(cap)score.push([[x,y],[x2,y]]);
    }
   }
   if(!cap)score.push([[0,y],[L,y]]);
   if(cap&&flaps.filter(t=>t.poly[0][1]===y).length<2&&count===1)return null;
   return cleanPoints(outline);
  }
  const upper=rim(0,-1,top),lower=rim(H,1,bottom);
  if(!upper||!lower)return null;
  let lowerOutline=lower;
  if(notch>0&&i===0){
   const r=notch/2;
   if(bottom||notch>=L-2||r>=H-1)throw Error('Thumb notch must fit the open lid edge and be shallower than the lid wall.');
   lowerOutline=joinPaths([[0,H]],Array.from({length:33},(_,j)=>{
    const a=Math.PI-j*Math.PI/32;return [L/2+r*Math.cos(a),H-r*Math.sin(a)];
   }),[[L,H]]);
   f.outline=joinPaths([[0,0],[L,0]],reversed(lowerOutline));
  }
  const taper=Math.min(tab*.5,H/3),g={face:id,seam:code(i),poly:[[L,0],[L+tab,taper],[L+tab,H-taper],[L,H]]};
  score.push([[L,0],[L,H]]);
  const labels=[{face:label,edge:'right',seam:code(i),tab:true,point:[L,H/2]},{face:label,edge:'left',seam:code((i+count-1)%count),tab:false,point:[0,H/2]}];
  parts.push(makePiece(id+1,faces,[g],flaps,[joinPaths(upper,g.poly,reversed(lowerOutline))],score,labels));
  seams.push({code:code(i),a:id,b:idBase+(i+1)%count,hinge:false,faces:[label,name+' wall '+((i+1)%count+1)]});
 }
 for(const c of caps)if(!c.h)parts.push(makePiece(c.f.id+1,[c.f],[],[],[c.f.poly],[]));
 return {parts,seams,faceCount:nextId-idBase};
}
function roundBuild(s){
 if(!['Circle','Ellipse'].includes(s.roundShape)||!['Open top','Separate lid','Closed'].includes(s.roundClosure))throw Error('Unknown round box option.');
 const W=validNumber(s.roundWidth,s.roundShape==='Circle'?'Diameter':'Width'),D=s.roundShape==='Circle'?W:validNumber(s.roundDepth,'Depth');
 const t=validNumber(s.roundThickness,'Card thickness',0,false),h=validNumber(s.roundHeight,'Box height');
 const tab=validNumber(s.roundSeamTab,'Side glue tab'),rim=validNumber(s.roundRimTab,'Rim glue tab depth'),pitch=validNumber(s.roundPitch,'Rim tab pitch');
 if(pitch<1||rim<.2)throw Error('Rim tab pitch must be at least 1 mm and depth at least 0.2 mm.');
 if(!Number.isFinite(s.roundNotch)||s.roundNotch<0)throw Error('Thumb notch diameter must be non-negative.');
 const a=W/2,b=D/2,offset=s.dimension==='Internal'?t/2:-t/2,closed=s.roundClosure==='Closed';
 const profile=ellipseProfile(a,b,offset),disc=ellipseProfile(a,b,offset-t/2),H=h+(s.dimension==='Internal'?(closed?2:1)*t:0);
 const components=[{name:'Body',profile,disc,H,bottom:true,top:closed,notch:0}];
 if(s.roundClosure==='Separate lid'){
  const clearance=validNumber(s.roundClearance,'Lid clearance',0,false),lidH=validNumber(s.roundLidDepth,'Lid wall depth');
  const lidOffset=offset+t+clearance;
  components.push({name:'Lid',profile:ellipseProfile(a,b,lidOffset),disc:ellipseProfile(a,b,lidOffset-t/2),H:lidH,bottom:false,top:true,notch:s.roundNotch});
 }
 if(components.some(c=>rim>=c.profile.rho*.95))throw Error('Rim glue tabs are too deep for the tightest curvature. Reduce their depth or increase the minor ellipse dimension.');
 if(components.some(c=>c.profile.perimeter/pitch>1800))throw Error('Too many rim tabs. Increase tab pitch.');
 const fit=(w,h)=>orientedSheets(s).some(([sw,sh])=>{
  const x=sw-2*s.margin,y=sh-2*s.margin;return w<=x+EPS&&h<=y+EPS||h<=x+EPS&&w<=y+EPS;
 });
 for(const c of components){const b=bounds([c.disc.points]);if(!fit(b.w,b.h))throw Error(c.name+' end disc cannot fit on the selected sheet. Choose a larger sheet.');}
 const candidatesFor=c=>{
  const ns=s.mode==='Automatic'?Array.from({length:24},(_,i)=>i+1):[1];
  return ns.filter(n=>{
   const L=c.profile.perimeter/n;
   return tab<L/2&&(!c.notch||c.notch<L-2&&c.notch/2<c.H-1)&&fit(L+tab,c.H+rim*(+c.top+ +c.bottom));
  });
 };
 const counts=components.map(candidatesFor);
 if(counts.some(c=>!c.length))throw Error('The wall strip or thumb notch cannot fit this sheet. Use Automatic splitting, a larger sheet, smaller tab or narrower notch.');
 // Limit extra strip counts beyond the minimum needed to keep the
 // optimiser interactive; smaller pieces may save sheets.
 const variants=[];
 const combos=counts.map(c=>keepAttached(s)?c:c.slice(0,s.optimisation==='Easy assembly'?1:5));
 const options=components.map((c,i)=>{
  const opts=[];
  for(const n of combos[i]){
   let fullyAttached=false;
   for(const ab of c.bottom&&keepAttached(s)?[true,false]:[false])for(const at of c.top&&keepAttached(s)?[true,false]:[false]){
    const v=roundComponent(s,c,n,0,0,ab,at);
    if(v&&v.parts.every(p=>fit(p.bounds.w,p.bounds.h))){opts.push({n,ab,at,v});if((!c.bottom||ab)&&(!c.top||at))fullyAttached=true;}
   }
   if(keepAttached(s)&&fullyAttached)break;
  }
  // Keep the best attainable connection priority. Other variants cannot
  // outrank it regardless of sheet packing, as each piece fits a sheet.
  if(keepAttached(s)&&opts.length){
   const best=opts.map(o=>attachmentPriority(o.v.parts,o.v.seams)).sort(lex)[0];
   return opts.filter(o=>lex(attachmentPriority(o.v.parts,o.v.seams),best)===0);
  }
  return opts;
 });
 for(const a of options[0])for(const b of options[1]||[null]){
  const first=a.v,second=b?roundComponent(s,components[1],b.n,first.faceCount,a.n,b.ab,b.at):null;
  variants.push({parts:second?[...first.parts,...second.parts]:first.parts,seams:second?[...first.seams,...second.seams]:first.seams});
 }
 const notes=['Curve the wall strips smoothly without scoring vertical facets. Match and glue the J-coded side seams to form the tube. Fold the segmented rim tabs inward at the red score, then glue each matching end disc onto the tabs inside its wall. The wall length uses the centre-plane perimeter with thickness compensation.'];
 if(s.roundClosure==='Separate lid')notes.push('Invert the assembled lid over the body; clearance is '+num(s.roundClearance)+' mm per side measured normal to the curved wall. Test fit on scrap card before cutting final material.');
 if(keepAttached(s))notes.push('A connected disc folds on a short straight chord; gently curl the remaining wall and glue the available rim tabs. Discs are separated only if the connected layout cannot fit, or if Individual panels is selected. Automatic can split long wall strips; discs are not split.');
 else notes.push('End discs are separate. Automatic can split long wall strips; discs are not split.');
 return decorativePack(s,'round-box',[W,D,h],notes,variants);
}

function buildDecorative(input={},id){
 const s={...defaults,...input};
 // Decorative controls use separate dimensions; validate shared sheet options only.
 validate({...s,width:1,depth:1,height:1,tab:1,angle:45,thickness:0});
 if(id==='pillow-box')return pillowBuild(s);
 if(id==='gift-bag')return bagBuild(s);
 if(id==='envelope')return envelopeBuild(s);
 if(id==='round-box')return roundBuild(s);
 throw Error('Unknown decorative template.');
}

return {defaults,presets,templates,decorativeTemplates,buildDecorative,boxPresets,polygonStyles,baseStyles,flapShapes,build,buildPolygon,svg,manifest,exportZip,overlap,bounds,area,edge};
});
