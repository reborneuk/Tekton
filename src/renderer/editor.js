// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
import { discardAdjustmentsAfterEdit } from './core/adjustable-parts.mjs';
import { intelligentAxis, intelligentConform } from './core/conform-intelligent.mjs';
import {selectPlate,createPlate} from './core/plate.js';
import { movementBasis, displacement } from './core/movement-axes.mjs';
import { ensureGroupNames, retainGroupName } from './core/group-names.mjs';
import {pickRim,createRim} from './core/rim.js';
import {pickFill,createInsert,solidifyOutline} from './core/fill.js';
import { createSilhouette } from './core/silhouette.js';
import { retainConformProfile, restoreConformProfile } from './core/conform-history.js';
import { transferComponentFillets } from './core/fillet-transfer.js';
import { conformArtwork } from './core/surface-conform.js';
// Editor: owns the document, selection, tools and every modelling command.
import * as THREE from 'three';
import { History, cloneNode, makeGroup, makeShape, mat4, uid, newDoc, ownColors } from './core/doc.js';
import { cloneReferences } from './core/reference-images.mjs';
import { getGeometry, bakedWorldGeometry, expandBox, getEdges, measure, stats as geoStats, isSized } from './core/geometry.js';
import { layFlatRotation } from './core/printtools.js';
import { toast } from './ui/dom.js';
import { KINDS } from './core/shapes.js';
import { FilletPick } from './view/filletpick.js';
import { faceBasis, projectedBounds, alignmentDelta } from './view/face-align.js';
import { planeToPlateMatrix } from './view/plane-to-plate.mjs';
import { FaceHighlight, flatRegion } from './view/facehl.js';
import { matchingCut, cutFrame, cutPoint, readPinSettings, savePinSettings, pinGeometries, addPinPair } from './core/pins.js';
import {validTransferNode,transferFace,transferPoint,validatePinPlacement,transferredPattern,fitsSockets,transferPreview,applyTransfer,autoTransferTarget,autoTransferAnchor} from './core/pin-transfer.js';
import {readMagnetSettings,saveMagnetSettings,hasMagnetRecess} from './core/magnet-profile.js';
import {validateMagnetPlacement,magnetPreview,fitsMagnets,applyMagnets} from './core/magnets.js';
import {findPinLink,matingMatrix,socketHighlight,linkedPinNodes} from './core/pin-links.js';
import { FaceThickness } from './view/face-thickness.js';
import { TextureTool } from './view/texture-tool.js';
import { LassoSplitTool } from './view/lasso-split-tool.js';

class Emitter {
  constructor() { this._l = {}; }
  on(evt, fn) { (this._l[evt] ||= []).push(fn); return this; }
  emit(evt, data) { for (const fn of this._l[evt] || []) fn(data); }
}

const SEL_COLOR = 0x29c5ff;
const selLineMat = new THREE.LineBasicMaterial({ color: SEL_COLOR });
const anchorLineMat = new THREE.LineBasicMaterial({ color: 0xff8f1f }); // the shape the others are aligned to
const edgeLineMat = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32 });

function makeHoleMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xc9d0d8, roughness: 0.85, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n  vec2 dCell = fract(gl_FragCoord.xy / 9.0) - 0.5;\n  diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(0.2, 0.3, length(dCell)));');
  };
  return m;
}
const holeMaterial = makeHoleMaterial();
const normalMaterial = new THREE.MeshNormalMaterial();

/** Surface looks that can be given to any shape (they change how it is drawn, not what is exported). */
export const SHADERS = [
  ['', 'Default'], ['clay', 'Matte clay'], ['glossy', 'Glossy'], ['flat', 'Faceted'], ['wire', 'Wireframe'], ['xray', 'X-ray'], ['normals', 'Normals'],
];
const SHADER_PROPS = { clay: { roughness: 1, metalness: 0 }, glossy: { roughness: 0.12, metalness: 0.2 }, flat: { flatShading: true }, wire: { wireframe: true }, xray: { xray: true }, normals: { normals: true } };

const T = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z);
const S = (x, y, z) => new THREE.Matrix4().makeScale(x, y, z);
/** Transform about a pivot point. */
export const about = (pivot, m) => T(pivot.x, pivot.y, pivot.z).multiply(m).multiply(T(-pivot.x, -pivot.y, -pivot.z));

export class Editor extends Emitter {
  constructor(viewport, settings) {
    super();
    this.viewport = viewport;
    this.settings = settings;
    this.doc = newDoc();
    this.history = new History();
    this.selection = new Set();
    this.meshes = new Map();
    this.tool = 'select';
    this.cruise = false;
    this.frame = new THREE.Matrix4();
    this.frameInv = new THREE.Matrix4();
    this.hasFrame = false;
    this.ruler = null; // { x, y } in frame coordinates
    this.alignAnchor = null;
    this.clipboard = null;
    this.pasteCount = 0;
    this.dupState = null;
    this.placing = null;
    this.busy = false;
    this.history.reset(this._snapshot());

    viewport.handlers.leftDown = (e) => this._leftDown(e);
    viewport.handlers.hover = (e) => this._hover(e);
    viewport.handlers.leave = () => { if (this.snapPlacement) this.previewSnapPoint(null); if(this.filletPick) this.filletPick.hover(null); if(this.tool==='planeToPlate' || (this.faceAlign && !this.faceAlign.target)) this.highlightFace(null); if(this.tool==='faceThickness')this.faceThickness?.leave(); if(this.pins)this.clearPinsPreview(); if(this.pinTransfer&&this.pinTransfer.stage!==3){this.clearTransferMeshes('hover');this.highlightFace(null);} };
    viewport.handlers.contextMenu = (e) => this.emit('contextmenu', e);
    viewport.handlers.dblclick = (e) => this._dblclick(e);
  }

  // ---------------------------------------------------------------- document lifecycle
  load(doc, history = doc.operationHistory) {
    delete doc.operationHistory;
    this.editing = null;
    this.ghostReveal = false;
    this.doc = doc;
    ensureGroupNames(this.doc);
    this.selection.clear();
    this.setFrame(null);
    this.ruler = null;
    this.alignAnchor = null;
    this.dupState = null;
    this.setTool('select');
    this.viewport.setWorkplaneSize(doc.workplane.width, doc.workplane.length);
    this.viewport.setGridAppearance(this.doc.workplane.gridVisible, this.doc.workplane.gridLabel);
    this.viewport.setGridStep(this.gridStep(), this.units === 'brick' ? 4 : 10);
    this.sync();
    this.history=history||new History();
    if(!history)this.history.reset(this._snapshot());
    else {
      const ids=new Set(doc.nodes.map(n=>n.id));
      this.selection=new Set((history.stack[history.index]?.selection||[]).filter(id=>ids.has(id)));
      this.refreshOutlines();
    }
    this.emit('doc', { loaded: true });
    this.emit('selection');
    this.emit('history');
  }

  get snap() { return this.doc.workplane.snap; }
  get units() { return this.doc.workplane.units; }
  gridStep() { return this.units === 'in' ? 2.54 : this.units === 'brick' ? 8 : 1; }

  setWorkplane(patch) {
    Object.assign(this.doc.workplane, patch);
    this.viewport.setWorkplaneSize(this.doc.workplane.width, this.doc.workplane.length);
    this.viewport.setGridAppearance(this.doc.workplane.gridVisible, this.doc.workplane.gridLabel);
    this.viewport.setGridStep(this.gridStep(), this.units === 'brick' ? 4 : 10);
    this.emit('doc', { workplane: true });
    this.emit('selection');
  }

  _snapshot() {
    return {
      nodes: this.doc.nodes.map((n) => cloneNode(n)),
      notes: this.doc.notes.map((n) => ({ ...n, pos: [...n.pos] })),
      referenceImages: cloneReferences(this.doc.referenceImages),
      selection: [...this.selection],
    };
  }

  _restore(state) {
    this.doc.nodes = state.nodes.map((n) => cloneNode(n));
    this.doc.notes = state.notes.map((n) => ({ ...n, pos: [...n.pos] }));
    this.doc.referenceImages = cloneReferences(state.referenceImages);
    const ids = new Set(this.doc.nodes.map((n) => n.id));
    this.selection = new Set(state.selection.filter((id) => ids.has(id)));
    this.dupState = null;
    this.alignAnchor = null;
    this.sync();
    this.emit('doc', {});
    this.emit('selection');
    this.emit('history');
  }

  commit() {
    ensureGroupNames(this.doc);
    if (!this.editing) this.history.push(this._snapshot(), this._nudgeKey || null);
    this.emit('doc', {});
    this.emit('history');
  }

  clearOperationHistory(){
    if(this.editing||this.busy||this.tool!=='select')return false;
    this.history.reset(this._snapshot());
    this.emit('doc', {});
    this.emit('history');
    return true;
  }

  undo() { if (this.editing) return this.cancelGroup(); const s = this.history.undo(); if (s) this._restore(s); }
  redo() { if (this.editing) return; const s = this.history.redo(); if (s) this._restore(s); }

  // ---------------------------------------------------------------- scene sync
  sync() {
    if(this.textureTool || this.lassoSplit || this.pinInspect || this.pinTransfer || this.pins || this.tool==='planeToPlate' || this.filletPick || this.faceAlign || this.conform || this.silhouettePick || this.rimPick || this.platePick || this.tool==='faceThickness') this.setTool('select');
    const live = new Set();
    for (const node of this.doc.nodes) {
      live.add(node.id);
      this._syncMesh(node);
    }
    for (const [id, mesh] of this.meshes) {
      if (live.has(id)) continue;
      this.viewport.objects.remove(mesh);
      if (mesh.userData.solidMaterial) mesh.userData.solidMaterial.dispose();
      this.meshes.delete(id);
    }
    this._syncEditPreview();
    this.viewport.requestRender();
  }

