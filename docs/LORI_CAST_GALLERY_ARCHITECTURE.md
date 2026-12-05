# LORI Cast: Gallery and Local File casting. Architecture proposal (2026-12-05)

**Status:** proposal for owner decision. Nothing here is implemented or enabled. Any option that needs networking waits for DEC-24 and a separate approval. Scope comes from `docs/LORI_CAST_SPEC.md` (v3.3/v3.5: Gallery and Local File are required, feasibility-gated, with no mandatory cloud upload and no always-on PC).

## What is already known on this TV (UE50M70HAUXXH, Tizen 10)
- AVPlay plays local package files and approved HTTPS origins. It ignores CSP and `<access>` (S1 H1/H3), so LORI's in-app media gate is the only origin control.
- A TV probe on 2026-12-04 found `RTCPeerConnection` present, plus the Samsung receivers `org.tizen.ScreenMirroring-app-tv` and `com.samsung.tv.airplay-*`.
- MSE supports avc1, hvc1 and mp4a; there is no native `video/mp2t` (Shaka lab SH-01).
- A Tizen **web** app cannot open a listening TCP socket. The TV can only fetch or receive over an existing connection.
- A phone **PWA** cannot run a background HTTP server, and it cannot capture the screen.

## Options evaluated

| # | Option | How the bytes move | Needs | Privacy / security | Verdict |
|---|---|---|---|---|---|
| A | **Samsung-native casting** (no LORI code in the media path): iPhone Photos → AirPlay 2; Samsung or Android Gallery → Smart View; DLNA "play to" from a phone media app | Phone → Samsung system receiver, on the LAN | Nothing in LORI; guidance plus opening the receiver (done: Settings, e50f9c9) | Stays in Samsung's and the phone OS's consent paths; LORI never sees the file | **Ship now** as the zero-risk path. AirPlay availability on this model is unconfirmed until tested |
| B | **WebRTC DataChannel, PWA → TV** (direct LAN transfer) | Phone browser reads the chosen file (`<input type=file accept="video/*">`) → DTLS-encrypted DataChannel, host candidates only (same LAN) → TV | Signalling only (SDP/ICE, a few kB) through the existing relay; TV CSP `media-src blob:`; the TV plays from a Blob/MSE | End-to-end DTLS; one file; no cloud storage; signalling bound to the paired session; the TV confirms first | **Recommended LORI-owned path**, after feasibility tests F1–F6 |
| C | **Temporary local serving by a native phone companion** (Android app hosting `http://<phone-lan-ip>:<port>/<one-time-token>`) | TV/AVPlay pulls from the phone over plain HTTP on the LAN | A native Android app (not a PWA), plus a LAN-private-address exception in the TV media gate, scoped to one paired session | No TLS (AVPlay would refuse a self-signed certificate); the token is visible to LAN sniffers; it opens a private-address path in the gate, which the cast-URL SSRF rules forbid | Fallback only if B fails; needs its own security approval |
| D | Upload to a cloud relay, then the TV streams it | Phone → server → TV | Server storage and bandwidth | Leaves the home; ongoing cost; retention questions | **Rejected** (spec: no mandatory cloud upload) |
| E | PC or NAS media server (DLNA/Jellyfin) | Phone → PC → TV | An always-on PC | — | **Rejected** as a requirement (spec: no always-on PC). Jellyfin stays available as a Lane B source |

## Recommended architecture
1. **Now:** option A. This is guidance and a launch of Samsung's receiver, already shipped behind no flag.
2. **Next (after DEC-24 and approval):** option B.

```
Phone PWA (LORI Remote)                      Relay (existing, DEC-24)                 LORI TV Dev
 pick file (user gesture) ──cast-file offer──▶  forwards {name, size, mime} ─────▶  TV confirms on screen ("Play 'clip.mp4' from Pixel? 312 MB")
                         ◀──SDP/ICE (signalling only, ≤16 kB)──▶                   RTCPeerConnection, host candidates only
 DataChannel (DTLS) ═══════════════════ file bytes, LAN only ═════════════════════▶ bounded receive → Blob / MSE → <video> (HTML5 port)
 stop ──────────────────────────────────────────────────────────────────────────▶ close channel, revoke Blob URL, drop buffers
```

