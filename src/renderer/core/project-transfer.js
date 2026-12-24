import { cloneNode, History } from './doc.js';
import { cloneReferences } from './reference-images.mjs';

export function transferSnapshot(doc, selection = []) {
  return { nodes: doc.nodes.map(n => cloneNode(n)), notes: (doc.notes || []).map(n => ({ ...n, pos: [...n.pos] })), referenceImages: cloneReferences(doc.referenceImages), selection: [...selection] };
}

export function appendTransferred(stash, nodes) {
  if (!nodes.length) return [];
  const copies = nodes.map(n => cloneNode(n, true));
  if (!stash.history) {
    stash.history = new History();
    stash.history.reset(transferSnapshot(stash.doc));
  }
  const next = { ...stash.doc, nodes: [...stash.doc.nodes, ...copies] };
  stash.history.push(transferSnapshot(next, copies.map(n => n.id)));
  stash.doc.nodes = next.nodes;
  stash.dirty = true;
  return copies;
}
