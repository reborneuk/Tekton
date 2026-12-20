// Craft is a trusted, local, isolated renderer. Vite copies public/craft
// to dist/craft unchanged. No network, Electron IPC, or project mutation.
import './workspace.css';

export class CraftWorkspace {
  constructor(root, theme = 'dark', saveDialog) {
    this.root = root;
    this.theme = theme === 'light' ? 'light' : 'dark';
    this.frame = null;
    this.saveDialog = saveDialog;
    this.active = false;
    this.saving = false;
    this.ready = false;
    window.addEventListener('message', event => this._message(event));
  }

  setActive(active) {
    this.active = !!active;
    if (!active) return; // Hide through the workspace shell; do not reload/reset.
    if (!this.frame) {
      const frame = document.createElement('iframe');
      frame.className = 'craft-frame';
      frame.title = 'Tekton Craft';
      // Static trusted local content; no remote documents or Node APIs.
      // Keep the normal same-origin local loading rules and contain navigation.
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      frame.addEventListener('load', () => this._sendTheme());
      const url = new URL('./craft/index.html', document.baseURI);
      url.searchParams.set('embedded', '1');
      url.searchParams.set('theme', this.theme);
      frame.src = url.href;
      this.frame = frame;
      this.root.append(frame);
    }
    this._sendTheme();
  }

  sendOutline(data) { this.pendingOutline=data; this._sendOutline(); }
  _sendOutline() { if(this.ready&&this.pendingOutline){this.frame.contentWindow.postMessage({type:'tekton-craft-outline',data:this.pendingOutline},'*');this.pendingOutline=null;} }
  themeChanged(theme) {
    this.theme = theme === 'light' ? 'light' : 'dark';
    this._sendTheme();
  }

  async _message(event) {
    if (!this.frame || event.source !== this.frame.contentWindow) return;
    const m = event.data;
    if (m?.type === 'tekton-craft-ready') { this.ready = true; this._sendTheme(); this._sendOutline(); return; }
    if (!this.active) return;
    if (!m || m.type !== 'tekton-craft-export' || !Number.isSafeInteger(m.requestId)) return;
    const reply = (status, error) => this.frame.contentWindow.postMessage({
      type: 'tekton-craft-export-result', requestId: m.requestId, status, error
    }, '*');
    // Accept only the two established Craft export formats. No file paths
    // or native commands cross this message boundary.
    const name = m.name, extension = typeof name === 'string' && name.split('.').pop();
    const svg = extension === 'svg' && typeof m.data === 'string' && m.data.startsWith('<?xml');
    const zip = extension === 'zip' && m.data instanceof Uint8Array && m.data[0] === 0x50 && m.data[1] === 0x4b;
    if (typeof name !== 'string' || !/^[a-z0-9-]{1,100}\.(svg|zip)$/i.test(name) ||
        !(svg || zip) || m.data.length > 16 * 1024 * 1024) {
      reply('error', 'Invalid Craft export.'); return;
    }
    if (this.saving) { reply('error', 'Another Craft export is already open.'); return; }
    this.saving = true;
    try {
      const path = await this.saveDialog({
        title: 'Export Craft ' + extension.toUpperCase(), defaultName: name,
        filters: [{ name: extension === 'svg' ? 'SVG cutting sheet' : 'ZIP archive', extensions: [extension] }],
        data: m.data
      });
      reply(path ? 'saved' : 'cancelled');
    } catch (error) {
      reply('error', error?.message || 'Could not save the Craft export.');
    } finally { this.saving = false; }
  }

  _sendTheme() {
    // The actual frame window is always the receiver. The message contains
    // no private data. file:// Electron builds can have an opaque origin.
    this.frame?.contentWindow?.postMessage({ type: 'tekton-craft-theme', theme: this.theme }, '*');
  }
}
