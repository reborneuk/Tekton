// Run the self-contained source regression suite from a clean checkout.
// Fixture-based diagnostics are retained for manual testing with their original inputs.
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const fixtureChecks = new Set([
  'tools/test-tekton-fillet-loop.mjs',
  'tools/test-tekton-plate-curved.mjs',
  'tools/test-tekton-obj.mjs',
]);
const superseded = new Set(['tests/geordie-v155.mjs']);
const candidates = ['tests', 'tools'].flatMap(dir => readdirSync(path.join(root, dir))
  .filter(name => /\.(mjs|cjs)$/.test(name) && (dir === 'tests' || name.startsWith('test-')) && name !== 'test-source.mjs')
  .map(name => dir + '/' + name)).sort();
let pass = 0, fail = 0;
for (const test of candidates) {
  if (fixtureChecks.has(test) || superseded.has(test)) continue;
  const result = spawnSync(process.execPath, [test], {
    cwd: root, encoding: 'utf8', timeout: 60000, maxBuffer: 8 * 1024 * 1024,
  });
  if (result.status === 0 && !result.error) { pass++; }
  else { fail++; console.error('FAIL', test, result.error || '', result.stdout || '', result.stderr || ''); }
}
console.log(`${pass} passed, ${fail} failed, ${fixtureChecks.size} external-fixture diagnostics excluded, ${superseded.size} superseded historical check excluded.`);
if (fail || !pass) process.exitCode = 1;
