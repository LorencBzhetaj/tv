// Production identity entry. DEC-24 keeps this build network-locked (connect-src/media-src 'none', no
// privileges), so it ships no player and no catalog: the test-signed development catalog is rejected
// by production trust, and no production catalog verifier exists until DEC-10. Lists are session-only
// until IndexedDB passes S1-1..S1-4 on the TV.
import { mountFrame } from './frame';
import type { PreferenceStorage } from './preferences';
import { createCatalogService } from './app/catalog-service';
import { MemoryStore } from './storage/kv';
import { createStores } from './storage/stores';
import { createHandoff, tizenAppCatalog } from './home/handoff';
import { createRecentSearches } from './search/index';
const bootStatus = document.getElementById('boot-status');
if (!bootStatus) {
  throw new Error('Required boot status element is missing.');
}
const host = document.getElementById('app');
if (!host) throw new Error('Required application host is missing.');
let storage: PreferenceStorage | undefined;
try { storage = window.localStorage; } catch { /* Session-only preferences remain usable. */ }
const kv = new MemoryStore();
mountFrame(host, { build: 'production', handoff: createHandoff(tizenAppCatalog(window as never)), catalog: createCatalogService([]), stores: createStores(kv), recent: createRecentSearches(kv), persistent: false, mediaApproved: new Set<string>(),
  profileId: () => 'default', now: () => new Date().toISOString() }, { storage });
bootStatus.dataset.state = 'ready';
