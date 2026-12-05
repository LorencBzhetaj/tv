// Declarative import rules (strip / rename / group map / drop): validated, applied at preview so the
// owner sees counts before commit, stable ids unchanged, cleaner names feed the variant merge key.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startManager, client } from './helpers.mjs';
import { applyRules, validateRules } from '../src/rules.mjs';

const M3U = '#EXTM3U\n#EXTINF:-1 tvg-id="s1" group-title="UK| SPORT",UK: Sport 1 HD [VIP]\nhttps://cdn.example/s1hd.m3u8\n'
  + '#EXTINF:-1 group-title="UK| SPORT",UK: Sport 1 FHD [VIP]\nhttps://cdn.example/s1fhd.m3u8\n'
  + '#EXTINF:-1 group-title="ADULT",Hidden\nhttps://cdn.example/x.m3u8\n#EXTINF:-1 group-title="News",News24\nhttps://cdn.example/n.m3u8\n';

test('rules: literal strip, rename, group map and drop; validation is strict', () => {
  const r = validateRules({ strip: ['UK:', '[VIP]'], rename: [{ from: 'News24', to: 'News 24' }], groupMap: [{ from: 'uk| sport', to: 'Sport' }], dropGroups: ['Adult'] });
  const chans = [{ key: 'a', name: 'UK: Sport 1 HD [VIP]', group: 'UK| SPORT' }, { key: 'b', name: 'Hidden', group: 'ADULT' }, { key: 'c', name: 'News24', group: 'News' }, { key: 'd', name: 'Plain', group: null }];
  const out = applyRules(chans, r);
  assert.deepEqual(out.channels.map(c => [c.key, c.name, c.group]), [['a', 'Sport 1 HD', 'Sport'], ['c', 'News 24', 'News'], ['d', 'Plain', null]]);
  assert.deepEqual(out.counts, { stripped: 1, renamed: 1, regrouped: 1, dropped: 1 });
  assert.equal(out.channels[2], chans[3], 'untouched channels are the same object');
  assert.equal(applyRules([{ name: 'a.*b', group: null }], validateRules({ strip: ['.*'] })).channels[0].name, 'a b', 'patterns are literal, never regular expressions');
  for (const bad of [{ strip: 'x' }, { strip: Array(21).fill('x') }, { rename: [{ from: 'a', to: 'b' }, { from: 'A', to: 'c' }] }, { rename: [{ from: '<b>', to: 'x' }] }, { groupMap: [{ from: 'a' }] }, []])
    assert.throws(() => validateRules(bad), /RULES_|BODY_INVALID/, JSON.stringify(bad));
  assert.deepEqual(validateRules(null), { strip: [], rename: [], groupMap: [], dropGroups: [] });
});

test('rules through the Manager: preview counts, commit keeps stable ids, merge groups use the cleaned names', async () => {
  const m = await startManager();
  try {
    const c = client(m.port); await c.login();
    const call = async (method, p, b, status = 200) => { const r = await c.req(method, p, b); assert.equal(r.status, status, `${p}: ${r.text}`); return r.json; };
    const src = (await call('POST', '/api/sources', { kind: 'm3u-file', name: 'List' }, 201)).source;
    await call('POST', `/api/sources/${src.id}/authorization`, { authorized: true, note: 'My own subscription' });
    let prev = await call('POST', `/api/sources/${src.id}/import`, { text: M3U });
    await call('POST', `/api/imports/${prev.previewId}/commit`);
    const before = (await call('GET', '/api/channels')).channels;
    const idOf = (list, n) => list.find(x => x.name === n)?.id;
    const s1 = idOf(before, 'UK: Sport 1 HD [VIP]');

    const upd = await call('PUT', `/api/sources/${src.id}`, { rules: { strip: ['UK:', '[VIP]'], groupMap: [{ from: 'UK| SPORT', to: 'Sport' }], dropGroups: ['ADULT'], rename: [{ from: 'News24', to: 'News 24' }] } });
    assert.equal(upd.authReset, false, 'rules never reset authorization');
    assert.equal((await c.req('PUT', `/api/sources/${src.id}`, { rules: { strip: 'nope' } })).json.error, 'RULES_STRIP_INVALID');

    prev = await call('POST', `/api/sources/${src.id}/import`, { text: M3U });
    assert.deepEqual(prev.report.rules, { stripped: 2, renamed: 1, regrouped: 2, dropped: 1 });
    assert.deepEqual(prev.report.sample.map(x => x.name), ['Sport 1 HD', 'Sport 1 FHD', 'News 24']);
    await call('POST', `/api/imports/${prev.previewId}/commit`);
    const after = (await call('GET', '/api/channels')).channels;
    assert.equal(idOf(after, 'Sport 1 HD'), s1, 'stable id survives the rename');
    assert.equal(after.length, 3, 'dropped group removed');
    const groups = (await call('GET', '/api/channels/groups')).groups;
    assert.deepEqual(groups.map(g => g.members.map(x => x.name).sort()), [['Sport 1 FHD', 'Sport 1 HD']]);
    const dir = (await call('POST', '/api/sources', { kind: 'direct', name: 'D', origins: ['https://a.example'] }, 201)).source;
    assert.equal((await c.req('PUT', `/api/sources/${dir.id}`, { rules: { strip: ['x'] } })).json.error, 'KIND_NO_RULES');
  } finally { await m.stop(); }
});
