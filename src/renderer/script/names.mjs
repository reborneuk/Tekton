import { ensureGroupNames, retainGroupName } from '../core/group-names.mjs';
// Allocate only on the new tree, using a copy of the active project's counters.
export function applyScriptNames(nodes, previous) {
  const doc = {nodes: [], groupNameCounters: {...previous}};
  function visit(node) {
    if (node.type !== 'group') return;
    for (const child of node.children) visit(child);
    if (!node.groupNameAssigned) retainGroupName(node, node.children);
    doc.nodes = [node];
    ensureGroupNames(doc);
  }
  for (const node of nodes) visit(node);
  return doc.groupNameCounters;
}
