// Complementary quarter-circle profiles, in millimetres, for a straight fillet.
export function filletProfile(params = {}) {
  const bounded = (value, fallback, min, max) => {
    const n = Number(value ?? fallback);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  };
  const radius = bounded(params.radius, 5, 0.1, 250);
  const length = bounded(params.length, 20, 0.1, 500);
  const segments = Math.round(bounded(params.segments, 32, 4, 128));
  const convex = params.profile === 'convex';
  const points = [[0, 0], [radius, 0]];
  for (let i = 1; i < segments; i++) {
    const a = Math.PI * i / (2 * segments);
    points.push(convex ? [radius * Math.cos(a), radius * Math.sin(a)]
      : [radius * (1 - Math.sin(a)), radius * (1 - Math.cos(a))]);
  }
  points.push([0, radius]);
  return { points, length };
}
