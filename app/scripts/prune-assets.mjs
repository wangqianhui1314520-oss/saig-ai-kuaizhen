// 构建后清理：只保留 index.html 及其 chunk 实际引用的带 hash 产物，删掉历史遗留的旧包。
// 用法：npm run build（已串在 vite build 之后）；也可单独 node scripts/prune-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(ROOT, 'public');
const ASSETS = path.join(PUBLIC, 'assets');

if (!fs.existsSync(ASSETS)) {
  console.log('prune-assets: 没有 assets 目录，跳过');
  process.exit(0);
}

/* Vite 产物名形如 Name-HASH.js / index-HASH.css；从 html 与已保留的 chunk 里递归收集引用 */
const TOKEN = /([A-Za-z0-9_-]+-[A-Za-z0-9_-]{8}\.(?:js|css))/g;
const keep = new Set();
const scan = text => { for (const m of text.matchAll(TOKEN)) keep.add(m[1]); };

scan(fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8'));
for (let grew = true; grew;) {
  grew = false;
  for (const f of [...keep]) {
    const p = path.join(ASSETS, f);
    if (!fs.existsSync(p) || !/\.(js|css)$/.test(f)) continue;
    const before = keep.size;
    scan(fs.readFileSync(p, 'utf8'));
    if (keep.size !== before) grew = true;
  }
}

let removed = 0, bytes = 0;
for (const f of fs.readdirSync(ASSETS)) {
  if (keep.has(f)) continue;
  const p = path.join(ASSETS, f);
  const st = fs.statSync(p);
  if (!st.isFile()) continue;
  fs.unlinkSync(p);
  removed++;
  bytes += st.size;
}
console.log(`prune-assets: 保留 ${[...keep].filter(f => fs.existsSync(path.join(ASSETS, f))).length} 个文件，删除 ${removed} 个旧文件（${(bytes / 1048576).toFixed(2)} MB）`);
