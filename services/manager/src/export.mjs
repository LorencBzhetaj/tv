// Rights-gated export. Only sources that are enabled AND flagged "authorized by user" with a note
// contribute anything; everything else is left out entirely (not even as metadata). Outputs, written into
// a new folder under <dataDir>/exports/:
//   lori-manager.seed.json  a seed for apps/tv/scripts/publish-addon.mjs (movies from authorized direct
//                           sources); signing stays the user's step with their key outside the repo
//   live-lineup.json        channel metadata (names, numbers, categories, EPG ids) from authorized live
//                           sources; it carries NO stream URL and NO credential (the TV resolves streams
//                           from its own credential store)
//   report.json             what was included and why everything else was not
// Before anything is written, the serialised output is scanned for every known secret value; a match
// aborts the export.
import fs from 'node:fs/promises';
import path from 'node:path';
import { containsSecret } from './audit.mjs';
import { InputError } from './validate.mjs';

export function buildExport(store, { now = Date.now } = {}) {
  const { catalog } = store.state;
  const settings = store.settings();
  const report = { generatedAt: new Date(now()).toISOString(), media: [], channels: 0, excluded: [] };
  const exclude = (kind, id, reason) => { if (report.excluded.length < 2000) report.excluded.push({ kind, id, reason }); };
  const gate = s => !s ? 'SOURCE_MISSING' : !s.authorized || !s.authorizationNote ? 'SOURCE_NOT_AUTHORIZED' : !s.enabled ? 'SOURCE_DISABLED' : null;

  const items = [], origins = new Set();
  for (const m of catalog.media) {
    const s = store.source(m.sourceId);
    const blocked = gate(s);
    if (blocked) { exclude('media', m.id, blocked); continue; }
    if (m.type !== 'movie') { exclude('media', m.id, 'SERIES_NOT_SUPPORTED_BY_SEED'); continue; }
    const sources = m.sources.filter(x => s.origins.includes(new URL(x.url).origin));
    if (!sources.length) { exclude('media', m.id, 'NO_SOURCES'); continue; }
    for (const x of sources) origins.add(new URL(x.url).origin);
    items.push({ providerRecordId: m.providerRecordId, tmdb: m.tmdb, imdb: m.imdb, type: 'movie', title: m.title, year: m.year,
      description: m.description, genres: m.genres, poster: m.poster, sources: sources.map(x => ({ url: x.url, quality: x.quality })),
      rights: { status: 'approved', evidenceRef: `lori-manager:${s.id}:${s.authorizedAt}`, license: m.license || s.authorizationNote } });
    report.media.push(m.id);
  }
  const seed = items.length ? { addonId: settings.addonId, name: settings.name, version: settings.version, description: settings.description,
    mediaOrigins: [...origins].sort(), items } : null;

  const liveSources = new Map();
  const channels = [];
  for (const ch of catalog.channels) {
    const s = store.source(ch.sourceId);
    const blocked = gate(s);
    if (blocked) { exclude('channel', ch.id, blocked); continue; }
    if (!ch.enabled) { exclude('channel', ch.id, 'CHANNEL_DISABLED'); continue; }
    liveSources.set(s.id, { id: s.id, name: s.name, kind: s.kind });
    channels.push({ id: ch.id, sourceId: s.id, number: ch.number, name: ch.name, group: ch.group, categoryId: ch.categoryId, epgId: ch.epgId, logo: ch.logo });
  }
  channels.sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.name.localeCompare(b.name, 'en'));
  report.channels = channels.length;
  const usedCats = new Set(channels.map(c => c.categoryId).filter(Boolean));
  const lineup = channels.length ? { schemaVersion: 1, kind: 'lori-live-lineup', generatedAt: report.generatedAt,
    note: 'Metadata only. Stream URLs and credentials stay in the TV credential store; this file never carries them.',
    sources: [...liveSources.values()], categories: catalog.categories.filter(c => usedCats.has(c.id)).map(c => ({ id: c.id, names: c.names, order: c.order })), channels } : null;
  return { seed, lineup, report };
}

export async function writeExport(store, dataDir, { now = Date.now } = {}) {
  const { seed, lineup, report } = buildExport(store, { now });
  if (!seed && !lineup) throw new InputError('NOTHING_AUTHORIZED', 409);
  const files = [];
  if (seed) files.push(['lori-manager.seed.json', JSON.stringify(seed, null, 2) + '\n']);
  if (lineup) files.push(['live-lineup.json', JSON.stringify(lineup, null, 2) + '\n']);
  files.push(['report.json', JSON.stringify(report, null, 2) + '\n']);
  const secrets = store.secretValues();
  for (const [, body] of files) if (containsSecret(body, secrets)) throw new InputError('EXPORT_SECRET_MATCH', 500);
  const stamp = new Date(now()).toISOString().replace(/[:.]/g, '-');
  const dir = path.join(dataDir, 'exports', stamp);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  if ((await fs.readdir(dir)).length) throw new InputError('EXPORT_DIR_NOT_EMPTY', 409);
  for (const [name, body] of files) await fs.writeFile(path.join(dir, name), body, { flag: 'wx', mode: 0o600 });
  const seedPath = seed ? path.join(dir, 'lori-manager.seed.json') : null;
  return { dir, files: files.map(f => f[0]), report: { media: report.media.length, channels: report.channels, excluded: report.excluded.length },
    signCommand: seedPath ? `node apps/tv/scripts/publish-addon.mjs --seed "${seedPath}" --out <new empty folder> --sign-key <your key outside the repo> --key-id <key id> --valid-days 14` : null };
}
