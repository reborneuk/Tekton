// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
// Modified for Tekton v1.79: branding and upstream update notice.
// Dialogs: settings, grid, export, shortcuts, statistics, pattern, notes.
import { h, modal, button, toast, clear } from './dom.js';
import { platform, isDesktop } from '../platform.js';
import { EXPORT_FORMATS } from '../core/io.js';
import { formatLength } from '../view/gizmo.js';
import { countShapes } from '../core/doc.js';
import { printCheckDialog } from './printdialog.js';

const toggle = (checked, onChange) => {
  const input = h('input', { type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'switch' }, input, h('i'));
};
const row = (title, hint, control) => h('div', { class: 'set-row' }, h('div', { class: 'set-text' }, title, hint ? h('small', {}, hint) : null), control);

export async function settingsDialog(app) {
  const s = app.settings;
  const m = modal({ title: 'Settings', width: 620 });
  const gpu = await platform.gpuInfo();
  const renderer = app.viewport.gpuName();
  const software = /swiftshader|llvmpipe|software|basic render/i.test(renderer || '');
  const gpuOn = s.gpu !== 'off';
  let pendingRestart = false;
  const restartNote = h('div', { class: 'insp-note', style: { display: 'none' } }, 'Restart DabbleCAD to apply this change. ',
    button({ label: 'Restart now', cls: 'btn-primary', onClick: async () => { if (await app.confirmLeaveAll()) platform.relaunch(); } }));
  const needRestart = () => { pendingRestart = true; restartNote.style.display = ''; };

  const themeSeg = h('div', { class: 'segmented' });
  const themeBtn = (id, label) => {
    const b = button({ label, cls: s.theme === id ? 'active' : '', onClick: () => { app.setTheme(id); [...themeSeg.children].forEach((c) => c.classList.toggle('active', c === b)); } });
    return b;
  };
  themeSeg.append(themeBtn('system', 'System'), themeBtn('dark', 'Dark'), themeBtn('light', 'Light'));

  const gpuSel = h('select', { class: 'select' },
    h('option', { value: 'auto' }, 'Use GPU when available (recommended)'),
    h('option', { value: 'off' }, 'Software rendering (CPU only)'));
  gpuSel.value = gpuOn ? 'auto' : 'off';
  gpuSel.addEventListener('change', () => { app.patchSettings({ gpu: gpuSel.value }); needRestart(); });

  const status = !gpu.hardwareAcceleration
    ? h('span', { class: 'gpu-warn' }, 'Software rendering is active (GPU acceleration is turned off).')
    : software
      ? h('span', { class: 'gpu-warn' }, 'No usable GPU was detected, so DabbleCAD is rendering on the CPU.')
      : h('span', { class: 'gpu-ok' }, 'GPU acceleration is active.');
  const range = (key, min, max, step) => {
    const input = h('input', { type: 'range', min, max, step, value: s[key] });
    input.addEventListener('input', () => app.patchSettings({ [key]: parseFloat(input.value) }));
    return input;
  };

  const arrowRadio = (value, label) => h('label', { style: { display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' } },
    h('input', { type: 'radio', name: 'arrow-movement', value, checked: (s.arrowMovement === 'workplane' ? 'workplane' : 'view') === value,
      onchange: (e) => { if (e.target.checked) app.patchSettings({ arrowMovement: value }); } }), label);
  const arrowOptions = h('div', { role: 'radiogroup', 'aria-label': 'Arrow key movement', style: { display: 'grid', gap: '6px' } },
    arrowRadio('view', 'Relative to view'), arrowRadio('workplane', 'Relative to workplane'));

  // Downloads folder: where exported models, G-code and pictures go
  const downloadsNote = h('span', {}, 'Where exported models, G-code and pictures are saved.');
  const clearDownloads = button({ label: 'Use default', cls: 'btn-ghost', title: 'Go back to your computer\'s Downloads folder', onClick: async () => { await app.patchSettings({ downloadDir: '' }); showDownloads(); } });
  const showDownloads = async () => {
    const info = isDesktop ? await platform.downloadsInfo() : null;
    if (!info) return;
    downloadsNote.textContent = info.chosen ? info.chosen : `Not set: exports start in ${info.folder || 'your Downloads folder'}, or wherever you saved last.`;
    clearDownloads.style.display = info.chosen ? '' : 'none';
  };
  const downloadsRow = row('Downloads folder', downloadsNote, h('div', { class: 'set-btns' },
    button({ label: 'Choose…', icon: 'folder', cls: 'btn-outline', onClick: async () => { const p = await platform.pickFolder({ title: 'Choose where downloads go' }); if (p) { await app.patchSettings({ downloadDir: p }); toast('Downloads folder set'); showDownloads(); } } }),
    button({ label: 'Open', cls: 'btn-ghost', onClick: () => platform.openDownloads() }),
    clearDownloads));
  showDownloads();

  m.body.append(
    h('div', { class: 'set-group' }, h('h4', {}, 'Appearance'),
      row('Theme', 'DabbleCAD starts in dark mode; switch to light any time.', themeSeg),
      row('Shadows', 'Soft shadows on the workplane.', toggle(s.shadows !== false, (v) => app.patchSettings({ shadows: v }))),
      row('Show edges', 'Draw outline edges on every shape.', toggle(!!s.edges, (v) => app.patchSettings({ edges: v }))),
      row('Dimension labels', 'Show editable sizes next to the selection.', toggle(s.showDims !== false, (v) => app.patchSettings({ showDims: v })))),
    h('div', { class: 'set-group' }, h('h4', {}, 'Graphics'),
      row('Rendering', 'Changing this needs a restart.', gpuSel),
      h('div', { class: 'gpu-box' }, status, h('br'), 'Renderer: ' + (renderer || 'unknown'),
        s.gpuAutoDisabled ? [h('br'), 'GPU acceleration was switched off automatically after the graphics driver crashed.'] : null),
      row('Anti-aliasing', 'Smoother edges; turn off on slow machines. Needs a restart.', toggle(s.antialias !== false, (v) => { app.patchSettings({ antialias: v }); needRestart(); })),
      restartNote),
    h('div', { class: 'set-group' }, h('h4', {}, 'Navigation'),
      row('Orbit speed', 'Right-drag (or Ctrl + left-drag) to orbit.', range('orbitSpeed', 0.3, 2.5, 0.1)),
      row('Zoom speed', 'Scroll to zoom toward the cursor.', range('zoomSpeed', 0.3, 2.5, 0.1)),
      row('Invert zoom direction', null, toggle(!!s.zoomInvert, (v) => app.patchSettings({ zoomInvert: v }))),
      row('Arrow key movement', 'Move towards the viewer or along fixed workplane axes.', arrowOptions)),
    h('div', { class: 'set-group' }, h('h4', {}, 'Files'),
      row('Auto-save', 'Designs are saved to your library as you work.', toggle(s.autosave !== false, (v) => app.patchSettings({ autosave: v }))),
      row('Version history', 'Keeps an earlier copy of a design every ten minutes or so while you work, so you can go back. Open it with the clock button beside the design name.', toggle(s.versions !== false, (v) => app.patchSettings({ versions: v }))),
      isDesktop ? row('Design library', 'Where DabbleCAD keeps your designs.', button({ label: 'Open folder', icon: 'folder', cls: 'btn-outline', onClick: () => platform.openDesignsFolder() })) : null,
      isDesktop ? downloadsRow : null,
      isDesktop ? row('Ask where to save each time', 'Off saves exports straight into the downloads folder without asking. Nothing is overwritten: a second "part.stl" becomes "part (2).stl".', toggle(s.askWhereToSave !== false, (v) => app.patchSettings({ askWhereToSave: v }))) : null),
    isDesktop ? h('div', { class: 'set-group' }, h('h4', {}, '3D printing'),
      row('Slicer', s.slicerPath ? s.slicerPath : 'Not set: "Open in slicer" uses whatever app opens 3MF files on this computer.', h('div', { class: 'set-btns' },
        button({ label: 'Choose…', cls: 'btn-outline', onClick: async () => { const p = await platform.pickApp(); if (p) { app.patchSettings({ slicerPath: p }); toast('Slicer set'); m.close(); settingsDialog(app); } } }),
        s.slicerPath ? button({ label: 'Clear', cls: 'btn-ghost', onClick: () => { app.patchSettings({ slicerPath: '' }); m.close(); settingsDialog(app); } }) : null)),
      row('Iris folder',s.irisFolder||'Choose the Iris installation folder.',button({label:'Choose…',cls:'btn-outline',onClick:async()=>{if(await app.chooseIrisFolder()){m.close();settingsDialog(app);}}})),
      row('Send to slicer as STL', 'Off sends 3MF, which keeps colours and separate parts.', toggle(s.slicerFormat === 'stl', (v) => app.patchSettings({ slicerFormat: v ? 'stl' : '3mf' })))) : null,
    isDesktop ? h('div', { class: 'set-group' }, h('h4', {}, 'Updates'),
      row('Upstream updates disabled', 'Tekton updates are managed separately from DabbleCAD.')) : null,
    h('div', { class: 'set-group' }, h('h4', {}, 'About'),
      row(`Tekton v2.00`, 'Based on DabbleCAD 2.4.3 by DJMcNewgent · Apache License 2.0.', button({ label: 'About', icon: 'info', cls: 'btn-outline', onClick: () => aboutDialog(app) }))));
  void pendingRestart;
}

const BED_PRESETS = [
  ['Default', 200, 200], ['Bambu Lab A1 mini', 180, 180], ['Bambu Lab X1 / P1 / A1', 256, 256], ['Prusa MK4 / MK3S+', 250, 210],
  ['Prusa MINI+', 180, 180], ['Prusa XL', 360, 360], ['Creality Ender 3', 220, 220], ['Creality K1', 220, 220], ['Creality Ender 5 Plus', 350, 350],
  ['Anycubic Kobra 2', 220, 220], ['Elegoo Neptune 4', 225, 225], ['Ultimaker S5', 330, 240], ['MakerBot Replicator+', 295, 195],
  ['Glowforge (laser bed)', 495, 279], ['Large', 500, 500], ['Extra large', 1000, 1000],
];

export function gridDialog(app) {
  const ed = app.editor;
  const wp = ed.doc.workplane;
  const m = modal({ title: 'Edit Grid', width: 440 });
  const visible = h('input', { type: 'checkbox' });
  visible.checked = wp.gridVisible !== false;
  const gridLabel = h('input', { class: 'input', type: 'text', value: wp.gridLabel ?? 'Workplane' });
  const units = h('select', { class: 'select' }, h('option', { value: 'mm' }, 'Millimeters'), h('option', { value: 'in' }, 'Inches'), h('option', { value: 'brick' }, 'Bricks'));
  units.value = wp.units;
  const preset = h('select', { class: 'select' }, h('option', { value: '' }, 'Custom'), BED_PRESETS.map(([name, w, l], i) => h('option', { value: i }, `${name} (${w} × ${l} mm)`)));
  const hit = BED_PRESETS.findIndex(([, w, l]) => w === wp.width && l === wp.length);
  preset.value = hit >= 0 ? String(hit) : '';
  const width = h('input', { class: 'input', type: 'number', min: 10, max: 2000, step: 1, value: wp.width });
  const length = h('input', { class: 'input', type: 'number', min: 10, max: 2000, step: 1, value: wp.length });
  preset.addEventListener('change', () => { const p = BED_PRESETS[+preset.value]; if (preset.value !== '' && p) { width.value = p[1]; length.value = p[2]; } });
  for (const i of [width, length]) i.addEventListener('input', () => { preset.value = ''; });
  m.body.append(
    h('label', { class: 'row' }, visible, h('span', {}, 'Show grid')),
    h('label', { class: 'field' }, h('span', {}, 'Grid label'), gridLabel),
    h('label', { class: 'field' }, h('span', {}, 'Units'), units),
    h('label', { class: 'field' }, h('span', {}, 'Presets'), preset),
    h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Width (mm)'), width), h('label', { class: 'field' }, h('span', {}, 'Length (mm)'), length)),
    h('div', { class: 'modal-actions' },
      button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Update Grid', cls: 'btn-primary', onClick: () => {
        const w = Math.min(2000, Math.max(10, parseFloat(width.value) || 200)), l = Math.min(2000, Math.max(10, parseFloat(length.value) || 200));
        ed.setWorkplane({ units: units.value, width: w, length: l, gridVisible: visible.checked, gridLabel: gridLabel.value });
        app.refreshGridBar();
        app.viewport.home();
        m.close();
      } })));
}

