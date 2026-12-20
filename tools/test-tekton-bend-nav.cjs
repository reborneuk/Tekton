const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/renderer/ui/printtools.js','utf8');
const listeners=new Map(), document={addEventListener(t,f,o){assert(o.capture);listeners.set(t,f)},removeEventListener(t,f,c){assert(c);assert.equal(listeners.get(t),f);listeners.delete(t)}};
const enable=vm.runInNewContext(src.slice(src.indexOf('function enableBendNavigation'),src.indexOf('function positionBendPanel'))+'\nenableBendNavigation',{document});
const canvas={},inside={},nav={},outside={},handlers=Object.fromEntries(['leftDown','hover','leave','contextMenu','dblclick'].map(n=>[n,()=>n])),saved={...handlers};
const panel={style:{},parentElement:{style:{}},contains:t=>t===inside,setAttribute(k,v){this[k]=v}};
const app={editor:{viewport:{canvas,handlers}},viewEl:{querySelector:()=>({contains:t=>t===nav})}};
for(let i=0;i<2;i++){const stop=enable({el:panel},app);assert.equal(panel.parentElement.style.pointerEvents,'none');assert.equal(panel.style.pointerEvents,'auto');assert(Object.values(handlers).every(x=>x===null));for(const [type,f] of listeners)for(const target of [canvas,inside,nav,outside]){let blocked=0;f({type,target,preventDefault(){blocked++},stopImmediatePropagation(){blocked++}});assert.equal(blocked,type==='drop'||target===outside?2:0)}stop();assert.deepEqual(handlers,saved);assert.equal(listeners.size,0)}
assert(src.includes('stopDrag(); stopNavigation();'));console.log('PASS Bend navigation routing, edit suppression, drop guard, cleanup and reopening');
