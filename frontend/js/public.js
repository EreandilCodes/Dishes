/**
 * public.js – Dishes Public SPA
 * Router, i18n, all section loaders, inquiry form, carousel.
 *
 * WYSIWYG SAFETY: sanitizeHtml() strips all HTML to a strict allowlist
 * before inserting rich-text DB content into the DOM.
 * Allowlist: p, br, strong, em, ul, ol, li, a[href], h2, h3, h4, blockquote
 * This prevents XSS from any malformed HTML stored in the DB.
 */

// ── i18n ──────────────────────────────────────────────────────
const LANG_KEY = 'dishes_lang';
let lang = localStorage.getItem(LANG_KEY) || 'cz';

function setLang(l) {
  lang = l;
  localStorage.setItem(LANG_KEY, l);
  app.route();
}

function pick(cz, en) {
  if (lang === 'en' && en && en.trim()) return en;
  return cz || '';
}

// ── XSS prevention: escape HTML entities ──────────────────────
function esc(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ── Allowlist sanitizer for WYSIWYG HTML from DB ──────────────
// DECISION: We store Quill HTML output in DB (admin-only writes).
// On public render we pass through a strict DOM-based allowlist sanitizer.
// This prevents XSS if the DB is ever modified outside the admin UI.
const ALLOWED_TAGS = new Set(['p','br','strong','em','b','i','ul','ol','li','a','h2','h3','h4','blockquote','span']);
const ALLOWED_ATTRS = { a: ['href'] };

function sanitizeHtml(html) {
  if (!html) return '';
  const parser = new DOMParser();
  const doc    = parser.parseFromString(`<body>${html}</body>`, 'text/html');

  function walk(node) {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType !== Node.ELEMENT_NODE) { node.removeChild(child); continue; }

      const tag = child.tagName.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) {
        // Inline: unwrap (keep text content); block: replace with text
        const frag = document.createDocumentFragment();
        Array.from(child.childNodes).forEach(n => frag.appendChild(n.cloneNode(true)));
        node.replaceChild(frag, child);
        continue;
      }

      // Strip disallowed attributes
      const allowedA = ALLOWED_ATTRS[tag] || [];
      Array.from(child.attributes).forEach(attr => {
        if (!allowedA.includes(attr.name)) child.removeAttribute(attr.name);
      });

      // Validate href
      if (tag === 'a') {
        const href = child.getAttribute('href') || '';
        if (/^javascript:/i.test(href) || /^data:/i.test(href)) {
          child.removeAttribute('href');
        }
        child.setAttribute('rel', 'noopener noreferrer');
        child.setAttribute('target', '_blank');
      }

      walk(child);
    }
  }

  walk(doc.body);
  return doc.body.innerHTML;
}

// ── Safe fetch ────────────────────────────────────────────────
async function safeFetch(url) {
  const response = await fetch(url);
  const ct = response.headers.get('content-type');
  if (!response.ok) {
    const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
    throw new Error(err.error || `HTTP ${response.status}`);
  }
  if (!ct?.includes('application/json')) throw new Error('Server returned non-JSON response');
  return response.json();
}

// ── Toast ─────────────────────────────────────────────────────
function showToast(message, type = 'info') {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.className   = `toast show${type === 'error' ? ' error' : ''}`;
  setTimeout(() => el.classList.remove('show'), 4000);
}