// Tekton v1.64: direct slicer export, using the existing model exporters.
export function slicerDialog(app) {
  const m = modal({ title: 'Send to slicer', width: 460 });
  let selectedOnly = app.editor.selection.size > 0;
  let format = app.settings.slicerFormat === 'stl' ? 'stl' : '3mf';
  let executable = app.settings.slicerPath || '';
  const radio = (name, label, checked, change, disabled = false) => h('label', { class: 'check' },
    h('input', { type: 'radio', name, checked, disabled, onChange: change }), label);
  const location = h('div', { class: 'insp-note', style: { overflowWrap: 'anywhere' } }, executable || 'No slicer configured');
  m.body.append(h('div', { class: 'field' }, h('span', {}, 'Include'),
    radio('slicer-scope', 'Selected visible solids', selectedOnly, () => { selectedOnly = true; }, !app.editor.selection.size),
    radio('slicer-scope', 'All visible solids on this workplane', !selectedOnly, () => { selectedOnly = false; })),
    h('div', { class: 'field' }, h('span', {}, 'Format'),
      radio('slicer-format', '3MF (colours and separate parts)', format === '3mf', () => { format = '3mf'; }),
      radio('slicer-format', 'STL', format === 'stl', () => { format = 'stl'; })),
    location, button({ label: 'Browse…', cls: 'btn-outline', onClick: async () => {
      const p = await platform.pickApp(); if (p) { executable = p; location.textContent = p; }
    } }),
    h('div', { class: 'insp-note' }, 'Hidden shapes and standalone holes are excluded, as with normal export.'),
    h('div', { class: 'modal-actions' }, button({ label: 'Send to slicer', cls: 'btn-primary', onClick: async () => {
      if (!executable) { toast('Choose your slicer executable first.', 'warn'); return; }
      const patch = { slicerPath: executable, slicerFormat: format };
      try { await platform.setSettings(patch); Object.assign(app.settings, patch); }
      catch (err) { toast(String(err), 'warn'); return; }
      m.close(); await app.openInSlicer(selectedOnly, { requireSlicer: true });
    } })));
}

