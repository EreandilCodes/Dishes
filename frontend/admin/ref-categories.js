/**
 * RefCategoriesManager – CRUD + reorder for reference_categories.
 */
export class RefCategoriesManager {
  constructor(auth) {
    this.auth  = auth;
    this.items = [];
    this.current = null;
  }

  async init() {
    await this.loadItems();
    this._bindModalClose();
  }

  _bindModalClose() {
    const modal = document.getElementById('refCategoryModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => modal.classList.remove('open'));
    });
  }

  async loadItems() {
    try {
      const response = await fetch('/api/references/categories/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání kategorií');
      }
      this.items = await response.json();
      this.renderItems();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderItems() {
    const tbody = document.getElementById('refCategoriesTableBody');
    if (!tbody) return;
    if (!this.items.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Žádné kategorie. Klikněte na "+ Přidat".</td></tr>';
      return;
    }
    tbody.innerHTML = this.items.map(cat => `
      <tr>
        <td>
          <button class="btn-icon" onclick="admin.refCategories.reorderItem(${cat.id},'up')" title="Nahoru">↑</button>
          <button class="btn-icon" onclick="admin.refCategories.reorderItem(${cat.id},'down')" title="Dolů">↓</button>
        </td>
        <td><code style="font-size:0.8em">${cat.key}</code></td>
        <td>${cat.name_cz}</td>
        <td>${cat.name_en || '–'}</td>
        <td><span class="badge ${cat.is_active ? 'badge-success' : 'badge-warning'}">${cat.is_active ? 'Aktivní' : 'Skrytá'}</span></td>
        <td>
          <button class="btn-icon" onclick="admin.refCategories.editItem(${cat.id})" title="Upravit">✏️</button>
          <button class="btn-icon btn-danger" onclick="admin.refCategories.deleteItem(${cat.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  showModal(item = null) {
    this.current = item;
    const modal = document.getElementById('refCategoryModal');
    const form  = document.getElementById('refCategoryForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('refCategoryModalTitle').textContent = item ? 'Upravit kategorii' : 'Nová kategorie';

    if (item) {
      document.getElementById('refCategoryId').value     = item.id;
      document.getElementById('refCategoryNameCZ').value = item.name_cz || '';
      document.getElementById('refCategoryNameEN').value = item.name_en || '';
      document.getElementById('refCategoryKey').value    = item.key || '';
      document.getElementById('refCategoryActive').checked = !!item.is_active;
    } else {
      document.getElementById('refCategoryActive').checked = true;
    }

    modal.classList.add('open');
    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.saveItem(); };
    }, 50);
  }

  async saveItem() {
    try {
      const id   = document.getElementById('refCategoryId').value;
      const data = {
        name_cz:  document.getElementById('refCategoryNameCZ').value.trim(),
        name_en:  document.getElementById('refCategoryNameEN').value.trim() || null,
        key:      document.getElementById('refCategoryKey').value.trim() || null,
        is_active: document.getElementById('refCategoryActive').checked
      };

      if (!data.name_cz) { admin.showNotification('Název (CZ) je povinný', 'error'); return; }

      const url    = id ? `/api/references/categories/${id}` : '/api/references/categories';
      const method = id ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Kategorie uložena', 'success');
      document.getElementById('refCategoryModal').classList.remove('open');
      await this.loadItems();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  editItem(id) {
    const item = this.items.find(i => i.id === id);
    if (item) this.showModal(item);
  }

  async deleteItem(id) {
    if (!confirm('Opravdu smazat tuto kategorii?')) return;
    try {
      const response = await fetch(`/api/references/categories/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Kategorie smazána', 'success');
      await this.loadItems();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  async reorderItem(id, direction) {
    try {
      const response = await fetch(`/api/references/categories/${id}/reorder`, {
        method: 'PUT',
        headers: this.auth.getAuthHeaders(),
        body: JSON.stringify({ direction })
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Přesun selhal');
      }
      await this.loadItems();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
