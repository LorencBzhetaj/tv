// LORI Manager UI. Vanilla JS, no external assets, CSP-safe (no inline script/style, no HTML-string injection of
// data: every value is set through textContent/attributes). Keyboard: native controls, skip link, focus
// moves to the page heading on navigation, dialogs are modal (<dialog>, Escape closes).
'use strict';
(() => {
const I18N = {
  en: {
    skip: 'Skip to content', manager: 'Manager', dashboard: 'Dashboard', sources: 'Sources & imports', channels: 'Channels', categories: 'Categories',
    epg: 'EPG mapping', media: 'Movies & series', settings: 'Settings & export', audit: 'Audit log', logout: 'Sign out', language: 'Language',
    loginTitle: 'Sign in', passphrase: 'Admin passphrase', signIn: 'Sign in', setupRequired: 'No passphrase is set yet. Run: node services/manager/bin/manager.mjs passphrase',
    loading: 'Loading…', empty: 'Nothing here yet.', save: 'Save', cancel: 'Cancel', close: 'Close', delete: 'Delete', edit: 'Edit', add: 'Add', confirm: 'Confirm',
    name: 'Name', kind: 'Type', status: 'Status', actions: 'Actions', enabled: 'Enabled', disabled: 'Disabled', authorized: 'Authorized', notAuthorized: 'Not authorized',
    dashLead: 'Local-only admin for LORI TV. Nothing leaves this computer unless you export and sign it yourself.',
    nSources: 'Sources', nAuthorized: 'Authorized & enabled', nChannels: 'Channels', nMapped: 'EPG-mapped', nGuide: 'Guide channels', nMedia: 'Movies & series', nCategories: 'Categories',
    failedImports: 'Failed imports', recent: 'Recent activity',
    srcLead: 'Every source carries your rights decision. Only enabled sources you marked “authorized by me”, with a note, are ever exported. Credentials stay in the local store and are never shown again.',
    addSource: 'Add source', editSource: 'Edit source', endpoint: 'Endpoint', lastImport: 'Last import', import: 'Import', importFile: 'Choose file…',
    'kind.m3u-url': 'M3U playlist (URL)', 'kind.m3u-file': 'M3U playlist (file)', 'kind.xmltv-url': 'XMLTV guide (URL)', 'kind.xmltv-file': 'XMLTV guide (file)', 'kind.xtream': 'Xtream account', 'kind.direct': 'Direct media (authorized origins)',
    url: 'URL', server: 'Server (https://host[:port])', username: 'Username', password: 'Password', keepSecret: 'Leave empty to keep the saved value',
    allowPrivate: 'Allow http to a private LAN address (192.168.x, 10.x, 172.16–31.x)', origins: 'Allowed media origins (one https origin per line)',
    rights: 'Rights', authorizeBox: 'I am authorized to use this source (it is mine, licensed to me, or openly licensed)', authNote: 'Authorization note (licence, subscription, evidence)',
    authReset: 'The endpoint changed, so the authorization was cleared. Review and authorize again.', setAuth: 'Rights…', rulesBtn: 'Rules…', rulesTitle: 'Import rules', rulesLead: 'Applied at the next import preview. Names and groups only; channel ids, merges and manual edits are kept.', rulesStrip: 'Remove from names (one per line, literal text)', rulesRename: 'Rename (one per line: old name => new name)', rulesGroup: 'Group map (one per line: old group => new group)', rulesDrop: 'Skip groups (one per line)', enable: 'Enable', disable: 'Disable',
    confirmDelete: 'Delete this item? This cannot be undone.', confirmDeleteSource: 'Delete this source with its channels, guide channels and media, and its stored credentials?',
    report: 'Validation report', commit: 'Import these', discard: 'Discard', committed: 'Imported.', fileTooLarge: 'The file is too large.',
    rChannels: 'Channels', rGroups: 'Groups', rTvg: 'With tvg-id', rSkipped: 'Skipped entries', rTruncated: 'Truncated at limit', rGuide: 'Guide channels', rProgrammes: 'Valid programmes',
    rRange: 'Time range', rEmpty: 'Channels without programmes', rQuarantine: 'Quarantined', rSample: 'Sample', line: 'Line', reason: 'Reason', yes: 'yes', no: 'no',
    chLead: 'Channel names, numbers and categories. Stream addresses are kept in the local secret store and never shown here.',
    groups: 'Quality variants', groupsLead: 'Entries with the same name apart from quality tags (HD, FHD, 4K…) become one channel on the TV, best quality first, the others as fallbacks. Your manual choices are kept and exported.', auto: 'Automatic', manualG: 'Manual', keep: 'Keep merged', split: 'Split all', splitOut: 'Split out', reMerge: 'Merge automatically again', mergeSel: 'Merge selected', select: 'Select', noGroups: 'No duplicate channels found.',
    number: 'No.', group: 'Group', category: 'Category', none: '— none —', source: 'Source', filter: 'Filter', exportable: 'Exported',
    catLead: 'Categories group channels (live) and titles (movies, series). Names in English and Albanian.', nameEn: 'Name (EN)', nameSq: 'Name (SQ)', count: 'Items', order: 'Order',
    'cat.live': 'Live TV', 'cat.movie': 'Movies', 'cat.series': 'Series',
    epgLead: 'Map each channel to a guide channel id from an imported XMLTV. Suggestions use an exact tvg-id, or a unique name match; ambiguous names are shown, never applied automatically.',
    epgId: 'Guide id', suggestion: 'Suggestion', applySuggestions: 'Apply all suggestions', ambiguous: 'Ambiguous', missing: 'Missing in guide', unmapped: 'Unmapped only', saved: 'Saved.',
    mediaLead: 'Titles from direct sources whose origins you authorized. Only movies of authorized, enabled sources go into the signable seed.',
    addMedia: 'Add title', editMedia: 'Edit title', title: 'Title', year: 'Year', type: 'Type', description: 'Description', genres: 'Genres (comma-separated)', poster: 'Poster URL (https)',
    tmdb: 'TMDB id', imdb: 'IMDb id (tt…)', license: 'Licence', recordId: 'Record id', mediaSources: 'Media URLs (one per line: URL [quality])', needDirect: 'Add a “Direct media” source first.',
    setLead: 'Catalog identity for the exported seed, the export itself, and your passphrase.', addonId: 'Add-on id', addonName: 'Catalog name', version: 'Version',
    exportTitle: 'Export', exportLead: 'Writes a seed for apps/tv/scripts/publish-addon.mjs and a metadata-only live lineup into your local data folder. Signing stays your step, with your key outside the repository.',
    exportNow: 'Export now', exported: 'Export written', excluded: 'left out', signHint: 'Sign it yourself with:', folder: 'Folder',
    changePass: 'Change passphrase', currentPass: 'Current passphrase', newPass: 'New passphrase (min 12 characters)', passChanged: 'Passphrase changed. Sign in again.',
    auditLead: 'Append-only, hash-chained log. Details hold ids and counts only.', when: 'When', action: 'Action', target: 'Target', result: 'Result', details: 'Details',
    chainOk: 'Chain intact', chainBroken: 'Chain broken at entry', more: 'Load more', all: 'All',
    'err.LOGIN_FAILED': 'Wrong passphrase.', 'err.ROLE': 'Read-only access: sign in as admin to change this.', 'err.VIEWER_SAME_AS_ADMIN': 'The viewer passphrase must differ from the admin passphrase.', revTitle: 'Catalog revisions', revLead: 'Each export keeps a snapshot of the catalog. Restoring one changes the catalog here only (sources and account details stay as they are); the current catalog is kept first, so a restore can be undone. To publish it, export again and sign with a higher sequence: the TV refuses older ones.', revNone: 'No revisions yet. Export once to create one.', revKind: 'Kind', revExport: 'Export', revBefore: 'Before restore', revRestore: 'Restore', revConfirm: 'Press again to restore', revRestored: 'Catalog restored. Export again to publish it.', 'err.REVISION_NOT_FOUND': 'That revision no longer exists.', 'err.SNAPSHOT_INVALID': 'That revision is damaged and was not restored.', readOnly: 'Read-only: signed in as viewer. Changes, imports and exports need the admin passphrase.', actor: 'Who', filterAction: 'Action', allActions: 'All actions', viewerTitle: 'Read-only viewer', viewerLead: 'Optional second passphrase for someone who may look but not change anything. Setting or clearing it signs out every viewer.', viewerNew: 'Viewer passphrase', setViewer: 'Set viewer passphrase', clearViewer: 'Remove viewer access', viewerSaved: 'Viewer passphrase saved.', viewerCleared: 'Viewer access removed.', 'err.RATE_LIMITED': 'Too many attempts. Try again later.', 'err.SETUP_REQUIRED': 'No passphrase is set yet.',
    'err.CSRF': 'Your session token is out of date. Reload the page.', 'err.UNAUTHENTICATED': 'Your session ended. Sign in again.',
    'err.SOURCE_NOT_AUTHORIZED': 'Mark the source as authorized before fetching it.', 'err.NOTHING_AUTHORIZED': 'Nothing to export: no enabled, authorized source has content.',
    'err.EXPORT_SECRET_MATCH': 'Export stopped: a stored credential appeared in the output.', 'err.NETWORK': 'The Manager is not reachable.',
  },
  sq: {
    skip: 'Kalo te përmbajtja', manager: 'Menaxheri', dashboard: 'Paneli', sources: 'Burimet & importet', channels: 'Kanalet', categories: 'Kategoritë',
    epg: 'Lidhja e EPG', media: 'Filma & seriale', settings: 'Cilësimet & eksporti', audit: 'Regjistri i auditimit', logout: 'Dil', language: 'Gjuha',
    loginTitle: 'Hyr', passphrase: 'Fjalëkalimi i administratorit', signIn: 'Hyr', setupRequired: 'Ende s’ka fjalëkalim. Ekzekuto: node services/manager/bin/manager.mjs passphrase',
    loading: 'Po ngarkohet…', empty: 'Ende asgjë këtu.', save: 'Ruaj', cancel: 'Anulo', close: 'Mbyll', delete: 'Fshi', edit: 'Ndrysho', add: 'Shto', confirm: 'Konfirmo',
    name: 'Emri', kind: 'Lloji', status: 'Gjendja', actions: 'Veprime', enabled: 'Aktiv', disabled: 'Joaktiv', authorized: 'I autorizuar', notAuthorized: 'I paautorizuar',
    dashLead: 'Administrim vetëm lokal për LORI TV. Asgjë nuk largohet nga ky kompjuter, përveç nëse e eksporton dhe e nënshkruan vetë.',
    nSources: 'Burime', nAuthorized: 'Të autorizuara & aktive', nChannels: 'Kanale', nMapped: 'Me EPG', nGuide: 'Kanale udhëzuesi', nMedia: 'Filma & seriale', nCategories: 'Kategori',
    failedImports: 'Importe të dështuara', recent: 'Aktiviteti i fundit',
    srcLead: 'Çdo burim mban vendimin tënd për të drejtat. Eksportohen vetëm burimet aktive që i ke shënuar “i autorizuar nga unë”, me shënim. Kredencialet mbeten në ruajtjen lokale dhe nuk shfaqen më.',
    addSource: 'Shto burim', editSource: 'Ndrysho burimin', endpoint: 'Adresa', lastImport: 'Importi i fundit', import: 'Importo', importFile: 'Zgjidh skedarin…',
    'kind.m3u-url': 'Listë M3U (URL)', 'kind.m3u-file': 'Listë M3U (skedar)', 'kind.xmltv-url': 'Udhëzues XMLTV (URL)', 'kind.xmltv-file': 'Udhëzues XMLTV (skedar)', 'kind.xtream': 'Llogari Xtream', 'kind.direct': 'Media direkte (origjina të autorizuara)',
    url: 'URL', server: 'Serveri (https://host[:port])', username: 'Përdoruesi', password: 'Fjalëkalimi', keepSecret: 'Lëre bosh për të mbajtur vlerën e ruajtur',
    allowPrivate: 'Lejo http drejt një adrese private LAN (192.168.x, 10.x, 172.16–31.x)', origins: 'Origjinat e lejuara të medias (një origjinë https për rresht)',
    rights: 'Të drejtat', authorizeBox: 'Jam i autorizuar ta përdor këtë burim (është imi, i licencuar për mua ose me licencë të hapur)', authNote: 'Shënim autorizimi (licenca, abonimi, dëshmia)',
    authReset: 'Adresa ndryshoi, prandaj autorizimi u hoq. Rishikoje dhe autorizoje përsëri.', setAuth: 'Të drejtat…', rulesBtn: 'Rregullat…', rulesTitle: 'Rregullat e importit', rulesLead: 'Zbatohen në parapamjen e importit të radhës. Vetëm emrat dhe grupet; identifikuesit, bashkimet dhe ndryshimet manuale ruhen.', rulesStrip: 'Hiq nga emrat (një për rresht, tekst i saktë)', rulesRename: 'Riemërto (një për rresht: emri i vjetër => emri i ri)', rulesGroup: 'Harta e grupeve (një për rresht: grupi i vjetër => grupi i ri)', rulesDrop: 'Anashkalo grupet (një për rresht)', enable: 'Aktivizo', disable: 'Çaktivizo',
    confirmDelete: 'Ta fshij këtë? Nuk kthehet më.', confirmDeleteSource: 'Ta fshij këtë burim bashkë me kanalet, kanalet e udhëzuesit, mediat dhe kredencialet e ruajtura?',
    report: 'Raporti i vlerësimit', commit: 'Importoji', discard: 'Hidhe', committed: 'U importua.', fileTooLarge: 'Skedari është shumë i madh.',
    rChannels: 'Kanale', rGroups: 'Grupe', rTvg: 'Me tvg-id', rSkipped: 'Hyrje të anashkaluara', rTruncated: 'U ndërpre te kufiri', rGuide: 'Kanale udhëzuesi', rProgrammes: 'Programe të vlefshme',
    rRange: 'Periudha', rEmpty: 'Kanale pa programe', rQuarantine: 'Në karantinë', rSample: 'Shembull', line: 'Rreshti', reason: 'Arsyeja', yes: 'po', no: 'jo',
    chLead: 'Emrat, numrat dhe kategoritë e kanaleve. Adresat e transmetimit mbahen në ruajtjen lokale sekrete dhe nuk shfaqen këtu.',
    groups: 'Variantet e cilësisë', groupsLead: 'Hyrjet me të njëjtin emër përveç etiketave të cilësisë (HD, FHD, 4K…) bëhen një kanal në TV, cilësia më e mirë e para, të tjerat si rezervë. Zgjedhjet tuaja manuale ruhen dhe eksportohen.', auto: 'Automatik', manualG: 'Manual', keep: 'Mbaji bashkë', split: 'Ndaji të gjitha', splitOut: 'Ndaje', reMerge: 'Bashko automatikisht përsëri', mergeSel: 'Bashko të zgjedhurat', select: 'Zgjidh', noGroups: 'Nuk u gjetën kanale të dyfishta.',
    number: 'Nr.', group: 'Grupi', category: 'Kategoria', none: '— asnjë —', source: 'Burimi', filter: 'Filtro', exportable: 'Eksportohet',
    catLead: 'Kategoritë grupojnë kanalet (live) dhe titujt (filma, seriale). Emrat në anglisht dhe shqip.', nameEn: 'Emri (EN)', nameSq: 'Emri (SQ)', count: 'Elemente', order: 'Renditja',
    'cat.live': 'TV live', 'cat.movie': 'Filma', 'cat.series': 'Seriale',
    epgLead: 'Lidh çdo kanal me një id kanali nga XMLTV i importuar. Sugjerimet përdorin tvg-id të saktë ose emër unik; emrat e paqartë shfaqen, nuk zbatohen automatikisht.',
    epgId: 'Id e udhëzuesit', suggestion: 'Sugjerim', applySuggestions: 'Zbato të gjitha sugjerimet', ambiguous: 'E paqartë', missing: 'Mungon në udhëzues', unmapped: 'Vetëm të palidhurat', saved: 'U ruajt.',
    mediaLead: 'Tituj nga burime direkte, origjinat e të cilave i ke autorizuar. Vetëm filmat e burimeve të autorizuara dhe aktive hyjnë në seed-in që nënshkruhet.',
    addMedia: 'Shto titull', editMedia: 'Ndrysho titullin', title: 'Titulli', year: 'Viti', type: 'Lloji', description: 'Përshkrimi', genres: 'Zhanret (të ndara me presje)', poster: 'URL e posterit (https)',
    tmdb: 'Id TMDB', imdb: 'Id IMDb (tt…)', license: 'Licenca', recordId: 'Id e regjistrimit', mediaSources: 'URL-të e medias (një për rresht: URL [cilësia])', needDirect: 'Shto fillimisht një burim “Media direkte”.',
    setLead: 'Identiteti i katalogut për seed-in e eksportuar, vetë eksporti dhe fjalëkalimi yt.', addonId: 'Id e shtojcës', addonName: 'Emri i katalogut', version: 'Versioni',
    exportTitle: 'Eksporti', exportLead: 'Shkruan një seed për apps/tv/scripts/publish-addon.mjs dhe një listë kanalesh vetëm me metadata në dosjen tënde lokale. Nënshkrimi mbetet hapi yt, me çelësin tënd jashtë repozitorit.',
    exportNow: 'Eksporto tani', exported: 'Eksporti u shkrua', excluded: 'të lëna jashtë', signHint: 'Nënshkruaje vetë me:', folder: 'Dosja',
    changePass: 'Ndrysho fjalëkalimin', currentPass: 'Fjalëkalimi aktual', newPass: 'Fjalëkalimi i ri (min. 12 karaktere)', passChanged: 'Fjalëkalimi u ndryshua. Hyr përsëri.',
    auditLead: 'Regjistër vetëm-shtim, me zinxhir hash-esh. Detajet mbajnë vetëm id dhe numra.', when: 'Kur', action: 'Veprimi', target: 'Objekti', result: 'Rezultati', details: 'Detaje',
    chainOk: 'Zinxhiri i paprekur', chainBroken: 'Zinxhiri i prishur te hyrja', more: 'Ngarko më shumë', all: 'Të gjitha',
    'err.LOGIN_FAILED': 'Fjalëkalim i gabuar.', 'err.ROLE': 'Vetëm lexim: hyr si administrator për ta ndryshuar.', 'err.VIEWER_SAME_AS_ADMIN': 'Fjalëkalimi i shikuesit duhet të ndryshojë nga ai i administratorit.', revTitle: 'Rishikimet e katalogut', revLead: 'Çdo eksport ruan një kopje të katalogut. Rikthimi i njërës ndryshon vetëm katalogun këtu (burimet dhe të dhënat e llogarive mbeten); katalogu aktual ruhet më parë, që rikthimi të mund të zhbëhet. Për ta publikuar, eksporto sërish dhe nënshkruaj me një sekuencë më të lartë: TV-ja i refuzon më të vjetrat.', revNone: 'Ende s’ka rishikime. Eksporto një herë për të krijuar një.', revKind: 'Lloji', revExport: 'Eksport', revBefore: 'Para rikthimit', revRestore: 'Rikthe', revConfirm: 'Shtyp sërish për ta rikthyer', revRestored: 'Katalogu u rikthye. Eksporto sërish për ta publikuar.', 'err.REVISION_NOT_FOUND': 'Ky rishikim nuk ekziston më.', 'err.SNAPSHOT_INVALID': 'Ky rishikim është i dëmtuar dhe nuk u rikthye.', readOnly: 'Vetëm lexim: ke hyrë si shikues. Ndryshimet, importet dhe eksportet kërkojnë fjalëkalimin e administratorit.', actor: 'Kush', filterAction: 'Veprimi', allActions: 'Të gjitha veprimet', viewerTitle: 'Shikues vetëm për lexim', viewerLead: 'Fjalëkalim i dytë opsional për dikë që mund të shikojë por jo të ndryshojë. Vendosja ose heqja e tij nxjerr çdo shikues.', viewerNew: 'Fjalëkalimi i shikuesit', setViewer: 'Vendos fjalëkalimin e shikuesit', clearViewer: 'Hiq qasjen e shikuesit', viewerSaved: 'Fjalëkalimi i shikuesit u ruajt.', viewerCleared: 'Qasja e shikuesit u hoq.', 'err.RATE_LIMITED': 'Shumë përpjekje. Provo më vonë.', 'err.SETUP_REQUIRED': 'Ende s’ka fjalëkalim.',
    'err.CSRF': 'Tokeni i seancës ka skaduar. Rifresko faqen.', 'err.UNAUTHENTICATED': 'Seanca përfundoi. Hyr përsëri.',
    'err.SOURCE_NOT_AUTHORIZED': 'Shëno burimin si të autorizuar para se ta marrësh.', 'err.NOTHING_AUTHORIZED': 'S’ka çfarë të eksportohet: asnjë burim aktiv dhe i autorizuar nuk ka përmbajtje.',
    'err.EXPORT_SECRET_MATCH': 'Eksporti u ndal: një kredencial i ruajtur u shfaq në rezultat.', 'err.NETWORK': 'Menaxheri nuk arrihet.',
  },
};
let lang = 'en';
try { const l = localStorage.getItem('lori-mgr-lang'); if (l === 'sq' || l === 'en') lang = l; } catch {}
const t = k => I18N[lang][k] ?? I18N.en[k] ?? k;
const errText = code => I18N[lang][`err.${code}`] ?? I18N.en[`err.${code}`] ?? code;

let csrf = null, role = null;
const app = document.getElementById('app');

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const badge = (text, cls) => h('span', { class: `badge ${cls ?? ''}` }, text);
const msg = (text, cls = 'err') => h('div', { class: `msg ${cls}`, role: cls === 'err' ? 'alert' : 'status' }, text);

class ApiError extends Error { constructor(code, status, data) { super(code); this.code = code; this.status = status; this.data = data; } }
async function api(method, path, body) {
  let res;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : method !== 'GET' ? { 'content-type': 'application/json' } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}) }, body: body !== undefined ? JSON.stringify(body) : method !== 'GET' ? '{}' : undefined });
  } catch { throw new ApiError('NETWORK', 0); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== '/api/login') { csrf = null; renderLogin(errText('UNAUTHENTICATED')); throw new ApiError('UNAUTHENTICATED', 401); }
  if (!res.ok && !(res.status === 422 && data.report)) throw new ApiError(data.error ?? `HTTP_${res.status}`, res.status, data);
  return data;
}

