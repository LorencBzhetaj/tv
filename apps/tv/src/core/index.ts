// Test and integration entry for the Final-Spec-03 modules. Not imported by main.ts, so the
// accepted production bundle is unchanged (DEC-24 keeps production network and media locked).
export * from '../identity/work-key';
export * from '../content/v2';
export * from '../catalog/projection-cache';
export * from '../storage/kv';
export * from '../storage/stores';
export * from '../storage/credentials';
export * from '../progress/policy';
export * from '../providers/contracts';
export * from '../addons/stream-filter';
export * from '../addons/stremio-client';
export * from '../addons/epg';
export * from '../resolver/gate';
export * from '../resolver/ranking';
export * from '../resolver/resolver';
export * from '../catalog/unified';
export * from '../search/index';
export * from '../publisher/static-addon';
export * from '../home/launcher';