  /** Non-pickable red footprint of the active group. */
  _syncEditPreview() {
    const e = this.editing;
    if (this.previewMesh) {
      this.viewport.objects.remove(this.previewMesh);
      this.previewMesh.geometry.dispose(); this.previewMesh.material.dispose(); this.previewMesh = null;
    }
    if (!e) return;
    const bounds = this.bounds(this.doc.nodes.filter(n => !e.outside.has(n.id) && !n.hidden));
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3()), centre = bounds.getCenter(new THREE.Vector3());
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size.x + 2, size.y + 2), new THREE.MeshBasicMaterial({color:0xff2222, transparent:true, opacity:0.25, depthWrite:false, side:THREE.DoubleSide}));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(this.frame).multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, 0.03));
    mesh.raycast = () => {}; mesh.updateMatrixWorld(true);
    this.previewMesh = mesh; this.viewport.objects.add(mesh);
  }

  _syncMesh(node) {
    const geo = getGeometry(node);
    let mesh = this.meshes.get(node.id);
    if (!mesh) {
      mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.03 }));
      mesh.matrixAutoUpdate = false;
      mesh.userData.id = node.id;
      mesh.userData.solidMaterial = mesh.material;
      this.meshes.set(node.id, mesh);
      this.viewport.objects.add(mesh);
    }
    if (mesh.geometry !== geo) {
      mesh.geometry = geo;
      if (mesh.userData.line) { mesh.remove(mesh.userData.line); mesh.userData.line = null; }
    }
    mesh.matrix.fromArray(node.matrix);
    mesh.visible = !node.hidden || !!this.ghostReveal;
    const solid = mesh.userData.solidMaterial;
    if (node.hole) {
      mesh.material = holeMaterial;
      mesh.castShadow = false;
      mesh.renderOrder = 2;
    } else {
      const look = SHADER_PROPS[node.shader] || {};
      mesh.material = look.normals ? normalMaterial : solid;
      const vc = ownColors(node) && !!geo.attributes.color;
      if (solid.vertexColors !== vc) { solid.vertexColors = vc; solid.needsUpdate = true; }
      solid.color.set(vc ? '#ffffff' : node.color);
      // parts of a group that is open for editing are ghosts: the live result is drawn instead
      // (undo can bring the whole group back while it is still open: that one is drawn solid)
      const ghost = false;
      const tr = !!node.transparent || ghost || !!look.xray;
      if (solid.transparent !== tr) { solid.transparent = tr; solid.needsUpdate = true; }
      solid.opacity = ghost ? 0.14 : look.xray ? 0.3 : tr ? 0.45 : 1;
      solid.roughness = look.roughness ?? 0.6;
      solid.metalness = look.metalness ?? 0.03;
      solid.wireframe = !!look.wireframe;
      if (solid.flatShading !== !!look.flatShading) { solid.flatShading = !!look.flatShading; solid.needsUpdate = true; }
      solid.depthWrite = !tr;
      solid.side = mesh.matrix.determinant() < 0 || tr ? THREE.DoubleSide : THREE.FrontSide;
      mesh.castShadow = !tr;
      mesh.renderOrder = tr ? 1 : 0;
    }
    if (node.hidden && this.ghostReveal) {
      mesh.material = solid; solid.color.set(0x91b9cf); solid.transparent=true; solid.opacity=0.22; solid.depthWrite=false; solid.wireframe=false; solid.needsUpdate=true; mesh.castShadow=false; mesh.renderOrder=3;
    }
    this._syncOutline(mesh, this.selection.has(node.id), node.id === this.alignAnchor);
    mesh.updateMatrixWorld(true);
  }

  _syncOutline(mesh, selected, anchor = false) {
    const want = anchor ? anchorLineMat : selected ? selLineMat : this.settings.edges ? edgeLineMat : null;
    let line = mesh.userData.line;
    if (!want) {
      if (line) { mesh.remove(line); mesh.userData.line = null; }
      return;
    }
    const eg = getEdges(mesh.geometry);
    if (!eg) return;
    if (!line) {
      line = new THREE.LineSegments(eg, want);
      line.raycast = () => {};
      mesh.add(line);
      mesh.userData.line = line;
    }
    line.material = want;
  }

  refreshOutlines() {
    for (const [id, mesh] of this.meshes) { this._syncOutline(mesh, this.selection.has(id), id === this.alignAnchor); mesh.updateMatrixWorld(true); }
    this.viewport.requestRender();
  }

  /** Push node matrices to meshes without rebuilding anything (used while dragging). */
  touch(nodes) {
    if(this.textureTool || this.lassoSplit || this.pinInspect || this.pinTransfer || this.pins || this.tool==='faceThickness')this.setTool('select');
    if(this.conform && nodes.includes(this.conform.source) && (this.conform.result || this.conform.error)){
      this.clearConformPreview(); this.emit('conform-preview');
    }
    for (const n of nodes) {
      const mesh = this.meshes.get(n.id);
      if (!mesh) continue;
      mesh.matrix.fromArray(n.matrix);
      mesh.updateMatrixWorld(true);
    }
    if (this.editing) this._syncEditPreview();
    this.viewport.requestRender();
    this.emit('transform');
  }

  // ---------------------------------------------------------------- selection
  node(id) { return this.doc.nodes.find((n) => n.id === id); }
  selectedNodes() { return this.doc.nodes.filter((n) => this.selection.has(n.id)); }
  movableNodes() { return this.selectedNodes().filter((n) => !n.locked); }

  select(ids, { add = false, toggle = false } = {}) {
    this.history.endMovement();
    if(this.textureTool || this.lassoSplit || this.pinInspect || this.pinTransfer || this.pins || this.tool==='planeToPlate' || this.filletPick || this.faceAlign || this.conform || this.silhouettePick || this.rimPick || this.platePick || this.tool==='faceThickness') this.setTool('select');
    if (this.editing && ids.some(id => this.editing.outside.has(id))) { if (!this.exitGroup(true)) return; ids = ids.filter(id => this.node(id)); }
    if (!add && !toggle) this.selection.clear();
    for (const id of ids) {
      if (toggle && this.selection.has(id)) this.selection.delete(id);
      else this.selection.add(id);
    }
    this.alignAnchor = this.selection.has(this.alignAnchor) ? this.alignAnchor : null;
    this.refreshOutlines();
    this.emit('selection');
  }

  selectAll() { this.select(this.doc.nodes.filter((n) => !n.hidden && !this.editing?.outside.has(n.id)).map((n) => n.id)); }
  clearSelection() { if (this.selection.size) this.select([]); }

  /** Bounds of nodes in workplane-frame coordinates (or world when world = true). */
  bounds(nodes, world = false) {
    const box = new THREE.Box3();
    const m = new THREE.Matrix4();
    for (const n of nodes) {
      const g = getGeometry(n);
      if (!g.attributes.position.count) continue;
      m.fromArray(n.matrix);
      if (!world) m.premultiply(this.frameInv);
      expandBox(box, g, m);
    }
    return box;
  }

  snapValue(v) {
    const s = this.snap;
    return s > 0 ? Math.round(v / s) * s : v;
  }

  /** Apply a frame-local delta matrix to nodes, starting from saved matrices. */
  applyLocal(nodes, start, deltaLocal) {
    const world = this.frame.clone().multiply(deltaLocal).multiply(this.frameInv);
    this.applyWorld(nodes, start, world);
  }

  applyWorld(nodes, start, deltaWorld) {
    const m = new THREE.Matrix4();
    for (const n of nodes) {
      m.fromArray(start.get(n.id)).premultiply(deltaWorld);
      m.toArray(n.matrix);
    }
    this.touch(nodes);
  }

  startMatrices(nodes) {
    const map = new Map();
    for (const n of nodes) map.set(n.id, [...n.matrix]);
    return map;
  }

  finishTransform() {
    if(this.conform){this.emit('selection');return;}
    this.sync(); this.commit(); this.emit('selection');
  }

  /** One-shot local transform of the movable selection, with history. */
  transformSelection(deltaLocal, nodes = this.movableNodes()) {
    if (!nodes.length) return;
    this.applyLocal(nodes, this.startMatrices(nodes), deltaLocal);
    this.finishTransform();
  }

  /** Resize linked assemblies without extending ordinary move/rotate selection. */
  scaleTargets(nodes) {
    const result=this.settings.linkedScaling&&!this.editing
      ? linkedPinNodes(nodes,id=>this.node(id)) : {nodes,linked:false};
    if(result.nodes.some(n=>n.locked)){
      toast('A linked object is locked. Unlock it before scaling the assembly.','warn');
      return null;
    }
    if(!this.settings.scaleMagnetRecesses&&result.nodes.some(hasMagnetRecess)){
      toast('Magnet dimensions are protected. Enable Allow magnet resizing in the Pins menu to resize these recesses.','warn',5000);
      return null;
    }
    // Capture each follower's own footprint centre and base in workplane
    // coordinates once, before any live resize changes its bounds.
    const selected=new Set(nodes.map(n=>n.id));
    result.pivots=new Map();
    for(const n of result.nodes){
      if(selected.has(n.id))continue;
      const b=this.bounds([n]);
      const pivot=b.isEmpty()
        ? new THREE.Vector3().setFromMatrixPosition(mat4(n.matrix)).applyMatrix4(this.frameInv)
        : b.getCenter(new THREE.Vector3());
      if(!b.isEmpty())pivot.z=b.min.z;
      result.pivots.set(n.id,pivot);
    }
    return result;
  }

  applyScale(targets, start, deltaLocal) {
    if(!targets.pivots.size){
      this.applyLocal(targets.nodes,start,deltaLocal);
      return;
    }
    // The selected part(s) keep the ordinary resize pivot. Followers receive
    // only the linear scaling, never the selected part's pivot translation.
    const linear=deltaLocal.clone().setPosition(0,0,0);
    const primary=this.frame.clone().multiply(deltaLocal).multiply(this.frameInv);
    for(const n of targets.nodes){
      const pivot=targets.pivots.get(n.id);
      const world=pivot
        ? this.frame.clone().multiply(about(pivot,linear)).multiply(this.frameInv)
        : primary;
      mat4(start.get(n.id)).premultiply(world).toArray(n.matrix);
    }
    this.touch(targets.nodes);
  }

  scaleSelection(deltaLocal, nodes = this.movableNodes(), targets = this.scaleTargets(nodes)) {
    if(!targets||!targets.nodes.length)return;
    this.applyScale(targets,this.startMatrices(targets.nodes),deltaLocal);
    this.finishTransform();
  }

  // ---------------------------------------------------------------- workplane frame / tools
  setFrame(matrix) {
    if (matrix) {
      this.frame.copy(matrix);
      this.hasFrame = true;
    } else {
      this.frame.identity();
      this.hasFrame = false;
    }
    this.frameInv.copy(this.frame).invert();
    this.ruler = null;
    this.viewport.setFrame(this.hasFrame ? this.frame : null);
    this.emit('selection');
    this.emit('tool');
  }

  beginFilletPick() {
    if(this.tool === 'filletPick'){this.setTool('select');return;}
    const nodes=this.movableNodes(); if(nodes.length!==1 || this.selection.size!==1)return;
    const mesh=this.meshes.get(nodes[0].id); if(!mesh)return;
    this.setTool('filletPick'); this.filletPick=new FilletPick(this,mesh); this.emit('tool');
  }

  beginFaceThickness(){
    if(this.disabled||this.busy)return;
    if(this.tool==='faceThickness'){this.setTool('select');return;}
    this.setTool('faceThickness');
    this.faceThickness ||= new FaceThickness(this);
  }

  beginTexture(){
    if(this.disabled||this.busy||this.editing||this.selection.size!==1)return;
    if(this.textureTool){this.setTool('select');return;}
    const node=this.movableNodes()[0];if(!node||node.hidden||node.hole)return;
    const linked=n=>n.pinCut||n.pinLinks?.length||hasMagnetRecess(n)||n.children?.some(linked);
    if(linked(node)){toast('Texture cannot retain assembly connections. Texture the shape before adding pins or magnets.','warn',5000);return;}
    try{const tool=new TextureTool(this,node);this.setTool('texture');this.textureTool=tool;this.emit('tool');}
    catch(err){toast(err.message,'warn',5000);}
  }

  beginLassoSplit(){
    if(this.disabled||this.busy||this.editing||this.selection.size!==1)return;
    const node=this.movableNodes()[0];if(!node||node.hidden||node.hole)return;
    if(this.lassoSplit){this.setTool('select');return;}
    const linked=n=>n.pinCut||n.pinLinks?.length||hasMagnetRecess(n)||n.children?.some(linked);
    if(linked(node)){toast('Lasso Split cannot yet retain existing assembly connections. Cut before adding pins or magnets.','warn',5000);return;}
    try{
      const tool=new LassoSplitTool(this,node);
      this.setTool('lassoSplit');this.lassoSplit=tool;this.emit('tool');
    }catch(err){toast(err.message,'warn',5000);}
  }

  setTool(tool) {
    if(this.textureTool){this.textureTool.dispose();this.textureTool=null;}
    if(this.lassoSplit){this.lassoSplit.dispose();this.lassoSplit=null;}
    if(this.pinInspect){this.clearPinInspect();this.pinInspect=null;}
    if(this.pinTransfer){this.clearTransferMeshes('hover');this.clearTransferMeshes('fixed');this.highlightFace(null);this.pinTransfer=null;}
    if(this.pins){this.clearPinsPreview();this.pins=null;}
    if(this.tool==='faceThickness')this.faceThickness?.clear();
    if(this.tool==='planeToPlate')this.highlightFace(null);
    if(this.ghostReveal && tool!=='select'){this.ghostReveal=false;for(const n of this.doc.nodes)this._syncMesh(n);this.viewport.requestRender();}
    if(this.rimPick)this.clearRim();
    if(this.platePick)this.clearPlate();
    if(this.silhouettePick)this.clearSilhouette();
    if(this.conform) this.clearConform();
    if(this.faceAlign) this.clearFaceAlign();
    if(this.filletPick){this.filletPick.dispose();this.filletPick=null;}
    if (this.placing && tool !== 'place') this.cancelPlace();
    if (this.snapPlacement && (tool !== 'snapPoint' || this.tool === 'snapPoint')) this.clearSnapPoint();
    this.tool = this.tool === tool && tool !== 'select' && tool !== 'place' ? 'select' : tool;
    if (this.tool !== 'align' && this.alignAnchor) { this.alignAnchor = null; this.refreshOutlines(); }
    if (this.picking && this.tool !== 'pick') { const p = this.picking; this.picking = null; p.done(null); }
    this.viewport.canvas.style.cursor = ['workplane', 'ruler', 'note', 'pick', 'snapPoint', 'filletPick', 'faceAlign', 'planeToPlate', 'conform', 'rim', 'fill', 'plate', 'faceThickness', 'pins', 'pinTransfer', 'pinInspect', 'lassoSplit', 'texture'].includes(this.tool) ? 'crosshair' : '';
    this.emit('tool');
    this.emit('selection');
  }

  toggleCruise() {
    this.cruise = !this.cruise;
    this.emit('tool');
    toast(this.cruise ? 'Cruise on: drag a shape onto other shapes' : 'Cruise off');
  }

  localRay(e) { return this.viewport.rayFromClient(e.clientX, e.clientY).applyMatrix4(this.frameInv); }

  /** Intersection of the pointer with the workplane (frame z = height), in frame coordinates. */
  planePoint(e, height = 0) {
    const ray = this.localRay(e);
    if (Math.abs(ray.direction.z) < 1e-6) return null;
    const t = (height - ray.origin.z) / ray.direction.z;
    if (t < 0) return null;
    return ray.at(t, new THREE.Vector3());
  }

  pickNode(e, exclude = null) {
    const list = [];
    for (const [id, mesh] of this.meshes) if (mesh.visible && !(exclude && exclude.has(id))) list.push(mesh);
    const hits = this.viewport.pick(e.clientX, e.clientY, list);
    if (!hits.length) return null;
    const hit = hits[0];
    const normal = hit.face
      ? hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize()
      : new THREE.Vector3(0, 0, 1);
    return { node: this.node(hit.object.userData.id), point: hit.point.clone(), normal, mesh: hit.object, faceIndex: hit.faceIndex };
  }

  /** Light up the flat face a shape is about to land on (null hides it). */
  highlightFace(hit) {
    if (!hit && !this._faceHL) return;
    if (!this._faceHL) this._faceHL = new FaceHighlight(this.viewport);
    if (hit) this._faceHL.show(hit.mesh, hit.faceIndex); else this._faceHL.hide();
  }

  // ---------------------------------------------------------------- pointer handling
  _hover(e) {
    if (this.disabled) return;
    if(this.textureTool||this.lassoSplit||this.pinInspect)return;
    if(this.pinTransfer)return this.hoverPinTransfer(e);
    if(this.pins)return this.hoverPins(e);
    if (this.tool === 'faceThickness') return this.faceThickness?.hover(e);
    if (this.tool === 'plate' || this.tool === 'rim' || this.tool === 'fill' || this.tool === 'conform') return;
    if (this.tool === 'planeToPlate') { const hit=this.pickNode(e); this.highlightFace(hit && this.selection.has(hit.node.id) && hit.faceIndex!=null ? hit : null); return; }
    if (this.tool === 'faceAlign') return this.hoverFaceAlign(e);
    if (this.tool === 'filletPick') return this.filletPick?.hover(e);
    if (this.tool === 'snapPoint') return this.previewSnapPoint(e);
    if (this.tool === 'workplane' || this.tool === 'ruler' || this.tool === 'note' || this.tool === 'pick' || this.placing) return;
    const hit = this.pickNode(e);
    this.viewport.canvas.style.cursor = hit && !hit.node.locked ? 'move' : '';
  }

  _dblclick(e) {
    if(this.ghostReveal||this.textureTool||this.lassoSplit||this.pinInspect||this.pinTransfer||this.pins||this.tool==='faceThickness')return;
    if (this.platePick || this.rimPick || this.silhouettePick || this.disabled || this.tool === 'snapPoint' || this.tool === 'filletPick' || this.tool === 'faceAlign' || this.tool === 'planeToPlate' || this.tool === 'conform') return;
    const hit = this.pickNode(e);
    if (hit) this.emit('dblclick', hit.node);
  }

  _leftDown(e) {
    if (this.ghostReveal && !this.disabled && !this.placing && this.tool==='select') {
      const hit=this.pickNode(e);
      if(hit?.node.hidden){hit.node.hidden=false;this.sync();this.commit();this.emit('selection');return;}
      if(!hit){this.toggleGhostReveal();return;}
      return;
    }
    if (this.silhouettePick) return;
    if (this.disabled || this.placing) return; // handled by the placement listeners
    if(this.textureTool)return this.textureTool.click(e);
    if(this.lassoSplit)return this.lassoSplit.click(e);
    if(this.pinInspect)return this.clickPinInspect(e);
    if(this.pinTransfer)return this.clickPinTransfer(e);
    if(this.pins)return this.clickPins(e);
    if (this.tool==='faceThickness')return this.faceThickness?.click(e);
    if(this.platePick){const p=this.platePick,hit=this.pickNode(e);if(hit?.node!==p.source)return;p.hit=hit;this.previewPlate();this.emit('tool');return;}
    if(this.rimPick){const p=this.rimPick;if(p.fill&&p.mode==='solidify')return;const hit=this.pickNode(e);if(hit?.node!==p.source)return;this.clearRimPreview();p.profile=null;try{p.hit={point:hit.point,normal:hit.normal};p.profile=(p.fill?pickFill:pickRim)(p.source,hit.point,p.axis,hit.normal);this.previewRim();}catch(err){p.error=err.message;}this.emit('tool');return;}
    if (this.tool === 'filletPick') {this.filletPick?.click(e);this.emit('tool');return;}
    if (this.tool === 'conform') {
      const hit=this.pickNode(e);
      if(hit?.node===this.conform.source && !e.shiftKey) return this._dragMove(e,hit);
      return this.pickConform(e);
    }
    if (this.tool === 'planeToPlate') return this.pickPlaneToPlate(e);
    if (this.tool === 'faceAlign') return this.pickFaceAlign(e);
    if (this.tool === 'snapPoint') return this.finishSnapPoint(e);
    if (this.tool === 'workplane') return this._pickWorkplane(e);
    if (this.tool === 'pick') return this._pickPoint(e);
    if (this.tool === 'ruler') {
      const p = this.planePoint(e);
      if (p) this.ruler = { x: this.snapValue(p.x), y: this.snapValue(p.y) };
      this.setTool('select');
      return;
    }
    if (this.tool === 'note') {
      const hit = this.pickNode(e);
      let pos = hit ? hit.point : null;
      if (!pos) { const p = this.planePoint(e); if (p) pos = p.applyMatrix4(this.frame); }
      if (pos) this.emit('note-new', pos);
      this.setTool('select');
      return;
    }
    const hit = this.pickNode(e);
    // Align and Mirror end with a click anywhere but their handles and the shapes they act on.
    // A finger on empty space may be turning the view, so there the tool ends on a tap (_touchOrbit).
    const sticky = this.tool === 'align' || this.tool === 'mirror';
    if (sticky && !e.shiftKey && (hit ? !this.selection.has(hit.node.id) : e.pointerType !== 'touch')) this.setTool('select');
    if (!hit) return e.pointerType === 'touch' ? this._touchOrbit(e) : this._marquee(e);
    const node = hit.node;
    if (this.editing && this.editing.outside.has(node.id)) { if (this.exitGroup(true) && this.node(node.id)) this.select([node.id]); return; }
    if (this.tool === 'align' && this.selection.has(node.id) && !e.shiftKey) {
      this.alignAnchor = this.alignAnchor === node.id ? null : node.id;
      this.refreshOutlines();
      this.emit('selection');
      return;
    }
    if (e.shiftKey) { this.select([node.id], { toggle: true }); return; }
    if (!this.selection.has(node.id)) this.select([node.id]);
    this.lastTransferHit={hit,matrix:[...hit.node.matrix]};
    this.lastCutHit=hit.node.pinCut&&cutPoint(hit)?{hit,matrix:[...hit.node.matrix]}:null;
    this._dragMove(e, hit);
  }

  canPins(){
    const a=this.movableNodes()[0];
    return !this.editing&&this.selection.size===1&&matchingCut(a,this.node(a?.pinCut?.partner));
  }
  beginPins(){
    if(this.pins){this.setTool('select');return;}
    if(this.disabled||this.busy||!this.canPins())return;
    const a=this.movableNodes()[0],b=this.node(a.pinCut.partner),last=this.lastCutHit;
    try{cutFrame(a);cutFrame(b);}catch(err){toast(err.message,'warn');return;}
    const selectedFace=last?.hit.node===a&&last.hit.mesh===this.meshes.get(a.id)&&last.matrix.every((v,i)=>v===a.matrix[i])&&cutPoint(last.hit);
    this.setTool('pins');this.pins={a:a.id,b:b.id,stage:selectedFace?1:0,params:readPinSettings(),preview:[]};
    this.emit('tool');
  }
  clearPinsPreview(){
    const p=this.pins;if(!p)return;
    for(const mesh of p.preview){this.viewport.helpers.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
    p.preview=[];this.highlightFace(null);this.viewport.requestRender();
  }
  hoverPins(e){
    const p=this.pins;if(!p||this.busy)return;
    this.clearPinsPreview();
    const hit=this.pickNode(e),point=cutPoint(hit);
    const id=hit?.node.id;
    if(!point||(p.stage===0?id!==p.a:p.stage===1?id!==p.b:id!==p.a&&id!==p.b))return;
    if(p.stage<2){this.highlightFace(hit);return;}
    const a=hit.node,b=this.node(id===p.a?p.b:p.a);
    try{
      const g=pinGeometries(a,b,point,p.params);
      for(const [geometry,color] of [[g.pin,0x51ef83],[g.socket,0x48aaff]]){
        const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.45,depthTest:false,depthWrite:false}));
        mesh.renderOrder=50;mesh.raycast=()=>{};this.viewport.helpers.add(mesh);p.preview.push(mesh);
      }
      this.viewport.requestRender();
    }catch{/* Invalid geometry settings or overlap; click gives a detailed message. */}
  }
  clickPins(e){
    const p=this.pins;if(!p||this.busy)return;
    const hit=this.pickNode(e),point=cutPoint(hit),id=hit?.node.id;
    if(!point||(p.stage===0?id!==p.a:p.stage===1?id!==p.b:id!==p.a&&id!==p.b)){
      toast('Click the original cut face of '+(p.stage===0?'the selected half':p.stage===1?'its matching half':'either half'),'warn');return;
    }
    if(p.stage<2){this.clearPinsPreview();p.stage++;this.emit('tool');return;}
    const a=hit.node,b=this.node(id===p.a?p.b:p.a);
    this.clearPinsPreview();
    try{
      const result=addPinPair(a,b,point,p.params);savePinSettings(p.params);
      this.setTool('select');this.replaceNodes([a.id,b.id],result);
      this.select([p.a]);this.setTool('pins');this.pins={...p,preview:[]};this.emit('tool');
      toast('Pin and socket added');
    }catch(err){toast(err.message||String(err),'warn',5000);}
  }

  canPinTransfer(){return !this.editing&&this.selection.size===1&&validTransferNode(this.movableNodes()[0]);}
  beginPinTransfer(magnetMode=null){
    if(this.pinTransfer){this.setTool('select');return;}
    if(this.disabled||this.busy||!this.canPinTransfer())return;
    const node=this.movableNodes()[0],last=this.lastTransferHit;
    let face=null;
    if(last?.hit.node===node&&last.hit.mesh===this.meshes.get(node.id)&&last.matrix.every((v,i)=>v===node.matrix[i])){
      try{face=transferFace(last.hit);}catch{/* Pick another face. */}
    }
    this.setTool('pinTransfer');
    this.pinTransfer={node,source:face,target:null,autoTarget:face&&!magnetMode?autoTransferTarget(face,id=>this.node(id),id=>this.meshes.get(id)):null,stage:face?1:0,params:readPinSettings(),pattern:[],angle:0,anchor:null,fixed:[],hover:[]};
    if(magnetMode)Object.assign(this.pinTransfer,{magnetMode,params:readMagnetSettings()});
    this.emit('tool');
  }
  clearTransferMeshes(key){
    const p=this.pinTransfer;if(!p)return;
    for(const mesh of p[key]){this.viewport.helpers.remove(mesh);mesh.geometry.dispose();mesh.material.dispose();}
    p[key]=[];this.viewport.requestRender();
  }
  drawTransferMesh(key,geometry,color){
    const p=this.pinTransfer;
    const m=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color,transparent:true,opacity:.48,depthTest:false,depthWrite:false}));
    m.renderOrder=50;m.raycast=()=>{};this.viewport.helpers.add(m);p[key].push(m);
  }
  redrawTransferPins(){
    const p=this.pinTransfer;if(!p)return;
    this.clearTransferMeshes('fixed');
    for(const item of p.pattern){this.drawTransferMesh('fixed',(p.magnetMode?magnetPreview:transferPreview)(p.source,item),0x51ef83);if(p.autoTarget){const q={...item,y:-item.y};this.drawTransferMesh('fixed',(p.magnetMode?magnetPreview:transferPreview)(p.autoTarget,q,true),0x48aaff);}}
    this.viewport.requestRender();
  }
  transferAnchor(e,hit){
    const p=this.pinTransfer,target=p?.target;if(!target)return null;
    const point=transferPoint(target,hit);
    if(point)return point;
    if(!this.viewport.rayFromClient)return null;
    // The centre of a pattern may lie over an existing opening in the face.
    const ray=this.viewport.rayFromClient(e.clientX,e.clientY),n=new THREE.Vector3().setFromMatrixColumn(target.frame,2);
    if(ray.direction.dot(n)>=-1e-5)return null;
    const origin=new THREE.Vector3().setFromMatrixPosition(target.frame);
    const w=ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n,origin),new THREE.Vector3());
    if(!w)return null;
    w.applyMatrix4(target.inv);return {x:w.x,y:w.y};
  }
  refreshPinTransferPreview(){
    const p=this.pinTransfer;if(!p)return;this.clearTransferMeshes('hover');
    if(p.stage!==3||!p.anchor)return;
    try{
      const positions=transferredPattern(p.pattern,p.anchor,p.angle),ok=(p.magnetMode?fitsMagnets:fitsSockets)(p.target,positions);
      for(const item of positions)this.drawTransferMesh('hover',(p.magnetMode?magnetPreview:transferPreview)(p.target,item,true,p.angle),ok?0x48aaff:0xff5555);
      this.viewport.requestRender();
    }catch{/* Incomplete rotation input. */}
  }
  hoverPinTransfer(e){
    const p=this.pinTransfer;if(!p||this.busy)return;
    const hit=this.pickNode(e);
    if(p.stage===0||p.stage===2){
      this.highlightFace(hit&&validTransferNode(hit.node)&&(p.stage===0?hit.node===p.node:hit.node!==p.node)?hit:null);return;
    }
    if(p.stage===3){p.anchor=this.transferAnchor(e,hit);this.refreshPinTransferPreview();return;}
    this.clearTransferMeshes('hover');
    const point=transferPoint(p.source,hit);if(!point)return;
    try{
      let ok=true;try{(p.magnetMode?validateMagnetPlacement:validatePinPlacement)(p.source,point,p.params,p.pattern);}catch{ok=false;}
      const item={...point,params:p.params};
      if(p.autoTarget){const q={...item,y:-item.y};ok=ok&&(p.magnetMode?fitsMagnets:fitsSockets)(p.autoTarget,[q]);this.drawTransferMesh('hover',(p.magnetMode?magnetPreview:transferPreview)(p.autoTarget,q,true),ok?0x48aaff:0xff5555);}
      this.drawTransferMesh('hover',(p.magnetMode?magnetPreview:transferPreview)(p.source,item),ok?0x51ef83:0xff5555);
      this.viewport.requestRender();
    }catch{/* Invalid dimensions. */}
  }
  advancePinTransfer(){
    const p=this.pinTransfer;if(!p||p.stage!==1||!p.pattern.length)return;
    if(p.magnetMode==='single'){
      try{this.finishPinTransfer(p,null,null,0);}catch(err){toast(err.message||String(err),'warn',5000);}return;
    }
    if(p.autoTarget){try{this.finishPinTransfer(p,p.autoTarget,autoTransferAnchor(p.pattern),0);}catch(err){toast(err.message||String(err),'warn',5000);}return;}
    this.clearTransferMeshes('hover');this.highlightFace(null);p.stage=2;this.emit('tool');
  }
  backPinTransfer(){
    const p=this.pinTransfer;if(!p||p.stage<2)return;
    this.clearTransferMeshes('hover');this.highlightFace(null);p.anchor=null;p.target=null;p.stage=p.stage===3?2:1;if(p.stage===1&&p.magnetMode==='paired'){p.pattern=[];this.redrawTransferPins();}this.emit('tool');
  }
  removeTransferPin(){
    const p=this.pinTransfer;if(p?.stage!==1)return;p.pattern.pop();this.clearTransferMeshes('hover');this.redrawTransferPins();this.emit('tool');
  }
  clickPinTransfer(e){
    const p=this.pinTransfer;if(!p||this.busy)return;
    const hit=this.pickNode(e);
    try{
      if(p.stage===0){
        if(hit?.node!==p.node)throw Error('Click a flat face on the selected object.');
        p.source=transferFace(hit);p.autoTarget=p.magnetMode?null:autoTransferTarget(p.source,id=>this.node(id),id=>this.meshes.get(id));p.stage=1;this.highlightFace(null);this.emit('tool');return;
      }
      if(p.stage===1){
        if(p.magnetMode!=='single'&&!p.autoTarget&&p.pattern.length&&hit&&hit.node!==p.node){
          p.target=transferFace(hit);p.stage=3;p.anchor={x:0,y:0};this.highlightFace(null);this.refreshPinTransferPreview();this.emit('tool');return;
        }
        const point=transferPoint(p.source,hit);if(!point)throw Error('Click the selected flat face.');
        const item=(p.magnetMode?validateMagnetPlacement:validatePinPlacement)(p.source,point,p.params,p.pattern);
        if(p.autoTarget&&!(p.magnetMode?fitsMagnets:fitsSockets)(p.autoTarget,[{...item,y:-item.y}]))throw Error('The automatically aligned socket does not fit the mating face.');
        p.pattern.push(item);
        if(p.magnetMode==='paired'){this.redrawTransferPins();this.advancePinTransfer();return;}
        this.clearTransferMeshes('hover');this.redrawTransferPins();this.emit('tool');return;
      }
      if(p.stage===2){
        if(!hit||hit.node===p.node)throw Error('Choose a flat face on a different solid object.');
        p.target=transferFace(hit);p.stage=3;p.anchor={x:0,y:0};this.highlightFace(null);this.refreshPinTransferPreview();this.emit('tool');return;
      }
      const anchor=this.transferAnchor(e,hit);if(!anchor)throw Error('Move the pattern onto the receiving face.');
      this.finishPinTransfer(p,p.target,anchor,p.angle);
    }catch(err){toast(err.message||String(err),'warn',5000);}
  }

  finishPinTransfer(p,target,anchor,angle){
    for(const f of [p.source,target].filter(Boolean))if(this.node(f.node.id)!==f.node||this.meshes.get(f.node.id)!==f.mesh)throw Error('An object changed; restart Pin Transfer.');
    const result=(p.magnetMode?applyMagnets:applyTransfer)(p.source,target,p.pattern,anchor,angle);
    (p.magnetMode?saveMagnetSettings:savePinSettings)(p.pattern[p.pattern.length-1].params);
    this.setTool('select');this.replaceNodes([p.source.node.id,...(target?[target.node.id]:[])],result);
    toast(p.magnetMode?'Magnet recesses added':'Pin pattern transferred');
  }

  beginPinInspect(mode){
    if(this.disabled||this.busy||this.editing)return;
    if(this.tool==='pinInspect')this.setTool('select');
    this.setTool('pinInspect');this.pinInspect={mode,helpers:[],match:null,pose:null};this.emit('tool');
  }
  clearPinInspect(){
    const p=this.pinInspect;if(!p)return;
    for(const m of p.helpers){this.viewport.helpers.remove(m);m.geometry.dispose();m.material.dispose();}
    p.helpers=[];p.match=null;p.pose=null;this.viewport.requestRender();
  }
  clickPinInspect(e){
    const p=this.pinInspect;if(!p||this.busy)return;
    const hit=this.pickNode(e),match=findPinLink(hit,id=>this.node(id));
    this.clearPinInspect();
    if(!match){toast('Click a linked pin or the inside of a paired magnet recess.','warn');this.emit('tool');return;}
    try{
      const highlight=new THREE.Mesh(socketHighlight(match),new THREE.MeshBasicMaterial({color:0x39bfff,transparent:true,opacity:.7,depthTest:false,depthWrite:false}));
      highlight.renderOrder=80;highlight.raycast=()=>{};this.viewport.helpers.add(highlight);p.helpers.push(highlight);
      p.match=match;
      if(p.mode==='preview'){
        const pose=matingMatrix(match);
        const mat=new THREE.MeshStandardMaterial({color:ownColors(match.other)?0xffffff:match.other.color,vertexColors:ownColors(match.other),transparent:true,opacity:.38,depthWrite:false,side:THREE.DoubleSide});
        const ghost=new THREE.Mesh(getGeometry(match.other).clone(),mat);ghost.matrixAutoUpdate=false;ghost.matrix.copy(pose);ghost.updateMatrixWorld(true);ghost.raycast=()=>{};
        this.viewport.helpers.add(ghost);p.helpers.push(ghost);p.pose=pose.toArray();
        p.sourceMatrix=[...match.node.matrix];p.targetMatrix=[...match.other.matrix];
      }
      this.viewport.requestRender();this.emit('tool');
    }catch(err){this.clearPinInspect();toast(err.message||String(err),'warn');this.emit('tool');}
  }
  acceptPinPreview(){
    const p=this.pinInspect,m=p?.match;if(p?.mode!=='preview'||!p.pose||!m)return;
    if(this.node(m.node.id)!==m.node||this.node(m.other.id)!==m.other||m.other.locked||
      p.sourceMatrix.some((v,i)=>v!==m.node.matrix[i])||p.targetMatrix.some((v,i)=>v!==m.other.matrix[i])){
      toast('The receiving object is locked or has changed. Preview again.','warn');this.clearPinInspect();this.emit('tool');return;
    }
    m.other.matrix=[...p.pose];this.setTool('select');this.select([m.other.id]);this.sync();this.commit();this.emit('selection');
  }

  beginPlate(){if(this.platePick){this.setTool('select');return;}const nodes=this.movableNodes();if(nodes.length!==1||this.selection.size!==1)return;this.setTool('plate');this.platePick={source:nodes[0],matrix:[...nodes[0].matrix],thickness:1,angle:20,direction:'out'};this.emit('tool');}
  clearPlatePreview(){const p=this.platePick;if(!p)return;if(p.ghost){this.viewport.helpers.remove(p.ghost);p.ghost.geometry.dispose();p.ghost.material.dispose();p.ghost=null;}p.result=null;this.viewport.requestRender();}
  clearPlate(){this.clearPlatePreview();this.platePick=null;}
  previewPlate(){const p=this.platePick;if(!p)return;this.clearPlatePreview();p.error=null;if(!p.hit)return;try{const n=createPlate(p.source,selectPlate(p.source,p.hit,p.angle),p.thickness,p.direction);p.ghost=new THREE.Mesh(getGeometry(n).clone(),new THREE.MeshBasicMaterial({color:0x29c5ff,transparent:true,opacity:0.85,side:THREE.DoubleSide}));p.ghost.matrixAutoUpdate=false;p.ghost.matrix.fromArray(n.matrix);p.ghost.raycast=()=>{};this.viewport.helpers.add(p.ghost);p.result=n;this.viewport.requestRender();}catch(e){this.clearPlatePreview();p.error=e.message;}}
  applyPlate(){const p=this.platePick;if(!p?.result)return;if(this.node(p.source.id)!==p.source||p.source.locked||p.matrix.some((v,i)=>v!==p.source.matrix[i])){this.setTool('select');return;}const n=p.result;this.setTool('select');this.addNode(n);}
  beginRim(){if(this.rimPick){this.setTool('select');return;}const nodes=this.movableNodes();if(nodes.length!==1||this.selection.size!==1)return;this.setTool('rim');this.rimPick={source:nodes[0],matrix:[...nodes[0].matrix],thickness:1.5,height:3,clearance:0.2,mode:'rim',axis:'Auto'};this.emit('tool');}
  beginFill(){
    if(this.rimPick?.fill){this.setTool('select');return;}
    const nodes=this.movableNodes();if(this.disabled||this.busy||nodes.length!==1||this.selection.size!==1||nodes[0].hole)return;
    this.setTool('fill');this.rimPick={fill:true,source:nodes[0],matrix:[...nodes[0].matrix],height:3,clearance:.2,mode:'insert',axis:'Auto'};this.emit('tool');
  }
  setFillMode(mode){
    const p=this.rimPick;if(!p?.fill)return;p.mode=mode;this.setRimAxis(p.axis);
  }
  setRimAxis(axis){const p=this.rimPick;if(!p)return;p.axis=axis;p.profile=null;this.clearRimPreview();p.error=null;if(p.fill&&p.mode==='solidify'){this.previewRim();}else if(p.hit){try{p.profile=(p.fill?pickFill:pickRim)(p.source,p.hit.point,axis,p.hit.normal);this.previewRim();}catch(e){p.error=e.message;}}this.emit('tool');}
  clearRimPreview(){const p=this.rimPick;if(!p)return;if(p.ghost){this.viewport.helpers.remove(p.ghost);p.ghost.geometry.dispose();p.ghost.material.dispose();p.ghost=null;}p.result=null;this.viewport.requestRender();}
  clearRim(){this.clearRimPreview();this.rimPick=null;}
  previewRim(){const p=this.rimPick;if(!p)return;this.clearRimPreview();p.error=null;p.solidInfo=null;if(!p.profile&&!(p.fill&&p.mode==='solidify'))return;try{let n;if(p.fill&&p.mode==='solidify'){p.solidInfo=solidifyOutline(p.source,p.axis);n=p.solidInfo.node;}else if(p.fill){n=createInsert(p.source,p.profile,p.height,p.clearance);}else{n=createRim(p.source,p.profile,p.thickness,p.height,p.clearance,p.mode);}p.ghost=new THREE.Mesh(getGeometry(n).clone(),new THREE.MeshBasicMaterial({color:0x29c5ff,transparent:true,opacity:0.85,side:THREE.DoubleSide}));p.ghost.matrixAutoUpdate=false;p.ghost.matrix.fromArray(n.matrix);p.ghost.raycast=()=>{};this.viewport.helpers.add(p.ghost);p.result=n;this.viewport.requestRender();}catch(e){this.clearRimPreview();p.error=e.message;}}
  applyRim(){const p=this.rimPick;if(!p?.result)return;if(this.node(p.source.id)!==p.source||p.source.locked||p.matrix.some((v,i)=>v!==p.source.matrix[i])){this.setTool('select');return;}const n=p.result,replace=p.fill&&p.mode==='solidify';this.setTool('select');if(replace)this.replaceNodes([p.source.id],[n]);else this.addNode(n);}

  silhouette(){
    if(this.silhouettePick){this.setTool('select');return;}
    const nodes=this.movableNodes();if(nodes.length!==1||this.selection.size!==1)return;
    this.setTool('silhouette');
    let detail=75;try{const v=localStorage.getItem('tekton.silhouette.detail');if(v!==null&&Number.isFinite(+v))detail=Math.max(0,Math.min(100,+v));}catch{}
    this.silhouettePick={source:nodes[0],detail,matrix:[...nodes[0].matrix]};this.previewSilhouette();this.emit('tool');
  }
  clearSilhouettePreview(){const p=this.silhouettePick;if(!p)return;if(p.ghost){this.viewport.helpers.remove(p.ghost);p.ghost.geometry.dispose();p.ghost.material.dispose();p.ghost=null;}if(p.hiddenMesh){p.hiddenMesh.visible=p.wasVisible;p.hiddenMesh=null;}p.result=null;this.viewport.requestRender();}
  clearSilhouette(){this.clearSilhouettePreview();this.silhouettePick=null;}
  previewSilhouette(){const p=this.silhouettePick;if(!p)return;this.clearSilhouettePreview();p.error=null;try{
    const n=createSilhouette(p.source,p.detail);p.result=n;
    p.ghost=new THREE.Mesh(getGeometry(n).clone(),new THREE.MeshBasicMaterial({color:0x90a4ae,side:THREE.DoubleSide}));p.ghost.matrixAutoUpdate=false;p.ghost.matrix.fromArray(n.matrix);p.ghost.raycast=()=>{};this.viewport.helpers.add(p.ghost);const original=this.meshes.get(p.source.id);if(original){p.hiddenMesh=original;p.wasVisible=original.visible;original.visible=false;}this.viewport.requestRender();
    }catch(e){this.clearSilhouettePreview();p.error=e.message;}}
  applySilhouette(){const p=this.silhouettePick;if(!p?.result)return;if(this.node(p.source.id)!==p.source||p.source.locked||p.matrix.some((v,i)=>v!==p.source.matrix[i])){this.setTool('select');return;}const n=p.result;this.setTool('select');this.addNode(n);}

  beginConform(){
    if(this.tool==='conform'){this.setTool('select');return;}
    const nodes=this.movableNodes();if(nodes.length!==1||this.selection.size!==1)return;
    this.setTool('conform');this.conform={source:nodes[0],initialMatrix:[...nodes[0].matrix],target:null,axis:'intelligent',mode:'raised',depth:1,frame:this.frame.clone()};this.emit('tool');
  }
  pickConform(e){const p=this.conform;if(!p)return;const hit=this.pickNode(e,new Set([p.source.id]));if(!hit||hit.node.hole||hit.node.locked)return;this.clearConformPreview();p.target=hit.node;p.targetNormal=hit.normal.toArray();if(p.targetHL){this.viewport.helpers.remove(p.targetHL);p.targetHL.material.dispose();}p.targetHL=new THREE.Mesh(hit.mesh.geometry,new THREE.MeshBasicMaterial({color:0x29c5ff,transparent:true,opacity:0.18,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));p.targetHL.matrixAutoUpdate=false;p.targetHL.matrix.copy(hit.mesh.matrixWorld);p.targetHL.raycast=()=>{};this.viewport.helpers.add(p.targetHL);this.viewport.requestRender();this.emit('tool');}
  clearConformPreview(){const p=this.conform;if(!p)return;if(p.ghost){this.viewport.helpers.remove(p.ghost);p.ghost.material.dispose();p.ghost=null;}p.result=null;p.error=null;this.viewport.requestRender();}
  previewConform(){const p=this.conform;if(!p?.target)return;this.clearConformPreview();try{
    if(p.source.conformOriginal) throw Error('Restore Original Profile before conforming again.');
    let axis=p.axis;
    if(axis==='intelligent'){
      const g=bakedWorldGeometry(p.source,false);
      try{g.computeBoundingBox();axis=intelligentAxis(g.boundingBox.getSize(new THREE.Vector3()).toArray(),p.targetNormal);}finally{g.dispose();}
    }
    const resolved=intelligentConform(opts=>conformArtwork(p.source,p.target,opts),{...p,axis});
    p.result=resolved.result;p.resolvedAxis=axis;p.resolvedPreserve=resolved.preserve;
    retainConformProfile(p.source,p.result.at(-1),p.mode);p.sourceMatrix=[...p.source.matrix];p.targetMatrix=[...p.target.matrix];
    const n=p.result.at(-1);p.ghost=new THREE.Mesh(getGeometry(n),new THREE.MeshBasicMaterial({color:0x29c5ff,transparent:true,opacity:0.65,depthWrite:false,side:THREE.DoubleSide}));p.ghost.matrixAutoUpdate=false;p.ghost.matrix.fromArray(n.matrix);p.ghost.raycast=()=>{};this.viewport.helpers.add(p.ghost);this.viewport.requestRender();
    }catch(e){this.clearConformPreview();p.error=e.message;toast(e.message,'error');}}
  applyConform(){const p=this.conform;if(!p?.result)return;if(this.node(p.source.id)!==p.source||this.node(p.target.id)!==p.target||p.source.locked||p.target.locked||p.sourceMatrix.some((v,i)=>v!==p.source.matrix[i])||p.targetMatrix.some((v,i)=>v!==p.target.matrix[i])){this.setTool('select');return;}const result=p.result,ids=p.mode==='inlaid'?[p.source.id,p.target.id]:[p.source.id];p.accepted=true;this.setTool('select');this.replaceNodes(ids,result);}
  restoreConform(){
    const p=this.conform;if(!p?.source.conformOriginal||p.source.locked||this.node(p.source.id)!==p.source)return;
    if(p.source.conformMode==='inlaid'&&!window.confirm('Restore artwork only? The existing recess in the target will remain.'))return;
    const original=restoreConformProfile(p.source);
    this.setTool('select');this.replaceNodes([original.id],[original]);
  }
  clearConform(){this.clearConformPreview();const p=this.conform;if(p?.targetHL){this.viewport.helpers.remove(p.targetHL);p.targetHL.material.dispose();}this.conform=null;if(p && !p.accepted && this.node(p.source.id)===p.source){p.source.matrix=[...p.initialMatrix];this.touch([p.source]);}this.viewport.requestRender();}

  beginPlaneToPlate() {
    if(this.selection.size!==1 || this.movableNodes().length!==1)return;
    this.setTool('planeToPlate');
    if(this.tool==='planeToPlate')toast('Plane to Plate: click a face (Esc to cancel)');
  }
  pickPlaneToPlate(e) {
    const hit=this.pickNode(e);
    if(!hit || hit.faceIndex==null || !this.selection.has(hit.node.id) || hit.node.locked)return;
    try {
      const result=planeToPlateMatrix(hit.mesh.geometry,new THREE.Matrix4().fromArray(hit.node.matrix),hit.normal,hit.point);
      result.toArray(hit.node.matrix);
      this.setTool('select');this.sync();this.commit();this.emit('selection');
    } catch(err) { toast(err.message,'error'); }
  }

  beginFaceAlign() {
    if(this.tool==='faceAlign'){this.setTool('select');return;}
    const nodes=this.movableNodes(); if(nodes.length!==1||this.selection.size!==1)return;
    const node=nodes[0],mesh=this.meshes.get(node.id);if(!mesh)return;
    this.setTool('faceAlign');
    const ghost=new THREE.Mesh(mesh.geometry,new THREE.MeshBasicMaterial({color:0x29c5ff,transparent:true,opacity:0.45,depthWrite:false,side:THREE.DoubleSide}));
    ghost.matrixAutoUpdate=false;ghost.visible=false;ghost.raycast=()=>{};this.viewport.helpers.add(ghost);
    this.faceAlign={node,mesh,ghost,base:[...node.matrix],modes:['centre','centre'],target:null};this.emit('tool');
  }
  hoverFaceAlign(e){const p=this.faceAlign;if(!p||p.target)return;this.highlightFace(this.pickNode(e,new Set([p.node.id])));}
  pickFaceAlign(e){
    const p=this.faceAlign;if(!p)return;
    const hit=this.pickNode(e,new Set([p.node.id]));if(!hit||hit.faceIndex==null)return;
    const r=flatRegion(hit.mesh.geometry,hit.faceIndex);if(!r.fill.length)return;
    const axes=faceBasis(hit.normal.toArray(),new THREE.Vector3(0,0,1).transformDirection(this.frame).toArray(),new THREE.Vector3(0,1,0).transformDirection(this.frame).toArray());
    const points=[];for(let i=0;i<r.fill.length;i+=3)points.push(new THREE.Vector3(...r.fill.slice(i,i+3)).applyMatrix4(hit.mesh.matrixWorld).toArray());
    const pos=p.mesh.geometry.attributes.position,m=new THREE.Matrix4().fromArray(p.base);
    function* source(){const v=new THREE.Vector3();for(let i=0;i<pos.count;i++)yield v.fromBufferAttribute(pos,i).applyMatrix4(m).toArray();}
    p.target={hit,axes,bounds:projectedBounds(points,axes),source:projectedBounds(source(),axes),matrix:hit.mesh.matrixWorld.toArray()};
    this.highlightFace(hit);this.previewFaceAlign();this.emit('tool');
  }
  previewFaceAlign(){const p=this.faceAlign;if(!p?.target)return;const t=p.target,d=alignmentDelta(t.source,t.bounds,t.axes,p.modes);p.ghost.matrix.fromArray(p.base);p.ghost.matrix.elements[12]+=d[0];p.ghost.matrix.elements[13]+=d[1];p.ghost.matrix.elements[14]+=d[2];p.ghost.visible=true;p.ghost.updateMatrixWorld(true);this.viewport.requestRender();}
  applyFaceAlign(){const p=this.faceAlign;if(!p?.target)return;const t=p.target;
    if(this.node(p.node.id)!==p.node||p.node.locked||this.selection.size!==1||!this.selection.has(p.node.id)||p.base.some((v,i)=>v!==p.node.matrix[i])||this.meshes.get(t.hit.node.id)!==t.hit.mesh||t.matrix.some((v,i)=>v!==t.hit.mesh.matrixWorld.elements[i])){this.setTool('select');return;}
    p.ghost.matrix.toArray(p.node.matrix);this.setTool('select');this.sync();this.commit();this.emit('selection');
  }
  clearFaceAlign(){const p=this.faceAlign;if(!p)return;this.faceAlign=null;this.highlightFace(null);this.viewport.helpers.remove(p.ghost);p.ghost.material.dispose();this.viewport.requestRender();}

  /** Snap a single movable object by its workplane-relative bounding-box anchor. */
  beginSnapPoint(anchor = 'bottom', alignNormal = this.snapPlacement?.alignNormal ?? false) {
    const nodes = this.movableNodes();
    if (nodes.length !== 1 || this.selection.size !== 1 || !['top','centre','bottom','face'].includes(anchor)) return false;
    const node = nodes[0], b = this.bounds(nodes);
    if (b.isEmpty()) return false;
    if (this.tool === 'snapPoint') this.setTool('select');
    this.setTool('snapPoint');
    const point = b.getCenter(new THREE.Vector3());
    if (anchor === 'top') point.z = b.max.z;
    if (anchor === 'bottom') point.z = b.min.z;
    point.applyMatrix4(this.frame);
    const ghost = new THREE.Mesh(getGeometry(node), new THREE.MeshBasicMaterial({color: 0x29c5ff, transparent:true, opacity:0.35, depthWrite:false, side:THREE.DoubleSide}));
    ghost.matrixAutoUpdate = false;
    ghost.visible = false;
    ghost.raycast = () => {};
    this.viewport.helpers.add(ghost);
    this.snapPlacement = {node, point, ghost, anchor, alignNormal: anchor === 'face' || alignNormal, pickingFace: anchor === 'face', base:[...node.matrix]};
    this.emit('tool');
    return true;
  }

  previewSnapPoint(e) {
    const p = this.snapPlacement;
    if (!p) return null;
    if (p.pickingFace) {
      const hit = e ? this.pickNode(e) : null;
      this.highlightFace(hit?.node === p.node ? hit : null);
      return null;
    }
    const hit = e ? this.pickNode(e, new Set([p.node.id])) : null;
    p.ghost.visible = !!hit;
    if (hit) {
      const d = hit.point.clone().sub(p.point);
      p.ghost.matrix.fromArray(p.base);
      if (p.alignNormal && hit.normal && hit.normal.lengthSq() > 1e-12) {
        // Rotate around the original anchor, then translate it to the hit.
        const rotation = p.sourceNormal ? this._snapFaceRotation(p.sourceNormal, hit.normal) : this._snapSurfaceRotation(hit.normal, p.anchor);
        p.ghost.matrix.premultiply(T(-p.point.x, -p.point.y, -p.point.z));
        p.ghost.matrix.premultiply(rotation);
        p.ghost.matrix.premultiply(T(hit.point.x, hit.point.y, hit.point.z));
      } else {
        p.ghost.matrix.premultiply(T(d.x,d.y,d.z));
      }
      if (p.embed && p.footprint) {
        const depth = this._snapEmbedDepth(p, hit);
        if (depth === null) {
          p.ghost.visible = false;
          this.viewport.requestRender();
          return null;
        }
        const inward = hit.normal.clone().normalize().multiplyScalar(-(depth + (p.extraEmbed || 0)));
        p.ghost.matrix.premultiply(T(inward.x,inward.y,inward.z));
      }
      p.ghost.updateMatrixWorld(true);
    }
    this.viewport.requestRender();
    return hit;
  }

  // Constrain roll: workplane +Y becomes the uphill tangent of the target face.
  _snapSurfaceRotation(normal, anchor) {
    const up = new THREE.Vector3(0, 0, 1).transformDirection(this.frame);
    const forward = new THREE.Vector3(0, 1, 0).transformDirection(this.frame);
    const right = new THREE.Vector3(1, 0, 0).transformDirection(this.frame);
    const z = normal.clone().normalize();
    if (anchor === 'top') z.negate();
    const y = up.clone().addScaledVector(z, -up.dot(z));
    const slope = y.length();
    // At a horizontal face there is no uphill direction. Preserve workplane Y.
    // Blend the roll near the poles while keeping the attachment normal exact.
    if (slope < 0.05) {
      const fallback = forward.clone().addScaledVector(z, -forward.dot(z)).normalize();
      if (slope < 1e-10) y.copy(fallback);
      else {
        y.normalize();
        const angle = Math.atan2(z.dot(new THREE.Vector3().crossVectors(fallback, y)), fallback.dot(y));
        const t = slope / 0.05;
        y.copy(fallback).applyAxisAngle(z, angle * t * t * (3 - 2 * t));
      }
    } else y.normalize();
    const x = new THREE.Vector3().crossVectors(y, z).normalize();
    y.crossVectors(z, x).normalize();
    return new THREE.Matrix4().makeBasis(x, y, z)
      .multiply(new THREE.Matrix4().makeBasis(right, forward, up).invert());
  }

  // Map the picked outward normal to the inward target normal, keeping an upright tangent.
  _snapFaceRotation(source, target) {
    const basis = (z) => {
      z = z.clone().normalize();
      const up = new THREE.Vector3(0,0,1).transformDirection(this.frame);
      const forward = new THREE.Vector3(0,1,0).transformDirection(this.frame);
      const y = up.clone().addScaledVector(z, -up.dot(z));
      if (y.length() < 0.05) {
        const fallback = forward.clone().addScaledVector(z, -forward.dot(z)).normalize();
        const slope = y.length();
        if (slope < 1e-10) y.copy(fallback);
        else {
          y.normalize();
          const angle = Math.atan2(z.dot(new THREE.Vector3().crossVectors(fallback,y)), fallback.dot(y));
          const t = slope / 0.05;
          y.copy(fallback).applyAxisAngle(z,angle*t*t*(3-2*t));
        }
      } else y.normalize();
      const x = new THREE.Vector3().crossVectors(y,z).normalize();
      y.crossVectors(z,x).normalize();
      return new THREE.Matrix4().makeBasis(x,y,z);
    };
    return basis(target.clone().negate()).multiply(basis(source).invert());
  }

  _pickSnapFace(p, hit) {
    if (!hit || hit.node !== p.node || hit.faceIndex == null) return false;
    const region = flatRegion(hit.mesh.geometry, hit.faceIndex);
    const centre = new THREE.Vector3();
    let area = 0;
    for (let i=0;i<region.fill.length;i+=9) {
      const a = new THREE.Vector3(...region.fill.slice(i,i+3)).applyMatrix4(hit.mesh.matrixWorld);
      const b = new THREE.Vector3(...region.fill.slice(i+3,i+6)).applyMatrix4(hit.mesh.matrixWorld);
      const c = new THREE.Vector3(...region.fill.slice(i+6,i+9)).applyMatrix4(hit.mesh.matrixWorld);
      const w = new THREE.Vector3().crossVectors(b.clone().sub(a),c.clone().sub(a)).length();
      centre.addScaledVector(a,w/3).addScaledVector(b,w/3).addScaledVector(c,w/3);
      area += w;
    }
    if (!(area > 0)) return false;
    p.point = centre.multiplyScalar(1/area);
    p.sourceNormal = hit.normal.clone();
    const inverse = new THREE.Matrix4().fromArray(p.base).invert();
    const points = new Map();
    const add = (v) => {
      const key = [v.x,v.y,v.z].map(x=>x.toPrecision(9)).join(',');
      if (!points.has(key)) points.set(key,v);
    };
    for (let i=0;i<region.outline.length;i+=6) {
      const a = new THREE.Vector3(...region.outline.slice(i,i+3));
      const b = new THREE.Vector3(...region.outline.slice(i+3,i+6));
      add(a.clone()); add(b.clone()); add(a.add(b).multiplyScalar(0.5));
    }
    p.footprint = [...points.values()].map(v=>v.applyMatrix4(hit.mesh.matrixWorld).applyMatrix4(inverse));
    p.pickingFace = false;
    this.highlightFace(hit);
    this.emit('tool');
    return true;
  }

  // Cast inward from outside the target along the attachment normal. The deepest
  // first surface intersection across the footprint sets the minimum inset.
  _snapEmbedDepth(p, hit) {
    if (!hit.mesh || !hit.normal || !p.footprint.length) return null;
    const n = hit.normal.clone().normalize();
    const box = new THREE.Box3().setFromObject(hit.mesh);
    if (box.isEmpty()) return null;
    const reach = box.getSize(new THREE.Vector3()).length() + 1;
    const ray = new THREE.Raycaster();
    const direction = n.clone().negate();
    let depth = 0;
    for (const local of p.footprint) {
      const point = local.clone().applyMatrix4(p.ghost.matrix);
      ray.set(point.clone().addScaledVector(n,reach), direction);
      const intersections = ray.intersectObject(hit.mesh,false);
      if (!intersections.length) return null;
      const inset = point.clone().sub(intersections[0].point).dot(n);
      if (!Number.isFinite(inset)) return null;
      depth = Math.max(depth,inset);
    }
    return depth < 1e-6 ? 0 : depth;
  }

  clearSnapPoint() {
    const p = this.snapPlacement;
    if (!p) return;
    this.snapPlacement = null;
    if (p.anchor === 'face') this.highlightFace(null);
    this.viewport.helpers.remove(p.ghost);
    p.ghost.material.dispose();
    this.viewport.requestRender();
  }

  finishSnapPoint(e) {
    const p = this.snapPlacement;
    if (!p) return;
    if (this.node(p.node.id) !== p.node || p.node.locked || !this.selection.has(p.node.id) || this.selection.size !== 1 || p.base.some((v,i)=>v !== p.node.matrix[i])) { this.setTool('select'); return; }
    if (p.pickingFace) { this._pickSnapFace(p, this.pickNode(e)); return; }
    const hit = this.previewSnapPoint(e);
    if (!hit) { if (p.embed) toast('Cannot embed here: the attachment footprint must fit the target surface.'); return; }
    p.ghost.matrix.toArray(p.node.matrix);
    this.setTool('select');
    this.sync();
    this.commit();
    this.emit('selection');
  }

  _pickWorkplane(e) {
    const hit = this.pickNode(e);
    if (!hit) {
      this.setFrame(null);
    } else {
      const n = hit.normal.clone();
      if (e.shiftKey) n.negate();
      const up = new THREE.Vector3(0, 0, 1);
      let x = new THREE.Vector3().crossVectors(up, n);
      if (x.lengthSq() < 1e-6) x.set(1, 0, 0); else x.normalize();
      if (Math.abs(n.z) > 0.999) x.set(1, 0, 0);
      const y = new THREE.Vector3().crossVectors(n, x).normalize();
      this.setFrame(new THREE.Matrix4().makeBasis(x, y, n).setPosition(hit.point));
    }
    this.setTool('select');
  }

  /**
   * Ask for points on the model: resolves to [{ point, normal, node }] once `count` have been
   * clicked, or null when the tool is cancelled. `prompt` is shown in the banner.
   */
  pickPoints(count, prompt, onPoint = null, { snap = false } = {}) {
    if (this.picking) this.setTool('select');
    return new Promise((resolve) => {
      this.picking = { count, prompt, points: [], onPoint, snap, done: resolve };
      this.tool = 'select';
      this.setTool('pick');
    });
  }

  _pickPoint(e) {
    const p = this.picking;
    if (!p) return this.setTool('select');
    const hit = this.pickNode(e);
    let entry = hit ? { point: p.snap ? this.snapToCorner(hit) : hit.point, normal: hit.normal, node: hit.node } : null;
    if (!entry) { const q = this.planePoint(e); if (q) entry = { point: q.applyMatrix4(this.frame), normal: new THREE.Vector3(0, 0, 1).transformDirection(this.frame), node: null }; }
    if (!entry) return;
    p.points.push(entry);
    if (p.onPoint) p.onPoint(p.points);
    if (p.points.length < p.count) { this.emit('tool'); return; }
    this.picking = null;
    this.setTool('select');
    p.done(p.points);
  }

  /** The corner of the shape nearest to a clicked point, when one is within a few pixels; otherwise the point itself. */
  snapToCorner(hit, pixels = 9) {
    const pos = hit.mesh && hit.mesh.geometry && hit.mesh.geometry.attributes.position;
    if (!pos) return hit.point;
    const reach = this.viewport.unitsPerPixel(hit.point) * pixels;
    const local = hit.point.clone().applyMatrix4(new THREE.Matrix4().copy(hit.mesh.matrixWorld).invert());
    const v = new THREE.Vector3(), best = new THREE.Vector3();
    let bestD = Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      // compared in the shape's own space first, which is quick; the winner is checked in real millimetres
      const d = v.distanceToSquared(local);
      if (d < bestD) { bestD = d; best.copy(v); }
    }
    best.applyMatrix4(hit.mesh.matrixWorld);
    return best.distanceTo(hit.point) <= reach ? best : hit.point;
  }

  /** Put the workplane on top of the current selection (Shift+W). */
  workplaneAtSelection() {
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    const b = this.bounds(nodes);
    const origin = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z).applyMatrix4(this.frame);
    this.setFrame(this.frame.clone().setPosition(origin));
  }

  _track(e, onMove, onEnd) {
    const el = this.viewport.canvas;
    try { el.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    const move = (ev) => onMove(ev);
    const up = (ev) => {
      try { el.releasePointerCapture(e.pointerId); } catch { /* already released */ }
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      onEnd(ev);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }

  _dragMove(e, hit) {
    const sx = e.clientX, sy = e.clientY;
    let dragging = false, nodes, start, box0, hitLocal, movement, moved = false, dup = false;
    const begin = (ev) => {
      if (ev.altKey && !this.conform) dup = this._duplicateInPlace().length > 0;
      nodes = this.movableNodes();
      if (!nodes.length) return false;
      start = this.startMatrices(nodes);
      box0 = this.bounds(nodes);
      hitLocal = hit.point.clone().applyMatrix4(this.frameInv);
      movement = this.movementAxes(nodes);
      this.emit('drag', true);
      return true;
    };
    this._track(e, (ev) => {
      if (!dragging) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        if (!begin(ev)) return;
        dragging = true;
      }
      if (this.cruise && !this.conform) {
        const target = this.pickNode(ev, this.selection);
        this.highlightFace(target);
        if (target) {
          const c0 = new THREE.Vector3((box0.min.x + box0.max.x) / 2, (box0.min.y + box0.max.y) / 2, box0.min.z).applyMatrix4(this.frame);
          const up = new THREE.Vector3(0, 0, 1).transformDirection(this.frame);
          const rot = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, target.normal));
          const world = T(target.point.x, target.point.y, target.point.z).multiply(rot).multiply(T(-c0.x, -c0.y, -c0.z));
          this.applyWorld(nodes, start, world);
          moved = true;
          return;
        }
      }
      if (movement.local && !this.cruise && !this.conform) {
        const [x,y,z] = movement.axes;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(z, hitLocal);
        const p = this.localRay(ev).intersectPlane(plane, new THREE.Vector3());
        if (!p) return;
        const d = p.sub(hitLocal); let dx=d.dot(x), dy=d.dot(y);
        if(ev.shiftKey) { if(Math.abs(dx)>Math.abs(dy))dy=0;else dx=0; }
        const v=x.clone().multiplyScalar(this.snapValue(dx)).addScaledVector(y,this.snapValue(dy));
        this.applyLocal(nodes,start,T(v.x,v.y,v.z)); moved=true; return;
      }
      const p = this.planePoint(ev, hitLocal.z);
      if (!p) return;
      let dx = p.x - hitLocal.x, dy = p.y - hitLocal.y;
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      dx = this.snapValue(box0.min.x + dx) - box0.min.x;
      dy = this.snapValue(box0.min.y + dy) - box0.min.y;
      if (ev.shiftKey) { if (Math.abs(p.x - hitLocal.x) > Math.abs(p.y - hitLocal.y)) dy = 0; else dx = 0; }
      this.applyLocal(nodes, start, T(dx, dy, 0));
      moved = true;
    }, () => {
      this.highlightFace(null);
      if (!dragging) return;
      this.emit('drag', false);
      if (moved || dup) this.finishTransform();
    });
  }

  /**
   * A finger on empty space orbits the view. A tap clears the selection, and pressing
   * and holding before dragging draws a selection box instead (added to the selection).
   */
  _touchOrbit(e) {
    const el = this.viewport.canvas;
    const onHold = (ev) => {
      if (ev.detail.pointerId !== e.pointerId) return;
      ev.preventDefault();
      el.removeEventListener('dabble-longpress', onHold);
      nav.cancel();
      if (navigator.vibrate) { try { navigator.vibrate(12); } catch { /* not allowed yet */ } }
      this._marquee(e, true);
    };
    const nav = this.viewport.navigate(e, 'orbit', (moved) => {
      el.removeEventListener('dabble-longpress', onHold);
      if (moved < 5) { if (this.tool === 'align' || this.tool === 'mirror') this.setTool('select'); if (this.editing) this.exitGroup(true); else this.clearSelection(); }
    });
    el.addEventListener('dabble-longpress', onHold);
  }

  _marquee(e, add = e.shiftKey) {
    const sx = e.clientX, sy = e.clientY;
    const rect = this.viewport.canvas.getBoundingClientRect();
    let box = null;
    this._track(e, (ev) => {
      if (!box) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        box = document.createElement('div');
        box.className = 'marquee';
        this.viewport.container.appendChild(box);
      }
      box.style.left = Math.min(sx, ev.clientX) - rect.left + 'px';
      box.style.top = Math.min(sy, ev.clientY) - rect.top + 'px';
      box.style.width = Math.abs(ev.clientX - sx) + 'px';
      box.style.height = Math.abs(ev.clientY - sy) + 'px';
    }, (ev) => {
      if (!box) {
        if (!add) { if (this.editing) this.exitGroup(true); else this.clearSelection(); }
        return;
      }
      box.remove();
      const x0 = Math.min(sx, ev.clientX) - rect.left, x1 = Math.max(sx, ev.clientX) - rect.left;
      const y0 = Math.min(sy, ev.clientY) - rect.top, y1 = Math.max(sy, ev.clientY) - rect.top;
      // anything the box touches is selected; a shape does not have to be fully enclosed
      const ids = this.doc.nodes.filter((n) => !n.hidden && this.touchesScreenRect(n, x0, y0, x1, y1)).map((n) => n.id);
      this.select(ids, { add });
    });
  }

  /** Does any part of the node, as drawn on screen, fall inside or cross the rectangle (canvas pixels)? */
  touchesScreenRect(node, x0, y0, x1, y1) {
    const b = this.bounds([node], true);
    if (b.isEmpty()) return false;
    const v = new THREE.Vector3(), out = {};
    // quick reject: the projected bounding box misses the rectangle altogether
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, visible = 0;
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z);
      this.viewport.project(v, out);
      if (out.behind) continue;
      visible += 1;
      bx0 = Math.min(bx0, out.x); bx1 = Math.max(bx1, out.x); by0 = Math.min(by0, out.y); by1 = Math.max(by1, out.y);
    }
    if (!visible || bx1 < x0 || bx0 > x1 || by1 < y0 || by0 > y1) return false;
    const geo = getGeometry(node), pos = geo.attributes.position, idx = geo.index;
    const m = mat4(node.matrix);
    const n = pos.count;
    const sx = new Float32Array(n), sy = new Float32Array(n), ok = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m);
      this.viewport.project(v, out);
      sx[i] = out.x; sy[i] = out.y; ok[i] = out.behind ? 0 : 1;
      if (ok[i] && out.x >= x0 && out.x <= x1 && out.y >= y0 && out.y <= y1) return true; // a corner of the shape is in the box
    }
    // no vertex inside: an edge may still cross the box, or the box may sit wholly inside a face
    const crosses = (ax, ay, bx, by) => {
      let t0 = 0, t1 = 1;
      const dx = bx - ax, dy = by - ay;
      for (const [p, q] of [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]]) {
        if (p === 0) { if (q < 0) return false; continue; }
        const r = q / p;
        if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; }
      }
      return true;
    };
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const side = (ax, ay, bx, by) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const count = idx ? idx.count : n;
    for (let i = 0; i < count; i += 3) {
      const a = idx ? idx.getX(i) : i, bb = idx ? idx.getX(i + 1) : i + 1, c = idx ? idx.getX(i + 2) : i + 2;
      if (!ok[a] || !ok[bb] || !ok[c]) continue;
      if (crosses(sx[a], sy[a], sx[bb], sy[bb]) || crosses(sx[bb], sy[bb], sx[c], sy[c]) || crosses(sx[c], sy[c], sx[a], sy[a])) return true;
      const d1 = side(sx[a], sy[a], sx[bb], sy[bb]), d2 = side(sx[bb], sy[bb], sx[c], sy[c]), d3 = side(sx[c], sy[c], sx[a], sy[a]);
      if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- adding shapes
  /** Position a new node so its footprint is centred on (x, y) of the workplane and it rests on it. */
  placeAt(node, x, y, z = 0) {
    const base = node._base || (node._base = [...node.matrix]);
    const g = getGeometry(node);
    const box = expandBox(new THREE.Box3(), g, mat4(base));
    const cx = box.isEmpty() ? 0 : (box.min.x + box.max.x) / 2, cy = box.isEmpty() ? 0 : (box.min.y + box.max.y) / 2;
    const minz = box.isEmpty() ? 0 : box.min.z;
    const hw = box.isEmpty() ? 0 : (box.max.x - box.min.x) / 2, hl = box.isEmpty() ? 0 : (box.max.y - box.min.y) / 2;
    // snap the footprint corner so edges land on the grid
    const px = this.snapValue(x - hw) + hw, py = this.snapValue(y - hl) + hl;
    const m = this.frame.clone().multiply(T(px - cx, py - cy, z - minz)).multiply(mat4(base));
    m.toArray(node.matrix);
  }

  /**
   * Stand a new node on the face hit under the pointer (as `pickNode` returns it): on a face
   * that points up it sits on top, still snapped to the grid; on any other face it is turned
   * so its bottom lies flat against that face.
   */
  placeOnHit(node, hit) {
    const local = hit.point.clone().applyMatrix4(this.frameInv);
    const n = hit.normal.clone().transformDirection(this.frameInv);
    if (n.z > 0.999) return this.placeAt(node, local.x, local.y, local.z);
    const base = node._base || (node._base = [...node.matrix]);
    const box = expandBox(new THREE.Box3(), getGeometry(node), mat4(base));
    const c = box.isEmpty() ? new THREE.Vector3() : new THREE.Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z);
    const rot = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n));
    const m = this.frame.clone().multiply(T(local.x, local.y, local.z)).multiply(rot).multiply(T(-c.x, -c.y, -c.z)).multiply(mat4(base));
    m.toArray(node.matrix);
  }

  addNode(node, { select = true, commit = true } = {}) {
    delete node._base;
    this.doc.nodes.push(node);
    if (select) this.selection = new Set([node.id]);
    this.sync();
    if (commit) this.commit();
    this.emit('selection');
  }

  /** Workplane point under the middle of the viewport (falls back to the origin). */
  viewCenterPoint() {
    const r = this.viewport.canvas.getBoundingClientRect();
    // the 3D view is hidden (e.g. laser workspace): there is no meaningful view centre
    if (!(r.width > 0 && r.height > 0)) return { x: 0, y: 0 };
    const p = this.planePoint({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    if (!p || !isFinite(p.x) || !isFinite(p.y)) return { x: 0, y: 0 };
    const hw = this.doc.workplane.width / 2, hl = this.doc.workplane.length / 2;
    if (!this.hasFrame && (Math.abs(p.x) > hw * 1.5 || Math.abs(p.y) > hl * 1.5)) return { x: 0, y: 0 };
    return { x: p.x, y: p.y };
  }

  addAtViewCenter(node) {
    const c = this.viewCenterPoint();
    this.placeAt(node, c.x, c.y);
    this.addNode(node);
  }

  /** Create a fresh catalogue shape matching the selection's world XY footprint. */
  addMatchingFootprint(node) {
    const target = this.bounds(this.selectedNodes(), true);
    const source = this.bounds([node], true);
    if (target.isEmpty() || source.isEmpty()) return false;
    const t = target.getSize(new THREE.Vector3()), s = source.getSize(new THREE.Vector3());
    if (![t.x, t.y, s.x, s.y].every(v => Number.isFinite(v) && v > 1e-9)) return false;
    const a = target.getCenter(new THREE.Vector3()), b = source.getCenter(new THREE.Vector3());
    const sx = t.x / s.x, sy = t.y / s.y;
    const z = this.frame.elements[14];
    const m = T(a.x, a.y, z - source.min.z)
      .multiply(new THREE.Matrix4().makeScale(sx, sy, 1))
      .multiply(T(-b.x, -b.y, 0)).multiply(mat4(node.matrix));
    if (!m.elements.every(Number.isFinite)) return false;
    this.setTool('select');
    m.toArray(node.matrix);
    this.addNode(node);
    return true;
  }

  /** Interactive placement: the shape follows the pointer until it is dropped / clicked. */
  beginPlace(node, { drag = false, onPlaced = null } = {}) {
    this.cancelPlace();
    this.setTool('place');
    const ghost = new THREE.Mesh(getGeometry(node), new THREE.MeshStandardMaterial({
      color: node.hole ? '#c9d0d8' : node.color, transparent: true, opacity: 0.6, depthWrite: false,
      vertexColors: ownColors(node),
    }));
    if (ghost.material.vertexColors) ghost.material.color.set('#ffffff');
    ghost.matrixAutoUpdate = false;
    ghost.visible = false;
    this.viewport.helpers.add(ghost);
    const canvas = this.viewport.canvas;
    const overCanvas = (ev) => {
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      return el === canvas || (el && el.closest && el.closest('.gizmo-layer') && !el.closest('.gz-handle'));
    };
    const update = (ev) => {
      const over = overCanvas(ev);
      // land on the face of a shape under the pointer; Ctrl keeps it on the workplane
      const hit = over && !ev.ctrlKey && !ev.metaKey ? this.pickNode(ev) : null;
      const p = hit ? hit.point : over ? this.planePoint(ev) : null;
      ghost.visible = !!p;
      this.highlightFace(hit);
      if (hit) {
        this.placeOnHit(node, hit);
        ghost.matrix.fromArray(node.matrix);
        ghost.updateMatrixWorld(true);
      } else if (p) {
        this.placeAt(node, p.x, p.y);
        ghost.matrix.fromArray(node.matrix);
        ghost.updateMatrixWorld(true);
      }
      this.viewport.requestRender();
      return !!p;
    };
    const finish = (ev) => {
      const ok = update(ev);
      this.cancelPlace();
      if (ok) { this.addNode(node); onPlaced?.(node); }
    };
    const onMove = (ev) => update(ev);
    const onUp = (ev) => { if (drag) finish(ev); };
    const onDown = (ev) => {
      if (drag || ev.button !== 0) return;
      if (overCanvas(ev)) { ev.preventDefault(); ev.stopPropagation(); finish(ev); }
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', onUp, true);
    window.addEventListener('pointerdown', onDown, true);
    this.placing = {
      node,
      dispose: () => {
        window.removeEventListener('pointermove', onMove, true);
        window.removeEventListener('pointerup', onUp, true);
        window.removeEventListener('pointerdown', onDown, true);
        this.highlightFace(null);
        this.viewport.helpers.remove(ghost);
        ghost.material.dispose();
        this.viewport.requestRender();
      },
    };
  }

  cancelPlace() {
    if (!this.placing) return;
    this.placing.dispose();
    this.placing = null;
    if (this.tool === 'place') { this.tool = 'select'; this.emit('tool'); }
  }

  // ---------------------------------------------------------------- commands
  deleteSelection() {
    const ids = new Set(this.movableNodes().map((n) => n.id));
    if (!ids.size) return;
    this.doc.nodes = this.doc.nodes.filter((n) => !ids.has(n.id));
    for (const id of ids) this.selection.delete(id);
    this.sync();
    this.commit();
    this.emit('selection');
  }

  copy(nodes = this.selectedNodes()) {
    if (!nodes.length) return;
    this.clipboard = nodes.map((n) => cloneNode(n));
    this.pasteCount = 0;
    toast(nodes.length === 1 ? 'Copied 1 shape' : `Copied ${nodes.length} shapes`);
  }

  cut() {
    // locked shapes are not deleted, so they are not cut either
    const nodes = this.movableNodes();
    if (!nodes.length) return;
    this.copy(nodes);
    this.pasteCount = -1;
    this.deleteSelection();
  }

  /**
   * Paste the copied shapes. With `at` (a place on the workplane, e.g. where the right-click was) their
   * front-left corner goes there, at the height they were copied from; otherwise each paste steps
   * along a little (or stays put with inPlace).
   */
  paste(inPlace = false, at = null) {
    if (!this.clipboard || !this.clipboard.length) return;
    const b = at ? this.bounds(this.clipboard) : null;
    let move;
    if (b && !b.isEmpty()) {
      move = T(this.snapValue(at.x) - b.min.x, this.snapValue(at.y) - b.min.y, 0);
    } else {
      this.pasteCount += 1;
      move = T(inPlace ? 0 : Math.max(this.snap, 1) * 10 * this.pasteCount, 0, 0);
    }
    const delta = this.frame.clone().multiply(move).multiply(this.frameInv);
    const fresh = this.clipboard.map((n) => {
      const c = cloneNode(n, true);
      c.locked = false;
      mat4(c.matrix).premultiply(delta).toArray(c.matrix);
      return c;
    });
    this.doc.nodes.push(...fresh);
    this.selection = new Set(fresh.map((n) => n.id));
    this.sync();
    this.commit();
    this.emit('selection');
  }

  _duplicateInPlace() {
    const nodes = this.selectedNodes();
    if (!nodes.length) return [];
    const fresh = nodes.map((n) => { const c = cloneNode(n, true); c.locked = false; return c; });
    this.doc.nodes.push(...fresh);
    this.selection = new Set(fresh.map((n) => n.id));
    this.sync();
    this.emit('selection');
    return fresh;
  }

  /** Ctrl+D: duplicate in place; after transforming the copy, repeat that transform on each press. */
  duplicate() {
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    const ds = this.dupState;
    const repeat = ds && nodes.length === ds.start.size && nodes.every((n) => ds.start.has(n.id));
    const start = new Map();
    const fresh = nodes.map((n) => {
      const c = cloneNode(n, true);
      c.locked = false;
      if (repeat) {
        const cur = mat4(n.matrix);
        const delta = cur.clone().multiply(mat4(ds.start.get(n.id)).invert());
        delta.multiply(cur).toArray(c.matrix);
      }
      start.set(c.id, [...n.matrix]);
      return c;
    });
    this.doc.nodes.push(...fresh);
    this.selection = new Set(fresh.map((n) => n.id));
    this.dupState = { start };
    this.sync();
    this.commit();
    this.emit('selection');
  }

  async group(mode = 'union', existingName = null) {
    const nodes = this.movableNodes();
    if (nodes.length < 2) { toast('Select two or more shapes to group'); return; }
    const ids = new Set(nodes.map((n) => n.id));
    const index = this.doc.nodes.findIndex((n) => n.id === nodes[nodes.length - 1].id);
    const g = makeGroup(nodes.map((n) => cloneNode(n)), mode);
    retainGroupName(g, nodes, existingName);
    await this._busy(() => getGeometry(g));
    const after = this.doc.nodes[index + 1];
    this.doc.nodes = this.doc.nodes.filter((n) => !ids.has(n.id));
    const at = after ? this.doc.nodes.indexOf(after) : this.doc.nodes.length;
    this.doc.nodes.splice(at, 0, g);
    this.selection = new Set([g.id]);
    this.sync();
    this.commit();
    this.emit('selection');
    if (!getGeometry(g).attributes.position.count) toast('The result is empty: the holes removed everything', 'warn', 4000);
    else if (geoStats.csgFailures && mode !== 'bundle') { /* a fallback merge was reported in the console */ }
  }

  canMeld(nodes = this.movableNodes()) {
    return nodes.some(n => !n.hole) && (nodes.length > 1 || nodes[0]?.type === 'group');
  }

  async meld() {
    const nodes = this.movableNodes();
    if (this.busy || !this.canMeld(nodes)) return;
    const source = nodes.length === 1 && nodes[0].mode !== 'bundle'
      ? cloneNode(nodes[0]) : makeGroup(nodes.map(n => cloneNode(n)), 'union');
    if (nodes.length > 1 || nodes[0].mode === 'bundle') source.multicolor = true;
    const doc = this.doc;
    let fresh;
    try {
      fresh = await this._busy(() => {
        const failures = geoStats.csgFailures;
        const g = bakedWorldGeometry(source);
        try {
          if (geoStats.csgFailures !== failures) throw Error('Boolean operation failed');
          const p = g.attributes.position;
          if (!p || p.count < 3) throw Error('The result is empty');
          g.computeBoundingBox();
          const b = g.boundingBox, c = b.getCenter(new THREE.Vector3());
          c.z = b.min.z;
          const positions = new Float32Array(p.count * 3);
          for (let i = 0; i < p.count; i++) {
            positions[i*3] = p.getX(i)-c.x; positions[i*3+1] = p.getY(i)-c.y; positions[i*3+2] = p.getZ(i)-c.z;
          }
          if (!positions.every(Number.isFinite)) throw Error('Invalid mesh coordinates');
          const mesh = { id: uid('m'), positions };
          const color = g.attributes.color;
          if (color && color.count === p.count) mesh.colors = Float32Array.from(color.array);
          const result = makeShape('mesh', { mesh }, source.color, 'Meld');
          // Place the copy to the right of the result, without changing its size or elevation.
          result.matrix[12] = c.x + b.max.x - b.min.x + 5;
          result.matrix[13] = c.y; result.matrix[14] = c.z;
          return result;
        } finally { g.dispose(); }
      });
    } catch (err) { toast(`Meld failed: ${err.message}`, 'warn', 4000); return; }
    if (this.doc !== doc || !nodes.every(n => doc.nodes.includes(n))) return;
    this.doc.nodes.push(fresh);
    this.selection = new Set([fresh.id]);
    this.sync(); this.commit(); this.emit('selection');
  }

  ungroup() {
    const groups = this.movableNodes().filter((n) => n.type === 'group');
    if (!groups.length) return;
    const selected = [];
    for (const g of groups) {
      const gm = mat4(g.matrix);
      let kids = g.children.map((c) => {
        const k = cloneNode(c);
        gm.clone().multiply(mat4(c.matrix)).toArray(k.matrix);
        return k;
      });
      if(g.params?.mesh){
        const transferred=transferComponentFillets(g,kids,getGeometry);
        kids=transferred.kids;
        toast(transferred.count ? `Fillet retained on ${transferred.count} component(s); group-only cuts may be lost.` : 'Original parts restored; selective fillet could not be transferred.', 'warn', 4000);
      }
      const at = this.doc.nodes.indexOf(g);
      this.doc.nodes.splice(at, 1, ...kids);
      this.selection.delete(g.id);
      selected.push(...kids.map((k) => k.id));
    }
    for (const id of selected) this.selection.add(id);
    this.sync();
    this.commit();
    this.emit('selection');
  }

  /** Swap some top-level nodes for others in one undo step (used by the mesh tools). */
  replaceNodes(ids, fresh, { select = true } = {}) {
    const gone = new Set(ids);
    let at = this.doc.nodes.findIndex((n) => gone.has(n.id));
    if (at < 0) at = this.doc.nodes.length;
    const before = this.doc.nodes.slice(0, at).filter((n) => !gone.has(n.id));
    const after = this.doc.nodes.slice(at).filter((n) => !gone.has(n.id));
    this.doc.nodes = [...before, ...fresh, ...after];
    for (const id of gone) this.selection.delete(id);
    if (select) this.selection = new Set(fresh.map((n) => n.id));
    this.sync();
    this.commit();
    this.emit('selection');
  }

  /** Open retained construction components without creating a history entry. */
  enterGroup(node) {
    if(this.ghostReveal){this.ghostReveal=false;this.sync();}
    if (!node || node.type !== 'group' || node.locked || this.busy) return false;
    if (this.editing?.outside.has(node.id)) return false;
    const at = this.doc.nodes.indexOf(node);
    if (at < 0) return false;
    const before = this._snapshot(), parent = this.editing;
    const gm = mat4(node.matrix);
    let kids = node.children.map(c => {
      const k = cloneNode(c); gm.clone().multiply(mat4(c.matrix)).toArray(k.matrix); return k;
    });
    if (node.params?.mesh) {
      const transferred = transferComponentFillets(node, kids, getGeometry); kids = transferred.kids;
      toast('Editing may lose group-only fillets; Cancel restores the original.', 'warn', 4000);
    }
    const outside = new Set(this.doc.nodes.filter(n => n.id !== node.id).map(n => n.id));
    this.editing = { original: cloneNode(node), before, parent, outside, at, initial: kids.map(n => cloneNode(n)) };
    this.doc.nodes.splice(at, 1, ...kids);
    this.selection.clear(); this.sync(); this.emit('doc', {}); this.emit('selection'); this.emit('editing', true);
    return true;
  }

  cancelGroup() {
    const e = this.editing; if (!e) return;
    this.editing = e.parent; this._restore(e.before); this.emit('editing', !!this.editing);
  }

  /** Rebuild in the original local frame, retaining group identity and appearance. */
  exitGroup(all = false) {
    const e = this.editing; if (!e) return;
    const members = this.doc.nodes.filter(n => !e.outside.has(n.id));
    const unchanged = JSON.stringify(members) === JSON.stringify(e.initial);
    let g = cloneNode(e.original);
    if (!unchanged) {
      if (!members.length) { this.cancelGroup(); toast('Empty group restored; delete the closed group to remove it.', 'warn'); return true; }
      const inv = mat4(g.matrix).invert();
      g.children = members.map(n => { const k = cloneNode(n); inv.clone().multiply(mat4(n.matrix)).toArray(k.matrix); return k; });
      if(g.adjustments?.length){ discardAdjustmentsAfterEdit(g); toast('Adjustable parts removed because the bundle construction changed.','warn'); }
      if (g.params?.mesh) { delete g.params.mesh; delete g.params.filletCutters; }
      try { getGeometry(g); } catch (err) { toast('Cannot rebuild group: ' + err.message, 'warn'); return false; }
    }
    this.doc.nodes = this.doc.nodes.filter(n => e.outside.has(n.id));
    this.doc.nodes.splice(Math.min(e.at, this.doc.nodes.length), 0, g);
    this.editing = e.parent; this.selection = new Set([g.id]);
    this.sync(); if (!unchanged || this.editing) this.commit(); else this.emit('doc', {});
    this.emit('selection'); this.emit('editing', !!this.editing);
    if (all && this.editing) return this.exitGroup(true);
    return true;
  }

  /** Run a potentially slow job after letting the busy indicator paint. */
  async _busy(fn) {
    this.busy = true;
    this.emit('busy', true);
    await new Promise((r) => setTimeout(r, 30));
    try { return await fn(); } finally {
      this.busy = false;
      this.emit('busy', false);
    }
  }

  patchSelection(patch, { commit = true, includeLocked = false } = {}) {
    const nodes = includeLocked ? this.selectedNodes() : this.movableNodes();
    if (!nodes.length) return;
    for (const n of nodes) Object.assign(n, typeof patch === 'function' ? patch(n) : patch);
    this.sync();
    if (commit) this.commit();
    this.emit('selection');
  }

  setHole(hole) { this.patchSelection({ hole }); }
  setColor(color, commit = true) {
    // a plain colour replaces whatever was painted on a mesh
    const unpaint = (n) => { const m = n.params.mesh, mesh = { id: uid('m'), positions: m.positions }; if (m.groups) mesh.groups = m.groups; if (m.smooth) mesh.smooth = true; return { color, hole: false, params: { ...n.params, mesh } }; };
    this.patchSelection((n) => (n.type === 'group' ? { color, multicolor: false, hole: false } : ownColors(n) ? unpaint(n) : { color, hole: false }), { commit });
  }
  setMulticolor(on) { this.patchSelection((n) => (n.type === 'group' ? { multicolor: on } : {})); }
  toggleTransparent() {
    const nodes = this.movableNodes();
    const on = !nodes.every((n) => n.transparent);
    this.patchSelection({ transparent: on });
  }
  toggleLock() {
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    const lock = !nodes.every((n) => n.locked);
    this.patchSelection({ locked: lock }, { includeLocked: true });
  }
  hideSelection() {
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    for (const n of nodes) n.hidden = true;
    this.selection.clear();
    this.sync();
    this.commit();
    this.emit('selection');
  }
  toggleGhostReveal() {
    if(this.editing || this.placing || this.tool!=='select') return;
    this.ghostReveal=!this.ghostReveal;this.sync();toast(this.ghostReveal?'Ghost reveal: click hidden shapes to restore; V to exit':'Ghost reveal off');
  }
  showAll() {
    if (!this.doc.nodes.some((n) => n.hidden)) return;
    for (const n of this.doc.nodes) n.hidden = false;
    this.sync();
    this.commit();
    this.emit('selection');
  }

  setParam(key, value, commit = true, ids = null) {
    const pool = ids ? ids.map((id) => this.node(id)).filter((n) => n && !n.locked) : this.movableNodes();
    // a design saved before a setting existed has no value for it yet
    const nodes = pool.filter((n) => n.type === 'shape' && (key in n.params || (KINDS[n.kind] && KINDS[n.kind].params.some((d) => d.key === key))));
    if (!nodes.length) return;
    for (const n of nodes) n.params = { ...n.params, [key]: value };
    this.sync();
    if (commit) this.commit();
    this.emit('transform');
  }

  rename(id, name) {
    const n = this.node(id);
    if (!n) return;
    if (n.type === 'group') {
      if (!name.trim()) return;
      n.groupNameAssigned = true;
    }
    if (n.name === name) return;
    n.name = name;
    this.commit();
  }

  movementAxes(nodes = this.movableNodes()) {
    const result = movementBasis(this.settings.movementAxes || 'intelligent', nodes.map(n => this.frameInv.clone().multiply(new THREE.Matrix4().fromArray(n.matrix)).toArray()));
    return { local: result.local, axes: result.axes.map(a => new THREE.Vector3(...a)) };
  }

  nudge(dx, dy, dz) {
    const step = this.snap > 0 ? this.snap : 1;
    this._nudgeKey = JSON.stringify(this.movableNodes().map(n => n.id).sort());
    try { const delta = displacement(this.movementAxes().axes.map(a=>a.toArray()), [dx*step,dy*step,dz*step]); this.transformSelection(T(...delta)); } finally { this._nudgeKey = null; }
  }

  dropToWorkplane() {
    const nodes = this.movableNodes();
    if (!nodes.length) return;
    const start = this.startMatrices(nodes);
    for (const n of nodes) {
      const b = this.bounds([n]);
      if (!b.isEmpty()) this.applyLocal([n], start, T(0, 0, -b.min.z));
    }
    this.sync();
    this.commit();
    this.emit('selection');
  }

  /** Turn a shape so the face with the given (world) normal sits on the workplane. `point` is a point on that face. */
  layFlat(node, normal, point) {
    if (!node || node.locked) return false;
    const down = new THREE.Vector3(0, 0, -1).transformDirection(this.frame);
    this.applyWorld([node], this.startMatrices([node]), about(point, layFlatRotation(normal, down)));
    const b = this.bounds([node]);
    if (!b.isEmpty()) this.applyLocal([node], this.startMatrices([node]), T(0, 0, -b.min.z));
    this.selection = new Set([node.id]);
    this.sync();
    this.commit();
    this.emit('selection');
    return true;
  }

  /** axis: 'x'|'y'|'z', mode: 'min'|'center'|'max'. preview = don't commit (returns restore fn). */
  align(axis, mode, preview = false) {
    const nodes = this.movableNodes();
    if (!nodes.length) return () => {};
    const anchor = this.alignAnchor && this.node(this.alignAnchor);
    const ref = this.bounds(anchor ? [anchor] : this.selectedNodes());
    const pos = (b) => (mode === 'min' ? b.min[axis] : mode === 'max' ? b.max[axis] : (b.min[axis] + b.max[axis]) / 2);
    const start = this.startMatrices(nodes);
    for (const n of nodes) {
      if (anchor && n.id === anchor.id) continue;
      const b = this.bounds([n]);
      if (b.isEmpty()) continue;
      const d = pos(ref) - pos(b);
      this.applyLocal([n], start, T(axis === 'x' ? d : 0, axis === 'y' ? d : 0, axis === 'z' ? d : 0));
    }
    if (preview) {
      return () => { for (const n of nodes) n.matrix = [...start.get(n.id)]; this.touch(nodes); };
    }
    this.sync();
    this.commit();
    this.emit('selection');
    return () => {};
  }

  /** Distribute movable objects along the active workplane axis, as one undo step. */
  distribute(axis, mode, gap = 0, anchor = 'first') {
    if (!['x', 'y', 'z'].includes(axis) || !['gaps', 'centres', 'fixed'].includes(mode)) return false;
    if (mode === 'fixed' && (!Number.isFinite(gap) || gap < 0)) return false;
    const items = this.movableNodes().map(n => {
      const b = this.bounds([n]);
      return { n, min: b.min[axis], max: b.max[axis] };
    }).filter(b => Number.isFinite(b.min) && Number.isFinite(b.max) && b.max >= b.min);
    items.sort((a,b) => (a.min+a.max)-(b.min+b.max));
    const count = items.length;
    if (count < (mode === 'fixed' ? 2 : 3)) return false;
    const first = items[0], last = items[count-1];
    const width = b => b.max-b.min;
    const centre = b => (b.min+b.max)/2;
    const spacing = mode === 'gaps' ? (last.max-first.min-items.reduce((sum,b)=>sum+width(b),0))/(count-1) : gap;
    let cursor = mode === 'fixed' && anchor === 'last' ? last.max-items.reduce((sum,b)=>sum+width(b),0)-gap*(count-1) : first.min;
    const moves = items.map((b,i) => {
      const d = mode === 'centres' ? centre(first)+(centre(last)-centre(first))*i/(count-1)-centre(b) : cursor-b.min;
      cursor += width(b)+spacing;
      return {n:b.n,d};
    });
    const start = this.startMatrices(items.map(b=>b.n));
    for (const {n,d} of moves) if (Math.abs(d)>1e-9) this.applyLocal([n],start,T(axis==='x'?d:0,axis==='y'?d:0,axis==='z'?d:0));
    if (moves.some(b=>Math.abs(b.d)>1e-9)) { this.sync(); this.commit(); this.emit('selection'); }
    return true;
  }

  mirror(axis) {
    const nodes = this.movableNodes();
    if (!nodes.length) return;
    const c = this.bounds(nodes).getCenter(new THREE.Vector3());
    this.transformSelection(about(c, S(axis === 'x' ? -1 : 1, axis === 'y' ? -1 : 1, axis === 'z' ? -1 : 1)), nodes);
  }

  rotateSelection(axis, degrees) {
    const nodes = this.movableNodes();
    if (!nodes.length || !degrees) return;
    const c = this.bounds(nodes).getCenter(new THREE.Vector3());
    const a = (degrees * Math.PI) / 180;
    const r = axis === 'x' ? new THREE.Matrix4().makeRotationX(a) : axis === 'y' ? new THREE.Matrix4().makeRotationY(a) : new THREE.Matrix4().makeRotationZ(a);
    this.transformSelection(about(c, r), nodes);
  }

  /** A shape's length, width and height (mm) along its own axes. */
  shapeSize(node) {
    const g = getGeometry(node);
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox, m = node.matrix;
    return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z].map((v, i) => v * Math.hypot(m[i * 4], m[i * 4 + 1], m[i * 4 + 2]));
  }

  /**
   * Set the selected shapes' length (0), width (1) or height (2) in mm along their own axes,
   * keeping them centred and on the same base. Radius and bevel stay the same size.
   */
  setShapeSize(axis, value, commit = true) {
    if (!(value > 0)) return;
    const nodes = this.movableNodes().filter((n) => n.type === 'shape');
    for (const n of nodes) {
      const cur = this.shapeSize(n)[axis];
      if (!(cur > 1e-9)) continue;
      const f = value / cur, m = n.matrix.slice();
      for (let k = 0; k < 3; k++) m[axis * 4 + k] *= f;
      n.matrix = m;
    }
    if (!nodes.length) return;
    this.sync();
    if (commit) this.commit();
    this.emit('transform');
  }

  /** Set the diameter (mm, across the corners) of the selected round shapes that are built at their real size. */
  setShapeDiameter(value, commit = true) {
    if (!(value > 0)) return;
    const nodes = this.movableNodes().filter((n) => isSized(n));
    for (const n of nodes) {
      const m = n.matrix.slice(), f = value / (20 * (Math.hypot(m[0], m[1], m[2]) || 1));
      for (let k = 0; k < 8; k++) if (k % 4 < 3) m[k] *= f;
      n.matrix = m;
    }
    if (!nodes.length) return;
    this.sync();
    if (commit) this.commit();
    this.emit('transform');
  }

  /** Set an absolute size along an axis (frame coordinates), anchored at the minimum side. */
  setSize(axis, value, uniform = false, centred = false) {
    const nodes = this.movableNodes();
    const b = this.bounds(nodes);
    if (b.isEmpty() || !(value > 0)) return;
    const size = b.max[axis] - b.min[axis];
    if (size < 1e-9) return;
    const f = value / size;
    const targets=this.scaleTargets(nodes);if(!targets)return;
    const s = (uniform || targets.linked) ? S(f, f, f) : S(axis === 'x' ? f : 1, axis === 'y' ? f : 1, axis === 'z' ? f : 1);
    const pivot = centred ? b.getCenter(new THREE.Vector3()) : new THREE.Vector3(b.min.x, b.min.y, b.min.z);
    this.scaleSelection(about(pivot, s), nodes, targets);
  }

  setPosition(axis, value) {
    const nodes = this.movableNodes();
    const b = this.bounds(nodes);
    if (b.isEmpty() || !isFinite(value)) return;
    const d = value - b.min[axis];
    this.transformSelection(T(axis === 'x' ? d : 0, axis === 'y' ? d : 0, axis === 'z' ? d : 0), nodes);
  }

  /** Linear or circular pattern of the selection. */
  pattern({ type, count, dx = 0, dy = 0, dz = 0, angle = 360 }) {
    const nodes = this.selectedNodes();
    if (!nodes.length || count < 2) return;
    const all = [...nodes.map((n) => n.id)];
    const center = type === 'circular' ? new THREE.Vector3(0, 0, 0) : null;
    for (let i = 1; i < count; i++) {
      let local;
      if (type === 'circular') {
        const full = Math.abs(angle) >= 360;
        const a = ((angle * Math.PI) / 180) * (i / (full ? count : count - 1));
        local = about(center, new THREE.Matrix4().makeRotationZ(a));
      } else {
        local = T(dx * i, dy * i, dz * i);
      }
      const world = this.frame.clone().multiply(local).multiply(this.frameInv);
      for (const n of nodes) {
        const c = cloneNode(n, true);
        c.locked = false;
        mat4(c.matrix).premultiply(world).toArray(c.matrix);
        this.doc.nodes.push(c);
        all.push(c.id);
      }
    }
    this.selection = new Set(all);
    this.sync();
    this.commit();
    this.emit('selection');
  }

  // ---------------------------------------------------------------- notes
  addNote(pos, text) {
    this.doc.notes.push({ id: uid('note'), pos: [pos.x, pos.y, pos.z], text });
    this.commit();
  }
  updateNote(id, text) {
    const n = this.doc.notes.find((x) => x.id === id);
    if (!n) return;
    n.text = text;
    this.commit();
  }
  removeNote(id) {
    this.doc.notes = this.doc.notes.filter((x) => x.id !== id);
    this.commit();
  }

  // ---------------------------------------------------------------- info
  measureNodes(nodes) {
    let volume = 0, area = 0, triangles = 0;
    for (const n of nodes) {
      if (n.hole) continue;
      const m = measure(getGeometry(n), mat4(n.matrix));
      volume += m.volume; area += m.area; triangles += m.triangles;
    }
    return { volume, area, triangles };
  }

  worldBounds(nodes = this.doc.nodes.filter((n) => !n.hidden)) { return this.bounds(nodes, true); }

  fitView() {
    const sel = this.selectedNodes();
    const box = this.worldBounds(sel.length ? sel : undefined);
    if (box.isEmpty()) this.viewport.home(); else this.viewport.fit(box);
  }
}
