# TESTING.md – Dishes Manual Smoke Test Checklist

## Setup
1. `npm install` (copies Quill to vendor/ via postinstall)
2. `npm run dev`
3. Open http://localhost:3003/

---

## 1. Auth
- [ ] GET /login → shows login form
- [ ] Login with wrong credentials → error message
- [ ] Login with admin@dishes.cz / admin123 → redirects to /admin
- [ ] Navigate to /admin without token → redirected to /login
- [ ] Logout → clears token, redirected to /login

---

## 2. Admin – Pages (Obsah stránek)
- [ ] Load "Obsah stránek" section → 4 rows (about_team, about_story, services_intro, contact_info)
- [ ] Click ✏️ on about_team → modal opens with Quill editor initialized
- [ ] Type formatted text (bold, list) in CZ editor → save → reload → content persists
- [ ] Set image via "📷 Galerie" picker → save → image URL filled
- [ ] EN content: type EN text → save → CZ content unchanged

---

## 3. Admin – Menu
- [ ] Load "Menu" section → 5 items (about, services, references, blog, contact)
- [ ] ↑/↓ reorder → order changes in list
- [ ] Add new item → modal → fill + save → appears in list
- [ ] Edit item → modal prefilled → save → updated
- [ ] Delete item → confirm → removed

---

## 4. Admin – Reference Categories (Kat. referencí)
- [ ] Load empty state → "Žádné kategorie"
- [ ] Add category: name_cz="Exteriéry", key="exterier" → save → appears
- [ ] Edit category: change name → save → updated
- [ ] ↑/↓ reorder → order changes
- [ ] Delete category with references → error "obsahuje X referencí"
- [ ] Delete empty category → removed

---

## 5. Admin – Reference (Reference)
- [ ] Load references section → category filter populated
- [ ] Add reference: select category, title CZ, Quill description → save → appears
- [ ] Edit reference: cover image via gallery picker → save → thumbnail shown
- [ ] Filter by category → only matching refs shown
- [ ] Filter by name → fuzzy search works
- [ ] Delete reference → confirm → removed

---

## 6. Admin – Galerie referencí (Ref Gallery)
- [ ] Load Ref Gallery section → "Vyberte referenci" placeholder
- [ ] Select reference from dropdown → shows its images (or empty state)
- [ ] Add image: fill URL (via gallery picker) + caption CZ → save → appears in table
- [ ] ↑/↓ reorder images → order changes
- [ ] Edit image caption → save → updated
- [ ] Delete image → confirm → removed
- [ ] Verify display_order numbers shown in table

---

## 7. Admin – Blog
- [ ] Load blog section → empty state or existing posts
- [ ] Add post: title CZ, Quill content, set published=false → save → appears as "Koncept"
- [ ] Edit post: check "Publikovat" → save → status changes to "Publikováno"
- [ ] Set cover image via gallery picker → thumbnail shown
- [ ] Delete post → confirm → removed

---

## 8. Admin – Galerie (Gallery)
- [ ] Load gallery section → folder tree + images table
- [ ] Add folder: name CZ → save → appears in tree
- [ ] Select folder → click folder in tree → active highlight changes
- [ ] Upload image file: choose .jpg → submit → image appears in table
- [ ] Upload rejects .svg / .pdf → error message
- [ ] Add image via URL tab → save → appears
- [ ] Edit image: change identifiers → save → updated
- [ ] Delete folder with images → error "obsahuje X fotek"
- [ ] Delete empty folder → removed
- [ ] Delete image → confirm → removed

---

## 9. Admin – Poptávky (Inquiries)
- [ ] Load inquiries → empty or list
- [ ] New inquiries show in bold with "Nová" badge
- [ ] Click "✓ Vyřídit" → status changes to "Vyřízeno"
- [ ] Click "↩ Znovu" → status changes back to "Nová"
- [ ] Delete inquiry → confirm → removed
- [ ] Email, phone, page_context shown correctly

---

## 10. Public – Home page
- [ ] http://localhost:3003/ → loads all sections (About, Services, References preview, Blog preview, Contact)
- [ ] About: team section text visible
- [ ] Services: text + image visible (if set)
- [ ] References preview: max 6 cards shown
- [ ] Blog preview: max 3 cards shown
- [ ] Contact: info + inquiry form visible
- [ ] Menu rendered from DB

---

## 11. Public – CZ/EN language switch
- [ ] Default language is CZ
- [ ] Click EN toggle → page re-renders in EN (where EN content exists)
- [ ] Menu items switch language
- [ ] Form labels switch language
- [ ] pick() fallback: EN field empty → CZ shown even in EN mode
- [ ] Language persists on reload (localStorage)

---

## 12. Public – References page (/reference)
- [ ] http://localhost:3003/reference → shows category tabs + ref grid
- [ ] Click category tab → filters to that category only
- [ ] "Vše" tab → shows all references
- [ ] Click reference card → detail modal opens with title, description, cover image
- [ ] If ref has gallery images → carousel shown with prev/next buttons + dots
- [ ] Carousel prev/next changes slide → dot highlights correct slide
- [ ] Click dot → jumps to that slide
- [ ] Modal close button → modal closes

---

## 13. Public – Blog (/blog)
- [ ] http://localhost:3003/blog → shows blog grid with published posts
- [ ] Click blog card → post detail modal opens
- [ ] Post detail: title, date, cover image, content (WYSIWYG rendered)
- [ ] Unpublished posts NOT visible on public blog
- [ ] Modal close → modal closes

---

## 14. Public – Inquiry form anti-bot
- [ ] **Honeypot test**: manually fill the hidden "website" field (browser DevTools) → submit → returns success (silent reject) → NO entry in admin
- [ ] **Time check test**: submit form immediately after page load (< 2s) → error "Formulář byl odeslán příliš rychle"
- [ ] **Rate limit test**: submit valid form 6 times rapidly → 6th returns 429 error
- [ ] **Valid submission**: fill name, email, message, wait 3+ seconds → submit → toast success message → NO hard reload
- [ ] **Validation**: submit empty name → error; submit invalid email → error; submit empty message → error
- [ ] Check admin Inquiries section → submitted inquiry appears with status "Nová"

---

## 15. Public – WYSIWYG content render safety
- [ ] Bold text in Quill → stored as `<strong>` → renders as bold on public
- [ ] Italic text → stored as `<em>` → renders as italic
- [ ] Bullet list → stored as `<ul><li>…` → renders as list
- [ ] Numbered list → stored as `<ol><li>…` → renders as ordered list
- [ ] Link → stored as `<a href="…">` → renders as link (with target=_blank)
- [ ] Heading 2/3 → stored as `<h2>`/`<h3>` → renders as heading
- [ ] **XSS test**: manually save `<script>alert(1)</script>` in DB content → public render → NOT executed (sanitized to text)
- [ ] **XSS test**: save `<img src=x onerror="alert(1)">` → rendered as text or img without onerror

---

## 16. Gallery picker (admin)
- [ ] Open any picker (Pages, References, Blog) → gallery picker modal opens
- [ ] Search works: type identifier → filtered results
- [ ] Single mode: click image → modal closes, URL filled
- [ ] Multi mode: check multiple → confirm → JSON array filled in target
- [ ] No images in gallery → helpful "Nahrajte fotky" message
- [ ] Cancel → modal closes, no change

---

## Expected: All 16 areas pass without console errors.
