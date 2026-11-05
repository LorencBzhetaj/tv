# Samsung trusted state probe procedure

Status: prepared for review. Target: Samsung UE50M70HAUXXH, Tizen TV 10.0. Physical execution, packaging, signing and installation require separate approval.

R6 confirmed local MP4 playback through AVPlay and the Tizen filesystem URI API in the diagnostic app. R8 confirmed HTTPS HLS playback with sound, an advancing clock, more than 30 seconds of uninterrupted playback and successful Stop/Close. Neither run exercised the trusted state checks below. Keep the verified R8 artifact and the currently installed production application separate from this experiment.

## Future controlled execution

1. After approval, create a disposable staging copy of the existing diagnostic project. Include `trusted-state.html` and `trusted-state.js` and set the staging widget's content entry to `trusted-state.html`. Keep the original diagnostic entry point in the repository. Verify that the probe has no additional privileges, origins, dependencies or packaged private data. Its document CSP permits only local scripts/styles and denies network subresources.
2. Confirm the proposed package and app IDs, installation effects, rollback artifact and target identity before signing or installation. The production application must not be the target. Record the actual widget package identity, WGT SHA-256 and firmware. If packaging or verification fails, stop.
3. Launch the approved widget and select **Check runtime** using D-pad and OK. Record the URL scheme, secure-context flag, Tizen global and each PASS/FAIL. The crypto tests use ephemeral in-memory keys, import the public key in SPKI, verify a valid signature and reject changed bytes. They are capability smoke tests. Future exact-wire conformance needs independently generated vectors. Nonce checks are smoke checks and cannot establish entropy quality.
4. Select **Write marker and abort update**. Record the committed pair check, explicit transaction abort check and the bounded 256 KiB write/delete result. The probe logs failures such as quota errors when encountered. A successful sample establishes only that this allocation worked. The probe does not fill storage to discover the quota.
5. Once the page reports the marker is ready, fully terminate the app using the approved lifecycle operation and launch it again without uninstalling. Select **Read marker after restart** before writing again. Record the termination/relaunch evidence and the result. A page reload or background/foreground transition is insufficient for this test. An explicit abort does not establish durability under power loss.
6. Select **Sample clock**, wait a measured interval, then sample again. Repeat across standby/resume if separately approved. Record wall and monotonic deltas, including any regressions or pauses, without changing the clock. These observations do not establish trusted UTC or a durable monotonic counter. Cross-restart monotonic readings are not directly comparable.
7. Record the result rows before leaving the page. Select **Delete probe data** and record its result. Deletion is limited to the namespaced probe database. Stop and report any blocked operation, unexpected permission prompt or failure.

## Remaining device questions

- Actual WebCrypto import and verify behavior in the widget context, interoperability with externally generated vectors and production signature encoding.
- IndexedDB quota, eviction, origin continuity across a package update, durability after process kill/power loss and concurrent writer behavior. These require separate bounded experiments.
- Whether standby or clock discontinuity must force a new bootstrap. An approved independent freshness/time anchor remains necessary.
- Whether production TLS/CORS and narrow allowlists work with a selected authority. R8 media playback establishes neither catalog fetch behavior nor authorization for additional network permissions.

The probe uses standard Web APIs and checks for the Tizen global. It requires no new Tizen privileges. It performs no production persistence, external requests or playback.
