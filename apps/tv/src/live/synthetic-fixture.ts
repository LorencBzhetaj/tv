// Synthetic Live TV fixture (dev identity only; M4 until a legal live source is decided, DEC-30).
// Not TV channels: two "channels" loop the packaged CC0 test clips and one points at a deliberately
// unapproved origin to exercise the media gate ("Not available", skipped by zapping). The guide is a
// generated XMLTV document that goes through the real bounded parser, aligned to half hours so the
// Guide grid has a past, current and future programme. Nothing here touches the network.
import { parseXmltv, type GuideResult } from './xmltv';
import type { LiveChannelInput } from './live-service';

const pad = (n: number) => String(n).padStart(2, '0');
const xmltvTime = (ms: number) => { const d = new Date(ms); return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00 +0000`; };

export function syntheticLive(o: { clipUrl: string; tracksUrl: string; nowMs: number }): { channels: LiveChannelInput[]; guide: GuideResult | null } {
  const channels: LiveChannelInput[] = [
    { id: 'lori-test-1', name: 'LORI Test 1', url: o.clipUrl, group: 'LORI test', tvgId: 'test1.lori' },
    { id: 'lori-test-2', name: 'LORI Test 2 (tracks)', url: o.tracksUrl, group: 'LORI test', tvgId: 'test2.lori' },
    { id: 'lori-test-blocked', name: 'LORI Test 3 (blocked origin)', url: 'https://unapproved.invalid/live.m3u8', group: 'LORI test', tvgId: 'test3.lori' },
  ];
  const slot = 30 * 60000, base = Math.floor(o.nowMs / slot) * slot - slot;
  const titles: Record<string, string[]> = {
    'test1.lori': ['Colour Bars', 'Test Clip Loop', 'Night Test Pattern', 'Morning Loop', 'Countdown', 'Signal Check', 'Late Loop', 'Test Card'],
    'test2.lori': ['Two Tones', 'Audio Track Check', 'Subtitle Check', 'Tone Loop', 'Track Switch', 'Caption Loop', 'Two Tones Again', 'Tone Card'],
    'test3.lori': ['Blocked Origin Demo', 'Gate Check', 'Still Blocked', 'Origin Test', 'Gate Loop', 'Blocked Card', 'Gate Night', 'Gate Morning'],
  };
  let xml = '<?xml version="1.0" encoding="UTF-8"?>\n<tv generator-info-name="LORI synthetic fixture">\n';
  for (const c of channels) xml += `<channel id="${c.tvgId}"><display-name>${c.name}</display-name></channel>\n`;
  for (const [id, list] of Object.entries(titles)) list.forEach((title, i) => {
    xml += `<programme start="${xmltvTime(base + i * slot)}" stop="${xmltvTime(base + (i + 1) * slot)}" channel="${id}"><title>${title}</title><desc>Synthetic LORI test programme.</desc></programme>\n`;
  });
  xml += '</tv>\n';
  const parsed = parseXmltv(xml, o.nowMs);
  return { channels, guide: parsed.ok ? parsed : null };
}