export function exportDialog(app) {
  const ed = app.editor;
  const m = modal({ title: 'Download', width: 520 });
  let selectedOnly = ed.selection.size > 0;
  let fuse = true;
  let parts = false;
  const seg = h('div', { class: 'segmented' });
  const all = button({ label: 'Everything in the design', cls: selectedOnly ? '' : 'active', onClick: () => set(false) });
  const sel = button({ label: 'The selected shapes', cls: selectedOnly ? 'active' : 'disabled', onClick: () => set(true) });
  const set = (v) => { v = v && ed.selection.size > 0; selectedOnly = v; all.classList.toggle('active', !v); sel.classList.toggle('active', v); };
  seg.append(all, sel);
  const grid = h('div', { class: 'format-grid' });
  for (const f of EXPORT_FORMATS) {
    const b = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, '.' + f.id.toUpperCase()), h('small', {}, f.hint));
    b.addEventListener('click', async () => {
      if (parts && f.id === 'svg') { toast('The SVG outline is always one drawing. Untick “A separate file for each part” for SVG.', 'warn', 5000); return; }
      m.close(); await app.exportAs(f.id, selectedOnly, { fuse, parts });
    });
    grid.append(b);
  }
  const shot = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, '.PNG'), h('small', {}, 'Picture of the current view'));
  shot.addEventListener('click', async () => { m.close(); await app.exportScreenshot(); });
  const file = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, '.DABBLE'), h('small', {}, 'Editable DabbleCAD design file'));
  file.addEventListener('click', async () => { m.close(); await app.saveCopy(); });
  const drawPdf = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, 'Drawing .PDF'), h('small', {}, 'Top, front and side views with sizes, to print'));
  drawPdf.addEventListener('click', async () => { m.close(); await app.exportDrawing('pdf', selectedOnly); });
  const drawSvg = h('button', { class: 'format-btn', type: 'button' }, h('b', {}, 'Drawing .SVG'), h('small', {}, 'The same drawing, for editing'));
  drawSvg.addEventListener('click', async () => { m.close(); await app.exportDrawing('svg', selectedOnly); });
  grid.append(shot, file, drawPdf, drawSvg);
  m.body.append(h('div', { class: 'field' }, h('span', {}, 'Include'), seg), h('div', { class: 'field' }, h('span', {}, 'Format'), grid),
    h('label', { class: 'check' }, (() => { const cb = h('input', { type: 'checkbox', checked: true }); cb.addEventListener('change', () => { fuse = cb.checked; }); return cb; })(), 'Fuse overlapping shapes into one solid (STL)'),
    h('label', { class: 'check', title: 'Each shape or group is saved as its own file, moved to the middle of the plate and set down on it. The files come together in one .zip.' }, (() => { const cb = h('input', { type: 'checkbox' }); cb.addEventListener('change', () => { parts = cb.checked; }); return cb; })(), 'A separate file for each part (STL, 3MF, OBJ or GLB, in one .zip)'),
    h('div', { class: 'insp-note' }, 'Holes are never exported on their own. Hidden shapes are skipped. Sizes are in millimetres.'),
    h('div', { class: 'modal-actions' },
      button({ label: 'Print check', icon: 'stats', cls: 'btn-outline', title: 'Look for problems before you print', onClick: () => { m.close(); printCheckDialog(app, { selectedOnly }); } }),
      isDesktop ? button({ label: 'Open in slicer', icon: 'export', cls: 'btn-outline', title: 'Send the design straight to your slicer', onClick: () => { m.close(); app.openInSlicer(selectedOnly); } }) : null));
}

