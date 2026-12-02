// Browser entry for the B5 core UI preview (fixture data). Built by scripts/build-core-preview.mjs only.
import { mountCorePreview } from './ui/preview-app';
import { IndexedDbStore, MemoryStore } from './storage/kv';

const host = document.getElementById('app');
if (!host) throw new Error('Missing #app');
let kv;
try { kv = typeof indexedDB === 'undefined' ? new MemoryStore() : new IndexedDbStore(indexedDB, 'lori-core-preview'); } catch { kv = new MemoryStore(); }
mountCorePreview(host, kv);
