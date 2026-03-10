import { bindGalleryPickerBtn } from '../js/gallery-picker.js';

/**
 * ReferencesManager – CRUD for project_references.
 * WYSIWYG via Quill for description_cz/description_en.
 */
export class ReferencesManager {
  constructor(auth) {
    this.auth = auth;
    this.references = [];
    this.categories = [];
    this.current = null;
    this._quillCZ = null;
    this._quillEN = null;
  }

  async init() {
    await Promise.all([this.loadCategories(), this.loadReferences()]);
    bindGalleryPickerBtn('btnPickRefCover', 'refCoverImageUrl', this.auth);
    this._bindFilters();
    this._bindModalClose();
  }

  _bindModalClose() {
    const modal = document.getElementById('referenceModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => this._closeModal());
    });
  }

  _closeModal() {
    document.getElementById('referenceModal').classList.remove('open');
    this._quillCZ = null;
    this._quillEN = null;
  }

  async loadCategories() {
    try {
      const response = await fetch('/api/references/categories/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok || !ct?.includes('application/json')) return;
      this.categories = await response.json();
      this._populateCategoryFilter();
    } catch (error) {
      console.error('Error loading categories:', error);
    }
  }

  _populateCategoryFilter() {
    const select = document.getElementById('refFilterCategory');
    if (!select || select.dataset.populated) return;
    select.dataset.populated = '1';
    this.categories.forEach(c => {
      const opt = document.createElement('option');
      opt.value = c.id;
      opt.textContent = c.name_cz;
      select.appendChild(opt);
    });
  }

  _bindFilters() {
    [['refFilterCategory', 'change'], ['refFilterName', 'input'], ['refFilterStatus', 'change']].forEach(([id, ev]) => {
      const el = document.getElementById(id);
      if (el && !el.dataset.bound) {
        el.dataset.bound = '1';
        el.addEventListener(ev, () => this._applyFilters());
      }
    });
  }

  _applyFilters() {
    const catVal    = document.getElementById('refFilterCategory')?.value || '';
    const nameVal   = (document.getElementById('refFilterName')?.value || '').toLowerCase().trim();
    const statusVal = document.getElementById('refFilterStatus')?.value || '';

    let filtered = this.references.filter(r => {
      if (catVal && String(r.category_id) !== catVal) return false;
      if (nameVal && !r.title_cz.toLowerCase().includes(nameVal)) return false;
      if (statusVal === 'active' && !r.is_active) return false;
      if (statusVal === 'hidden' && r.is_active) return false;
      return true;
    });

    this.renderReferences(filtered);
  }

  async loadReferences() {
    try {
      const response = await fetch('/api/references/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání referencí');
      }
      if (!ct?.includes('application/json')) throw new Error('Neplatná odpověď');
      this.references = await response.json();
      this._applyFilters();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
      this.references = [];
      this.renderReferences([]);
    }
  }

  renderReferences(refs = this.references) {
    const tbody = document.getElementById('referencesTableBody');
    if (!tbody) return;
    if (!refs.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Žádné reference. Klikněte na "+ Přidat".</td></tr>';
      return;
    }
    tbody.innerHTML = refs.map(ref => `
      <tr>
        <td>${ref.cover_image_url
          ? `<img src="${ref.cover_image_url}" alt="" style="width:60px;height:40px;object-fit:cover;border-radius:4px;">`
          : '<span style="color:var(--text-muted)">–</span>'}</td>
        <td><strong>${ref.title_cz}</strong></td>
        <td style="color:var(--text-muted);font-size:0.85em">${ref.category_name_cz || '–'}</td>
        <td><span class="badge ${ref.is_active ? 'badge-success' : 'badge-warning'}">${ref.is_active ? 'Aktivní' : 'Skrytá'}</span></td>
        <td style="font-size:0.8em;color:var(--text-muted)">${new Date(ref.created_at).toLocaleDateString('cs-CZ')}</td>
        <td>
          <button class="btn-icon" onclick="admin.references.editReference(${ref.id})" title="Upravit">✏️</button>
          <button class="btn-icon btn-danger" onclick="admin.references.deleteReference(${ref.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  showModal(ref = null) {
    this.current = ref;
    const modal = document.getElementById('referenceModal');
    const form  = document.getElementById('referenceForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('referenceModalTitle').textContent = ref ? 'Upravit referenci' : 'Nová reference';

    const catSelect = document.getElementById('refCategorySelect');
    catSelect.innerHTML = '<option value="">-- Vyberte kategorii --</option>' +
      this.categories.map(c => `<option value="${c.id}">${c.name_cz}</option>`).join('');

    if (ref) {
      document.getElementById('referenceId').value         = ref.id;
      catSelect.value = ref.category_id;
      document.getElementById('refTitleCZ').value          = ref.title_cz || '';
      document.getElementById('refTitleEN').value          = ref.title_en || '';
      document.getElementById('refCoverImageUrl').value    = ref.cover_image_url || '';
      document.getElementById('refIsActive').checked       = !!ref.is_active;
    } else {
      document.getElementById('refIsActive').checked = true;
    }

    modal.classList.add('open');

    setTimeout(() => {
      this._quillCZ = this._initQuill('refEditorCZ', ref?.description_cz || '');
      this._quillEN = this._initQuill('refEditorEN', ref?.description_en || '');
    }, 50);

    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.saveReference(); };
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

  async saveReference() {
    try {
      const id   = document.getElementById('referenceId').value;
      const data = {
        category_id:   document.getElementById('refCategorySelect').value,
        title_cz:      document.getElementById('refTitleCZ').value.trim(),
        title_en:      document.getElementById('refTitleEN').value.trim() || null,
        description_cz: this._quillCZ ? this._quillCZ.root.innerHTML : null,
        description_en: this._quillEN ? this._quillEN.root.innerHTML : null,
        cover_image_url: document.getElementById('refCoverImageUrl').value.trim() || null,
        is_active:     document.getElementById('refIsActive').checked
      };

      if (!data.title_cz) { admin.showNotification('Název (CZ) je povinný', 'error'); return; }
      if (!data.category_id) { admin.showNotification('Kategorie je povinná', 'error'); return; }

      const url    = id ? `/api/references/${id}` : '/api/references';
      const method = id ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Reference uložena', 'success');
      this._closeModal();
      await this.loadReferences();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  editReference(id) {
    const ref = this.references.find(r => r.id === id);
    if (ref) this.showModal(ref);
  }

  async deleteReference(id) {
    if (!confirm('Opravdu smazat tuto referenci? Smažou se i obrázky z galerie reference.')) return;
    try {
      const response = await fetch(`/api/references/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Reference smazána', 'success');
      await this.loadReferences();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
