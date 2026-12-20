import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseMaterialOBJ} from '../src/renderer/core/objmaterials.mjs';
for (const [dir, count, faces] of [[process.argv[2],1,8502],[process.argv[3],11,42500]]) {
 const obj=fs.readFileSync(dir+'/tinker.obj','utf8'), mtl=fs.readFileSync(dir+'/obj.mtl','utf8');
 const parts=parseMaterialOBJ(obj,[mtl]);
 assert.equal(parts.length,count); assert.equal(parts.reduce((n,p)=>n+p.positions.length/9,0),faces);
 const vertices=[]; let part=-1, offset=0, rgb; const palette=new Map(); let name;
 for(const l of mtl.split(/\r?\n/)){const a=l.trim().split(/\s+/);if(a[0]==='newmtl')name=a[1];if(a[0]==='Kd')palette.set(name,a.slice(1).map(Number));}
 for(const l of obj.split(/\r?\n/)){const a=l.trim().split(/\s+/);if(a[0]==='v')vertices.push(a.slice(1,4).map(Number));if(a[0]==='o'){part++;offset=0;}if(a[0]==='usemtl')rgb=palette.get(a[1]);if(a[0]==='f')for(const index of a.slice(1)){const v=vertices[Number(index)-1];for(let k=0;k<3;k++){assert.equal(parts[part].positions[offset],Math.fround(v[k]));const c=parts[part].colors[offset++];const srgb=c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055;assert.ok(Math.abs(srgb-rgb[k])<1e-6);}}}
 console.log(`PASS ${count} objects, ${faces} faces: every coordinate and colour`);
}
