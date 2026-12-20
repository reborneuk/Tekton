const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
function detectSlicer(configured, env = process.env, exists = fs.existsSync, platform = process.platform) {
  if (configured) return exists(configured) ? configured : '';
  if (platform !== 'win32') return '';
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], 'D:\\Program Files', 'C:\\Program Files', env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, 'Programs')];
  return roots.filter(Boolean).map(root => path.win32.join(root, 'AnycubicSlicerNext', 'AnycubicSlicerNext.exe')).find(p => exists(p)) || '';
}
async function launchSlicer(executable, file, { spawnFn = spawn, platform = process.platform } = {}) {
  const mac = platform === 'darwin' && executable.endsWith('.app');
  const child = spawnFn(mac ? 'open' : executable, mac ? ['-a', executable, file] : [file], { detached: true, stdio: 'ignore', ...(mac ? {} : { cwd: (platform === 'win32' ? path.win32 : path).dirname(executable) }) });
  await new Promise((resolve, reject) => { child.once('error', reject); child.once('spawn', resolve); });
  child.unref();
}
module.exports = { detectSlicer, launchSlicer };
