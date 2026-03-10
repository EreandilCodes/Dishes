# CLAUDE.md – Dishes

## Project
Presentation website focused on References (portfolio) with Blog, Gallery, and Inquiries.
Built on Eolite/KanjoWin architecture: Node/Express + sqlite3 + Vanilla JS + Admin UI pattern.

## Session 2026-03-01: Eolite-style Presentational CMS + WYSIWYG + References/Blog/Gallery/Inquiries

---

## Commands

```bash
npm install              # Install dependencies + run postinstall (copies Quill to vendor/)
npm start                # Production: node backend/server.js
npm run dev              # Development with nodemon
```

**Access Points:**
- Public web:  http://localhost:3003/
- Admin panel: http://localhost:3003/admin
- Login:       http://localhost:3003/login
- Default Admin: admin@dishes.cz / admin123

**Port:** 3003 (avoids conflict: KanjoWin 3001, Eolite 3002)

---

## Architecture

### Reuse Principle
Mirrors Eolite patterns exactly:
- `database.js` → `CREATE TABLE IF NOT EXISTS` + `ALTER TABLE try/catch` columns
- `middleware/auth.js` → Named export `{ AuthMiddleware }`, `verifyToken` + `adminOnly`
- Admin manager pattern → Class-based (same interface as Eolite)
- Safe Fetch Pattern → Check content-type before JSON.parse on ALL fetch calls
- i18n → `_cz`/`_en` fields, `pick(czVal, enVal)` helper, `dishes_lang` localStorage key
- EmailService → Non-critical side effect pattern (try/catch, never throws)
- Reorder → ↑/↓ with adjacent `display_order` swap

---

## Backend (ES Modules)

```
backend/
├── server.js             Express entry point, port 3003
├── database.js           SQLite init (same wrapper class as Eolite)
├── middleware/
│   └── auth.js           JWT verify + adminOnly
├── routes/
│   ├── auth.js           POST /login, GET /me (+ login rate limit)
│   ├── menu.js           Menu items CRUD + reorder
│   ├── pages.js          Page content sections key-value store
│   ├── references.js     Reference categories + project references CRUD
│   ├── ref-gallery.js    Reference carousel images CRUD + reorder
│   ├── blog.js           Blog posts CRUD (magazine pattern reuse)
│   ├── gallery.js        Global gallery folders + images + upload (sharp)
│   └── inquiries.js      POST /api/inquiries (public, anti-bot) + admin CRUD
└── services/
    └── email.service.js  Non-critical email (mock/smtp)
```

### Critical import pattern
```javascript
// ✅ CORRECT – named export
import { AuthMiddleware } from '../middleware/auth.js';
// ❌ WRONG
import AuthMiddleware from '../middleware/auth.js';
```

---

## Database Schema

### `users`
Seeded: admin@dishes.cz / admin123

### `menu_items`
```sql
id, menu_key (UNIQUE), label_cz, label_en, href, display_order, is_active, created_at
```
Default seeds: about, services, references, blog, contact

### `page_content`
```sql
id, section_key (UNIQUE), section_title_cz, section_title_en,
content_cz, content_en, image_url, display_order, is_active, created_at
```
Default sections: about_team, about_story, services_intro, contact_info

### `reference_categories`
```sql
id, key (UNIQUE), name_cz, name_en, display_order, is_active, created_at
```

### `project_references`
```sql
id, category_id (FK), title_cz, title_en,
description_cz, description_en (WYSIWYG HTML),
cover_image_url, display_order, is_active, created_at, updated_at
```
> Named `project_references` to avoid SQLite reserved-word conflict

### `reference_gallery_images`
```sql
id, reference_id (FK), image_url, caption_cz, caption_en,
display_order, created_at
```
Each reference has its own carousel image list.

### `blog_posts`
```sql
id, title_cz, title_en, slug (UNIQUE),
content_cz, content_en (WYSIWYG HTML),
excerpt_cz, excerpt_en, image_url, is_published, published_at,
created_at, updated_at
```

### `gallery_folders`
```sql
id, name_cz, name_en, slug (UNIQUE), parent_id (FK self),
display_order, is_active, created_at, updated_at
```

### `gallery_images`
```sql
id, folder_id (FK nullable), image_url,
identifiers TEXT (CSV or JSON – internal tags/IDs),
caption_cz, caption_en, display_order, is_active,
created_at, updated_at
```

### `inquiries`
```sql
id, name, email, phone, message, page_context, status (new/handled), created_at
```

### `settings`
```sql
key (PK), value, updated_at
```
Default: notification_email

---

## API Routes