// ── App ───────────────────────────────────────────────────────
const app = {
  async route() {
    const path = window.location.pathname;

    if (path.startsWith('/blog/')) {
      const slug = path.replace('/blog/', '').replace(/\/$/, '');
      await this.renderBlogPost(slug);
    } else if (path === '/blog') {
      await this.renderBlogGrid();
    } else if (path.startsWith('/reference/')) {
      const id = path.replace('/reference/', '').replace(/\/$/, '');
      if (id) await this.renderRefDetail(Number(id));
      else await this.renderReferences();
    } else if (path === '/reference') {
      await this.renderReferences();
    } else {
      await this.renderHome();
    }

    await this.renderMenu();
    this.updateLangToggle();
  },

  navigate(path) {
    history.pushState(null, '', path);
    this.route();
  },

  updateLangToggle() {
    const btn = document.getElementById('langToggle');
    if (btn) btn.textContent = lang === 'cz' ? 'EN' : 'CZ';
  },

  // ── Menu ────────────────────────────────────────────────────
  async renderMenu() {
    const ul = document.getElementById('menuList');
    if (!ul) return;
    try {
      const items = await safeFetch('/api/menu');
      ul.innerHTML = items
        .filter(i => i.is_active)
        .map(i => `<li><a href="${esc(i.href)}" data-href="${esc(i.href)}">${esc(pick(i.label_cz, i.label_en))}</a></li>`)
        .join('');

      ul.querySelectorAll('a[data-href]').forEach(a => {
        a.addEventListener('click', (e) => {
          const href = a.getAttribute('data-href');
          if (href && !href.startsWith('http') && !href.startsWith('mailto')) {
            e.preventDefault();
            app.navigate(href.split('#')[0] || '/');
            if (href.includes('#')) {
              setTimeout(() => {
                const el = document.getElementById(href.split('#')[1]);
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }, 100);
            }
          }
        });
      });
    } catch (e) {
      console.error('Menu error:', e);
    }
  },

  // ── Home ────────────────────────────────────────────────────
  async renderHome() {
    const app_el = document.getElementById('app');
    app_el.innerHTML = `<div class="loading-placeholder">Načítám…</div>`;

    try {
      const [pages, refs, posts] = await Promise.all([
        safeFetch('/api/pages'),
        safeFetch('/api/references').catch(() => []),
        safeFetch('/api/blog').catch(() => [])
      ]);

      const getSection = (key) => pages.find(p => p.section_key === key) || {};

      const team    = getSection('about_team');
      const story   = getSection('about_story');
      const services = getSection('services_intro');
      const contact = getSection('contact_info');

      app_el.innerHTML = `
        <!-- About -->
        <section id="about" class="about-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">${esc(pick(team.section_title_cz, team.section_title_en) || 'O nás')}</h2>
            </div>
            <div class="about-subsections">
              <div class="about-content" id="about-team">
                <div class="about-text">
                  <h3>${esc(pick(team.section_title_cz, team.section_title_en) || 'Náš tým')}</h3>
                  <div class="wysiwyg-content">${sanitizeHtml(pick(team.content_cz, team.content_en))}</div>
                </div>
                ${team.image_url ? `<div class="about-image"><img src="${esc(team.image_url)}" alt="${esc(pick(team.section_title_cz, team.section_title_en))}"></div>` : ''}
              </div>
              <div class="about-content" id="about-story">
                <div class="about-text">
                  <h3>${esc(pick(story.section_title_cz, story.section_title_en) || 'Náš příběh')}</h3>
                  <div class="wysiwyg-content">${sanitizeHtml(pick(story.content_cz, story.content_en))}</div>
                </div>
                ${story.image_url ? `<div class="about-image"><img src="${esc(story.image_url)}" alt=""></div>` : ''}
              </div>
            </div>
          </div>
        </section>

        <!-- Services -->
        <section id="services" class="services-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">${esc(pick(services.section_title_cz, services.section_title_en) || 'Služby')}</h2>
            </div>
            <div class="services-content">
              <div class="services-text wysiwyg-content">${sanitizeHtml(pick(services.content_cz, services.content_en))}</div>
              ${services.image_url ? `<div class="services-image"><img src="${esc(services.image_url)}" alt=""></div>` : ''}
            </div>
          </div>
        </section>

        <!-- References preview -->
        <section id="references-preview" class="references-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">${lang === 'en' ? 'References' : 'Reference'}</h2>
              <a href="/reference" onclick="app.navigate('/reference');return false;" style="font-size:0.9rem">${lang === 'en' ? 'View all →' : 'Zobrazit vše →'}</a>
            </div>
            ${this._buildRefGrid(refs.slice(0, 6))}
          </div>
        </section>

        <!-- Blog preview -->
        <section id="blog-preview" class="blog-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">Blog</h2>
              <a href="/blog" onclick="app.navigate('/blog');return false;" style="font-size:0.9rem">${lang === 'en' ? 'All posts →' : 'Všechny články →'}</a>
            </div>
            ${this._buildBlogGrid(posts.slice(0, 3))}
          </div>
        </section>

        <!-- Contact -->
        <section id="contact" class="contact-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">${esc(pick(contact.section_title_cz, contact.section_title_en) || 'Kontakt')}</h2>
            </div>
            <div class="contact-layout">
              <div class="contact-info">
                <div class="contact-info-content wysiwyg-content">${sanitizeHtml(pick(contact.content_cz, contact.content_en))}</div>
              </div>
              <div class="contact-form-wrap">
                ${this._buildInquiryForm()}
              </div>
            </div>
          </div>
        </section>
      `;

      this._bindRefCards();
      this._bindBlogCards();
      this._bindInquiryForm();

    } catch (e) {
      app_el.innerHTML = `<div class="loading-placeholder">Chyba při načítání obsahu: ${esc(e.message)}</div>`;
    }
  },

  // ── References page ─────────────────────────────────────────
  async renderReferences() {
    const app_el = document.getElementById('app');
    app_el.innerHTML = `<div class="loading-placeholder">Načítám reference…</div>`;

    try {
      const [categories, refs] = await Promise.all([
        safeFetch('/api/references/categories'),
        safeFetch('/api/references')
      ]);

      let activeCatId = null;

      const renderRefSection = () => {
        const filtered = activeCatId
          ? refs.filter(r => r.category_id === activeCatId)
          : refs;

        document.getElementById('refsGrid').innerHTML = this._buildRefGrid(filtered) ||
          `<p class="empty-placeholder">${lang === 'en' ? 'No references in this category.' : 'Žádné reference v této kategorii.'}</p>`;
        this._bindRefCards();
      };

      app_el.innerHTML = `
        <section class="references-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">${lang === 'en' ? 'References' : 'Reference'}</h2>
            </div>
            <div class="ref-tabs">
              <button class="ref-tab-btn active" data-cat-id="">
                ${lang === 'en' ? 'All' : 'Vše'}
              </button>
              ${categories.map(c => `
                <button class="ref-tab-btn" data-cat-id="${c.id}">
                  ${esc(pick(c.name_cz, c.name_en))}
                </button>
              `).join('')}
            </div>
            <div id="refsGrid" class="ref-grid"></div>
          </div>
        </section>
      `;

      renderRefSection();

      document.querySelectorAll('.ref-tab-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.ref-tab-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          activeCatId = btn.dataset.catId ? Number(btn.dataset.catId) : null;
          renderRefSection();
        });
      });
    } catch (e) {
      app_el.innerHTML = `<div class="loading-placeholder">Chyba: ${esc(e.message)}</div>`;
    }
  },

  // ── Reference detail ─────────────────────────────────────────
  async renderRefDetail(id) {
    const modal   = document.getElementById('refDetailModal');
    const content = document.getElementById('refDetailContent');
    if (!modal || !content) return;

    content.innerHTML = '<div class="loading-placeholder">Načítám…</div>';
    modal.style.display = 'flex';

    try {
      const ref = await safeFetch(`/api/references/${id}`);
      const gallery = ref.gallery_images || [];

      content.innerHTML = `
        <div class="ref-detail">
          <div class="ref-detail-category" style="font-size:0.82em;color:var(--color-muted);margin-bottom:0.5rem">
            ${esc(pick(ref.category_name_cz, ref.category_name_en) || '')}
          </div>
          <h2 class="ref-detail-title">${esc(pick(ref.title_cz, ref.title_en))}</h2>

          ${ref.cover_image_url && !gallery.length
            ? `<img src="${esc(ref.cover_image_url)}" alt="${esc(pick(ref.title_cz, ref.title_en))}" style="width:100%;max-height:400px;object-fit:cover;border-radius:6px;margin-bottom:1rem;">`
            : ''
          }

          ${gallery.length ? this._buildCarousel(gallery) : ''}

          <div class="ref-detail-desc wysiwyg-content">
            ${sanitizeHtml(pick(ref.description_cz, ref.description_en))}
          </div>
        </div>
      `;

      if (gallery.length) this._initCarousel(content);
    } catch (e) {
      content.innerHTML = `<div class="empty-placeholder">Chyba: ${esc(e.message)}</div>`;
    }
  },

  _buildCarousel(images) {
    return `
      <div class="carousel" id="refCarousel">
        <div class="carousel-track" id="carouselTrack">
          ${images.map(img => `
            <div class="carousel-slide">
              <img src="${esc(img.image_url)}" alt="${esc(pick(img.caption_cz, img.caption_en) || '')}">
              ${pick(img.caption_cz, img.caption_en)
                ? `<p class="carousel-caption">${esc(pick(img.caption_cz, img.caption_en))}</p>`
                : ''}
            </div>`).join('')}
        </div>
        <div class="carousel-controls">
          <button class="carousel-btn" id="carouselPrev">◀</button>
          <div class="carousel-dots" id="carouselDots">
            ${images.map((_, i) => `<button class="carousel-dot${i === 0 ? ' active' : ''}" data-slide="${i}"></button>`).join('')}
          </div>
          <button class="carousel-btn" id="carouselNext">▶</button>
        </div>
      </div>
    `;
  },

  _initCarousel(container) {
    const track  = container.querySelector('#carouselTrack');
    const dots   = container.querySelectorAll('.carousel-dot');
    const prevBtn = container.querySelector('#carouselPrev');
    const nextBtn = container.querySelector('#carouselNext');
    if (!track) return;

    let current = 0;
    const total = track.children.length;

    const goTo = (idx) => {
      current = (idx + total) % total;
      track.style.transform = `translateX(-${current * 100}%)`;
      dots.forEach((d, i) => d.classList.toggle('active', i === current));
    };

    if (prevBtn) prevBtn.addEventListener('click', () => goTo(current - 1));
    if (nextBtn) nextBtn.addEventListener('click', () => goTo(current + 1));
    dots.forEach(dot => {
      dot.addEventListener('click', () => goTo(Number(dot.dataset.slide)));
    });
  },

  // ── Blog grid ────────────────────────────────────────────────
  async renderBlogGrid() {
    const app_el = document.getElementById('app');
    app_el.innerHTML = `<div class="loading-placeholder">Načítám blog…</div>`;

    try {
      const posts = await safeFetch('/api/blog');
      app_el.innerHTML = `
        <section class="blog-section">
          <div class="container">
            <div class="section-header">
              <h2 class="section-title">Blog</h2>
            </div>
            ${this._buildBlogGrid(posts)}
          </div>
        </section>
      `;
      this._bindBlogCards();
    } catch (e) {
      app_el.innerHTML = `<div class="loading-placeholder">Chyba: ${esc(e.message)}</div>`;
    }
  },

  // ── Blog post detail ─────────────────────────────────────────
  async renderBlogPost(slug) {
    const modal   = document.getElementById('blogPostModal');
    const content = document.getElementById('blogPostContent');
    if (!modal || !content) return;

    content.innerHTML = '<div class="loading-placeholder">Načítám…</div>';
    modal.style.display = 'flex';

    try {
      const post = await safeFetch(`/api/blog/${slug}`);
      const date = post.published_at
        ? new Date(post.published_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'cs-CZ')
        : '';

      content.innerHTML = `
        <article class="blog-post">
          ${post.image_url ? `<img src="${esc(post.image_url)}" alt="${esc(pick(post.title_cz, post.title_en))}" class="blog-post-cover">` : ''}
          <h1 class="blog-post-title">${esc(pick(post.title_cz, post.title_en))}</h1>
          <p class="blog-post-meta">${date}</p>
          <div class="blog-post-content wysiwyg-content">
            ${sanitizeHtml(pick(post.content_cz, post.content_en))}
          </div>
        </article>
      `;
    } catch (e) {
      content.innerHTML = `<div class="empty-placeholder">Článek nebyl nalezen.</div>`;
    }
  },

  // ── Helpers – build grids ────────────────────────────────────
  _buildRefGrid(refs) {
    if (!refs.length) {
      return `<p class="empty-placeholder">${lang === 'en' ? 'No references yet.' : 'Žádné reference.'}</p>`;
    }
    return `<div class="ref-grid">${refs.map(ref => `
      <div class="ref-card" data-ref-id="${ref.id}"
           onclick="app.openRefDetail(${ref.id})">
        ${ref.cover_image_url
          ? `<img src="${esc(ref.cover_image_url)}" alt="${esc(pick(ref.title_cz, ref.title_en))}" class="ref-card-img">`
          : `<div class="ref-card-img-placeholder">${lang === 'en' ? 'No image' : 'Bez obrázku'}</div>`
        }
        <div class="ref-card-body">
          <div class="ref-card-title">${esc(pick(ref.title_cz, ref.title_en))}</div>
          <div class="ref-card-category">${esc(pick(ref.category_name_cz, ref.category_name_en) || '')}</div>
        </div>
      </div>`).join('')}</div>`;
  },

  _buildBlogGrid(posts) {
    if (!posts.length) {
      return `<p class="empty-placeholder">${lang === 'en' ? 'No posts yet.' : 'Žádné články.'}</p>`;
    }
    return `<div class="blog-grid">${posts.map(p => {
      const excerpt = pick(p.excerpt_cz, p.excerpt_en);
      const date    = p.published_at
        ? new Date(p.published_at).toLocaleDateString(lang === 'en' ? 'en-GB' : 'cs-CZ')
        : '';
      return `
        <div class="blog-card" data-slug="${esc(p.slug)}"
             onclick="app.openBlogPost('${esc(p.slug)}')">
          ${p.image_url
            ? `<img src="${esc(p.image_url)}" alt="${esc(pick(p.title_cz, p.title_en))}" class="blog-card-img">`
            : `<div class="blog-card-img-placeholder"></div>`
          }
          <div class="blog-card-body">
            <div class="blog-card-title">${esc(pick(p.title_cz, p.title_en))}</div>
            ${excerpt ? `<div class="blog-card-excerpt">${esc(excerpt)}</div>` : ''}
            ${date ? `<div class="blog-card-date">${date}</div>` : ''}
          </div>
        </div>`;
    }).join('')}</div>`;
  },

  _bindRefCards() {
    // Cards already have onclick, but also support keyboard
    document.querySelectorAll('.ref-card').forEach(card => {
      card.setAttribute('tabindex', '0');
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.openRefDetail(Number(card.dataset.refId));
      });
    });
  },

  _bindBlogCards() {
    document.querySelectorAll('.blog-card').forEach(card => {
      card.setAttribute('tabindex', '0');
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.openBlogPost(card.dataset.slug);
      });
    });
  },

  openRefDetail(id) {
    this.renderRefDetail(id);
    const modal = document.getElementById('refDetailModal');
    if (modal) modal.style.display = 'flex';
  },

  openBlogPost(slug) {
    this.renderBlogPost(slug);
    const modal = document.getElementById('blogPostModal');
    if (modal) modal.style.display = 'flex';
  },

  // ── Inquiry form ─────────────────────────────────────────────
  _buildInquiryForm() {
    return `
      <form class="inquiry-form" id="inquiryForm" novalidate>
        <!-- Honeypot – must stay empty -->
        <input class="honeypot-field" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
        <input type="hidden" id="formLoadedAt">

        <div class="form-group">
          <label for="inquiryName">${lang === 'en' ? 'Name *' : 'Jméno *'}</label>
          <input type="text" id="inquiryName" name="name" required>
        </div>
        <div class="form-group">
          <label for="inquiryEmail">${lang === 'en' ? 'Email *' : 'Email *'}</label>
          <input type="email" id="inquiryEmail" name="email" required>
        </div>
        <div class="form-group">
          <label for="inquiryPhone">${lang === 'en' ? 'Phone' : 'Telefon'}</label>
          <input type="tel" id="inquiryPhone" name="phone">
        </div>
        <div class="form-group">
          <label for="inquiryMessage">${lang === 'en' ? 'Message *' : 'Zpráva *'}</label>
          <textarea id="inquiryMessage" name="message" required></textarea>
        </div>
        <div id="inquiryError" class="form-error" style="display:none"></div>
        <button type="submit" class="btn-submit" id="inquirySubmitBtn">
          ${lang === 'en' ? 'Send inquiry' : 'Odeslat poptávku'}
        </button>
      </form>
    `;
  },

  _bindInquiryForm() {
    const form = document.getElementById('inquiryForm');
    if (!form || form.dataset.bound) return;
    form.dataset.bound = '1';

    // Set load timestamp
    const tsField = document.getElementById('formLoadedAt');
    if (tsField) tsField.value = String(Date.now());

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errorEl = document.getElementById('inquiryError');
      const submitBtn = document.getElementById('inquirySubmitBtn');
      if (errorEl) errorEl.style.display = 'none';
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = lang === 'en' ? 'Sending…' : 'Odesílám…'; }

      try {
        const payload = {
          name:          form.querySelector('[name="name"]').value.trim(),
          email:         form.querySelector('[name="email"]').value.trim(),
          phone:         form.querySelector('[name="phone"]').value.trim() || undefined,
          message:       form.querySelector('[name="message"]').value.trim(),
          website:       form.querySelector('[name="website"]').value,
          form_loaded_at: document.getElementById('formLoadedAt').value,
          page_context:  window.location.pathname
        };

        const response = await fetch('/api/inquiries', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const ct = response.headers.get('content-type');
        if (!response.ok) {
          const err = ct?.includes('application/json') ? await response.json() : { error: await response.text() };
          throw new Error(err.error || (lang === 'en' ? 'Submission failed' : 'Odeslání selhalo'));
        }

        form.reset();
        if (tsField) tsField.value = String(Date.now());
        showToast(lang === 'en' ? 'Your inquiry has been sent. We will contact you soon.' : 'Poptávka odeslána. Brzy vás kontaktujeme.');
      } catch (err) {
        if (errorEl) { errorEl.textContent = err.message; errorEl.style.display = 'block'; }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = lang === 'en' ? 'Send inquiry' : 'Odeslat poptávku';
        }
      }
    });
  }
};

// ── Bootstrap ─────────────────────────────────────────────────
window.app = app;
window.addEventListener('popstate', () => app.route());

// Lang toggle
document.addEventListener('DOMContentLoaded', () => {
  // Lang toggle button
  const langBtn = document.getElementById('langToggle');
  if (langBtn) {
    langBtn.addEventListener('click', () => setLang(lang === 'cz' ? 'en' : 'cz'));
  }

  // Hamburger (mobile)
  const hamburger = document.getElementById('hamburger');
  const nav = document.getElementById('siteNav');
  if (hamburger && nav) {
    hamburger.addEventListener('click', () => nav.classList.toggle('open'));
  }

  // Close modals on overlay click
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.style.display = 'none';
    });
  });

  // Close modal buttons
  document.getElementById('refDetailClose')?.addEventListener('click', () => {
    document.getElementById('refDetailModal').style.display = 'none';
  });
  document.getElementById('blogPostClose')?.addEventListener('click', () => {
    document.getElementById('blogPostModal').style.display = 'none';
  });

  app.route();
});
