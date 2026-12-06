import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { repoRoot } from '../src/fsutil.mjs';
import { startManager, client, tmpDir } from './helpers.mjs';

const SECRETS = { user: 'lori-user-7731', pass: 'Pa55-w0rd-Zq9!', token: 'tok_9f8e7d6c5b4a3210', listToken: 'plist_ab12cd34ef56' };

function fakeFetch(calls) {
  return async (url, opts) => {
    calls.push({ url, opts });
    const u = new URL(url);
    if (u.pathname === '/player_api.php') {
      if (u.searchParams.get('action') === 'get_live_categories') return JSON.stringify([{ category_id: '1', category_name: 'Sport' }]);
      return JSON.stringify([{ stream_id: 11, name: 'Sport One', category_id: '1', epg_channel_id: 'sport1.al', num: 7 }, { stream_id: 12, name: 'Sport Two', category_id: '1' }]);
    }
    if (u.pathname === '/list.m3u') return ['#EXTM3U', '#EXTINF:-1 tvg-id="news.al" group-title="News",News', `https://cdn.example/news.m3u8?token=${SECRETS.token}`, '#EXTINF:-1 group-title="News",Weather', `https://cdn.example/${SECRETS.user}/${SECRETS.pass}/9.ts`].join('\n');
    if (u.pathname === '/epg.xml') return '<tv><channel id="news.al"><display-name>News</display-name></channel><channel id="weather.al"><display-name>Weather</display-name></channel><channel id="sport1.al"><display-name>Sport One</display-name></channel></tv>';
    throw Object.assign(new Error('FETCH_HTTP_404'), { code: 'FETCH_HTTP_404' });
  };
}

function walk(dir) { return fs.readdirSync(dir, { withFileTypes: true }).flatMap(d => d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]); }

