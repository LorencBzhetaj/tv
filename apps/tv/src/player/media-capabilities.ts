// What this TV's player may be handed directly. Every value here has a recorded AVPlay result on the UE50M70HAUXXH:
//  - MP4 family with H.264/AAC: packages 1-3 (up to 1920x1080 and 2580x1080, level 5.0); QuickTime .mov: S1 F1-1/F1-2;
//  - HLS with H.264/AAC in TS segments: 10A pilot and S1 H11.
// Left out on purpose until a device test passes: MKV (S1 F1-3 played one file, but seeking was never tested),
// HEVC, AV1, VP9, 10-bit video, AC-3, E-AC-3 and DTS. A library server converts those, or the title is not offered.
export const DIRECT_CONTAINERS: readonly string[] = Object.freeze(['mp4', 'm4v', 'mov']);
export const VIDEO_CODECS: readonly string[] = Object.freeze(['h264']);
export const AUDIO_CODECS: readonly string[] = Object.freeze(['aac']);
export const H264_LIMITS = Object.freeze({ profiles: ['high', 'main', 'baseline', 'constrained baseline'] as readonly string[], level: 50, bitDepth: 8 });
export const MAX_AUDIO_CHANNELS = 6;
/** Highest bitrate asked for; the account's own limit on the server still applies. */
export const MAX_BITRATE = 60_000_000;
