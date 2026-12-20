// Optional actual Electron smoke test; run using existing Tekton runner:
// npm run build && node tools/run.js --smoke=tools/smoke-craft.js
const app=window.dabble, failures=[], check=(name,ok)=>{if(!ok)failures.push(name);};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.dashboard.hide();
app.setViewMode('design');
const original=app.editor.doc;
app.wsTabs.craft.click();
for(let i=0;i<100&&!app.craft.ready;i++)await wait(100);
check('Craft loaded and initialised',app.craft.ready);
const frame=app.craft.frame;
check('Craft visible',getComputedStyle(app.craftRoot).display!=='none');
check('3D editor disabled',app.editor.disabled);
check('3D viewport hidden',getComputedStyle(document.querySelector('#app > .main')).display==='none');
for(const mode of ['laser','cnc','vcnc','script','design']){
 app.setViewMode(mode);check(mode+' route',app.viewMode===mode&&getComputedStyle(app.craftRoot).display==='none');
 app.setViewMode('craft');check(mode+' return',app.craft.frame===frame&&app.craft.ready&&app.editor.doc===original);
}
app.setViewMode('design');check('3D re-enabled',!app.editor.disabled);
if(failures.length)throw Error('Craft smoke failed: '+failures.join(', '));
console.log('Craft Electron smoke passed: loaded, workspace switching, frame retained, 3D state untouched.');
