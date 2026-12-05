// Bounded on-disk LRU cache for the LORI catalog API (outside the repository). One file per entry:
// a one-line JSON header ({at, type}) followed by the payload bytes. Bounds are entry count and total
// bytes; the least recently used entries are evicted first. Keys are hashed, so no request text ever
// becomes a file name. Corrupt or foreign files are ignored (and corrupt entries removed).
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const NAME = /^([0-9a-f]{64})\.bin$/;
const TYPE = /^(json|image\/jpeg|image\/png|image\/webp)$/;
const hash = key => crypto.createHash('sha256').update(String(key)).digest('hex');

export async function openBoundedCache(o) {
  const dir = o.dir, maxEntries = o.maxEntries ?? 5000, maxBytes = o.maxBytes ?? 256 * 1024 * 1024, now = o.now ?? (() => Date.now());
  const maxEntryBytes = Math.max(1024, Math.floor(maxBytes / 4));
  await fs.mkdir(dir, { recursive: true });
  /** hash -> size; Map order is the LRU order (oldest first). */
  const index = new Map();
  let bytes = 0;
  const file = h => path.join(dir, `${h}.bin`);
  const found = [];
  for (const f of await fs.readdir(dir)) {
    const m = NAME.exec(f);
    if (!m) { if (f.endsWith('.tmp')) await fs.rm(path.join(dir, f), { force: true }); continue; }
    try { const st = await fs.stat(path.join(dir, f)); if (st.isFile()) found.push([m[1], st.size, st.mtimeMs]); } catch { /* raced away */ }
  }
  found.sort((a, b) => a[2] - b[2]);
  for (const [h, size] of found) { index.set(h, size); bytes += size; }

  async function drop(h) { const size = index.get(h); if (size === undefined) return; index.delete(h); bytes -= size; await fs.rm(file(h), { force: true }); }
  async function evict() {
    while (index.size > maxEntries || bytes > maxBytes) { const oldest = index.keys().next().value; if (oldest === undefined) break; await drop(oldest); }
  }
  await evict();

  return {
    stats: () => ({ entries: index.size, bytes, maxEntries, maxBytes }),
    /** Returns { at, type, bytes } or null. A hit becomes the most recently used entry. */
    async get(key) {
      const h = hash(key);
      if (!index.has(h)) return null;
      let buf;
      try { buf = await fs.readFile(file(h)); } catch { await drop(h); return null; }
      const nl = buf.indexOf(10);
      let head = null;
      try { head = nl > 0 && nl < 256 ? JSON.parse(buf.subarray(0, nl).toString('utf8')) : null; } catch { head = null; }
      if (!head || !Number.isFinite(head.at) || typeof head.type !== 'string' || !TYPE.test(head.type)) { await drop(h); return null; }
      const size = index.get(h); index.delete(h); index.set(h, size);
      return { at: head.at, type: head.type, bytes: buf.subarray(nl + 1) };
    },
    async put(key, type, payload) {
      if (!TYPE.test(type)) throw new Error('CACHE_TYPE');
      const body = Buffer.concat([Buffer.from(JSON.stringify({ at: now(), type }) + '\n'), Buffer.from(payload)]);
      if (body.length > maxEntryBytes) return false;
      const h = hash(key), tmp = `${file(h)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.writeFile(tmp, body); await fs.rename(tmp, file(h));
      if (index.has(h)) { bytes -= index.get(h); index.delete(h); }
      index.set(h, body.length); bytes += body.length;
      await evict();
      return true;
    },
    async delete(key) { await drop(hash(key)); },
  };
}