- **Contract** (extends the cast schema): `cast-file {name ≤80 chars, size, mime: video/mp4|video/quicktime, durationS?}`. Answers are `accept`/`decline`; then SDP and ICE messages, bound to `sessionId`. Signalling expires after 60 s. One transfer per TV at a time.
- **TV playback:**
  - Small files (≤ the limit below): receive fully, then `URL.createObjectURL(blob)` → HTML5 `<video>` (existing `app/html5-port.ts`).
  - Larger fragmented MP4: progressive MSE append.
  - Non-fragmented MP4/MOV with `moov` at the end: full receive first, or a "this file needs to be saved to the phone in a compatible format" message.
  - AVPlay is not used, because it cannot read a Blob URL.
- **Limits:** start at 1 GB and 3 h; tune after F4 (TV memory). The size is checked against the header before accepting.
- **Signature check:** `ftyp` box for MP4/MOV. A codec probe via `MediaSource.isTypeSupported` happens before playback.
- **Cleanup:** buffers are dropped on stop, on Back, when the app is hidden, or on error. Nothing is written to TV storage (no `filesystem.write` privilege is requested).
- **Privacy:** only the chosen file's bytes are sent; there is no gallery enumeration and no screen capture. The TV shows the file name and size, never a path. Kids profiles are refused.

## Prepared without networking (2026-12-05)
- **TV:** `apps/tv/src/cast/cast-file.ts` (tests: `tests/cast-file.test.mjs`).
  - Strict offer parse; a name is reduced to its base and never a path.
  - Decision: refuses when not paired, for kids profiles, while busy, and above the size/duration limits; otherwise an on-screen confirmation with name, size and phone.
  - MP4/MOV `ftyp` signature check.
  - Bounded receive budget: never beyond the declared size; `drop()` forgets everything.
- **Relay:** `cast-file` offer and `cast-file-signal` (SDP offer / ICE, ≤16 kB) shapes in `services/remote-relay/src/schema.mjs` (tests: `tests/cast-file-schema.test.mjs`).
- **Not built:**
  - the WebRTC transport;
  - the TV confirmation screen wiring;
  - the phone file picker.

  These wait for F1–F6 and the networking approval. Nothing in the app calls the module yet.

## Feasibility tests (real devices, before any implementation)

| # | Test | Pass |
|---|---|---|
| F1 | TV ↔ phone DataChannel with host candidates only (no STUN/TURN) on the home Wi-Fi | Opens in under 3 s; throughput ≥ 40 Mbit/s |
| F2 | Same, iPhone Safari PWA and Android Chrome PWA | Both connect; the iOS file picker returns gallery videos (HEVC MOV from the iPhone camera) |
| F3 | TV HTML5 `<video>` plays a Blob URL: H.264 MP4, HEVC MOV (iPhone), 4K | Plays with audio; HEVC MOV is the risk |
| F4 | TV memory: receive 500 MB / 1 GB into a Blob | No crash; JS heap and native memory recorded; sets the size limit |
| F5 | Progressive MSE for fragmented MP4 while receiving | Starts within 5 s of the first fragment |
| F6 | Kill Wi-Fi mid-transfer, Back mid-transfer, phone screen locked | Clean stop, memory freed, clear message |

F1–F6 need the relay reachable from the TV (DEC-24 networking for LORI TV Dev, or a lab package like the Shaka lab), so they need a separate approval. Option C is assessed only if F1/F3 fail.

## Security implications to approve
- The TV accepts an incoming peer connection, but only after an on-screen confirmation and only within a paired, unexpired session. The relay sees signalling metadata (file name, size, MIME, ICE host candidates, which include the phone's and the TV's LAN addresses), never media.
- No new open port on the TV; WebRTC is outbound-initiated with ICE.
- CSP gains `media-src blob:` for the Dev build only (production is unchanged until M8).
- ICE host candidates expose LAN IPs to the relay. To reduce this: use mDNS candidates where browsers offer them, and do not log candidates on the relay.

## Exit criteria (from LORI_CAST_SPEC)
- Gallery: a selected personal video plays on the Samsung; no notifications or other phone content appear.
- Local File: a supported MP4 and at least one real MOV tested; an unsupported codec gives a clear error.
- Both iPhone and Android tested, plus reconnect, cancel, wrong TV, revoked pairing, parental restrictions and cleanup.
- Any path that cannot be proven is marked **BLOCKED** with evidence.
