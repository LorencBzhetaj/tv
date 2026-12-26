// B6b check from the PC, with the TV app's own library code, against a real Jellyfin server of the owner. Nothing is
// written to disk, no address with a login is printed, and the session it opens is ended. It does not prove TV playback.
//   LORI_JELLYFIN=http://localhost:8096 node scripts/jellyfin-pilot.mjs [how many films to negotiate, default 5]
import { build } from 'esbuild';
import crypto from 'node:crypto';
import path from 'node:path';
import { root } from './lib.mjs';

const origin = (process.env.LORI_JELLYFIN ?? '').replace(/\/$/, ''), most = Math.min(50, Math.max(1, Number(process.argv[2]) || 5));
if (!/^https?:\/\/[^\s@?#]+$/.test(origin)) { console.error('Set LORI_JELLYFIN to the address of your own server, for example http://localhost:8096'); process.exit(2); }
const from = f => `export * from ${JSON.stringify(path.join(root, 'src/sources', f).replaceAll('\\', '/'))};`;
const out = await build({ stdin: { contents: from('jellyfin-library.ts') + from('http.ts'), resolveDir: root }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const J = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].contents).toString('base64')}`);
const http = J.browserLibraryHttp(fetch), client = { deviceId: `pilot${crypto.randomBytes(8).toString('hex')}`, version: '1' };
const why = e => (/^[A-Z_]+$/.test(e?.reason ?? '') ? e.reason : e?.name ?? 'ERROR');
const step = async (name, f) => { const t = performance.now(); try { const r = await f(); console.log(`ok    ${name} (${Math.round(performance.now() - t)} ms)`); return r; } catch (e) { console.log(`FAIL  ${name}: ${why(e)}`); process.exitCode = 1; return null; } };

const quick = J.jellyfinQuickConnect({ origin, client, http }), code = await step('server answers, Quick Connect is on', () => quick.begin());
if (!code) process.exit(1);
console.log(`\n  In Jellyfin: your user menu > Quick Connect > ${code.code}\n`);
const session = await step('signed in', async () => {
  for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, Number(process.env.LORI_PILOT_POLL_MS) || 5000)); const s = await quick.poll(code.secret); if (s) return s; }
  throw Object.assign(new Error(), { reason: 'NOT_APPROVED' });
});
if (!session) process.exit(1);
const library = J.createJellyfinLibrary({ sourceId: 'pilot', name: 'Pilot', credentialRef: 'none', origin, client, session, http, conversions: true });
try {
  const loaded = await step('library read', () => library.load());
  const entries = loaded?.part.entries ?? [], films = entries.filter(e => e.kind === 'movie'), can = films.filter(e => e.availability === 'playable');
  console.log(`      ${films.length} films (${can.length} with a way to this TV), ${entries.length - films.length} series ${loaded?.part.report.join('; ') ?? ''}`);
  const show = entries.find(e => e.kind === 'series');
  if (show) { const list = await step('episodes of one series', () => library.episodes(show.workKey)); console.log(`      ${list?.length ?? 0} episodes`); }
  for (const f of can.slice(0, most)) for (const c of library.candidates(f.workKey)) await step(`${f.title}: ${c.converted ? 'made by the server' : 'original file'}`, async () => {
    const got = await library.resolve(c);
    try {
      const r = await fetch(got.url, { redirect: 'error', headers: got.format === 'mp4' ? { Range: 'bytes=1000-1999' } : {}, signal: AbortSignal.timeout(20000) });
      const head = got.format === 'hls' ? (await r.text()).startsWith('#EXTM3U') : r.status === 206; if (got.format !== 'hls') await r.body?.cancel();
      if (!r.ok || !head) throw Object.assign(new Error(), { reason: got.format === 'hls' ? 'NOT_A_PLAYLIST' : 'NO_RANGE_SUPPORT' });
      console.log(`      ${got.format}, audio ${got.audioChoices?.map(a => a.label).join('/') || 'in the file'}, text subtitles ${got.subtitles.map(s => s.language).join('/') || 'none'}`);
    } finally { got.release?.(); }
  });
} finally {
  await step('signed out on the server', () => library.signOut(async () => {}));
  await step('the old login is refused', async () => { const r = await http(`${origin}/Users/Me`, { headers: { Authorization: `MediaBrowser Token="${session.token}"` } }); if (r.status !== 401) throw Object.assign(new Error(), { reason: 'STILL_VALID' }); });
}
