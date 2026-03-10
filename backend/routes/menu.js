import express from 'express';
import db from '../database.js';
import { AuthMiddleware } from '../middleware/auth.js';

const router = express.Router();

// GET /api/menu – all active items (PUBLIC)
router.get('/', async (req, res) => {
  try {
    const items = await db.prepare(`
      SELECT * FROM menu_items WHERE is_active = 1 ORDER BY display_order ASC
    `).all();
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/menu/admin/all (ADMIN)
router.get('/admin/all', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const items = await db.prepare('SELECT * FROM menu_items ORDER BY display_order ASC').all();
    res.json(items);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/menu (ADMIN)
router.post('/', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { menu_key, label_cz, label_en, href, display_order, is_active } = req.body;
    if (!menu_key || !label_cz || !href) {
      return res.status(400).json({ error: 'menu_key, label_cz a href jsou povinné' });
    }
    const result = await db.prepare(`
      INSERT INTO menu_items (menu_key, label_cz, label_en, href, display_order, is_active)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(menu_key.trim(), label_cz.trim(), label_en || null, href.trim(), display_order || 0, is_active ? 1 : 0);
    const item = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(result.lastInsertRowid);
    res.status(201).json({ message: 'Položka menu vytvořena', item });
  } catch (error) {
    res.status(error.message?.includes('UNIQUE') ? 400 : 500).json({ error: error.message });
  }
});

// PUT /api/menu/:id (ADMIN)
router.put('/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { label_cz, label_en, href, display_order, is_active } = req.body;
    if (!label_cz || !href) {
      return res.status(400).json({ error: 'label_cz a href jsou povinné' });
    }
    await db.prepare(`
      UPDATE menu_items SET label_cz = ?, label_en = ?, href = ?, display_order = ?, is_active = ?
      WHERE id = ?
    `).run(label_cz.trim(), label_en || null, href.trim(), display_order || 0, is_active ? 1 : 0, req.params.id);
    const item = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
    res.json({ message: 'Položka menu aktualizována', item });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/menu/:id (ADMIN)
router.delete('/:id', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    await db.prepare('DELETE FROM menu_items WHERE id = ?').run(req.params.id);
    res.json({ message: 'Položka menu smazána' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/menu/:id/reorder (ADMIN)
router.put('/:id/reorder', AuthMiddleware.verifyToken, AuthMiddleware.adminOnly, async (req, res) => {
  try {
    const { direction } = req.body;
    if (!['up', 'down'].includes(direction)) return res.status(400).json({ error: 'Neplatný směr' });

    const current = await db.prepare('SELECT * FROM menu_items WHERE id = ?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'Položka nenalezena' });

    const op = direction === 'up' ? '<' : '>';
    const ord = direction === 'up' ? 'DESC' : 'ASC';
    const adjacent = await db.prepare(`
      SELECT * FROM menu_items WHERE display_order ${op} ? ORDER BY display_order ${ord} LIMIT 1
    `).get(current.display_order);

    if (!adjacent) return res.json({ message: 'Již na hranici' });

    await db.prepare('UPDATE menu_items SET display_order = ? WHERE id = ?').run(adjacent.display_order, current.id);
    await db.prepare('UPDATE menu_items SET display_order = ? WHERE id = ?').run(current.display_order, adjacent.id);
    res.json({ message: 'Pořadí aktualizováno' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
