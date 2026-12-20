import assert from 'node:assert/strict';
import fs from 'node:fs';
// Dependency-free test of the actual document/history functions with a translation-only matrix stand-in.
const stub=`const THREE={Matrix4:class {fromArray(a){this.a=[...a];return this} invert(){for(let i=12;i<15;i++)this.a[i]*=-1;return this} multiply(b){for(let i=12;i<15;i++)this.a[i]+=b.a[i];return this} toArray(a){a.splice(0,16,...this.a);return a}}};`;
const url=s=>'data:text/javascript;base64,'+Buffer.from(s).toString('base64');
const docURL=url(fs.readFileSync(new URL('../src/renderer/core/doc.js',import.meta.url),'utf8').replace("import * as THREE from 'three';",stub));
const d=await import(docURL);
const h=await import(url(fs.readFileSync(new URL('../src/renderer/core/conform-history.js',import.meta.url),'utf8').replace('./doc.js',docURL)));
const source=d.makeShape('mesh',{mesh:{id:'original',positions:new Float32Array([1,2,3,4,5,6,7,8,9])}},'#111111');source.matrix[12]=10;source.matrix[14]=3;
const relief=d.makeShape('mesh',{mesh:{id:'relief',positions:new Float32Array([2,3,4])}});relief.id=source.id;relief.matrix[12]=12;relief.matrix[14]=8;
h.retainConformProfile(source,relief,'raised');relief.matrix[12]+=20;relief.color='#ffff00';
const copy=d.cloneNode(relief);assert.notEqual(copy.conformOriginal.matrix,relief.conformOriginal.matrix);
const loaded=d.deserializeDoc(d.serializeDoc({...d.newDoc('test'),nodes:[copy]})).nodes[0];
const restored=h.restoreConformProfile(loaded);assert.equal(restored.matrix[12],30);assert.equal(restored.matrix[14],3);assert.equal(restored.color,'#ffff00');assert.equal(restored.id,source.id);assert.deepEqual(restored.params.mesh.positions,source.params.mesh.positions);assert.equal(restored.conformOriginal,undefined);assert.equal(h.restoreConformProfile(source),null);
console.log('PASS: original mesh round trip, clone isolation, relative translation, colour and identity, legacy guard');