// ---------- dialogs ----------
function dialog(title, body, { onSubmit, submitLabel = t('save'), danger = false } = {}) {
  return new Promise(resolve => {
    const err = h('div');
    const form = h('form', { class: 'form', method: 'dialog' }, h('h2', { id: 'dlg-title' }, title), err, body,
      h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => { d.close(); } }, t('cancel')),
        onSubmit ? h('button', { type: 'submit', class: danger ? 'danger' : 'primary' }, submitLabel) : null));
    const d = h('dialog', { 'aria-labelledby': 'dlg-title' }, form);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      err.replaceChildren();
      try { const r = await onSubmit(); d.close(); resolve(r ?? true); }
      catch (x) { if (x instanceof ApiError && x.status === 401) { d.close(); return; } err.replaceChildren(msg(errText(x.code ?? 'ERROR'))); }
    });
    d.addEventListener('close', () => { d.remove(); resolve(null); });
    document.body.append(d); d.showModal();
  });
}
const confirmDialog = text => dialog(t('confirm'), h('p', {}, text), { onSubmit: async () => true, submitLabel: t('delete'), danger: true });

// ---------- shell ----------
const ROUTES = [['dashboard', viewDashboard], ['sources', viewSources], ['channels', viewChannels], ['categories', viewCategories], ['epg', viewEpg], ['media', viewMedia], ['settings', viewSettings], ['audit', viewAudit]];
function langSwitch() {
  return h('div', { class: 'lang', role: 'group', 'aria-label': t('language') }, ['en', 'sq'].map(l => h('button', { type: 'button', class: 'small', 'aria-pressed': String(lang === l), onclick: () => { lang = l; try { localStorage.setItem('lori-mgr-lang', l); } catch {} document.documentElement.lang = l; csrf ? route() : renderLogin(); } }, l.toUpperCase())));
}
function shell(active) {
  document.getElementById('skip').textContent = t('skip');
  const main = h('main', { id: 'main', tabindex: '-1' });
  const nav = h('nav', { 'aria-label': t('manager') }, h('ul', { class: 'nav' }, ROUTES.map(([k]) => h('li', {}, h('a', { href: `#/${k}`, 'aria-current': k === active ? 'page' : null }, t(k))))));
  app.replaceChildren(h('aside', { class: 'side' }, h('div', { class: 'brand' }, 'LORI', h('b', {}, 'TV'), h('small', {}, t('manager'))), nav,
    h('div', { class: 'side-foot' }, langSwitch(), h('button', { type: 'button', onclick: async () => { try { await api('POST', '/api/logout'); } catch {} csrf = null; renderLogin(); } }, t('logout')))), main);
  return main;
}
function page(main, title, lead, ...content) {
  const h1 = h('h1', { tabindex: '-1' }, title);
  main.replaceChildren(...[h1, lead ? h('p', { class: 'lead' }, lead) : null, ...content].filter(Boolean));
  h1.focus();
}
async function route() {
  const key = (location.hash.replace(/^#\//, '') || 'dashboard').split('?')[0];
  const r = ROUTES.find(([k]) => k === key) ?? ROUTES[0];
  const main = shell(r[0]);
  main.append(h('p', { class: 'muted' }, t('loading')));
  try {
    await r[1](main);
    // Viewer: a visible read-only note; write controls are disabled (the server refuses them anyway: 403 ROLE).
    if (role === 'viewer') { main.prepend(msg(t('readOnly'), 'warn')); for (const el of main.querySelectorAll('form button, form input, form select, form textarea, button.primary, button.danger, button[data-write]')) el.disabled = true; }
  } catch (e) { if (!(e instanceof ApiError && e.status === 401)) main.replaceChildren(msg(errText(e.code ?? 'ERROR'))); }
}
window.addEventListener('hashchange', () => { if (csrf) route(); });

function renderLogin(note) {
  document.getElementById('skip').textContent = t('skip');
  const input = h('input', { type: 'password', id: 'pass', name: 'passphrase', autocomplete: 'current-password', required: true, maxlength: 256 });
  const err = h('div', {}, note ? msg(note, 'warn') : null);
  const form = h('form', { class: 'form panel' }, h('label', { for: 'pass' }, t('passphrase'), input), h('button', { type: 'submit', class: 'primary' }, t('signIn')));
  form.addEventListener('submit', async e => {
    e.preventDefault(); err.replaceChildren();
    try { const r = await api('POST', '/api/login', { passphrase: input.value }); csrf = r.csrf; role = r.role ?? 'admin'; input.value = ''; route(); }
    catch (x) { err.replaceChildren(msg(errText(x.code))); input.select(); }
  });
  app.replaceChildren(h('main', { id: 'main', class: 'login', tabindex: '-1' }, h('div', { class: 'brand' }, 'LORI', h('b', {}, 'TV'), h('small', {}, t('manager'))),
    h('h1', {}, t('loginTitle')), err, form, langSwitch()));
  api('GET', '/api/session').then(s => { if (s.setupRequired) err.replaceChildren(msg(t('setupRequired'), 'warn')); }).catch(() => {});
  input.focus();
}

// ---------- tables ----------
function table(headers, rows) {
  if (!rows.length) return h('p', { class: 'muted' }, t('empty'));
  return h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, headers.map(x => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c)))))));
}
const fmtTime = iso => iso ? new Date(iso).toLocaleString(lang === 'sq' ? 'sq-AL' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', hourCycle: 'h23' }) : '—';
const detailText = d => Object.entries(d ?? {}).map(([k, v]) => `${k}=${v}`).join(' ');

// ---------- dashboard ----------
async function viewDashboard(main) {
  const d = await api('GET', '/api/dashboard');
  const card = (n, l) => h('div', { class: 'card' }, h('div', { class: 'n' }, String(n)), h('div', { class: 'l' }, l));
  page(main, t('dashboard'), t('dashLead'),
    h('div', { class: 'cards' }, card(d.sources, t('nSources')), card(d.authorized, t('nAuthorized')), card(d.channels, t('nChannels')), card(d.mapped, t('nMapped')),
      card(d.guideChannels, t('nGuide')), card(d.media, t('nMedia')), card(d.categories, t('nCategories'))),
    d.failedImports.length ? h('section', {}, h('h2', {}, t('failedImports')), table([t('source'), t('reason')], d.failedImports.map(f => [f.name, h('span', { class: 'mono' }, f.code ?? '—')]))) : null,
    h('section', {}, h('h2', {}, t('recent')), table([t('when'), t('action'), t('result')], d.recent.map(e => [fmtTime(e.at), e.action, e.result]))));
}

// ---------- sources & imports ----------
function sourceForm(s) {
  const kind = h('select', { id: 'f-kind', disabled: !!s }, ['m3u-url', 'm3u-file', 'xmltv-url', 'xmltv-file', 'xtream', 'direct'].map(k => h('option', { value: k, selected: s?.kind === k }, t(`kind.${k}`))));
  const name = h('input', { id: 'f-name', required: true, maxlength: 80, value: s?.name ?? '' });
  const url = h('input', { id: 'f-url', type: 'url', maxlength: 2048, autocomplete: 'off', placeholder: s ? t('keepSecret') : 'https://' });
  const server = h('input', { id: 'f-server', type: 'url', maxlength: 512, autocomplete: 'off', placeholder: s ? t('keepSecret') : 'https://' });
  const user = h('input', { id: 'f-user', autocomplete: 'off', maxlength: 128, placeholder: s ? t('keepSecret') : '' });
  const pass = h('input', { id: 'f-pass', type: 'password', autocomplete: 'new-password', maxlength: 128, placeholder: s ? t('keepSecret') : '' });
  const priv = h('input', { id: 'f-priv', type: 'checkbox', checked: !!s?.allowPrivateHttp });
  const origins = h('textarea', { id: 'f-origins', rows: 3 }, (s?.origins ?? []).join('\n'));
  const auth = h('input', { id: 'f-auth', type: 'checkbox' });
  const note = h('textarea', { id: 'f-note', maxlength: 500, rows: 2 });
  const parts = {
    url: h('label', { for: 'f-url' }, t('url'), url),
    xtream: h('div', { class: 'form' }, h('label', { for: 'f-server' }, t('server'), server), h('div', { class: 'row2' }, h('label', { for: 'f-user' }, t('username'), user), h('label', { for: 'f-pass' }, t('password'), pass))),
    priv: h('label', { class: 'check', for: 'f-priv' }, priv, t('allowPrivate')),
    origins: h('label', { for: 'f-origins' }, t('origins'), origins),
    rights: s ? null : h('fieldset', { class: 'form panel' }, h('legend', {}, t('rights')), h('label', { class: 'check', for: 'f-auth' }, auth, t('authorizeBox')), h('label', { for: 'f-note' }, t('authNote'), note)),
  };
  const sync = () => { const k = kind.value; parts.url.hidden = !['m3u-url', 'xmltv-url'].includes(k); parts.xtream.hidden = k !== 'xtream'; parts.priv.hidden = !['m3u-url', 'xmltv-url', 'xtream', 'm3u-file'].includes(k); parts.origins.hidden = k !== 'direct'; };
  kind.addEventListener('change', sync); sync();
  const body = h('div', { class: 'form' }, h('label', { for: 'f-kind' }, t('kind'), kind), h('label', { for: 'f-name' }, t('name'), name), parts.url, parts.xtream, parts.priv, parts.origins, parts.rights);
  const values = () => {
    const k = kind.value, b = { name: name.value, allowPrivateHttp: priv.checked };
    if (!s) b.kind = k;
    if (['m3u-url', 'xmltv-url'].includes(k) && (url.value || !s)) b.url = url.value;
    if (k === 'xtream') { if (server.value || !s) b.server = server.value; if (user.value) b.username = user.value; if (pass.value) b.password = pass.value; }
    if (k === 'direct') b.origins = origins.value.split(/\s+/).filter(Boolean);
    if (!s && auth.checked) { b.authorized = true; b.authorizationNote = note.value; }
    return b;
  };
  return { body, values };
}

function reportView(r) {
  if (!r.ok) return msg(`${t('report')}: ${errText(r.code)}`);
  const dl = (pairs) => h('dl', {}, pairs.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, String(v))]));
  if (r.kind === 'guide') {
    return h('div', { class: 'report' }, dl([[t('rGuide'), r.guideChannels], [t('rProgrammes'), r.programmes], [t('rEmpty'), r.emptyChannels], [t('rRange'), r.range ? `${fmtTime(r.range.from)} – ${fmtTime(r.range.to)}` : '—'], [t('rTruncated'), r.truncated ? t('yes') : t('no')],
      [t('rQuarantine'), Object.entries(r.quarantineCounts).map(([k, v]) => `${k}: ${v}`).join(', ') || '0']]),
      h('h2', {}, t('rSample')), table(['id', t('name'), t('rProgrammes')], r.sample.map(c => [h('span', { class: 'mono' }, c.id), c.name, c.programmes])));
  }
  return h('div', { class: 'report' }, dl([[t('rChannels'), r.channels], [t('rGroups'), r.groups], [t('rTvg'), r.withTvgId], [t('rSkipped'), r.skippedTotal], [t('rTruncated'), r.truncated ? t('yes') : t('no')]]),
    r.skipped.length ? table([t('line'), t('reason')], r.skipped.map(x => [x.line, x.reason])) : null,
    h('h2', {}, t('rSample')), table([t('name'), t('group'), 'tvg-id'], r.sample.map(c => [c.name, c.group ?? '—', c.tvgId ?? '—'])));
}

