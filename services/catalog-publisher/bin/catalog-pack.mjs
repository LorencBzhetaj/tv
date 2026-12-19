// node services/catalog-publisher/bin/catalog-pack.mjs [--in <publication dir>] [--out <dir>] [--max 500] [--keep-jpeg]
// Splits a published tmdb.json into the packaged starter catalog (src/pack.mjs) and re-encodes its images as WebP
// with ffmpeg (poster and backdrop keep their pixel size). Offline: reads and writes local files only.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { packPublication, packedImages } from '../src/pack.mjs';
const run = promisify(execFile), arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const base = path.join(os.homedir(), '.lori', 'catalog-out');
const input = path.resolve(arg('--in') ?? path.join(base, 'tmdb-3b')), out = path.resolve(arg('--out') ?? path.join(base, 'packed'));
const repo = path.resolve(import.meta.dirname, '../../..'), rel = path.relative(repo, out);
if (!rel.startsWith('..') && !path.isAbsolute(rel)) throw new Error('Output must be outside the repository.');
const keep = process.argv.includes('--keep-jpeg'), max = Number(arg('--max') ?? 500);
if (!Number.isInteger(max) || max < 1 || max > 2000) throw new Error('--max must be 1..2000');
const doc = JSON.parse(await fs.readFile(path.join(input, 'tmdb.json'), 'utf8'));
const webp = u => (typeof u === 'string' ? (keep ? u : u.replace(/\.(jpg|jpeg|png)$/, '.webp')) : null), from = new Map();
for (const w of doc.works) for (const u of [w.posterUrl, w.backdropUrl]) if (u) from.set(webp(u), u);
const files = packPublication(doc, { max, image: webp }), next = `${out}.next`;
await fs.rm(next, { recursive: true, force: true });
for (const [name, text] of files) { const f = path.join(next, 'data', name); await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, text); }
await fs.mkdir(path.join(next, 'images'), { recursive: true });
const images = packedImages(files), queue = [...images]; let imageBytes = 0;
await Promise.all(Array.from({ length: 8 }, async () => {
  for (let u = queue.pop(); u; u = queue.pop()) {
    const src = path.join(input, 'images', path.basename(from.get(u))), dst = path.join(next, 'images', path.basename(u));
    if (src.endsWith(path.extname(dst))) await fs.copyFile(src, dst);
    // Backdrops are shown at 22% opacity behind the Details text, so they take a lower quality.
    else await run('ffmpeg', ['-v', 'error', '-y', '-i', src, '-c:v', 'libwebp', '-quality', /^w780-/.test(path.basename(u)) ? '50' : '72', '-compression_level', '6', dst]);
    imageBytes += (await fs.stat(dst)).size;
  }
}));
await fs.rm(out, { recursive: true, force: true }); await fs.rename(next, out);
const size = p => [...files].filter(([n]) => n.startsWith(p)).reduce((a, [, t]) => a + Buffer.byteLength(t), 0), count = p => [...files.keys()].filter(n => n.startsWith(p)).length;
console.log(JSON.stringify({ out, works: JSON.parse(files.get('index.json')).works.length, indexBytes: size('index'), titleFiles: count('titles/'), titleBytes: size('titles/'), seasonFiles: count('seasons/'), seasonBytes: size('seasons/'), images: images.length, imageBytes }));