const SHORTCUTS = [
  ['Viewing', [['Orbit', 'Right-drag  ·  Ctrl + drag'], ['Pan', 'Middle-drag  ·  Shift + right-drag'], ['Zoom', 'Scroll  ·  + / −'], ['Fit view to selection', 'F'], ['Home view', 'Home'], ['Perspective / orthographic', 'O']]],
  ['Moving shapes', [['Move on workplane (view or fixed axes)', 'Arrow keys'], ['Move along Z', 'Ctrl + ↑ / ↓'], ['Move ×10', 'Shift + arrows'], ['Constrain to one axis', 'Shift + drag'], ['Drag a copy', 'Alt + drag'], ['Drop to workplane', 'D'], ['Cruise (snap onto shapes)', 'C']]],
  ['Resizing and rotating', [['Uniform scale', 'Shift + handle'], ['Scale from centre', 'Midpoint handle or Alt + handle'], ['Rotate in 45° steps', 'Shift + rotate'], ['Type a size', 'Click a dimension (Shift: uniform, Alt: centre)'], ['Type a sum or a unit in any size box', '25.4*2  ·  1/4in']]],
  ['Shape properties', [['Solid', 'S'], ['Hole', 'H'], ['Transparent', 'T'], ['Lock / unlock', 'Ctrl + L'], ['Hide', 'Ctrl + H'], ['Show all', 'Ctrl + Shift + H']]],
  ['Tools', [['Workplane', 'W'], ['Workplane on selection', 'Shift + W'], ['Ruler', 'R'], ['Notes', 'N'], ['Section view', 'X'], ['Measure two points', 'U'], ['Align', 'L'], ['Mirror', 'M'], ['Cancel tool', 'Esc']]],
  ['Mesh tools (sculpt and select faces)', [['Sculpt / select', 'Drag on the shape'], ['Smooth while sculpting', 'Shift + drag'], ['Reverse the brush', 'Alt + drag'], ['Remove faces from the selection', 'Shift + drag'], ['Select a connected piece', 'Double-click'], ['Brush size', '[  ·  ]'], ['Undo / redo a stroke', 'Ctrl + Z / Ctrl + Y'], ['Delete selected faces', 'Del'], ['Done / Cancel', 'Enter / Esc']]],
  ['Commands', [['Search every command, shape and design', 'Ctrl + K'], ['Copy / Cut / Paste', 'Ctrl + C / X / V'], ['Paste in place', 'Ctrl + Shift + V'], ['Duplicate and repeat', 'Ctrl + D'], ['Delete', 'Del'], ['Undo / Redo', 'Ctrl + Z / Ctrl + Y'], ['Select all', 'Ctrl + A'],
    ['New design in a new tab', 'Ctrl + N'], ['Next / previous open design', 'Ctrl + Tab / Ctrl + Shift + Tab'], ['Close the design\'s tab', 'Ctrl + W'],
    ['Group (union)', 'Ctrl + G'], ['Intersect group', 'Ctrl + I'], ['Bundle', 'Ctrl + B'], ['Ungroup', 'Ctrl + Shift + G'], ['Add to / remove from selection', 'Shift + click'], ['Box select', 'Drag on empty space']]],
];

const megabytes = (n) => (n / 1048576).toFixed(n > 10485760 ? 0 : 1) + ' MB';
let progressHooked = false, onProgress = null;