async function runImport(s, main) {
  let body;
  if (s.kind.endsWith('-file')) {
    const file = await new Promise(resolve => { const i = h('input', { type: 'file', accept: s.kind.startsWith('m3u') ? '.m3u,.m3u8,.txt' : '.xml,.xmltv,.txt' }); i.addEventListener('change', () => resolve(i.files[0] ?? null)); i.click(); });
    if (!file) return;
    if (file.size > 16 * 1024 * 1024) { await dialog(t('report'), msg(t('fileTooLarge'))); return; }
    body = { text: await file.text() };
  }
  let r;
  try { r = await api('POST', `/api/sources/${s.id}/import`, body ?? {}); } catch (e) { if (e.status !== 401) await dialog(t('report'), msg(errText(e.code))); return; }
  if (!r.previewId) { await dialog(t('report'), reportView(r.report)); return viewSources(main); }
  const done = await dialog(`${t('report')} — ${s.name}`, reportView(r.report), { onSubmit: () => api('POST', `/api/imports/${r.previewId}/commit`), submitLabel: t('commit') });
  if (!done) api('DELETE', `/api/imports/${r.previewId}`).catch(() => {});
  await viewSources(main, done ? msg(t('committed'), 'ok') : null);
}

async function authDialog(s) {
  const auth = h('input', { id: 'a-auth', type: 'checkbox', checked: s.authorized });
  const note = h('textarea', { id: 'a-note', maxlength: 500, rows: 3 }, s.authorizationNote ?? '');
  return dialog(`${t('rights')} — ${s.name}`, h('div', { class: 'form' }, h('label', { class: 'check', for: 'a-auth' }, auth, t('authorizeBox')), h('label', { for: 'a-note' }, t('authNote'), note)),
    { onSubmit: () => api('POST', `/api/sources/${s.id}/authorization`, { authorized: auth.checked, note: note.value }) });
}

