const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
const config = JSON.parse(read('electron-builder.json'));
assert.equal(pkg.version,'2.0.0');
assert.equal(lock.version,pkg.version);
assert.equal(lock.packages[''].version,pkg.version);
assert.equal(config.productName,pkg.productName);
assert.equal(config.directories.output,'release/${version}');
assert.equal(config.publish,null);
for (const file of ['src/renderer/index.html','src/renderer/app.js','src/renderer/ui/dialogs.js']) assert.ok(read(file).includes('Tekton v2.00'),file);
for (const file of ['electron/main.js','electron/preload.js','electron/slicer.cjs','electron/iris.cjs','electron/updater.js','electron/models.js','package.json','LICENSE','NOTICE','THIRD_PARTY_NOTICES.md','TEKTON-CHANGES.md','MODIFIED-FILES.md']) {
  assert.ok(config.files.includes(file),'Missing packaged file: '+file);
  assert.ok(fs.existsSync(path.join(root,file)),file);
}
// All relative requires in packaged Electron source must resolve to included files.
for (const file of config.files.filter(f=>/^electron\/.+\.(js|cjs)$/.test(f))) {
  for (const [,specifier] of read(file).matchAll(/require\(['"](\.\.?\/[^'"]+)['"]\)/g)) {
    const rel = path.relative(root, require.resolve(path.resolve(root,path.dirname(file),specifier))).split(path.sep).join('/');
    assert.ok(config.files.includes(rel),file+' depends on unpackaged '+rel);
  }
}
assert.equal(config.nsis.deleteAppDataOnUninstall,false);
console.log('PASS release version and lockfile, branding, required Electron modules, notices and uninstall settings');
