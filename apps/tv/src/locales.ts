const en = {
  appTitle: 'LORI TV', home: 'Home', live: 'Live TV', guide: 'TV Guide', sports: 'Sports',
  movies: 'Movies', series: 'Series', search: 'Search', favorites: 'Favorites',
  watchlist: 'Watchlist', profiles: 'Profiles', settings: 'Settings', menu: 'Menu', closeMenu: 'Close menu',
  navigation: 'Main navigation', later: 'Available in a later milestone',
  settingsTitle: 'Display & language', settingsCopy: 'Make LORI TV feel at home.',
  viewMode: 'View mode', viewCopy: 'Choose an open canvas or keep navigation in view.',
  full: 'Full View', standard: 'Standard View', language: 'Language', languageCopy: 'Change the interface language.', english: 'English', albanian: 'Shqip',
  quality: 'Video quality', qualityCopy: 'Highest quality to choose when a title has several sources.', qualityAuto: 'Automatic', quality1080: 'Up to 1080p', quality720: 'Up to 720p (saves data)',
  buildProduction: 'LORI TV · Network locked · No playback in this build', buildDev: 'LORI TV Dev · Test content only',
  pcHelp: 'PC preview: Tab / arrows · Enter · Esc goes back · F changes view',
  storageError: 'Preferences could not be saved. Changes apply for this session.', ready: 'Local production boot ready.',
  sessionOnly: 'Progress and lists are kept for this session only.',
  cancel: 'Cancel', exitTitle: 'Close LORI TV?', exitCopy: 'Choose Cancel to keep using LORI TV.', exitApp: 'Exit application', exitUnavailable: 'Application exit is unavailable. Cancel to continue.',
  continue: 'Continue Watching', elsewhere: 'On other apps', playable: 'Watch now', handoff: 'On other apps', unavailable: 'Not available',
  people: 'People', addWatchlist: 'Add to Watchlist', removeWatchlist: 'Remove from Watchlist', sources: 'Sources', close: 'Close',
  noResults: 'No results', clear: 'Clear', editSearch: 'Edit search', recent: 'Recent searches', clearRecent: 'Clear recent searches',
  emptyWatchlist: 'Your Watchlist is empty.', emptyLibrary: 'No playable titles yet. Reviewed content appears here once it is approved.',
  noArtwork: 'No artwork', cast: 'Cast', episodes: 'Episodes', lori: 'LORI', mine: 'My source', lastFailure: 'last failure: {0}',
  handoffLater: '{0} opens from LORI in a later milestone.', handoffOpening: 'Opening {0}…', handoffNotInstalled: '{0} is not installed on this TV. Install it from the Samsung Apps store.', handoffFromHome: 'LORI cannot open {0} directly here. Open {0} from your TV’s Home screen.',
  player: 'Player', play: 'Play', pause: 'Pause', back10: '−10 s', forward10: '+10 s', audio: 'Audio', subtitles: 'Subtitles', off: 'Off', closePlayer: 'Close player', sleep: 'Sleep', sleepLeft: 'Sleep: {0} min', sleepStopped: 'Sleep timer stopped playback.',
  manageSources: 'Manage sources', srcNetworkNote: 'Network access is closed in this build. Sources are saved on this TV but not fetched or played until network access is approved.',
  srcSessionCredentials: 'Account details are kept only until LORI TV closes (secure storage is not enabled in this build).', srcBuiltIn: 'built in', srcSynthetic: 'synthetic test channels',
  srcNone: 'You have not added any sources.', srcWaitingNetwork: 'Waiting for network approval', srcDisabled: 'Off', srcCredentialMissing: 'Account details missing: add it again', srcReady: 'Ready',
  srcRemove: 'Remove', srcConfirmRemove: 'Press again to remove', srcRemoved: 'Source removed.', srcAdd: 'Save source', srcSaved: 'Source saved.',
  srcAddM3u: 'Add M3U playlist', srcAddXtream: 'Add Xtream account', srcName: 'Name', srcPlaylistUrl: 'Playlist address (https)', srcServer: 'Server address (https)', srcUsername: 'Username', srcPassword: 'Password',
  srcErrName: 'Enter a name.', srcErrUrl: 'That address is not valid.', srcErrSecure: 'Use a secure https address.', srcErrUserinfo: 'Do not put a username or password in the address.', srcErrServer: 'Enter only the server address, without a path.',
  srcErrCharset: 'Username and password may use letters, digits and . _ ~ - only.', srcErrLimit: 'You have reached the limit of 20 sources.', srcErrDuplicate: 'This source is already added.',
  chUp: 'Ch +', chDown: 'Ch −', zapTo: 'Channel {0}…', healthConnecting: 'Connecting…', healthBuffering: 'Buffering…', channelUnavailable: 'This channel is not available.',
  nowLabel: 'Now', nextLabel: 'Next', noGuide: 'No guide information', noChannels: 'No channels yet. Add a source in Settings.', startsAt: 'Starts at {0}: {1}',
  liveSynthetic: 'Synthetic test channels from packaged clips. Not TV broadcasts.',
  preparing: 'Preparing…', trying: 'Trying source {0} of {1}…', recovering: 'Reconnecting…', stopping: 'Stopping playback…', ended: 'Finished.',
  playerStuck: 'The player did not stop yet. Press Back again in a moment.',
  noSource: 'No playable source is available for this title.', allFailed: 'No source could be played. Try again later.', offline: 'The network is unavailable.',
  playbackFailed: 'Playback stopped: {0}', noTracks: 'none',
} as const;
export type Locale = 'en' | 'sq';
export type MessageKey = keyof typeof en;
const sq: Record<MessageKey, string> = {
  appTitle: 'LORI TV', home: 'Kryefaqja', live: 'TV drejtpërdrejt', guide: 'Guida TV', sports: 'Sporte', movies: 'Filma', series: 'Seriale', search: 'Kërko', favorites: 'Të preferuarat',
  watchlist: 'Lista për shikim', profiles: 'Profilet', settings: 'Cilësimet', menu: 'Menuja', closeMenu: 'Mbyll menunë',
  navigation: 'Navigimi kryesor', later: 'Ofrohet në një etapë të mëvonshme',
  settingsTitle: 'Pamja dhe gjuha', settingsCopy: 'Përshtate LORI TV sipas dëshirës.',
  viewMode: 'Mënyra e pamjes', viewCopy: 'Zgjidh hapësirë të plotë ose mbaje navigimin të dukshëm.',
  full: 'Pamje e plotë', standard: 'Pamje standarde', language: 'Gjuha', languageCopy: 'Ndrysho gjuhën e ndërfaqes.', english: 'English', albanian: 'Shqip',
  quality: 'Cilësia e videos', qualityCopy: 'Cilësia më e lartë që zgjidhet kur një titull ka disa burime.', qualityAuto: 'Automatike', quality1080: 'Deri në 1080p', quality720: 'Deri në 720p (kursen të dhëna)',
  buildProduction: 'LORI TV · Rrjeti i bllokuar · Pa riprodhim në këtë version', buildDev: 'LORI TV Dev · Vetëm përmbajtje prove',
  pcHelp: 'Provë në PC: Tab / shigjetat · Enter · Esc kthehet · F ndryshon pamjen',
  storageError: 'Cilësimet nuk u ruajtën. Ndryshimet vlejnë vetëm për këtë sesion.', ready: 'Aplikacioni lokal është gati.',
  sessionOnly: 'Progresi dhe listat ruhen vetëm për këtë sesion.',
  cancel: 'Anulo', exitTitle: 'Ta mbyll LORI TV?', exitCopy: 'Anulo për të vazhduar përdorimin e ndërfaqes.', exitApp: 'Mbyll aplikacionin', exitUnavailable: 'Mbyllja e aplikacionit nuk është e disponueshme. Anulo për të vazhduar.',
  continue: 'Vazhdo shikimin', elsewhere: 'Në aplikacione të tjera', playable: 'Shiko tani', handoff: 'Në aplikacione të tjera', unavailable: 'Jo në dispozicion',
  people: 'Njerëz', addWatchlist: 'Shto në listë', removeWatchlist: 'Hiq nga lista', sources: 'Burimet', close: 'Mbyll',
  noResults: 'Asnjë rezultat', clear: 'Pastro', editSearch: 'Ndrysho kërkimin', recent: 'Kërkimet e fundit', clearRecent: 'Pastro kërkimet',
  emptyWatchlist: 'Lista jote është bosh.', emptyLibrary: 'Ende nuk ka tituj për t’u luajtur. Përmbajtja e shqyrtuar shfaqet këtu pasi miratohet.',
  noArtwork: 'Pa imazh', cast: 'Aktorët', episodes: 'Episodet', lori: 'LORI', mine: 'Burimi im', lastFailure: 'dështimi i fundit: {0}',
  handoffLater: '{0} hapet nga LORI në një etapë të mëvonshme.', handoffOpening: 'Po hapet {0}…', handoffNotInstalled: '{0} nuk është i instaluar në këtë TV. Instalojeni nga dyqani Samsung Apps.', handoffFromHome: 'LORI nuk mund ta hapë {0} drejtpërdrejt këtu. Hapeni {0} nga ekrani kryesor i TV-së.',
  player: 'Luajtësi', play: 'Luaj', pause: 'Pauzë', back10: '−10 s', forward10: '+10 s', audio: 'Audio', subtitles: 'Titrat', off: 'Joaktive', closePlayer: 'Mbyll luajtësin', sleep: 'Fikje', sleepLeft: 'Fikje: {0} min', sleepStopped: 'Kohëmatësi ndaloi luajtjen.',
  manageSources: 'Menaxho burimet', srcNetworkNote: 'Qasja në rrjet është e mbyllur në këtë version. Burimet ruhen në këtë TV, por nuk shkarkohen ose luhen derisa të miratohet qasja në rrjet.',
  srcSessionCredentials: 'Të dhënat e llogarisë mbahen vetëm derisa të mbyllet LORI TV (ruajtja e sigurt nuk është aktive në këtë version).', srcBuiltIn: 'i integruar', srcSynthetic: 'kanale testi sintetike',
  srcNone: 'Nuk keni shtuar asnjë burim.', srcWaitingNetwork: 'Në pritje të miratimit të rrjetit', srcDisabled: 'Joaktiv', srcCredentialMissing: 'Mungojnë të dhënat e llogarisë: shtojeni përsëri', srcReady: 'Gati',
  srcRemove: 'Hiq', srcConfirmRemove: 'Shtypni përsëri për ta hequr', srcRemoved: 'Burimi u hoq.', srcAdd: 'Ruaj burimin', srcSaved: 'Burimi u ruajt.',
  srcAddM3u: 'Shto listë M3U', srcAddXtream: 'Shto llogari Xtream', srcName: 'Emri', srcPlaylistUrl: 'Adresa e listës (https)', srcServer: 'Adresa e serverit (https)', srcUsername: 'Përdoruesi', srcPassword: 'Fjalëkalimi',
  srcErrName: 'Shkruani një emër.', srcErrUrl: 'Kjo adresë nuk është e vlefshme.', srcErrSecure: 'Përdorni një adresë të sigurt https.', srcErrUserinfo: 'Mos vendosni përdorues ose fjalëkalim në adresë.', srcErrServer: 'Shkruani vetëm adresën e serverit, pa shteg.',
  srcErrCharset: 'Përdoruesi dhe fjalëkalimi mund të kenë vetëm shkronja, shifra dhe . _ ~ -.', srcErrLimit: 'Keni arritur kufirin prej 20 burimesh.', srcErrDuplicate: 'Ky burim është shtuar tashmë.',
  chUp: 'Kan +', chDown: 'Kan −', zapTo: 'Kanali {0}…', healthConnecting: 'Po lidhet…', healthBuffering: 'Po ngarkohet…', channelUnavailable: 'Ky kanal nuk është i disponueshëm.',
  nowLabel: 'Tani', nextLabel: 'Më pas', noGuide: 'Pa informacion programi', noChannels: 'Ende pa kanale. Shtoni një burim te Cilësimet.', startsAt: 'Fillon në {0}: {1}',
  liveSynthetic: 'Kanale testi sintetike nga klipet e paketuara. Jo transmetime TV.',
  preparing: 'Po përgatitet…', trying: 'Po provohet burimi {0} nga {1}…', recovering: 'Po rilidhet…', stopping: 'Po ndalet riprodhimi…', ended: 'Përfundoi.',
  playerStuck: 'Luajtësi nuk u ndal ende. Shtyp Kthehu përsëri pas pak.',
  noSource: 'Nuk ka burim të luajtshëm për këtë titull.', allFailed: 'Asnjë burim nuk u luajt. Provo më vonë.', offline: 'Rrjeti nuk është i disponueshëm.',
  playbackFailed: 'Riprodhimi u ndal: {0}', noTracks: 'asnjë',
};
export const resources: Record<Locale, Readonly<Record<MessageKey, string>>> = { en, sq };
export function translate(locale: Locale, key: string): string {
  if (!Object.hasOwn(en, key)) return `[${key}]`;
  const known = key as MessageKey;
  return resources[locale][known] || en[known];
}
/** Positional placeholders {0}, {1}…; arguments are plain text (never markup). */
export function format(locale: Locale, key: MessageKey, ...args: Array<string | number>): string {
  return translate(locale, key).replace(/\{(\d)\}/g, (_, i: string) => String(args[Number(i)] ?? ''));
}
