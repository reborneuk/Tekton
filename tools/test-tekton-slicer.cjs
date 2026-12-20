const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { detectSlicer, launchSlicer } = require('../electron/slicer.cjs');
(async () => {
 const exe = 'D:\\Program Files\\AnycubicSlicerNext\\AnycubicSlicerNext.exe';
 assert.equal(detectSlicer('', {}, p => p === exe, 'win32'), exe);
 assert.equal(detectSlicer('custom.exe', {}, p => p === 'custom.exe', 'win32'), 'custom.exe');
 assert.equal(detectSlicer('missing.exe', {}, p => p === exe, 'win32'), '');
 assert.equal(detectSlicer('', {}, () => true, 'linux'), '');
 const file = 'C:\\Temp\\My model.3mf';
 let unref = false;
 await launchSlicer(exe, file, { platform:'win32', spawnFn: (cmd,args,opts) => {
   assert.equal(cmd,exe); assert.deepEqual(args,[file]); assert.equal(opts.shell,undefined); assert.equal(opts.cwd,'D:\\Program Files\\AnycubicSlicerNext');
   const child = new EventEmitter(); child.unref = () => { unref = true; }; queueMicrotask(() => child.emit('spawn')); return child;
 }});
 assert.equal(unref,true);
 await assert.rejects(launchSlicer(exe,file,{spawnFn:()=>{const c=new EventEmitter();queueMicrotask(()=>c.emit('error',new Error('launch failed')));return c;}}), /launch failed/);
 console.log('Slicer detection, argument handling and launch failure tests passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
