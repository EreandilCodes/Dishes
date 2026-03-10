import express from 'express';
import db from '../database.js';
import { AuthMiddleware } from '../middleware/auth.js';

const router = express.Router();

function generateKey(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

// ── REFERENCE CATEGORIES ───────────────────────────────────────

// GET /api/references/categories (PUBLIC)
router.get('/categories', async (req, res) => {
  try {
    const cats = await db.prepare(`
      SELECT * FROM reference_categories WHERE is_active = 1 ORDER BY display_order ASC, created_at ASC
    `).all();
    res.json(cats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/references/categories/admin/all (ADMIN)
router.get('/categories/admin/all', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const cats = await db.prepare('SELECT * FROM reference_categories ORDER BY display_order ASC, created_at ASC').all();
    res.json(cats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/references/categories (ADMIN)
router.post('/categories', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { key, name_cz, name_en, display_order, is_active } = req.body;
    if (!name_cz) return res.status(400).json({ error: 'Název (CZ) je povinný' });

    const finalKey = key ? key.trim() : generateKey(name_cz);
    const maxOrder = await db.prepare('SELECT MAX(display_order) as max FROM reference_categories').get();
    const ord = display_order !== undefined ? display_order : (maxOrder?.max || 0) + 1;

    const result = await db.prepare(`
      INSERT INTO reference_categories (key, name_cz, name_en, display_order, is_active)
      VALUES (?, ?, ?, ?, ?)
    `).run(finalKey, name_cz.trim(), name_en || null, ord, is_active ? 1 : 0);

    const cat = await db.prepare('SELECT * FROM reference_categories WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ message: 'Kategorie vytvořena', category: cat });
  } catch (error) {
    res.status(error.message?.includes('UNIQUE') ? 400 : 500).json({ error: error.message });
  }
});

// PUT /api/references/categories/:id (ADMIN)
router.put('/categories/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { key, name_cz, name_en, display_order, is_active } = req.body;
    if (!name_cz) return res.status(400).json({ error: 'Název (CZ) je povinný' });

    const finalKey = key ? key.trim() : generateKey(name_cz);
    await db.prepare(`
      UPDATE reference_categories SET key = ?, name_cz = ?, name_en = ?, display_order = ?, is_active = ?
      WHERE id = ?
    `).run(finalKey, name_cz.trim(), name_en || null, display_order || 0, is_active ? 1 : 0, req.params.id);

    const cat = await db.prepare('SELECT * FROM reference_categories WHERE id = ?').get(req.params.id);
    res.json({ message: 'Kategorie aktualizována', category: cat });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/references/categories/:id (ADMIN)
router.delete('/categories/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const count = await db.prepare('SELECT COUNT(*) as cnt FROM project_references WHERE category_id = ?').get(req.params.id);
    if (count.cnt > 0) {
      return res.status(400).json({ error: `Kategorie nelze smazat – obsahuje ${count.cnt} referencí.` });
    }
    await db.prepare('DELETE FROM reference_categories WHERE id = ?').run(req.params.id);
    res.json({ message: 'Kategorie smazána' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/references/categories/:id/reorder (ADMIN)
router.put('/categories/:id/reorder', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ error: 'Neplatný směr' });

    const current = await db.prepare('SELECT * FROM reference_categories WHERE id = ?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'Kategorie nenalezena' });

    const op = direction === 'up' ? '<' : '>';
    const ord = direction === 'up' ? 'DESC' : 'ASC';
    const adjacent = await db.prepare(`
      SELECT * FROM reference_categories WHERE display_order ${op} ? ORDER BY display_order ${ord} LIMIT 1
    `).get(current.display_order);

    if (!adjacent) return res.json({ message: 'Již na hranici' });

    await db.prepare('UPDATE reference_categories SET display_order = ? WHERE id = ?').run(adjacent.display_order, current.id);
    await db.prepare('UPDATE reference_categories SET display_order = ? WHERE id = ?').run(current.display_order, adjacent.id);
    res.json({ message: 'Pořadí aktualizováno' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ── PROJECT REFERENCES ─────────────────────────────────────────

// GET /api/references (PUBLIC) – optionally ?category=key
router.get('/', async (req, res) => {
  try {
    const { category } = req.query;
    let query = `
      SELECT r.*, rc.name_cz as category_name_cz, rc.name_en as category_name_en, rc.key as category_key
      FROM project_references r
      JOIN reference_categories rc ON r.category_id = rc.id
      WHERE r.is_active = 1
    `;
    const params = [];
    if (category) {
      query += ' AND rc.key = ?';
      params.push(category);
    }
    query += ' ORDER BY r.display_order ASC, r.created_at DESC';

    const refs = await db.prepare(query).all(...params);
    res.json(refs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/references/admin/all (ADMIN)
router.get('/admin/all', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const refs = await db.prepare(`
      SELECT r.*, rc.name_cz as category_name_cz
      FROM project_references r
      LEFT JOIN reference_categories rc ON r.category_id = rc.id
      ORDER BY r.created_at DESC
    `).all();
    res.json(refs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/references/:id (PUBLIC)
router.get('/:id', async (req, res) => {
  try {
    const ref = await db.prepare(`
      SELECT r.*, rc.name_cz as category_name_cz, rc.name_en as category_name_en, rc.key as category_key
      FROM project_references r
      JOIN reference_categories rc ON r.category_id = rc.id
      WHERE r.id = ? AND r.is_active = 1
    `).get(req.params.id);
    if (!ref) return res.status(404).json({ error: 'Reference nenalezena' });

    // Include gallery images
    const gallery = await db.prepare(`
      SELECT * FROM reference_gallery_images WHERE reference_id = ? ORDER BY display_order ASC
    `).all(req.params.id);
    ref.gallery_images = gallery;

    res.json(ref);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/references (ADMIN)
router.post('/', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { category_id, title_cz, title_en, description_cz, description_en, cover_image_url, display_order, is_active } = req.body;
    if (!title_cz) return res.status(400).json({ error: 'Název (CZ) je povinný' });
    if (!category_id) return res.status(400).json({ error: 'Kategorie je povinná' });

    const result = await db.prepare(`
      INSERT INTO project_references
        (category_id, title_cz, title_en, description_cz, description_en, cover_image_url, display_order, is_active)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      category_id,
      title_cz.trim(),
      title_en || null,
      description_cz || null,
      description_en || null,
      cover_image_url || null,
      display_order || 0,
      is_active !== undefined ? (is_active ? 1 : 0) : 1
    );

    const ref = await db.prepare('SELECT * FROM project_references WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ message: 'Reference vytvořena', reference: ref });
  } catch (error) {
    console.error('Error creating reference:', error);
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/references/:id (ADMIN)
router.put('/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { category_id, title_cz, title_en, description_cz, description_en, cover_image_url, display_order, is_active } = req.body;
    if (!title_cz) return res.status(400).json({ error: 'Název (CZ) je povinný' });
    if (!category_id) return res.status(400).json({ error: 'Kategorie je povinná' });

    await db.prepare(`
      UPDATE project_references
      SET category_id = ?, title_cz = ?, title_en = ?, description_cz = ?, description_en = ?,
          cover_image_url = ?, display_order = ?, is_active = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      category_id, title_cz.trim(), title_en || null,
      description_cz || null, description_en || null,
      cover_image_url || null, display_order || 0,
      is_active ? 1 : 0,
      req.params.id
    );

    const ref = await db.prepare('SELECT * FROM project_references WHERE id = ?').get(req.params.id);
    res.json({ message: 'Reference aktualizována', reference: ref });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/references/:id (ADMIN)
router.delete('/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    // Also delete related gallery images
    await db.prepare('DELETE FROM reference_gallery_images WHERE reference_id = ?').run(req.params.id);
    await db.prepare('DELETE FROM project_references WHERE id = ?').run(req.params.id);
    res.json({ message: 'Reference smazána' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/references/:id/reorder (ADMIN)
router.put('/:id/reorder', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ error: 'Neplatný směr' });

    const current = await db.prepare('SELECT * FROM project_references WHERE id = ?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'Reference nenalezena' });

    const op = direction === 'up' ? '<' : '>';
    const ord = direction === 'up' ? 'DESC' : 'ASC';
    const adjacent = await db.prepare(`
      SELECT * FROM project_references
      WHERE category_id = ? AND display_order ${op} ?
      ORDER BY display_order ${ord} LIMIT 1
    `).get(current.category_id, current.display_order);

    if (!adjacent) return res.json({ message: 'Již na hranici' });

    await db.prepare('UPDATE project_references SET display_order = ? WHERE id = ?').run(adjacent.display_order, current.id);
    await db.prepare('UPDATE project_references SET display_order = ? WHERE id = ?').run(current.display_order, adjacent.id);
    res.json({ message: 'Pořadí aktualizováno' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
