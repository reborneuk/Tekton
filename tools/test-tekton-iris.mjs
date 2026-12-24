import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {EventEmitter} from 'node:events';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{irisSpools,irisScript,launchIris}=require('../electron/iris.cjs');
const folder=mkdtempSync(join(tmpdir(),'iris-bridge-'));
try{
 writeFileSync(join(folder,'Iris_settings.json'),JSON.stringify({library:[{name:'Red',hex:'#ff0011'},{name:'Blue',hex:'#0000FF'}],slots:[1,0,null,1]}));
 assert.deepEqual(irisSpools(folder),[{name:'Blue',hex:'#0000FF'},{name:'Red',hex:'#FF0011'},null,{name:'Blue',hex:'#0000FF'}]);
 writeFileSync(join(folder,'Iris_spools.json'),JSON.stringify({library:[{name:'Project green',hex:'#00AA00'}],slots:[null,0,null,null]}));
 assert.deepEqual(irisSpools(folder),[null,{name:'Project green',hex:'#00AA00'},null,null]);
 writeFileSync(join(folder,'Iris_V1_148.py'),'');writeFileSync(join(folder,'Iris_V1_147.py'),'');
 assert.equal(irisScript(folder),join(folder,'Iris_V1_148.py'));
 writeFileSync(join(folder,'Iris_V1_150.py'),'');assert.equal(irisScript(folder),join(folder,'Iris_V1_150.py'));
 let unref=false;await launchIris(irisScript(folder),'model with space.3mf',{platform:'win32',spawnFn:(cmd,args,options)=>{
  assert.equal(cmd,'py');assert.deepEqual(args,[irisScript(folder),'--from-tekton','model with space.3mf']);assert.equal(options.shell,undefined);assert.equal(options.cwd,folder);
  const e=new EventEmitter();e.unref=()=>unref=true;queueMicrotask(()=>e.emit('spawn'));return e;
 }});assert.ok(unref);
 console.log('PASS Iris spool order, empty slots, script selection and safe launch arguments');
}finally{rmSync(folder,{recursive:true,force:true});}
const wasm='data:application/wasm;base64,'+readFileSync(new URL('../node_modules/manifold-3d/manifold.wasm',import.meta.url)).toString('base64');
registerHooks({resolve(s,c,next){if(s==='manifold-3d/manifold.wasm?url')return {url:'data:text/javascript,export default '+JSON.stringify(wasm),shortCircuit:true};if(/\.woff2?(\?(url|inline))?$/.test(s))return {url:"data:text/javascript,export default ''",shortCircuit:true};return next(s,c);}});
globalThis.window={};
const {initSolid}=await import('../src/renderer/core/solid.js');assert.ok(await initSolid());
const {makeShape,makeGroup}=await import('../src/renderer/core/doc.js');
const {exportModel}=await import('../src/renderer/core/io.js');
const {unzipSync,strFromU8}=await import('three/examples/jsm/libs/fflate.module.js');
const red=makeShape('box',{},'#FF0000'),blue=makeShape('box',{},'#0000FF');blue.matrix[12]=50;
const group=makeGroup([red,blue],'bundle'),ignored=makeShape('box',{},'#00FF00');
const ed={selectedNodes:()=>[group],doc:{nodes:[group,ignored]}};
const handoff=await exportModel(ed,'3mf',{selectedOnly:true,iris:true});
const xml=strFromU8(unzipSync(handoff.data)['3D/3dmodel.model']);
assert.match(xml,/Tekton Iris handoff/);assert.match(xml,/#FF0000FF/);assert.match(xml,/#0000FFFF/);assert.doesNotMatch(xml,/#00FF00FF/);
assert.match(xml,/<triangle[^>]* p1="1"/);
const normal=await exportModel(ed,'3mf',{selectedOnly:true});assert.doesNotMatch(strFromU8(unzipSync(normal.data)['3D/3dmodel.model']),/Tekton Iris handoff| p1="/);
const uniform=await exportModel({selectedNodes:()=>[red]},'3mf',{selectedOnly:true,iris:true});
if(process.argv[2]){writeFileSync(join(process.argv[2],'multicolour.3mf'),handoff.data);writeFileSync(join(process.argv[2],'uniform.3mf'),uniform.data);writeFileSync(join(process.argv[2],'normal.3mf'),normal.data);}
console.log('PASS selected multicolour bundle export retains per-face RGB, ordinary export remains unchanged');
