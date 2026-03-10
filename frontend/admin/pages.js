import { bindGalleryPickerBtn } from '../js/gallery-picker.js';

/**
 * PagesManager – CRUD for page_content sections.
 * WYSIWYG via Quill (global window.Quill from /vendor/quill.min.js).
 */
export class PagesManager {
  constructor(auth) {
    this.auth  = auth;
    this.pages = [];
    this._quillCZ = null;
    this._quillEN = null;
  }

  async init() {
    await this.loadPages();
    bindGalleryPickerBtn('btnPickPageImage', 'pageImageUrl', this.auth);
    this._bindModalClose();
  }

  _bindModalClose() {
    const modal = document.getElementById('pageModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => this._closeModal());
    });
  }

  _closeModal() {
    document.getElementById('pageModal').classList.remove('open');
    this._quillCZ = null;
    this._quillEN = null;
  }

  async loadPages() {
    try {
      const response = await fetch('/api/pages/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání stránek');
      }
      if (!ct?.includes('application/json')) throw new Error('Neplatná odpověď serveru');
      this.pages = await response.json();
      this.renderPages();
    } catch (error) {
      console.error('Error loading pages:', error);
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderPages() {
    const tbody = document.getElementById('pagesTableBody');
    if (!tbody) return;
    if (!this.pages.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="empty-state">Žádné sekce</td></tr>';
      return;
    }
    tbody.innerHTML = this.pages.map(p => `
      <tr>
        <td><code style="font-size:0.8em">${p.section_key}</code></td>
        <td>${p.section_title_cz || '–'}</td>
        <td>${p.image_url
          ? `<img src="${p.image_url}" alt="" style="width:60px;height:36px;object-fit:cover;border-radius:4px;">`
          : '<span style="color:var(--text-muted)">–</span>'}</td>
        <td><span class="badge ${p.is_active ? 'badge-success' : 'badge-warning'}">${p.is_active ? 'Aktivní' : 'Skrytá'}</span></td>
        <td>
          <button class="btn-icon" onclick="admin.pages.editPage('${p.section_key}')" title="Upravit">✏️</button>
        </td>
      </tr>`).join('');
  }

  editPage(key) {
    const page = this.pages.find(p => p.section_key === key);
    if (!page) return;
    this.showModal(page);
  }

  showModal(page) {
    const modal = document.getElementById('pageModal');
    const form  = document.getElementById('pageForm');
    if (!modal || !form) return;

    form.reset();

    document.getElementById('pageSectionKey').value  = page.section_key;
    document.getElementById('pageTitleCZ').value      = page.section_title_cz || '';
    document.getElementById('pageTitleEN').value      = page.section_title_en || '';
    document.getElementById('pageImageUrl').value     = page.image_url || '';
    document.getElementById('pageIsActive').checked   = !!page.is_active;

    modal.classList.add('open');

    // Init Quill editors after modal is visible
    setTimeout(() => {
      this._quillCZ = this._initQuill('pageEditorCZ', page.content_cz || '');
      this._quillEN = this._initQuill('pageEditorEN', page.content_en || '');
    }, 50);

    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.savePage(); };
    }, 100);
  }

  _initQuill(containerId, initialHtml = '') {
    const container = document.getElementById(containerId);
    if (!container) return null;
    container.innerHTML = '';
    const editor = new Quill(container, {
      theme: 'snow',
      modules: {
        toolbar: [
          ['bold', 'italic'],
          [{ list: 'ordered' }, { list: 'bullet' }],
          ['link'],
          [{ header: [2, 3, false] }],
          ['clean']
        ]
      }
    });
    if (initialHtml) editor.clipboard.dangerouslyPasteHTML(initialHtml);
    return editor;
  }

  async savePage() {
    try {
      const key  = document.getElementById('pageSectionKey').value;
      const data = {
        section_title_cz: document.getElementById('pageTitleCZ').value.trim(),
        section_title_en: document.getElementById('pageTitleEN').value.trim() || null,
        content_cz: this._quillCZ ? this._quillCZ.root.innerHTML : '',
        content_en: this._quillEN ? this._quillEN.root.innerHTML : '',
        image_url:  document.getElementById('pageImageUrl').value.trim() || null,
        is_active:  document.getElementById('pageIsActive').checked
      };

      const response = await fetch(`/api/pages/${key}`, {
        method: 'PUT',
        headers: this.auth.getAuthHeaders(),
        body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Sekce uložena', 'success');
      this._closeModal();
      await this.loadPages();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
