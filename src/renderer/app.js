// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
import { extractOutline } from './craft/outline.mjs';
import { bakedWorldGeometry } from './core/geometry.js';
import {PlatePanel} from './ui/plate-panel.js';
import { toggleGeordie, geordieMessage, isGeordieShortcut } from './ui/geordie.mjs';
import { HistoryPanel } from './ui/history-panel.js';
import { multiLoftDialog } from './ui/multi-loft-panel.js';
import { appendTransferred } from './core/project-transfer.js';
import {RimPanel} from './ui/rim-panel.js';
import {FillPanel} from './ui/fill-panel.js';
import { SilhouettePanel } from './ui/silhouette-panel.js';
import { ConformPanel } from './ui/conform-panel.js';
// Modified for Tekton v1.73: isolated Craft workspace.
// Application shell: layout, toolbars, keyboard shortcuts, auto-save and file handling.
import * as THREE from 'three';
import { FaceAlignPanel } from './ui/face-align-panel.js';
import { FilletPanel } from './ui/fillet-panel.js';
import { initSolid } from './core/solid.js';
import { h, clear, button, icon, toast, popupMenu, promptDialog, confirmDialog, effectiveTheme, modal } from './ui/dom.js';
import { platform, isDesktop } from './platform.js';
import { Viewport, HOME_VIEW } from './view/viewport.js';
import { ContactIndicator } from './view/contact-indicator.js';
import { ReferenceImages } from './view/reference-images.js';
import { ViewCube } from './view/viewcube.js';
import { Gizmo, formatLength } from './view/gizmo.js';
import { buildVoxels, disposeVoxels } from './view/voxels.js';
import { Editor } from './editor.js';
import { Inspector } from './ui/inspector.js';
import { ShapesPanel } from './ui/shapespanel.js';
import { TexturePanel } from './ui/texture-panel.js';
import { CustomPanel } from './ui/custom-panel.js';
import { MeshPanel, formDialog } from './ui/meshpanel.js';
import { MeshMode } from './view/sculpt.js';
import { Dashboard } from './ui/dashboard.js';
import { scribbleDialog } from './ui/scribble.js';
import { sketchDialog } from './ui/sketch.js';
import { reliefDialog } from './ui/relief.js';
import { SectionView } from './ui/section.js';
import { ExplodeView } from './ui/explode.js';
import { Coach, lessonsDialog } from './ui/lessons.js';
import { layFlatTool, splitDialog, deformDialog, wrapDialog, sweepDialog, arrangeDialog, turntableDialog } from './ui/printtools.js';
import { commandPalette } from './ui/palette.js';
import { versionsDialog, saveVersion, deleteVersions, AUTO_EVERY_MS } from './ui/versions.js';
import { settingsDialog, gridDialog, exportDialog, slicerDialog, shortcutsDialog, welcomeDialog, updateDialog, statsDialog, distributeDialog, patternDialog, noteDialog, aboutDialog, saveChangesDialog } from './ui/dialogs.js';
import { newDoc, serializeDoc, deserializeDoc, uid, walk, countShapes, History } from './core/doc.js';
import { initFonts, ensureFont } from './core/fonts.js';
import { kindName } from './core/shapes.js';
import { importFiles, exportModel, exportParts, IMPORT_FILTERS, extrusionNode, dataUrlToBytes } from './core/io.js';
import { exportDrawing } from './core/drawing.js';
import { LaserWorkspace } from './laser/workspace.js';
import { CncWorkspace } from './cnc/workspace.js';
import { ScriptWorkspace } from './script/workspace.js';
import { CraftWorkspace } from './craft/workspace.js';
import { VisualCncWorkspace } from './cnc/visual.js';

const SNAPS = [0, 0.1, 0.25, 0.5, 1, 2, 5];
// DabbleCAD's own mark: a "D" with a splash dot.
const LOGO_SVG = '<svg viewBox="0 0 32 32" width="30" height="30"><rect x="1.500" y="1.500" width="29" height="29" rx="7.500" fill="#4f5bd5"/><path d="M9.500 8h5.500a8 8 0 0 1 0 16H9.500z M13.500 12v8H15a4 4 0 0 0 0-8z" fill="#fff" fill-rule="evenodd"/><circle cx="24" cy="23" r="2.600" fill="#ff9f43"/></svg>';