test('rights gate: nothing unflagged is exported; credentials never reach exports, logs or API responses', async () => {
  const calls = [];
  const m = await startManager({ server: { fetchText: fakeFetch(calls) } });
  try {
    const c = client(m.port); await c.login();
    const post = async (p, b, status = 200) => { const r = await c.req('POST', p, b); assert.equal(r.status, status, `${p}: ${r.text}`); return r.json; };
    const responses = [];
    const track = r => { responses.push(r.text); return r; };

    // Sources: one of each live kind plus a guide and a direct-media source. None authorized yet.
    const xt = (await post('/api/sources', { kind: 'xtream', name: 'My IPTV', server: 'https://iptv.example', username: SECRETS.user, password: SECRETS.pass }, 201)).source;
    const m3u = (await post('/api/sources', { kind: 'm3u-url', name: 'Playlist', url: `https://lists.example/list.m3u?key=${SECRETS.listToken}` }, 201)).source;
    const epg = (await post('/api/sources', { kind: 'xmltv-url', name: 'Guide', url: 'https://guide.example/epg.xml' }, 201)).source;
    const direct = (await post('/api/sources', { kind: 'direct', name: 'Archive', origins: ['https://archive.example'] }, 201)).source;
    assert.equal(xt.display, 'iptv.example · account ••••'); assert.equal(m3u.display, 'https://lists.example/…');
    assert.equal((await c.req('POST', '/api/sources', { kind: 'm3u-url', name: 'Bad', url: 'https://127.0.0.1/x.m3u' })).status, 400);
    assert.equal((await c.req('POST', '/api/sources', { kind: 'm3u-url', name: 'Bad', url: 'https://u:p@lists.example/x.m3u' })).json.error, 'URL_USERINFO');

    // Network imports are refused until the source is authorized; no request is made.
    assert.equal((await c.req('POST', `/api/sources/${xt.id}/import`)).json.error, 'SOURCE_NOT_AUTHORIZED');
    assert.equal(calls.length, 0);
    assert.equal((await c.req('POST', `/api/sources/${xt.id}/authorization`, { authorized: true, note: '' })).json.error, 'NOTE_REQUIRED');
    for (const s of [xt, m3u, epg]) await post(`/api/sources/${s.id}/authorization`, { authorized: true, note: 'My own subscription, invoice 2026-11' });

    // Validate → preview → commit.
    for (const s of [xt, m3u, epg]) {
      const r = track(await c.req('POST', `/api/sources/${s.id}/import`)); assert.equal(r.status, 200, r.text);
      assert.ok(r.json.previewId);
      track(await c.req('POST', `/api/imports/${r.json.previewId}/commit`));
    }
    assert.ok(calls.every(x => x.opts.allowPrivate === false));
    assert.equal((await c.req('POST', '/api/imports/imp_000000000000/commit')).status, 404);
    const channels = track(await c.req('GET', '/api/channels')).json.channels;
    assert.equal(channels.length, 4);
    const epgView = track(await c.req('GET', '/api/epg')).json;
    const sugg = epgView.channels.filter(x => x.suggestion).map(x => ({ channelId: x.id, epgId: x.suggestion }));
    assert.equal(sugg.length, 3, 'news (tvg-id), weather (unique name) and sport1 (tvg-id)');
    await post('/api/epg/map', { mappings: sugg });
    assert.equal((await c.req('POST', '/api/epg/map', { mappings: [{ channelId: channels[0].id, epgId: 'not-in-guide' }] })).json.error, 'EPG_ID_UNKNOWN');

    // Media on the direct source; URL outside its authorized origins is refused.
    const movie = { sourceId: direct.id, type: 'movie', providerRecordId: 'night-1968', title: 'Night of the Living Dead', year: 1968, description: 'Public domain.', genres: ['Horror'], license: 'Public domain (US)', sources: [{ url: 'https://archive.example/n/night.mp4', quality: '480p' }] };
    assert.equal((await c.req('POST', '/api/media', { ...movie, sources: [{ url: 'https://elsewhere.example/a.mp4' }] })).json.error, 'SOURCE_URL_ORIGIN');
    assert.equal((await c.req('POST', '/api/media', { ...movie, sources: [{ url: 'https://archive.example/a.mp4?sig=x' }] })).json.error, 'SOURCE_URL_INVALID');
    const med = (await post('/api/media', movie, 201)).media;
    await post('/api/media', { ...movie, providerRecordId: 'series-1', type: 'series', title: 'A Series' }, 201);

    // Export 1: the direct source is NOT authorized → no seed; live lineup only, without any URL.
    const e1 = await post('/api/export');
    assert.deepEqual(e1.files, ['live-lineup.json', 'report.json', 'catalog-snapshot.json']); assert.equal(e1.report.media, 0); assert.equal(e1.signCommand, null);
    const lineup = JSON.parse(fs.readFileSync(path.join(e1.dir, 'live-lineup.json'), 'utf8'));
    assert.equal(lineup.channels.length, 4); assert.deepEqual(lineup.channels.map(x => x.number), [7, null, null, null]);
    assert.ok(lineup.channels.every(x => !('url' in x)));
    assert.doesNotMatch(JSON.stringify(lineup), /https:\/\/cdn\.example|xtream:|iptv\.example|lists\.example/);
    const report1 = JSON.parse(fs.readFileSync(path.join(e1.dir, 'report.json'), 'utf8'));
    assert.ok(report1.excluded.some(x => x.id === med.id && x.reason === 'SOURCE_NOT_AUTHORIZED'));

    // Disabled sources and disabled channels are left out; unauthorizing removes everything from that source.
    await post(`/api/sources/${xt.id}/enabled`, { enabled: false });
    await c.req('PUT', `/api/channels/${channels.find(x => x.name === 'Weather').id}`, { enabled: false });
    await post(`/api/sources/${m3u.id}/authorization`, { authorized: false, note: '' });
    assert.equal((await c.req('POST', '/api/export')).json.error, 'NOTHING_AUTHORIZED');

    // Export 2: authorize the direct source → a seed with the movie only (series are not in the seed format).
    await post(`/api/sources/${direct.id}/authorization`, { authorized: true, note: 'Public-domain titles reviewed by me' });
    const e2 = await post('/api/export');
    assert.deepEqual(e2.files, ['lori-manager.seed.json', 'report.json', 'catalog-snapshot.json']);
    const seed = JSON.parse(fs.readFileSync(path.join(e2.dir, 'lori-manager.seed.json'), 'utf8'));
    assert.equal(seed.items.length, 1); assert.deepEqual(seed.mediaOrigins, ['https://archive.example']);
    assert.equal(seed.items[0].rights.status, 'approved'); assert.match(seed.items[0].rights.evidenceRef, new RegExp(`^lori-manager:${direct.id}:`));
    assert.match(e2.signCommand, /publish-addon\.mjs --seed ".+lori-manager\.seed\.json" --out <new empty folder> --sign-key <your key outside the repo>/);

    // The seed is accepted by the real publisher (test-only signature: no key is used here).
    const out = path.join(tmpDir(), 'addon');
    const pub = spawnSync(process.execPath, [path.join(repoRoot, 'apps', 'tv', 'scripts', 'publish-addon.mjs'), '--seed', path.join(e2.dir, 'lori-manager.seed.json'), '--out', out], { cwd: path.join(repoRoot, 'apps', 'tv'), encoding: 'utf8', windowsHide: true });
    assert.equal(pub.status, 0, pub.stderr);
    const published = JSON.parse(pub.stdout);
    assert.deepEqual(published.published, ['lori:night-1968']); assert.deepEqual(published.rejected, []);
    const control = JSON.parse(fs.readFileSync(path.join(out, 'control.json'), 'utf8'));
    assert.equal(control.signature.scheme, 'test-only');
    fs.rmSync(path.dirname(out), { recursive: true, force: true });

    // Changing an authorized endpoint clears its authorization (re-review required) and is audited.
    const upd = (await c.req('PUT', `/api/sources/${direct.id}`, { origins: ['https://archive.example', 'https://other.example'] })).json;
    assert.equal(upd.authReset, true); assert.equal(upd.source.authorized, false);
    assert.equal((await c.req('POST', '/api/export')).json.error, 'NOTHING_AUTHORIZED');
    const upd2 = (await c.req('PUT', `/api/sources/${xt.id}`, { password: 'n3w-Pa55-xyz' })).json;
    assert.equal(upd2.source.authorized, false);
    assert.equal((await c.req('PUT', `/api/sources/${direct.id}`, { origins: ['https://other.example'] })).json.error, 'ORIGINS_IN_USE');

    // No credential, token or stream URL anywhere: API responses, exports, audit log, sources.json, catalog.json.
    responses.push((await c.req('GET', '/api/sources')).text, (await c.req('GET', '/api/channels')).text, (await c.req('GET', '/api/audit?limit=500')).text, (await c.req('GET', '/api/dashboard')).text);
    const forbidden = [SECRETS.user, SECRETS.pass, 'n3w-Pa55-xyz', SECRETS.token, SECRETS.listToken, 'cdn.example/'];
    const exportFiles = walk(path.join(m.dataDir, 'exports'));
    const publicFiles = [...exportFiles, m.audit.file, path.join(m.dataDir, 'sources.json'), path.join(m.dataDir, 'catalog.json')];
    for (const [label, text] of [...responses.map((r, i) => [`response ${i}`, r]), ...publicFiles.map(f => [f, fs.readFileSync(f, 'utf8')])])
      for (const s of forbidden) assert.ok(!text.includes(s), `${label} leaks ${s}`);
    // …while the secret store does hold them (so imports keep working) and stays outside the repo.
    const secrets = fs.readFileSync(path.join(m.dataDir, 'secrets.json'), 'utf8');
    assert.ok(secrets.includes(SECRETS.pass) && secrets.includes(SECRETS.listToken));
    assert.ok(path.relative(repoRoot, m.dataDir).startsWith('..'));
    const audit = await m.audit.verify(); assert.ok(audit.ok);
    const actions = (await m.audit.read({ limit: 500 })).entries.map(e => e.action);
    for (const a of ['SOURCE_CREATE', 'SOURCE_AUTHORIZE', 'SOURCE_UNAUTHORIZE', 'IMPORT_VALIDATE', 'IMPORT_COMMIT', 'EPG_MAP', 'EXPORT', 'SOURCE_AUTHORIZATION_RESET']) assert.ok(actions.includes(a), a);
  } finally { await m.stop(); }
});

