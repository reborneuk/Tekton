export function ordered(entries, ids) {
  const rank = new Map(ids.map((id, i) => [id, i]));
  return [...entries].sort((a,b) => (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity));
}
export function reorder(all, ids, visible, source, target) {
  const subset = visible.map(e => e.id), from = subset.indexOf(source), to = subset.indexOf(target);
  const full = ordered(all, ids).map(e => e.id);
  if (from < 0 || to < 0 || from === to) return full;
  const set = new Set(subset);
  subset.splice(from, 1); subset.splice(to, 0, source);
  let i = 0;
  return full.map(id => set.has(id) ? subset[i++] : id);
}
