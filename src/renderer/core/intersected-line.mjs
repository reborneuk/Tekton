// One simple CCW outline: adjacent arms meet at the intersection of their flanks.
// Diameter is twice the nominal centre-to-tip distance, including rounded tips.
export function intersectedLineOutline(p = {}) {
  const bounded = (v, fallback, lo, hi) => Math.min(hi, Math.max(lo, Number.isFinite(Number(v)) ? Number(v) : fallback));
  const n = Math.round(bounded(p.arms, 4, 2, 64));
  const radius = bounded(p.diameter, 20, 1, 500) / 2;
  const rounded = p.ends === 'rounded';
  const halfAngle = Math.PI / n;
  // Keep the valleys distinct even at very high arm counts or short diameters.
  const cot = n === 2 ? 0 : 1 / Math.tan(halfAngle);
  const h = Math.min(bounded(p.width, 2, 0.1, 100) / 2, 0.98 * radius / (cot + (rounded ? 1 : 0) || 1));
  const phase = (n === 4 ? Math.PI / 4 : Math.PI / 2) + bounded(p.rotation, 0, -360, 360) * Math.PI / 180;
  const points = [];
  for (let i = 0; i < n; i++) {
    const a = phase + i * 2 * halfAngle, c = Math.cos(a), s = Math.sin(a);
    const add = (x, y) => points.push([x*c-y*s, x*s+y*c]);
    if (rounded) {
      for (let j = 0; j <= 16; j++) {
        const t = -Math.PI/2 + Math.PI*j/16;
        add(radius-h+h*Math.cos(t), h*Math.sin(t));
      }
    } else { add(radius,-h); add(radius,h); }
    if (n > 2) add(h*cot,h);
  }
  return points;
}
