// LORI Remote phone PWA. Talks only to its own origin (CSP connect-src 'self'). Text from the TV is
// rendered with textContent, never as HTML. The session token lives in localStorage until the
// relay expires or revokes it (8 h at most).
const T = {
  en: { title: 'LORI Remote', pairTitle: 'Pair with your TV', pairHint: 'Open LORI TV, choose Pair phone, then type the code shown on the TV.', code: 'Code', deviceName: 'Phone name', pair: 'Pair', scan: 'Scan QR code', cancel: 'Cancel',
    confirmTitle: 'Confirm on your TV', confirmHint: 'Your TV is asking whether to allow this phone. Choose Allow on the TV.', ok: 'OK', back: 'Back', home: 'Home', play: 'Play', pause: 'Pause', stop: 'Stop', chUp: 'CH +', chDown: 'CH −',
    search: 'Search', searchGo: 'Search', sendTitle: 'Send to TV', sendHint: 'Paste a LORI catalog key. The TV asks before it changes what is playing.', send: 'Send', unpair: 'Unpair this phone',
    invalidCode: 'The code is wrong or has expired.', rateLimited: 'Too many attempts. Try again in {s} s.', tvOffline: 'The TV is not connected.', expired: 'The pairing ended. Pair again.', denied: 'The TV did not allow this phone.',
    sent: 'Sent', sentConfirm: 'Sent. Confirm on the TV.', network: 'Cannot reach the LORI service.', voiceUnavailable: 'Voice search is not supported here. Type your search instead.', listening: 'Listening…',
    voicePrivacy: 'Voice is recognised by your browser’s speech service.', noResults: 'No results on the TV yet.', invalidKey: 'That is not a LORI catalog key.', tvLine: 'Connected to {tv}', badInput: 'Check what you typed.', scanUnavailable: 'The camera is not available.',
    open: 'Open', opened: 'Opening on the TV.', tvOfflineBanner: 'The TV is offline. Commands resume when it reconnects.', addSourceTitle: 'Add a source to the TV',
    addSourceHint: 'Your own playlist or IPTV account. The TV shows the name and host and asks before saving. Nothing is stored on this phone.', sourceKind: 'Type', sourceName: 'Name',
    sourceUrl: 'Playlist address', sourceServer: 'Server', sourceUser: 'Username', sourcePass: 'Password', addSource: 'Send to TV', sourceSent: 'Sent. Confirm on the TV.',
    castTitle: 'Cast a video link', castHint: 'A direct https link to an .m3u8 or .mp4 you are allowed to watch. The TV shows the host and asks first; it plays only sources it already trusts. Web pages and protected videos are not supported.', castGo: 'Cast', castBad: 'Use a direct https link ending in .m3u8 or .mp4.' },
  sq: { title: 'LORI Remote', pairTitle: 'Lidhu me televizorin', pairHint: 'Hap LORI TV, zgjidh “Lidh telefonin”, pastaj shkruaj kodin që shfaqet në TV.', code: 'Kodi', deviceName: 'Emri i telefonit', pair: 'Lidh', scan: 'Skano kodin QR', cancel: 'Anulo',
    confirmTitle: 'Konfirmo në televizor', confirmHint: 'Televizori po pyet nëse ta lejojë këtë telefon. Zgjidh “Lejo” në TV.', ok: 'OK', back: 'Prapa', home: 'Kreu', play: 'Luaj', pause: 'Pauzë', stop: 'Ndalo', chUp: 'Kanali +', chDown: 'Kanali −',
    search: 'Kërko', searchGo: 'Kërko', sendTitle: 'Dërgo në TV', sendHint: 'Ngjit një çelës të katalogut LORI. Televizori pyet para se të ndryshojë atë që po luhet.', send: 'Dërgo', unpair: 'Shkëput këtë telefon',
    invalidCode: 'Kodi është i gabuar ose ka skaduar.', rateLimited: 'Shumë përpjekje. Provo përsëri pas {s} s.', tvOffline: 'Televizori nuk është i lidhur.', expired: 'Lidhja përfundoi. Lidhu përsëri.', denied: 'Televizori nuk e lejoi këtë telefon.',
    sent: 'U dërgua', sentConfirm: 'U dërgua. Konfirmo në TV.', network: 'Shërbimi LORI nuk arrihet.', voiceUnavailable: 'Kërkimi me zë nuk mbështetet këtu. Shkruaj kërkimin.', listening: 'Po dëgjoj…',
    voicePrivacy: 'Zëri njihet nga shërbimi i të folurit i shfletuesit.', noResults: 'Ende asnjë rezultat në TV.', invalidKey: 'Ky nuk është çelës i katalogut LORI.', tvLine: 'Lidhur me {tv}', badInput: 'Kontrollo çfarë shkrove.', scanUnavailable: 'Kamera nuk është e disponueshme.',
    open: 'Hap', opened: 'Po hapet në TV.', tvOfflineBanner: 'Televizori nuk është i lidhur. Komandat vazhdojnë kur të rilidhet.', addSourceTitle: 'Shto një burim në TV',
    addSourceHint: 'Lista ose llogaria jote IPTV. Televizori tregon emrin dhe hostin dhe pyet para se ta ruajë. Asgjë nuk ruhet në këtë telefon.', sourceKind: 'Lloji', sourceName: 'Emri',
    sourceUrl: 'Adresa e listës', sourceServer: 'Serveri', sourceUser: 'Përdoruesi', sourcePass: 'Fjalëkalimi', addSource: 'Dërgo në TV', sourceSent: 'U dërgua. Konfirmo në TV.',
    castTitle: 'Dërgo një lidhje video', castHint: 'Një lidhje e drejtpërdrejtë https për .m3u8 ose .mp4 që keni të drejtë ta shikoni. TV tregon hostin dhe pyet më parë; luan vetëm burime që i beson tashmë. Faqet web dhe videot e mbrojtura nuk mbështeten.', castGo: 'Dërgo', castBad: 'Përdorni një lidhje të drejtpërdrejtë https që mbaron me .m3u8 ose .mp4.' },
};
const $ = id => document.getElementById(id);
const store = (() => { try { return window.localStorage; } catch { return null; } })();
let lang = store?.getItem('lori-remote-lang') === 'sq' ? 'sq' : (navigator.language || '').toLowerCase().startsWith('sq') && !store?.getItem('lori-remote-lang') ? 'sq' : 'en';
let token = store?.getItem('lori-remote-token') || null;
let tvName = '';
let pollTimer = null;
let awaitingConfirm = false;
const t = (k, vars = {}) => (T[lang][k] ?? T.en[k] ?? k).replace(/\{(\w+)\}/g, (_, v) => String(vars[v] ?? ''));

