/**
 * setup-vendor.js – copies Quill dist files from node_modules to frontend/vendor/
 * Runs automatically via npm postinstall hook.
 */
import { copyFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');

const src = join(root, 'node_modules', 'quill', 'dist');
const dst = join(root, 'frontend', 'vendor');

mkdirSync(dst, { recursive: true });

const files = ['quill.min.js', 'quill.snow.css'];

let ok = 0;
for (const f of files) {
  const from = join(src, f);
  const to   = join(dst, f);
  if (existsSync(from)) {
    copyFileSync(from, to);
    console.log(`✅ Copied ${f} → frontend/vendor/`);
    ok++;
  } else {
    console.warn(`⚠️  Not found: ${from} – skipping`);
  }
}

if (ok === files.length) {
  console.log('✅ Vendor setup complete.');
} else {
  console.warn('⚠️  Some vendor files were not found. Run "npm install" to fetch quill.');
}
