import sqlite3 from 'sqlite3';
import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcrypt';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dbPath = path.join(__dirname, 'dishes.db');
console.log('📁 Database path:', dbPath);

// Async wrapper over sqlite3 (same pattern as Eolite/KanjoWin)
class Database {
  constructor(filepath) {
    this.db = new sqlite3.Database(filepath, (err) => {
      if (err) {
        console.error('❌ Failed to open database:', err);
        throw err;
      }
      console.log('✅ Database opened successfully');
    });
    this.db.configure('busyTimeout', 30000);
  }

  exec(sql) {
    return new Promise((resolve, reject) => {
      this.db.exec(sql, (err) => {
        if (err) reject(err);
        else resolve();
      });
    });
  }

  prepare(sql) {
    const stmt = this.db.prepare(sql);
    return {
      run: (...params) => new Promise((resolve, reject) => {
        stmt.run(...params, function(err) {
          if (err) reject(err);
          else resolve({ lastInsertRowid: this.lastID, changes: this.changes });
        });
      }),
      get: (...params) => new Promise((resolve, reject) => {
        stmt.get(...params, (err, row) => {
          if (err) reject(err);
          else resolve(row);
        });
      }),
      all: (...params) => new Promise((resolve, reject) => {
        stmt.all(...params, (err, rows) => {
          if (err) reject(err);
          else resolve(rows);
        });
      })
    };
  }
}

const db = new Database(dbPath);