/** Check for updates: reports the result, then downloads, verifies and installs on request. */
export function updateDialog(app, known = null) {
  const m = modal({ title: 'Updates', width: 520, onClose: () => { onProgress = null; } });
  const status = h('div', { class: 'update-status' });
  const detail = h('div', { class: 'insp-note' });
  const bar = h('div', { class: 'update-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', style: { display: 'none' } }, h('i'));
  const actions = h('div', { class: 'modal-actions' });
  m.body.append(status, detail, bar, actions);
  const setActions = (...btns) => { clear(actions); actions.append(...btns.filter(Boolean)); };
  const closeBtn = (label = 'Close') => button({ label, cls: 'btn-outline', onClick: () => m.close() });
  if (!progressHooked) { progressHooked = true; platform.onUpdateProgress((p) => { if (onProgress) onProgress(p); }); }

  async function check() {
    status.textContent = 'Checking GitHub for a newer version…';
    detail.textContent = ''; setActions(closeBtn('Cancel'));
    const u = await platform.checkUpdate({ manual: true }).catch((err) => ({ status: 'error', error: String(err) }));
    show(u);
  }
  function show(u) {
    if (!u || u.status === 'error') {
      status.textContent = 'Could not check for updates';
      detail.textContent = (u && u.error ? u.error + '. ' : '') + 'Check your internet connection and try again.';
      setActions(closeBtn(), button({ label: 'Try again', cls: 'btn-primary', onClick: check }));
    } else if (u.status === 'current') {
      status.textContent = `You have the latest version (${u.current}).`;
      detail.textContent = '';
      setActions(closeBtn('OK'));
    } else {
      status.textContent = `DabbleCAD ${u.latest} is available. You have ${u.current}.`;
      const what = { install: 'It will be installed over this copy and the app will restart.', appimage: 'It will replace this AppImage and the app will restart.', open: 'The disk image will open so you can drag the new app into Applications.', reveal: 'The download will be shown in its folder so you can replace this copy.' }[u.mode] || '';
      detail.textContent = u.canInstall ? `${u.size ? megabytes(u.size) + ' download. ' : ''}${what} Your designs and settings stay where they are.` : 'There is no automatic download for this computer. Open the release page to get it.';
      setActions(closeBtn('Later'),
        button({ label: 'What is new', cls: 'btn-outline', onClick: () => platform.openExternal(u.url) }),
        u.canInstall ? button({ label: u.mode === 'install' || u.mode === 'appimage' ? 'Download and install' : 'Download', cls: 'btn-primary', onClick: () => download(u) }) : null);
    }
  }
  async function download(u) {
    status.textContent = `Downloading DabbleCAD ${u.latest}…`;
    detail.textContent = 'Starting…'; bar.style.display = ''; bar.firstChild.style.width = '0%';
    setActions();
    onProgress = (p) => {
      const pct = p.total ? Math.min(100, Math.round((p.received / p.total) * 100)) : 0;
      bar.firstChild.style.width = pct + '%'; bar.setAttribute('aria-valuenow', String(pct));
      detail.textContent = p.total ? `${megabytes(p.received)} of ${megabytes(p.total)}` : megabytes(p.received);
    };
    const res = await platform.downloadUpdate();
    onProgress = null; bar.style.display = 'none';
    if (!res || !res.ok) {
      status.textContent = 'The update could not be downloaded';
      detail.textContent = (res && res.error ? res.error + '. ' : '') + 'Nothing was changed.';
      setActions(closeBtn(), button({ label: 'Open the release page', cls: 'btn-outline', onClick: () => platform.openExternal(u.url) }), button({ label: 'Try again', cls: 'btn-primary', onClick: () => download(u) }));
      return;
    }
    status.textContent = 'Downloaded and verified. Saving your work…';
    detail.textContent = '';
    // the installer restarts the app without the usual "save changes?" step, so settle unsaved work first
    if (!(await app.confirmLeaveAll())) {
      status.textContent = 'The update was not installed';
      detail.textContent = 'Your design has unsaved changes. Save it (Ctrl+S), then choose Update again.';
      setActions(closeBtn());
      return;
    }
    const done = await platform.installUpdate();
    if (!done || !done.ok) {
      status.textContent = 'The update could not be started';
      detail.textContent = (done && done.error ? done.error + '. ' : '') + (done && done.file ? 'The download is at ' + done.file : '');
      setActions(closeBtn());
    } else if (done.quitting) {
      status.textContent = `Installing DabbleCAD ${u.latest}. The app will close and reopen in a moment.`;
    } else {
      status.textContent = done.dryRun ? 'Update verified (test run: not installed).' : done.mode === 'open' ? 'The new version is open. Drag it into Applications, then reopen DabbleCAD.' : 'The new version is in your downloads folder for this update.';
      detail.textContent = done.file || '';
      setActions(closeBtn('OK'));
    }
  }
  if (known && known.status === 'available') show(known); else check();
  return m;
}

const WELCOME = [
  ['Welcome to DabbleCAD', 'Build things for 3D printing by combining simple shapes. This short guide covers the basics; it takes about a minute.', [
    'Everything runs on this computer. Your designs are saved here automatically.',
    'You can reopen this guide any time from the ? button in the top bar.']],
  ['1. Put a shape on the workplane', null, [
    'Drag a shape from the panel on the right onto the grid, or click it and then click where you want it.',
    'Sketch lets you draw an exact outline with typed sizes. Generators make real-size bolts, nuts, hinges and boxes.']],
  ['2. Move, size and turn it', null, [
    'Drag a shape to move it. Drag the white squares to resize; click a size label to type an exact number.',
    'Drag the black cone to lift it off the workplane, and the curved arrows to rotate.',
    'Arrow keys nudge the selection. Ctrl + Z undoes anything.']],
  ['3. Look around', null, [
    'Right-drag to orbit, middle-drag (or Shift + right-drag) to pan, scroll to zoom.',
    'Press F to zoom to the selection, or click a face of the cube in the top-left corner.']],
  ['4. Cut holes and join parts', null, [
    'Select a shape and choose Hole to turn it into a cutting tool.',
    'Select the hole together with a solid and press Group: the hole is cut out and the parts become one.',
    'Double-click a group to change its parts later, or press Ungroup to split it again.',
    'The Mesh tools tab on the right sculpts, repairs, hollows and analyses any shape or imported model.']],
  ['5. Print it', null, [
    'Press Export. Print check looks for problems such as parts floating in mid-air or walls too thin to print.',
    'Save an STL or 3MF for your slicer, or send it straight there with Open in slicer.',
    'The Laser tab at the top has its own workspace for cutting, engraving and depth maps.']],
];

