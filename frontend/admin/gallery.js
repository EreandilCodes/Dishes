/**
 * GalleryManager – admin CRUD for gallery_folders + gallery_images.
 * Upload via multipart (sharp auto-resize on server).
 * Same pattern as Eolite GalleryManager.
 */
export class GalleryManager {
  constructor(auth) {
    this.auth    = auth;
    this.folders = [];
    this.images  = [];
    this.activeFolderId = 'root';
    this.currentFolder  = null;
    this.currentImage   = null;
  }

  async init() {
    await this.loadFolders();
    await this.loadImages();
    this._bindSearch();
    this._bindFolderModals();
    this._bindImageModal();
    this._bindTabBar();
    this._bindAddFolder();
  }

  _bindAddFolder() {
    const btn = document.getElementById('addFolderBtn');
    if (!btn || btn.dataset.bound) return;
    btn.dataset.bound = '1';
    btn.addEventListener('click', () => this.showFolderModal());
  }

  _bindSearch() {
    const input = document.getElementById('gallerySearchInput');
    if (!input || input.dataset.bound) return;
    input.dataset.bound = '1';
    let t;
    input.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => this.loadImages(input.value.trim()), 300);
    });
  }

  _bindFolderModals() {
    const modal = document.getElementById('galleryFolderModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => modal.classList.remove('open'));
    });
  }

  _bindImageModal() {
    const modal = document.getElementById('galleryImageModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => modal.classList.remove('open'));
    });
  }

  _bindTabBar() {
    const modal = document.getElementById('galleryImageModal');
    if (!modal || modal.dataset.tabBound) return;
    modal.dataset.tabBound = '1';
    modal.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        modal.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const panel = document.getElementById('tab' + btn.dataset.tab.charAt(0).toUpperCase() + btn.dataset.tab.slice(1));
        if (panel) panel.classList.add('active');
      });
    });
  }

  async loadFolders() {
    try {
      const response = await fetch('/api/gallery/folders/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok || !ct?.includes('application/json')) return;
      this.folders = await response.json();
      this.renderFolderTree();
    } catch (error) {
      console.error('Error loading folders:', error);
    }
  }

  renderFolderTree() {
    const tree = document.getElementById('folderTree');
    if (!tree) return;

    // Build root item
    let html = `<li class="folder-item folder-root${this.activeFolderId === 'root' ? ' active' : ''}"
         data-folder-id="root"
         onclick="admin.gallery.selectFolder('root')">📁 Vše (root)</li>`;

    // Render root-level folders then their children
    const rootFolders = this.folders.filter(f => !f.parent_id);
    html += rootFolders.map(f => this._renderFolderItem(f, 0)).join('');

    tree.innerHTML = html;
  }

  _renderFolderItem(folder, depth) {
    const children = this.folders.filter(f => f.parent_id === folder.id);
    const isActive = String(this.activeFolderId) === String(folder.id);
    const indent   = depth > 0 ? ' subfolder' : '';

    let html = `<li class="folder-item${indent}${isActive ? ' active' : ''}"
         data-folder-id="${folder.id}"
         onclick="admin.gallery.selectFolder(${folder.id})"
         style="padding-left:${0.5 + depth * 1}rem">
      📁 ${folder.name_cz}
      <button class="btn-icon" onclick="event.stopPropagation();admin.gallery.editFolder(${folder.id})" title="Upravit">✏️</button>
      <button class="btn-icon btn-danger" onclick="event.stopPropagation();admin.gallery.deleteFolder(${folder.id})" title="Smazat">🗑</button>
    </li>`;

    children.forEach(child => {
      html += this._renderFolderItem(child, depth + 1);
    });

    return html;
  }

  selectFolder(folderId) {
    this.activeFolderId = folderId;
    this.renderFolderTree();
    this.loadImages();
  }

  async loadImages(search = '') {
    try {
      const params = new URLSearchParams();
      params.set('folder', String(this.activeFolderId));
      if (search) params.set('search', search);

      const response = await fetch(`/api/gallery/images?${params}`, {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání fotek');
      }
      this.images = await response.json();
      this.renderImages();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderImages() {
    const tbody = document.getElementById('galleryImagesTableBody');
    if (!tbody) return;
    if (!this.images.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Žádné fotky. Klikněte na "+ Přidat fotku".</td></tr>';
      return;
    }
    tbody.innerHTML = this.images.map(img => `
      <tr>
        <td><img src="${img.image_url}" alt="" style="width:64px;height:44px;object-fit:cover;border-radius:4px;"></td>
        <td style="font-size:0.78em;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${img.image_url}</td>
        <td style="font-size:0.8em">${img.identifiers || '–'}</td>
        <td>${img.caption_cz || '–'}</td>
        <td style="font-size:0.8em;color:var(--text-muted)">${img.folder_name || 'root'}</td>
        <td>
          <button class="btn-icon" onclick="admin.gallery.editImage(${img.id})" title="Upravit">✏️</button>
          <button class="btn-icon btn-danger" onclick="admin.gallery.deleteImage(${img.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  // ── Folder modal ──────────────────────────────────────────

  showFolderModal(folder = null) {
    this.currentFolder = folder;
    const modal = document.getElementById('galleryFolderModal');
    const form  = document.getElementById('galleryFolderForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('galleryFolderModalTitle').textContent = folder ? 'Upravit složku' : 'Nová složka';

    // Populate parent dropdown (exclude self + descendants if editing)
    const parentSelect = document.getElementById('gFolderParent');
    const excludeIds   = folder ? this._getDescendants(folder.id) : [];
    parentSelect.innerHTML = '<option value="">Žádná (root)</option>' +
      this.folders
        .filter(f => !excludeIds.includes(f.id) && f.id !== folder?.id)
        .map(f => `<option value="${f.id}"${folder && f.id === folder.parent_id ? ' selected' : ''}>${f.name_cz}</option>`)
        .join('');

    if (folder) {
      document.getElementById('gFolderId').value      = folder.id;
      document.getElementById('gFolderNameCZ').value  = folder.name_cz || '';
      document.getElementById('gFolderNameEN').value  = folder.name_en || '';
      document.getElementById('gFolderSlug').value    = folder.slug || '';
    }

    modal.classList.add('open');
    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.saveFolder(); };
    }, 50);
  }

  _getDescendants(folderId) {
    const result = [];
    const queue  = [folderId];
    while (queue.length) {
      const id       = queue.shift();
      const children = this.folders.filter(f => f.parent_id === id).map(f => f.id);
      result.push(...children);
      queue.push(...children);
    }
    return result;
  }

  async saveFolder() {
    try {
      const id   = document.getElementById('gFolderId').value;
      const data = {
        name_cz:      document.getElementById('gFolderNameCZ').value.trim(),
        name_en:      document.getElementById('gFolderNameEN').value.trim() || null,
        slug:         document.getElementById('gFolderSlug').value.trim() || null,
        parent_id:    document.getElementById('gFolderParent').value || null
      };

      if (!data.name_cz) { admin.showNotification('Název (CZ) je povinný', 'error'); return; }

      const url    = id ? `/api/gallery/folders/${id}` : '/api/gallery/folders';
      const method = id ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Složka uložena', 'success');
      document.getElementById('galleryFolderModal').classList.remove('open');
      await this.loadFolders();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  editFolder(id) {
    const folder = this.folders.find(f => f.id === id);
    if (folder) this.showFolderModal(folder);
  }

  async deleteFolder(id) {
    if (!confirm('Opravdu smazat tuto složku?')) return;
    try {
      const response = await fetch(`/api/gallery/folders/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Složka smazána', 'success');
      await this.loadFolders();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  // ── Image modal ───────────────────────────────────────────

  showModal(img = null) {
    this.currentImage = img;
    const modal = document.getElementById('galleryImageModal');
    const form  = document.getElementById('galleryImageForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('galleryImageModalTitle').textContent = img ? 'Upravit fotku' : 'Přidat fotku';

    // Populate folder dropdown
    const folderSelect = document.getElementById('gImageFolder');
    folderSelect.innerHTML = '<option value="">Root (bez složky)</option>' +
      this.folders.map(f => `<option value="${f.id}">${f.name_cz}</option>`).join('');

    // Tabs: show upload tab by default (new), URL tab for edit
    const tabBtns   = modal.querySelectorAll('.tab-btn');
    const tabPanels = modal.querySelectorAll('.tab-panel');
    tabBtns.forEach(b => b.classList.remove('active'));
    tabPanels.forEach(p => p.classList.remove('active'));

    if (img) {
      document.getElementById('gImageId').value         = img.id;
      document.getElementById('gImageUrl').value        = img.image_url || '';
      document.getElementById('gImageIdentifiers').value = img.identifiers || '';
      document.getElementById('gImageCaptionCZ').value  = img.caption_cz || '';
      document.getElementById('gImageCaptionEN').value  = img.caption_en || '';
      document.getElementById('gImageOrder').value      = img.display_order || 0;
      folderSelect.value = img.folder_id || '';
      // Edit mode: show URL tab
      tabBtns[1]?.classList.add('active');
      document.getElementById('tabUrl')?.classList.add('active');
    } else {
      // New mode: show upload tab + pre-select active folder
      tabBtns[0]?.classList.add('active');
      document.getElementById('tabUpload')?.classList.add('active');
      if (this.activeFolderId !== 'root') folderSelect.value = this.activeFolderId;
    }

    modal.classList.add('open');
    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.saveImage(); };
    }, 50);
  }

  async saveImage() {
    const id          = document.getElementById('gImageId').value;
    const activeTab   = document.querySelector('#galleryImageModal .tab-btn.active')?.dataset.tab;
    const folderId    = document.getElementById('gImageFolder').value || null;
    const identifiers = document.getElementById('gImageIdentifiers').value.trim() || null;
    const captionCZ   = document.getElementById('gImageCaptionCZ').value.trim() || null;
    const captionEN   = document.getElementById('gImageCaptionEN').value.trim() || null;
    const order       = Number(document.getElementById('gImageOrder').value) || 0;

    try {
      if (!id && activeTab === 'upload') {
        // File upload path
        const files = document.getElementById('gImageFiles').files;
        if (!files.length) { admin.showNotification('Vyberte alespoň jeden soubor', 'error'); return; }

        const formData = new FormData();
        Array.from(files).forEach(f => formData.append('files', f));
        if (folderId)    formData.append('folder_id', folderId);
        if (identifiers) formData.append('identifiers', identifiers);
        if (captionCZ)   formData.append('caption_cz', captionCZ);
        if (captionEN)   formData.append('caption_en', captionEN);
        formData.append('display_order', String(order));

        const { Authorization } = this.auth.getAuthHeaders();
        const response = await fetch('/api/gallery/upload', {
          method: 'POST',
          headers: { Authorization },
          body: formData
        });
        const ct = response.headers.get('content-type');
        if (!response.ok) {
          const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
          throw new Error(err.error || 'Nahrávání selhalo');
        }
        const data = await response.json();
        admin.showNotification(data.message || 'Fotky nahrány', 'success');
      } else {
        // URL path (create or edit)
        const imageUrl = document.getElementById('gImageUrl').value.trim();
        if (!imageUrl) { admin.showNotification('URL obrázku je povinná', 'error'); return; }

        const body = { folder_id: folderId, image_url: imageUrl, identifiers, caption_cz: captionCZ, caption_en: captionEN, display_order: order };
        const url    = id ? `/api/gallery/images/${id}` : '/api/gallery/images';
        const method = id ? 'PUT' : 'POST';

        const response = await fetch(url, {
          method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(body)
        });
        const ct = response.headers.get('content-type');
        if (!response.ok) {
          const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
          throw new Error(err.error || 'Uložení selhalo');
        }
        admin.showNotification('Fotka uložena', 'success');
      }

      document.getElementById('galleryImageModal').classList.remove('open');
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
    if (!confirm('Opravdu smazat tuto fotku?')) return;
    try {
      const response = await fetch(`/api/gallery/images/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Fotka smazána', 'success');
      await this.loadImages();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
