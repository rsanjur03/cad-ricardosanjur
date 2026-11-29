import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const destDir = path.join(root, 'public', 'assets');

fs.mkdirSync(destDir, { recursive: true });

const assets = [
  {
    src: path.join(root, 'node_modules', '@mlightcad', 'cad-simple-viewer', 'dist', 'mtext-renderer-worker.js'),
    dest: path.join(destDir, 'mtext-renderer-worker.js')
  },
  {
    src: path.join(root, 'node_modules', '@mlightcad', 'libredwg-converter', 'dist', 'libredwg-parser-worker.js'),
    dest: path.join(destDir, 'libredwg-parser-worker.js')
  },
  {
    src: path.join(root, 'node_modules', '@mlightcad', 'libredwg-converter', 'dist', 'libredwg-web.wasm'),
    dest: path.join(destDir, 'libredwg-web.wasm')
  }
];

for (const item of assets) {
  if (!fs.existsSync(item.src)) {
    console.warn(`[sync-workers] Missing source asset: ${item.src}`);
    continue;
  }
  fs.copyFileSync(item.src, item.dest);
  const kb = (fs.statSync(item.dest).size / 1024).toFixed(1);
  console.log(`[sync-workers] Copied ${path.basename(item.dest)} (${kb} KB)`);
}