export function welcomeDialog(app) {
  let step = 0;
  const m = modal({ title: 'Getting started', width: 560, onClose: () => { if (app.settings.welcomeSeen !== true) app.patchSettings({ welcomeSeen: true }); } });
  const body = h('div', { class: 'welcome-step' });
  const dots = h('div', { class: 'welcome-dots', 'aria-hidden': 'true' });
  const back = button({ label: 'Back', cls: 'btn-outline', onClick: () => { step -= 1; render(); } });
  const next = button({ label: 'Next', cls: 'btn-primary', onClick: () => { if (step === WELCOME.length - 1) m.close(); else { step += 1; render(); } } });
  function render() {
    const [title, intro, points] = WELCOME[step];
    clear(body);
    body.append(h('h3', {}, title), ...(intro ? [h('p', {}, intro)] : []), h('ul', {}, points.map((p) => h('li', {}, p))));
    clear(dots);
    WELCOME.forEach((_, i) => dots.append(h('i', { class: i === step ? 'on' : '' })));
    back.style.visibility = step ? '' : 'hidden';
    next.querySelector('.btn-label').textContent = step === WELCOME.length - 1 ? 'Start designing' : 'Next';
    m.el.setAttribute('aria-label', 'Getting started: ' + title);
  }
  m.body.append(body, h('div', { class: 'modal-actions' }, dots, back, next));
  render();
  return m;
}

export function shortcutsDialog(app) {
  const m = modal({ title: 'Keyboard and mouse shortcuts', width: 760 });
  if (app) m.body.append(h('div', { style: { marginBottom: '12px' } }, button({ label: 'Show the getting-started guide', cls: 'btn-outline', onClick: () => { m.close(); welcomeDialog(app); } })));
  m.body.append(h('div', { class: 'shortcut-cols' }, SHORTCUTS.map(([title, rows]) =>
    h('div', { class: 'shortcut-group' }, h('h4', {}, title), rows.map(([a, b]) => h('div', { class: 'shortcut-row' }, h('span', {}, a), h('span', { class: 'kbd' }, b)))))));
}

export function statsDialog(app) {
  const ed = app.editor;
  const sel = ed.selectedNodes();
  const nodes = (sel.length ? sel : ed.doc.nodes).filter((n) => !n.hidden);
  const m = modal({ title: sel.length ? 'Selection details' : 'Design details', width: 420 });
  const u = ed.units;
  const b = ed.bounds(nodes);
  const info = ed.measureNodes(nodes);
  const cm3 = info.volume / 1000;
  const size = b.isEmpty() ? '—' : `${formatLength(b.max.x - b.min.x, u)} × ${formatLength(b.max.y - b.min.y, u)} × ${formatLength(b.max.z - b.min.z, u)} ${u === 'brick' ? 'bricks' : u}`;
  const rows = [
    ['Objects', nodes.length], ['Primitive shapes', countShapes(nodes)], ['Triangles', info.triangles.toLocaleString()],
    ['Bounding size (W × L × H)', size], ['Volume', cm3.toFixed(2) + ' cm³'], ['Surface area', (info.area / 100).toFixed(2) + ' cm²'],
    ['Weight in PLA (solid)', (cm3 * 1.24).toFixed(1) + ' g'], ['Weight in PETG (solid)', (cm3 * 1.27).toFixed(1) + ' g'], ['Weight in ABS (solid)', (cm3 * 1.04).toFixed(1) + ' g'],
  ];
  m.body.append(h('div', { class: 'stat-grid' }, rows.flatMap(([k, v]) => [h('span', {}, k), h('span', {}, String(v))])),
    h('p', { class: 'insp-note', style: { marginTop: '14px' } }, 'Holes are ignored. Overlapping ungrouped shapes are counted separately; group them for an exact volume. Weights assume 100% infill.'));
}

// Keep the distribution panel's movement local to this dialog.
function positionDistributionPanel(m, app) {
  const el = m.el, head = el.querySelector('.modal-head');
  const backdrop = el.parentElement;
  backdrop.style.padding = '0';
  Object.assign(el.style, { position: 'absolute', maxWidth: 'calc(100% - 16px)', maxHeight: 'calc(100% - 16px)' });
  Object.assign(head.style, { cursor: 'move', touchAction: 'none', userSelect: 'none', padding: '6px 8px 6px 12px' });
  const clamp = (x, y) => {
    const r = el.getBoundingClientRect();
    el.style.left = Math.max(8, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
    el.style.top = Math.max(8, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
  };
  const saved = app.settings.distributePanelPosition;
  const r = el.getBoundingClientRect();
  clamp(Number.isFinite(saved?.x) ? saved.x : (window.innerWidth-r.width)/2,
    Number.isFinite(saved?.y) ? saved.y : (window.innerHeight-r.height)/2);
  let drag = null;
  head.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button')) return;
    const r = el.getBoundingClientRect();
    drag = { id:e.pointerId, x:e.clientX-r.left, y:e.clientY-r.top };
    head.setPointerCapture(e.pointerId); e.preventDefault();
  });
  head.addEventListener('pointermove', e => {
    if (drag?.id === e.pointerId) clamp(e.clientX-drag.x,e.clientY-drag.y);
  });
  const finish = e => {
    if (drag?.id !== e.pointerId) return;
    drag = null;
    const r = el.getBoundingClientRect();
    app.patchSettings({ distributePanelPosition: { x:r.left, y:r.top } });
  };
  head.addEventListener('pointerup', finish);
  head.addEventListener('pointercancel', finish);
  head.addEventListener('lostpointercapture', finish);
  const resize = () => { const r=el.getBoundingClientRect(); clamp(r.left,r.top); };
  const observer = new ResizeObserver(resize); observer.observe(el); observer.observe(backdrop);
  return () => observer.disconnect();
}