export class App {
  async init() {
    this.settings = await platform.getSettings();
    document.documentElement.dataset.theme = effectiveTheme(this.settings.theme);
    // with 'system', follow the desktop when it switches between light and dark
    if (typeof matchMedia === 'function') {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (this.settings.theme === 'system' && this.viewport) this._applyTheme(); });
    }
    await initFonts();
    await initSolid();
    this.designId = null;
    // the designs that are open, one tab each: { id, name, stash }. Only one is in the view; the
    // others wait in `stash` just as they were left (shapes, undo steps, camera, unsaved changes).
    this.tabs = [];
    this.dirty = false;
    this.saveTimer = null;
    this.viewMode = 'design';
    this.used = {}; // which tools have been used this session (the lessons watch this)
    this._build();
    await this.shapes.fontsReady;
    this._wire();
    await this._openInitial();
    const boot = document.getElementById('boot');
    if (boot) boot.remove();
    setTimeout(() => this._checkForUpdate(), 4000);
    if (this.settings.welcomeSeen !== true && !this.settings.smoke) welcomeDialog(this);
    if (this.settings.gpuAutoDisabled) toast('GPU acceleration was turned off after a graphics crash. You can re-enable it in Settings.', 'warn', 7000);
  }

  toast(msg, kind, ms) { toast(msg, kind, ms); }
  prompt(title, label, value) { return promptDialog(title, label, value); }

  logoMark() {
    return h('span', { class: 'logo-mark', html: LOGO_SVG });
  }

  // ---------------------------------------------------------------- layout
  _build() {
    const root = document.getElementById('app');
    const tb = (id, ic, title, onClick, label) => { const b = button({ icon: ic, title, onClick, label }); this.btn[id] = b; return b; };
    this.btn = {};

    this.nameInput = h('input', { class: 'design-name', type: 'text', spellcheck: false, title: 'Design name: click or right-click to rename' });
    // a right-click starts a rename: the whole name is selected, ready to type over, and the
    // Cut / Copy / Paste menu opens. A right-click while already editing leaves the selection alone.
    this.nameInput.addEventListener('contextmenu', () => {
      if (document.activeElement === this.nameInput && this._nameMenuArmed) return;
      this._nameMenuArmed = true;
      this.nameInput.focus(); this.nameInput.select();
    });
    this.nameInput.addEventListener('blur', () => { this._nameMenuArmed = false; });
    // the selection has to be there before the button comes up, or the menu opens with Cut and Copy greyed out
    this.nameInput.addEventListener('mousedown', (e) => {
      if (e.button !== 2 || document.activeElement === this.nameInput) return;
      e.preventDefault();
      this._nameMenuArmed = true;
      this.nameInput.focus(); this.nameInput.select();
    });
    this.nameInput.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') this.nameInput.blur(); });
    this.nameInput.addEventListener('change', () => {
      const name = this.nameInput.value.trim() || 'Untitled design';
      this.editor.doc.name = name;
      this.nameInput.value = name;
      this._markDirty();
      this._title();
    });
    this.saveState = h('span', { class: 'save-state' });
    this.tabBar = h('div', { class: 'design-tabs single', role: 'tablist', 'aria-label': 'Open designs' });
    this.modeSeg = h('div', { class: 'segmented', title: 'View mode' });
    for (const [id, label, ic, tip] of [['design', '3D Design', 'cube', 'Edit your design'], ['blocks', 'Blocks', 'blocks', 'See the design as blocks'], ['bricks', 'Bricks', 'bricks', 'See the design as building bricks']]) {
      const b = button({ label, icon: ic, title: tip, size: 16, onClick: () => this.setViewMode(id) });
      b.dataset.mode = id;
      if (id === 'design') b.classList.add('active');
      this.modeSeg.append(b);
    }
    this.themeBtn = button({ icon: 'sun', title: 'Switch between dark and light mode', onClick: () => this.setTheme(effectiveTheme(this.settings.theme) === 'light' ? 'dark' : 'light') });
    this.themeBtn.classList.add('craft-theme-toggle');
    const logo = h('button', { class: 'logo', type: 'button', title: 'Your designs' }, this.logoMark(), h('span', { class: 'logo-name' }, 'Tekton'));
    logo.addEventListener('click', () => this.dashboard.show());
    const topbar = h('div', { class: 'topbar', role: 'toolbar', 'aria-label': 'Design and file tools' }, logo, h('span', { class: 'sep' }), this.nameInput, this.saveState,
      button({ icon: 'history', title: 'Version history: go back to an earlier copy of this design', cls: 'btn-history', onClick: () => versionsDialog(this) }), h('span', { class: 'spacer' }),
      button({ icon: 'search', label: 'Search', title: 'Find any command, shape or design (Ctrl+K)', cls: 'btn-search', onClick: () => commandPalette(this) }), h('span', { class: 'sep' }),
      this.modeSeg, h('span', { class: 'sep' }),
      button({ label: 'Import', icon: 'import', title: 'Import STL, OBJ, GLB, 3MF, SVG, images (Ctrl+O opens a design file)', onClick: () => this.importDialog() }),
      button({ label: 'Export', icon: 'export', title: 'Download for 3D printing or sharing (Ctrl+E)', onClick: () => exportDialog(this) }),
      isDesktop ? button({ label: 'Slicer', icon: 'export', title: 'Send to Anycubic Slicer Next', onClick: () => slicerDialog(this) }) : null,
      h('span', { class: 'sep' }), this.themeBtn,
      button({ icon: 'help', title: 'Help: shortcuts and getting started (?)', onClick: () => shortcutsDialog(this) }),
      button({ icon: 'info', title: 'About Tekton', onClick: () => aboutDialog(this) }),
      button({ icon: 'settings', title: 'Settings', onClick: () => settingsDialog(this) }),
      h('span', { class: 'craft-session-note' }, 'Craft settings are session-only — export cutting files before closing.'));

    // top-level workspaces sit directly beneath the DabbleCAD brand
    this.wsTabs = {};
    const wsTab = (id, label, ic, tip) => { const b = button({ label, icon: ic, title: tip, size: 17, cls: 'ws-tab', onClick: () => this.setViewMode(id === '3d' ? this.last3d || 'design' : id) }); b.dataset.mode = id === '3d' ? 'workspace-3d' : id; this.wsTabs[id] = b; return b; };
    const workspaceBar = h('div', { class: 'workspace-bar', role: 'tablist', 'aria-label': 'Workspace' }, wsTab('3d', '3D Design', 'cube', '3D design workspace'), wsTab('laser', 'Laser', 'laser', 'Laser workspace: draw, set up cuts and engraves, and run your laser'),
      wsTab('cnc', 'CNC', 'cncMachine', 'CNC workspace: draw, choose what to cut, preview it in 3D and run your CNC router'),
      wsTab('vcnc', 'Visual CNC', 'cncPocket', 'Visual CNC: give each shape a depth and watch the carved result beside the drawing as you work'),
      wsTab('script', 'Script', null, 'Tekton Script workspace'),
      wsTab('craft', 'Craft', null, 'Craft workspace: cardstock boxes and cutting templates'),
      this.tabBar); // the open designs, one tab each, at the far end of the same row
    this.wsTabs['3d'].classList.add('active');
    const toolbar = h('div', { class: 'toolbar', role: 'toolbar', 'aria-label': 'Editing tools' },
      tb('outliner', 'list', 'Objects list', () => this.toggleOutliner()), h('span', { class: 'sep' }),
      tb('copy', 'copy', 'Copy (Ctrl+C)', () => this.editor.copy()),
      tb('paste', 'paste', 'Paste (Ctrl+V)', () => this.editor.paste()),
      tb('duplicate', 'duplicate', 'Duplicate and repeat (Ctrl+D)', () => this.editor.duplicate()),
      tb('delete', 'trash', 'Delete (Del)', () => this.editor.deleteSelection()),
      h('span', { class: 'sep' }),
      tb('undo', 'undo', 'Undo (Ctrl+Z)', () => this.editor.undo()),
      tb('redo', 'redo', 'Redo (Ctrl+Y)', () => this.editor.redo()),
      tb('operationHistory', 'history', 'Operation history', () => (this.operationHistory ||= new HistoryPanel(this)).toggle()),
      tb('linkedScale', 'linkedScale', 'Linked scaling: resize pin-linked assemblies proportionally', () => {
        if(this.editor.disabled||this.editor.busy||this.gizmo.dragging)return;
        this.editor.history.endMovement();this.patchSettings({linkedScaling:!this.settings.linkedScaling});this._updateLinkedScale();
      }),
      tb('contactDetection', 'intersect', 'Contact detection: show touching and overlapping objects', () => {
        this.patchSettings({contactDetection:this.settings.contactDetection===false});
      }),
      this.axisButtons = h('div', { class: 'axis-mode-buttons', style: 'display:flex;gap:2px' }, ...['world','local','intelligent'].map(mode => button({label:mode[0].toUpperCase()+mode.slice(1), title:'Movement axes: '+mode, onClick:()=>{this.editor.history.endMovement();this.patchSettings({movementAxes:mode});this._updateAxisButtons();this.gizmo.refresh();}}))),
      h('span', { class: 'spacer' }),
      tb('section', 'section', 'Section view: cut the design open to look inside (X)', () => this.section.toggle()),
      tb('measure', 'ruler', 'Measure the distance between two points (U)', () => this.measureTool()),
      tb('more', 'tools', 'More tools: lay flat, split, bend, wrap, sweep, exploded view, arrange, animation', () => this.moreTools(this.btn.more), 'More tools'),
      tb('stats', 'stats', 'Size, volume and weight', () => statsDialog(this)),
      tb('multiLoft', 'multiLoft', 'Create or edit a Multi-Profile Loft', () => multiLoftDialog(this)),
      tb('pattern', 'pattern', 'Pattern: repeat the selection in rows or a circle', () => patternDialog(this)),
      tb('drop', 'drop', 'Drop to workplane (D)', () => this.editor.dropToWorkplane()),
      h('span', { class: 'sep' }),
      tb('showall', 'bulb', 'Show all hidden shapes (Ctrl+Shift+H)', () => this.editor.showAll()),
      h('span', { class: 'sep' }),
      tb('group', 'group', 'Group: union the selection, holes cut (Ctrl+G)', () => this.editor.group('union'), 'Group'),
      tb('intersect', 'intersect', 'Intersect: keep only the overlap (Ctrl+I)', () => this.editor.group('intersect'), 'Intersect'),
      tb('bundle', 'bundle', 'Bundle: move together but stay separate (Ctrl+B)', () => this.editor.group('bundle'), 'Bundle'),
      tb('meld', 'meld', 'Meld: create a finished mesh copy', () => this.editor.meld(), 'Meld'),
      tb('ungroup', 'ungroup', 'Ungroup: split the selected group back into its shapes (Ctrl+Shift+G)', () => this.editor.ungroup(), 'Ungroup'),
      h('span', { class: 'sep' }),
      tb('align', 'align', 'Align (L)', () => this.editor.setTool('align'), 'Align'),
      tb('distribute', 'distribute', 'Distribute selected objects', () => distributeDialog(this), 'Distribute'),
      tb('mirror', 'mirror', 'Mirror (M)', () => this.editor.setTool('mirror'), 'Mirror'),
      tb('cruise', 'cruise', 'Cruise: drag shapes onto other shapes (C)', () => this.editor.toggleCruise(), 'Cruise'));

    this.outliner = h('div', { class: 'outliner' });
    this.viewEl = h('div', { class: 'viewport' });
    this.side = h('div', { class: 'side' });
    this.laserRoot = h('div', { class: 'laser-root' });
    this.cncRoot = h('div', { class: 'laser-root cnc-root' });
    this.vcncRoot = h('div', { class: 'laser-root vcnc-root' });
    this.scriptRoot = h('div', { class: 'script-root' });
    this.craftRoot = h('div', { class: 'craft-root' });
    // on a narrow screen the side panel slides in over the view; this button opens and closes it
    this.sideToggle = button({ icon: 'cube', title: 'Shapes and tools', cls: 'side-toggle', onClick: () => root.classList.toggle('side-open') });
    root.append(topbar, workspaceBar, toolbar, h('div', { class: 'main' }, this.outliner, this.viewEl, this.side, this.sideToggle), this.laserRoot, this.cncRoot, this.vcncRoot, this.scriptRoot, this.craftRoot);

    this.viewport = new Viewport(this.viewEl, this.settings);
    this.editor = new Editor(this.viewport, this.settings);
    this.gizmo = new Gizmo(this.editor, this.viewport);
    this._updateAxisButtons();
    this._updateLinkedScale();
    this.viewcube = new ViewCube(this.viewport);

    // view navigation column
    this.projBtn = button({ icon: 'persp', title: 'Switch between perspective and orthographic view (O)', onClick: () => this.toggleProjection() });
    this.viewEl.append(h('div', { class: 'viewnav' }, this.viewcube.el, h('div', { class: 'navcol' },
      button({ icon: 'home', title: 'Home view (Home)', onClick: () => this.viewport.home() }),
      button({ icon: 'fit', title: 'Fit all in view (F)', onClick: () => this.fit() }),
      button({ icon: 'plus', title: 'Zoom in (+)', onClick: () => this.viewport.zoomBy(0.75) }),
      button({ icon: 'minus', title: 'Zoom out (−)', onClick: () => this.viewport.zoomBy(1 / 0.75) }),
      this.projBtn)));

    this.inspectorEl = h('div', { class: 'inspector' });
    this.banner = h('div', { class: 'mode-banner' });
    this.status = h('div', { class: 'statusbar' });
    this.snapSel = h('select', { class: 'select', title: 'Snap Grid' });
    this.snapSel.addEventListener('change', () => { this.editor.doc.workplane.snap = parseFloat(this.snapSel.value); this._markDirty(); this.snapSel.blur(); });
    this.gridToggle = button({ label: 'Grid: On', cls: 'btn-outline', onClick: () => {
      this.editor.setWorkplane({ gridVisible: this.editor.doc.workplane.gridVisible === false });
      this.refreshGridBar();
    } });
    this.gridbar = h('div', { class: 'gridbar' },
      this.gridToggle,
      button({ label: 'Edit Grid', cls: 'btn-outline', title: 'Workplane size and units', onClick: () => gridDialog(this) }),
      h('label', {}, 'Snap Grid'), this.snapSel);
    this.voxelDetail = h('input', { type: 'range', min: 12, max: 128, step: 1, value: 56, title: 'Detail' });
    this.voxelDetail.addEventListener('change', () => this._rebuildVoxels());
    this.voxelInfo = h('span', {});
    this.voxelBar = h('div', { class: 'voxel-bar' }, h('span', {}, 'Detail'), this.voxelDetail, this.voxelInfo,
      button({ label: 'Back to 3D design', cls: 'btn-primary', onClick: () => this.setViewMode('design') }));
    this.viewEl.append(this.inspectorEl, this.banner, this.status, this.gridbar, this.voxelBar, h('div', { class: 'busy-pill' }, geordieMessage('Working…')));
    this.contactIndicator = new ContactIndicator(this);
    this._updateContactButton();

    this.inspector = new Inspector(this.editor, this.inspectorEl, this);
    // the side panel has shape, mesh and custom tool tabs
    this.sideTabs = {};
    this.sidePanes = { shapes: h('div', { class: 'side-pane' }), mesh: h('div', { class: 'side-pane mesh-pane' }), custom: h('div', { class: 'side-pane custom-pane' }) };
    const sideTab = (id, label, ic, tip) => { const b = button({ label, icon: ic, title: tip, size: 16, cls: 'side-tab', onClick: () => this.showSideTab(id) }); this.sideTabs[id] = b; return b; };
    this.side.append(h('div', { class: 'side-tabs', role: 'tablist', 'aria-label': 'Side panel' }, sideTab('shapes', 'Shapes', 'cube', 'Shape library'), sideTab('mesh', 'Mesh tools', 'mesh', 'Sculpt, repair, cut, hollow and analyse meshes'), sideTab('custom', 'Custom', 'tools', 'Specialist modelling tools')), this.sidePanes.shapes, this.sidePanes.mesh, this.sidePanes.custom);
    const customButtons = [
      tb('referenceImages', 'referenceImage', 'Import and calibrate non-printing reference images', () => this.referenceImages.togglePanel(), 'Reference Images'),
      tb('texture', 'pattern', 'Add a raised or recessed printable surface texture', () => {if(this.editor.disabled||this.editor.busy||this.meshMode.active)return;if(this.section.on)this.section.set(false);if(this.meshPanel.sliceOn)this.meshPanel.setSlice(false);if(this.explode.on)this.explode.set(false);this.editor.beginTexture();}, 'Texture'),
      tb('irisSpools', 'tools', 'Import the full Iris colour library and four current spools into the colour picker', () => this.importIrisSpools(), 'Iris Spools'),
      tb('lassoSplit', 'cut', 'Draw a contour on a solid and split along a shared internal surface', () => {if(this.editor.disabled||this.editor.busy||this.meshMode.active)return;if(this.section.on)this.section.set(false);if(this.meshPanel.sliceOn)this.meshPanel.setSlice(false);if(this.explode.on)this.explode.set(false);this.editor.beginLassoSplit();}, 'Lasso Split'),
      tb('plate', 'plate', 'Extract a solid plate from a selected surface', () => this.editor.beginPlate(), 'Plate'),
      tb('rim', 'rim', 'Create a locating rim at a clicked inside or outside wall height', () => this.editor.beginRim(), 'Create Rim'),
      tb('fill', 'fill', 'Create a separate solid insert or fill an outline completely', () => {if(this.editor.disabled||this.editor.busy||this.meshMode.active)return;if(this.section.on)this.section.set(false);if(this.meshPanel.sliceOn)this.meshPanel.setSlice(false);if(this.explode.on)this.explode.set(false);this.editor.beginFill();}, 'Fill'),
      tb('silhouette', 'silhouette', 'Create a 2 mm backing from flat artwork', () => this.editor.silhouette(), 'Silhouette'),
      tb('conform', 'mesh', 'Conform artwork to a surface', () => this.editor.beginConform(), 'Conform to Surface'),
      tb('faceAlign', 'faceAlignCentre', 'Align selected object to a face', () => this.editor.beginFaceAlign(), 'Align to Face'),
      tb('pins', 'pins', 'Create, transfer, identify or preview locating pin assemblies', () => this.showPinsMenu(), 'Pins'),
      tb('snapPoint', 'snapPoint', 'Snap to point', () => this.editor.tool === 'snapPoint' ? this.editor.setTool('select') : this.editor.beginSnapPoint(), 'Snap to Point'),
      tb('fillet', 'fillet', 'Select edges for fillet', () => this.editor.beginFilletPick(), 'Fillet'),
      tb('bend', 'bend', 'Bend selected shape', () => deformDialog(this, 'bend'), 'Bend'),
      tb('faceThickness', 'ruler', 'Measure local material thickness perpendicular to a face', () => {if(this.editor.disabled||this.editor.busy||this.meshMode.active)return; if(this.section.on)this.section.set(false);if(this.meshPanel.sliceOn)this.meshPanel.setSlice(false);if(this.explode.on)this.explode.set(false);this.editor.beginFaceThickness();}, 'Face Thickness')
    ];
    const customEntries=Object.entries(this.btn).filter(([,b])=>customButtons.includes(b)).map(([id,button])=>({id,button}));
    this.customToolIds=customEntries.map(e=>e.id);
    this.customPanel=new CustomPanel(this.sidePanes.custom,customEntries);
    this.meshMode = new MeshMode(this);
    this.referenceImages = new ReferenceImages(this);
    this.shapes = new ShapesPanel(this.editor, this.sidePanes.shapes, this);
    this.meshPanel = new MeshPanel(this, this.sidePanes.mesh);
    this.showSideTab('shapes');
    this.section = new SectionView(this);
    this.explode = new ExplodeView(this);
    this.coach = new Coach(this);
    this.dashboard = new Dashboard(this);
    this.laser = new LaserWorkspace(this, this.laserRoot);
    this.cnc = new CncWorkspace(this, this.cncRoot);
    this.vcnc = new VisualCncWorkspace(this, this.vcncRoot);
    this.script = new ScriptWorkspace(this, this.scriptRoot);
    this.craft = new CraftWorkspace(this.craftRoot, effectiveTheme(this.settings.theme), opts => platform.saveDialog(opts));
    this._syncThemeButton();
    this._syncProjection();
  }

  showSideTab(id) {
    for (const [key, pane] of Object.entries(this.sidePanes)) { pane.classList.toggle('open', key === id); this.sideTabs[key].classList.toggle('active', key === id); }
    if (id === 'mesh') this.meshPanel.render();
  }

  /** Leave sculpt / face-selection mode, keeping the changes or not. */
  async exitMeshMode(accept) {
    const mode = this.meshMode;
    if (!mode.active) return;
    if (!accept && mode.dirty && !(await confirmDialog('Discard mesh changes?', 'Everything done since this shape was opened for editing will be lost.', 'Discard', true))) return;
    mode.exit(accept);
    this._updateBanner();
    this._updateButtons();
  }

  // ---------------------------------------------------------------- wiring
  _wire() {
    const ed = this.editor;
    ed.on('doc', (info) => {
      if ((!info || !info.loaded) && !ed.editing) this._markDirty();
      this._renderOutliner();
      this._updateButtons();
      if (this._isVoxel()) this._rebuildVoxels();
    });
    ed.on('selection', () => { this._updateButtons(); this._renderOutliner(); this._updateStatus(); if (ed.tool === 'align') this._updateBanner(); });
    ed.on('transform', () => {this._updateStatus();this._updateAxisButtons();});
    ed.on('selection', () => this._updateAxisButtons());
    ed.on('conform-preview', () => this.conformPanel?.refresh());
    ed.on('history', () => this._updateButtons());
    ed.on('tool', () => { this._updateButtons(); this._updateBanner(); if (ed.tool !== 'select') document.getElementById('app').classList.remove('side-open'); });
    ed.on('editing', () => { this._updateBanner(); this._updateButtons(); });
    ed.on('busy', (on) => this.viewEl.classList.toggle('busy', on));
    ed.on('contextmenu', (e) => this._contextMenu(e));
    ed.on('note-new', async (pos) => { const text = await noteDialog('', true); if (text) ed.addNote(pos, text); });
    ed.on('note-edit', async (note) => {
      const text = await noteDialog(note.text, false);
      if (text === '') ed.removeNote(note.id); else if (text) ed.updateNote(note.id, text);
    });
    ed.on('dblclick', (node) => {
      if (node.type === 'shape' && node.kind === 'text') { this.inspector.open.params = true; this.inspector.render(); this.inspector.focusText(); }
      else if (node.type === 'shape' && node.kind === 'extrusion' && node.params.sketch) this.openSketch(node);
      else if (node.type === 'shape' && node.kind === 'extrusion' && node.params.image) this.openScribble(node);
      else if (node.type === 'group') ed.enterGroup(node);
    });
    document.addEventListener('keydown', (e) => this._key(e));
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'd' || !e.target.matches?.('input.gz-input, input.ax-x, input.ax-y, input.ax-z') || document.querySelector('.modal-backdrop') || this._isFlat() || this._isVoxel() || this.meshMode.active) return;
      e.preventDefault(); e.stopPropagation();
      const field = e.target;
      field.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true}));
      field.blur();
      this.editor.duplicate();
    }, true);
    window.addEventListener('dragover', (e) => e.preventDefault());
    // Capture script drops before workspace-specific import handlers.
    window.addEventListener('drop', async (e) => {
      if (this.viewMode === 'craft') return;
      const dropped=Array.from(e.dataTransfer?.files || []);
      if(!dropped.some(f=>/\.tks$/i.test(f.name)) && !(this.viewMode==='script' && dropped.length && dropped.every(f=>/\.txt$/i.test(f.name))))return;
      e.preventDefault();e.stopImmediatePropagation();
      await this.script.openFiles(dropped);
    }, true);
    window.addEventListener('drop', async (e) => {
      e.preventDefault();
      if (this.viewMode === 'craft') return; // never import into a hidden project
      const files = [];
      for (const f of e.dataTransfer.files) files.push({ name: f.name, data: await f.arrayBuffer() });
      if (!files.length) return;
      // in the laser workspace the drop belongs to the laser canvas, not the hidden 3D design
      if (this.viewMode === 'laser') this.laser.importData(files);
      else if (this.viewMode === 'cnc') this.cnc.importData(files);
      else if (this.viewMode === 'vcnc') this.vcnc.importData(files);
      else if (this.viewMode !== 'script') this.importData(files);
    });
    window.addEventListener('blur', () => this.flushSave());
    platform.onBeforeClose(async (unloadEvent) => {
      if (unloadEvent) {
        // browser tab: only synchronous work is possible, so let the browser ask instead of our dialog
        const waiting = this.dirty || this.tabs.some((t) => t.stash && t.stash.dirty);
        if (waiting && this.settings.autosave === false) { unloadEvent.preventDefault(); unloadEvent.returnValue = ''; }
        else this.flushSave();
        return;
      }
      let ok = false;
      try { ok = await this.confirmLeaveAll(() => platform.closeHold()); } catch (err) { console.error(err); }
      if (ok) platform.closeReady(); else platform.closeCancel();
    });
    platform.onOpenFile((file) => this._openExternal(file));
  }

  async _openInitial() {
    // the designs that were open last time come back as tabs; each is read when it is first shown
    const list = await platform.listDesigns();
    const last = this.settings.openTabs && Array.isArray(this.settings.openTabs.ids) ? this.settings.openTabs : { ids: [] };
    for (const id of last.ids) {
      const meta = list.find((m) => m.id === id);
      if (meta && !this._tab(id)) this.tabs.push({ id, name: meta.name || 'Untitled design', stash: null });
    }
    const pending = await platform.pendingFile();
    if (pending && (await this._openExternal(pending))) return;
    for (const id of [last.active, ...this.tabs.map((t) => t.id), list.length ? list[0].id : null]) {
      if (id && (this._tab(id) || list.some((m) => m.id === id)) && (await this.openDesign(id))) return;
    }
    await this.newDesign();
  }

  // ---------------------------------------------------------------- design tabs
  _tab(id = this.designId) { return this.tabs.find((t) => t.id === id) || null; }

  _sendToCraft() {
    let g;
    try {
      const nodes=this.editor.selectedNodes();
      if(nodes.length!==1||nodes[0].hole)throw Error('Select one solid shape.');
      g=bakedWorldGeometry(nodes[0],false);
      const p=g.attributes.position, vertices=[];
      for(let i=0;i<p.count;i++)vertices.push([p.getX(i),p.getY(i),p.getZ(i)]);
      const data=extractOutline(vertices);
      this.setViewMode('craft');this.craft.sendOutline(data);
    } catch(e){toast('Send to Craft: '+e.message,'error',5000);} finally{g?.dispose();}
  }
  async _sendToProject(id) {
    return this._tabAction(async () => {
      const nodes = this.editor.selectedNodes();
      if (!nodes.length || id === this.designId || this.editor.editing) return false;
      try {
        let tab = id ? this._tab(id) : null;
        if (id && !tab) throw new Error('The destination tab is no longer open');
        let stash = tab?.stash;
        if (!stash) {
          let doc, saved = null;
          if (id) {
            const json = await platform.loadDesign(id);
            if (!json) throw new Error('The destination design could not be loaded');
            doc = deserializeDoc(json);
            saved = { id, json, meta: null };
          } else {
            const name = await promptDialog('Send to new project', 'Project name', 'New assembly');
            if (name === null) return false;
            doc = newDoc(name.trim() || 'New assembly');
            doc.workplane.snap = this.settings.snap ?? 1;
            doc.workplane.units = this.settings.units || 'mm';
            id = uid('d');
          }
          stash = { doc, saved, history: doc.operationHistory||null, dirty: false, versionAt: { id, t: Date.now() }, thumb: '',
            view: { target: new THREE.Vector3(), radius: Math.max(doc.workplane.width, doc.workplane.length) * 1.65, ...HOME_VIEW } };
        }
        delete stash.doc.operationHistory;
        const copies = appendTransferred(stash, nodes);
        if (!tab) { tab = { id, name: stash.doc.name, stash }; this.tabs.push(tab); }
        else tab.stash = stash;
        this._renderTabs();
        toast(`Sent ${copies.length} component(s) to ${tab.name}`);
        return true;
      } catch (err) {
        toast('Send failed: ' + (err.message || err), 'error', 5000);
        return false;
      }
    });
  }

  /** One thing at a time: a second click while a design is still opening is ignored. */
  async _tabAction(fn) {
    if (this._tabBusy) return false;
    this._tabBusy = true;
    try { return await fn(); } finally { this._tabBusy = false; }
  }

  _renderTabs() {
    const bar = clear(this.tabBar), manual = this.settings.autosave === false;
    bar.append(button({label:'Home', icon:'folder', cls:'btn-ghost design-tab-home', onClick: () => this.dashboard.show()}));
    for (const t of this.tabs) {
      const active = t.id === this.designId;
      if (active) t.name = this.editor.doc.name;
      const name = t.name || 'Untitled design';
      const dirty = manual && (active ? this.dirty : !!(t.stash && t.stash.dirty));
      const close = h('button', { class: 'design-tab-close', type: 'button', title: 'Close this tab (the design stays in Your designs)', 'aria-label': 'Close ' + name }, icon('close', 13));
      close.addEventListener('click', (e) => { e.stopPropagation(); this._tabAction(() => this.closeTab(t.id)); });
      const el = h('div', { class: 'design-tab' + (active ? ' active' : '') + (dirty ? ' dirty' : ''), role: 'tab', tabindex: '0', 'aria-selected': active ? 'true' : 'false', title: name + (dirty ? ' (unsaved changes)' : '') },
        h('span', { class: 'design-tab-name' }, name), close);
      el.dataset.id = t.id;
      const show = () => this._tabAction(() => this.openDesign(t.id));
      el.addEventListener('click', show);
      el.addEventListener('keydown', (e) => { if (e.target === el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); show(); } });
      el.addEventListener('auxclick', (e) => { if (e.button === 1) { e.preventDefault(); this._tabAction(() => this.closeTab(t.id)); } });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        popupMenu([
          { label: 'Close', icon: 'close', shortcut: 'Ctrl+W', onClick: () => this._tabAction(() => this.closeTab(t.id)) },
          { label: 'Close the other tabs', disabled: this.tabs.length < 2, onClick: () => this._tabAction(() => this.closeOtherTabs(t.id)) },
          'sep',
          { label: 'New design in a new tab', icon: 'plus', shortcut: 'Ctrl+N', onClick: () => this._tabAction(() => this.newDesign()) },
          { label: 'Your designs…', icon: 'folder', onClick: () => this.dashboard.show() },
        ], { x: e.clientX, y: e.clientY });
      });
      bar.append(el);
    }
    bar.append(button({ icon: 'plus', title: 'New design in a new tab (Ctrl+N). Copy in one design and paste in another.', cls: 'btn-ghost design-tab-new', onClick: () => this._tabAction(() => this.newDesign()) }));
    bar.classList.remove('single');
    const active = bar.querySelector('.design-tab.active');
    if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // remembered for the next start
    const open = { ids: this.tabs.map((t) => t.id), active: this.designId };
    const key = JSON.stringify(open);
    if (key !== this._tabsKey) { this._tabsKey = key; this.settings.openTabs = open; platform.setSettings({ openTabs: open }); }
  }

  /**
   * Put the open design aside before another one takes the view. It stays open in its tab with
   * its undo steps, camera and (with auto-save off) its unsaved changes.
   */
  async _leaveTab(keepUntouched = false) {
    const tab = this._tab();
    if (!tab) return;
    if (this.meshMode.active) { this.meshMode.exit(true); this._updateBanner(); } // keep unfinished mesh edits rather than lose them
    if (this.editor.editing) { try { await this.editor.exitGroup(true); } catch (err) { console.error(err); } }
    // a new design nobody touched gives its tab to the design that is opened next; when the
    // next one is already open in a tab of its own, the empty one waits like any other
    if (!keepUntouched && !this.dirty && !this._saved) return;
    if (this.settings.autosave !== false) await this.flushSave();
    else if(this._savingDesign)await this._savingDesign;
    clearTimeout(this.saveTimer);
    const doc = this.editor.doc, vp = this.viewport;
    doc.laser = this.laser.getDoc();
    doc.cnc = this.cnc.getDoc();
    doc.vcnc = this.vcnc.getDoc();
    let thumb = '';
    if (this.dirty) { try { thumb = vp.projectSnapshot(doc.nodes, 480, 360); } catch (err) { console.warn(err); } }
    tab.name = doc.name;
    tab.stash = { doc, history: this.editor.history, dirty: this.dirty, saved: this._saved, versionAt: this._versionAt, thumb, view: { target: vp.target.clone(), radius: vp.radius, theta: vp.theta, phi: vp.phi } };
    this.editor.history = new History(); // the steps stay with the design that was put aside
    this.dirty = false;
  }

  /** Bring a design that was put aside back into the view, as it was left. */
  async _restoreTab(tab) {
    const s = tab.stash, vp = this.viewport;
    tab.stash = null;
    await this._loadDoc(s.doc, tab.id, s.history);
    this._saved = s.saved;
    this._versionAt = s.versionAt;
    vp.target.copy(s.view.target);
    vp.radius = s.view.radius; vp.theta = s.view.theta; vp.phi = s.view.phi;
    vp.requestRender();
    if (s.dirty) this._markDirty();
    this._renderTabs();
  }

  /** Save a design that is open in another tab, without bringing it into the view. */
  async _saveStashed(tab) {
    const s = tab.stash;
    try {
      const json = serializeDoc(s.doc,s.history);
      const old = (await platform.listDesigns()).find((m) => m.id === tab.id) || {};
      const meta = { name: s.doc.name, modified: Date.now(), thumb: s.thumb || old.thumb || '', shapes: countShapes(s.doc.nodes) };
      if ((await platform.saveDesign(tab.id, json, meta)) === false) throw new Error('Not enough storage space');
      s.saved = { id: tab.id, json, meta };
      s.dirty = false;
      return true;
    } catch (err) {
      console.error(err);
      return false;
    }
  }

  /** The open design's tab is gone: show the tab beside it, or a new design when it was the last. */
  async _afterClose(index) {
    this.designId = null;
    while (this.tabs.length) {
      if (await this.openDesign(this.tabs[Math.min(index, this.tabs.length - 1)].id)) return true;
    }
    return this.newDesign();
  }

  /** Close a tab. The design is saved first (with auto-save off you are asked) and stays in Your designs. */
  async closeTab(id = this.designId) {
    const tab = this._tab(id);
    if (!tab) return false;
    if (id !== this.designId) {
      if (tab.stash && tab.stash.dirty) {
        // unsaved: with auto-save it is saved quietly, otherwise it is shown and asked about
        if (this.settings.autosave === false || !(await this._saveStashed(tab))) return (await this.openDesign(id)) && this.closeTab(id);
      }
      this.tabs.splice(this.tabs.indexOf(tab), 1);
      this._renderTabs();
      return true;
    }
    if (!(await this.confirmLeave())) return false;
    this.dirty = false;
    clearTimeout(this.saveTimer);
    const index = this.tabs.indexOf(tab);
    this.tabs.splice(index, 1);
    return this._afterClose(index);
  }

  async closeOtherTabs(id = this.designId) {
    for (const t of [...this.tabs]) {
      if (t.id !== id && this._tab(t.id) && !(await this.closeTab(t.id))) return false;
    }
    return true;
  }

  /** The next (1) or previous (-1) open design. */
  async cycleTab(dir = 1) {
    const n = this.tabs.length, i = this.tabs.indexOf(this._tab());
    if (n < 2 || i < 0) return false;
    return this.openDesign(this.tabs[(i + dir + n) % n].id);
  }

  /**
   * Before the app closes: every open design is saved. With auto-save off each design with
   * unsaved changes is shown and asked about in turn; Cancel stops the app from closing.
   */
  async confirmLeaveAll(onPrompt) {
    const asked = new Set();
    for (;;) {
      if (!(await this.confirmLeave(onPrompt))) return false;
      asked.add(this.designId);
      let next = null;
      for (const t of this.tabs) {
        if (asked.has(t.id) || !t.stash || !t.stash.dirty) continue;
        if (this.settings.autosave !== false && (await this._saveStashed(t))) continue;
        next = t;
        break;
      }
      if (!next) return true;
      if (!(await this.openDesign(next.id))) return false;
    }
  }

  // ---------------------------------------------------------------- designs
  async _loadDoc(doc, id, history = doc.operationHistory) {
    const fonts = new Set(), seen = new Set();
    const collectFonts=nodes=>{for(const n of nodes){if(seen.has(n))continue;seen.add(n);if(n.kind==='text'&&n.params?.font)fonts.add(n.params.font);if(n.children)collectFonts(n.children);if(n.conformOriginal)collectFonts([n.conformOriginal]);}};
    collectFonts(doc.nodes);
    for(const state of history?.stack||[])collectFonts(state.nodes);
    const laserFonts = (list) => { for (const x of list || []) { if (x.type === 'text' && x.font) fonts.add(x.font); if (x.children) laserFonts(x.children); } };
    if (doc.laser) laserFonts(doc.laser.shapes);
    if (doc.cnc) laserFonts(doc.cnc.shapes);
    if (doc.vcnc) laserFonts(doc.vcnc.shapes);
    for (const f of fonts) await ensureFont(f);
    if (this.meshMode.active) this.meshMode.exit(false);
    this.meshPanel.setSlice(false);
    this.section.set(false);
    this.explode.set(false);
    if (!this._isFlat()) this.setViewMode('design', true);
    this.laser.load(doc.laser);
    doc.laser = this.laser.getDoc();
    this.cnc.load(doc.cnc);
    doc.cnc = this.cnc.getDoc();
    this.vcnc.load(doc.vcnc);
    doc.vcnc = this.vcnc.getDoc();
    // every design in the view has a tab. One that was put aside keeps its own; anything else
    // (an untouched new design, or a design replaced where it stood) gives its place to this one.
    const prev = this._tab();
    if (prev && prev.id !== id && !prev.stash) {
      if (this._tab(id)) this.tabs.splice(this.tabs.indexOf(prev), 1);
      else this.tabs[this.tabs.indexOf(prev)] = { id, name: doc.name, stash: null };
    } else if (!this._tab(id)) {
      this.tabs.splice(prev ? this.tabs.indexOf(prev) + 1 : this.tabs.length, 0, { id, name: doc.name, stash: null });
    }
    this.designId = id;
    this._trackVersions(id, null);
    this.editor.load(doc,history);
    this.nameInput.value = doc.name;
    this.refreshGridBar();
    this.dirty = false;
    this._setSaveState('');
    this._title();
    const d = Math.max(doc.workplane.width, doc.workplane.length);
    this.viewport.target.set(0, 0, 0);
    this.viewport.radius = d * 1.65;
    this.viewport.theta = HOME_VIEW.theta;
    this.viewport.phi = HOME_VIEW.phi;
    this.viewport.requestRender();
  }

  /**
   * Called before leaving, replacing or deleting the open design, or closing the app.
   * With auto-save off it asks Save / Don't save / Cancel; a failed save also prevents leaving.
   */
  async confirmLeave(onPrompt) {
    if (this.meshMode.active) { this.meshMode.exit(true); this._updateBanner(); } // keep unfinished mesh edits rather than lose them
    // a group left open would be saved as loose parts; if it cannot be rebuilt, leaving must still be possible
    if (this.editor.editing) { try { await this.editor.exitGroup(true); } catch (err) { console.error(err); } }
    if (this.settings.autosave !== false || !this.dirty || !this.designId) return this.flushSave();
    if (onPrompt) onPrompt();
    const choice = await saveChangesDialog(this.editor.doc.name);
    if (choice === 'save') return this.flushSave(true);
    return choice === 'discard';
  }

  /** A new design in a tab of its own; the design that was open stays open in its tab. */
  async newDesign() {
    await this._leaveTab();
    const doc = newDoc();
    doc.workplane.snap = this.settings.snap ?? 1;
    doc.workplane.units = this.settings.units || 'mm';
    await this._loadDoc(doc, uid('d'));
    return true;
  }

  /** Show a design: the tab it is already open in, or a new tab read from Your designs. */
  async openDesign(id) {
    if (id === this.designId) return true;
    const tab = this._tab(id);
    if (tab && tab.stash) {
      await this._leaveTab(true);
      await this._restoreTab(tab);
      return true;
    }
    let doc, text;
    try {
      text = await platform.loadDesign(id);
      if (!text) throw new Error('the design file is missing');
      doc = deserializeDoc(text);
    } catch (err) {
      console.warn('Could not open design', id, err);
      toast('That design could not be opened: ' + (err.message || err), 'error', 5000);
      if (tab) { this.tabs.splice(this.tabs.indexOf(tab), 1); this._renderTabs(); }
      return false;
    }
    await this._leaveTab(!!tab);
    await this._loadDoc(doc, id);
    this._trackVersions(id, text);
    return true;
  }

  async _openExternal(file) {
    try {
      const doc = deserializeDoc(file.text);
      if (file.name) doc.name = doc.name || file.name.replace(/\.dabble$/i, '');
      await this._leaveTab();
      await this._loadDoc(doc, uid('d'));
      this._markDirty();
      return true;
    } catch (err) {
      toast('That file could not be opened: ' + (err.message || err), 'error', 5000);
      return false;
    }
  }

  async openFile() {
    const files = await platform.openDialog({ title: 'Open design', filters: [{ name: 'DabbleCAD designs', extensions: ['dabble'] }] });
    if (!files.length) return;
    const ok = await this._openExternal({ name: files[0].name, text: new TextDecoder().decode(files[0].data) });
    if (ok) this.dashboard.hide();
  }

  async duplicateDesign(id) {
    const text = await platform.loadDesign(id);
    const doc = deserializeDoc(text);
    const list = await platform.listDesigns();
    const meta = list.find((m) => m.id === id) || {};
    doc.name = 'Copy of ' + doc.name;
    await platform.saveDesign(uid('d'), serializeDoc(doc), { name: doc.name, modified: Date.now(), thumb: meta.thumb || '', shapes: meta.shapes });
  }

  async renameDesign(id, name) {
    const tab = this._tab(id);
    if (tab && tab.stash) { tab.stash.doc.name = name; tab.name = name; this._renderTabs(); }
    if (id === this.designId) {
      this.editor.doc.name = name;
      this.nameInput.value = name;
      this._title();
      this.dirty = true;
      if (this.settings.autosave !== false) { await this.flushSave(); return; }
      // auto-save off: the open design's other edits stay unsaved, only its saved copy is renamed
      this._setSaveState('Unsaved changes (Ctrl+S)');
    }
    const text = await platform.loadDesign(id);
    if (!text) return;
    const doc = deserializeDoc(text);
    doc.name = name;
    const meta = (await platform.listDesigns()).find((m) => m.id === id) || {};
    await platform.saveDesign(id, serializeDoc(doc), { ...meta, name });
  }

  async deleteDesign(id) {
    if (id === this.designId && !(await this.confirmLeave())) return false;
    await deleteVersions(id).catch(() => {});
    await platform.deleteDesign(id);
    const tab = this._tab(id), index = this.tabs.indexOf(tab);
    if (tab) this.tabs.splice(index, 1);
    if (id === this.designId) {
      this.dirty = false;
      clearTimeout(this.saveTimer);
      await this._afterClose(index);
    } else if (tab) this._renderTabs();
    return true;
  }

  _title() { document.title = `${this.editor.doc.name} – Tekton v2.00`; this._renderTabs(); }
  _setSaveState(text) {
    this.saveState.textContent = text;
    // with auto-save off, the tab of a design with unsaved changes carries a dot
    const el = this.tabBar.querySelector('.design-tab.active');
    if (el) el.classList.toggle('dirty', this.dirty && this.settings.autosave === false);
  }

  _markDirty() {
    this.dirty = true;
    if (this.settings.autosave === false) { this._setSaveState('Unsaved changes (Ctrl+S)'); return; }
    this._setSaveState('Saving…');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flushSave(), 1400);
  }

  /** Save now. Resolves true when everything is saved (or there was nothing to save). */
  async flushSave(force = false) {
    // Serialise concurrent autosaves as well as tab switches; a later save
    // must not finish first and then be overwritten by an older history.
    while(this._savingDesign)await this._savingDesign;
    const pending=this._flushSave(force);
    this._savingDesign=pending;
    try{return await pending;}finally{if(this._savingDesign===pending)this._savingDesign=null;}
  }

  async _flushSave(force = false) {
    clearTimeout(this.saveTimer);
    if (this.editor.editing) { if (!force) return false; if (!this.editor.exitGroup(true)) return false; }
    if (!this.dirty || !this.designId) return true;
    if (this.settings.autosave === false && !force) return false;
    this.editor.doc.laser = this.laser.getDoc();
    this.editor.doc.cnc = this.cnc.getDoc();
    this.editor.doc.vcnc = this.vcnc.getDoc();
    if (this.gizmo.dragging) { this.saveTimer = setTimeout(() => this.flushSave(force), 800); return false; }
    this.dirty = false;
    try {
      const doc = this.editor.doc, id=this.designId;
      const thumb = this.viewport.projectSnapshot(doc.nodes, 480, 360);
      const json = serializeDoc(doc,this.editor.history), meta = { name: doc.name, modified: Date.now(), thumb, shapes: countShapes(doc.nodes) };
      await this._autoVersion(json);
      const ok = await platform.saveDesign(id, json, meta);
      if (ok === false) throw new Error('Not enough storage space');
      this._saved = { id, json, meta };
      if (!this.dirty) this._setSaveState('All changes saved');
      return true;
    } catch (err) {
      console.error(err);
      this.dirty = true;
      this._setSaveState('Could not save');
      return false;
    }
  }

  // ---------------------------------------------------------------- version history
  /** Start following a design: `json` is its saved copy, when it has one. */
  _trackVersions(id, json) {
    this._saved = json ? { id, json, meta: null } : null;
    // a new design's first version waits ten minutes; an opened one continues from its newest version
    this._versionAt = { id, t: Date.now() };
    if (json) platform.listVersions(id).then((list) => { if (this._versionAt.id === id) this._versionAt.t = list.length ? list[0].modified || 0 : 0; }).catch(() => {});
  }

  /** Before a save replaces the stored copy, keep that copy as a version if the last one is old enough. */
  async _autoVersion(json) {
    const prev = this._saved, at = this._versionAt;
    if (this.settings.versions === false || !prev || !at || prev.id !== this.designId || at.id !== this.designId) return;
    if (Date.now() - at.t < AUTO_EVERY_MS || prev.json === json) return;
    at.t = Date.now();
    try {
      let meta = prev.meta;
      if (!meta) meta = (await platform.listDesigns()).find((m) => m.id === prev.id) || {};
      await saveVersion(prev.id, prev.json, { name: meta.name, thumb: meta.thumb || '', shapes: meta.shapes });
    } catch (err) { console.warn('Could not keep a version', err); }
  }

  /** Keep the design as it is now as a named version. */
  async keepVersion(label) {
    const doc = this.editor.doc;
    doc.laser = this.laser.getDoc();
    doc.cnc = this.cnc.getDoc();
    doc.vcnc = this.vcnc.getDoc();
    try { return await saveVersion(this.designId, serializeDoc(doc,this.editor.editing?null:this.editor.history), { name: doc.name, label, thumb: this.viewport.snapshot(240, 180), shapes: countShapes(doc.nodes) }); }
    catch (err) { console.warn(err); return false; }
  }

  /** Ctrl+S: save even with auto-save off, and say whether it worked. */
  async saveNow() {
    this.dirty = true;
    if (await this.flushSave(true)) toast('Saved');
    else if (!this.gizmo.dragging) toast('Could not save the design', 'error', 4000);
  }

  // ---------------------------------------------------------------- import / export
  async importDialog() {
    const files = await platform.openDialog({ title: 'Import', filters: IMPORT_FILTERS, multi: true });
    if (files.length) await this.importData(files);
  }

  async importData(files) {
    const ed = this.editor;
    if (this.meshMode.active) await this.exitMeshMode(true);
    let gltfUnits = 'fit';
    if (files.some(f => /\.gl(?:b|tf)$/i.test(f.name))) {
      const choice = await formDialog('GLB / glTF import scale', [{ key: 'units', label: 'Source units', type: 'select', value: 'm', options: [['m', 'Metres (glTF standard)'], ['mm', 'Millimetres (some Tinkercad exports)'], ['fit', 'Fit to workplane (legacy behaviour)']] }], { ok: 'Import', note: 'Metres and millimetres preserve physical dimensions without automatic resizing. This choice applies to all GLB/glTF files in this import.' });
      if (!choice) return;
      gltfUnits = choice.units;
    }
    const res = await ed._busy(() => importFiles(files, { fitTo: Math.max(ed.doc.workplane.width, ed.doc.workplane.length), gltfUnits, irisSpools: this.settings.irisSpools }));
    const fonts = new Set();
    walk(res.nodes, (n) => { if (n.kind === 'text' && n.params.font) fonts.add(n.params.font); });
    for (const f of fonts) await ensureFont(f);
    if (res.nodes.length) {
      const c = ed.viewCenterPoint();
      const fromDesign = files.length === 1 && /\.dabble$/i.test(files[0].name);
      for (const n of res.nodes) { if (!fromDesign && !res.preservePlacement.has(n.id)) ed.placeAt(n, c.x, c.y); ed.addNode(n, { select: false, commit: false }); }
      ed.selection = new Set(res.nodes.map((n) => n.id));
      ed.sync();
      ed.commit();
      ed.emit('selection');
      toast(res.nodes.length === 1 ? 'Imported 1 object' : `Imported ${res.nodes.length} objects`);
    }
    for (const msg of res.messages) toast(msg, 'warn', 6000);
  }

  async exportAs(format, selectedOnly, { fuse = true, parts = false } = {}) {
    try {
      // parts: a .zip holding one file for each solid, instead of one file with everything in it
      const out = await this.editor._busy(() => (parts ? exportParts(this.editor, format, { selectedOnly }) : exportModel(this.editor, format, { selectedOnly, fuse })));
      const path = await platform.saveDialog({
        title: 'Export ' + out.extension.toUpperCase(), defaultName: `${this._fileBase()}${parts ? ' parts' : ''}.${out.extension}`,
        filters: [{ name: out.filterName, extensions: [out.extension] }], data: out.data,
      });
      if (path) toast('Exported to ' + path);
    } catch (err) {
      toast(err.message || String(err), 'warn', 5000);
    }
  }

  async chooseIrisFolder(){
    if(!isDesktop)return false;
    const folder=await platform.pickFolder({title:'Choose your Iris folder (containing Iris_settings.json and Iris Python files)'});
    if(!folder)return false;
    const patch={irisFolder:folder};await platform.setSettings(patch);Object.assign(this.settings,patch);return true;
  }
  async importIrisSpools(){
    try{
      if(!this.settings.irisFolder&&!await this.chooseIrisFolder())return;
      const res=await platform.irisSpools();
      if(!res.ok)throw Error(res.error);
      const patch={irisSpools:res.spools};
      if(Array.isArray(res.library))patch.irisPalette=res.library;
      await platform.setSettings(patch);Object.assign(this.settings,patch);
      toast(Array.isArray(res.library)?`Iris palette imported (${res.library.length} colours) and spools refreshed`:'Iris spool colours imported');
    }catch(err){toast('Iris Spools: '+err.message,'warn',6000);}
  }
  async sendToIris(){
    try{
      if(!this.settings.irisFolder&&!await this.chooseIrisFolder())return;
      const out=await this.editor._busy(()=>exportModel(this.editor,'3mf',{selectedOnly:true,iris:true}));
      const res=await platform.sendToIris({name:this._fileBase()+'.3mf',data:out.data});
      if(!res.ok)throw Error(res.error);
      toast('Sent coloured model to Iris');
    }catch(err){toast('Send to Iris: '+err.message,'warn',6000);}
  }

  /** Export to a temporary file and hand it to the user's slicer (or the default app for the file type). */
  async openInSlicer(selectedOnly = false, { requireSlicer = false } = {}) {
    try {
      const format = this.settings.slicerFormat === 'stl' ? 'stl' : '3mf';
      const out = await this.editor._busy(() => exportModel(this.editor, format, { selectedOnly, slicer: true, spools: this.settings.irisSpools }));
      const res = await platform.openInSlicer({ name: `${this._fileBase()}.${out.extension}`, data: out.data, requireSlicer });
      if (res && res.ok) toast(res.app ? `Sent to ${res.app}` : `Opened ${out.extension.toUpperCase()} with your default app`);
      else toast('Could not open a slicer' + (res && res.error ? ': ' + res.error : '') + '. Choose your slicer in Settings.', 'warn', 6000);
    } catch (err) {
      toast(err.message || String(err), 'warn', 5000);
    }
  }

  /** Top, front and side views with the overall sizes, on an A4 sheet. */
  async exportDrawing(format = 'pdf', selectedOnly = false) {
    try {
      const doc = this.editor.doc;
      const out = await this.editor._busy(() => exportDrawing(this.editor, format, { selectedOnly, units: doc.workplane.units === 'in' ? 'in' : 'mm', title: doc.name, date: new Date().toLocaleDateString() }));
      const path = await platform.saveDialog({ title: 'Save drawing', defaultName: `${this._fileBase()} drawing.${out.extension}`, filters: [{ name: out.filterName, extensions: [out.extension] }], data: out.data });
      if (path) toast('Saved the drawing to ' + path);
    } catch (err) {
      toast(err.message || String(err), 'warn', 5000);
    }
  }

  async _checkForUpdate() {
    if (this.settings.checkUpdates === false) return;
    const u = await platform.checkUpdate().catch(() => null);
    if (!u) return;
    const link = h('a', { href: '#', onClick: (e) => { e.preventDefault(); updateDialog(this, u); } }, 'Update now');
    toast(h('span', {}, `DabbleCAD ${u.latest} is available (you have ${u.current}). `, link), 'info', 15000);
  }

  async exportScreenshot() {
    const path = await platform.saveDialog({ title: 'Save picture', defaultName: `${this._fileBase()}.png`, filters: [{ name: 'PNG image', extensions: ['png'] }], data: dataUrlToBytes(this.viewport.screenshot()) });
    if (path) toast('Saved picture to ' + path);
  }

  async saveCopy() {
    const path = await platform.saveDialog({ title: 'Save a copy', defaultName: `${this._fileBase()}.dabble`, filters: [{ name: 'DabbleCAD design', extensions: ['dabble'] }], data: serializeDoc(this.editor.doc,this.editor.editing?null:this.editor.history) });
    if (path) toast('Saved a copy to ' + path);
  }

  _fileBase() { return (this.editor.doc.name || 'design').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'design'; }

  // ---------------------------------------------------------------- scribble
  async openSketch(node) {
    const res = await sketchDialog(node ? node.params.sketch : null);
    if (!res) return;
    const ed = this.editor;
    if (node && ed.node(node.id)) {
      node.params = { ...node.params, polys: res.polys, sketch: res.sketch, depth: res.depth, mode: res.mode, angle: res.angle, pid: uid('p') };
      ed.sync();
      ed.commit();
      ed.emit('selection');
    } else {
      const n = extrusionNode(res.polys, 'Sketch', res.depth, { sketch: res.sketch, mode: res.mode, angle: res.angle });
      n.color = '#3fa7a3';
      ed.addAtViewCenter(n);
    }
  }

  /** Click a face and the shape turns to sit on it. */
  async layFlat() {
    if (this.explode.on) this.explode.set(false); // faces are clicked on the real shapes
    const ok = await layFlatTool(this);
    if (ok) this.used.layflat = (this.used.layflat || 0) + 1;
    this.coach.check();
    return ok;
  }

  /** The tools that do not have a button of their own. */
  moreToolItems() {
    const ed = this.editor, one = ed.movableNodes().length === 1, any = ed.doc.nodes.length > 0;
    return [
      { label: 'Lay flat on a face…', icon: 'drop', disabled: !any, onClick: () => this.layFlat() },
      { label: 'Arrange on the bed…', icon: 'pattern', disabled: !any, onClick: () => arrangeDialog(this) },
      { label: 'Split for printing…', icon: 'cut', disabled: !one, onClick: () => splitDialog(this) },
      'sep',
      { label: 'Bend, twist or taper…', icon: 'rotate', disabled: !one, onClick: () => deformDialog(this) },
      { label: 'Wrap round a cylinder…', icon: 'rotate', disabled: !ed.movableNodes().length, onClick: () => wrapDialog(this) },
      { label: 'Sweep along an outline…', icon: 'pencil', disabled: !one, onClick: () => sweepDialog(this) },
      'sep',
      { label: 'Exploded view', icon: 'tools', checked: this.explode.on, disabled: !any, onClick: () => this.explode.toggle() },
      { label: 'Turntable animation (GIF)…', icon: 'camera', disabled: !any, onClick: () => turntableDialog(this) },
      'sep',
      { label: 'Lessons…', icon: 'help', onClick: () => lessonsDialog(this) },
    ];
  }

  moreTools(at) { popupMenu(this.moreToolItems(), at); }

  /** Picture relief: a photo becomes a lithophane or a raised relief. */
  async openRelief(file = null) {
    const node = await reliefDialog(this, file);
    if (!node) return null;
    this.editor.addAtViewCenter(node);
    this.fit();
    return node;
  }

  /** Point-to-point measuring: the result is shown in the Mesh tools panel and as a note on screen. */
  measureTool() {
    this.showSideTab('mesh');
    return this.meshPanel.measure();
  }

  async openScribble(node) {
    const res = await scribbleDialog(node ? node.params.image : null);
    if (!res) return;
    const ed = this.editor;
    if (node && ed.node(node.id)) {
      node.params = { ...node.params, polys: res.polys, image: res.image, pid: uid('p') };
      ed.sync();
      ed.commit();
      ed.emit('selection');
    } else {
      const n = extrusionNode(res.polys, 'Scribble', 10, { image: res.image });
      n.color = '#00acc1';
      ed.addAtViewCenter(n);
    }
  }

  async renameNode(node) {
    if (!node) return;
    const name = await promptDialog('Rename', 'Name', node.name || kindName(node));
    if (name != null) { this.editor.rename(node.id, name.trim()); this.editor.emit('selection'); }
  }

  // ---------------------------------------------------------------- settings / theme / view
  _updateLinkedScale(){
    const b=this.btn.linkedScale,on=!!this.settings.linkedScaling;
    b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));
    b.title='Linked scaling '+(on?'ON':'OFF')+': resize pin-linked assemblies proportionally';
  }
  _updateAxisButtons() {
    if(!this.axisButtons || !this.editor)return;
    const mode=this.settings.movementAxes || 'intelligent';
    const local=this.editor.movementAxes().local;
    [...this.axisButtons.children].forEach((b,i)=>{const active=['world','local','intelligent'][i]===mode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));if(i===2)b.title='Intelligent: currently '+(local?'Local':'World');});
  }
  _updateContactButton(){
    const b=this.btn.contactDetection,on=this.settings.contactDetection!==false;
    b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));
    b.title='Contact detection '+(on?'ON':'OFF')+' · touching within 0.01 mm';
    this.contactIndicator?.schedule();
  }
  patchSettings(patch) {
    Object.assign(this.settings, patch);
    platform.setSettings(patch);
    if ('shadows' in patch) this.viewport.setShadows(patch.shadows);
    if ('edges' in patch) this.editor.refreshOutlines();
    if ('showDims' in patch) this.gizmo.refresh();
    if ('contactDetection' in patch) this._updateContactButton();
    this.viewport.requestRender();
  }

  setTheme(theme) {
    this.settings.theme = theme;
    platform.setSettings({ theme });
    this._applyTheme();
  }

  _applyTheme() {
    const theme = effectiveTheme(this.settings.theme);
    document.documentElement.dataset.theme = theme;
    this.viewport.setTheme(theme);
    this.cnc.themeChanged();
    this.vcnc.themeChanged();
    this.craft.themeChanged(theme);
    this._syncThemeButton();
  }

  _syncThemeButton() {
    const light = effectiveTheme(this.settings.theme) === 'light';
    clear(this.themeBtn).append(icon(light ? 'moon' : 'sun'));
    this.themeBtn.title = light ? 'Switch to dark mode' : 'Switch to light mode';
  }

  toggleProjection() {
    const next = this.viewport.isOrtho ? 'perspective' : 'orthographic';
    this.viewport.setProjection(next);
    this.patchSettings({ projection: next });
    this._syncProjection();
  }

  _syncProjection() {
    clear(this.projBtn).append(icon(this.viewport.isOrtho ? 'ortho' : 'persp'));
    this.projBtn.title = this.viewport.isOrtho ? 'Orthographic view. Click for perspective (O)' : 'Perspective view. Click for orthographic (O)';
  }

  fit() {
    if (this._isVoxel() && this.voxels) {
      const box = new THREE.Box3().setFromObject(this.voxels);
      if (!box.isEmpty()) return this.viewport.fit(box);
    }
    this.editor.fitView();
  }

  refreshGridBar() {
    const wp = this.editor.doc.workplane;
    this.gridToggle.querySelector('.btn-label').textContent = wp.gridVisible === false ? 'Grid: Off' : 'Grid: On';
    this.gridToggle.setAttribute('aria-pressed', String(wp.gridVisible !== false));
    clear(this.snapSel);
    const unit = wp.units === 'in' ? 'in' : 'mm';
    const fmt = (v) => (v === 0 ? 'Off' : wp.units === 'in' ? `${+(v / 25.4).toFixed(4)} in (${v} mm)` : `${v.toFixed(v < 1 ? 2 : 1).replace(/0$/, '').replace(/\.$/, '.0')} mm`);
    const list = SNAPS.includes(wp.snap) ? SNAPS : [...SNAPS, wp.snap].sort((a, b) => a - b);
    for (const s of list) this.snapSel.append(h('option', { value: s }, fmt(s)));
    this.snapSel.value = String(wp.snap);
    void unit;
  }

  setViewMode(mode, silent = false) {
    if (mode === this.viewMode) return;
    if (this.meshMode.active) { this.meshMode.exit(true); this._updateBanner(); }
    this.viewMode = mode;
    this.contactIndicator?.clear();
    this.referenceImages?.syncVisibility();
    for (const b of this.modeSeg.children) b.classList.toggle('active', b.dataset.mode === mode);
    // "laser" below means either flat workspace (laser or CNC): both replace the 3D view
    const craft = mode === 'craft', script = mode === 'script', cnc = mode === 'cnc', vcnc = mode === 'vcnc', laser = mode === 'laser' || cnc || vcnc || script || craft, voxel = this._isVoxel();
    if (!laser) this.last3d = mode;
    this.wsTabs['3d'].classList.toggle('active', !laser);
    this.wsTabs.laser.classList.toggle('active', laser && !cnc && !vcnc && !script && !craft);
    this.wsTabs.cnc.classList.toggle('active', cnc);
    this.wsTabs.vcnc.classList.toggle('active', vcnc);
    this.wsTabs.script.classList.toggle('active', script);
    this.wsTabs.craft.classList.toggle('active', craft);
    document.getElementById('app').classList.toggle('craft-mode', craft);
    document.getElementById('app').classList.toggle('script-mode', script);
    this.modeSeg.style.display = laser ? 'none' : '';
    this.editor.disabled = voxel || laser;
    document.getElementById('app').classList.toggle('laser-mode', laser && !cnc && !vcnc && !script && !craft);
    document.getElementById('app').classList.toggle('cnc-mode', cnc);
    document.getElementById('app').classList.toggle('vcnc-mode', vcnc);
    this.laser.setActive(laser && !cnc && !vcnc && !script && !craft);
    this.cnc.setActive(cnc);
    this.vcnc.setActive(vcnc);
    this.craft.setActive(craft);
    if (!laser) this.viewport.resize();
    if (voxel || laser) { this.editor.setTool('select'); this.editor.clearSelection(); if (this.section.on) this.section.set(false); if (this.explode.on) this.explode.set(false); }
    this.viewEl.classList.toggle('voxel-mode', voxel);
    this.voxelBar.classList.toggle('open', voxel);
    this.viewport.objects.visible = !voxel;
    if (voxel) this._rebuildVoxels(); else this._clearVoxels();
    if (!silent) this.viewport.requestRender();
  }

  _isVoxel() { return this.viewMode === 'blocks' || this.viewMode === 'bricks'; }
  /** One of the flat workspaces (laser, CNC, Visual CNC), which replace the 3D view and have their own shortcuts. */
  _isFlat() { return this.viewMode === 'laser' || this.viewMode === 'cnc' || this.viewMode === 'vcnc' || this.viewMode === 'script' || this.viewMode === 'craft'; }

  _clearVoxels() {
    if (!this.voxels) return;
    this.viewport.scene.remove(this.voxels);
    disposeVoxels(this.voxels);
    this.voxels = null;
    this.viewport.requestRender();
  }

  async _rebuildVoxels() {
    if (!this._isVoxel()) return;
    const res = await this.editor._busy(() => buildVoxels(this.editor, { mode: this.viewMode, detail: +this.voxelDetail.value }));
    this._clearVoxels();
    if (!this._isVoxel()) { disposeVoxels(res.group); return; }
    this.voxels = res.group;
    this.viewport.scene.add(res.group);
    this.voxelInfo.textContent = res.count
      ? `${res.count.toLocaleString()} ${this.viewMode === 'bricks' ? 'bricks' : 'blocks'} · ${res.dims.join(' × ')}`
      : 'Add some shapes first';
    this.viewport.requestRender();
  }

  // ---------------------------------------------------------------- outliner
  toggleOutliner() {
    this.outliner.classList.toggle('open');
    this.btn.outliner.classList.toggle('active', this.outliner.classList.contains('open'));
    this._renderOutliner();
    this.viewport.resize();
  }

  _renderOutliner() {
    if (!this.outliner.classList.contains('open')) return;
    const ed = this.editor;
    if (!this._outline) {
      // the frame is built once, so the search box keeps its text and focus while the list changes
      const o = this._outline = { open: new Set(), query: '', count: h('span', { style: { flex: 1 } }), list: h('div', { class: 'outliner-list' }) };
      o.search = h('input', { class: 'input', type: 'search', placeholder: 'Find an object', 'aria-label': 'Find an object by name' });
      o.search.addEventListener('input', () => { o.query = o.search.value.trim().toLowerCase(); this._renderOutliner(); });
      o.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { o.search.value = ''; o.query = ''; o.search.blur(); this._renderOutliner(); } });
      clear(this.outliner).append(h('div', { class: 'outliner-head' }, o.count, button({ icon: 'close', cls: 'btn-ghost', title: 'Close', onClick: () => this.toggleOutliner() })),
        h('div', { class: 'side-search outliner-search' }, icon('search', 15), o.search), o.list);
    }
    const o = this._outline, list = clear(o.list);
    const dotStyle = (n) => ({ background: n.hole ? 'radial-gradient(#7f8894 1.3px, transparent 1.5px) 0 0 / 5px 5px, #cfd5dc' : n.color });
    const labelled = (nodes) => {
      const counts = {};
      return nodes.map((n) => { const base = kindName(n); counts[base] = (counts[base] || 0) + 1; return { n, label: n.name || `${base} ${counts[base]}` }; });
    };
    const matches = (n, label) => label.toLowerCase().includes(o.query) || (n.children ? labelled(n.children).some((c) => matches(c.n, c.label)) : false);
    // the parts inside a group: shown for reference, a click selects the group they belong to
    const parts = (group, top, depth) => {
      for (const { n, label } of labelled(group.children)) {
        if (o.query && !matches(n, label)) continue;
        const row = h('div', { class: 'outliner-row outliner-part', style: { paddingLeft: 8 + depth * 14 + 'px' }, title: 'Part of a group. Double-click to edit the parts of the group.' },
          h('span', { class: 'dot', style: dotStyle(n) }), h('span', { class: 'name' }, label), n.hole ? h('span', { class: 'outliner-tag' }, 'hole') : null);
        row.addEventListener('click', () => { if (!top.hidden) ed.select([top.id]); });
        row.addEventListener('dblclick', () => { if (!top.hidden && !top.locked) ed.enterGroup(top); });
        list.append(row);
        if (n.children && (o.open.has(n.id) || o.query)) parts(n, top, depth + 1);
      }
    };
    const rows = labelled(ed.doc.nodes);
    let shown = 0;
    for (const { n, label } of rows.reverse()) {
      if (o.query && !matches(n, label)) continue;
      shown += 1;
      const eye = h('button', { class: 'mini' + (n.hidden ? ' on' : ''), type: 'button', title: n.hidden ? 'Show' : 'Hide' }, icon(n.hidden ? 'eyeOff' : 'eye', 15));
      eye.addEventListener('click', (e) => { e.stopPropagation(); n.hidden = !n.hidden; if (n.hidden) ed.selection.delete(n.id); ed.sync(); ed.commit(); ed.emit('selection'); });
      const lock = h('button', { class: 'mini' + (n.locked ? ' on' : ''), type: 'button', title: n.locked ? 'Unlock' : 'Lock' }, icon(n.locked ? 'lock' : 'unlock', 15));
      lock.addEventListener('click', (e) => { e.stopPropagation(); n.locked = !n.locked; ed.commit(); ed.emit('selection'); });
      const isOpen = o.open.has(n.id) || (!!o.query && !!n.children);
      const twist = n.children
        ? h('button', { class: 'mini on outliner-twist', type: 'button', title: isOpen ? 'Hide the parts of this group' : 'Show the parts of this group', 'aria-expanded': isOpen ? 'true' : 'false' }, icon(isOpen ? 'chevron' : 'chevronRight', 14))
        : h('span', { class: 'outliner-twist' });
      if (n.children) twist.addEventListener('click', (e) => { e.stopPropagation(); if (o.open.has(n.id)) o.open.delete(n.id); else o.open.add(n.id); this._renderOutliner(); });
      const row = h('div', { class: 'outliner-row' + (ed.selection.has(n.id) ? ' selected' : '') + (n.hidden ? ' hidden-node' : '') },
        twist, h('span', { class: 'dot', style: dotStyle(n) }),
        h('span', { class: 'name' }, label), n.children ? h('span', { class: 'outliner-tag' }, String(n.children.length)) : null, lock, eye);
      row.addEventListener('click', (e) => { if (!n.hidden) ed.select([n.id], { toggle: e.shiftKey || e.ctrlKey }); });
      row.addEventListener('dblclick', () => this.renameNode(n));
      list.append(row);
      if (n.children && isOpen) parts(n, n, 1);
    }
    if (!rows.length) list.append(h('div', { class: 'side-empty' }, 'No objects yet. Drag a shape onto the workplane.'));
    else if (!shown) list.append(h('div', { class: 'side-empty' }, 'No objects match.'));
    o.count.textContent = o.query ? `Objects (${shown} of ${rows.length})` : `Objects (${rows.length})`;
  }

  // ---------------------------------------------------------------- state reflection
  _updateButtons() {
    const ed = this.editor;
    const n = ed.selection.size, movable = ed.movableNodes().length;
    const set = (id, enabled) => { this.btn[id].classList.toggle('disabled', !enabled); if (this.customToolIds.includes(id)) this.btn[id].disabled = !enabled; };
    set('copy', n > 0); set('paste', !!ed.clipboard); set('duplicate', n > 0); set('delete', movable > 0);
    set('undo', ed.history.canUndo); set('redo', ed.history.canRedo);
    set('group', movable > 1); set('intersect', movable > 1); set('bundle', movable > 1);
    set('meld', ed.canMeld());
    set('ungroup', ed.movableNodes().some((x) => x.type === 'group'));
    set('fillet', movable === 1 && n === 1); this.btn.fillet.classList.toggle('active', ed.tool === 'filletPick');
    set('texture',movable===1&&n===1&&!ed.movableNodes()[0]?.hole&&!ed.editing);this.btn.texture.classList.toggle('active',ed.tool==='texture');
    set('irisSpools',isDesktop&&!ed.busy);
    set('referenceImages',!ed.disabled&&!ed.busy&&!ed.editing&&!this.meshMode.active&&ed.tool==='select');
    set('lassoSplit', movable === 1 && n === 1 && !ed.movableNodes()[0]?.hole&&!ed.editing);this.btn.lassoSplit.classList.toggle('active',ed.tool==='lassoSplit');
    set('plate', movable === 1 && n === 1);
    set('rim', movable === 1 && n === 1);
    set('fill', movable === 1 && n === 1 && !ed.movableNodes()[0]?.hole);this.btn.fill.classList.toggle('active',ed.tool==='fill');
    set('silhouette', movable === 1 && n === 1);
    set('conform', movable === 1 && n === 1); this.btn.conform.classList.toggle('active', ed.tool === 'conform');
    set('faceAlign', movable === 1 && n === 1); this.btn.faceAlign.classList.toggle('active', ed.tool === 'faceAlign');
    set('pins', !ed.disabled&&!ed.editing);this.btn.pins.classList.toggle('active',['pins','pinTransfer','pinInspect'].includes(ed.tool));
    set('snapPoint', movable === 1 && n === 1);
    this.btn.snapPoint.classList.toggle('active', ed.tool === 'snapPoint');
    set('align', movable > 0); set('distribute', movable > 1); set('bend', movable === 1); set('mirror', movable > 0); set('drop', movable > 0); set('pattern', n > 0);
    set('showall', ed.doc.nodes.some((x) => x.hidden));
    this.btn.faceThickness.classList.toggle('active', ed.tool==='faceThickness');
    this.btn.align.classList.toggle('active', ed.tool === 'align');
    this.btn.mirror.classList.toggle('active', ed.tool === 'mirror');
    this.btn.cruise.classList.toggle('active', ed.cruise);
  }

  _updateBanner() {
    const ed = this.editor;
    const text = {
      faceThickness: 'Face Thickness: hover over a surface; click to lock. Click another face to measure again.',
      workplane: 'Click a face to put the workplane on it (Shift flips it). Click empty space to reset.',
      ruler: 'Click the workplane to place the ruler.',
      note: 'Click a shape or the workplane to pin a note.',
      place: 'Click or tap on the workplane or on a shape\'s face to place the shape. Hold Ctrl to ignore shapes.',
      align: ed.alignAnchor && ed.node(ed.alignAnchor)
        ? 'Aligning to the shape outlined in orange: it stays where it is and the others move to it. Click a dot to align; click that shape again to let everything move.'
        : ed.selection.size > 1 ? 'Click a dot to align. To line shapes up with one that stays put, click that shape first.' : 'Click a dot to align. Select two or more shapes to line them up with each other.',
      mirror: 'Click an arrow to flip the selection.',
      snapPoint: 'Snap to point: choose an anchor, then click a target surface.',
      pick: ed.picking ? ed.picking.prompt + (ed.picking.count > 1 ? ` (${ed.picking.points.length} of ${ed.picking.count})` : '') : '',
    }[ed.tool];
    clear(this.banner);
    this.banner.classList.toggle('lasso-banner',ed.tool==='lassoSplit');
    this.banner.style.width=(ed.pins||ed.pinTransfer)?'min(720px, calc(100% - 28px))':'';
    this.banner.style.flexWrap=(ed.pins||ed.pinTransfer)?'wrap':'';
    if (this.meshMode.active) {
      this.banner.append(h('span', {}, this.meshMode.sub === 'sculpt' ? 'Sculpting: drag on the shape. Shift smooths, Alt reverses the brush.' : 'Selecting faces: drag to select, Shift removes, double-click takes a whole piece.'),
        button({ label: 'Cancel', cls: 'btn-outline', onClick: () => this.exitMeshMode(false) }), button({ label: 'Done', cls: 'btn-primary', onClick: () => this.exitMeshMode(true) }));
      return;
    }
    if(this.texturePanel&&this.texturePanel.p!==ed.textureTool){this.texturePanel.dispose();this.texturePanel=null;}
    if(ed.tool==='texture'&&ed.textureTool){if(!this.texturePanel)this.texturePanel=new TexturePanel(this,ed.textureTool);else this.texturePanel.refresh();return;}
    if(this.platePanel && this.platePanel.p !== ed.platePick){this.platePanel.dispose();this.platePanel=null;}
    if(ed.tool==='plate' && ed.platePick){if(!this.platePanel)this.platePanel=new PlatePanel(this,ed.platePick);else this.platePanel.refresh();return;}
    if(this.rimPanel && this.rimPanel.p !== ed.rimPick){this.rimPanel.dispose();this.rimPanel=null;}
    if(ed.tool==='rim' && ed.rimPick){if(!this.rimPanel)this.rimPanel=new RimPanel(this,ed.rimPick);else this.rimPanel.refresh();return;}
    if(this.fillPanel&&this.fillPanel.p!==ed.rimPick){this.fillPanel.dispose();this.fillPanel=null;}
    if(ed.tool==='fill'&&ed.rimPick){if(!this.fillPanel)this.fillPanel=new FillPanel(this,ed.rimPick);else this.fillPanel.refresh();return;}
    if(this.silhouettePanel && this.silhouettePanel.p !== ed.silhouettePick){this.silhouettePanel.dispose();this.silhouettePanel=null;}
    if(ed.tool==='silhouette' && ed.silhouettePick){if(!this.silhouettePanel)this.silhouettePanel=new SilhouettePanel(this,ed.silhouettePick);return;}
    if(this.conformPanel && this.conformPanel.p !== ed.conform){this.conformPanel.dispose();this.conformPanel=null;}
    if (this.faceAlignPanel && this.faceAlignPanel.p !== ed.faceAlign) {this.faceAlignPanel.dispose();this.faceAlignPanel=null;}
    if (this.filletPanel && this.filletPanel.pick !== ed.filletPick) { this.filletPanel.dispose(); this.filletPanel=null; }
    if(ed.tool==='conform' && ed.conform){if(!this.conformPanel)this.conformPanel=new ConformPanel(this,ed.conform);else this.conformPanel.refresh();return;}
    if(ed.tool==='faceAlign' && ed.faceAlign){if(!this.faceAlignPanel)this.faceAlignPanel=new FaceAlignPanel(this,ed.faceAlign);else this.faceAlignPanel.refresh();return;}
    if (ed.tool === 'filletPick') {
      if(ed.filletPick){if(!this.filletPanel)this.filletPanel=new FilletPanel(this,ed.filletPick);else this.filletPanel.refresh();}return;
    }
    if(ed.tool==='lassoSplit'&&ed.lassoSplit){
      const p=ed.lassoSplit;
      if(!p.closedPath){
        this.banner.append(h('span',{class:'lasso-banner-message'},'Click successive points. Right-drag to orbit; click the pink start point or Close & preview.'),
          h('strong',{},p.anchors.length+' points'),
          h('label',{},h('input',{type:'checkbox',checked:p.autoRotate,onchange:e=>{p.autoRotate=e.target.checked;ed.emit('tool');}}),' Auto rotate'));
        if(p.autoRotate)this.banner.append(h('label',{},'Orbit sensitivity ',h('input',{type:'range',min:.25,max:2,step:.25,value:p.sensitivity,style:{width:'85px'},oninput:e=>{p.sensitivity=Number(e.target.value);}})));
        const undo=button({label:'Undo point',onClick:()=>p.undoPoint()}),close=button({label:'Close & preview',cls:'btn-primary',onClick:()=>p.close()});
        undo.disabled=!p.anchors.length;close.disabled=p.anchors.length<3;this.banner.append(undo,close);
      }else{
        this.banner.append(h('label',{},'Smoothing ',h('input',{type:'range',min:0,max:1,step:.05,value:p.smoothing,style:{width:'100px'},oninput:e=>{p.smoothing=Number(e.target.value);},onchange:()=>p.preview()})),
          h('label',{},'Keep ',h('select',{onchange:e=>p.setKeep(e.target.value)},...[['both','Both'],['selected','Selected'],['remainder','Remainder']].map(([value,label])=>h('option',{value,selected:p.keep===value},label)))),
          button({label:'Swap sides',onClick:()=>p.swap()}),
          button({label:'Edit contour',onClick:()=>p.reopen()}));
        const apply=button({label:'Apply',cls:'btn-primary',onClick:()=>p.apply()});apply.disabled=!p.result;this.banner.append(apply);
      }
      if(p.error)this.banner.append(h('span',{class:'lasso-banner-message',style:{color:'var(--danger)'}},p.error));
      this.banner.append(button({label:'Cancel',onClick:()=>ed.setTool('select')}),h('kbd',{},'Esc'));return;
    }
    if(ed.tool==='pinInspect'&&ed.pinInspect){
      const p=ed.pinInspect,m=p.match;
      this.banner.append(h('span',{},p.mode==='identify'?'Identify: click a linked pin or inside a paired magnet recess.':'Assembly Preview: click a linked pin or paired magnet recess to preview the mating object.'));
      if(m)this.banner.append(h('strong',{},`${m.node.name||'Pin object'} → ${m.other.name||'Socket object'}`));
      if(p.mode==='preview'){
        const apply=button({label:'Accept',cls:'btn-primary',onClick:()=>ed.acceptPinPreview()});apply.disabled=!p.pose||!!m?.other.locked;this.banner.append(apply);
        if(m?.other.locked)this.banner.append(h('span',{},'Socket object is locked.'));
      }
      this.banner.append(button({label:p.mode==='preview'?'Cancel':'Done',onClick:()=>ed.setTool('select')}),h('kbd',{},'Esc'));return;
    }
    if(ed.tool==='pinTransfer'&&ed.pinTransfer){
      const p=ed.pinTransfer;
      const prompts=['Click the source flat face.','Click to place tapered pins. When ready, click a flat face on another object.','Click a flat face on a different object.','Move the complete socket pattern over the receiving face; click to apply. Blue fits the face, red does not.'];
      this.banner.append(h('span',{style:{width:'100%'}},p.magnetMode?['Click the source flat face.',p.magnetMode==='single'?'Click to position magnet recesses, then Apply.':p.magnetMode==='paired'?'Click the position of the first magnet recess.':'Click to place magnet recesses, then choose a receiving face.','Click a flat face on another object.','Move the matching recess pattern; click to apply. Blue fits, red does not.'][p.stage]:p.stage===1&&p.autoTarget?`Matching face found on ${p.autoTarget.node.name||'the paired object'}. Place pins; matching sockets are positioned automatically.`:prompts[p.stage]));
      if(p.stage===1){
        if(p.magnetMode){
          const shape=h('select',{onchange:e=>{p.params.shape=e.target.value;ed.clearTransferMeshes('hover');ed.emit('tool');}},
            ...[['round','Circular'],['rectangle','Rectangular']].map(([value,label])=>h('option',{value,selected:p.params.shape===value},label)));
          this.banner.append(h('label',{},'Magnet ',shape));
          const fields=p.params.shape==='round'?[['diameter','Ø mm',.1,.5]]:[['width','Width mm',.1,.5],['height','Length mm',.1,.5]];
          fields.push(['thickness','Thickness mm',.1,.5],['clearance','Side gap mm',.05,0],['setback','Below face mm',.05,0]);
          for(const [key,label,step,min] of fields){
            const input=h('input',{type:'number',value:p.params[key],min,step,style:{width:'60px'},oninput:e=>{p.params[key]=e.target.value===''?NaN:Number(e.target.value);ed.clearTransferMeshes('hover');}});
            this.banner.append(h('label',{style:{whiteSpace:'nowrap'}},label+' ',input));
          }
        }else{
        this._pinShapeField(p,()=>{ed.clearTransferMeshes('hover');ed.emit('tool');});
        for(const [key,label,step,min,max] of [['diameter',['round','star'].includes(p.params.shape)?'Ø mm':'Width mm',.1,.5],['length','Length mm',.1,.5],['taper','Taper °',.5,0,20],['clearance','Radial gap mm',.05,0],['depthClearance','Depth gap mm',.05,0]]){
          const input=h('input',{type:'number',value:p.params[key],min,max,step,disabled:key==='taper'&&p.params.shape==='square',style:{width:'60px'},oninput:e=>{p.params[key]=e.target.value===''?NaN:Number(e.target.value);ed.clearTransferMeshes('hover');}});
          this.banner.append(h('label',{style:{whiteSpace:'nowrap'}},label+' ',input));
        }
        }
        const remove=button({label:'Remove last',onClick:()=>ed.removeTransferPin()});
        const next=button({label:p.magnetMode==='single'?'Apply recesses':p.autoTarget?'Apply paired pins':'Choose receiving face',cls:'btn-primary',onClick:()=>ed.advancePinTransfer()});
        remove.disabled=next.disabled=!p.pattern.length;
        this.banner.append(h('strong',{},p.pattern.length+(p.magnetMode?' recesses':' pins')),remove,next);
      }
      if(p.stage>=2){
        this.banner.append(h('strong',{},p.pattern.length+(p.magnetMode?' recesses':' pins')+' · Pattern locked'));
        if(p.stage===3){
          const rotate=h('input',{type:'number',value:p.angle,step:5,dataset:{pinTransferAngle:'1'},style:{width:'65px'},oninput:e=>{p.angle=e.target.value===''?NaN:Number(e.target.value);ed.refreshPinTransferPreview();},onkeydown:e=>{if(this._pinTransferArrow(e)){e.preventDefault();e.stopPropagation();}}});
          const turn=delta=>this._rotatePinTransfer(delta);
          this.banner.append(button({label:'−15°',onClick:()=>turn(-15)}),h('label',{},'Rotation ° ',rotate),button({label:'+15°',onClick:()=>turn(15)}),h('span',{style:{whiteSpace:'nowrap'}},'← / → 5° · Shift 1°'));
        }
        this.banner.append(button({label:'Back',onClick:()=>ed.backPinTransfer()}));
      }
      this.banner.append(button({label:'Cancel',onClick:()=>ed.setTool('select')}),h('kbd',{},'Esc'));return;
    }
    if(ed.tool==='pins' && ed.pins){
      const p=ed.pins;
      this.banner.append(h('span',{style:{width:'100%'}},['Click the cut face of the selected half.','Click the matching cut face on the other half.','Click either cut face to add a pin and matching socket.'][p.stage]));
      this._pinShapeField(p,()=>{ed.clearPinsPreview();ed.emit('tool');});
      for(const [key,label,step,min,max] of [['diameter',['round','star'].includes(p.params.shape)?'Ø mm':'Width mm',.1,.5],['length','Length mm',.1,.5],['taper','Taper °',.5,0,20],['clearance','Radial gap mm',.05,0],['depthClearance','Depth gap mm',.05,0]]){
        const input=h('input',{type:'number',value:p.params[key],min,max,step,disabled:key==='taper'&&p.params.shape==='square',style:{width:'60px'},oninput:e=>{p.params[key]=e.target.value===''?NaN:Number(e.target.value);ed.clearPinsPreview();}});
        this.banner.append(h('label',{style:{whiteSpace:'nowrap'}},label+' ',input));
      }
      this.banner.append(button({label:'Done',onClick:()=>ed.setTool('select')}),h('kbd',{},'Esc'));return;
    }
    if (ed.tool === 'snapPoint') {
      this.banner.append(h('span', {}, ed.snapPlacement?.anchor === 'face' ? (ed.snapPlacement.pickingFace ? 'Click the attachment face on the selected object.' : 'Click a target surface.') : text));
      for (const a of ['top','centre','bottom','face']) {
        const b = button({icon:'snap'+a, title:a === 'face' ? 'Pick attachment face' : a[0].toUpperCase()+a.slice(1)+' anchor', onClick:()=>ed.beginSnapPoint(a)});
        b.classList.toggle('active', ed.snapPlacement?.anchor === a); this.banner.append(b);
      }
      const align = button({label:'Align to surface', icon:'snapPoint', title:'Rotate the anchor direction to match the surface normal', onClick:()=>{ const p=ed.snapPlacement; if(p) ed.beginSnapPoint(p.anchor, !p.alignNormal); }});
      align.disabled = ed.snapPlacement?.anchor === 'face';
      align.classList.toggle('active', !!ed.snapPlacement?.alignNormal);
      align.setAttribute('aria-pressed', String(!!ed.snapPlacement?.alignNormal));
      this.banner.append(align);
      const p = ed.snapPlacement;
      if (p?.anchor === 'face' && !p.pickingFace) {
        const embed = button({label:'Embed', icon:'snapbottom', title:'Inset until the attachment perimeter meets the target', onClick:()=>{ p.embed = !p.embed; ed.previewSnapPoint(null); this._updateBanner(); }});
        embed.classList.toggle('active', !!p.embed);
        embed.setAttribute('aria-pressed', String(!!p.embed));
        this.banner.append(embed);
        if (p.embed) this.banner.append(h('label', {}, 'Extra mm ', h('input', {type:'number', min:0, step:0.1, value:p.extraEmbed || 0, title:'Additional embedding depth in millimetres', style:{width:'65px'}, oninput:e=>{ const v=Number(e.target.value); p.extraEmbed=Number.isFinite(v)?Math.max(0,v):0; ed.previewSnapPoint(null); }})));
      }
      this.banner.append(h('kbd', {}, 'Esc')); return;
    }
    if(ed.tool==='faceThickness'){
      const r=ed.faceThickness?.result;
      this.banner.append(h('span',{},text));
      if(ed.faceThickness?.locked && r?.value>0){
        const value=Number(r.value.toFixed(r.value<0.001?6:r.value<0.01?4:3)).toString();
        this.banner.append(h('strong',{},value+' mm'),button({label:'Copy mm',onClick:async()=>{try{await navigator.clipboard.writeText(value);toast('Copied '+value+' mm');}catch{toast('Clipboard unavailable','warn');}}}));
      }else if(ed.faceThickness?.locked&&r?.error)this.banner.append(h('span',{},r.error));
      this.banner.append(h('kbd',{},'Esc'));return;
    }
    if (text) this.banner.append(h('span', {}, text), h('kbd', {}, 'Esc'));
    else if (ed.editing) this.banner.append(h('span', {}, 'Editing group: move, resize or edit its parts. Click outside to rebuild; Esc cancels.'), button({ label: 'Done', cls: 'btn-primary', onClick: () => ed.exitGroup() }), button({ label: 'Cancel', onClick: () => ed.cancelGroup() }));
    else if (ed.hasFrame) this.banner.append(h('span', {}, 'Temporary workplane active.'), button({ label: 'Reset workplane', cls: 'btn-outline', onClick: () => { ed.setFrame(null); this._updateBanner(); } }));
  }

  _updateStatus() {
    const ed = this.editor;
    const nodes = ed.selectedNodes();
    if (!nodes.length) { this.status.textContent = ''; return; }
    const b = ed.bounds(nodes);
    const u = ed.units, unit = u === 'brick' ? 'bricks' : u;
    const name = nodes.length === 1 ? (nodes[0].name || kindName(nodes[0])) : `${nodes.length} shapes`;
    this.status.textContent = b.isEmpty() ? name
      : `${name}  ·  ${formatLength(b.max.x - b.min.x, u)} × ${formatLength(b.max.y - b.min.y, u)} × ${formatLength(b.max.z - b.min.z, u)} ${unit}`;
  }

  _contextMenu(e) {
    const ed = this.editor;
    if (ed.disabled || ed.tool === 'texture' || ed.tool === 'lassoSplit' || ed.tool === 'pinInspect' || ed.tool === 'pinTransfer' || ed.tool === 'pins' || ed.tool === 'faceThickness' || ed.tool === 'plate' || ed.tool === 'rim' || ed.tool === 'fill' || ed.tool === 'filletPick' || ed.tool === 'faceAlign' || ed.tool === 'planeToPlate' || ed.tool === 'conform') return;
    const hit = ed.pickNode(e);
    if (hit && !ed.selection.has(hit.node.id)) ed.select([hit.node.id]);
    else if (!hit) ed.clearSelection();
    const n = ed.selection.size, movable = ed.movableNodes();
    const hasGroup = movable.some((x) => x.type === 'group');
    const at = { x: e.clientX, y: e.clientY };
    if (!n) {
      // on the empty workplane, the copied shapes go where the click was (front-left corner there)
      const spot = ed.planePoint(e);
      popupMenu([
        { label: spot ? 'Paste here' : 'Paste', icon: 'paste', shortcut: spot ? undefined : 'Ctrl+V', disabled: !ed.clipboard, onClick: () => ed.paste(false, spot) },
        { label: 'Select all', icon: 'select', shortcut: 'Ctrl+A', onClick: () => ed.selectAll() },
        { label: 'Show all', icon: 'bulb', shortcut: 'Ctrl+Shift+H', disabled: !ed.doc.nodes.some((x) => x.hidden), onClick: () => ed.showAll() },
        'sep',
        { label: 'Fit all in view', icon: 'fit', shortcut: 'F', onClick: () => this.fit() },
        { label: 'Home view', icon: 'home', onClick: () => this.viewport.home() },
        { label: 'Reset workplane', icon: 'workplane', disabled: !ed.hasFrame, onClick: () => { ed.setFrame(null); this._updateBanner(); } },
      ], at);
      return;
    }
    const locked = ed.selectedNodes().every((x) => x.locked);
    popupMenu([
      { label: 'Copy', icon: 'copy', shortcut: 'Ctrl+C', onClick: () => ed.copy() },
      { label: 'Cut', icon: 'cut', shortcut: 'Ctrl+X', disabled: !movable.length, onClick: () => ed.cut() },
      { label: 'Paste', icon: 'paste', shortcut: 'Ctrl+V', disabled: !ed.clipboard, onClick: () => ed.paste() },
      { label: 'Duplicate', icon: 'duplicate', shortcut: 'Ctrl+D', onClick: () => ed.duplicate() },
      { label: 'Send to…', icon: 'folder', disabled: !!ed.editing, submenu: [
        ...this.tabs.filter(t => t.id !== this.designId).map(t => ({ label: t.name, icon: 'folder', onClick: () => this._sendToProject(t.id) })),
        { label: 'Craft', icon: 'folder', disabled: n!==1, onClick: () => this._sendToCraft() },
        ...(isDesktop?[{label:'Iris',icon:'export',onClick:()=>this.sendToIris()}]:[]),
        'sep', { label: 'New…', icon: 'plus', onClick: () => this._sendToProject(null) },
      ] },
      { label: 'Delete', icon: 'trash', shortcut: 'Del', disabled: !movable.length, onClick: () => ed.deleteSelection() },
      'sep',
      { label: 'Group', icon: 'group', shortcut: 'Ctrl+G', disabled: movable.length < 2, onClick: () => ed.group('union') },
      { label: 'Intersect', icon: 'intersect', shortcut: 'Ctrl+I', disabled: movable.length < 2, onClick: () => ed.group('intersect') },
      { label: 'Bundle', icon: 'bundle', shortcut: 'Ctrl+B', disabled: movable.length < 2, onClick: () => ed.group('bundle') },
      { label: 'Meld', icon: 'meld', disabled: !ed.canMeld(movable), onClick: () => ed.meld() },
      { label: 'Ungroup', icon: 'ungroup', shortcut: 'Ctrl+Shift+G', disabled: !hasGroup, onClick: () => ed.ungroup() },
      'sep',
      { label: 'Make solid', shortcut: 'S', disabled: !movable.length, onClick: () => ed.setHole(false) },
      { label: 'Make hole', shortcut: 'H', disabled: !movable.length, onClick: () => ed.setHole(true) },
      { label: 'Transparent', shortcut: 'T', checked: movable.length > 0 && movable.every((x) => x.transparent), disabled: !movable.length, onClick: () => ed.toggleTransparent() },
      'sep',
      { label: 'Align', icon: 'align', shortcut: 'L', disabled: !movable.length, onClick: () => ed.setTool('align') },
      { label: 'Mirror', icon: 'mirror', shortcut: 'M', disabled: !movable.length, onClick: () => ed.setTool('mirror') },
      { label: 'Plane to Plate', icon: 'drop', disabled: movable.length !== 1 || n !== 1, onClick: () => ed.beginPlaneToPlate() },
      { label: 'Drop to workplane', icon: 'drop', shortcut: 'D', disabled: !movable.length, onClick: () => ed.dropToWorkplane() },
      { label: 'Workplane on selection', icon: 'workplane', shortcut: 'Shift+W', onClick: () => { ed.workplaneAtSelection(); this._updateBanner(); } },
      'sep',
      { label: locked ? 'Unlock' : 'Lock', icon: locked ? 'unlock' : 'lock', shortcut: 'Ctrl+L', onClick: () => ed.toggleLock() },
      { label: 'Hide', icon: 'eyeOff', shortcut: 'Ctrl+H', onClick: () => ed.hideSelection() },
      { label: 'Rename…', icon: 'pencil', disabled: n !== 1, onClick: () => this.renameNode(ed.selectedNodes()[0]) },
      'sep',
      { label: 'Sculpt', icon: 'mesh', disabled: movable.length !== 1, onClick: () => this.meshPanel.enter('sculpt') },
      { label: 'Select faces', icon: 'select', disabled: movable.length !== 1, onClick: () => this.meshPanel.enter('select') },
      { label: 'Mesh tools…', icon: 'mesh', onClick: () => this.showSideTab('mesh') },
      'sep',
      { label: 'Create Rim', icon: 'rim', disabled: movable.length !== 1 || n !== 1, onClick: () => this.btn.rim.click() },
      { label: 'Fill', icon: 'fill', disabled: movable.length !== 1 || n !== 1 || movable[0]?.hole, onClick: () => this.btn.fill.click() },
      { label: 'Silhouette', icon: 'silhouette', disabled: movable.length !== 1 || n !== 1, onClick: () => this.btn.silhouette.click() },
      { label: 'Conform to Surface', icon: 'mesh', disabled: movable.length !== 1 || n !== 1, onClick: () => this.btn.conform.click() },
      { label: 'Align to Face', icon: 'faceAlignCentre', disabled: movable.length !== 1 || n !== 1, onClick: () => this.btn.faceAlign.click() },
      { label: 'Snap to Point', icon: 'snapPoint', disabled: movable.length !== 1 || n !== 1, onClick: () => this.btn.snapPoint.click() },
      { label: 'Fillet', icon: 'fillet', disabled: movable.length !== 1 || n !== 1, onClick: () => this.btn.fillet.click() },
      { label: 'Bend', icon: 'bend', disabled: movable.length !== 1, onClick: () => this.btn.bend.click() },
      'sep',
      { label: 'Save to Your Creations', icon: 'star', onClick: () => this.shapes.saveCreation() },
      { label: 'Details…', icon: 'stats', onClick: () => statsDialog(this) },
    ], at);
  }

  // ---------------------------------------------------------------- keyboard
  _pinShapeField(p,change){
    const select=h('select',{title:'Pin cross-section',onchange:e=>{p.params.shape=e.target.value;change();}},...[
      ['round','Circle'],['square','Square'],['pyramid','Cut-off pyramid'],['star','Star (8-point)']
    ].map(([value,label])=>h('option',{value,selected:(p.params.shape||'round')===value},label)));
    this.banner.append(h('label',{style:{whiteSpace:'nowrap'}},'Shape ',select));
  }
  showPinsMenu(){
    const ed=this.editor;
    if(ed.disabled||ed.busy||this.meshMode.active||ed.editing)return;
    const m=modal({title:'Pins',width:330});
    const choices=[
      ['Plane Cut Pins','pins','Create paired pins on matching split faces',()=>ed.beginPins(),ed.canPins()],
      ['Pin Transfer','pinTransfer','Create a rigid pattern on separate flat faces',()=>ed.beginPinTransfer(),ed.canPinTransfer()],
      ['Magnet Recesses','magnet','Cut one or more blind recesses on a flat face',()=>ed.beginPinTransfer('single'),ed.canPinTransfer()],
      ['Paired Magnets','magnet','Create one matching recess on each of two flat faces',()=>ed.beginPinTransfer('paired'),ed.canPinTransfer()],
      ['Magnet Transfer','magnet','Transfer a locked recess pattern to another object',()=>ed.beginPinTransfer('transfer'),ed.canPinTransfer()],
      ['Identify','eye','Highlight the linked socket or magnet recess',()=>ed.beginPinInspect('identify'),true],
      ['Preview','cube','Preview and accept the mating object position',()=>ed.beginPinInspect('preview'),true]
    ];
    for(const [label,ic,tip,run,enabled] of choices){
      const b=button({label,icon:ic,title:tip,onClick:()=>{
        m.close();if(this.section.on)this.section.set(false);if(this.meshPanel.sliceOn)this.meshPanel.setSlice(false);if(this.explode.on)this.explode.set(false);
        if(['pins','pinTransfer','pinInspect'].includes(ed.tool))ed.setTool('select');
        run();
      }});
      b.disabled=!enabled;b.style.width='100%';b.style.justifyContent='flex-start';
      m.body.append(h('div',{style:{marginBottom:'8px'}},b,h('div',{class:'insp-note'},tip)));
    }
    const allow=h('input',{type:'checkbox',checked:!!this.settings?.scaleMagnetRecesses,onchange:e=>this.patchSettings({scaleMagnetRecesses:e.target.checked})});
    m.body.append(h('label',{style:{display:'flex',gap:'6px',alignItems:'center'}},allow,'Allow magnet resizing'),h('div',{class:'insp-note'},'Off protects magnet dimensions by blocking resizing of magnet-bearing objects.'));
  }
  _rotatePinTransfer(delta) {
    const ed=this.editor,p=ed.pinTransfer;
    if(ed.tool!=='pinTransfer'||p?.stage!==3||ed.busy||ed.disabled)return false;
    p.angle=(Number.isFinite(p.angle)?p.angle:0)+delta;
    const field=this.banner.querySelector('[data-pin-transfer-angle]');
    if(field)field.value=p.angle;
    ed.refreshPinTransferPreview();
    return true;
  }
  _pinTransferArrow(e) {
    if(e.ctrlKey||e.metaKey||e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return false;
    return this._rotatePinTransfer((e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:5));
  }
  _key(e) {
    if (isGeordieShortcut(e)) {
      e.preventDefault(); e.stopPropagation();
      if (!e.repeat) {
        const on = toggleGeordie();
        const busy = this.viewEl.querySelector('.busy-pill');
        if (busy) busy.textContent = geordieMessage('Working…');
        toast(on ? 'Geordie Mode Activated' : 'Gan back te bein’ boring then.');
      }
      return;
    }
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (this.dashboard.isOpen) { if (e.key === 'Escape') this.dashboard.hide(); return; }
    if (this.viewMode === 'craft') return; // do not launch hidden 3D commands from Craft
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key.toLowerCase() === 'k' || (e.shiftKey && e.key.toLowerCase() === 'p'))) { e.preventDefault(); e.stopPropagation(); commandPalette(this); return; }
    // Ctrl+Tab steps through the open designs, in every workspace
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); this._tabAction(() => this.cycleTab(e.shiftKey ? -1 : 1)); return; }
    if (this._isFlat()) return; // these workspaces have their own shortcuts
    const ed = this.editor;
    const ctrl = e.ctrlKey || e.metaKey, shift = e.shiftKey;
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const done = () => { e.preventDefault(); e.stopPropagation(); };
    const voxel = this._isVoxel();

    if (this.meshMode.active) {
      // sculpting has its own undo and a few keys of its own; only view keys pass through
      const mode = this.meshMode;
      if (key === 'Escape') { done(); this.exitMeshMode(false); return; }
      if (key === 'Enter') { done(); this.exitMeshMode(true); return; }
      if (ctrl && key === 'z') { done(); if (shift) mode.redo(); else mode.undo(); return; }
      if (ctrl && key === 'y') { done(); mode.redo(); return; }
      if (!ctrl && (key === '[' || key === ']')) { done(); mode.setBrush({ size: Math.max(0.05, mode.brush.size * (key === ']' ? 1.15 : 1 / 1.15)) }); return; }
      if (ctrl && key === 'a' && mode.sub === 'select') { done(); mode.selectAll(); return; }
      if (!ctrl && key === 'i' && mode.sub === 'select') { done(); mode.selectInvert(); return; }
      if ((key === 'Delete' || key === 'Backspace') && mode.sub === 'select') { done(); mode.discard(); return; }
      if (ctrl || !['f', 'o', 'Home', '+', '=', '-', '_', '?', 'F1'].includes(key)) return;
    }

    // view + file shortcuts work in every mode
    if (ctrl && key === 's') { done(); this.saveNow(); return; }
    if (ctrl && key === 'o') { done(); this.openFile(); return; }
    if (ctrl && key === 'n') { done(); this._tabAction(() => this.newDesign()); return; }
    if (ctrl && key === 'w') { done(); this._tabAction(() => this.closeTab()); return; }
    if (ctrl && key === 'e') { done(); exportDialog(this); return; }
    if (!ctrl && key === 'f') { done(); this.fit(); return; }
    if (!ctrl && key === 'o') { done(); this.toggleProjection(); return; }
    if (key === 'Home') { done(); this.viewport.home(); return; }
    if (!ctrl && (key === '+' || key === '=')) { done(); this.viewport.zoomBy(0.8); return; }
    if (!ctrl && (key === '-' || key === '_')) { done(); this.viewport.zoomBy(1.25); return; }
    if (key === '?' || key === 'F1') { done(); shortcutsDialog(this); return; }
    if (voxel) { if (key === 'Escape') this.setViewMode('design'); return; }

    if (key === 'Escape') {
      done();
      if (ed.placing) ed.cancelPlace();
      else if (ed.tool !== 'select') ed.setTool('select');
      else if (this.meshPanel.overlay || this.meshPanel.result) { this.meshPanel.result = null; this.meshPanel.clearOverlay(); this.meshPanel.render(); }
      else if (ed.editing) ed.cancelGroup();
      else if (ed.ghostReveal) ed.toggleGhostReveal();
      else if (ed.selection.size) ed.clearSelection();
      return;
    }
    if(ed.tool==='texture'){if(key==='Enter'){if(ed.textureTool?.result)ed.textureTool.apply();else ed.textureTool?.preview();}done();return;}
    if(ed.tool==='lassoSplit'){
      if(key==='Backspace'||(ctrl&&key==='z'))ed.lassoSplit?.undoPoint();
      else if(key==='Enter'){const p=ed.lassoSplit;if(p?.closedPath)p.apply();else p?.close();}
      done();return;
    }
    if (this._pinTransferArrow(e)) { done(); return; }
    if (ed.tool === 'pinInspect' || ed.tool === 'pinTransfer' || ed.tool === 'pins' || ed.tool === 'faceThickness' || ed.tool === 'faceAlign' || ed.tool === 'planeToPlate' || ed.tool === 'conform' || ed.tool === 'silhouette' || ed.tool === 'plate' || ed.tool === 'rim' || ed.tool === 'fill') { done(); return; }
    if (key === 'Delete' || key === 'Backspace') { done(); ed.deleteSelection(); return; }
    if (key.startsWith('Arrow')) {
      done();
      const k = shift ? 10 : 1;
      if (ctrl) { if (key === 'ArrowUp') ed.nudge(0, 0, k); else if (key === 'ArrowDown') ed.nudge(0, 0, -k); return; }
      if (this.settings.arrowMovement !== 'workplane') {
        const camera = this.viewport.camera;
        const back = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).transformDirection(ed.frameInv);
        const screenRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).transformDirection(ed.frameInv);
        const screenUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1).transformDirection(ed.frameInv);
        const movement=ed.movementAxes();
        if(movement.local) for(const v of [back,screenRight,screenUp]) {const a=movement.axes.map(axis=>v.dot(axis));v.set(...a);}
        // Keep movement on the active movement plane, even from a side view.
        const down = back.setZ(0);
        if (down.lengthSq() < 1e-6) down.copy(screenUp).negate().setZ(0);
        down.normalize();
        const right = new THREE.Vector3(-down.y, down.x, 0);
        if (right.dot(screenRight) < 0) right.negate();
        const direction = key === 'ArrowLeft' ? right.negate() : key === 'ArrowRight' ? right : key === 'ArrowUp' ? down.negate() : down;
        // Snap the camera-relative direction to a single workplane axis.
        // Use the same tie-break for both arrow pairs so they stay perpendicular.
        const downUsesX = Math.abs(down.x) >= Math.abs(down.y);
        const vertical = key === 'ArrowUp' || key === 'ArrowDown';
        const useX = vertical ? downUsesX : !downUsesX;
        ed.nudge(useX ? Math.sign(direction.x) * k : 0, useX ? 0 : Math.sign(direction.y) * k, 0);
        return;
      }
      if (key === 'ArrowLeft') ed.nudge(-k, 0, 0); else if (key === 'ArrowRight') ed.nudge(k, 0, 0);
      else if (key === 'ArrowUp') ed.nudge(0, k, 0); else ed.nudge(0, -k, 0);
      return;
    }
    if (ctrl) {
      const map = {
        c: () => ed.copy(), x: () => ed.cut(), v: () => ed.paste(shift), d: () => ed.duplicate(),
        z: () => (shift ? ed.redo() : ed.undo()), y: () => ed.redo(), a: () => ed.selectAll(),
        g: () => (shift ? ed.ungroup() : ed.group('union')), i: () => ed.group('intersect'), b: () => ed.group('bundle'),
        l: () => ed.toggleLock(), h: () => (shift ? ed.showAll() : ed.hideSelection()),
      };
      if (map[key]) { done(); map[key](); }
      return;
    }
    if (e.altKey) return;
    const map = {
      v: () => ed.toggleGhostReveal(),
      w: () => { if (shift) { ed.workplaneAtSelection(); this._updateBanner(); } else ed.setTool('workplane'); },
      r: () => ed.setTool('ruler'), n: () => ed.setTool('note'), l: () => ed.setTool('align'), m: () => ed.setTool('mirror'),
      x: () => this.section.toggle(), u: () => this.measureTool(),
      c: () => ed.toggleCruise(), d: () => ed.dropToWorkplane(), s: () => ed.setHole(false), h: () => ed.setHole(true), t: () => ed.toggleTransparent(),
    };
    if (map[key]) { done(); map[key](); }
  }
}