async function rulesDialog(s) {
  const r = s.rules ?? { strip: [], rename: [], groupMap: [], dropGroups: [] };
  const area = (id, value) => h('textarea', { id, rows: 4, maxlength: 8000 }, value);
  const strip = area('r-strip', r.strip.join('\n')), rename = area('r-rename', r.rename.map(p => `${p.from} => ${p.to}`).join('\n'));
  const group = area('r-group', r.groupMap.map(p => `${p.from} => ${p.to}`).join('\n')), drop = area('r-drop', r.dropGroups.join('\n'));
  const lines = el => el.value.split('\n').map(x => x.trim()).filter(Boolean);
  const pairs = el => lines(el).map(l => { const i = l.indexOf('=>'); return i < 0 ? { from: l, to: '' } : { from: l.slice(0, i).trim(), to: l.slice(i + 2).trim() }; });
  return dialog(`${t('rulesTitle')} — ${s.name}`, h('div', { class: 'form' }, h('p', { class: 'muted' }, t('rulesLead')),
    h('label', { for: 'r-strip' }, t('rulesStrip'), strip), h('label', { for: 'r-rename' }, t('rulesRename'), rename),
    h('label', { for: 'r-group' }, t('rulesGroup'), group), h('label', { for: 'r-drop' }, t('rulesDrop'), drop)),
    { onSubmit: () => api('PUT', `/api/sources/${s.id}`, { rules: { strip: lines(strip), rename: pairs(rename), groupMap: pairs(group), dropGroups: lines(drop) } }) });
}