export async function initDatabase() {
  console.log('🔄 Starting database initialization...');

  // ── Users ──────────────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'admin',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ── Menu items ─────────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS menu_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      menu_key TEXT UNIQUE NOT NULL,
      label_cz TEXT NOT NULL,
      label_en TEXT,
      href TEXT NOT NULL,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Seed default menu items
  const defaultMenu = [
    { key: 'about',      cz: 'O nás',      en: 'About Us',   href: '/#about',      ord: 1 },
    { key: 'services',   cz: 'Služby',     en: 'Services',   href: '/#services',   ord: 2 },
    { key: 'references', cz: 'Reference',  en: 'References', href: '/reference',   ord: 3 },
    { key: 'blog',       cz: 'Blog',       en: 'Blog',       href: '/blog',        ord: 4 },
    { key: 'contact',    cz: 'Kontakt',    en: 'Contact',    href: '/#contact',    ord: 5 }
  ];
  for (const m of defaultMenu) {
    try {
      await db.prepare(`
        INSERT OR IGNORE INTO menu_items (menu_key, label_cz, label_en, href, display_order, is_active)
        VALUES (?, ?, ?, ?, ?, 1)
      `).run(m.key, m.cz, m.en, m.href, m.ord);
    } catch { /* already exists */ }
  }
  console.log('✅ Menu items seeded');

  // ── Page content ───────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS page_content (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      section_key TEXT UNIQUE NOT NULL,
      section_title_cz TEXT NOT NULL,
      section_title_en TEXT,
      content_cz TEXT,
      content_en TEXT,
      image_url TEXT,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Add columns that may be missing (ALTER TABLE migration)
  const pageColumns = [
    { col: 'section_title_en', def: 'TEXT' },
    { col: 'display_order',    def: 'INTEGER DEFAULT 0' }
  ];
  for (const { col, def } of pageColumns) {
    try { await db.exec(`ALTER TABLE page_content ADD COLUMN ${col} ${def}`); } catch { /* exists */ }
  }

  const defaultSections = [
    { key: 'about_team',     czTitle: 'Náš tým',       enTitle: 'Our Team',       ord: 1 },
    { key: 'about_story',    czTitle: 'Náš příběh',    enTitle: 'Our Story',      ord: 2 },
    { key: 'services_intro', czTitle: 'Služby',        enTitle: 'Services',       ord: 3 },
    { key: 'contact_info',   czTitle: 'Kontakt',       enTitle: 'Contact',        ord: 4 }
  ];
  for (const s of defaultSections) {
    try {
      await db.prepare(`
        INSERT OR IGNORE INTO page_content
          (section_key, section_title_cz, section_title_en, content_cz, content_en, display_order)
        VALUES (?, ?, ?, '', '', ?)
      `).run(s.key, s.czTitle, s.enTitle, s.ord);
    } catch { /* already exists */ }
  }
  console.log('✅ Page content table seeded');

  // ── Reference categories ───────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS reference_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT UNIQUE NOT NULL,
      name_cz TEXT NOT NULL,
      name_en TEXT,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // ── Project references ─────────────────────────────────────
  // NOTE: "references" is a reserved SQL keyword – using project_references
  await db.exec(`
    CREATE TABLE IF NOT EXISTS project_references (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category_id INTEGER NOT NULL,
      title_cz TEXT NOT NULL,
      title_en TEXT,
      description_cz TEXT,
      description_en TEXT,
      cover_image_url TEXT,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(category_id) REFERENCES reference_categories(id)
    )
  `);

  const refColumns = [
    { col: 'title_en',         def: 'TEXT' },
    { col: 'description_en',   def: 'TEXT' },
    { col: 'cover_image_url',  def: 'TEXT' },
    { col: 'display_order',    def: 'INTEGER DEFAULT 0' },
    { col: 'updated_at',       def: 'DATETIME DEFAULT CURRENT_TIMESTAMP' }
  ];
  for (const { col, def } of refColumns) {
    try { await db.exec(`ALTER TABLE project_references ADD COLUMN ${col} ${def}`); } catch { /* exists */ }
  }

  // ── Reference gallery images (carousel per project) ────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS reference_gallery_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference_id INTEGER NOT NULL,
      image_url TEXT NOT NULL,
      caption_cz TEXT,
      caption_en TEXT,
      display_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(reference_id) REFERENCES project_references(id)
    )
  `);

  // ── Blog posts ─────────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS blog_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_cz TEXT NOT NULL,
      title_en TEXT,
      slug TEXT UNIQUE NOT NULL,
      content_cz TEXT,
      content_en TEXT,
      excerpt_cz TEXT,
      excerpt_en TEXT,
      image_url TEXT,
      is_published INTEGER DEFAULT 0,
      published_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const blogColumns = [
    { col: 'title_en',    def: 'TEXT' },
    { col: 'excerpt_cz',  def: 'TEXT' },
    { col: 'excerpt_en',  def: 'TEXT' },
    { col: 'updated_at',  def: 'DATETIME DEFAULT CURRENT_TIMESTAMP' }
  ];
  for (const { col, def } of blogColumns) {
    try { await db.exec(`ALTER TABLE blog_posts ADD COLUMN ${col} ${def}`); } catch { /* exists */ }
  }

  // ── Gallery folders ────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS gallery_folders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name_cz TEXT NOT NULL,
      name_en TEXT,
      slug TEXT UNIQUE NOT NULL,
      parent_id INTEGER,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(parent_id) REFERENCES gallery_folders(id)
    )
  `);

  try { await db.exec(`ALTER TABLE gallery_folders ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`); } catch { /* exists */ }
  try { await db.exec(`ALTER TABLE gallery_folders ADD COLUMN is_active INTEGER DEFAULT 1`); } catch { /* exists */ }

  // ── Gallery images ─────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS gallery_images (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_id INTEGER,
      image_url TEXT NOT NULL,
      identifiers TEXT,
      caption_cz TEXT,
      caption_en TEXT,
      display_order INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(folder_id) REFERENCES gallery_folders(id)
    )
  `);

  const galImgColumns = [
    { col: 'identifiers', def: 'TEXT' },
    { col: 'caption_cz',  def: 'TEXT' },
    { col: 'caption_en',  def: 'TEXT' },
    { col: 'is_active',   def: 'INTEGER DEFAULT 1' },
    { col: 'updated_at',  def: 'DATETIME DEFAULT CURRENT_TIMESTAMP' }
  ];
  for (const { col, def } of galImgColumns) {
    try { await db.exec(`ALTER TABLE gallery_images ADD COLUMN ${col} ${def}`); } catch { /* exists */ }
  }

  // ── Inquiries ──────────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      message TEXT NOT NULL,
      page_context TEXT,
      status TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  const inqColumns = [
    { col: 'page_context', def: 'TEXT' },
    { col: 'status',       def: "TEXT DEFAULT 'new'" }
  ];
  for (const { col, def } of inqColumns) {
    try { await db.exec(`ALTER TABLE inquiries ADD COLUMN ${col} ${def}`); } catch { /* exists */ }
  }

  // ── Settings ───────────────────────────────────────────────
  await db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL DEFAULT '',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  try { await db.prepare(`INSERT OR IGNORE INTO settings (key, value) VALUES ('notification_email', '')`).run(); } catch { /* exists */ }

  // ── Seed default admin user ────────────────────────────────
  const passwordHash = bcrypt.hashSync('admin123', 10);
  try {
    await db.prepare(`
      INSERT OR IGNORE INTO users (email, password_hash, role)
      VALUES (?, ?, ?)
    `).run('admin@dishes.cz', passwordHash, 'admin');
    console.log('✅ Default admin: admin@dishes.cz / admin123');
  } catch (error) {
    if (error.code !== 'SQLITE_CONSTRAINT') {
      console.error('Error seeding admin:', error);
    }
  }

  console.log('✅ Database initialization complete');
}

export default db;
