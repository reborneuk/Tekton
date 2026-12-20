const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('src/renderer/editor.js','utf8');
const method=vm.runInNewContext('({'+s.slice(s.indexOf('  distribute(axis'),s.indexOf('  mirror(axis)'))+'})',{T:(...v)=>v}).distribute;
for(const axis of ['x','y','z']) for(const mode of ['gaps','centres','fixed']) for(const anchor of ['first','last']) {
 const nodes=[{min:0,max:10},{min:14,max:34},{min:80,max:85}];let commits=0;
 const ed={movableNodes:()=>nodes,bounds: n=>({min:{[axis]:n[0].min},max:{[axis]:n[0].max}}),startMatrices:()=>null,applyLocal:([n],s,v)=>{const i='xyz'.indexOf(axis);v.forEach((x,j)=>{if(i!==j)assert.equal(x,0)});n.min+=v[i];n.max+=v[i]},sync(){},commit(){commits++},emit(){}};
 assert.equal(method.call(ed,axis,mode,7,anchor),true);assert.equal(commits,1);
 const [a,b,c]=nodes;const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-8);
 near(a.max-a.min,10);near(b.max-b.min,20);near(c.max-c.min,5);
 if(mode==='centres')near((b.min+b.max)-(a.min+a.max),(c.min+c.max)-(b.min+b.max));else near(b.min-a.max,c.min-b.max);
 if(mode==='fixed'){near(b.min-a.max,7);near(anchor==='first'?a.min:c.max,anchor==='first'?0:85)}else{near(a.min,0);near(c.max,85)}
 assert.equal(method.call(ed,axis,'fixed',-1),false);assert.equal(commits,1);
}
console.log('PASS: 18 axis/mode/anchor combinations, dimensions, stationary ends, single commit, invalid gap');