async function viewSources(main, notice) {
  const { sources } = await api('GET', '/api/sources');
  const add = h('button', { type: 'button', class: 'primary', onclick: async () => { const f = sourceForm(null); if (await dialog(t('addSource'), f.body, { onSubmit: () => api('POST', '/api/sources', f.values()) })) viewSources(main); } }, t('addSource'));
  const rows = sources.map(s => [
    h('div', {}, h('strong', {}, s.name), h('div', { class: 'muted mono' }, s.display ?? '')),
    t(`kind.${s.kind}`),
    h('div', {}, s.exportable ? badge(t('authorized'), 'ok') : s.authorized ? badge(t('authorized'), 'warn') : badge(t('notAuthorized'), 'err'), ' ', s.enabled ? badge(t('enabled')) : badge(t('disabled'), 'warn'),
      s.authorizationNote ? h('div', { class: 'muted' }, s.authorizationNote) : null),
    s.lastImport ? h('div', {}, fmtTime(s.lastImport.at), ' ', s.lastImport.ok ? badge('OK', 'ok') : badge(s.lastImport.code ?? 'ERR', 'err')) : '—',
    h('div', { class: 'toolbar' },
      s.kind !== 'direct' ? h('button', { type: 'button', class: 'small', onclick: () => runImport(s, main) }, t('import')) : null,
      h('button', { type: 'button', class: 'small', onclick: async () => { if (await authDialog(s)) viewSources(main); } }, t('setAuth')),
      s.kind.startsWith('m3u') || s.kind === 'xtream' ? h('button', { type: 'button', class: 'small', onclick: async () => { if (await rulesDialog(s)) viewSources(main); } }, t('rulesBtn')) : null,
      h('button', { type: 'button', class: 'small', onclick: async () => { const f = sourceForm(s); let reset = false; if (await dialog(t('editSource'), f.body, { onSubmit: async () => { const r = await api('PUT', `/api/sources/${s.id}`, f.values()); reset = r.authReset; } })) viewSources(main, reset ? msg(t('authReset'), 'warn') : null); } }, t('edit')),
      h('button', { type: 'button', class: 'small', onclick: async () => { await api('POST', `/api/sources/${s.id}/enabled`, { enabled: !s.enabled }); viewSources(main); } }, s.enabled ? t('disable') : t('enable')),
      h('button', { type: 'button', class: 'small danger', onclick: async () => { if (await confirmDialog(t('confirmDeleteSource'))) { await api('DELETE', `/api/sources/${s.id}`); viewSources(main); } } }, t('delete'))),
  ]);
  page(main, t('sources'), t('srcLead'), notice ?? null, h('div', { class: 'toolbar' }, add), table([t('name'), t('kind'), t('rights'), t('lastImport'), t('actions')], rows));
}

