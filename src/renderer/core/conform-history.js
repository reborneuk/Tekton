import { cloneNode, mat4 } from './doc.js';

// Store the original node in the relief's local frame, not world coordinates.
export function retainConformProfile(source, relief, mode) {
  const original = cloneNode(source);
  delete original.conformOriginal;
  mat4(relief.matrix).invert().multiply(mat4(source.matrix)).toArray(original.matrix);
  relief.conformOriginal = original;
  relief.conformMode = mode;
  return relief;
}

export function restoreConformProfile(relief) {
  if (!relief.conformOriginal) return null;
  const original = cloneNode(relief.conformOriginal, true);
  original.id = relief.id;
  mat4(relief.matrix).multiply(mat4(original.matrix)).toArray(original.matrix);
  for (const key of ['name','color','transparent','shader','locked','hidden']) original[key] = relief[key];
  return original;
}
