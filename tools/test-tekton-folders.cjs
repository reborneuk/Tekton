const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tekton-folders-'));
const source = fs.readFileSync(path.join(__dirname,'../electron/main.js'),'utf8');
const block = source.slice(source.indexOf('function fileDialogKey('), source.indexOf("ipcMain.handle('dialog:pick-folder'"));
const dirs = ['import','project','export','downloads'].map(n => path.join(root,n));
for (const d of dirs) fs.mkdirSync(d);
const [imp,proj,exp,downloads] = dirs;
const stl = path.join(imp,'a.stl'), svg = path.join(imp,'b.svg'), design = path.join(proj,'a.dabble');
for (const f of [stl,svg,design]) fs.writeFileSync(f,'test');
let settings = {downloadDir:downloads}, saved, response, options;
const handlers = {};
function boot() { vm.runInNewContext(block,{fs,path,Buffer,settings,saveSettings:()=>{saved=JSON.stringify(settings)},win:{},app:{getPath:()=>downloads},ipcMain:{handle:(k,v)=>handlers[k]=v},dialog:{showOpenDialog:async(w,o)=>{options=o;return response},showSaveDialog:async(w,o)=>{options=o;return response}}}); }
const open = opts => handlers['dialog:open'](null,opts), save = opts => handlers['dialog:save'](null,opts);
const imports={title:'Import',multi:true,filters:[{extensions:['stl','svg']}]}, projects={filters:[{extensions:['dabble']}]}, exportOpts={defaultName:'out.stl',data:'test',filters:[{extensions:['stl']}]};
(async()=>{try {
boot(); response={canceled:false,filePaths:[stl,svg]}; assert.equal((await open(imports)).length,2); assert.equal(settings.lastFileFolders.import,imp); assert.equal(options.properties.length,2);
response={canceled:false,filePaths:[design]}; await open(projects); assert.equal(settings.lastFileFolders.project,proj);
response={canceled:false,filePath:path.join(exp,'out.stl')}; await save(exportOpts); assert.equal(options.defaultPath,path.join(downloads,'out.stl')); assert.equal(settings.lastFileFolders.export,exp);
settings=JSON.parse(saved); boot(); response={canceled:true}; await open(imports); assert.equal(options.defaultPath,imp); await open(projects); assert.equal(options.defaultPath,proj); await save(exportOpts); assert.equal(options.defaultPath,path.join(exp,'out.stl')); assert.equal(settings.lastFileFolders.export,exp);
await save({...projects,defaultName:'copy.dabble',data:'test'}); assert.equal(options.defaultPath,path.join(proj,'copy.dabble'));
fs.rmSync(imp,{recursive:true}); await open(imports); assert.equal(options.defaultPath,undefined);
fs.rmSync(exp,{recursive:true}); await save(exportOpts); assert.equal(options.defaultPath,path.join(downloads,'out.stl'));
settings.askWhereToSave=false; assert.equal(await save(exportOpts),path.join(downloads,'out.stl')); assert.equal(await save(exportOpts),path.join(downloads,'out (2).stl'));
console.log('PASS: multi-import, independent folders, restart persistence, cancellation, missing folders, project save, silent export and collision handling');
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1});