export function distributeDialog(app) {
  const ed = app.editor;
  if (ed.movableNodes().length < 2) { toast('Select at least two unlocked objects'); return; }
  let cleanup = () => {};
  const m = modal({ title: 'Distribute', width: 310, onClose: () => cleanup() });
  Object.assign(m.body.style,{padding:'10px 12px 12px'});
  const paths = {
    x:'M3 12h18M3 12l4-4M3 12l4 4M21 12l-4-4M21 12l-4 4',
    y:'M5 19 19 5M5 19v-6M5 19h6M19 5v6M19 5h-6',
    z:'M12 3v18M12 3 8 7M12 3l4 4M12 21l-4-4M12 21l4-4',
    gaps:'M2 6h4v12H2zM10 4h5v16h-5zM19 7h3v10h-3zM6 12h4M15 12h4',
    centres:'M2 7h4v10H2zM9 5h6v14H9zM18 8h4v8h-4zM4 2v3M12 2v3M20 2v3M4 19v3M12 19v3M20 19v3',
    fixed:'M2 5h5v14H2zM17 5h5v14h-5zM8 12h8M8 12l2-2M8 12l2 2M16 12l-2-2M16 12l-2 2',
    first:'M3 3v18M6 7h5v10H6zM15 7h6v10h-6z',
    last:'M21 3v18M3 7h6v10H3zM13 7h5v10h-5z'
  };
  const field = (label,control)=>h('div',{class:'field'},h('span',{},label),control);
  const choices = (options, initial, changed=()=>{}) => {
    const el=h('div',{style:{display:'flex',gap:'5px'},role:'group'});
    const state={value:initial,el};
    const refresh=()=>[...el.children].forEach(b=>{const active=b.dataset.value===state.value;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    for(const [value,label,letter] of options){
      const b=button({title:label,cls:'btn-outline',onClick:()=>{state.value=value;refresh();changed();}});
      b.dataset.value=value;
      Object.assign(b.style,{flex:'1',height:'30px',padding:'0 5px'});
      b.append(h('svg',{viewBox:'0 0 24 24',width:20,height:20,fill:'none',stroke:'currentColor','stroke-width':1.35,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'},h('path',{d:paths[value]})));
      if(letter) b.append(h('span',{style:{fontSize:'11px'}},letter));
      el.append(b);
    }
    refresh(); return state;
  };
  const axis=choices([['x','Workplane X','X'],['y','Workplane Y','Y'],['z','Workplane Z','Z']],'x');
  const mode=choices([['gaps','Equal gaps'],['centres','Equal centres'],['fixed','Fixed gap']],ed.movableNodes().length===2?'fixed':'gaps',()=>refresh());
  const anchor=choices([['first','Keep first object stationary'],['last','Keep last object stationary']],'first');
  const gap=h('input',{class:'input',type:'number',min:0,step:0.1,value:5});
  const fixed=h('div',{},field('Gap (mm)',gap),field('Keep stationary',anchor.el));
  const note=h('div',{class:'insp-note'});
  const refresh=()=>{fixed.style.display=mode.value==='fixed'?'':'none';note.textContent=mode.value==='fixed'?'Fixed gap · two or more objects.':(mode.value==='gaps'?'Equal gaps':'Equal centres')+' · first and last stay stationary. Three or more objects.'+(mode.value==='gaps'?' May overlap if space is insufficient.':'');};
  refresh();
  m.body.addEventListener('keydown',e=>e.stopPropagation());
  m.body.append(field('Workplane axis',axis.el),field('Mode',mode.el),fixed,note,h('div',{class:'modal-actions',style:{marginTop:'10px'}},button({label:'Cancel',cls:'btn-outline',onClick:()=>m.close()}),button({label:'Distribute',cls:'btn-primary',onClick:()=>{
    const value=gap.value.trim()===''?NaN:Number(gap.value);
    if(ed.distribute(axis.value,mode.value,value,anchor.value)) m.close();
    else toast('Select enough unlocked objects and enter a valid non-negative gap','error');
  }})));
  cleanup=positionDistributionPanel(m,app);
}

export function patternDialog(app) {
  const ed = app.editor;
  if (!ed.selection.size) { toast('Select a shape to repeat'); return; }
  const m = modal({ title: 'Pattern', width: 440 });
  const type = h('select', { class: 'select' }, h('option', { value: 'linear' }, 'Linear (rows)'), h('option', { value: 'circular' }, 'Circular (around the workplane origin)'));
  const num = (value, step = 1) => h('input', { class: 'input', type: 'number', value, step });
  const count = num(4), dx = num(25), dy = num(0), dz = num(0), angle = num(360);
  const linear = h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Step X (mm)'), dx), h('label', { class: 'field' }, h('span', {}, 'Step Y (mm)'), dy), h('label', { class: 'field' }, h('span', {}, 'Step Z (mm)'), dz));
  const circular = h('label', { class: 'field', style: { display: 'none' } }, h('span', {}, 'Total angle (degrees)'), angle);
  type.addEventListener('change', () => { linear.style.display = type.value === 'linear' ? '' : 'none'; circular.style.display = type.value === 'circular' ? '' : 'none'; });
  m.body.addEventListener('keydown', (e) => e.stopPropagation());
  m.body.append(h('label', { class: 'field' }, h('span', {}, 'Type'), type), h('label', { class: 'field' }, h('span', {}, 'Total copies (including the original)'), count), linear, circular,
    h('div', { class: 'modal-actions' }, button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Create pattern', cls: 'btn-primary', onClick: () => {
        const n = Math.min(200, Math.max(2, Math.round(parseFloat(count.value) || 2)));
        ed.pattern({ type: type.value, count: n, dx: parseFloat(dx.value) || 0, dy: parseFloat(dy.value) || 0, dz: parseFloat(dz.value) || 0, angle: parseFloat(angle.value) || 360 });
        m.close();
      } })));
}

/** Create or edit a note. Resolves to text, '' (delete) or null (cancel). */
export function noteDialog(text = '', isNew = true) {
  return new Promise((resolve) => {
    let result = null;
    const m = modal({ title: isNew ? 'New note' : 'Edit note', width: 420, onClose: () => resolve(result) });
    const ta = h('textarea', { class: 'input', style: { width: '100%', height: '96px', padding: '8px', resize: 'vertical' }, placeholder: 'Write a note…' });
    ta.value = text;
    ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { result = ta.value.trim(); m.close(); } if (e.key === 'Escape') m.close(); });
    m.body.append(ta, h('div', { class: 'modal-actions' },
      !isNew ? button({ label: 'Delete note', cls: 'btn-danger', onClick: () => { result = ''; m.close(); } }) : null,
      h('span', { style: { flex: 1 } }),
      button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
      button({ label: 'Save', cls: 'btn-primary', onClick: () => { result = ta.value.trim(); m.close(); } })));
    setTimeout(() => ta.focus(), 30);
  });
}

