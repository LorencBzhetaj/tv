# LORI Cast — TV-side feasibility checks, 2026-12-04 (LORI TV Dev, CDP)
| Check | Result |
|---|---|
| `RTCPeerConnection` in the TV web engine | present (WebRTC receiver path possible; not yet exercised) |
| MSE `video/mp4` H.264 / HEVC | supported (also enables the DEC-24 MSE option) |
| Samsung Screen Mirroring receiver `org.tizen.ScreenMirroring-app-tv` | installed, `show: true`; `tizen.application.launch` from LORI returned success, but LORI stayed in the foreground: **user must confirm what the TV showed** |
| AirPlay components `com.samsung.tv.airplay-app-2`, `airplay-service-2` | present (iPhone AirPlay 2 likely; confirm on the TV's Settings and with an iPhone) |
| Phone browsers capturing the screen | not available on Android Chrome / iOS Safari (the PWA cannot mirror); native companion needed for LORI-owned mirroring |
Files: `tv-capabilities.txt`, `mirroring-launch.txt`.
