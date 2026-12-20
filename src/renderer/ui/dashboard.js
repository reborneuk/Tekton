// Modified by the Tekton project from DabbleCAD 2.4.3 (DJMcNewgent); Apache-2.0. Original attribution retained.
// Design library: thumbnails of every saved design, like a home screen.
import { h, clear, button, icon, popupMenu, confirmDialog } from './dom.js';
import { platform, isDesktop } from '../platform.js';

function ago(ts) {
  if (!ts) return '';
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(ts).toLocaleDateString();
}

export class Dashboard {
  constructor(app) {
    this.app = app;
    this.grid = h('div', { class: 'dash-grid' });
    this.search = h('input', { class: 'input', type: 'search', placeholder: 'Search designs', 'aria-label': 'Search designs' });
    this.sort = h('select', { class: 'select', 'aria-label': 'Sort designs' }, ...[['edited','Last edited'],['name','Name'],['created','Created']].map(([value,label]) => h('option',{value},label)));
    this.size = h('input', { type: 'range', min: 150, max: 360, value: 230, title: 'Thumbnail size', 'aria-label': 'Thumbnail size' });
    this.search.addEventListener('input', () => this.render());
    this.sort.addEventListener('change', () => this.render());
    this.size.addEventListener('input', () => this.grid.style.setProperty('--gallery-size', this.size.value + 'px'));
    this.list = [];
    this.closeBtn = button({ label: 'Back to design', icon: 'chevronRight', cls: 'btn-outline', onClick: () => this.hide() });
    this.el = h('div', { class: 'dashboard' },
      h('div', { class: 'dash-head' },
        h('div', { class: 'logo', style: { cursor: 'default' } }, app.logoMark(), h('span', { class: 'logo-name' }, 'Tekton')),
        h('span', { class: 'spacer' }),
        button({ label: 'Open file…', icon: 'folder', cls: 'btn-outline', title: 'Open a .dabble file from disk', onClick: () => app.openFile() }),
        isDesktop ? button({ label: 'Library folder', cls: 'btn-outline', onClick: () => platform.openDesignsFolder() }) : null,
        this.closeBtn),
      h('div', { class: 'dash-body' }, h('div', {class:'gallery-controls'}, h('h2', { class: 'dash-title' }, 'Your designs'), this.search, this.sort, this.size), this.grid));
    document.body.append(this.el);
  }

  get isOpen() { return this.el.classList.contains('open'); }

  async show() {
    if (this.app.settings.autosave !== false && !(await this.app.flushSave())) return false;
    this.el.classList.add('open');
    await this.refresh();
    return true;
  }

  hide() { this.el.classList.remove('open'); }

  async refresh() {
    this.list = await platform.listDesigns();
    this.render();
  }

  render() {
    const q = this.search.value.trim().toLocaleLowerCase();
    const list = this.list.filter(m => (m.name || 'Untitled').toLocaleLowerCase().includes(q)).sort((a,b) => this.sort.value === 'name' ? (a.name || '').localeCompare(b.name || '') : this.sort.value === 'created' ? (b.created || b.modified || 0) - (a.created || a.modified || 0) : (b.modified || 0) - (a.modified || 0));
    clear(this.grid);
    const create = h('div', { class: 'dash-card dash-new' }, icon('plus', 34), 'Create new design');
    create.addEventListener('click', async () => { if (await this.app._tabAction(() => this.app.newDesign())) this.hide(); });
    this.grid.append(create);
    for (const meta of list) {
      // one menu, from the button or from a right-click anywhere on the card
      const menu = (at) => popupMenu([
        { label: 'Open', icon: 'pencil', onClick: () => open() },
        { label: 'Duplicate', icon: 'duplicate', onClick: async () => { await this.app.duplicateDesign(meta.id); this.refresh(); } },
        { label: 'Rename', icon: 'pencil', onClick: async () => {
          const name = await this.app.prompt('Rename design', 'Name', meta.name);
          if (name) { await this.app.renameDesign(meta.id, name); this.refresh(); }
        } },
        ...(isDesktop ? [{label:'Show in folder', icon:'folder', onClick: () => platform.revealDesign(meta.id)}] : []),
        'sep',
        { label: 'Delete', icon: 'trash', onClick: async () => {
          if (await confirmDialog('Delete design', `“${meta.name}” will be permanently deleted.`, 'Delete', true)) {
            if (await this.app.deleteDesign(meta.id)) this.refresh();
          }
        } },
      ], at);
      const more = button({ icon: 'list', title: 'More', cls: 'btn-ghost', onClick: (e) => { e.stopPropagation(); menu(more); } });
      const open = async () => { if (await this.app._tabAction(() => this.app.openDesign(meta.id))) this.hide(); };
      const card = h('div', { tabindex: 0, role: 'button', title: meta.name || 'Untitled', class: 'dash-card' + (meta.id === this.app.designId ? ' current' : '') },
        h('div', { class: 'dash-thumb', style: meta.thumb ? { backgroundImage: `url(${meta.thumb})` } : {} }, meta.thumb ? null : icon('cube', 40)),
        h('div', { class: 'dash-meta' }, h('div', {}, h('b', {}, meta.name || 'Untitled'), h('small', {}, `${ago(meta.modified)}${meta.shapes != null ? ' · ' + meta.shapes + ' shapes' : ''}`)), more));
      card.addEventListener('dblclick', open);
      card.addEventListener('keydown', e => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } });
      card.addEventListener('contextmenu', (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }); });
      this.grid.append(card);
    }
  }
}