/** Ask what to do with unsaved changes (auto-save off). Resolves to 'save', 'discard' or null (cancel). */
export function saveChangesDialog(name) {
  return new Promise((resolve) => {
    let result = null;
    const m = modal({ title: 'Save changes?', width: 440, onClose: () => resolve(result) });
    const pick = (r) => { result = r; m.close(); };
    const save = button({ label: 'Save', cls: 'btn-primary', onClick: () => pick('save') });
    m.body.append(
      h('p', { class: 'modal-text' }, `“${name || 'Untitled'}” has changes that have not been saved.`),
      h('div', { class: 'modal-actions' },
        button({ label: 'Don’t save', cls: 'btn-outline', onClick: () => pick('discard') }),
        h('span', { style: { flex: 1 } }),
        button({ label: 'Cancel', cls: 'btn-outline', onClick: () => m.close() }),
        save));
    setTimeout(() => save.focus(), 30);
  });
}

const THIRD_PARTY = [
  ['Electron', 'MIT'], ['three.js', 'MIT'], ['three-mesh-bvh', 'MIT'], ['three-bvh-csg', 'MIT'], ['Manifold', 'Apache 2.0'], ['opentype.js', 'MIT'],
  ['qrcode-generator', 'MIT'], ['Clipper (clipper-lib)', 'Boost Software License 1.0'], ['Roboto font (Fontsource)', 'SIL Open Font License 1.1'],
];

export function aboutDialog(app) {
  const m = modal({ title: 'About Tekton', width: 480 });
  const link = h('a', { href: 'https://github.com/DJMcNewgent', target: '_blank', rel: 'noreferrer', class: 'about-link' }, 'github.com/DJMcNewgent');
  m.body.append(
    h('div', { class: 'about-head' }, app.logoMark(), h('div', {}, h('div', { class: 'about-name' }, 'Tekton v2.00'), h('div', { class: 'insp-note' }, `Version ${app.settings.version || '2.0.0'}`))),
    h('p', { class: 'modal-text' }, 'A modified fork of DabbleCAD 2.4.3. A desktop app for 3D design and laser work: build with shapes, holes and groups, then export for printing or send jobs to a laser.'),
    h('div', { class: 'stat-grid' },
      h('span', {}, 'Original DabbleCAD author'), h('span', {}, 'DJMcNewgent'),
      h('span', {}, 'Upstream GitHub'), h('span', {}, link),
      h('span', {}, 'License'), h('span', {}, 'Apache License 2.0 (open source)')),
    h('p', { class: 'modal-text', style: { marginTop: '14px' } },
      'Copyright © 2026 DJMcNewgent. DabbleCAD is free and open-source software released under the Apache License, Version 2.0: you may use, copy, modify and share it, provided the copyright, license and notice files are kept and changes are marked. It comes with no warranty.'),
    h('details', { class: 'about-third' }, h('summary', {}, 'Open-source components'),
      h('div', { class: 'stat-grid' }, THIRD_PARTY.flatMap(([n, l]) => [h('span', {}, n), h('span', {}, l)]))),
    h('div', { class: 'modal-actions' }, button({ label: 'Close', cls: 'btn-primary', onClick: () => m.close() })));
}

export { clear };
