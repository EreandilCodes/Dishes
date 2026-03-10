import { bindGalleryPickerBtn } from '../js/gallery-picker.js';

/**
 * BlogManager – CRUD for blog_posts.
 * WYSIWYG via Quill for content_cz/content_en.
 */
export class BlogManager {
  constructor(auth) {
    this.auth  = auth;
    this.posts = [];
    this.current = null;
    this._quillCZ = null;
    this._quillEN = null;
  }

  async init() {
    await this.loadPosts();
    bindGalleryPickerBtn('btnPickBlogImage', 'blogImageUrl', this.auth);
    this._bindModalClose();
  }

  _bindModalClose() {
    const modal = document.getElementById('blogModal');
    if (!modal || modal.dataset.closeBound) return;
    modal.dataset.closeBound = '1';
    modal.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
      btn.addEventListener('click', () => this._closeModal());
    });
  }

  _closeModal() {
    document.getElementById('blogModal').classList.remove('open');
    this._quillCZ = null;
    this._quillEN = null;
  }

  async loadPosts() {
    try {
      const response = await fetch('/api/blog/admin/all', {
        headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Chyba při načítání článků');
      }
      if (!ct?.includes('application/json')) throw new Error('Neplatná odpověď');
      this.posts = await response.json();
      this.renderPosts();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  renderPosts() {
    const tbody = document.getElementById('blogTableBody');
    if (!tbody) return;
    if (!this.posts.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Žádné články. Klikněte na "+ Přidat".</td></tr>';
      return;
    }
    tbody.innerHTML = this.posts.map(p => `
      <tr>
        <td>${p.image_url
          ? `<img src="${p.image_url}" alt="" style="width:60px;height:40px;object-fit:cover;border-radius:4px;">`
          : '<span style="color:var(--text-muted)">–</span>'}</td>
        <td><strong>${p.title_cz}</strong></td>
        <td><code style="font-size:0.78em">${p.slug}</code></td>
        <td><span class="badge ${p.is_published ? 'badge-success' : 'badge-muted'}">${p.is_published ? 'Publikováno' : 'Koncept'}</span></td>
        <td style="font-size:0.8em;color:var(--text-muted)">${new Date(p.created_at).toLocaleDateString('cs-CZ')}</td>
        <td>
          <button class="btn-icon" onclick="admin.blog.editPost(${p.id})" title="Upravit">✏️</button>
          <button class="btn-icon btn-danger" onclick="admin.blog.deletePost(${p.id})" title="Smazat">🗑</button>
        </td>
      </tr>`).join('');
  }

  showModal(post = null) {
    this.current = post;
    const modal = document.getElementById('blogModal');
    const form  = document.getElementById('blogForm');
    if (!modal || !form) return;

    form.reset();
    document.getElementById('blogModalTitle').textContent = post ? 'Upravit článek' : 'Nový článek';

    if (post) {
      document.getElementById('blogPostId').value     = post.id;
      document.getElementById('blogTitleCZ').value    = post.title_cz || '';
      document.getElementById('blogTitleEN').value    = post.title_en || '';
      document.getElementById('blogExcerptCZ').value  = post.excerpt_cz || '';
      document.getElementById('blogExcerptEN').value  = post.excerpt_en || '';
      document.getElementById('blogImageUrl').value   = post.image_url || '';
      document.getElementById('blogIsPublished').checked = !!post.is_published;
    }

    modal.classList.add('open');

    setTimeout(() => {
      this._quillCZ = this._initQuill('blogEditorCZ', post?.content_cz || '');
      this._quillEN = this._initQuill('blogEditorEN', post?.content_en || '');
    }, 50);

    form.onsubmit = null;
    setTimeout(() => {
      form.onsubmit = (e) => { e.preventDefault(); this.savePost(); };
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
          ['blockquote'],
          ['clean']
        ]
      }
    });
    if (initialHtml) editor.clipboard.dangerouslyPasteHTML(initialHtml);
    return editor;
  }

  async savePost() {
    try {
      const id   = document.getElementById('blogPostId').value;
      const data = {
        title_cz:    document.getElementById('blogTitleCZ').value.trim(),
        title_en:    document.getElementById('blogTitleEN').value.trim() || null,
        content_cz:  this._quillCZ ? this._quillCZ.root.innerHTML : null,
        content_en:  this._quillEN ? this._quillEN.root.innerHTML : null,
        excerpt_cz:  document.getElementById('blogExcerptCZ').value.trim() || null,
        excerpt_en:  document.getElementById('blogExcerptEN').value.trim() || null,
        image_url:   document.getElementById('blogImageUrl').value.trim() || null,
        is_published: document.getElementById('blogIsPublished').checked
      };

      if (!data.title_cz) { admin.showNotification('Název (CZ) je povinný', 'error'); return; }

      const url    = id ? `/api/blog/${id}` : '/api/blog';
      const method = id ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method, headers: this.auth.getAuthHeaders(), body: JSON.stringify(data)
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Uložení selhalo');
      }

      admin.showNotification('Článek uložen', 'success');
      this._closeModal();
      await this.loadPosts();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }

  editPost(id) {
    const post = this.posts.find(p => p.id === id);
    if (post) this.showModal(post);
  }

  async deletePost(id) {
    if (!confirm('Opravdu smazat tento článek?')) return;
    try {
      const response = await fetch(`/api/blog/${id}`, {
        method: 'DELETE', headers: this.auth.getAuthHeaders()
      });
      const ct = response.headers.get('content-type');
      if (!response.ok) {
        const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
        throw new Error(err.error || 'Smazání selhalo');
      }
      admin.showNotification('Článek smazán', 'success');
      await this.loadPosts();
    } catch (error) {
      admin.showNotification('Chyba: ' + error.message, 'error');
    }
  }
}
