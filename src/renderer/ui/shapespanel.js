// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
import { platform } from '../platform.js';
import { multiLoftDialog } from './multi-loft-panel.js';
import { ordered, reorder } from './shape-order.mjs';
// Right-hand shape library: categories, search, drag-or-click placement, saved creations.
import { h, clear, icon, button, toast, modal } from './dom.js';
import { CATALOG, CATEGORIES, nodeFromCatalog } from '../core/shapes.js';
import { serializeDoc, deserializeDoc, makeGroup, cloneNode, uid, walk } from '../core/doc.js';
import { ensureFont } from '../core/fonts.js';
import { thumbnail, dropThumbnail } from '../view/thumbs.js';

const ORDER_KEY = 'tekton.shapeOrder';
const STORE_KEY = 'dabble.creations';
const CATEGORY_KEY = 'tekton.creationCategories';
function loadCategories() { try { const v=JSON.parse(localStorage.getItem(CATEGORY_KEY)||'[]'); return Array.isArray(v)?v.filter(c=>typeof c.id==='string' && c.id.startsWith('custom-') && typeof c.name==='string'):[]; } catch { return []; } }
const pack = c => ({id:c.id,name:c.name,cat:c.cat,doc:serializeDoc({name:c.name,nodes:[c.node],workplane:{},notes:[]})});
const unpack = c => ({id:c.id,name:c.name,cat:c.cat||'mine',color:'#888',node:deserializeDoc(c.doc).nodes[0]});

function loadCreations() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    return raw.map(unpack);
  } catch { return []; }
}

function saveCreations(list) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list.map(pack)));
  } catch { toast('Could not save: storage is full', 'error'); }
}

