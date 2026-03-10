import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import sharp from 'sharp';
import db from '../database.js';
import { AuthMiddleware } from '../middleware/auth.js';

const router = express.Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOAD_DIR = path.join(__dirname, '../../frontend/uploads/gallery');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_EXT  = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_MIME.has(file.mimetype)) return cb(new Error(`Nepodporovaný typ: ${file.mimetype}`));
    if (!ALLOWED_EXT.has(ext)) return cb(new Error(`Nepodporovaná přípona: ${ext || '(žádná)'}`));
    cb(null, true);
  }
});

async function resizeForWeb(buffer, mimetype) {
  if (mimetype === 'image/gif') return buffer;
  try {
    let s = sharp(buffer).resize(2000, 2000, { fit: 'inside', withoutEnlargement: true });
    if (mimetype === 'image/jpeg') s = s.jpeg({ quality: 85 });
    else if (mimetype === 'image/webp') s = s.webp({ quality: 85 });
    else if (mimetype === 'image/png') s = s.png({ compressionLevel: 8 });
    return await s.toBuffer();
  } catch (err) {
    console.error('Image resize failed, saving original:', err.message);
    return buffer;
  }
}

function handleMultipart(req, res, next) {
  upload.array('files', 100)(req, res, (err) => {
    if (!err) return next();
    res.status(400).json({ error: err.message });
  });
}

function sanitizeFilename(name) {
  return name
    .toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 60) || 'image';
}

function generateSlug(text) {
  return text.toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .substring(0, 80);
}

// ── FOLDERS ────────────────────────────────────────────────────

