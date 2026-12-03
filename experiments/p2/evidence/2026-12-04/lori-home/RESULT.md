# LORI Home on the Samsung TV — 2026-12-04 (signing and install user-approved 2026-12-04)

- Package: `LORIHome.wgt`, id `LoriHm0001.LORIHome`, signed with the LORI_TV_Development profile via the official Tizen CLI (`node apps/tv/scripts/package-home.mjs`).
  - WGT sha256 `83366ff212efedf88cad39ef05d3c342eceb20267515291e986a19a688204972`, 7 entries.
  - Package check: no problems. Files are byte-identical to the verified stage, both signatures cover every file, the identity is separate, and there is no internet privilege and no `<access>`.
- Install: `tizen install` reported "install completed". The device address is not recorded here.
- Debug launch, inspector read (CDP):
  - boot state `ready`, title "LORI Home", IndexedDB available;
  - 16 user apps listed, LORI Home itself excluded: Apps, Disney+, GamingHub, Internet, LORI Remote Probe, LORI TV, four LORI test/dev apps, Netflix, Prime Video, SkyShowtime, SmartThings, Spotify, YouTube;
  - initial focus `app-0`.
- Remote keys (dispatched keydown): Right → app-1; Up → apps-show-hidden; Up → home-lori; Up → home-language; Back → Home stays open and visible (focus unchanged).
- LORI TV tile: OK opened LORI TV. LORI Home went to `hidden` with no "LORI TV is not installed" message. The inspector connection stalls while Home is in the background (known); visibility was read after it.
- Not done: no change to Samsung Home, TV settings or other apps. A physical remote check by the user is still welcome.