// ---------- channels ----------
async function viewChannels(main) {
  const { channels, categories } = await api('GET', '/api/channels');
  const filter = h('input', { id: 'ch-filter', type: 'search', placeholder: t('filter') });
  const status = h('div', { role: 'status' });
  const body = h('div');
  const catName = c => lang === 'sq' ? c.names.sq : c.names.en;
  const render = () => {
    const q = filter.value.trim().toLowerCase();
    const list = channels.filter(c => !q || c.name.toLowerCase().includes(q) || (c.group ?? '').toLowerCase().includes(q)).slice(0, 500);
    body.replaceChildren(table([t('select'), t('number'), t('name'), t('group'), t('category'), t('source'), t('enabled'), t('exportable')], list.map(c => {
      const pick = h('input', { type: 'checkbox', checked: selected.has(c.id), 'aria-label': `${t('select')} ${c.name}` });
      pick.addEventListener('change', () => { pick.checked ? selected.add(c.id) : selected.delete(c.id); mergeBtn.disabled = selected.size < 2; });
      const save = async patch => { try { Object.assign(c, (await api('PUT', `/api/channels/${c.id}`, patch)).channel); status.replaceChildren(msg(t('saved'), 'ok')); } catch (e) { status.replaceChildren(msg(errText(e.code))); } };
      const num = h('input', { type: 'number', min: 1, max: 99999, value: c.number ?? '', 'aria-label': `${t('number')} ${c.name}`, class: 'small' });
      num.addEventListener('change', () => save({ number: num.value === '' ? null : Number(num.value) }));
      const cat = h('select', { 'aria-label': `${t('category')} ${c.name}` }, h('option', { value: '' }, t('none')), categories.map(k => h('option', { value: k.id, selected: k.id === c.categoryId }, catName(k))));
      cat.addEventListener('change', () => save({ categoryId: cat.value || null }));
      const en = h('input', { type: 'checkbox', checked: c.enabled, 'aria-label': `${t('enabled')} ${c.name}` });
      en.addEventListener('change', () => save({ enabled: en.checked }));
      return [pick, num, c.name, c.group ?? '—', cat, c.source ?? '—', en, c.exportable ? badge(t('yes'), 'ok') : badge(t('no'), 'warn')];
    })));
  };
  const selected = new Set();
  const groupsBox = h('div');
  const act = async (method, path, body) => { try { await api(method, path, body); status.replaceChildren(msg(t('saved'), 'ok')); selected.clear(); mergeBtn.disabled = true; render(); await renderGroups(); } catch (e) { status.replaceChildren(msg(errText(e.code))); } };
  const mergeBtn = h('button', { type: 'button', disabled: true, onclick: () => {
    const ids = channels.filter(c => selected.has(c.id)).sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9)).map(c => c.id);
    act('POST', '/api/channels/merge', { head: ids[0], members: ids.slice(1) });
  } }, t('mergeSel'));
  async function renderGroups() {
    const { groups } = await api('GET', '/api/channels/groups');
    const rows = groups.map(g => [
      g.members[0]?.name ?? g.head,
      h('div', {}, g.members.map(m => h('div', {}, m.name, ' ', h('span', { class: 'muted' }, m.source ?? ''), g.members.length > 1 ? h('button', { type: 'button', class: 'small', onclick: () => act('POST', '/api/channels/unmerge', { head: g.head, only: m.id }) }, t('splitOut')) : null))),
      g.manual ? badge(t('manualG'), 'ok') : g.members.length > 1 ? badge(t('auto'), 'warn') : badge(t('manualG'), 'ok'),
      g.members.length > 1
        ? h('div', {}, g.manual ? null : h('button', { type: 'button', class: 'small', onclick: () => act('POST', '/api/channels/merge', { head: g.head, members: g.members.map(m => m.id).filter(id => id !== g.head) }) }, t('keep')),
          h('button', { type: 'button', class: 'small', onclick: () => act('POST', '/api/channels/unmerge', { head: g.head }) }, t('split')))
        : h('button', { type: 'button', class: 'small', onclick: () => act('POST', `/api/channels/${g.head}/automerge`) }, t('reMerge')),
    ]);
    groupsBox.replaceChildren(h('h2', {}, t('groups')), h('p', { class: 'muted' }, t('groupsLead')), rows.length ? table([t('name'), t('groups'), '', ''], rows) : h('p', {}, t('noGroups')));
  }
  filter.addEventListener('input', render);
  page(main, t('channels'), t('chLead'), h('div', { class: 'toolbar' }, h('label', { for: 'ch-filter' }, t('filter'), filter), mergeBtn), status, body, groupsBox);
  render();
  await renderGroups();
}

// ---------- categories ----------
async function viewCategories(main) {
  const { categories } = await api('GET', '/api/categories');
  const form = c => {
    const kind = h('select', { id: 'c-kind', disabled: !!c }, ['live', 'movie', 'series'].map(k => h('option', { value: k, selected: c?.kind === k }, t(`cat.${k}`))));
    const en = h('input', { id: 'c-en', required: true, maxlength: 64, value: c?.names.en ?? '' });
    const sq = h('input', { id: 'c-sq', maxlength: 64, value: c?.names.sq ?? '' });
    const order = h('input', { id: 'c-order', type: 'number', min: 1, max: 9999, value: c?.order ?? '' });
    return { body: h('div', { class: 'form' }, h('label', { for: 'c-kind' }, t('kind'), kind), h('div', { class: 'row2' }, h('label', { for: 'c-en' }, t('nameEn'), en), h('label', { for: 'c-sq' }, t('nameSq'), sq)), h('label', { for: 'c-order' }, t('order'), order)),
      values: () => ({ ...(c ? {} : { kind: kind.value }), names: { en: en.value, sq: sq.value }, ...(order.value ? { order: Number(order.value) } : {}) }) };
  };
  const add = h('button', { type: 'button', class: 'primary', onclick: async () => { const f = form(null); if (await dialog(t('add'), f.body, { onSubmit: () => api('POST', '/api/categories', f.values()) })) viewCategories(main); } }, t('add'));
  const rows = [...categories].sort((a, b) => a.kind.localeCompare(b.kind) || a.order - b.order).map(c => [t(`cat.${c.kind}`), c.names.en, c.names.sq, c.order, c.count,
    h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'small', onclick: async () => { const f = form(c); if (await dialog(t('edit'), f.body, { onSubmit: () => api('PUT', `/api/categories/${c.id}`, f.values()) })) viewCategories(main); } }, t('edit')),
      h('button', { type: 'button', class: 'small danger', onclick: async () => { if (await confirmDialog(t('confirmDelete'))) { await api('DELETE', `/api/categories/${c.id}`); viewCategories(main); } } }, t('delete')))]);
  page(main, t('categories'), t('catLead'), h('div', { class: 'toolbar' }, add), table([t('kind'), t('nameEn'), t('nameSq'), t('order'), t('count'), t('actions')], rows));
}