test('export: the leak scan stops an export that would contain a stored credential', async () => {
  const m = await startManager();
  try {
    const c = client(m.port); await c.login();
    const pass = 'Archive-Secret-Pass-42';
    const xt = (await c.req('POST', '/api/sources', { kind: 'xtream', name: 'X', server: 'https://iptv.example', username: 'someone', password: pass })).json.source;
    const direct = (await c.req('POST', '/api/sources', { kind: 'direct', name: 'D', origins: ['https://archive.example'], authorized: true, authorizationNote: 'mine' })).json.source;
    assert.equal(direct.authorized, true);
    // A title whose description happens to contain the stored password (e.g. pasted by mistake).
    assert.equal((await c.req('POST', '/api/media', { sourceId: direct.id, type: 'movie', providerRecordId: 'm1', title: 'T', description: `oops ${pass}`, sources: [{ url: 'https://archive.example/a.mp4' }] })).status, 201);
    const r = await c.req('POST', '/api/export');
    assert.equal(r.status, 500); assert.equal(r.json.error, 'EXPORT_SECRET_MATCH');
    assert.ok(!fs.existsSync(path.join(m.dataDir, 'exports')) || walk(path.join(m.dataDir, 'exports')).length === 0, 'nothing written');
    const log = fs.readFileSync(m.audit.file, 'utf8'); assert.ok(!log.includes(pass));
    assert.ok(xt.id);
  } finally { await m.stop(); }
});