export class ShapesPanel {
  constructor(editor, host, app) {
    this.editor = editor;
    this.app = app;
    this.category = 'basic';
    this.query = '';
    try { this.order = JSON.parse(localStorage.getItem(ORDER_KEY) || '[]'); if (!Array.isArray(this.order)) this.order = []; } catch { this.order = []; }
    this.categories = loadCategories();
    this.creations = loadCreations();
    for (const c of this.creations) if (!this.categories.some(x=>x.id===c.cat)) c.cat='mine';
    // saved creations can use installed fonts: load those before anything is built from them, or the text is cached in the fallback font
    this.fontsReady = (async () => {
      const names = new Set();
      walk(this.creations.map((c) => c.node).filter(Boolean), (n) => { if (n.kind === 'text' && n.params && n.params.font) names.add(n.params.font); });
      for (const name of names) { try { await ensureFont(name); } catch { /* falls back to the built-in font */ } }
    })();

    this.tools = {};
    const tool = (id, label, ic, title) => {
      const b = h('button', { class: 'side-tool', type: 'button', title }, icon(ic, 22), label);
      b.addEventListener('click', () => { editor.setTool(id); b.blur(); });
      this.tools[id] = b;
      return b;
    };
    this.select = h('select', { class: 'select', title: 'Shape category' }, this.allCategories().map((c) => h('option', { value: c.id }, c.name)));
    this.select.addEventListener('change', () => { this.category = this.select.value; this.select.blur(); this.render(); });
    this.search = h('input', { class: 'input', type: 'search', placeholder: 'Search shapes' });
    this.search.addEventListener('input', () => { this.query = this.search.value.trim().toLowerCase(); this.render(); });
    this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.search.value = ''; this.query = ''; this.search.blur(); this.render(); } });
    this.grid = h('div', { class: 'shape-grid' });
    this.grid.addEventListener('contextmenu', e => { e.preventDefault(); if (window.confirm('Reset shape order to default?')) { this.order = []; this.saveOrder(); this.render(); } });
    host.append(
      h('div', { class: 'side-tools' },
        tool('workplane', 'Workplane', 'workplane', 'Workplane (W): click a face to build on it, click empty space to reset'),
        tool('ruler', 'Ruler', 'ruler', 'Ruler (R): click the workplane to place a ruler'),
        tool('note', 'Notes', 'note', 'Notes (N): click to pin a note')),
      h('div', { class: 'side-filter', style:{flexDirection:'column'} }, this.select, button({label:'Manage categories',cls:'btn-outline',onClick:()=>this.manageCategories()})),
      h('div', { class: 'side-search' }, icon('search', 15), this.search),
      this.grid,
      h('div', { class: 'side-foot' },
        button({ label: 'Import', icon: 'import', cls: 'btn-outline', title: 'Import STL, OBJ, GLB, 3MF, SVG or an image', onClick: () => app.importDialog() }),
        button({ label: 'Save shape', icon: 'star', cls: 'btn-outline', title: 'Save the selection to the selected custom category or Your Creations', onClick: () => this.saveCreation() })));
    editor.on('tool', () => {
      for (const [id, b] of Object.entries(this.tools)) b.classList.toggle('active', editor.tool === id);
      // the shape that was picked stays lit until it has been placed
      if (editor.tool !== 'place' && this.armed) { this.armed.classList.remove('armed'); this.armed = null; }
    });
    this.render();
  }

  allCategories() { return [...CATEGORIES.filter(c=>c.id!=='all'),...this.categories,...CATEGORIES.filter(c=>c.id==='all')]; }
  refreshCategories() { clear(this.select); for(const c of this.allCategories()) this.select.append(h('option',{value:c.id},c.name)); this.select.value=this.category; this.render(); }
  persistCategories() { try {localStorage.setItem(CATEGORY_KEY,JSON.stringify(this.categories));} catch {toast('Could not save categories','error');} saveCreations(this.creations); this.refreshCategories(); }
  async newCategory() { const name=(await this.app.prompt('New category','Name',''))?.trim(); if(!name)return; if(this.allCategories().some(c=>c.name.toLowerCase()===name.toLowerCase()))return toast('Category already exists','warn'); const id='custom-'+uid('cat'); this.categories.push({id,name});this.category=id;this.persistCategories(); }
  manageCategories() {
    const m=modal({title:'Manage shape categories'});
    const run=fn=>async()=>{m.close();await fn();};
    m.body.append(button({label:'New category',onClick:run(()=>this.newCategory())}),button({label:'Import category',onClick:run(()=>this.importCategory())}));
    for(const c of this.categories) m.body.append(h('div',{class:'param'},h('label',{},c.name),button({label:'Rename',onClick:run(async()=>{const name=(await this.app.prompt('Rename category','Name',c.name))?.trim();if(name&&!this.allCategories().some(x=>x.id!==c.id&&x.name.toLowerCase()===name.toLowerCase())){c.name=name;this.persistCategories();}})}),button({label:'Export',onClick:run(()=>this.exportCategory(c))}),button({label:'Delete',onClick:run(()=>{if(!window.confirm('Move all shapes to Your Creations and delete this category?'))return;for(const x of this.creations)if(x.cat===c.id)x.cat='mine';this.categories=this.categories.filter(x=>x!==c);if(this.category===c.id)this.category='mine';this.persistCategories();})})));
  }
  editCreation(entry) {
    const m=modal({title:'Edit saved shape'}), name=h('input',{class:'input',value:entry.name}), cat=h('select',{class:'select'},this.allCategories().filter(c=>c.id==='mine'||c.id.startsWith('custom-')).map(c=>h('option',{value:c.id},c.name)));cat.value=entry.cat;
    m.body.append(name,cat,button({label:'Save',onClick:()=>{if(!name.value.trim())return;entry.name=name.value.trim();entry.node.name=entry.name;entry.cat=cat.value;saveCreations(this.creations);m.close();this.render();}}));
  }
  async exportCategory(c) { await platform.saveDialog({title:'Export category',defaultName:c.name.replace(/[\\/:*?"<>|]/g,'_')+'.tekcat',filters:[{name:'Tekton category',extensions:['tekcat']}],data:JSON.stringify({format:'TektonCategory',version:1,name:c.name,shapes:this.creations.filter(x=>x.cat===c.id).map(pack)})}); }
  async importCategory() { try {const [file]=await platform.openDialog({filters:[{name:'Tekton category',extensions:['tekcat']}]});if(!file)return;const raw=JSON.parse(new TextDecoder().decode(file.data));if(raw.format!=='TektonCategory'||raw.version!==1||typeof raw.name!=='string'||!Array.isArray(raw.shapes))throw Error('Invalid category');const id='custom-'+uid('cat');let name=raw.name.trim()||'Imported category',base=name,i=2;while(this.allCategories().some(c=>c.name.toLowerCase()===name.toLowerCase()))name=base+' '+i++;const shapes=raw.shapes.map(c=>{const x=unpack(c);if(!x.node||typeof x.name!=='string')throw Error('Invalid shape');return {...x,id:uid('c'),cat:id};});this.categories.push({id,name});for(const x of shapes){const names=new Set();walk([x.node],n=>{if(n.kind==='text'&&n.params?.font)names.add(n.params.font);});for(const font of names)try{await ensureFont(font);}catch{}}this.creations.push(...shapes);this.category=id;this.persistCategories();}catch(e){toast('Category import failed: '+e.message,'error');} }

  entries() {
    const all = [...CATALOG, ...this.creations];
    let list = this.category === 'all' ? all : all.filter((e) => e.cat === this.category);
    if (this.query) list = (this.category.startsWith('custom-') ? list : all).filter((e) => e.name.toLowerCase().includes(this.query) || e.kind === this.query);
    return ordered(list, this.order);
  }

  saveOrder() {
    try { localStorage.setItem(ORDER_KEY, JSON.stringify(this.order)); } catch { toast('Could not save shape order', 'error'); }
  }

  render() {
    clear(this.grid);
    const list = this.entries();
    if (!list.length) {
      this.grid.append(h('div', { class: 'side-empty' }, this.category === 'mine' && !this.query
        ? 'Select something in your design and press “Save shape” to keep it here for reuse.' : 'No shapes match.'));
      return;
    }
    for (const entry of list) this.grid.append(this._tile(entry));
  }

  _tile(entry) {
    const img = h('img', { alt: '', draggable: false });
    img.style.visibility = 'hidden';
    thumbnail(entry.id, () => {
      const n = nodeFromCatalog(entry);
      return n;
    }).then((url) => { if (url) { img.src = url; img.style.visibility = ''; } });
    const tile = h('div', { class: 'shape-tile', role: 'button', tabindex: '0', 'aria-label': entry.name, title: entry.special === 'relief' ? 'Picture relief: turn a photo into a lithophane or a raised relief' : entry.special === 'scribble' ? 'Scribble: draw your own shape' : entry.special === 'sketch' ? 'Sketch: draw an exact outline with typed sizes, then pull it into 3D' : `${entry.name}: drag onto the workplane, or click then click to place` }, img, h('span', {}, entry.name));
    const canMatch = entry.cat === 'basic' && !entry.special && !entry.node;
    if (canMatch) tile.title += '; Shift-click to match selected shapes’ X/Y dimensions';
    tile.dataset.shapeId = entry.id;
    const handle = h('button', { class: 'shape-reorder', type: 'button', title: 'Drag to reorder; right-click to reset', 'aria-label': `Reorder ${entry.name}` }, '⠿');
    handle.addEventListener('pointerdown', e => {
      e.stopPropagation();
      if (e.button !== 0) return;
      e.preventDefault();
      const pointer = e.pointerId;
      let target = null;
      handle.setPointerCapture(pointer);
      tile.classList.add('reordering');
      const move = ev => {
        if (ev.pointerId !== pointer) return;
        target?.classList.remove('reorder-target');
        const hit = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.shape-tile');
        target = hit && hit !== tile && this.grid.contains(hit) ? hit : null;
        target?.classList.add('reorder-target');
      };
      const stop = ev => {
        if (ev.pointerId !== pointer) return;
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', stop);
        handle.removeEventListener('pointercancel', stop);
        handle.removeEventListener('lostpointercapture', stop);
        tile.classList.remove('reordering');
        target?.classList.remove('reorder-target');
        if (ev.type === 'pointerup' && target) {
          this.order = reorder([...CATALOG, ...this.creations], this.order, this.entries(), entry.id, target.dataset.shapeId);
          this.saveOrder(); this.render();
        }
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', stop);
      handle.addEventListener('pointercancel', stop);
      handle.addEventListener('lostpointercapture', stop);
    });
    handle.addEventListener('keydown', e => e.stopPropagation());
    handle.addEventListener('click', e => e.stopPropagation());
    tile.append(handle);
    const onPlaced = entry.kind === 'multiloft' && !entry.node ? () => multiLoftDialog(this.app) : null;
    if (entry.node) {
      tile.addEventListener('contextmenu', e=>{e.preventDefault();e.stopPropagation();this.editCreation(entry);});
      const del = h('button', { class: 'shape-del', type: 'button', title: 'Remove from Your Creations' }, '×');
      del.addEventListener('pointerdown', (e) => e.stopPropagation());
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        this.creations = this.creations.filter((c) => c.id !== entry.id);
        saveCreations(this.creations);
        dropThumbnail(entry.id);
        this.render();
      });
      tile.append(del);
    }
    // keyboard: Enter or Space drops the shape in the middle of the view
    tile.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault(); e.stopPropagation();
      if (e.shiftKey && canMatch && this.editor.selectedNodes().length) {
        if (!this.editor.addMatchingFootprint(nodeFromCatalog(entry))) toast('Cannot match this selection’s X/Y dimensions', 'warn');
        return;
      }
      if (entry.special === 'sketch') this.app.openSketch(null);
      else if (entry.special === 'relief') this.app.openRelief();
      else if (entry.special === 'scribble') this.app.openScribble(null);
      else { this.editor.addAtViewCenter(nodeFromCatalog(entry)); onPlaced?.(); }
    });
    tile.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      if (entry.special === 'scribble' || entry.special === 'sketch' || entry.special === 'relief') {
        const upOnce = () => { window.removeEventListener('pointerup', upOnce); if (entry.special === 'sketch') this.app.openSketch(null); else if (entry.special === 'relief') this.app.openRelief(); else this.app.openScribble(null); };
        window.addEventListener('pointerup', upOnce);
        // a finger that scrolls the list is taken over by the list: that was not a tap
        window.addEventListener('pointercancel', () => window.removeEventListener('pointerup', upOnce), { once: true });
        return;
      }
      const match = e.shiftKey && canMatch && this.editor.selectedNodes().length > 0;
      const sx = e.clientX, sy = e.clientY, touch = e.pointerType === 'touch';
      const move = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (Math.hypot(dx, dy) < 6) return;
        stop();
        // a finger moving up or down scrolls the list; sideways it drags the shape out
        if (touch && Math.abs(dy) > Math.abs(dx)) return;
        this.editor.beginPlace(nodeFromCatalog(entry), { drag: true, onPlaced });
      };
      // a click or a tap picks the shape; the next click or tap in the view places it
      const up = () => {
        stop();
        if (match) {
          if (!this.editor.addMatchingFootprint(nodeFromCatalog(entry))) toast('Cannot match this selection’s X/Y dimensions', 'warn');
          return;
        }
        this.editor.beginPlace(nodeFromCatalog(entry), { drag: false, onPlaced });
        this.armed = tile;
        tile.classList.add('armed');
      };
      const stop = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', stop); };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', stop);
    });
    return tile;
  }

  async saveCreation() {
    const nodes = this.editor.selectedNodes();
    if (!nodes.length) { toast('Select a shape first, then save it to Your Creations'); return; }
    const cat = this.categories.some(c=>c.id===this.category)?this.category:'mine';
    const name = await this.app.prompt('Save to '+this.allCategories().find(c=>c.id===cat).name, 'Name', nodes.length === 1 && nodes[0].name ? nodes[0].name : 'My shape');
    if (!name) return;
    const node = nodes.length === 1 ? cloneNode(nodes[0], true) : makeGroup(nodes.map((n) => cloneNode(n, true)), 'bundle');
    node.locked = false; node.hidden = false; node.name = name;
    this.creations.push({ id: uid('c'), name, cat, color: '#888', node });
    saveCreations(this.creations);
    this.category = cat;
    this.select.value = cat;
    this.render();
    toast('Saved to '+this.allCategories().find(c=>c.id===cat).name);
  }
}