// ---------- EPG mapping ----------
async function viewEpg(main) {
  const data = await api('GET', '/api/epg');
  const status = h('div', { role: 'status' });
  const onlyUnmapped = h('input', { id: 'epg-un', type: 'checkbox' });
  const list = h('datalist', { id: 'guide-ids' }, data.guideChannels.slice(0, 5000).map(g => h('option', { value: g.id }, `${g.name} (${g.source ?? ''})`)));
  const body = h('div');
  const map = async mappings => { try { await api('POST', '/api/epg/map', { mappings }); status.replaceChildren(msg(t('saved'), 'ok')); await viewEpg(main); } catch (e) { status.replaceChildren(msg(errText(e.code))); } };
  const suggestions = data.channels.filter(c => c.suggestion);
  const apply = h('button', { type: 'button', class: 'primary', disabled: !suggestions.length, onclick: () => map(suggestions.map(c => ({ channelId: c.id, epgId: c.suggestion }))) }, `${t('applySuggestions')} (${suggestions.length})`);
  const render = () => {
    const rows = data.channels.filter(c => !onlyUnmapped.checked || !c.epgId).slice(0, 500).map(c => {
      const input = h('input', { list: 'guide-ids', value: c.epgId ?? '', 'aria-label': `${t('epgId')} ${c.name}`, maxlength: 128 });
      input.addEventListener('change', () => map([{ channelId: c.id, epgId: input.value.trim() || null }]));
      return [c.name, c.source ?? '—', c.tvgId ?? '—', h('div', {}, input, c.epgMissing ? h('div', {}, badge(t('missing'), 'err')) : null),
        c.suggestion ? h('button', { type: 'button', class: 'small', onclick: () => map([{ channelId: c.id, epgId: c.suggestion }]) }, c.suggestion) : c.ambiguous.length ? h('div', {}, badge(t('ambiguous'), 'warn'), h('div', { class: 'muted mono' }, c.ambiguous.join(', '))) : '—'];
    });
    body.replaceChildren(table([t('name'), t('source'), 'tvg-id', t('epgId'), t('suggestion')], rows));
  };
  onlyUnmapped.addEventListener('change', render);
  page(main, t('epg'), t('epgLead'), list, h('div', { class: 'toolbar' }, apply, h('label', { class: 'check', for: 'epg-un' }, onlyUnmapped, t('unmapped'))), status, body);
  render();
}

// ---------- movies & series ----------
async function viewMedia(main) {
  const { media, sources, categories } = await api('GET', '/api/media');
  const form = m => {
    const src = h('select', { id: 'm-src' }, sources.map(s => h('option', { value: s.id, selected: m?.sourceId === s.id }, s.name)));
    const type = h('select', { id: 'm-type' }, ['movie', 'series'].map(k => h('option', { value: k, selected: m?.type === k }, t(`cat.${k}`))));
    const f = (id, label, attrs = {}) => { const i = h('input', { id, ...attrs }); return [h('label', { for: id }, label, i), i]; };
    const [lTitle, title] = f('m-title', t('title'), { required: true, maxlength: 200, value: m?.title ?? '' });
    const [lRec, rec] = f('m-rec', t('recordId'), { required: true, maxlength: 81, pattern: '[A-Za-z0-9][A-Za-z0-9._~\\-]{0,80}', value: m?.providerRecordId ?? '' });
    const [lYear, year] = f('m-year', t('year'), { type: 'number', min: 1888, max: 2100, value: m?.year ?? '' });
    const [lGen, genres] = f('m-gen', t('genres'), { maxlength: 400, value: (m?.genres ?? []).join(', ') });
    const [lPoster, poster] = f('m-poster', t('poster'), { type: 'url', maxlength: 2048, value: m?.poster ?? '' });
    const [lTmdb, tmdb] = f('m-tmdb', t('tmdb'), { type: 'number', min: 1, value: m?.tmdb ?? '' });
    const [lImdb, imdb] = f('m-imdb', t('imdb'), { maxlength: 12, value: m?.imdb ?? '' });
    const [lLic, lic] = f('m-lic', t('license'), { maxlength: 200, value: m?.license ?? '' });
    const desc = h('textarea', { id: 'm-desc', maxlength: 2000 }, m?.description ?? '');
    const urls = h('textarea', { id: 'm-urls', rows: 3 }, (m?.sources ?? []).map(s => `${s.url}${s.quality ? ' ' + s.quality : ''}`).join('\n'));
    const cats = h('select', { id: 'm-cats', multiple: true, size: 4 }, categories.map(c => h('option', { value: c.id, selected: m?.categoryIds?.includes(c.id) }, `${t(`cat.${c.kind}`)}: ${lang === 'sq' ? c.names.sq : c.names.en}`)));
    return { body: h('div', { class: 'form' }, h('div', { class: 'row2' }, h('label', { for: 'm-src' }, t('source'), src), h('label', { for: 'm-type' }, t('type'), type)), lTitle, h('div', { class: 'row2' }, lRec, lYear),
      h('label', { for: 'm-desc' }, t('description'), desc), lGen, h('label', { for: 'm-cats' }, t('categories'), cats), lPoster, h('div', { class: 'row2' }, lTmdb, lImdb), lLic, h('label', { for: 'm-urls' }, t('mediaSources'), urls)),
      values: () => ({ sourceId: src.value, type: type.value, title: title.value, providerRecordId: rec.value, year: year.value ? Number(year.value) : null, description: desc.value,
        genres: genres.value.split(',').map(x => x.trim()).filter(Boolean), poster: poster.value || null, tmdb: tmdb.value ? Number(tmdb.value) : null, imdb: imdb.value || null, license: lic.value,
        categoryIds: [...cats.selectedOptions].map(o => o.value),
        sources: urls.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [url, quality] = l.split(/\s+/); return { url, quality: quality ?? null }; }) }) };
  };
  const add = h('button', { type: 'button', class: 'primary', disabled: !sources.length, onclick: async () => { const f = form(null); if (await dialog(t('addMedia'), f.body, { onSubmit: () => api('POST', '/api/media', f.values()) })) viewMedia(main); } }, t('addMedia'));
  const rows = media.map(m => [h('strong', {}, m.title), t(`cat.${m.type}`), m.year ?? '—', m.source ?? '—', String(m.sources.length), m.poster ? badge('poster', 'ok') : badge('no poster', 'warn'), m.exportable && m.type === 'movie' ? badge(t('yes'), 'ok') : badge(t('no'), 'warn'),
    h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'small', onclick: async () => { const f = form(m); if (await dialog(t('editMedia'), f.body, { onSubmit: () => api('PUT', `/api/media/${m.id}`, f.values()) })) viewMedia(main); } }, t('edit')),
      h('button', { type: 'button', class: 'small danger', onclick: async () => { if (await confirmDialog(t('confirmDelete'))) { await api('DELETE', `/api/media/${m.id}`); viewMedia(main); } } }, t('delete')))]);
  page(main, t('media'), t('mediaLead'), sources.length ? null : msg(t('needDirect'), 'warn'), h('div', { class: 'toolbar' }, add), table([t('title'), t('type'), t('year'), t('source'), 'URLs', 'Art', t('exportable'), t('actions')], rows));
}

