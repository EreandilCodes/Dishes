import { bindGalleryPickerBtn } from '../js/gallery-picker.js';

/**
 * RefGalleryManager – CRUD + reorder for reference_gallery_images.
 * Admin selects a reference, then manages its carousel images.
 */
export class RefGalleryManager {
  constructor(auth) {
    this.auth = auth;
    this.images = [];
    this.references = [];
    this.currentReferenceId = null;
    this.current = null;
  }

  async init() {
    await this.loadReferences();
    bindGalleryPickerBtn('btnPickRgImage', 'rgImageUrl', this.auth);
    this._bindReferenceFilter();
    this._bindModalClose();
  }

  async loadReferences() {
    try {
      const response = await fetch('/api/references/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok || !ct?.includes('application/json')) return;
      this.references = await response.json();
      this._populateReferenceSelect();
    } catch (error) {
      console.error('Error loading references:', error);
    }
  }

  _populateReferenceSelect() {
    const select = document.getElementById('rgFilterReference');
    if (!select || select.dataset.populated) return;
    select.dataset.populated = '1';
    this.references.forEach(r => {
      const opt = document.createElement('option');
      opt.value = r.id;
      opt.textContent = r.title_cz;
      select.appendChild(opt);
    });
  }

  _bindReferenceFilter() {
    const select = document.getElementById('rgFilterReference');
    if (!select || select.dataset.bound) return;
    select.dataset.bound = '1';
    select.addEventListener('change', () => {
      this.currentReferenceId = select.value || null;
      if (this.currentReferenceId) this.loadImages();
      else this.renderImages([]);
    });
  }

  _bindModalClose() {
    const modal = document.getElementById('refGalleryModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => modal.classList.remove('open'));
    });
  }

  async loadImages() {
    if (!this.currentReferenceId) return;
    try {
      const response = await fetch(`/api/ref-gallery/admin/all?reference_id=${this.currentReferenceId}`, {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání galerie');
      }
      this.images = await response.json();
      this.renderImages(this.images);
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderImages(images = this.images) {
    const tbody = document.getElementById('refGalleryTableBody');
    if (!tbody) return;
    if (!images.length) {
      tbody.innerHTML = this.currentReferenceId
        ? '<tr><td colspan="5" class="empty-state">Žádné obrázky. Přidejte obrázek.</td></tr>'
        : '<tr><td colspan="5" class="empty-state">Vyberte referenci ze seznamu výše.</td></tr>';
      return;
    }
    tbody.innerHTML = images.map(img => `
      <tr>
        <td>
          <button class="btn-icon" onclick="admin.refGallery.reorderImage(${img.id},'up')">↑</button>
          <button class="btn-icon" onclick="admin.refGallery.reorderImage(${img.id},'down')">↓</button>
          <small style="color:var(--text-muted)">${img.display_order}</small>
        </td>
        <td><img src="${img.image_url}" alt="" style="width:70px;height:50px;object-fit:cover;border-radius:4px;"></td>
        <td style="font-size:0.8em;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${img.image_url}</td>
        <td>${img.caption_cz || '–'}</td>
        <td>
          <button class="btn-icon" onclick="admin.refGallery.editImage(${img.id})" title="Upravit">✏️</button>
          <button class="btn-icon btn-danger" onclick="admin.refGallery.deleteImage(${img.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  showModal(img = null) {
    this.current = img;
    const modal = document.getElementById('refGalleryModal');
    const form  = document.getElementById('refGalleryForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('refGalleryModalTitle').textContent = img ? 'Upravit obrázek' : 'Přidat obrázek';
    document.getElementById('rgReferenceId').value = this.currentReferenceId || '';

    if (img) {
      document.getElementById('rgImageId').value    = img.id;
      document.getElementById('rgImageUrl').value   = img.image_url || '';
      document.getElementById('rgCaptionCZ').value  = img.caption_cz || '';
      document.getElementById('rgCaptionEN').value  = img.caption_en || '';
      document.getElementById('rgOrder').value      = img.display_order || 0;
    }

    modal.classList.add('open');
    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.saveImage(); };
    }, 50);
  }

  async saveImage() {
    try {
      const id   = document.getElementById('rgImageId').value;
      const data = {
        reference_id:  this.currentReferenceId,
        image_url:     document.getElementById('rgImageUrl').value.trim(),
        caption_cz:    document.getElementById('rgCaptionCZ').value.trim() || null,
        caption_en:    document.getElementById('rgCaptionEN').value.trim() || null,
        display_order: Number(document.getElementById('rgOrder').value) || 0
      };

      if (!data.image_url) { admin.showNotification('URL obrázku je povinná', 'error'); return; }
      if (!data.reference_id) { admin.showNotification('Nejprve vyberte referenci', 'error'); return; }

      const url    = id ? `/api/ref-gallery/${id}` : '/api/ref-gallery';
      const method = id ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Obrázek uložen', 'success');
      document.getElementById('refGalleryModal').classList.remove('open');
      await this.loadImages();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  editImage(id) {
    const img = this.images.find(i => i.id === id);
    if (img) this.showModal(img);
  }

  async deleteImage(id) {
    if (!confirm('Opravdu smazat tento obrázek z galerie reference?')) return;
    try {
      const response = await fetch(`/api/ref-gallery/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Obrázek smazán', 'success');
      await this.loadImages();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  async reorderImage(id, direction) {
    try {
      const response = await fetch(`/api/ref-gallery/${id}/reorder`, {
        method: 'PUT', headers: this.auth.getAuthHeaders(), body: JSON.stringify({ direction })
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Přesun selhal');
      }
      await this.loadImages();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
