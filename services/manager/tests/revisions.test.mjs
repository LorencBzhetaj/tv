// Catalog revisions and rollback (UI_UX_SPEC Manager Settings "catalog revisions/publish/rollback"):
// every export keeps a catalog snapshot (no secrets); an admin restores one, the current catalog is kept as
// a restore point first (so a restore can be undone), the action is audited, viewers cannot restore, and
// re-publishing needs a new export (the TV refuses older signed sequences, so rollback = new sequence).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startManager, client, PASS } from './helpers.mjs';

test('export snapshots, restore with a restore point, undo, audit, viewer refused, bad ids refused', async () => {
  let t = Date.parse('2026-12-06T10:00:00Z');
  const m = await startManager({ server: { now: () => t } });
  try {
    const c = client(m.port); await c.login();
    const post = async (p, b, s = 200) => { const r = await c.req('POST', p, b); assert.equal(r.status, s, `${p} ${r.text}`); return r.json; };
    const src = (await post('/api/sources', { kind: 'direct', name: 'Archive', origins: ['https://archive.example'] }, 201)).source;
    await post(`/api/sources/${src.id}/authorization`, { authorized: true, note: 'Public domain review 2026-12' });
    const movie = { sourceId: src.id, type: 'movie', providerRecordId: 'm1', title: 'First Title', year: 1968, description: 'PD.', genres: [], license: 'PD', sources: [{ url: 'https://archive.example/a.mp4', quality: '480p' }] };
    const med = (await post('/api/media', movie, 201)).media;
    const e1 = await post('/api/export');
    assert.ok(e1.files.includes('catalog-snapshot.json'));
    const snapText = fs.readFileSync(path.join(e1.dir, 'catalog-snapshot.json'), 'utf8');
    assert.match(snapText, /First Title/); assert.doesNotMatch(snapText, /"secrets"|password/);

    t += 60_000;
    await c.req('PUT', `/api/media/${med.id}`, { ...movie, title: 'Renamed Title' });
    await post('/api/media', { ...movie, providerRecordId: 'm2', title: 'Second Title' }, 201);
    t += 60_000;
    const e2 = await post('/api/export');

    const revs = (await c.req('GET', '/api/revisions')).json.revisions;
    assert.deepEqual(revs.map(r => r.id), [path.basename(e2.dir), path.basename(e1.dir)], 'newest first');
    assert.ok(revs.every(r => r.kind === 'export' && r.snapshot && r.report.media >= 1));

    t += 60_000;
    const r = await post(`/api/revisions/${path.basename(e1.dir)}/restore`, {});
    assert.equal(r.media, 1); assert.match(r.restorePoint, /-before-restore$/);
    const titles = (await c.req('GET', '/api/media')).json.media.map(x => x.title);
    assert.deepEqual(titles, ['First Title'], 'catalog back to the first export');
    const after = (await c.req('GET', '/api/revisions')).json.revisions;
    assert.equal(after[0].id, r.restorePoint); assert.equal(after[0].kind, 'before-restore');

    t += 60_000;
    await post(`/api/revisions/${r.restorePoint}/restore`, {});
    assert.deepEqual((await c.req('GET', '/api/media')).json.media.map(x => x.title).sort(), ['Renamed Title', 'Second Title'], 'restore undone');
    assert.equal((await c.req('GET', '/api/sources')).json.sources.length, 1, 'sources and secrets untouched');

    const audit = (await c.req('GET', '/api/audit?action=CATALOG_RESTORE')).json;
    assert.equal(audit.total, 2); assert.equal(audit.entries[1].target, path.basename(e1.dir)); assert.ok(audit.chain.ok);

    assert.equal((await c.req('POST', '/api/revisions/../../x/restore', {})).status, 404);
    assert.equal((await c.req('POST', '/api/revisions/2026-01-01T00-00-00-000Z/restore', {})).json.error, 'REVISION_NOT_FOUND');
    assert.equal((await c.req('POST', '/api/revisions/not_a_revision/restore', {})).json.error, 'REVISION_NOT_FOUND');

    await post('/api/viewer', { current: PASS, next: 'read only viewer passphrase' });
    const v = client(m.port); await v.login('read only viewer passphrase');
    assert.equal((await v.req('GET', '/api/revisions')).status, 200);
    assert.equal((await v.req('POST', `/api/revisions/${path.basename(e1.dir)}/restore`, {})).json.error, 'ROLE');
  } finally { await m.stop(); }
});

test('a tampered snapshot is refused and the catalog is unchanged', async () => {
  const m = await startManager();
  try {
    const c = client(m.port); await c.login();
    const src = (await c.req('POST', '/api/sources', { kind: 'direct', name: 'A', origins: ['https://archive.example'] })).json.source;
    await c.req('POST', `/api/sources/${src.id}/authorization`, { authorized: true, note: 'ok note' });
    await c.req('POST', '/api/media', { sourceId: src.id, type: 'movie', providerRecordId: 'm1', title: 'Kept', year: 2000, description: '', genres: [], license: 'PD', sources: [{ url: 'https://archive.example/a.mp4', quality: '480p' }] });
    const e = (await c.req('POST', '/api/export')).json;
    fs.writeFileSync(path.join(e.dir, 'catalog-snapshot.json'), JSON.stringify({ v: 1, categories: 'nope' }));
    assert.equal((await c.req('POST', `/api/revisions/${path.basename(e.dir)}/restore`, {})).json.error, 'SNAPSHOT_INVALID');
    assert.deepEqual((await c.req('GET', '/api/media')).json.media.map(x => x.title), ['Kept']);
    assert.ok(!(await c.req('GET', '/api/revisions')).json.revisions.some(r => r.kind === 'before-restore'), 'no restore point for a refused snapshot');
  } finally { await m.stop(); }
});