// ---------- settings & export ----------
async function viewSettings(main) {
  const { settings } = await api('GET', '/api/settings');
  const status = h('div', { role: 'status' });
  const inp = (id, v, attrs = {}) => h('input', { id, value: v, ...attrs });
  const id = inp('s-id', settings.addonId, { maxlength: 64 }), name = inp('s-name', settings.name, { maxlength: 80 }), ver = inp('s-ver', settings.version, { maxlength: 20 });
  const desc = h('textarea', { id: 's-desc', maxlength: 300 }, settings.description);
  const sForm = h('form', { class: 'form panel' }, h('div', { class: 'row2' }, h('label', { for: 's-id' }, t('addonId'), id), h('label', { for: 's-ver' }, t('version'), ver)), h('label', { for: 's-name' }, t('addonName'), name), h('label', { for: 's-desc' }, t('description'), desc), h('div', {}, h('button', { type: 'submit', class: 'primary' }, t('save'))));
  sForm.addEventListener('submit', async e => { e.preventDefault(); try { await api('PUT', '/api/settings', { addonId: id.value, name: name.value, version: ver.value, description: desc.value }); status.replaceChildren(msg(t('saved'), 'ok')); } catch (x) { status.replaceChildren(msg(errText(x.code))); } });
  const out = h('div', { role: 'status' });
  const exp = h('button', { type: 'button', class: 'primary', onclick: async () => {
    out.replaceChildren(h('p', { class: 'muted' }, t('loading')));
    try { const r = await api('POST', '/api/export'); out.replaceChildren(msg(`${t('exported')}: ${t('nMedia')} ${r.report.media} · ${t('nChannels')} ${r.report.channels} · ${t('excluded')} ${r.report.excluded}`, 'ok'), h('p', {}, t('folder'), ': ', h('span', { class: 'mono' }, r.dir)), ...(r.signCommand ? [h('p', {}, t('signHint')), h('div', { class: 'mono panel' }, r.signCommand)] : [])); }
    catch (x) { out.replaceChildren(msg(errText(x.code))); }
  } }, t('exportNow'));
  const cur = h('input', { id: 'p-cur', type: 'password', autocomplete: 'current-password' }), next = h('input', { id: 'p-new', type: 'password', autocomplete: 'new-password', minlength: 12, maxlength: 256 });
  const pStatus = h('div', { role: 'status' });
  const pForm = h('form', { class: 'form panel' }, h('label', { for: 'p-cur' }, t('currentPass'), cur), h('label', { for: 'p-new' }, t('newPass'), next), h('div', {}, h('button', { type: 'submit' }, t('changePass'))));
  pForm.addEventListener('submit', async e => { e.preventDefault(); try { await api('POST', '/api/passphrase', { current: cur.value, next: next.value }); csrf = null; renderLogin(t('passChanged')); } catch (x) { pStatus.replaceChildren(msg(errText(x.code))); } });
  const vCur = h('input', { id: 'v-cur', type: 'password', autocomplete: 'current-password' }), vNew = h('input', { id: 'v-new', type: 'password', autocomplete: 'new-password', minlength: 12, maxlength: 256 });
  const vStatus = h('div', { role: 'status' });
  const vForm = h('form', { class: 'form panel' }, h('label', { for: 'v-cur' }, t('currentPass'), vCur), h('label', { for: 'v-new' }, t('viewerNew'), vNew),
    h('div', { class: 'toolbar' }, h('button', { type: 'submit' }, t('setViewer')), h('button', { type: 'button', 'data-write': '1', onclick: async () => { try { await api('POST', '/api/viewer', { current: vCur.value, clear: true }); vCur.value = ''; vStatus.replaceChildren(msg(t('viewerCleared'), 'ok')); } catch (x) { vStatus.replaceChildren(msg(errText(x.code))); } } }, t('clearViewer'))));
  vForm.addEventListener('submit', async e => { e.preventDefault(); try { await api('POST', '/api/viewer', { current: vCur.value, next: vNew.value }); vCur.value = ''; vNew.value = ''; vStatus.replaceChildren(msg(t('viewerSaved'), 'ok')); } catch (x) { vStatus.replaceChildren(msg(errText(x.code))); } });
  const revStatus = h('div', { role: 'status' }), revBody = h('div');
  const loadRevs = async () => {
    const list = (await api('GET', '/api/revisions')).revisions;
    if (!list.length) { revBody.replaceChildren(h('p', { class: 'muted' }, t('revNone'))); return; }
    revBody.replaceChildren(table([t('when'), t('revKind'), t('nMedia'), t('nChannels'), ''], list.map(r => {
      let armed = false;
      const b = h('button', { type: 'button', class: 'small', 'data-write': '1', disabled: !r.snapshot || role === 'viewer' }, t('revRestore'));
      b.addEventListener('click', async () => {
        if (!armed) { armed = true; b.textContent = t('revConfirm'); return; }
        try { await api('POST', `/api/revisions/${r.id}/restore`); revStatus.replaceChildren(msg(t('revRestored'), 'ok')); await loadRevs(); } catch (x) { revStatus.replaceChildren(msg(errText(x.code))); }
      });
      return [h('span', { class: 'mono' }, `${r.id.slice(0, 10)} ${r.id.slice(11, 19).split('-').join(':')}`), r.kind === 'export' ? t('revExport') : t('revBefore'), r.report ? String(r.report.media) : '—', r.report ? String(r.report.channels) : '—', b];
    })));
  };
  page(main, t('settings'), t('setLead'), status, sForm, h('h2', {}, t('exportTitle')), h('p', { class: 'lead' }, t('exportLead')), h('div', { class: 'toolbar' }, exp), out, h('h2', {}, t('changePass')), pStatus, pForm, h('h2', {}, t('revTitle')), h('p', { class: 'lead' }, t('revLead')), revStatus, revBody, h('h2', {}, t('viewerTitle')), h('p', { class: 'lead' }, t('viewerLead')), vStatus, vForm);
  await loadRevs();
}

// ---------- audit ----------
async function viewAudit(main) {
  let offset = 0, action = ''; const rows = [];
  const filter = h('select', { id: 'audit-action', 'aria-label': t('filterAction') }, h('option', { value: '' }, t('allActions')), ...['LOGIN', 'ROLE_DENIED', 'CSRF_REJECTED', 'SOURCE_CREATE', 'SOURCE_AUTHORIZE', 'IMPORT_COMMIT', 'CHANNEL_UPDATE', 'CHANNEL_MERGE', 'EPG_MAP', 'MEDIA_UPDATE', 'SETTINGS_UPDATE', 'EXPORT', 'PASSPHRASE_CHANGE', 'VIEWER_PASSPHRASE'].map(a => h('option', { value: a }, a)));
  filter.addEventListener('change', () => { action = filter.value; offset = 0; rows.length = 0; void load(); });
  const body = h('div'), chain = h('p');
  const more = h('button', { type: 'button' }, t('more'));
  const load = async () => {
    const r = await api('GET', `/api/audit?limit=100&offset=${offset}${action ? `&action=${action}` : ''}`);
    chain.replaceChildren(r.chain.ok ? badge(`${t('chainOk')} (${r.chain.count})`, 'ok') : badge(`${t('chainBroken')} ${r.chain.brokenAt}`, 'err'));
    rows.push(...r.entries.map(e => [fmtTime(e.at), e.actor ?? '—', e.action, h('span', { class: 'mono' }, e.target ?? '—'), e.result, h('span', { class: 'mono' }, detailText(e.details))]));
    offset += r.entries.length; more.hidden = offset >= r.total;
    body.replaceChildren(table([t('when'), t('actor'), t('action'), t('target'), t('result'), t('details')], rows));
  };
  more.addEventListener('click', load);
  page(main, t('audit'), t('auditLead'), chain, h('label', { for: 'audit-action' }, t('filterAction'), ' ', filter), body, more);
  await load();
}

// ---------- boot ----------
document.documentElement.lang = lang;
api('GET', '/api/session').then(s => { if (s.authenticated) { csrf = s.csrf; role = s.role ?? 'admin'; route(); } else renderLogin(); }).catch(() => renderLogin(errText('NETWORK')));
})();