// GET /api/gallery/folders (PUBLIC – for browsing)
router.get('/folders', async (req, res) => {
  try {
    const folders = await db.prepare(`
      SELECT * FROM gallery_folders WHERE is_active = 1
      ORDER BY parent_id ASC, display_order ASC, name_cz ASC
    `).all();
    res.json(folders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/gallery/folders/admin/all (ADMIN)
router.get('/folders/admin/all', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const folders = await db.prepare(`
      SELECT * FROM gallery_folders ORDER BY parent_id ASC, display_order ASC, name_cz ASC
    `).all();
    res.json(folders);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/gallery/folders (ADMIN)
router.post('/folders', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { name_cz, name_en, slug, parent_id, display_order } = req.body;
    if (!name_cz || !name_cz.trim()) return res.status(400).json({ error: 'Název (CZ) je povinný' });

    const finalSlug = slug ? slug.trim() : generateSlug(name_cz.trim());
    if (!/^[a-z0-9_-]{1,80}$/.test(finalSlug)) {
      return res.status(400).json({ error: 'Slug: jen malá písmena, číslice, - nebo _ (max 80 znaků)' });
    }
    if (parent_id) {
      const parent = await db.prepare('SELECT id FROM gallery_folders WHERE id = ?').get(parent_id);
      if (!parent) return res.status(400).json({ error: 'Nadřazená složka neexistuje' });
    }

    const result = await db.prepare(`
      INSERT INTO gallery_folders (name_cz, name_en, slug, parent_id, display_order)
      VALUES (?, ?, ?, ?, ?)
    `).run(name_cz.trim(), name_en ? name_en.trim() : null, finalSlug, parent_id || null, display_order || 0);

    const folder = await db.prepare('SELECT * FROM gallery_folders WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ message: 'Složka vytvořena', folder });
  } catch (error) {
    const msg = error.message?.includes('UNIQUE') ? 'Slug složky již existuje.' : error.message;
    res.status(error.message?.includes('UNIQUE') ? 400 : 500).json({ error: msg });
  }
});

// PUT /api/gallery/folders/:id (ADMIN)
router.put('/folders/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { name_cz, name_en, slug, parent_id, display_order, is_active } = req.body;
    if (!name_cz || !name_cz.trim()) return res.status(400).json({ error: 'Název (CZ) je povinný' });

    const existing = await db.prepare('SELECT * FROM gallery_folders WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Složka nenalezena' });

    const finalSlug = slug ? slug.trim() : generateSlug(name_cz.trim());
    if (!/^[a-z0-9_-]{1,80}$/.test(finalSlug)) {
      return res.status(400).json({ error: 'Slug: jen malá písmena, číslice, - nebo _ (max 80 znaků)' });
    }
    if (parent_id && Number(parent_id) === id) return res.status(400).json({ error: 'Složka nemůže být svou vlastní nadřazenou' });

    await db.prepare(`
      UPDATE gallery_folders
      SET name_cz = ?, name_en = ?, slug = ?, parent_id = ?, display_order = ?, is_active = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      name_cz.trim(), name_en ? name_en.trim() : null, finalSlug,
      parent_id || null, display_order || 0,
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      id
    );

    const folder = await db.prepare('SELECT * FROM gallery_folders WHERE id = ?').get(id);
    res.json({ message: 'Složka aktualizována', folder });
  } catch (error) {
    const msg = error.message?.includes('UNIQUE') ? 'Slug složky již existuje.' : error.message;
    res.status(error.message?.includes('UNIQUE') ? 400 : 500).json({ error: msg });
  }
});

// DELETE /api/gallery/folders/:id (ADMIN) – blocked if has children or images
router.delete('/folders/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const folder = await db.prepare('SELECT * FROM gallery_folders WHERE id = ?').get(id);
    if (!folder) return res.status(404).json({ error: 'Složka nenalezena' });

    const childFolders = await db.prepare('SELECT COUNT(*) as cnt FROM gallery_folders WHERE parent_id = ?').get(id);
    if (childFolders.cnt > 0) {
      return res.status(400).json({ error: `Složka obsahuje ${childFolders.cnt} podsložek. Nejprve je smažte.` });
    }
    const images = await db.prepare('SELECT COUNT(*) as cnt FROM gallery_images WHERE folder_id = ?').get(id);
    if (images.cnt > 0) {
      return res.status(400).json({ error: `Složka obsahuje ${images.cnt} fotek. Nejprve je přesuňte nebo smažte.` });
    }

    await db.prepare('DELETE FROM gallery_folders WHERE id = ?').run(id);
    res.json({ message: 'Složka smazána' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ── IMAGES ─────────────────────────────────────────────────────

// GET /api/gallery/images
// ?folder=root|N  → filter by folder (admin)
// ?search=X       → search by identifiers/caption (admin)
// (no auth guard – also used by gallery picker in admin)
router.get('/images', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { folder, search } = req.query;
    let where = '1=1';
    const params = [];

    if (folder !== undefined) {
      if (folder === 'root') where += ' AND gi.folder_id IS NULL';
      else { where += ' AND gi.folder_id = ?'; params.push(Number(folder)); }
    }
    if (search && search.trim()) {
      const q = `%${search.trim()}%`;
      where += ' AND (gi.identifiers LIKE ? OR gi.caption_cz LIKE ? OR gi.caption_en LIKE ?)';
      params.push(q, q, q);
    }

    const images = await db.prepare(`
      SELECT gi.*, gf.name_cz as folder_name
      FROM gallery_images gi
      LEFT JOIN gallery_folders gf ON gi.folder_id = gf.id
      WHERE ${where}
      ORDER BY gi.display_order ASC, gi.created_at DESC
    `).all(...params);

    res.json(images);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/gallery/images (ADMIN)
router.post('/images', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { folder_id, image_url, identifiers, caption_cz, caption_en, display_order } = req.body;
    if (!image_url || !image_url.trim()) return res.status(400).json({ error: 'URL obrázku je povinná' });

    if (folder_id) {
      const folder = await db.prepare('SELECT id FROM gallery_folders WHERE id = ?').get(folder_id);
      if (!folder) return res.status(400).json({ error: 'Složka neexistuje' });
    }

    const result = await db.prepare(`
      INSERT INTO gallery_images (folder_id, image_url, identifiers, caption_cz, caption_en, display_order)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      folder_id || null,
      image_url.trim(),
      identifiers ? identifiers.trim() : null,
      caption_cz ? caption_cz.trim() : null,
      caption_en ? caption_en.trim() : null,
      display_order || 0
    );

    const image = await db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ message: 'Fotka přidána', image });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/gallery/images/:id (ADMIN)
router.put('/images/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { folder_id, image_url, identifiers, caption_cz, caption_en, display_order, is_active } = req.body;

    const existing = await db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'Fotka nenalezena' });
    if (!image_url || !image_url.trim()) return res.status(400).json({ error: 'URL obrázku je povinná' });

    if (folder_id) {
      const folder = await db.prepare('SELECT id FROM gallery_folders WHERE id = ?').get(folder_id);
      if (!folder) return res.status(400).json({ error: 'Složka neexistuje' });
    }

    await db.prepare(`
      UPDATE gallery_images
      SET folder_id = ?, image_url = ?, identifiers = ?, caption_cz = ?, caption_en = ?,
          display_order = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      folder_id || null,
      image_url.trim(),
      identifiers ? identifiers.trim() : null,
      caption_cz ? caption_cz.trim() : null,
      caption_en ? caption_en.trim() : null,
      display_order || 0,
      is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
      id
    );

    const image = await db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(id);
    res.json({ message: 'Fotka aktualizována', image });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/gallery/images/:id (ADMIN)
router.delete('/images/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const image = await db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(id);
    if (!image) return res.status(404).json({ error: 'Fotka nenalezena' });
    await db.prepare('DELETE FROM gallery_images WHERE id = ?').run(id);
    res.json({ message: 'Fotka smazána' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/gallery/upload (ADMIN) – multipart file upload with sharp resize
router.post('/upload', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, handleMultipart, async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ error: 'Nebyl vybrán žádný soubor' });
    }

    const { folder_id, caption_cz, caption_en, identifiers, display_order } = req.body;

    if (folder_id) {
      const folder = await db.prepare('SELECT id FROM gallery_folders WHERE id = ?').get(folder_id);
      if (!folder) return res.status(400).json({ error: 'Složka neexistuje' });
    }

    const results = [];
    const errors  = [];

    for (const file of req.files) {
      const ext      = path.extname(file.originalname).toLowerCase();
      const base     = sanitizeFilename(path.basename(file.originalname, ext));
      const filename = `${base}-${Date.now()}${ext}`;
      const filepath = path.join(UPLOAD_DIR, filename);
      const imageUrl = `/uploads/gallery/${filename}`;

      try {
        const processed = await resizeForWeb(file.buffer, file.mimetype);
        fs.writeFileSync(filepath, processed);

        const result = await db.prepare(`
          INSERT INTO gallery_images (folder_id, image_url, identifiers, caption_cz, caption_en, display_order)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(
          folder_id || null,
          imageUrl,
          identifiers ? identifiers.trim() : null,
          caption_cz ? caption_cz.trim() : null,
          caption_en ? caption_en.trim() : null,
          Number(display_order) || 0
        );

        const image = await db.prepare('SELECT * FROM gallery_images WHERE id = ?').get(result.lastInsertRowid);
        results.push(image);
      } catch (err) {
        try { fs.unlinkSync(filepath); } catch {}
        errors.push({ filename: file.originalname, error: err.message });
      }
    }

    const status = results.length > 0 ? 201 : 400;
    res.status(status).json({
      message: `Nahráno ${results.length} z ${req.files.length} fotek`,
      images: results,
      errors
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
