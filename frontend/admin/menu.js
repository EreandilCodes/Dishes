/**
 * MenuManager – CRUD + reorder for menu_items.
 */
export class MenuManager {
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
    const modal = document.getElementById('menuModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => modal.classList.remove('open'));
    });
  }

  async loadItems() {
    try {
      const response = await fetch('/api/menu/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání menu');
      }
      this.items = await response.json();
      this.renderItems();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderItems() {
    const tbody = document.getElementById('menuTableBody');
    if (!tbody) return;
    if (!this.items.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">Žádné položky menu</td></tr>';
      return;
    }
    tbody.innerHTML = this.items.map(item => `
      <tr>
        <td>
          <button class="btn-icon" onclick="admin.menu.reorderItem(${item.id},'up')" title="Nahoru">↑</button>
          <button class="btn-icon" onclick="admin.menu.reorderItem(${item.id},'down')" title="Dolů">↓</button>
        </td>
        <td><code style="font-size:0.8em">${item.menu_key}</code></td>
        <td>${item.label_cz}</td>
        <td>${item.label_en || '–'}</td>
        <td><code style="font-size:0.78em">${item.href}</code></td>
        <td><span class="badge ${item.is_active ? 'badge-success' : 'badge-warning'}">${item.is_active ? 'Aktivní' : 'Skrytá'}</span></td>
        <td>
          <button class="btn-icon" onclick="admin.menu.editItem(${item.id})" title="Upravit">✏️</button>
          <button class="btn-icon btn-danger" onclick="admin.menu.deleteItem(${item.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  showModal(item = null) {
    this.current = item;
    const modal = document.getElementById('menuModal');
    const form  = document.getElementById('menuForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('menuModalTitle').textContent = item ? 'Upravit položku' : 'Nová položka menu';

    if (item) {
      document.getElementById('menuItemId').value  = item.id;
      document.getElementById('menuKey').value      = item.menu_key;
      document.getElementById('menuLabelCZ').value  = item.label_cz || '';
      document.getElementById('menuLabelEN').value  = item.label_en || '';
      document.getElementById('menuHref').value     = item.href || '';
      document.getElementById('menuOrder').value    = item.display_order;
      document.getElementById('menuIsActive').checked = !!item.is_active;
    } else {
      document.getElementById('menuIsActive').checked = true;
    }

    modal.classList.add('open');
    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.saveItem(); };
    }, 50);
  }

  async saveItem() {
    try {
      const id     = document.getElementById('menuItemId').value;
      const data   = {
        menu_key:      document.getElementById('menuKey').value.trim(),
        label_cz:      document.getElementById('menuLabelCZ').value.trim(),
        label_en:      document.getElementById('menuLabelEN').value.trim() || null,
        href:          document.getElementById('menuHref').value.trim(),
        display_order: Number(document.getElementById('menuOrder').value) || 0,
        is_active:     document.getElementById('menuIsActive').checked
      };

      if (!data.label_cz || !data.href) {
        admin.showNotification('Název CZ a odkaz jsou povinné', 'error'); return;
      }

      const url    = id ? `/api/menu/${id}` : '/api/menu';
      const method = id ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Položka uložena', 'success');
      document.getElementById('menuModal').classList.remove('open');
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
    if (!confirm('Opravdu smazat tuto položku menu?')) return;
    try {
      const response = await fetch(`/api/menu/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Položka smazána', 'success');
      await this.loadItems();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  async reorderItem(id, direction) {
    try {
      const response = await fetch(`/api/menu/${id}/reorder`, {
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
