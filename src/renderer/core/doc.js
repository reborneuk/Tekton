// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
// Document model: a tree of shape / group nodes, each carrying an affine matrix.
// Top level node matrices are world matrices; child matrices are relative to the group.
import * as THREE from 'three';
import { ensureGroupNames } from './group-names.mjs';
import { History, MAX_HISTORY_CHANGES, historyEqual } from './history.mjs';
import { referenceSerializer, restoreReferences } from './reference-images.mjs';

let counter = 1;
export const uid = (prefix = 'n') =>
  prefix + Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 6);

export const IDENT = Object.freeze([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

export const PALETTE = [
  '#e53935', '#f4511e', '#fb8c00', '#fdd835', '#c0ca33', '#7cb342', '#43a047', '#00897b',
  '#00acc1', '#039be5', '#1e88e5', '#3949ab', '#5e35b1', '#8e24aa', '#d81b60', '#f06292',
  '#6d4c41', '#a1887f', '#ffffff', '#cfd8dc', '#90a4ae', '#546e7a', '#37474f', '#212121',
];

export function makeShape(kind, params = {}, color = '#e53935', name = '') {
  return {
    id: uid(), type: 'shape', kind, name, params: { ...params }, color,
    hole: false, transparent: false, locked: false, hidden: false, matrix: [...IDENT],
  };
}

// mode: 'union' | 'intersect' | 'bundle'
export function makeGroup(children, mode = 'union') {
  const firstSolid = children.find((c) => !c.hole) || children[0];
  return {
    id: uid(), type: 'group', mode, name: '', children, color: firstSolid ? firstSolid.color : '#e53935',
    multicolor: mode === 'bundle', hole: children.every((c) => c.hole), transparent: false,
    locked: false, hidden: false, matrix: [...IDENT],
  };
}

// Params are treated as immutable values (always replaced, never mutated in place),
// so clones can safely share heavy payloads such as imported meshes.
export function cloneNode(node, freshIds = false) {
  const out = { ...node, matrix: [...node.matrix] };
  if (freshIds) out.id = uid();
  if (node.params) out.params = { ...node.params };
  if (node.children) out.children = node.children.map((c) => cloneNode(c, freshIds));
  if (node.conformOriginal) out.conformOriginal = cloneNode(node.conformOriginal, freshIds);
  return out;
}

export const mat4 = (arr) => new THREE.Matrix4().fromArray(arr);

/** Does the node carry its own per-vertex colours (a multicolour group, or a painted mesh)? */
export const ownColors = (node) => (node.type === 'group' ? (node.params?.mesh ? !!node.params.mesh.colors : !!node.multicolor) : node.kind === 'mesh' && !!(node.params && node.params.mesh && node.params.mesh.colors));

const round5 = (v) => Math.round(v * 1e5) / 1e5;

function paramKey(params) {
  return JSON.stringify(params, (key, value) => {
    if (key === 'mesh') return value && value.id;
    if (key === 'polys' || key === 'image' || key === 'strokes' || key === 'sketch') return undefined;
    return value;
  });
}

// A string that fully determines the geometry of a node (not its own transform / colour).
const styleKey = (node) => (node.roundStyle === 'bevel' ? 'b' : 'r' + (node.roundSegs > 0 ? Math.round(node.roundSegs) : ''));
const roundKey = (node) => (node.round > 0 ? '~' + styleKey(node) + round5(node.round) + (node.roundEdges && node.roundEdges !== 'all' ? ':' + node.roundEdges : '') : '')
  + (node.fillet > 0 ? '~f' + styleKey(node) + round5(node.fillet) : '');

export function geomKey(node) {
  if (node.round > 0 || node.fillet > 0) return geomKey({ ...node, round: 0, fillet: 0 }) + roundKey(node);
  if (node.type === 'shape') return node.kind + paramKey(node.params);
  if (node.params?.mesh) return 'filleted-group:' + node.params.mesh.id;
  const parts = node.children.map((c) =>
    geomKey(c) + '@' + c.matrix.map(round5).join(',') + (c.hole ? 'h' : 's') +
    (c.type === 'group' && c.multicolor ? 'm' : c.color));
  return 'G' + node.mode + '[' + parts.join('|') + ']';
}

export function walk(nodes, fn) {
  for (const n of nodes) {
    fn(n);
    if (n.children) walk(n.children, fn);
  }
}

export function countShapes(nodes) {
  let n = 0;
  walk(nodes, (x) => { if (x.type === 'shape') n += 1; });
  return n;
}

// ------------------------------------------------------------------ serialization
function toBase64(typed) {
  const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function fromBase64(b64, Type = Float32Array) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Type(bytes.buffer);
}

export function serializeDoc(doc, history = doc.operationHistory) {
  const meshes = {}, meshColors = {}, meshGroups = {};
  const refs = referenceSerializer(), referenceImages = refs.pack(doc.referenceImages);
  const strip = (node, child = strip) => {
    const out = { ...node };
    if (node.params) {
      out.params = { ...node.params };
      if (node.params.mesh) {
        const m = node.params.mesh;
        if (!meshes[m.id]) {
          meshes[m.id] = toBase64(m.positions);
          if (m.colors) meshColors[m.id] = toBase64(m.colors);
          if (m.groups) meshGroups[m.id] = toBase64(m.groups);
        }
        out.params.mesh = m.smooth ? { ref: m.id, smooth: true } : { ref: m.id };
      }
    }
    if (node.children) out.children = node.children.map(n=>child(n));
    if (node.conformOriginal) out.conformOriginal = child(node.conformOriginal);
    return out;
  };
  // Keep the existing document layout for older builds. The optional history
  // uses an interned node table; unchanged parts and all immutable mesh IDs are
  // shared across snapshots (including the current design's mesh dictionary).
  const nodes=doc.nodes.map(n=>strip(n));
  let operationHistory;
  if(history?.stack?.length>1){
    const pool=[], keys=new Map();
    const intern=node=>{
      const record=strip(node,intern), key=JSON.stringify(record);
      if(keys.has(key))return keys.get(key);
      const id=pool.length;pool.push(record);keys.set(key,id);return id;
    };
    // Histories created by the editor are already capped. Defence in depth
    // for any older/custom history, keeping the current state in the window.
    const first=Math.max(0,Math.min(history.index,history.stack.length-MAX_HISTORY_CHANGES-1));
    const end=Math.min(history.stack.length,first+MAX_HISTORY_CHANGES+1);
    const index=history.index-first;
    const states=history.stack.slice(first,end).map((state,i)=>{
      const current=i===index;
      return {nodes:(current?doc.nodes:state.nodes).map(intern),
        notes:current?(doc.notes||[]):state.notes,selection:state.selection||[],
        referenceImages:refs.pack(current?doc.referenceImages:state.referenceImages)};
    });
    const entries=history.entries.slice(first,end).map((e,i)=>i?{id:e.id,toggle:e.toggle??null}:null);
    operationHistory={version:1,index,serial:history.serial,pool,states,entries};
  }
  return JSON.stringify({
    app: 'DabbleCAD', version: 1, name: doc.name, nodes, meshes, meshColors, meshGroups, operationHistory,
    groupNameCounters: doc.groupNameCounters, workplane: doc.workplane, notes: doc.notes || [], referenceImages, referenceAssets: refs.assets, laser: doc.laser || null, cnc: doc.cnc || null, vcnc: doc.vcnc || null,
  });
}

export function deserializeDoc(text) {
  const raw = typeof text === 'string' ? JSON.parse(text) : text;
  if (!raw || raw.app !== 'DabbleCAD' || !Array.isArray(raw.nodes)) throw new Error('Not a DabbleCAD design file');
  const cache = {};
  const revive = (node, child = revive) => {
    const out = { hole: false, transparent: false, locked: false, hidden: false, name: '', ...node };
    out.matrix = Array.isArray(node.matrix) && node.matrix.length === 16 ? node.matrix.map(Number) : [...IDENT];
    if (out.params && out.params.mesh && out.params.mesh.ref) {
      const id = out.params.mesh.ref;
      if (!cache[id]) {
        cache[id] = { id, positions: fromBase64(raw.meshes[id]) };
        if (raw.meshColors && raw.meshColors[id]) cache[id].colors = fromBase64(raw.meshColors[id]);
        if (raw.meshGroups && raw.meshGroups[id]) cache[id].groups = fromBase64(raw.meshGroups[id], Int32Array);
        if (out.params.mesh.smooth) cache[id].smooth = true;
      }
      out.params = { ...out.params, mesh: cache[id] };
    }
    if (node.children) out.children = node.children.map(n=>child(n));
    if (node.conformOriginal) out.conformOriginal = child(node.conformOriginal);
    return out;
  };
  const doc = {
    groupNameCounters: raw.groupNameCounters,
    name: raw.name || 'Untitled design',
    nodes: raw.nodes.map(n=>revive(n)),
    workplane: { ...defaultWorkplane(), ...(raw.workplane || {}) },
    notes: Array.isArray(raw.notes) ? raw.notes : [],
    referenceImages: restoreReferences(raw.referenceImages,raw.referenceAssets||[]),
    laser: raw.laser || null,
    cnc: raw.cnc || null,
    vcnc: raw.vcnc || null,
  };
  ensureGroupNames(doc);
  if(raw.operationHistory){
    try{
      const h=raw.operationHistory;
      if(h.version!==1||!Array.isArray(h.pool)||!Array.isArray(h.states)||h.states.length>MAX_HISTORY_CHANGES+1)throw Error('Invalid saved operation history');
      // Children are interned before their parents, so forward references
      // (including cycles) are invalid. Reuse immutable historical nodes.
      const decoded=[];
      const ref=i=>{
        if(!Number.isInteger(i)||i<0||i>=decoded.length)throw Error('Invalid history node reference');
        return decoded[i];
      };
      for(const n of h.pool){
        if(!n||typeof n.id!=='string'||!['shape','group'].includes(n.type)||!Array.isArray(n.matrix)||n.matrix.length!==16||!n.matrix.every(Number.isFinite))throw Error('Invalid history node');
        decoded.push(revive(n,ref));
      }
      const states=h.states.map(s=>{
        if(!s||!Array.isArray(s.nodes)||!Array.isArray(s.notes)||!Array.isArray(s.selection)||
           !s.selection.every(id=>typeof id==='string')||!s.notes.every(n=>n&&Array.isArray(n.pos)&&n.pos.length===3&&n.pos.every(Number.isFinite)))throw Error('Invalid history snapshot');
        return {nodes:s.nodes.map(ref),notes:s.notes,selection:s.selection,referenceImages:restoreReferences(s.referenceImages,raw.referenceAssets||[])};
      });
      // The main document remains authoritative, even if another app changed
      // it or a saved snapshot was corrupt. Never apply stale undo data.
      const current=states[h.index];
      if(!current||!historyEqual(current.nodes,doc.nodes)||!historyEqual(current.notes,doc.notes)||!historyEqual(current.referenceImages,doc.referenceImages))throw Error('History does not match the saved design');
      doc.operationHistory=History.restore(states,h.index,h.entries,h.serial);
    }catch(err){console.warn('Saved operation history ignored:',err.message);}
  }
  return doc;
}

export const defaultWorkplane = () => ({ width: 200, length: 200, snap: 1, units: 'mm', gridVisible: true, gridLabel: 'Workplane' });

export function newDoc(name) {
  return { name: name || randomName(), nodes: [], groupNameCounters: { Group: 0, Bundle: 0 }, workplane: defaultWorkplane(), notes: [], referenceImages: [] };
}

const ADJ = ['Brilliant', 'Fantastic', 'Mighty', 'Tremendous', 'Shiny', 'Grand', 'Daring', 'Epic', 'Stunning', 'Swanky',
  'Glorious', 'Spectacular', 'Smashing', 'Neat', 'Cool', 'Bodacious', 'Funky', 'Super', 'Powerful', 'Incredible', 'Frantic', 'Copper', 'Magnificent'];
const NOUN = ['Widget', 'Gizmo', 'Doodad', 'Sprocket', 'Contraption', 'Thingamajig', 'Gadget', 'Whatsit', 'Bracket', 'Trinket',
  'Rocket', 'Gear', 'Robot', 'Castle', 'Lantern', 'Compass', 'Beacon', 'Pebble', 'Comet', 'Tinker', 'Prototype', 'Model'];
export function randomName() {
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  return `${pick(ADJ)} ${pick(NOUN)}`;
}

// ------------------------------------------------------------------ history
export { History } from './history.mjs';
