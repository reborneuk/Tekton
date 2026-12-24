// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
import { adjustmentInfo, adjustmentPatch } from '../core/adjustable-parts.mjs';
// Shape inspector: Solid / Hole, colour, shape parameters, numeric position / size / rotation.
import { h, clear, button, icon, toast } from './dom.js';
import { stats as geoStats, EDGE_SETS, MAX_ROUND_SEGS, autoSegments, autoRadius, isSized, axisScale } from '../core/geometry.js';

/** A small 'Auto' tick box for a label row. */
function autoBox(on, onChange, title) {
  const cb = h('input', { type: 'checkbox' });
  cb.checked = on;
  cb.addEventListener('change', () => onChange(cb.checked));
  return h('span', { class: 'param-auto', title }, cb, 'Auto');
}
const AUTO_TIP = 'Use just enough segments for a curve that prints smooth (within 0.01 mm), based on its size';
import { KINDS, kindName } from '../core/shapes.js';
import { PALETTE } from '../core/doc.js';
import { ensureFont } from '../core/fonts.js';
import { fontPicker } from './fontpicker.js';
import { formatLength, parseLength } from '../view/gizmo.js';
import { calcInput, evalNumber } from '../core/expr.js';

export class Inspector {
  constructor(editor, host, app) {
    this.editor = editor;
    this.host = host;
    this.app = app;
    this.open = { params: true, transform: false, edges: false, adjustments: true };
    this.numberFields = [];
    this.adjustmentFields = [];
    editor.on('selection', () => this.render());
    editor.on('transform', () => this.updateNumbers());
    host.addEventListener('pointerdown', (e) => e.stopPropagation());
    host.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  }

