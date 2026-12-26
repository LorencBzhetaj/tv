// How one Jellyfin file reaches this TV. LORI describes what the player really supports (player/media-capabilities.ts)
// and the server answers with one of two ways (POST /Items/{id}/PlaybackInfo, API of Jellyfin 12.4, read 2026-12-26):
//  - 'direct': the original file, unchanged;
//  - 'server': HLS made by the server, which copies tracks that fit and converts the others, within the account's rights.
// The answer is untrusted: an address is used only for this item, this file, this server and this session.
import type { MediaFormat } from '../providers/contracts';
import type { SubtitleRef } from '../content/v2';
import { AUDIO_CODECS, DIRECT_CONTAINERS, H264_LIMITS, MAX_AUDIO_CHANNELS, MAX_BITRATE, VIDEO_CODECS } from '../player/media-capabilities';
import { LibraryFailure, int, json, list, rec, text, type LibraryHttp } from './user-library';

/** What the signed-in account may ask the server to do (GET /Users/Me). Unknown means nothing. */
export interface JellyfinRights { play: boolean; remux: boolean; audio: boolean; video: boolean }
export const NO_CONVERSION: JellyfinRights = Object.freeze({ play: true, remux: false, audio: false, video: false });
export function rightsOf(user: unknown): JellyfinRights {
  const p = rec(rec(user).Policy);
  return { play: p.EnableMediaPlayback !== false, remux: p.EnablePlaybackRemuxing === true, audio: p.EnableAudioPlaybackTranscoding === true, video: p.EnableVideoPlaybackTranscoding === true };
}

const condition = (Condition: string, Property: string, Value: string) => ({ Condition, Property, Value, IsRequired: false });
/** PascalCase: the server's JSON is case sensitive. */
export const DEVICE_PROFILE = Object.freeze({
  Name: 'LORI TV', MaxStreamingBitrate: MAX_BITRATE, MaxStaticBitrate: MAX_BITRATE,
  DirectPlayProfiles: [{ Type: 'Video', Container: DIRECT_CONTAINERS.join(','), VideoCodec: VIDEO_CODECS.join(','), AudioCodec: AUDIO_CODECS.join(',') }],
  TranscodingProfiles: [{ Type: 'Video', Context: 'Streaming', Protocol: 'hls', Container: 'ts', VideoCodec: 'h264', AudioCodec: 'aac', MaxAudioChannels: String(MAX_AUDIO_CHANNELS), MinSegments: 1, SegmentLength: 6 }],
  CodecProfiles: [
    { Type: 'Video', Codec: 'h264', Conditions: [condition('EqualsAny', 'VideoProfile', H264_LIMITS.profiles.join('|')), condition('LessThanEqual', 'VideoLevel', String(H264_LIMITS.level)), condition('LessThanEqual', 'VideoBitDepth', String(H264_LIMITS.bitDepth))] },
    { Type: 'VideoAudio', Conditions: [condition('LessThanEqual', 'AudioChannels', String(MAX_AUDIO_CHANNELS))] },
  ],
  SubtitleProfiles: [{ Format: 'srt', Method: 'External' }, { Format: 'vtt', Method: 'External' }],
});

/**
 * Before Play, from the library list alone: which way should work. Only decides what is offered; at Play time the
 * server has the last word. A codec the server does not name does not rule out an MP4 file.
 */
export function likelyWay(source: Record<string, unknown>, rights: JellyfinRights): 'direct' | 'server' | null {
  if (!rights.play) return null;
  const streams = list(source.MediaStreams).map(rec), video = streams.find(s => s.Type === 'Video'), audio = streams.filter(s => s.Type === 'Audio');
  const codec = text(video?.Codec, 20).toLowerCase(), container = text(source.Container, 60).toLowerCase().split(',');
  const depth = int(video?.BitDepth, 1, 32), level = int(video?.Level, 1, 1000), profile = text(video?.Profile, 40).toLowerCase();
  const videoFits = VIDEO_CODECS.includes(codec) && (depth ?? 8) <= H264_LIMITS.bitDepth && (level ?? 0) <= H264_LIMITS.level && (!profile || H264_LIMITS.profiles.includes(profile));
  const main = audio.find(a => a.Index === source.DefaultAudioStreamIndex) ?? audio[0], audioCodec = text(main?.Codec, 20).toLowerCase();
  const audioFits = !main || (AUDIO_CODECS.includes(audioCodec) && (int(main.Channels, 1, 64) ?? 2) <= MAX_AUDIO_CHANNELS);
  if (container.some(c => DIRECT_CONTAINERS.includes(c)) && (!codec || videoFits) && (!audioCodec || audioFits)) return 'direct';
  const allowed = !videoFits ? rights.video : !audioFits ? rights.audio : rights.remux;
  return allowed ? 'server' : null;
}

export interface JellyfinWay {
  way: 'direct' | 'server'; url: string; format: MediaFormat; playSessionId: string | null;
  subtitles: SubtitleRef[];
  /** Audio tracks of the file, the one that plays first; a server stream carries only that one. */
  audio: Array<{ index: number; label: string }>;
}
const plainId = (v: unknown) => text(v, 40).replace(/-/g, '').toLowerCase();

