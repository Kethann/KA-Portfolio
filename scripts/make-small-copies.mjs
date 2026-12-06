// Makes the small copies (480 and 1080 px wide WebP) of pictures that were uploaded before the portal made them itself.
// The site shows these in grids, stacks and carousels; without them it falls back to the full-size original, which
// runs phones out of memory when many pictures are on screen (the browser then reloads the page).
//
//   node scripts/make-small-copies.mjs https://kethan.pages.dev          (writes to Cloudflare R2 with wrangler)
//   node scripts/make-small-copies.mjs http://127.0.0.1:8787 --local     (writes to .data/storage for local testing)
//
// Pictures that already have both copies are skipped, so it is safe to run again.
import sharp from 'sharp';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const run = promisify(execFile);
const site = (process.argv[2] || '').replace(/\/+$/, '');
const local = process.argv.includes('--local');
if (!/^https?:\/\//.test(site)) { console.error('Give the site address, e.g. https://kethan.pages.dev'); process.exit(1); }
const WIDTHS = [480, 1080], BUCKET = 'ka-files';
const PATTERN = /^\/__storage\/media\/images\/([A-Za-z0-9_-]+)\.(?:png|jpe?g|webp|avif)$/;

const data = await (await fetch(site + '/api/portfolio')).json();
const urls = new Set();
for (const i of data.images || []) { if (PATTERN.test(i.src || '')) urls.add(i.src); if (PATTERN.test(i.reference?.src || '')) urls.add(i.reference.src); }
console.log(`${urls.size} uploaded pictures`);

const tmp = await mkdtemp(join(tmpdir(), 'ka-small-'));
const exists = async (path) => { const r = await fetch(site + path, { method: 'HEAD', redirect: 'manual' }); return r.status === 200; };
let made = 0, skipped = 0, failed = 0;

async function one(src){
  const base = PATTERN.exec(src)[1];
  const targets = WIDTHS.map(w => ({ w, key: `media/thumbs/${w}/${base}.webp` }));
  const missing = [];
  for (const t of targets) if (!(await exists('/__storage/' + t.key))) missing.push(t);
  if (!missing.length) { skipped++; return; }
  const original = Buffer.from(await (await fetch(site + src)).arrayBuffer());
  for (const t of missing){
    const out = await sharp(original).rotate().resize({ width: t.w, withoutEnlargement: true }).webp({ quality: 86 }).toBuffer();
    if (local){
      const file = join('.data', 'storage', ...t.key.split('/'));
      await mkdir(dirname(file), { recursive: true }); await writeFile(file, out);
    } else {
      const file = join(tmp, `${base}-${t.w}.webp`); await writeFile(file, out);
      await run(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${t.key}`, '--file', file, '--content-type', 'image/webp', '--remote'], { shell: process.platform === 'win32' });
    }
  }
  made++; console.log(`  ${base}: ${missing.map(t => t.w).join(' + ')}`);
}

const queue = [...urls];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length){ const src = queue.shift(); try { await one(src); } catch (e){ failed++; console.error(`  ${src}: ${e.message.split('\n')[0]}`); } }
}));
await rm(tmp, { recursive: true, force: true });
console.log(`done: ${made} made, ${skipped} already had them, ${failed} failed`);
if (failed) process.exit(1);
