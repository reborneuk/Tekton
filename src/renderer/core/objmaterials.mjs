// OBJ face materials, preserving explicit object boundaries (not material groups).
const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
export function parseMaterialOBJ(source, libraries) {
  const palette = new Map();
  for (const library of libraries) {
    let name;
    for (const line of library.split(/\r?\n/)) {
      const [key, ...args] = line.trim().split(/\s+/);
      if (key === 'newmtl') name = args.join(' ');
      if (key === 'Kd' && name) {
        const rgb = args.slice(0, 3).map(Number);
        if (rgb.length === 3 && rgb.every(Number.isFinite)) palette.set(name, rgb.map(v => linear(Math.max(0, Math.min(1, v)))));
      }
    }
  }
  const vertices = [], objects = [];
  let current = { name: 'Object', positions: [], colors: [] }, material;
  const finish = () => {
    if (current.positions.length) objects.push({ name: current.name, positions: Float32Array.from(current.positions), colors: Float32Array.from(current.colors) });
  };
  for (const line of source.split(/\r?\n/)) {
    const [key, ...args] = line.split('#')[0].trim().split(/\s+/);
    if (key === 'v') {
      const p = args.slice(0, 3).map(Number);
      if (p.length !== 3 || !p.every(Number.isFinite)) throw new Error('Invalid OBJ vertex');
      vertices.push(p);
    } else if (key === 'o') {
      finish(); current = { name: args.join(' ') || 'Object', positions: [], colors: [] };
    } else if (key === 'usemtl') material = args.join(' ');
    else if (key === 'f') {
      if (args.length !== 3) throw new Error('Material archive requires triangulated OBJ faces');
      const rgb = palette.get(material);
      if (!rgb) throw new Error('Missing OBJ diffuse material: ' + (material || '(none)'));
      for (const arg of args) {
        const i = Number(arg.split('/')[0]);
        const p = vertices[i < 0 ? vertices.length + i : i - 1];
        if (!Number.isInteger(i) || !p) throw new Error('Invalid OBJ face index');
        current.positions.push(...p); current.colors.push(...rgb);
      }
    }
  }
  finish();
  if (!objects.length) throw new Error('No OBJ triangles found');
  return objects;
}