test('imports: file uploads are bounded; failures are reported by code and recorded', async () => {
  const m = await startManager();
  try {
    const c = client(m.port); await c.login();
    const f = (await c.req('POST', '/api/sources', { kind: 'm3u-file', name: 'Upload' })).json.source;
    const g = (await c.req('POST', '/api/sources', { kind: 'xmltv-file', name: 'Guide upload' })).json.source;
    assert.equal((await c.req('POST', `/api/sources/${f.id}/import`, {})).json.error, 'FILE_REQUIRED');
    const bad = await c.req('POST', `/api/sources/${f.id}/import`, { text: '<html>not a playlist</html>' });
    assert.equal(bad.status, 422); assert.deepEqual(bad.json.report, { ok: false, code: 'NOT_M3U' });
    assert.equal((await c.req('GET', '/api/dashboard')).json.failedImports[0].code, 'NOT_M3U');
    const tooBig = await c.req('POST', `/api/sources/${f.id}/import`, { text: '#EXTM3U\n' + 'x'.repeat(4 * 1024 * 1024) });
    assert.equal(tooBig.status, 413);
    const bomb = await c.req('POST', `/api/sources/${g.id}/import`, { text: '<!DOCTYPE tv [<!ENTITY a "x">]><tv>&a;</tv>' });
    assert.deepEqual(bomb.json.report, { ok: false, code: 'NOT_XMLTV' });
    const ok = await c.req('POST', `/api/sources/${f.id}/import`, { text: '#EXTM3U\n#EXTINF:-1 group-title="Kids",Cartoons\nhttps://cdn.example/c.m3u8\n#EXTINF:-1,bad\nftp://x/y' });
    assert.equal(ok.status, 200); assert.equal(ok.json.report.channels, 1); assert.equal(ok.json.report.skippedTotal, 1);
    assert.ok(!ok.text.includes('cdn.example'), 'reports never carry stream URLs');
    assert.equal((await c.req('DELETE', `/api/imports/${ok.json.previewId}`)).json.discarded, true);
    assert.equal((await c.req('POST', `/api/imports/${ok.json.previewId}/commit`)).status, 404);
    await c.req('POST', `/api/sources/${f.id}/enabled`, { enabled: false });
    assert.equal((await c.req('POST', `/api/sources/${f.id}/import`, { text: '#EXTM3U' })).json.error, 'SOURCE_DISABLED');
    // Deleting a source removes its channels and stored secrets.
    await c.req('POST', `/api/sources/${f.id}/enabled`, { enabled: true });
    const again = await c.req('POST', `/api/sources/${f.id}/import`, { text: '#EXTM3U\n#EXTINF:-1 group-title="Kids",Cartoons\nhttps://cdn.example/c.m3u8' });
    await c.req('POST', `/api/imports/${again.json.previewId}/commit`);
    assert.equal((await c.req('GET', '/api/channels')).json.channels.length, 1);
    assert.equal((await c.req('GET', '/api/categories')).json.categories[0].names.en, 'Kids');
    assert.deepEqual((await c.req('DELETE', `/api/sources/${f.id}`)).json, { channels: 1, guideChannels: 0, media: 0 });
    assert.ok(!fs.readFileSync(path.join(m.dataDir, 'secrets.json'), 'utf8').includes('cdn.example'));
  } finally { await m.stop(); }
});
