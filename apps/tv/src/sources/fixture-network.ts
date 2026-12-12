// Controlled provider fixtures (package 3): an in-app stand-in for an M3U server, an Xtream server, a Jellyfin
// server and an add-on, answering only for the four `*.fixture.lori.test` origins. SIMULATED: no request for these
// origins ever leaves the app, and results through it are never real provider acceptance. Used by host tests and by
// Dev builds made with --provider-fixtures (never by default, never in production). Media addresses in the data
// point at origins the package already approves, so playback through them is real; addresses on the fixture
// origins themselves are not media-approved and must be refused by the gate, which is part of what is tested.
import type { LibraryHttp } from './user-library';
import type { AddonTransport } from '../addons/stremio-client';

export interface ProviderFixtures {
  notice: string;
  origins: { m3u: string; xtream: string; jellyfin: string; addon: string };
  testValues: { m3uUrl: string; xtreamUsername: string; xtreamPassword: string; addonManifest: string };
  m3u: string; guideChannels: Array<{ id: string; name: string }>;
  xtream: Record<string, unknown>;
  jellyfin: { code: string; secret: string; token: string; userId: string; items: unknown[] };
  addon: { manifest: unknown; streams: Record<string, unknown[]> };
}
export interface FixtureRequest { origin: string; path: string; query: string[]; hasAuth: boolean }

const xml = (s: string) => s.replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]!);
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
/** A 48-hour guide of hourly programmes around `nowMs`, so the guide is never stale. */
export function fixtureXmltv(channels: ProviderFixtures['guideChannels'], nowMs: number): string {
  const start = Math.floor(nowMs / 3600000) * 3600000 - 2 * 3600000;
  const out = ['<?xml version="1.0"?><tv>', ...channels.map(c => `<channel id="${xml(c.id)}"><display-name>${xml(c.name)}</display-name></channel>`)];
  for (const c of channels) for (let h = 0; h < 50; h++) out.push(`<programme channel="${xml(c.id)}" start="${stamp(start + h * 3600000)}" stop="${stamp(start + (h + 1) * 3600000)}"><title>${xml(`${c.name} fixture hour ${h}`)}</title></programme>`);
  out.push('</tv>'); return out.join('\n');
}

export function createFixtureNetwork(data: ProviderFixtures, o: { nowMs: () => number; approveAfterPolls?: number }) {
  const origins = new Set(Object.values(data.origins));
  const log: FixtureRequest[] = [];
  let polls = 0;
  const json = (v: unknown, status = 200) => ({ status, text: JSON.stringify(v ?? null) });
  const record = (u: URL, hasAuth: boolean) => log.push({ origin: u.origin, path: u.pathname, query: [...u.searchParams.keys()].sort(), hasAuth });
  const http: LibraryHttp = async (url, init = {}) => {
    const u = new URL(url); record(u, !!init.headers?.Authorization);
    if (!origins.has(u.origin)) throw new Error('FIXTURE_UNKNOWN_ORIGIN');
    if (u.origin === data.origins.m3u) return u.pathname === '/list.m3u' && u.searchParams.get('token') === new URL(data.testValues.m3uUrl).searchParams.get('token') ? { status: 200, text: data.m3u } : { status: 401, text: '' };
    if (u.origin === data.origins.xtream) {
      const okUser = u.searchParams.get('username') === data.testValues.xtreamUsername && u.searchParams.get('password') === data.testValues.xtreamPassword;
      if (u.pathname === '/xmltv.php') return okUser ? { status: 200, text: fixtureXmltv(data.guideChannels, o.nowMs()) } : { status: 401, text: '' };
      if (u.pathname !== '/player_api.php') return { status: 404, text: '' };
      if (!okUser) return json({ user_info: { auth: 0 } });
      const action = u.searchParams.get('action');
      return json(action ? data.xtream[action] ?? [] : data.xtream.account);
    }
    if (u.origin === data.origins.jellyfin) {
      const j = data.jellyfin, auth = init.headers?.Authorization ?? '';
      if (u.pathname === '/QuickConnect/Initiate') return json({ Code: j.code, Secret: j.secret });
      if (u.pathname === '/QuickConnect/Connect') return json({ Authenticated: ++polls >= (o.approveAfterPolls ?? 2) });
      if (u.pathname === '/Users/AuthenticateWithQuickConnect') return polls >= (o.approveAfterPolls ?? 2) ? json({ AccessToken: j.token, User: { Id: j.userId } }) : { status: 401, text: '' };
      if (!auth.includes(`Token="${j.token}"`)) return { status: 401, text: '' };
      if (u.pathname === '/Items') { const at = Number(u.searchParams.get('startIndex') ?? '0'), n = Number(u.searchParams.get('limit') ?? '200'); return json({ Items: j.items.slice(at, at + n), TotalRecordCount: j.items.length }); }
      return { status: 404, text: '' };
    }
    return { status: 404, text: '' };
  };
  const addon: AddonTransport = {
    async get(url) {
      const u = new URL(url); record(u, false);
      if (u.origin !== data.origins.addon) throw new Error('ADDON_HTTP');
      const base = new URL(data.testValues.addonManifest).pathname.replace(/\/manifest\.json$/, '');
      let body: unknown = null;
      if (u.pathname === `${base}/manifest.json`) body = data.addon.manifest;
      else { const m = new RegExp(`^${base}/stream/movie/(tt\\d+)\\.json$`).exec(u.pathname); if (m) body = { streams: data.addon.streams[m[1]!] ?? [] }; }
      if (body === null) throw new Error('ADDON_HTTP');
      return new TextEncoder().encode(JSON.stringify(body));
    },
  };
  return { http, addon, origins, log, notice: data.notice };
}
export type FixtureNetwork = ReturnType<typeof createFixtureNetwork>;
