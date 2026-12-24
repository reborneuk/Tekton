const assert=require('node:assert/strict'),fs=require('node:fs');
const src=fs.readFileSync('src/renderer/app.js','utf8');
const a=src.indexOf('  _rotatePinTransfer(delta) {'),b=src.indexOf('  _key(e) {',a);
const k=src.indexOf('    const t = e.target;',b),end=src.indexOf("    if (key === 'Delete'",k);
const App=new Function('document',`return class TestApp { ${src.slice(a,b)} _key(e){${src.slice(k,end)} this.reachedNormalKeys=true;} }`)({querySelector:()=>null});
const app=new App(),field={value:0};let previews=0;
app.editor={tool:'pinTransfer',pinTransfer:{stage:3,angle:0,pattern:[{x:1,y:2}]},refreshPinTransferPreview(){previews++;}};
app.banner={querySelector:()=>field};app.dashboard={isOpen:false};app.meshMode={active:false};app._isFlat=()=>false;app._isVoxel=()=>false;
function key(key,extra={}){let consumed=0;app.reachedNormalKeys=false;app._key({key,preventDefault(){consumed++},stopPropagation(){},...extra});return consumed;}
assert.equal(key('ArrowRight'),1);assert.equal(app.editor.pinTransfer.angle,5);assert.equal(field.value,5);
assert.equal(key('ArrowLeft',{shiftKey:true}),1);assert.equal(app.editor.pinTransfer.angle,4);assert.equal(previews,2);
assert.equal(app.reachedNormalKeys,false);assert.deepEqual(app.editor.pinTransfer.pattern,[{x:1,y:2}]);
for(const flags of [{ctrlKey:true},{metaKey:true},{altKey:true}]){key('ArrowRight',flags);assert.equal(app.editor.pinTransfer.angle,4);}
app.editor.pinTransfer.stage=1;key('ArrowLeft');assert.equal(app.editor.pinTransfer.angle,4);
app.editor.pinTransfer.stage=3;app.editor.tool='select';key('ArrowLeft');assert.equal(app.reachedNormalKeys,true);assert.equal(app.editor.pinTransfer.angle,4);
app.editor.tool='pinTransfer';app.editor.busy=true;key('ArrowRight');assert.equal(app.editor.pinTransfer.angle,4);app.editor.busy=false;
assert.equal(app._pinTransferArrow({key:'ArrowLeft'}),true);assert.equal(app.editor.pinTransfer.angle,-1);assert.equal(field.value,-1);
assert.equal(previews,3);
console.log('PASS 5°/1° rotation, input synchronisation, locked pattern, modifier/stage guards and normal arrow routing');
