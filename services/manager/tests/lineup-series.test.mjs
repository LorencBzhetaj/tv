// Manager: channel variant groups (shared merge key), manual merge/unmerge, series episodes, and the
// lineup v2 + series seed export, then test-only signing with apps/tv/scripts/sign-lineup.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { repoRoot } from '../src/fsutil.mjs';
import { startManager, client, tmpDir } from './helpers.mjs';

const M3U = '#EXTM3U\n#EXTINF:-1 group-title="Sport",Sport 1 HD\nhttps://cdn.example/s1hd.m3u8\n#EXTINF:-1 group-title="Sport",Sport 1 FHD\nhttps://cdn.example/s1fhd.m3u8\n'
  + '#EXTINF:-1 group-title="Sport",Sport 1 +1\nhttps://cdn.example/s1p1.m3u8\n#EXTINF:-1 group-title="News",News 24\nhttps://cdn.example/news.m3u8\n';

test('variant groups, manual merge/unmerge, series episodes, lineup v2 + series seed export, signing', async () => {
  const m = await startManager();
  try {
    const c = client(m.port); await c.login();
    const call = async (method, p, b, status = 200) => { const r = await c.req(method, p, b); assert.equal(r.status, status, `${p}: ${r.text}`); return r.json; };
    const src = (await call('POST', '/api/sources', { kind: 'm3u-file', name: 'My list' }, 201)).source;
    await call('POST', `/api/sources/${src.id}/authorization`, { authorized: true, note: 'My own subscription' });
    const prev = await call('POST', `/api/sources/${src.id}/import`, { text: M3U });
    await call('POST', `/api/imports/${prev.previewId}/commit`);
    const chans = (await call('GET', '/api/channels')).channels;
    const id = n => chans.find(x => x.name === n).id;

    // Automatic group: HD + FHD; "+1" and News stay alone.
    let groups = (await call('GET', '/api/channels/groups')).groups;
    assert.equal(groups.length, 1); assert.equal(groups[0].manual, false);
    assert.deepEqual(groups[0].members.map(x => x.name), ['Sport 1 FHD', 'Sport 1 HD'], 'best declared quality first');

    // Split one member out → it stands alone (listed so it can be re-merged); then merge automatically again.
    await call('POST', '/api/channels/unmerge', { head: groups[0].head, only: id('Sport 1 FHD') });
    groups = (await call('GET', '/api/channels/groups')).groups;
    assert.ok(groups.every(g => g.members.length === 1), 'no multi-member group after the split');
    await call('POST', `/api/channels/${id('Sport 1 FHD')}/automerge`);
    assert.equal((await call('GET', '/api/channels/groups')).groups[0].members.length, 2);

    // Manual merge of the "+1" into the group is the owner's decision and survives.
    await call('POST', '/api/channels/merge', { head: id('Sport 1 HD'), members: [id('Sport 1 FHD'), id('Sport 1 +1')] });
    groups = (await call('GET', '/api/channels/groups')).groups;
    assert.equal(groups[0].manual, true); assert.equal(groups[0].members.length, 3);
    assert.equal((await c.req('POST', '/api/channels/merge', { head: id('News 24'), members: ['ch_nope'] })).json.error, 'MEMBERS_INVALID');

    // Series with episodes (origin rule per episode source).
    const direct = (await call('POST', '/api/sources', { kind: 'direct', name: 'Archive', origins: ['https://archive.example'] }, 201)).source;
    await call('POST', `/api/sources/${direct.id}/authorization`, { authorized: true, note: 'Public domain series, reviewed' });
    const bad = await c.req('POST', '/api/media', { sourceId: direct.id, type: 'series', providerRecordId: 'show-1', title: 'Old Show', episodes: [{ season: 1, episode: 1, sources: [{ url: 'https://evil.example/e1.mp4' }] }] });
    assert.equal(bad.json.error, 'SOURCE_URL_ORIGIN');
    const dup = await c.req('POST', '/api/media', { sourceId: direct.id, type: 'series', providerRecordId: 'show-1', title: 'Old Show', episodes: [{ season: 1, episode: 1 }, { season: 1, episode: 1 }] });
    assert.equal(dup.json.error, 'EPISODE_DUPLICATE');
    const show = (await call('POST', '/api/media', { sourceId: direct.id, type: 'series', providerRecordId: 'show-1', title: 'Old Show', year: 1955,
      episodes: [{ season: 1, episode: 2, title: 'Second', sources: [{ url: 'https://archive.example/s1e2.mp4', quality: '480p' }] }, { season: 1, episode: 1, title: 'Pilot', sources: [{ url: 'https://archive.example/s1e1.mp4' }] }, { season: 1, episode: 3, title: 'No file yet' }] }, 201)).media;
    assert.deepEqual(show.episodes.map(e => e.episode), [1, 2, 3], 'episodes sorted');

    // Export.
    const ex = await call('POST', '/api/export');
    const read = f => JSON.parse(fs.readFileSync(path.join(ex.dir, f), 'utf8'));
    const seed = read('lori-manager.seed.json'), lineup = read('live-lineup.json');
    const series = seed.items.find(i => i.type === 'series');
    assert.deepEqual(series.episodes.map(e => [e.season, e.episode, e.sources.length]), [[1, 1, 1], [1, 2, 1], [1, 3, 0]]);
    assert.equal(lineup.schemaVersion, 2);
    assert.deepEqual(lineup.merges, [{ head: id('Sport 1 HD'), members: [id('Sport 1 FHD'), id('Sport 1 +1')] }]);
    assert.ok(!/cdn\.example/.test(JSON.stringify(lineup)), 'no stream address in the lineup');

    // Test-only signing of the exported lineup (no key): control.json + the unchanged lineup.
    const out = path.join(tmpDir(), 'signed');
    const r = spawnSync(process.execPath, [path.join(repoRoot, 'apps/tv/scripts/sign-lineup.mjs'), '--lineup', path.join(ex.dir, 'live-lineup.json'), '--out', out, '--sequence', '3'], { cwd: path.join(repoRoot, 'apps/tv'), encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(fs.readdirSync(out).sort(), ['control.json', 'live-lineup.json']);
    const control = JSON.parse(fs.readFileSync(path.join(out, 'control.json'), 'utf8'));
    assert.equal(control.signature.scheme, 'test-only'); assert.equal(JSON.parse(control.payload).addonId, 'lori-lineup');
    const inRepo = spawnSync(process.execPath, [path.join(repoRoot, 'apps/tv/scripts/sign-lineup.mjs'), '--lineup', path.join(ex.dir, 'live-lineup.json'), '--out', path.join(tmpDir(), 'x'), '--sign-key', path.join(repoRoot, 'package.json'), '--key-id', 'k', '--valid-days', '7'], { cwd: path.join(repoRoot, 'apps/tv'), encoding: 'utf8' });
    assert.notEqual(inRepo.status, 0); assert.match(inRepo.stderr, /inside the repository/);
  } finally { await m.stop(); }
});
