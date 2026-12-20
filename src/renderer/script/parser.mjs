import { adjustmentAxis } from '../core/adjustable-parts.mjs';
import { loftMesh } from '../core/multi-loft.mjs';
// Restricted data language; never evaluates JavaScript.
export const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
export const MAX_OBJECTS = 10000;
export const WARN_OBJECTS = 1000;
export function countScriptObjects(roots) {
  const pending = [...roots]; let count = 0;
  while (pending.length) { const node = pending.pop(); count++; if (node.children) for (const child of node.children) pending.push(child); }
  return count;
}
export function parseScript(source, catalogue = [], kinds = {}) {
  if (new TextEncoder().encode(source).length > MAX_SCRIPT_BYTES) throw Error('Script is too long.');
  const roots = []; let current = null; let count = 0; let loft = null;
  const colours = {red:'#e53935',blue:'#1e88e5',green:'#43a047',yellow:'#fdd835',white:'#ffffff',black:'#212121',grey:'#90a4ae',orange:'#fb8c00',purple:'#8e24aa'};
  for (const [i, line] of source.split(/\r?\n/).entries()) {
    const fail = msg => { throw Error(`Line ${i+1}: ${msg}`); };
    const tokens = []; const quoted = []; const re = /\s*(?:"([^"\r\n]*)"|([^\s"]+))/gy; let pos = 0;
    while (pos < line.length) { if (!line.slice(pos).trim() || line.slice(pos).trimStart().startsWith('//')) break; re.lastIndex=pos; const m=re.exec(line); if(!m) fail('Invalid text or missing closing quote.'); tokens.push(m[1] ?? m[2]); quoted.push(m[1] !== undefined); pos=re.lastIndex; }
    if (!tokens.length) continue;
    const cmd=tokens.shift().toUpperCase(); quoted.shift();
    const arity=n=>{if(tokens.length!==n) fail(`${cmd} needs ${n} argument(s).`);};
    const nums=(a,positive=false)=>a.map(v=>{if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v)) fail(`Invalid number: ${v}`); const n=Number(v); if(!Number.isFinite(n)||Math.abs(n)>10000||(positive&&n<0.1)) fail('Number outside permitted range.'); return n;});
    if(loft){
      if(cmd==='PROFILE'){if(tokens.length<7||tokens.length%2!==1)fail('Use PROFILE station x1 y1 ...');loft.rows.push(nums(tokens).join(' '));continue;}
      if(cmd!=='ENDLOFT')fail('Expected PROFILE or ENDLOFT.');arity(0);
      const params={loftText:loft.rows.join('\n'),loftMode:loft.mode,loftSteps:loft.steps,loftAxis:loft.axis};
      try{loftMesh(params.loftText,params.loftMode,params.loftSteps,params.loftAxis);}catch(e){fail(e.message);}
      if(++count>MAX_OBJECTS)fail('Too many objects.');current={kind:'multiloft',name:loft.name,params,position:[0,0,0],rotation:[0,0,0],color:colours.red,hole:false};roots.push(current);loft=null;continue;
    }
    if(cmd==='LOFT'){if(tokens.length<3||tokens.length>4||!quoted[0]||!tokens[0].trim())fail('Use LOFT "Name" SMOOTH/LINEAR steps [X/Y/Z].');loft={name:tokens[0],mode:tokens[1].toLowerCase(),steps:nums([tokens[2]])[0],axis:(tokens[3]||'Z').toLowerCase(),rows:[]};continue;}
    if(cmd==='EXTRUDE') {
      if(tokens.length<8 || tokens.length%2!==0) fail('Use EXTRUDE "Name" depth x1 y1 x2 y2 x3 y3 ...');
      const name=tokens.shift(), depth=nums([tokens.shift()],true)[0];
      if(!name.trim() || tokens.length>1024) fail('Use a name and 3–512 outline points.');
      const coords=nums(tokens), pts=[];
      for(let j=0;j<coords.length;j+=2) pts.push(coords.slice(j,j+2));
      if(pts.length>3 && pts[0].every((v,j)=>v===pts.at(-1)[j])) pts.pop();
      const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      const on=(a,b,c)=>Math.abs(cross(a,b,c))<1e-9 && c.every((v,j)=>v>=Math.min(a[j],b[j]) && v<=Math.max(a[j],b[j]));
      const intersects=(a,b,c,d)=>on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b)||(cross(a,b,c)*cross(a,b,d)<0 && cross(c,d,a)*cross(c,d,b)<0);
      if(new Set(pts.map(p=>p.join(','))).size!==pts.length) fail('Outline contains repeated points.');
      let area=0;
      for(let j=0;j<pts.length;j++) {const a=pts[j],b=pts[(j+1)%pts.length]; area+=a[0]*b[1]-a[1]*b[0]; for(let k=j+2;k<pts.length;k++){if(j===0&&k===pts.length-1)continue;if(intersects(a,b,pts[k],pts[(k+1)%pts.length]))fail('Outline crosses or touches itself.');}}
      if(Math.abs(area)<1e-8) fail('Outline has no area.');
      if(++count>MAX_OBJECTS) fail(`Maximum ${MAX_OBJECTS} objects.`);
      current={kind:'extrusion',name,sketch:{items:[{type:'poly',pts,cut:false}],depth,mode:'extrude',angle:360,sheet:480},position:[0,0,0],rotation:[0,0,0],color:colours.red,hole:false}; roots.push(current); continue;
    }
    if(cmd==='SHAPE') {
      arity(2); const id=tokens[0].toLowerCase(); const name=tokens[1];
      const entry=catalogue.find(e=>e.id.toLowerCase()===id && !e.special && !e.starter && !e.node);
      if(!entry) fail(`Unknown or interactive-only shape: ${id}`);
      if(!name.trim()) fail('Object name cannot be empty.');
      if(++count>MAX_OBJECTS) fail(`Maximum ${MAX_OBJECTS} objects.`);
      current={kind:entry.kind,catalogId:entry.id,name,position:[0,0,0],rotation:[0,0,0],color:entry.color,hole:!!entry.hole}; roots.push(current); continue;
    }
    if (['BOX','CYLINDER','SPHERE','CONE','WEDGE'].includes(cmd)) {
      arity(cmd==='SPHERE'?2:['CYLINDER','CONE'].includes(cmd)?3:4);
      const name=tokens.shift(); if(!name.trim()) fail('Object name cannot be empty.');
      let size=nums(tokens,true); if(cmd==='SPHERE') size=[size[0],size[0],size[0]]; if(['CYLINDER','CONE'].includes(cmd)) size=[size[0]*2,size[0]*2,size[1]];
      if(++count>MAX_OBJECTS) fail(`Maximum ${MAX_OBJECTS} objects.`);
      current={kind:cmd.toLowerCase(),name,size,position:[0,0,0],rotation:[0,0,0],color:colours.red,hole:false}; roots.push(current); continue;
    }
    if(cmd==='GROUP'||cmd==='BUNDLE') { if(tokens.length<1 || tokens.length>2 || tokens[0].toUpperCase()!=='ALL') fail(`Use ${cmd} ALL or ${cmd} ALL "Name".`); if(tokens.length===2 && (!quoted[1] || !tokens[1].trim())) fail('Supply a non-empty name in double quotes.'); if(roots.length<2) fail('At least two objects are needed.'); if(++count>MAX_OBJECTS) fail(`Maximum ${MAX_OBJECTS} objects.`); current={children:roots.splice(0),mode:cmd==='GROUP'?'union':'bundle',name:tokens[1] ?? (cmd==='GROUP'?'Group':'Bundle'),explicitName:tokens.length===2,position:[0,0,0],rotation:[0,0,0]}; roots.push(current); continue; }
    if(cmd==='ADJUST') {
      if(!current?.children||current.mode!=='bundle')fail('ADJUST must follow BUNDLE ALL.');
      if(tokens.length<6||!quoted[0]||!tokens[0].trim()||!quoted.slice(5).every(Boolean))fail('Use ADJUST "Label" +/-X/Y/Z min max initial "Part name" ...');
      const [label,axisText,lo,hi,initial,...names]=tokens, axis=adjustmentAxis(axisText);
      const [min,max,value]=nums([lo,hi,initial]);
      if(!axis||min>max||value<min||value>max)fail('Invalid adjustment axis or travel range.');
      const defs=current.adjustments||[];
      if(defs.some(d=>d.label===label))fail('Adjustment label already exists.');
      if(new Set(names).size!==names.length)fail('List each target name once.');
      const targets=[];
      for(const name of names){
        const matches=current.children.map((child,index)=>({child,index})).filter(x=>x.child.name===name);
        if(!matches.length||matches.some(x=>x.child.hole))fail('Adjustment target must be a named solid direct child: '+name);
        for(const {index} of matches)targets.push({index,name});
      }
      if(defs.some(d=>d.targets.some(t=>targets.some(v=>v.index===t.index))))fail('A part may belong to only one adjustment.');
      current.adjustments=[...defs,{label,axis,min,max,value,targets}];continue;
    }
    if(!['MOVE','ROTATE','COLOUR','COLOR','HOLE','SOLID','SIZE','PARAM','BEND','HOLLOW','MIRROR','FILLET','RIM','CONFORM'].includes(cmd)) fail(`Unknown command: ${cmd}`);
    if(!current) fail('Create an object first.');
    if((current.operation || current.rimSource || current.mirror || current.conform) && !['COLOUR','COLOR','HOLE','SOLID'].includes(cmd)) fail('Set dimensions and transforms before modelling operations. Only one operation per shape is supported.');
    if(cmd==='CONFORM') {
      if(tokens.length<3||tokens.length>5) fail('Use CONFORM "Target" X/Y/Z depth [RAISED/ENGRAVED/INLAID] [REVERSE].');
      const [name,axisRaw,d,modeRaw='raised',direction]=tokens;
      const axis=axisRaw.toLowerCase(),mode=modeRaw.toLowerCase(),depth=nums([d],true)[0];
      const targets=roots.filter(n=>n!==current && n.name===name);
      if(!quoted[0]||targets.length!==1||targets[0].children||targets[0].hole||current.children||current.hole) fail('Conform requires a solid artwork and one uniquely named earlier top-level solid target.');
      if(!['x','y','z'].includes(axis)||depth>100||!['raised','engraved','inlaid'].includes(mode)||(direction!==undefined&&direction.toUpperCase()!=='REVERSE')) fail('Invalid conform axis, depth, mode or direction.');
      current.conform={targetIndex:roots.indexOf(targets[0]),axis,depth,mode,reverse:direction!==undefined};
    } else if(cmd==='MIRROR') {
      arity(1); const axis=tokens[0].toLowerCase();
      if(current.children || !['x','y','z'].includes(axis)) fail('Use MIRROR X/Y/Z on an individual shape.');
      current.mirror=axis;
    } else if(cmd==='FILLET') {
      arity(2); const selector=tokens[0].toLowerCase(), radius=nums([tokens[1]],true)[0];
      if(current.children||current.hole||!['top','bottom','vertical','all'].includes(selector)) fail('Use FILLET TOP/BOTTOM/VERTICAL/ALL radius on a solid shape.');
      current.operation={type:'fillet',selector,radius};
    } else if(cmd==='RIM') {
      arity(8); const [name,axis,...args]=tokens;
      if(current.children||current.hole||!name.trim()||!['X','Y','Z'].includes(axis.toUpperCase())) fail('Use RIM "Name" X/Y/Z x y z thickness height clearance.');
      const [x,y,z,thickness,height,clearance]=nums(args);
      if(thickness<0.1||height<0.1||clearance<0) fail('Invalid rim dimensions.');
      if(++count>MAX_OBJECTS) fail(`Maximum ${MAX_OBJECTS} objects.`);
      current={name,rimSource:structuredClone(current),rim:{axis:axis.toUpperCase(),point:[x,y,z],thickness,height,clearance},color:current.color,hole:false}; roots.push(current);
    } else if(cmd==='BEND'||cmd==='HOLLOW') {
      if(current.children||current.hole) fail('Mesh operations require a solid individual shape.');
      if(cmd==='BEND') {
        arity(2); const axis=tokens[0].toLowerCase(), angle=nums([tokens[1]])[0];
        if(!['x','y','z'].includes(axis)||Math.abs(angle)>360) fail('Use BEND X/Y/Z angle (-360 to 360).');
        if(angle) current.operation={type:'bend',axis,angle};
      } else {
        if(tokens.length<1||tokens.length>3) fail('Use HOLLOW wall [CLOSED/OPEN/TUBE] [resolution].');
        const wall=nums([tokens[0]],true)[0], mode=(tokens[1]||'closed').toLowerCase(), resolution=tokens[2]===undefined?80:nums([tokens[2]])[0];
        if(wall<0.2||!['closed','open','tube'].includes(mode)||!Number.isInteger(resolution)||resolution<16||resolution>200) fail('HOLLOW requires wall >= 0.2, CLOSED/OPEN/TUBE and resolution 16–200.');
        current.operation={type:'hollow',wall,resolution,openBottom:mode==='open',tube:mode==='tube'};
      }
    }
    else if(cmd==='SIZE') { arity(3); if(current.children) fail('SIZE requires a shape.'); current.size=nums(tokens,true); current.exactSize=true; }
    else if(cmd==='PARAM') {
      arity(2); if(current.children) fail('PARAM requires a shape.');
      const key=tokens[0].toLowerCase(), value=tokens[1];
      const def=kinds[current.kind]?.params?.find(p=>p.key.toLowerCase()===key);
      if(!def) fail(`Unknown parameter: ${key}`);
      let v=value;
      if(def.type==='range') { v=nums([value])[0]; if(v<def.min||v>def.max) fail(`${key} must be between ${def.min} and ${def.max}.`); }
      else if(def.type==='select') { v=def.options.find(o=>o===value); if(v===undefined) fail(`Choose ${def.options.join(', ')}.`); }
      else if(def.type==='font') { if(!['Sans','Sans Bold'].includes(v)) fail('Use Sans or Sans Bold.'); }
      else if(def.type==='text') { if(!quoted[1]||!v.trim()||v.length>500) fail('Use quoted text (1–500 characters).'); }
      else fail('Unsupported parameter type.');
      current.params={...current.params,[def.key]:v};
    }
    else if(cmd==='MOVE'||cmd==='ROTATE') {arity(3); current[cmd==='MOVE'?'position':'rotation']=nums(tokens);}
    else if(cmd==='COLOUR'||cmd==='COLOR') {arity(1); const c=tokens[0].toLowerCase(); if(!Object.hasOwn(colours,c)&&!/^#[0-9a-f]{6}$/.test(c)) fail('Use a named colour or #RRGGBB.'); current.color=Object.hasOwn(colours,c)?colours[c]:c;}
    else {arity(0); current.hole=cmd==='HOLE';}
  }
  if(loft) throw Error('Missing ENDLOFT.');
  if(!roots.length) throw Error('Add at least one shape.');
  return roots;
}