  render() {
    const ed = this.editor;
    const nodes = ed.selectedNodes();
    const active = document.activeElement;
    if (active && this.host.contains(active) && (active.tagName === 'TEXTAREA' || active.type === 'range')) return this.updateNumbers();
    clear(this.host);
    this.numberFields = [];
    this.adjustmentFields = [];
    if (!nodes.length || ed.placing) return;
    const first = nodes[0];
    const allLocked = nodes.every((n) => n.locked);
    const namedGroup = nodes.length === 1 && first.type === 'group';
    const title = namedGroup ? kindName(first) : nodes.length === 1 ? (first.name || kindName(first)) : `${nodes.length} shapes`;
    const anyHole = nodes.some((n) => n.hole), allHole = nodes.every((n) => n.hole);
    const multi = nodes.every((n) => n.type === 'group' && n.multicolor);

    this.host.append(h('div', { class: 'insp-head' },
      h('div', { class: 'insp-title', title: 'Double-click to rename', onDblclick: () => this.app.renameNode(first) }, title),
      button({ icon: allLocked ? 'lock' : 'unlock', title: allLocked ? 'Unlock (Ctrl+L)' : 'Lock (Ctrl+L)', cls: allLocked ? 'active' : '', onClick: () => ed.toggleLock() }),
      button({ icon: 'bulb', title: 'Hide (Ctrl+H)', onClick: () => ed.hideSelection() })));

    if (namedGroup) {
      const field = h('input', { class: 'input', type: 'text', value: first.name,
        'aria-label': `${kindName(first)} name`, title: 'Edit name; Enter confirms, Escape cancels',
        style: { width: '100%', minWidth: '0', boxSizing: 'border-box', fontSize: '12px' } });
      const original = first.name;
      field.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); field.blur(); }
        if (e.key === 'Escape') { e.preventDefault(); field.value = original; field.blur(); }
      });
      field.addEventListener('change', () => {
        const name = field.value.trim() || original;
        field.value = name;
        ed.rename(first.id, name);
      });
      this.host.append(h('div', { style: { padding: '0 10px 8px' } }, field));
    }

    if (allLocked) {
      this.host.append(h('div', { class: 'insp-section' }, h('div', { class: 'insp-note' }, 'This selection is locked. Unlock it to make changes.')));
      return;
    }

    const solidBtn = h('button', { class: 'kind-btn' + (!allHole ? ' active' : ''), type: 'button', title: 'Solid (S). Click to choose a colour.' },
      h('span', { class: 'swatch' + (multi ? ' swatch-multi' : ''), style: multi ? {} : { background: first.color } }), 'Solid');
    solidBtn.addEventListener('click', () => {
      if (anyHole) ed.setHole(false);
      this._colorPopup(solidBtn);
    });
    const holeBtn = h('button', { class: 'kind-btn' + (allHole ? ' active' : ''), type: 'button', title: 'Hole (H)' }, h('span', { class: 'swatch swatch-hole' }), 'Hole');
    holeBtn.addEventListener('click', () => ed.setHole(true));
    this.host.append(h('div', { class: 'insp-kind' }, solidBtn, holeBtn));

    // shape parameters (single shape, or several shapes of the same kind)
    const sameKind = nodes.every((n) => n.type === 'shape' && n.kind === first.kind);
    if (sameKind && KINDS[first.kind]) {
      const defs = KINDS[first.kind].params;
      const rows = [...(isSized(first) ? this._sizeRows(first) : []), ...defs.filter((def) => !def.show || def.show(first.params)).map((def) => this._param(def, first))];
      if (first.kind === 'extrusion' && first.params.sketch && nodes.length === 1) {
        rows.push(button({ label: 'Edit sketch', icon: 'pencil', cls: 'btn-outline', onClick: () => this.app.openSketch(first) }));
      }
      if (first.kind === 'extrusion' && first.params.image && nodes.length === 1) {
        rows.push(button({ label: 'Edit scribble', icon: 'pencil', cls: 'btn-outline', onClick: () => this.app.openScribble(first) }));
      }
      if (rows.length) this.host.append(this._section('params', 'Shape', rows));
    }
    if (nodes.every((n) => n.type === 'group')) {
      const rows = [];
      if (first.mode !== 'bundle') {
        const cb = h('input', { type: 'checkbox', checked: multi });
        cb.addEventListener('change', () => ed.setMulticolor(cb.checked));
        rows.push(h('label', { class: 'check' }, cb, 'Multicolor'));
      }
      rows.push(h('div', { class: 'insp-note' }, `${first.children.length} parts · ${first.mode === 'bundle' ? 'Bundle (parts stay separate)' : first.mode === 'intersect' ? 'Intersection' : 'Union'}`));
      rows.push(h('div', { class: 'insp-row-btns' }, button({ label: 'Edit parts', icon: 'pencil', cls: 'btn-outline', title: 'Change the parts inside this group without ungrouping (or double-click the group)', onClick: () => ed.enterGroup(first) }), button({ label: 'Ungroup', icon: 'ungroup', cls: 'btn-outline', onClick: () => ed.ungroup() })));
      this.host.append(this._section('params', 'Group', rows));
    }
    if(namedGroup && first.adjustments?.length && first.mode==='bundle' && !first.params?.mesh) this.host.append(this._adjustableSection(first));
    this.host.append(this._edgesSection(nodes));
    this.host.append(this._transformSection());
    this.updateNumbers();
  }

  _adjustableSection(node) {
    const ed=this.editor, rows=[];
    node.adjustments.forEach((def,index)=>{
      const info=adjustmentInfo(node,index);
      if(!info)return;
      const display=v=>Number(v.toFixed(3));
      const label=info.label+' (mm)';
      const range=h('input',{type:'range',min:info.min,max:info.max,step:'any',value:info.value,'aria-label':label});
      const num=calcInput(h('input',{class:'input',type:'number',min:info.min,max:info.max,step:0.1,value:display(info.value),'aria-label':label}));
      const apply=raw=>{
        const current=ed.selectedNodes();
        if(current.length!==1||current[0].id!==node.id||ed.busy)return;
        const state=adjustmentInfo(current[0],index);
        if(!state)return;
        const v=raw.trim()===''?state.value:Number(raw);
        if(!Number.isFinite(v)){num.value=display(state.value);range.value=state.value;return;}
        const patch=adjustmentPatch(current[0],index,v);
        if(patch)ed.patchSelection(patch);
        else {num.value=display(state.value);range.value=state.value;}
      };
      range.addEventListener('input',()=>{num.value=display(Number(range.value));});
      range.addEventListener('change',()=>{const v=range.value;range.blur();apply(v);});
      num.addEventListener('change',()=>apply(num.value));
      num.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();num.blur();}});
      this.adjustmentFields.push({nodeId:node.id,index,range,num});
      rows.push(h('div',{class:'param',title:'Distance from the authored mounting datum, along the bundle local axis.'},h('label',{},label),range,num));
    });
    rows.push(h('div',{class:'insp-note'},'Offsets follow the bundle orientation. Editing construction parts manually removes their adjustment definitions.'));
    return this._section('adjustments','Adjustable parts',rows);
  }

  // Round or bevel the outside edges, and fill the inside corners, of any shape or group
  // (applied when a slider is released).
  _edgesSection(nodes) {
    const ed = this.editor, first = nodes[0];
    const why = (reason) => (reason === 'detail' ? 'This shape has too much detail for that' : 'This shape is not a closed solid, so its edges cannot be changed');
    const run = async (patch, changed) => {
      geoStats.roundSkipped = null;
      await ed._busy(() => ed.patchSelection(patch));
      if (changed && geoStats.roundSkipped) toast(why(geoStats.roundSkipped), 'warn', 4000);
    };
    const slider = (key, label, title, { min = 0, max = 5, step = 0.1, def = 0, live = (v) => v > 0, auto = null } = {}) => {
      const isAuto = !!auto && first[key] === 'auto';
      const value = isAuto ? auto() : first[key] || def;
      const range = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
      const num = calcInput(h('input', { class: 'input', type: 'number', min, max, step, value, 'aria-label': label }));
      const apply = (v) => {
        v = Math.min(max, Math.max(min, step >= 1 ? Math.round(v) : v));
        if (!isFinite(v)) return;
        range.value = v; num.value = v;
        return run({ [key]: v }, live(v));
      };
      range.addEventListener('input', () => { num.value = range.value; });
      range.addEventListener('change', () => { apply(parseFloat(range.value)); range.blur(); });
      num.addEventListener('change', () => apply(parseFloat(num.value)));
      num.addEventListener('keydown', (e) => e.stopPropagation());
      if (!auto) return h('div', { class: 'param', title }, h('label', {}, label), range, num);
      range.disabled = isAuto; num.disabled = isAuto;
      const toggle = autoBox(isAuto, (on) => run({ [key]: on ? 'auto' : auto() }, live()).then(() => this.render()), AUTO_TIP);
      return h('div', { class: 'param', title }, h('label', {}, label, toggle), range, num);
    };
    const pick = (key, label, options, value) => {
      const sel = h('select', { class: 'input', 'aria-label': label, style: { gridColumn: '1 / 3', textAlign: 'left' } }, ...options.map(([v, text]) => h('option', { value: v }, text)));
      sel.value = value;
      sel.addEventListener('change', () => run({ [key]: sel.value }, first.round > 0 || first.fillet > 0));
      return h('div', { class: 'param' }, h('label', {}, label), sel);
    };
    return this._section('edges', 'Edges', [
      slider('round', 'Outside edges (mm)', 'Rounds the edges that stick out', { max: 25 }),
      pick('roundEdges', 'Which outside edges', [['all', 'All'], ['upper', 'All but the bottom'], ['topbottom', 'Top and bottom'], ['top', 'Top only'], ['bottom', 'Bottom only'], ['sides', 'Sides only']], EDGE_SETS.includes(first.roundEdges) ? first.roundEdges : 'all'),
      slider('fillet', 'Inside corners (mm)', 'Fills the corners where two faces meet, which makes a part stronger'),
      pick('roundStyle', 'Style', [['round', 'Round'], ['bevel', 'Bevel']], first.roundStyle === 'bevel' ? 'bevel' : 'round'),
      slider('roundSegs', 'Segments', 'How smooth a round is: steps around each quarter circle. High values look smoother but take longer',
        { min: 1, max: MAX_ROUND_SEGS, step: 1, def: 2, live: () => first.round > 0 || first.fillet > 0,
          auto: () => autoSegments(Math.max(first.round || 0, first.fillet || 0)) }),
      h('div', { class: 'insp-note' }, 'Overall size stays the same. Top and bottom follow the shape, so they turn with it. Holes and gaps can get slightly tighter, and inside corners close any slot narrower than twice their size. Detailed shapes, and high segment counts, can take a while.'),
    ]);
  }

  _section(key, title, rows) {
    const d = h('details', { class: 'insp-section', open: this.open[key] }, h('summary', {}, title), ...rows);
    d.addEventListener('toggle', () => { this.open[key] = d.open; });
    return d;
  }

  /** Width (X), length (Y) and height sliders for shapes whose radius or bevel keeps its size. */
  _sizeRows(node) {
    const ed = this.editor;
    const size = ed.shapeSize(node);
    const live = !(node.round > 0 || node.fillet > 0); // rounded edges are too slow to redo while dragging
    const row = (axis, label, title, set = (v, commit) => ed.setShapeSize(axis, v, commit), shown = size[axis]) => {
      const value = Math.round(shown * 100) / 100;
      const range = h('input', { type: 'range', min: 1, max: Math.max(300, Math.ceil(value)), step: 0.5, value, 'aria-label': label });
      const num = calcInput(h('input', { class: 'input', type: 'number', min: 0.1, step: 0.1, value, 'aria-label': label }));
      range.addEventListener('input', () => { num.value = range.value; if (live) set(parseFloat(range.value), false); });
      range.addEventListener('change', () => { set(parseFloat(range.value), true); range.blur(); ed.emit('selection'); });
      num.addEventListener('change', () => {
        const v = parseFloat(num.value);
        if (!(v >= 0.1)) { num.value = value; return; }
        set(v, true);
        ed.emit('selection');
      });
      num.addEventListener('keydown', (e) => e.stopPropagation());
      return h('div', { class: 'param', title }, h('label', {}, label), range, num);
    };
    // a round shape that has not been stretched into an oval has one diameter
    // (measured across the corners, so it does not change with the number of sides)
    const sc = axisScale(node);
    if (KINDS[node.kind].round && Math.abs(sc[0] - sc[1]) < 1e-4) {
      return [
        row(0, 'Diameter (mm)', 'Size across the shape, corner to corner. The wall and bevel keep their size', (v, commit) => ed.setShapeDiameter(v, commit), 20 * sc[0]),
        row(2, 'Height (mm)', 'Size along the shape\'s own Z axis. The wall and bevel keep their size'),
      ];
    }
    return [
      row(0, 'Width (mm)', 'Size along the shape\'s own X axis. The radius keeps its size'),
      row(1, 'Length (mm)', 'Size along the shape\'s own Y axis. The radius keeps its size'),
      row(2, 'Height (mm)', 'Size along the shape\'s own Z axis. The radius keeps its size'),
    ];
  }

  _param(def, node) {
    const ed = this.editor;
    const isAuto = !!def.auto && node.params[def.key] === 'auto';
    const autoValue = () => autoSegments(autoRadius(node, def));
    const value = isAuto ? autoValue() : node.params[def.key] ?? def.def;
    if (def.type === 'range') {
      const range = h('input', { type: 'range', min: def.min, max: def.max, step: def.step, value });
      const num = calcInput(h('input', { class: 'input', type: 'number', min: def.min, max: def.max, step: def.step, value }));
      const clampV = (v) => Math.min(def.max, Math.max(def.min, v));
      range.addEventListener('input', () => { num.value = range.value; ed.setParam(def.key, parseFloat(range.value), false); });
      range.addEventListener('change', () => { ed.setParam(def.key, parseFloat(range.value), true); range.blur(); ed.emit('selection'); });
      num.addEventListener('change', () => {
        const v = clampV(parseFloat(num.value));
        if (!isFinite(v)) return;
        num.value = v; range.value = v;
        ed.setParam(def.key, v, true);
        ed.emit('selection');
      });
      num.addEventListener('keydown', (e) => e.stopPropagation());
      if (!def.auto) return h('div', { class: 'param' }, h('label', {}, def.label), range, num);
      range.disabled = isAuto; num.disabled = isAuto;
      const toggle = autoBox(isAuto, (on) => { ed.setParam(def.key, on ? 'auto' : autoValue(), true); ed.emit('selection'); }, AUTO_TIP);
      return h('div', { class: 'param' }, h('label', {}, def.label, toggle), range, num);
    }
    if (def.type === 'text') {
      const ta = h('textarea', { value, spellcheck: false, placeholder: 'Type here…' });
      ta.value = value;
      // the panel is not rebuilt while typing, so edits go to the shapes it was built for
      const ids = [...ed.selection];
      const sameSelection = () => [...ed.selection].join(',') === ids.join(',');
      let timer = null;
      ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => ed.setParam(def.key, ta.value, false, ids), 120); });
      ta.addEventListener('change', () => { clearTimeout(timer); ed.setParam(def.key, ta.value, true, ids); ed.emit('selection'); });
      ta.addEventListener('blur', () => { if (!sameSelection()) setTimeout(() => this.render(), 0); });
      ta.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') ta.blur(); });
      this.textArea = ta;
      return h('div', { class: 'param param-wide' }, h('label', {}, def.label), ta);
    }
    const sel = def.type === 'font' ? fontPicker(value) : h('select', { class: 'select' }, def.options.map((o) => h('option', { value: o, selected: o === value }, o)));
    sel.value = value;
    sel.addEventListener('change', async () => {
      if (def.type === 'font') {
        const ok = await ensureFont(sel.value);
        if (!ok) { this.app.toast('That font could not be loaded', 'warn'); sel.value = value; return; }
      }
      ed.setParam(def.key, sel.value, true);
      sel.blur();
      ed.emit('selection');
    });
    return h('div', { class: 'param param-wide' }, h('label', {}, def.label), sel);
  }

  _numField(cls, get, set) {
    const input = h('input', { class: 'input ' + cls, type: 'text' });
    input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur(); if (e.key === 'Escape') { input.dataset.cancel = '1'; input.blur(); } });
    input.addEventListener('change', () => {
      if (input.dataset.cancel) { delete input.dataset.cancel; return this.updateNumbers(); }
      set(input.value);
      this.updateNumbers();
    });
    input.addEventListener('focus', () => { delete input.dataset.cancel; input.select(); });
    this.numberFields.push({ input, get });
    return input;
  }

  _transformSection() {
    const ed = this.editor;
    const u = () => ed.units;
    const pos = (axis) => this._numField('ax-' + axis, (b) => formatLength(b.min[axis], u()), (v) => ed.setPosition(axis, parseLength(v, u())));
    const size = (axis) => this._numField('ax-' + axis, (b) => formatLength(b.max[axis] - b.min[axis], u()), (v) => ed.setSize(axis, parseLength(v, u()), this.uniform && this.uniform.checked));
    const rot = (axis) => {
      const input = h('input', { class: 'input ax-' + axis, type: 'text', placeholder: '0°', title: 'Type an angle and press Enter to rotate by it' });
      input.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { const v = evalNumber(input.value); input.value = ''; if (isFinite(v)) ed.rotateSelection(axis, v); input.blur(); }
      });
      return input;
    };
    this.uniform = h('input', { type: 'checkbox' });
    const unit = u() === 'in' ? 'in' : u() === 'brick' ? 'bricks' : 'mm';
    return this._section('transform', 'Position & size', [
      h('div', { class: 'xyz' }, h('span', {}, ''), h('span', {}, 'X'), h('span', {}, 'Y'), h('span', {}, 'Z')),
      h('div', { class: 'xyz' }, h('span', {}, 'Pos'), pos('x'), pos('y'), pos('z')),
      h('div', { class: 'xyz' }, h('span', {}, 'Size'), size('x'), size('y'), size('z')),
      h('div', { class: 'xyz' }, h('span', {}, 'Rotate'), rot('x'), rot('y'), rot('z')),
      h('label', { class: 'check' }, this.uniform, 'Scale all axes together'),
      h('div', { class: 'insp-note' }, `Values in ${unit}, measured on the workplane.`),
    ]);
  }

  updateNumbers() {
    for(const f of this.adjustmentFields){
      const n=this.editor.node(f.nodeId), a=adjustmentInfo(n,f.index);
      if(!a)continue;
      for(const input of [f.range,f.num])if(document.activeElement!==input){
        input.min=a.min;input.max=a.max;input.value=input===f.num?Number(a.value.toFixed(3)):a.value;
      }
    }
    if (!this.numberFields.length) return;
    const nodes = this.editor.selectedNodes();
    if (!nodes.length) return;
    const b = this.editor.bounds(nodes);
    if (b.isEmpty()) return;
    for (const f of this.numberFields) if (document.activeElement !== f.input) f.input.value = f.get(b);
  }

  focusText() {
    if (this.textArea && this.host.contains(this.textArea)) { this.textArea.focus(); this.textArea.select(); }
  }

  _colorPopup(anchor) {
    document.querySelectorAll('.color-pop').forEach((p) => p.remove());
    const ed = this.editor;
    const nodes = ed.selectedNodes();
    if (!nodes.length) return;
    const pop = h('div', { class: 'color-pop' });
    const grid = h('div', { class: 'color-grid' });
    for (const c of PALETTE) {
      const cell = h('button', { class: 'color-cell', type: 'button', style: { background: c }, title: c });
      cell.addEventListener('click', () => { ed.setColor(c); close(); });
      grid.append(cell);
    }
    const custom = h('input', { type: 'color', value: nodes[0].color });
    custom.addEventListener('input', () => ed.setColor(custom.value, false));
    custom.addEventListener('change', () => ed.setColor(custom.value, true));
    const transparent = h('input', { type: 'checkbox', checked: nodes.every((n) => n.transparent) });
    transparent.addEventListener('change', () => ed.patchSelection({ transparent: transparent.checked }));
    pop.append(grid);
    const irisPalette=this.app.settings?.irisPalette;
    if(Array.isArray(irisPalette)){
      const colours=irisPalette.filter(c=>c&&typeof c.hex==='string'&&/^#[0-9a-f]{6}$/i.test(c.hex));
      if(colours.length){
        const irisGrid=h('div',{class:'color-grid','aria-label':'Iris palette'});
        for(const c of colours){
          const title=c.name+' · '+c.hex;
          const cell=h('button',{class:'color-cell',type:'button',style:{background:c.hex},title,'aria-label':title});
          cell.addEventListener('click',()=>{ed.setColor(c.hex);close();});
          irisGrid.append(cell);
        }
        pop.append(h('div',{class:'insp-note',style:{marginTop:'8px',paddingTop:'6px',borderTop:'1px solid var(--border)'}},'Iris palette'),irisGrid);
      }
    }
    const spools=this.app.settings?.irisSpools;
    if(Array.isArray(spools)&&spools.length===4){
      const rack=h('div',{class:'color-grid',style:{gridTemplateColumns:'repeat(8,1fr)'}});
      for(let i=0;i<4;i++){
        const c=spools[i],valid=c&&/^#[0-9A-Fa-f]{6}$/.test(c.hex);
        const cell=h('button',{class:'color-cell',type:'button',disabled:!valid,style:{background:valid?c.hex:'transparent'},title:'Iris spool '+(i+1)+(valid?' · '+c.name+' · '+c.hex:' · Empty')});
        if(valid)cell.addEventListener('click',()=>{ed.setColor(c.hex);close();});
        rack.append(cell);
      }
      pop.append(h('div',{class:'insp-note',style:{marginTop:'6px'}},'Iris spools'),rack);
    }
    pop.append(h('div', { class: 'color-custom' }, custom, h('span', {}, 'Custom colour')), h('label', { class: 'check' }, transparent, 'Transparent (T)'));
    if (nodes.every((n) => n.type === 'group')) {
      const mc = h('input', { type: 'checkbox', checked: nodes.every((n) => n.multicolor) });
      mc.addEventListener('change', () => ed.setMulticolor(mc.checked));
      pop.append(h('label', { class: 'check' }, mc, 'Multicolor'));
    }
    document.body.append(pop);
    const r = this.host.getBoundingClientRect();
    pop.style.left = Math.max(8, r.left - 240) + 'px';
    // A large imported library must not push the remaining controls off-screen.
    pop.style.boxSizing = 'border-box';
    pop.style.maxHeight = 'calc(100vh - 16px)';
    pop.style.overflowY = 'auto';
    pop.style.top = Math.max(8, Math.min(r.top + 40, window.innerHeight - pop.offsetHeight - 8)) + 'px';
    const close = () => { pop.remove(); document.removeEventListener('pointerdown', outside, true); };
    const outside = (e) => { if (!pop.contains(e.target) && !anchor.contains(e.target)) close(); };
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
  }
}
