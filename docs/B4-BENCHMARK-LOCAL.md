# B4 separate benchmark and B6 continuation

READY_FOR_REVIEW from 9297df1 through 0f60ad2. B4 hardware and external B6 acceptance remain blocked. No signing, install, network service activation, remote changes or push.

## Windows and Samsung

The installed SDK inventory lists SDB 4.2.36. The blocked file is %USERPROFILE%\.tizen-extension-platform\server\sdktools\data\tools\sdb.exe with SHA-256 ADEAABC381FEDC9D7BA536D2F272E4AD1A24584673C2BC33EE51F70EDB908169. Authenticode reports NotSigned, with no verified publisher. Code Integrity events 3033 and 3077 report a signing-level failure and enforcement under {0283AC0F-FFF1-49AE-ADA1-8A933130CAD6}. A matching active CIP exists. Defender reports Smart App Control On. CiTool -lp -json returned access denied (0x80070005), so the friendly policy name and additional enforced rules remain unconfirmed. No retry or device contact.

[Microsoft guidance](https://support.microsoft.com/en-gb/windows/security/threat-malware-protection/smart-app-control-frequently-asked-questions) provides no individual Smart App Control exception. Ask IT to list policies elevated read-only with CiTool.exe -lp -json, identify this policy and request an officially signed supported SDK build from Samsung/Tizen. Verify publisher, signature and vendor checksum before approving any replacement. Keep all protections on. After recovery verify version, current endpoint, device identity, registrations and private DUID match before any signing decision.

### Owner review only, unsent Samsung support draft

> Please advise how to verify the Samsung TV development distributor path offline and confirm device authorization privately for UE50M70HAUXXH, Tizen 10.0. The distributor leaf SHA-256 F6DB2FBE50A025C793E7D97084A5254180C1BDB8FD331C40C6BD180B7D253996 chains to VD DEVELOPER Public CA Class (SHA-256 BF18859EB024CC1D63F008DCDDD643077B0DE53E958F35993FF0088D1A1D31AE), issued by VD DEVELOPER Public Root Class. Offline Windows X509Chain stops at PartialChain after two elements. 49 historical signatures match this leaf. SDK 10.0, TV Samsung e-plugin 10.0.1, Certificate Manager 10.1.3, SDB 4.2.36, VS Code Tizen 10.4.12 and 10.4.4 directories present. Separate Samsung Certificate Extension version unconfirmed. Can Samsung supply the authoritative root and fingerprint or a supported existing-profile verifier, including current revocation and DUID checks? Is any supported test update procedure guaranteed to preserve existing Dev app data without uninstalling?

> Additionally, is a vendor-signed Windows SDB available for Smart App Control? Can our existing unchanged TV author and distributor profile authorize a separate development package LoriBm0001.LORITVBenchmark for the same registered TV? Please provide a supported read-only check.

[Samsung certificate requirements](https://developer.samsung.com/smarttv/develop/tools/additional-tools/vscode/creating-certificates.html) still apply. Independent root verification remains an additional owner gate. Existing historical continuity cannot prove present authorization or revocation status. No reliance on an in-place test update given [Samsung data-loss guidance](https://developer.samsung.com/smarttv/develop/faq/data-and-file-handling.html).

## Reproduction and inventory

Evidence under %LOCALAPPDATA%\LoriTV\B4-3b94879-3o1lwiv\benchmark-9297df1. Filtered regression.log, targeted.log, build.log and synthetic.log. Locked Linux toolchain, Node 24.22.2, TS 7.0.2, network none, seccomp 2, non-root, one CPU, 2 GiB. In apps/tv run node node_modules/typescript/lib/tsc --noEmit then node scripts/test.mjs --test-concurrency=1 and from root node --test --test-concurrency=1 experiments/samsung-h/tests/*.test.mjs. Exit 0. TV 667 including Java harness (22/22), API 15, publisher 14, Manager 26, relay 18 and PC Samsung H 15. 755/755 with zero failures, cancellations or skips. Separate final focused 35/35 including one subsequently added signer rotation test. No runtime changes after the full run. Service syntax, static, Dev, Home, catalog and diff checks passed.

In fresh isolated apps/tv scratch with packed catalog and source publication mounted read-only at /packed and /publication.json, respectively:

~~~sh
node scripts/build-dev-stage.mjs --net-profile net-profiles/package2.json --seed publisher/seeds/lori-open.seed.json --catalog /packed
node ../../tools/tv-regression/check-b4-stage.mjs /publication.json
node scripts/build-benchmark-stage.mjs
~~~

Unsigned validation-only/benchmark, 1262 files, 67299688 bytes. Inventory 796989a6d2e94cada4fbe574b706122254c4d71e7e98a1db50a06e39b532d5f0. app.js 6c911c75719ac60d950bee9f28531cc43540e1085461effa743965290bb0fe6d. Compared with paired Dev, only app.js, index.html and config.xml differ. All files rehashed in both stages and in both preserved prior candidates. No matched credential patterns in scanned text. This cannot rule out all secrets.

Dev LoriDv0001.LORITVDev and urn:lori-tv:dev stay separate from LoriBm0001.LORITVBenchmark and urn:lori-tv:benchmark, version 0.1.0 for Tizen 10.0. IndexedDB lori-tv-benchmark and independent preferences and subtitle keys. Same approved package2 origins and privileges. No repository identity collision found. Verify actual TV registration and sandbox separation before relying on removal isolation. Never run a Dev-targeted launcher against this stage. Uninstall only LoriBm0001 after separate approval.

453 works, 3747 seasons (3255 populated), 263765 episodes, 150 populated specials, 3381 reads, 413 evictions, zero errors. Existing __loriBench plus independent __loriSynthetic metadata-only catalogs. PC Node median ms over five executions, ordered by size 500/1000/2000/5000. Catalog construction 1.313/2.029/3.143/5.629, index access 3.794/7.019/13.883/51.011, search 0.536/0.739/0.795/1.809. Entry generation excluded. No DOM, AVPlay, memory or physical latency claim.

## Local work and remaining gates

- Add-on loopback peer covers manifest, catalog paging, meta, stream and subtitles with local files. Xtream-compatible simulation covers grouped live channels, XMLTV, movie, regular and special episodes, range reads and expired session. No external TLS, vendor service or TV codec claim.
- Private broker exercises [TorBox web inventory](https://api-docs.torbox.app/operations/get_web_download_list) and [Real-Debrid downloads](https://api.real-debrid.com/) using mock ports, two bounded pages, separate rights and eligibility, cooperative cancellation, one broker renewal on supported 401, cooldown and logout. Real credentials, account linking, server broker, delivery and decoder probes absent. AllDebrid, Premiumize and Debrid-Link retain only the common contract.
- Resolver tests retain the 30-second and 64-record limits, preserve unknown paths and shared fallback, verify cancellation and model three 16-second preparations consuming 48 seconds. The 45-second budget gates new attempts, not in-flight work. Measure on TV before changing budgets.
- Strict startup uses signed recovery when test signatures are disabled. Dev retains test mode. Protected persistence and trusted time are test ports. Dual trusted keys retained historical revocations through simulated restart. Offline recovery refuses activation. No production authority.
- B7 rechecks applications before explicit selection and rejects ambiguous names. Automatic foreground cache invalidation exists. Return behavior, title-specific intent and signed app identity are unverified. B8 RTSH TANI draft updated only.

## Genuine Jellyfin gate

[Official image](https://jellyfin.org/docs/general/installation/container/) absent locally. [Registry metadata](https://hub.docker.com/v2/repositories/jellyfin/jellyfin/tags/12.4.20261026-211555) linux/amd64, 751030379 bytes reported. After separate acquisition approval only, use docker.io/jellyfin/jellyfin@sha256:7da5184caa38c553f219f6772476540081f392a68049e2b68c923f6daf877f8e. Verify local digest and platform. No pull performed.

Prepared jellyfin-fixtures and sibling JSON hashes, seven files (9240207 bytes), CC0 MP4 and subtitles copied as one movie, S01E01 and S00E01. Use a new disposable network-none server, no ports, read-only root and media, no capabilities, non-root, no-new-privileges, one CPU, 2 GiB RAM, 128 PIDs, no swap beyond RAM, tmpfs config/cache/tmp bounded to 256/256/128 MiB, 15-minute independent kill deadline. Attach only a disposable client to its isolated network namespace, use loopback 8096 and ephemeral private credentials in memory. Refuse any need for host networking or privileged setup. Verify server identity, initial account, Quick Connect approval, library scan, pages, item IDs, PlaybackInfo, track codecs, direct play versus remux, range, cancellation, failure/recovery, invalid session and logout. Stop and remove both run-specific containers and temporary storage. All genuine server results remain unverified.
