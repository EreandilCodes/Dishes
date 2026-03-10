import { AuthManager }         from './auth.js';
import { PagesManager }        from '../admin/pages.js';
import { MenuManager }         from '../admin/menu.js';
import { RefCategoriesManager } from '../admin/ref-categories.js';
import { ReferencesManager }   from '../admin/references.js';
import { RefGalleryManager }   from '../admin/ref-gallery.js';
import { BlogManager }         from '../admin/blog.js';
import { GalleryManager }      from '../admin/gallery.js';
import { InquiriesManager }    from '../admin/inquiries.js';

class AdminController {
  constructor() {
    this.auth         = new AuthManager();
    this.pages        = new PagesManager(this.auth);
    this.menu         = new MenuManager(this.auth);
    this.refCategories = new RefCategoriesManager(this.auth);
    this.references   = new ReferencesManager(this.auth);
    this.refGallery   = new RefGalleryManager(this.auth);
    this.blog         = new BlogManager(this.auth);
    this.gallery      = new GalleryManager(this.auth);
    this.inquiries    = new InquiriesManager(this.auth);

    this.currentSection = 'pages';
    this.init();
  }

  async init() {
    const isAuthenticated = await this.auth.checkAuth();
    if (!isAuthenticated) return;

    this.setupNavigation();

    document.querySelector('.logout-btn').addEventListener('click', () => {
      this.auth.logout();
    });

    document.getElementById('addNewBtn').addEventListener('click', () => {
      this.handleAddNew();
    });

    this.loadSection('pages');
  }

  setupNavigation() {
    document.querySelectorAll('[data-section]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        this.loadSection(link.dataset.section);
      });
    });
  }

  async loadSection(section) {
    document.querySelectorAll('[data-section]').forEach(link => {
      link.classList.toggle('active', link.dataset.section === section);
    });
    document.querySelectorAll('.admin-section').forEach(s => s.classList.remove('active'));

    const sectionEl = document.getElementById(`${section}Section`);
    if (sectionEl) sectionEl.classList.add('active');

    this.currentSection = section;

    const titles = {
      pages:         'Obsah stránek',
      menu:          'Menu',
      refCategories: 'Kategorie referencí',
      references:    'Reference',
      refGallery:    'Galerie referencí',
      blog:          'Blog',
      gallery:       'Galerie',
      inquiries:     'Poptávky'
    };
    document.getElementById('sectionTitle').textContent = titles[section] || section;

    const addBtn = document.getElementById('addNewBtn');
    const noAddSections = ['inquiries', 'pages', 'refGallery'];
    addBtn.style.display = noAddSections.includes(section) ? 'none' : 'inline-flex';

    if (section === 'gallery') {
      addBtn.innerHTML = '+ Přidat fotku';
    } else {
      addBtn.innerHTML = '<span>+</span> Přidat';
    }

    switch (section) {
      case 'pages':         await this.pages.init();        break;
      case 'menu':          await this.menu.init();         break;
      case 'refCategories': await this.refCategories.init(); break;
      case 'references':    await this.references.init();   break;
      case 'refGallery':    await this.refGallery.init();   break;
      case 'blog':          await this.blog.init();         break;
      case 'gallery':       await this.gallery.init();      break;
      case 'inquiries':     await this.inquiries.init();    break;
    }
  }

  handleAddNew() {
    switch (this.currentSection) {
      case 'menu':          this.menu.showModal();          break;
      case 'refCategories': this.refCategories.showModal(); break;
      case 'references':    this.references.showModal();    break;
      case 'blog':          this.blog.showModal();          break;
      case 'gallery':       this.gallery.showModal();       break;
      case 'refGallery':    this.refGallery.showModal();    break;
    }
  }

  showNotification(message, type = 'success') {
    const el = document.getElementById('notification');
    if (!el) return;
    el.textContent = message;
    el.className = `toast ${type} show`;
    setTimeout(() => { el.classList.remove('show'); }, 3500);
  }
}

// Global admin instance (accessed by manager onclick handlers)
window.admin = new AdminController();
