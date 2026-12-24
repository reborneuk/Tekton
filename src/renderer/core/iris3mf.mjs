// Read the flat per-face filament assignments used by Iris and Slicer Next.
// No printer settings are applied: only the saved colour table is read.
import * as THREE from 'three';
import { unzipSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';

const PRODUCTION='http://schemas.microsoft.com/3dmanufacturing/production/2015/06';
const children=(n,tag)=>Array.from(n?.childNodes||[]).filter(c=>c.nodeType===1&&c.localName===tag);
const child=(n,tag)=>children(n,tag)[0];
const attr=(n,k)=>n?.getAttribute(k)||'';
const meta=(n,k)=>attr(children(n,'metadata').find(m=>attr(m,'key')===k),'value');
const slot=(n)=>{const v=Number(n);return Number.isInteger(v)&&v>0?v:0;};
const flatPaint=new Map([['4',1],['8',2],['0C',3],['1C',4]]);
const hex=(v)=>typeof v==='string'&&/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(v)?v.slice(0,7):null;
function xml(data){
  const doc=new DOMParser().parseFromString(strFromU8(data),'application/xml');
  if(!doc.documentElement||doc.getElementsByTagName('parsererror').length)throw Error('Invalid 3MF XML');
  return doc.documentElement;
}
function resolvePath(from,target){
  if(!target)return from;
  const seg=(target.startsWith('/')?target.slice(1):from.slice(0,from.lastIndexOf('/')+1)+target).split('/');
  const parts=[];
  for(const p of seg){if(p==='..')parts.pop();else if(p&&p!=='.')parts.push(p);}
  return parts.join('/');
}
function transform(n){
  const s=attr(n,'transform');
  if(!s)return new THREE.Matrix4();
  const t=s.trim().split(/\s+/).map(Number);
  if(t.length!==12||!t.every(Number.isFinite))throw Error('Invalid 3MF transform');
  return new THREE.Matrix4().set(t[0],t[3],t[6],t[9],t[1],t[4],t[7],t[10],t[2],t[5],t[8],t[11],0,0,0,1);
}
export function readIris3MF(data,spools){
  const entries=unzipSync(new Uint8Array(data),{filter:f=>/\.model$/i.test(f.name)||f.name==='_rels/.rels'||/^Metadata\/(model|project)_settings\.config$/i.test(f.name)});
  const conf=entries['Metadata/model_settings.config'];
  if(!conf)return null; // standard 3MF uses the normal loader
  const rels=entries['_rels/.rels']?xml(entries['_rels/.rels']):null;
  const rel=children(rels,'Relationship').find(n=>attr(n,'Type').endsWith('/3dmodel'));
  const main=rel?resolvePath('',attr(rel,'Target')):'3D/3dmodel.model';
  if(!entries[main])return null;
  const root=xml(entries[main]);
  const native=children(root,'metadata').some(n=>attr(n,'name')==='BambuStudio:3mfVersion');
  if(!native)return null;
  const config=xml(conf);
  const cfg=new Map(children(config,'object').map(n=>[attr(n,'id'),n]));
  let palette=[];
  try{
    const p=JSON.parse(strFromU8(entries['Metadata/project_settings.config']));
    const c=p.filament_colour||p.filament_color;
    if(Array.isArray(c))palette=c.map(hex);
  }catch{} // raw Iris exports have no project config
  const rack=Array.isArray(spools)?spools.map(c=>hex(c?.hex)):[];
  const models=new Map(),meshes=[],missing=new Set(),unsupported=new Set();
  const colorCache=new Map();
  let hasAssignments=false,total=0;
  function rgb(s){
    if(!colorCache.has(s)){
      const h=palette[s-1]||rack[s-1];
      if(!h)missing.add(s);
      colorCache.set(s,new THREE.Color(h||'#CCCCCC'));
    }
    return colorCache.get(s);
  }
  function model(file){
    if(!models.has(file)){
      if(!entries[file])throw Error('Missing 3MF component '+file);
      const r=file===main?root:xml(entries[file]);
      const objs=new Map(children(child(r,'resources'),'object').map(o=>[attr(o,'id'),o]));
      models.set(file,objs);
    }
    return models.get(file);
  }
  function visit(file,id,matrix,base,objectConfig,stack){
    const key=file+'#'+id;
    if(stack.has(key))throw Error('Cyclic 3MF components');
    const o=model(file).get(id);
    if(!o)throw Error('Missing 3MF object '+id);
    const part=children(objectConfig,'part').find(p=>attr(p,'id')===id);
    const assigned=slot(meta(part,'extruder'))||base;
    const mesh=child(o,'mesh');
    if(mesh){
      const verts=children(child(mesh,'vertices'),'vertex'),tris=children(child(mesh,'triangles'),'triangle');
      const src=new Float32Array(3*verts.length);
      const v=new THREE.Vector3();
      for(let i=0;i<verts.length;i++){
        v.set(Number(attr(verts[i],'x')),Number(attr(verts[i],'y')),Number(attr(verts[i],'z'))).applyMatrix4(matrix);
        if(![v.x,v.y,v.z].every(Number.isFinite))throw Error('Invalid 3MF vertex');
        v.toArray(src,3*i);
      }
      const positions=new Float32Array(9*tris.length),colors=new Float32Array(positions.length),flip=matrix.determinant()<0;
      if(assigned)hasAssignments=true;
      for(let i=0;i<tris.length;i++){
        const t=tris[i],code=attr(t,'paint_color').toUpperCase();
        let s=assigned||1;
        if(code){
          hasAssignments=true;
          if(flatPaint.has(code))s=flatPaint.get(code);else unsupported.add(code);
        }
        const c=rgb(s);
        const ids=['v1',flip?'v3':'v2',flip?'v2':'v3'];
        for(let k=0;k<3;k++){
          const ix=Number(attr(t,ids[k])),j=i*9+k*3;
          if(!Number.isInteger(ix)||ix<0||ix>=verts.length)throw Error('Invalid 3MF triangle index');
          positions[j]=src[ix*3];positions[j+1]=src[ix*3+1];positions[j+2]=src[ix*3+2];
          colors[j]=c.r;colors[j+1]=c.g;colors[j+2]=c.b;
        }
      }
      meshes.push({positions,colors});total+=positions.length;
    }
    stack.add(key);
    for(const c of children(child(o,'components'),'component')){
      const target=c.getAttributeNS(PRODUCTION,'path')||attr(c,'p:path');
      visit(resolvePath(file,target),attr(c,'objectid'),matrix.clone().multiply(transform(c)),assigned,objectConfig,stack);
    }
    stack.delete(key);
  }
  for(const item of children(child(root,'build'),'item')){
    const id=attr(item,'objectid'),target=item.getAttributeNS(PRODUCTION,'path')||attr(item,'p:path');
    const oc=cfg.get(id);
    visit(resolvePath(main,target),id,transform(item),slot(meta(oc,'extruder')),oc,new Set());
  }
  if(!hasAssignments||!total)return null;
  const positions=new Float32Array(total),colors=new Float32Array(total);
  let offset=0;
  for(const m of meshes){positions.set(m.positions,offset);colors.set(m.colors,offset);offset+=m.positions.length;}
  const warnings=[];
  if(missing.size)warnings.push('No saved colour for filament '+[...missing].sort((a,b)=>a-b).join(', ')+'; used grey. Refresh Iris Spools if this is a raw Iris export.');
  if(unsupported.size)warnings.push('Some subdivided/unsupported paint codes were imported using their base filament.');
  return {positions,colors,warnings};
}