function applyLang() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  $('lang').textContent = lang === 'en' ? 'SQ' : 'EN';
  $('lang').setAttribute('aria-label', lang === 'en' ? 'Shqip' : 'English');
  if (tvName) $('tv-line').textContent = t('tvLine', { tv: tvName });
}
let toastTimer = null;
function toast(text) { const el = $('toast'); el.textContent = text; el.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 3200); }
function show(view) { for (const v of ['pair', 'wait', 'remote']) $(`view-${v}`).hidden = v !== view; }
function setToken(value) { token = value; if (value) store?.setItem('lori-remote-token', value); else store?.removeItem('lori-remote-token'); }

async function api(method, path, body) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  let res;
  try { res = await fetch(`/api/v1/phone/${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), cache: 'no-store', credentials: 'omit' }); }
  catch { return { status: 0, json: null }; }
  let json = null; try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json, retry: Number(res.headers.get('retry-after')) || 0 };
}
function explain(r) {
  if (r.status === 0) return t('network');
  if (r.status === 429) return t('rateLimited', { s: r.retry || 10 });
  if (r.status === 401) return t('expired');
  if (r.json?.error === 'TV_OFFLINE') return t('tvOffline');
  if (r.json?.error === 'INVALID_CODE') return t('invalidCode');
  return t('badInput');
}
function lost(message) { stopPolling(); setToken(null); tvName = ''; show('pair'); if (message) toast(message); }

// ---------- pairing ----------
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function normalizeCode(v) { const c = String(v).toUpperCase().replace(/[\s-]/g, ''); return c.length === 8 && [...c].every(ch => ALPHABET.includes(ch)) ? c : null; }
function defaultName() { const ua = navigator.userAgent; return /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : 'Phone'; }

async function pair() {
  const code = normalizeCode($('code').value);
  const deviceName = ($('device').value || defaultName()).trim().slice(0, 40);
  if (!code) { toast(t('invalidCode')); return; }
  store?.setItem('lori-remote-device', deviceName);
  $('pair').disabled = true;
  const r = await api('POST', 'pair', { code, deviceName });
  $('pair').disabled = false;
  if (r.status !== 201) { toast(explain(r)); return; }
  setToken(r.json.sessionToken); $('code').value = ''; awaitingConfirm = true;
  show('wait'); startPolling();
}
let netFails = 0;
// Coming back to the page (phone unlocked, tab shown) re-checks the session at once.
document.addEventListener('visibilitychange', () => { if (!document.hidden && token) startPolling(); });
function stopPolling() { if (pollTimer) clearTimeout(pollTimer); pollTimer = null; }
function startPolling() {
  stopPolling();
  const tick = async () => {
    const r = await api('GET', 'session');
    if (r.status === 401) { lost(t(awaitingConfirm ? 'denied' : 'expired')); awaitingConfirm = false; return; }
    if (r.status === 200) {
      tvName = r.json.tvName || 'LORI TV';
      $('tv-offline').hidden = r.json.tvOnline !== false;
      if (r.json.status === 'active') { awaitingConfirm = false; if ($('view-remote').hidden) { show('remote'); applyLang(); } pollTimer = setTimeout(tick, r.json.tvOnline === false ? 5000 : 15_000); return; }
    }
    // Network trouble keeps the pairing (the token stays); retries slow down to 30 s.
    if (r.status === 0) { netFails = Math.min(netFails + 1, 5); $('tv-offline').hidden = $('view-remote').hidden; pollTimer = setTimeout(tick, Math.min(1500 * 2 ** netFails, 30_000)); return; }
    netFails = 0;
    pollTimer = setTimeout(tick, 1500);
  };
  void tick();
}
$('code').addEventListener('input', () => { const raw = $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); $('code').value = raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw; });
$('pair').addEventListener('click', () => { void pair(); });
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') void pair(); });
$('wait-cancel').addEventListener('click', () => { void api('POST', 'unpair', {}); lost(); });

// QR: the TV shows `<relay origin>/#pair=<code>`. Only that form from THIS origin, or a bare code, is used.
function codeFromScan(value) {
  try { const u = new URL(value); if (u.origin === location.origin) { const m = /^#pair=([A-Za-z0-9-]{8,9})$/.exec(u.hash); return m ? normalizeCode(m[1]) : null; } return null; }
  catch { return normalizeCode(value); }
}
let scanStream = null;
async function scan() {
  try {
    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const video = $('camera'); video.srcObject = scanStream; await video.play();
    $('scanner').hidden = false;
    const loop = async () => {
      if (!scanStream) return;
      try { for (const c of await detector.detect(video)) { const code = codeFromScan(c.rawValue); if (code) { stopScan(); $('code').value = `${code.slice(0, 4)}-${code.slice(4)}`; void pair(); return; } } } catch { /* next frame */ }
      setTimeout(loop, 300);
    };
    void loop();
  } catch { stopScan(); toast(t('scanUnavailable')); }
}
function stopScan() { for (const tr of scanStream?.getTracks() ?? []) tr.stop(); scanStream = null; $('scanner').hidden = true; }
$('scan').addEventListener('click', () => { void scan(); });
$('scan-stop').addEventListener('click', stopScan);

// ---------- remote ----------
async function command(msg, okText) {
  if (navigator.vibrate) navigator.vibrate(8);
  const r = await api('POST', 'command', msg);
  if (r.status === 202) { if (okText) toast(okText); return true; }
  if (r.status === 401) lost(t('expired')); else toast(explain(r));
  return false;
}
for (const b of document.querySelectorAll('[data-nav]')) b.addEventListener('click', () => { void command({ type: 'nav', key: b.dataset.nav }); });
for (const b of document.querySelectorAll('[data-play]')) b.addEventListener('click', () => { void command({ type: 'playback', action: b.dataset.play }); });
for (const b of document.querySelectorAll('[data-seek]')) b.addEventListener('click', () => { void command({ type: 'playback', action: 'seek', seconds: Number(b.dataset.seek) }); });

function renderResults(items) {
  const list = $('results'); list.replaceChildren();
  for (const it of items) {
    const li = document.createElement('li');
    const title = document.createElement('span'); title.className = 't'; title.textContent = it.year ? `${it.title} (${it.year})` : it.title;
    const send = document.createElement('button'); send.type = 'button'; send.textContent = t('send');
    send.addEventListener('click', () => { void command({ type: 'send', workKey: it.workKey }, t('sentConfirm')); });
    const open = document.createElement('button'); open.type = 'button'; open.textContent = t('open'); open.className = 'small';
    open.addEventListener('click', () => { void command({ type: 'open', workKey: it.workKey }, t('opened')); });
    li.append(title, open, send); list.append(li);
  }
}
async function search(query) {
  const q = query.trim().slice(0, 80);
  if (!q) return;
  if (!(await command({ type: 'search', query: q }))) return;
  // The TV runs the search locally and posts titles back; poll briefly for them.
  for (let i = 0; i < 6; i++) {
    await new Promise(r => setTimeout(r, 700));
    const r = await api('GET', 'results');
    if (r.status === 200 && r.json.query === q) { renderResults(r.json.items); if (!r.json.items.length) toast(t('noResults')); return; }
  }
}
$('go').addEventListener('click', () => { void search($('query').value); });
$('query').addEventListener('keydown', e => { if (e.key === 'Enter') void search($('query').value); });

// Voice: Web Speech API where the browser has it; the typed box is always there as the fallback.
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (Recognition) {
  $('mic').hidden = false;
  let rec = null;
  $('mic').addEventListener('click', () => {
    if (rec) { rec.abort(); return; }
    rec = new Recognition(); rec.lang = lang === 'sq' ? 'sq-AL' : 'en-US'; rec.interimResults = false; rec.maxAlternatives = 1;
    $('mic').classList.add('listening'); $('voice-note').textContent = `${t('listening')} ${t('voicePrivacy')}`; $('voice-note').hidden = false;
    rec.onresult = e => { const text = e.results?.[0]?.[0]?.transcript ?? ''; $('query').value = text.slice(0, 80); void search(text); };
    rec.onerror = () => { toast(t('voiceUnavailable')); };
    rec.onend = () => { rec = null; $('mic').classList.remove('listening'); $('voice-note').hidden = true; };
    try { rec.start(); } catch { rec = null; $('mic').classList.remove('listening'); toast(t('voiceUnavailable')); }
  });
}

// Same rules as the TV and the relay (apps/tv/src/identity/work-key.ts); the relay re-validates.
const SEG = /^[A-Za-z0-9][A-Za-z0-9._~-]{0,80}$/, INT = /^(0|[1-9]\d{0,9})$/;
const seg = v => SEG.test(v ?? '') && !['__proto__', 'constructor', 'prototype'].includes(v);
function isWorkKey(k) {
  if (typeof k !== 'string' || k.length > 200) return false;
  const p = k.split(':'); const kind = { m: 'movie', s: 'series', e: 'episode', c: 'channel' }[p[0]];
  if (!kind) return false;
  if (p[1] === 'tmdb') return kind === 'episode' ? p.length === 5 && p.slice(2).every(x => INT.test(x)) && +p[2] > 0 && +p[4] > 0 : kind !== 'channel' && p.length === 3 && INT.test(p[2] ?? '') && +p[2] > 0;
  if (p[1] === 'p' && kind !== 'channel') return p.length === 4 && seg(p[2]) && seg(p[3]);
  if (kind === 'channel' && p[1] === 'user') return p.length === 4 && seg(p[2]) && seg(p[3]);
  return kind === 'channel' && p.length === 3 && seg(p[1]) && seg(p[2]);
}
$('send').addEventListener('click', () => {
  const key = $('workkey').value.trim();
  if (!isWorkKey(key)) { toast(t('invalidKey')); return; }
  void command({ type: 'send', workKey: key }, t('sentConfirm'));
});
// Cast a link: a quick shape check here; the TV applies the full rules (no private hosts) and its own trust list.
$('cast').addEventListener('click', async () => {
  const raw = $('cast-url').value.trim();
  let ok = false; try { const u = new URL(raw); ok = u.protocol === 'https:' && !u.username && !u.password && /\.(m3u8|mp4)$/i.test(u.pathname); } catch { ok = false; }
  if (!ok) { toast(t('castBad')); return; }
  if (await command({ type: 'cast-url', url: raw }, t('sourceSent'))) $('cast-url').value = '';
});
// Add a source: fields go to the TV once and are cleared here; nothing is stored on the phone.
function syncSourceKind() { const x = $('src-kind').value === 'xtream'; $('src-url-row').hidden = x; for (const id of ['src-server-row', 'src-user-row', 'src-pass-row']) $(id).hidden = !x; }
$('src-kind').addEventListener('change', syncSourceKind); syncSourceKind();
$('add-source').addEventListener('submit', async e => {
  e.preventDefault();
  const kind = $('src-kind').value, name = $('src-name').value.trim();
  const msg = kind === 'xtream'
    ? { type: 'add-source', kind, name, server: (() => { try { return new URL($('src-server').value.trim()).origin; } catch { return ''; } })(), username: $('src-user').value, password: $('src-pass').value }
    : { type: 'add-source', kind, name, url: $('src-url').value.trim() };
  if (!name || (kind === 'xtream' ? !msg.server || !msg.username || !msg.password : !msg.url)) { toast(t('badInput')); return; }
  const ok = await command(msg, t('sourceSent'));
  $('src-pass').value = '';
  if (ok) for (const id of ['src-name', 'src-url', 'src-server', 'src-user']) $(id).value = '';
});
$('unpair').addEventListener('click', () => { void api('POST', 'unpair', {}).finally(() => lost()); });

// ---------- start ----------
$('lang').addEventListener('click', () => { lang = lang === 'en' ? 'sq' : 'en'; store?.setItem('lori-remote-lang', lang); applyLang(); });
$('device').value = store?.getItem('lori-remote-device') || defaultName();
if ('BarcodeDetector' in window && navigator.mediaDevices?.getUserMedia) $('scan').hidden = false;
const fromQr = /^#pair=([A-Za-z0-9-]{8,9})$/.exec(location.hash);
if (fromQr) { const c = normalizeCode(fromQr[1]); history.replaceState(null, '', location.pathname); if (c) $('code').value = `${c.slice(0, 4)}-${c.slice(4)}`; }
applyLang();
if (token) { show('wait'); startPolling(); } else show('pair');
if (fromQr && !token && normalizeCode($('code').value)) void pair();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => { /* shell still works online */ });
