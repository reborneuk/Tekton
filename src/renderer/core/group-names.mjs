// Project-local, monotonic counters. Names are metadata, never geometry.
export function groupLabel(node) { return node.mode === 'bundle' ? 'Bundle' : 'Group'; }
export function ensureGroupNames(doc) {
  const counters = doc.groupNameCounters ||= { Group: 0, Bundle: 0 };
  const groups = [];
  function visit(nodes) {
    for (const n of nodes) {
      if (n.children) visit(n.children);
      if (n.type === 'group') groups.push(n);
    }
  }
  visit(doc.nodes);
  for (const label of ['Group', 'Bundle']) {
    counters[label] = Number.isSafeInteger(counters[label]) && counters[label] >= 0 ? counters[label] : 0;
    for (const n of groups) {
      if (groupLabel(n) !== label || n.groupNameAssigned) continue;
      const match = new RegExp(`^${label} (\\d+)$`).exec(n.name || '');
      if (match && Number.isSafeInteger(Number(match[1]))) counters[label] = Math.max(counters[label], Number(match[1]));
    }
  }
  for (const n of groups) {
    if (n.groupNameAssigned) continue;
    const label = groupLabel(n);
    if (!n.name || n.name === label) n.name = `${label} ${++counters[label]}`;
    n.groupNameAssigned = true;
  }
  return counters;
}

// Preserve identity when extending exactly one container of the same category.
// Explicit names (Edit parts) take precedence. Mixed containers get a new name.
export function retainGroupName(target, members, explicitName = null) {
  const containers = members.filter(n => n.type === 'group');
  const source = containers.length === 1 && groupLabel(containers[0]) === groupLabel(target)
    ? containers[0] : null;
  const name = explicitName ?? (source?.groupNameAssigned ? source.name : null);
  if (name !== null) {
    target.name = name;
    target.groupNameAssigned = true;
  }
  return target;
}
