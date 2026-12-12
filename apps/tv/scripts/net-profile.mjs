// Dev network profile (DEC-24 option 1 preparation; ONLINE-CONTENT-SEQUENCE stage 1–2). One approved
// origin list generates every network control of a LORI TV Dev build, so they can never disagree:
//   - config.xml / index.html CSP: connect-src, media-src and img-src list exactly the approved origins;
//   - one <access origin subdomains="false"> per origin (WARP; S1 H3 showed it restricts little, kept anyway);
//   - the internet privilege, added only when the profile has at least one origin;
//   - the in-app media gate (mediaOriginApproved / media-preflight), which is what binds AVPlay (S1 H1).
// No profile (the default) returns exactly the offline Dev policy: connect-src 'none', no <access>, no internet.
// A profile file is only used after the owner approves that list; this module only validates and renders it.

export const NET_PROFILE_VERSION = 1;
// api (package 3, W3/W6): an owner-approved server whose API the app itself reads (an Xtream, Jellyfin or add-on
// server). It goes into connect-src only; a server that also serves the films lists media as well.
const USES = new Set(['media', 'img', 'api']);
const MAX_ORIGINS = 32;

function fail(message) { throw new Error(`Network profile: ${message}`); }

/** Rejects anything but a bare https origin on a public DNS name: no wildcard, path, query, userinfo, IP literal or local name. */
export function checkOrigin(value) {
  if (typeof value !== 'string' || !value) fail('origin must be a string');
  if (/[*\s]/.test(value)) fail(`wildcards and spaces are not allowed: ${value}`);
  let u; try { u = new URL(value); } catch { fail(`not a URL: ${value}`); }
  if (u.protocol !== 'https:') fail(`only https origins are allowed: ${value}`);
  if (u.username || u.password) fail(`userinfo is not allowed: ${value}`);
  if (u.origin !== value) fail(`must be a bare origin with no path, query or trailing slash (expected ${u.origin}): ${value}`);
  const host = u.hostname;
  if (/^\[|^\d+(\.\d+){3}$/.test(host)) fail(`IP literals are not allowed: ${value}`);
  if (!host.includes('.') || /(^|\.)(localhost|local|lan|home|internal|invalid|test|example)$/.test(host)) fail(`not a public DNS name: ${value}`);
  return value;
}

/** Parses and validates a profile (JSON text or object). */
export function parseNetProfile(input) {
  const p = typeof input === 'string' ? JSON.parse(input) : input;
  if (!p || typeof p !== 'object') fail('must be an object');
  if (p.version !== NET_PROFILE_VERSION) fail(`version must be ${NET_PROFILE_VERSION}`);
  if (typeof p.decision !== 'string' || p.decision.trim().length < 6) fail('decision (the owner approval it implements) is required');
  if (!Array.isArray(p.origins) || p.origins.length === 0) fail('origins must be a non-empty array');
  if (p.origins.length > MAX_ORIGINS) fail(`at most ${MAX_ORIGINS} origins`);
  const seen = new Set();
  const origins = p.origins.map(o => {
    if (!o || typeof o !== 'object') fail('each origin entry must be an object');
    const origin = checkOrigin(o.origin);
    if (seen.has(origin)) fail(`duplicate origin: ${origin}`);
    seen.add(origin);
    if (!Array.isArray(o.uses) || o.uses.length === 0 || o.uses.some(x => !USES.has(x))) fail(`uses must list media, img and/or api: ${origin}`);
    if (typeof o.note !== 'string' || !o.note.trim()) fail(`note (what is served and under which approval) is required: ${origin}`);
    return { origin, uses: [...new Set(o.uses)].sort(), note: o.note.trim() };
  });
  origins.sort((a, b) => a.origin.localeCompare(b.origin));
  return { version: NET_PROFILE_VERSION, decision: p.decision.trim(), origins };
}

/**
 * Renders the controls for a Dev build. `base` carries the offline policy (DEV_CSP, DEV_PRIVILEGES).
 * Media origins go into media-src and connect-src (media-preflight fetches the entry URL and HLS playlists);
 * img origins go into img-src only.
 */
export function devNetworkConfig(profile, base) {
  if (!profile) return { csp: base.csp, privileges: [...base.privileges], access: [], mediaOrigins: [], apiOrigins: [], networked: false };
  const media = profile.origins.filter(o => o.uses.includes('media')).map(o => o.origin);
  const api = profile.origins.filter(o => o.uses.includes('api')).map(o => o.origin);
  const connect = [...new Set([...media, ...api])].sort();
  const img = profile.origins.filter(o => o.uses.includes('img')).map(o => o.origin);
  const directives = base.csp.split(';').map(s => s.trim()).filter(Boolean).map(d => {
    const [name] = d.split(/\s+/);
    if (name === 'connect-src') return connect.length ? `connect-src 'self' ${connect.join(' ')}` : d;
    if (name === 'media-src') return media.length ? `media-src 'self' ${media.join(' ')}` : d;
    if (name === 'img-src') return img.length ? `img-src 'self' ${img.join(' ')}` : d;
    return d;
  });
  const csp = directives.join('; ');
  if (/(^|\s)(\*|https?:|data:)(\s|;|$)/.test(csp)) fail('rendered CSP contains a scheme or wildcard source');
  return {
    csp,
    privileges: [...base.privileges, 'http://tizen.org/privilege/internet'],
    access: profile.origins.map(o => o.origin),
    mediaOrigins: media,
    apiOrigins: api,
    networked: true,
  };
}

/** config.xml lines for <access>. */
export function accessXml(origins) {
  return origins.map(o => `   <access origin="${o}" subdomains="false"></access>`).join('\n');
}
