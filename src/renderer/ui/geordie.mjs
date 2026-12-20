const storageKey = 'tekton.geordieMode';
let enabled = false;
try { enabled = globalThis.localStorage?.getItem(storageKey) === '1'; } catch {}
export function geordieEnabled() { return enabled; }
export function toggleGeordie() {
  enabled = !enabled;
  try { globalThis.localStorage?.setItem(storageKey, enabled ? '1' : '0'); } catch {}
  return enabled;
}
const exact = new Map([
  ['Saved', 'Champion, pet! Saved.'],
  ['Working…', 'Haad yer horses…'],
  ['Select two or more shapes to group', 'Pick at least two shapes, ye daft bugger.'],
  ['Cruise off', 'Cruise off. Gan canny.'],
  ['Cruise on: drag a shape onto other shapes', 'Cruise on: hoy a shape onto another shape.'],
  ['Discard mesh changes?', 'Hoy yer mesh changes oot?'],
  ['Everything done since this shape was opened for editing will be lost.', 'Everything ye changed since opening this shape will be lost.'],
  ['Cancel', 'Divvent bother'], ['Discard', 'Hoy it oot'], ['OK', 'Why aye'],
]);
export function geordieMessage(message, kind = 'info') {
  if (!enabled || typeof message !== 'string') return message;
  if (exact.has(message)) return exact.get(message);
  if (message.startsWith('Exported to ')) return 'Job’s a good’un! ' + message;
  if (/^(Imported|Copied|Sent|Saved a copy|Saved picture|Saved the drawing)/.test(message)) return 'Champion, pet! ' + message;
  if (kind === 'error') return 'Well, that’s buggered it. ' + message;
  if (kind === 'warn') return 'Gan canny, pet. ' + message;
  return message;
}
export function isGeordieShortcut(e) {
  return !!e.ctrlKey && !!e.shiftKey && !!e.altKey && !e.metaKey && e.key.toLowerCase() === 'g';
}
