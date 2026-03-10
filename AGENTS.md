# AGENTS.md – Dishes

## Project Rules for All AI Agents

These rules apply to ALL work done on the Dishes project.
Inherited from Eolite/KanjoWin architecture. Additional rules specific to Dishes are marked **[Dishes]**.

---

## Core Principle

**Reuse existing architecture before creating new patterns.**

This project is intentionally built on the Eolite/KanjoWin architecture.
Do not introduce new frameworks, libraries, or architectural patterns without explicit user approval.

---

## Code Rules

### 1. Safe Fetch Pattern – MANDATORY

All frontend fetch calls MUST check content-type before JSON.parse. No exceptions.

```javascript
// ✅ CORRECT
const response = await fetch(url, options);
const contentType = response.headers.get('content-type');
if (!response.ok) {
  const err = contentType?.includes('application/json')
    ? await response.json()
    : { error: await response.text() };
  throw new Error(err.error || 'Request failed');
}
const data = await response.json();

// ❌ WRONG – crashes on non-JSON responses
const data = await fetch(url).then(r => r.json());
```

In `public.js`, use the `safeFetch(url)` helper instead of raw `fetch`.

### 2. Email is always non-critical

Email failures must NEVER block request handling.

```javascript
// ✅ CORRECT
try {
  await emailService.sendInquiryNotification(inquiry);
} catch (err) {
  console.error('Email failed (non-critical):', err.message);
}
```

### 3. Admin features follow existing manager pattern

New admin sections must implement the same class structure:
```javascript
class XManager {
  constructor(auth) { this.auth = auth; this.items = []; }
  async init() { await this.loadItems(); }
  async loadItems() { /* Safe Fetch Pattern */ }
  renderItems() { /* innerHTML into tbody */ }
  showModal(item = null) { /* fill form + onsubmit */ }
  async saveItem() { /* POST or PUT */ }
  async deleteItem(id) { /* confirm + DELETE */ }
}
```

### 4. All public forms must include anti-bot protection **[Dishes]**

Every public-facing form MUST have at minimum:
- **Honeypot** – hidden `<input name="website" class="honeypot-field">` (CSS: `position:absolute;left:-9999px`). If filled → server silently returns 200.
- **Time check** – `form_loaded_at = Date.now()` sent in payload. Submit < 2s → 400.
- **Rate limit** – 5 req / 5 min / IP (in-memory Map). 429 if exceeded.

Backend pattern (inquiries.js):
```javascript
// Honeypot: silent 200
if (website && website.trim() !== '') return res.status(200).json({ message: 'ok' });
// Time check
if (form_loaded_at && Date.now() - Number(form_loaded_at) < 2000) {
  return res.status(400).json({ error: 'Formulář byl odeslán příliš rychle.' });
}
```

### 5. AuthMiddleware import – named export only

```javascript
// ✅ CORRECT
import { AuthMiddleware } from '../middleware/auth.js';
// ❌ WRONG (crashes – no default export)
import AuthMiddleware from '../middleware/auth.js';
```

### 6. Database pattern

Always use:
- `CREATE TABLE IF NOT EXISTS` (never DROP and recreate)
- `ALTER TABLE ... ADD COLUMN` wrapped in try/catch for new columns
- No `BEGIN/COMMIT` transactions
- No migration runner (inline in database.js is sufficient)

### 7. i18n

- DB fields: use `_cz` / `_en` suffix pairs
- Frontend: `pick(czVal, enVal)` helper (returns EN if lang=en AND en exists, else CZ)
- Language stored in `localStorage.getItem('dishes_lang')` (default: `'cz'`)
- Never hardcode language-specific text in HTML

### 8. No `required` on hidden form fields

Never put `required` attribute on inputs inside conditionally hidden containers.

### 9. Image upload architecture – CRITICAL

**Only Gallery module uploads files from disk.**

```
Gallery admin:      ✅ uploads via /api/gallery/upload (multer + sharp)
References:         ❌ Gallery Picker only
Blog:               ❌ Gallery Picker only
Pages:              ❌ Gallery Picker only
```

Multipart fetch: ONLY pass `{ Authorization }` header, NOT `Content-Type`.
```javascript
// ✅ CORRECT
const { Authorization } = this.auth.getAuthHeaders();
await fetch('/api/gallery/upload', { method: 'POST', headers: { Authorization }, body: formData });

// ❌ WRONG
await fetch('/api/gallery/upload', { method: 'POST', headers: this.auth.getAuthHeaders(), body: formData });
```

### 10. WYSIWYG HTML sanitization – MANDATORY **[Dishes]**

When rendering WYSIWYG content (`content_cz`, `content_en`, `description_cz`, `description_en`)
from the DB into the public page, ALWAYS pass through `sanitizeHtml()`:

```javascript
// ✅ CORRECT – allowlist sanitization
container.innerHTML = sanitizeHtml(pick(item.content_cz, item.content_en));

// ❌ WRONG – XSS risk
container.innerHTML = item.content_cz;
```

The `sanitizeHtml()` function in `public.js` uses DOMParser + allowlist:
- Allowed tags: `p, br, strong, em, b, i, ul, ol, li, a, h2, h3, h4, blockquote, span`
- Allowed attributes: `a[href]` only (validated: no `javascript:` or `data:`)
- Auto-added: `rel="noopener noreferrer" target="_blank"` on all links

Structural fields (titles, slugs, image URLs, captions) MUST use `esc()`.

### 11. esc() for structural fields – MANDATORY **[Dishes]**

```javascript
// ✅ CORRECT – structural field
ul.innerHTML = `<li><a href="${esc(item.href)}">${esc(item.label)}</a></li>`;

// ❌ WRONG
ul.innerHTML = `<li><a href="${item.href}">${item.label}</a></li>`;
```

### 12. Quill editor lifecycle **[Dishes]**

- Initialize on modal open (`setTimeout(() => {...}, 50)`)
- Clear container before init (`container.innerHTML = ''`) to prevent double-init
- Set instance to `null` on modal close
- Never initialize globally – only in modal context

### 13. Security rules

- Login endpoint: rate limit (10 attempts / 15 min / IP)
- Gallery upload: MIME + extension whitelist
- Security headers set in server.js: `X-Content-Type-Options`, `X-Frame-Options`
- Never log credentials to stdout
- JWT_SECRET: warn if not set in env

---

## What NOT to do

- ❌ No new frameworks (React, Vue, etc.)
- ❌ No full rewrites of existing patterns
- ❌ No BEGIN/COMMIT transactions
- ❌ No new auth system – reuse JWT + adminOnly middleware
- ❌ No import of Eolite/KanjoWin DB files
- ❌ No over-engineering

---

## Adding New Features Checklist

1. Add `CREATE TABLE IF NOT EXISTS` in `database.js`
2. Create `backend/routes/newentity.js` (import `{ AuthMiddleware }`)
3. Register in `backend/server.js`
4. Create `frontend/admin/newentity.js` manager class
5. Import in `frontend/js/admin.js`
6. Add nav item + section HTML in `frontend/admin.html`
7. Add section to `switch` in `loadSection()`
8. Update `CLAUDE.md` with new routes and schema
9. Update `TESTING.md` with new test cases
