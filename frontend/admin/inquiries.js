/**
 * InquiriesManager – read-only list + status toggle + delete.
 */
export class InquiriesManager {
  constructor(auth) {
    this.auth      = auth;
    this.inquiries = [];
  }

  async init() {
    await this.loadInquiries();
  }

  async loadInquiries() {
    try {
      const response = await fetch('/api/inquiries/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání poptávek');
      }
      if (!ct?.includes('application/json')) throw new Error('Neplatná odpověď');
      this.inquiries = await response.json();
      this.renderInquiries();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderInquiries() {
    const tbody = document.getElementById('inquiriesTableBody');
    if (!tbody) return;
    if (!this.inquiries.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="empty-state">Žádné poptávky</td></tr>';
      return;
    }
    tbody.innerHTML = this.inquiries.map(inq => `
      <tr style="${inq.status === 'new' ? 'font-weight:600' : ''}">
        <td>${inq.name}</td>
        <td><a href="mailto:${inq.email}">${inq.email}</a></td>
        <td>${inq.phone || '–'}</td>
        <td style="font-size:0.8em;color:var(--text-muted)">${inq.page_context || '–'}</td>
        <td>
          <span class="badge ${inq.status === 'new' ? 'badge-warning' : 'badge-success'}">${inq.status === 'new' ? 'Nová' : 'Vyřízeno'}</span>
        </td>
        <td style="font-size:0.78em;color:var(--text-muted)">${new Date(inq.created_at).toLocaleString('cs-CZ')}</td>
        <td style="max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:0.85em" title="${inq.message}">${inq.message}</td>
        <td>
          ${inq.status === 'new'
            ? `<button class="btn-sm" onclick="admin.inquiries.setStatus(${inq.id},'handled')" title="Označit jako vyřízeno">✓ Vyřídit</button>`
            : `<button class="btn-sm" onclick="admin.inquiries.setStatus(${inq.id},'new')" title="Označit jako nové">↩ Znovu</button>`
          }
          <button class="btn-icon btn-danger" onclick="admin.inquiries.deleteInquiry(${inq.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  async setStatus(id, status) {
    try {
      const response = await fetch(`/api/inquiries/${id}/status`, {
        method: 'PUT',
        headers: this.auth.getAuthHeaders(),
        body: JSON.stringify({ status })
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba');
      }
      await this.loadInquiries();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  async deleteInquiry(id) {
    if (!confirm('Opravdu smazat tuto poptávku?')) return;
    try {
      const response = await fetch(`/api/inquiries/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Poptávka smazána', 'success');
      await this.loadInquiries();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