export async function negotiate(o: {
  http: LibraryHttp; origin: string; headers: Record<string, string>; token: string; deviceId: string; userId: string;
  itemId: string; sourceId: string; allowDirect: boolean; audioIndex?: number | undefined; signal?: AbortSignal | undefined;
}): Promise<JellyfinWay> {
  const answer = rec(await json(o.http, `${o.origin}/Items/${o.itemId}/PlaybackInfo`, {
    method: 'POST', headers: { ...o.headers, 'Content-Type': 'application/json' }, ...(o.signal ? { signal: o.signal } : {}),
    body: JSON.stringify({
      UserId: o.userId, MediaSourceId: o.sourceId, MaxStreamingBitrate: MAX_BITRATE, EnableDirectPlay: o.allowDirect, EnableDirectStream: true, EnableTranscoding: true,
      // -1: no subtitle in the picture. Otherwise a default picture subtitle would force a full conversion.
      SubtitleStreamIndex: -1, ...(o.audioIndex === undefined ? {} : { AudioStreamIndex: o.audioIndex }), AutoOpenLiveStream: false, DeviceProfile: DEVICE_PROFILE,
    }),
  }));
  const error = text(answer.ErrorCode, 40);
  if (error) throw new LibraryFailure(error === 'RateLimitExceeded' ? 'RATE_LIMITED' : error === 'NotAllowed' ? 'NOT_ALLOWED' : 'NO_COMPATIBLE_STREAM');
  const source = list(answer.MediaSources).map(rec).find(m => plainId(m.Id) === plainId(o.sourceId));
  if (!source) throw new LibraryFailure('INVALID_RESPONSE');
  const base = new URL(o.origin), prefix = base.pathname.replace(/\/$/, '');
  /** An address on this server under `path`, carrying no other login than this session's. */
  const own = (raw: unknown, path: RegExp): URL | null => {
    if (typeof raw !== 'string' || raw.length > 4096 || !raw.startsWith('/')) return null;
    let u: URL; try { u = new URL(o.origin + raw); } catch { return null; }
    const at = u.pathname.slice(prefix.length).toLowerCase().replace(/-/g, '');
    if (u.origin !== base.origin || u.username || u.password || u.hash || !u.pathname.startsWith(prefix) || !path.test(at)) return null;
    const keys = [...u.searchParams].filter(([k]) => /^(apikey|api_key)$/i.test(k));
    return keys.length > 0 && keys.every(([, v]) => v === o.token) ? u : null;
  };
  const item = plainId(o.itemId), file = plainId(o.sourceId), container = text(source.Container, 60).toLowerCase().split(',');
  const streams = list(source.MediaStreams).map(rec), playing = o.audioIndex ?? int(source.DefaultAudioStreamIndex, 0, 1000);
  let audio = streams.filter(s => s.Type === 'Audio').slice(0, 32).flatMap(s => { const index = int(s.Index, 0, 1000); return index === null ? [] : [{ index, label: text(s.Language, 16), title: text(s.DisplayTitle, 40) }]; })
    // Two tracks of one language (a commentary, for example) are told apart by their full title.
    .map((a, _, all) => ({ index: a.index, label: (all.filter(x => x.label === a.label).length > 1 && a.title) || a.label || a.title || String(a.index) }));
  const at = Math.max(0, audio.findIndex(a => a.index === playing));
  audio = [...audio.slice(at), ...audio.slice(0, at)];
  // Forced and hearing-impaired files come after the ordinary one of the same language.
  const later = (s: Record<string, unknown>) => (s.IsForced === true ? 2 : s.IsHearingImpaired === true ? 1 : 0);
  const subtitles = streams.filter(s => s.Type === 'Subtitle' && s.DeliveryMethod === 'External' && s.IsExternalUrl !== true && s.IsTextSubtitleStream !== false).sort((a, b) => later(a) - later(b)).flatMap((s): SubtitleRef[] => {
    const u = own(s.DeliveryUrl, new RegExp(`^/videos/${item}/${file}/subtitles/\\d{1,4}/0/stream\\.(srt|vtt)$`));
    return u ? [{ language: text(s.Language, 16) || 'und', format: u.pathname.endsWith('.vtt') ? 'webvtt' : 'srt', url: u.href, default: false }] : [];
  });
  const done = { subtitles, audio, playSessionId: /^[A-Za-z0-9-]{1,64}$/.test(text(answer.PlaySessionId, 80)) ? text(answer.PlaySessionId, 80) : null };
  if (o.allowDirect && source.SupportsDirectPlay === true && container.some(c => DIRECT_CONTAINERS.includes(c))) return { ...done, way: 'direct', url: directUrl(o), format: 'mp4' };
  if (source.SupportsTranscoding !== true || source.TranscodingUrl === undefined || source.TranscodingUrl === null) throw new LibraryFailure('NO_COMPATIBLE_STREAM');
  const stream = own(source.TranscodingUrl, new RegExp(`^/videos/${item}/master\\.m3u8$`));
  if (!stream || plainId(stream.searchParams.get('MediaSourceId')) !== file) throw new LibraryFailure('INVALID_RESPONSE');
  return { ...done, way: 'server', url: stream.href, format: 'hls' };
}

/** The original file. */
export const directUrl = (o: { origin: string; itemId: string; sourceId: string; deviceId: string; token: string }) =>
  `${o.origin}/Videos/${o.itemId}/stream.mp4?${new URLSearchParams({ static: 'true', mediaSourceId: o.sourceId, deviceId: o.deviceId, ApiKey: o.token })}`;