```
POST   /api/auth/login
GET    /api/auth/me

GET    /api/menu                              # active only (public)
GET    /api/menu/admin/all                    # admin
POST   /api/menu                              # admin
PUT    /api/menu/:id                          # admin
DELETE /api/menu/:id                          # admin
PUT    /api/menu/:id/reorder                  # admin

GET    /api/pages                             # active (public)
GET    /api/pages/admin/all                   # admin
GET    /api/pages/:key                        # single (public)
PUT    /api/pages/:key                        # admin (upsert)

GET    /api/references/categories             # active (public)
GET    /api/references/categories/admin/all   # admin
POST   /api/references/categories             # admin
PUT    /api/references/categories/:id         # admin
DELETE /api/references/categories/:id         # admin (blocked if has refs)
PUT    /api/references/categories/:id/reorder # admin

GET    /api/references                        # active (public), ?category=key
GET    /api/references/admin/all              # admin
GET    /api/references/:id                    # single + gallery_images (public)
POST   /api/references                        # admin
PUT    /api/references/:id                    # admin
DELETE /api/references/:id                    # admin (also deletes ref gallery)
PUT    /api/references/:id/reorder            # admin

GET    /api/ref-gallery?reference_id=X        # public
GET    /api/ref-gallery/admin/all?reference_id=X # admin
POST   /api/ref-gallery                       # admin
PUT    /api/ref-gallery/:id                   # admin
DELETE /api/ref-gallery/:id                   # admin
PUT    /api/ref-gallery/:id/reorder           # admin

GET    /api/blog                              # published (public)
GET    /api/blog/admin/all                    # admin
GET    /api/blog/:slug                        # single published (public)
POST   /api/blog                              # admin
PUT    /api/blog/:id                          # admin
DELETE /api/blog/:id                          # admin

GET    /api/gallery/folders                   # active (public – for browsing)
GET    /api/gallery/folders/admin/all         # admin
POST   /api/gallery/folders                   # admin
PUT    /api/gallery/folders/:id               # admin
DELETE /api/gallery/folders/:id               # admin (blocked if has children/images)
GET    /api/gallery/images                    # admin (also used by gallery picker)
POST   /api/gallery/images                    # admin
PUT    /api/gallery/images/:id                # admin
DELETE /api/gallery/images/:id                # admin
POST   /api/gallery/upload                    # admin (multipart, sharp resize)

POST   /api/inquiries                         # public (anti-bot)
GET    /api/inquiries/admin/all               # admin
PUT    /api/inquiries/:id/status              # admin (new/handled)
DELETE /api/inquiries/:id                     # admin
```

---

## WYSIWYG Decision

**Choice: Store HTML, sanitize at render (Option B)**

Rationale:
- Quill v1.3.7 (self-hosted, no build step) is the editor
- Admin writes rich text; Quill outputs HTML
- HTML stored directly in DB (`content_cz`, `content_en`, `description_cz`, `description_en`)
- On public render: `sanitizeHtml()` in `public.js` strips to strict allowlist
- Allowlist: `p, br, strong, em, b, i, ul, ol, li, a[href], h2, h3, h4, blockquote, span`
- Dangerous `href` values (`javascript:`, `data:`) are stripped
- Links get `rel="noopener noreferrer" target="_blank"` added
- This is browser-side DOM parsing (DOMParser API) – no external sanitizer dependency
- Admin-only writes → low risk; public-side sanitization → defence-in-depth

**Quill setup:**
- `npm install` triggers `postinstall` → `scripts/setup-vendor.js` copies dist files
- Loaded in `admin.html` via `<script src="/vendor/quill.min.js">`
- Initialized per modal: `new Quill(container, { theme: 'snow', ... })`
- Container innerHTML cleared before init (prevents double-init)
- On modal close: instance set to null (Quill v1 has no formal destroy)

---

## Inquiry Anti-Bot

Three layers (identical to Eolite):
1. **Honeypot** – `<input name="website" class="honeypot-field">` (position: absolute; left: -9999px). Bot fills it → server returns 200 silently.
2. **Time check** – `formLoadedAt = Date.now()` set on form render. Submit < 2 seconds → 400.
3. **Rate limit** – 5 req / 5 min / IP (in-memory Map). Auto-cleanup every 10 min. 429 if exceeded.

---

## i18n System

- Language key: `localStorage.getItem('dishes_lang')` (default: `'cz'`)
- Toggle: button in header; calls `setLang('en'|'cz')`, re-renders current view
- DB content: `pick(field_cz, field_en)` → EN if lang=en AND en exists, else CZ
- UI texts: inline in `public.js` ternary (`lang === 'en' ? 'EN' : 'CZ'`)
- Admin panel: Czech only (no i18n needed)

---

## Gallery Picker

`frontend/js/gallery-picker.js` – identical to Eolite.
Browses `/api/gallery/images` (admin-authenticated).
Used in: Pages, References, Ref Gallery, Blog managers.

```javascript
import { bindGalleryPickerBtn } from '../js/gallery-picker.js';
bindGalleryPickerBtn('btnId', 'inputId', this.auth);
bindGalleryPickerBtn('btnId', 'textareaId', this.auth, { multiple: true });
```

---

## Image Upload

- Only Gallery module uploads from disk → `/api/gallery/upload` (multer + sharp)
- All other managers use Gallery Picker to select from existing images
- `multer.memoryStorage()` + `sharp` resize (max 2000×2000, quality 85)
- MIME + extension whitelist: jpg/jpeg/png/webp/gif only

---

## CSS

- `frontend/css/public.css` – structural only, no design (CSS variables ready)
- `frontend/css/admin.css` – structural admin styles
- Future: swap CSS variables at `:root` for full redesign

---

## Frontend Structure

```
frontend/
├── index.html          Public SPA
├── admin.html          Admin panel
├── login.html          Admin login
├── vendor/             Quill dist (auto-populated by npm install)
│   ├── quill.min.js
│   └── quill.snow.css
├── uploads/gallery/    Uploaded images
├── css/
│   ├── public.css
│   └── admin.css
└── js/
    ├── auth.js         AuthManager (dishes_token)
    ├── public.js       PublicApp (router, i18n, sanitizer, all views)
    ├── admin.js        AdminController
    ├── gallery-picker.js
    └── admin/
        ├── pages.js          PagesManager
        ├── menu.js           MenuManager
        ├── ref-categories.js RefCategoriesManager
        ├── references.js     ReferencesManager
        ├── ref-gallery.js    RefGalleryManager
        ├── blog.js           BlogManager
        ├── gallery.js        GalleryManager
        └── inquiries.js      InquiriesManager
```
