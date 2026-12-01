// Maps Stremio-protocol guide data (`tv` type, `date` guide catalog, programmes in `videos` with
// startTime/endTime) to a validated programme list. Invalid or out-of-window entries are
// quarantined, never guessed.
import type { MetaDetail } from './stremio-client';
import type { WorkKey } from '../identity/work-key';

export interface GuideProgramme { channelWorkKey: WorkKey; id: string; title: string; startUTC: string; endUTC: string }
export function guideProgrammes(channels: MetaDetail[], channelKey: (metaId: string) => WorkKey | null, now: string, windowMs = 172800000) {
  const accepted: GuideProgramme[] = [];
  const quarantined: Array<{ id: string; reason: string }> = [];
  const t0 = Date.parse(now);
  for (const channel of channels) {
    const key = channelKey(channel.id);
    if (!key) { quarantined.push({ id: channel.id, reason: 'UNMAPPED_CHANNEL' }); continue; }
    for (const v of channel.videos) {
      if (!v.startTime || !v.endTime) continue;
      const start = Date.parse(v.startTime), end = Date.parse(v.endTime);
      if (!(end > start)) { quarantined.push({ id: v.id, reason: 'END_NOT_AFTER_START' }); continue; }
      if (end - start > 86400000) { quarantined.push({ id: v.id, reason: 'DURATION' }); continue; }
      if (end <= t0 || start >= t0 + windowMs) continue;
      accepted.push({ channelWorkKey: key, id: v.id, title: v.title || channel.name, startUTC: v.startTime, endUTC: v.endTime });
    }
  }
  accepted.sort((a, b) => a.channelWorkKey.localeCompare(b.channelWorkKey, 'en') || a.startUTC.localeCompare(b.startUTC));
  return { accepted, quarantined };
}
