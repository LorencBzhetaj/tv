// Append-only audit log (JSON Lines, hash-chained). The file is only ever opened for append; there is
// no API to edit or delete entries. Details hold ids, counts and codes only. Before a line is written it
// is scanned for every known secret value; a match drops the details and records that it did.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const sha = s => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const SAFE = /^[\w .:/@,+=()\-]{0,200}$/u;

function cleanDetails(details) {
  const out = {};
  for (const [k, v] of Object.entries(details ?? {}).slice(0, 24)) {
    if (!/^\w{1,40}$/.test(k)) continue;
    if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v;
    else if (typeof v === 'string') out[k] = SAFE.test(v) ? v : '[unsafe-text]';
  }
  return out;
}

export function containsSecret(text, secrets) {
  for (const s of secrets) if (typeof s === 'string' && s.length >= 3 && text.includes(s)) return true;
  return false;
}

export async function createAudit(dataDir, { now = Date.now, secrets = () => [] } = {}) {
  const file = path.join(dataDir, 'audit.log.jsonl');
  await fs.mkdir(dataDir, { recursive: true, mode: 0o700 });
  let seq = 0, prev = '0'.repeat(64);
  try {
    const lines = (await fs.readFile(file, 'utf8')).split('\n').filter(Boolean);
    const last = lines.length ? JSON.parse(lines[lines.length - 1]) : null;
    if (last) { seq = last.seq; prev = last.hash; }
  } catch (e) { if (e.code !== 'ENOENT') throw e; }
  let queue = Promise.resolve();

  async function write({ actor = 'admin', action, target = null, result = 'ok', details = {} }) {
    let entry = { seq: seq + 1, at: new Date(now()).toISOString(), actor: String(actor).slice(0, 40), action: String(action).slice(0, 60),
      target: target === null ? null : String(target).slice(0, 80), result: String(result).slice(0, 40), details: cleanDetails(details), prev };
    if (containsSecret(JSON.stringify(entry), secrets())) entry = { ...entry, target: null, details: { redacted: true } };
    entry.hash = sha(JSON.stringify(entry));
    await fs.appendFile(file, JSON.stringify(entry) + '\n', { flag: 'a', mode: 0o600 });
    seq = entry.seq; prev = entry.hash;
    return entry;
  }

  return {
    file,
    append(e) { const p = queue.then(() => write(e)); queue = p.catch(() => {}); return p; },
    async read({ limit = 100, offset = 0, action = null } = {}) {
      let lines;
      try { lines = (await fs.readFile(file, 'utf8')).split('\n').filter(Boolean); } catch (e) { if (e.code === 'ENOENT') return { total: 0, entries: [] }; throw e; }
      let entries = lines.map(l => JSON.parse(l)).reverse();
      if (action) entries = entries.filter(e => e.action === action);
      return { total: entries.length, entries: entries.slice(offset, offset + Math.min(limit, 500)) };
    },
    async verify() {
      let lines; try { lines = (await fs.readFile(file, 'utf8')).split('\n').filter(Boolean); } catch { return { ok: true, count: 0 }; }
      let p = '0'.repeat(64);
      for (let i = 0; i < lines.length; i++) {
        const e = JSON.parse(lines[i]); const { hash, ...rest } = e;
        if (e.prev !== p || sha(JSON.stringify(rest)) !== hash || e.seq !== i + 1) return { ok: false, brokenAt: i + 1 };
        p = hash;
      }
      return { ok: true, count: lines.length };
    },
  };
}
