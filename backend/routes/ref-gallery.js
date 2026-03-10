import express from 'express';
import db from '../database.js';
import { AuthMiddleware } from '../middleware/auth.js';

const router = express.Router();

// GET /api/ref-gallery?reference_id=X – images for one reference (PUBLIC)
router.get('/', async (req, res) => {
  try {
    const { reference_id } = req.query;
    if (!reference_id) return res.status(400).json({ error: 'reference_id je povinný' });

    const images = await db.prepare(`
      SELECT * FROM reference_gallery_images WHERE reference_id = ? ORDER BY display_order ASC
    `).all(reference_id);
    res.json(images);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/ref-gallery/admin/all?reference_id=X (ADMIN)
router.get('/admin/all', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { reference_id } = req.query;
    if (!reference_id) return res.status(400).json({ error: 'reference_id je povinný' });

    const images = await db.prepare(`
      SELECT * FROM reference_gallery_images WHERE reference_id = ? ORDER BY display_order ASC
    `).all(reference_id);
    res.json(images);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/ref-gallery (ADMIN)
router.post('/', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { reference_id, image_url, caption_cz, caption_en, display_order } = req.body;
    if (!reference_id) return res.status(400).json({ error: 'reference_id je povinný' });
    if (!image_url || !image_url.trim()) return res.status(400).json({ error: 'URL obrázku je povinná' });

    const ref = await db.prepare('SELECT id FROM project_references WHERE id = ?').get(reference_id);
    if (!ref) return res.status(400).json({ error: 'Reference neexistuje' });

    const result = await db.prepare(`
      INSERT INTO reference_gallery_images (reference_id, image_url, caption_cz, caption_en, display_order)
      VALUES (?, ?, ?, ?, ?)
    `).run(reference_id, image_url.trim(), caption_cz || null, caption_en || null, display_order || 0);

    const image = await db.prepare('SELECT * FROM reference_gallery_images WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ message: 'Obrázek přidán', image });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/ref-gallery/:id (ADMIN)
router.put('/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { image_url, caption_cz, caption_en, display_order } = req.body;
    if (!image_url || !image_url.trim()) return res.status(400).json({ error: 'URL obrázku je povinná' });

    const existing = await db.prepare('SELECT * FROM reference_gallery_images WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Obrázek nenalezen' });

    await db.prepare(`
      UPDATE reference_gallery_images SET image_url = ?, caption_cz = ?, caption_en = ?, display_order = ?
      WHERE id = ?
    `).run(image_url.trim(), caption_cz || null, caption_en || null, display_order || 0, req.params.id);

    const image = await db.prepare('SELECT * FROM reference_gallery_images WHERE id = ?').get(req.params.id);
    res.json({ message: 'Obrázek aktualizován', image });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/ref-gallery/:id (ADMIN)
router.delete('/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    await db.prepare('DELETE FROM reference_gallery_images WHERE id = ?').run(req.params.id);
    res.json({ message: 'Obrázek smazán' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/ref-gallery/:id/reorder (ADMIN)
router.put('/:id/reorder', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ error: 'Neplatný směr' });

    const current = await db.prepare('SELECT * FROM reference_gallery_images WHERE id = ?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'Obrázek nenalezen' });

    const op = direction === 'up' ? '<' : '>';
    const ord = direction === 'up' ? 'DESC' : 'ASC';
    const adjacent = await db.prepare(`
      SELECT * FROM reference_gallery_images
      WHERE reference_id = ? AND display_order ${op} ?
      ORDER BY display_order ${ord} LIMIT 1
    `).get(current.reference_id, current.display_order);

    if (!adjacent) return res.json({ message: 'Již na hranici' });

    await db.prepare('UPDATE reference_gallery_images SET display_order = ? WHERE id = ?').run(adjacent.display_order, current.id);
    await db.prepare('UPDATE reference_gallery_images SET display_order = ? WHERE id = ?').run(current.display_order, adjacent.id);
    res.json({ message: 'Pořadí aktualizováno' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
