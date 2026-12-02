# LORI Home and Samsung debloat — preserved scope and architecture addendum

**Status:** planning and architectural preparation only, 2026-12-02. **NOT IMPLEMENTED. NOT VERIFIED ON THE TARGET TV.**
**Relation to Final-Spec-03:** this addendum adds detail to Extension E6 (LORI Home, FR-E7, ROADMAP planning 14, AC-EXT-7) and Extension E7 (Samsung safe debloat, FR-E8, ROADMAP planning 15). It does not edit the frozen baseline in [final-spec-03/](final-spec-03/FINAL-ARCHITECTURE.md). Where the two differ, the baseline wins until the user approves a change.
**Milestone order:** E6 and E7 stay the **final milestones**. They start only after the core media app (S2–S9) is stable and the user approves each one. Architectural preparation (contracts, data model, Manager schema, tests on mocks) is allowed now. It must not interrupt B5.

## 1. Required scope (preserved for the final product)

All nine items below are in scope for the final product. None may be dropped without the user's approval.

| # | Requirement | Level | Planned form | Gate |
|---|---|---|---|---|
| H1 | Custom Samsung Home Screen | Launcher | A LORI Home app that opens itself and presents the home screen. Samsung does not let a third-party app replace its own Home (Couch TV: "an app that opens itself, not a true home screen"). | HW-L1 launch evidence; E6 approval |
| H2 | Personalized LORI Home launcher | Launcher | Per-profile layout: rows, wallpaper, clock and weather, LORI TV rails (Continue Watching, Live), app shortcuts | E6 approval |
| H3 | Installed application discovery | Launcher | `tizen.application.getAppsInfo`, filtered and cached (§3) | Privilege `application.info` on the target; HW check |
| H4 | Application launching and organization | Launcher | `tizen.application.launch`, then `launchAppControl`, then a "not openable" state; user ordering and groups | Privilege `application.launch`; per-app HW check |
| H5 | Favorites and custom shortcuts | Launcher | Pinned apps; shortcuts to LORI destinations (a channel, a series, Search) and to apps, through an allow-listed `appControl` only | E6 approval |
| H6 | Hiding unnecessary applications where supported | Launcher **and** system | Launcher level: hidden inside LORI Home only, always reversible. System level: only through Samsung's own UI (§4) | Launcher: E6. System: E7 and per-change approval |
| H7 | Reversible debloating | System | Guided, user-performed changes with a before-and-after inventory and a rollback step for each change | E7 and per-change approval |
| H8 | Restoration of original Samsung settings | System | A recorded baseline (§4.2); a restore checklist for each change; Samsung's own reset only as a last resort, with separate approval | E7 approval |
| H9 | LORI TV Manager integration | Launcher | The Manager edits the layout, favorites, shortcuts and hidden list as a signed, versioned document; the TV validates it and can roll back (§5) | Phase 08 Manager gate |

## 2. Launcher level and system level are different things

| | **Launcher-level customization** (E6) | **System-level debloating** (E7) |
|---|---|---|
| What changes | Only LORI Home's own data on the TV (layout, order, favorites, hidden list) | The TV's state: installed apps, Samsung Home row, Smart Hub and background settings |
| Who performs it | The LORI Home app | **The user**, in Samsung's own menus, following a LORI checklist. LORI does not call system APIs to do it |
| Reversibility | Always. "Show hidden apps" and "Reset LORI Home layout" restore everything at once | Per change, as Samsung allows. Some changes cannot be undone (for example a factory or Smart Hub reset) |
| Effect on Samsung Home and its ads | **None.** Samsung's Home button, app row and promotions stay Samsung's (Couch TV docs/SAMSUNG.md, "Limits to know") | Only what Samsung's own settings allow |
| Approval | E6 phase approval | E7 phase approval **and** explicit approval for each change on the TV |

**Not in scope, at any level:** root, firmware modification, the service or hotel menu, disabling security features (Knox, signature checks, Smart App Control on the PC), uninstalling system apps through private or partner APIs, intercepting the Home button, blocking Samsung ad domains on the network, and reverse-engineered partner-level privileges. A separate risk assessment and explicit authorization would be needed even to evaluate any of these (ROADMAP "Samsung safe debloat").

## 3. Launcher design (E6) and what is reused

### 3.1 Reuse evaluation: Couch TV and Haven

**Couch TV, commit `3b9248900850cd6f6c6fe687516415596d83e114`.** MIT licence, Copyright (c) 2026 Seagey.
**Haven TV, commit `e51b5481a3e3a85f77c94b2bc9666719f18c96a9`** (mjoublack-oss/haven-tv, a fork of Free My TV). MIT licence, Copyright (c) 2026 Free My TV contributors.
Both licences permit reuse with the copyright notice kept. Any copied code goes in a file that keeps the original notice, plus a line in a third-party notices file.

| Component | Source | Decision | Why |
|---|---|---|---|
| App discovery with a `getAppsInfo` cache: show the cached list at once, refresh after about 4 s, re-render only if the list changed | Couch TV `samsung/app/tizen.js` | **Reuse the pattern; re-implement in TypeScript** behind `AppCatalogPort` | It is small, and our stack is TypeScript with an injected KV store instead of raw `localStorage` |
| Store-app heuristic: a 10-character package id means a store app | Couch TV `STORE` regex | Reuse as **one signal**, never as a security decision | It is a heuristic; ids differ between TV years |
| Hide list for system entries (e-Manual, Security Center, Samsung Promotion, Smart Hub test) | Couch TV `HIDE` | Reuse as the default rule set | It hides entries only inside the launcher |
| Wider Samsung system-namespace filter (`org.volt.`, `ise-`, `ug-`, `…Service$`, `…Daemon`, `AdPlayer`, keyboards, and so on), with an allow-list of user-facing Samsung apps | Haven `web/tv.js` `SAMSUNG_HIDDEN` | **Reuse as reference data**, re-checked on our TV | Haven's comment says a Tizen 9 set leaves `show` unset on about 500 apps, so the `show` flag alone is not enough. This is unverified for Tizen 10 |
| User hide list by id or name | Haven `hide_apps` | Reuse the concept | Maps to H6 at launcher level |
| Launch chain: `application.launch`, then a fallback | Couch TV `launch()`, Haven `samsungLaunch` | Reuse the order `launch`, then `launchAppControl` with an allow-listed operation, then a "cannot open" state | Matches Lane C handoff (DEC-21/22) |
| DIAL and REST launch through `http://127.0.0.1:8001` | Haven | **Not adopted by default** | It needs network privileges and a CSP opening to the TV's own server; the TV may show an allow prompt; it is undocumented as an app API. It would be a separate decision |
| Plex `eden_resume` | Couch TV | **Stays disabled** (standing instruction) | Undocumented operation |
| IME "Done" key 65376 | Couch TV | Already reused in the shell's key map | |
| Autostart: Samsung's "Autorun Last App" setting | Couch TV docs (reported on a Tizen 9.0 set) | Documented user option, **unverified** on our TV | It needs no PC; it is a Samsung setting the user changes |
| Bridge "hook" that reopens the app at power-on | Couch TV `bridge/samsung.py` | **Rejected** | It needs a PC left on, which the mission forbids |
| Undo steps: uninstall, delete the leftover tile, Developer Mode off | Couch TV docs | Reuse as the model for LORI's own rollback text | |

### 3.2 Tizen 10 and UE50M70HAUXXH compatibility: UNVERIFIED

Couch TV's documentation lists only Tizen 6.0 (2021 Frame) and 9.0 (2023/2025 models). Haven's comments cite Tizen 2.3–9. **Neither covers Tizen 10 or our model.** So all of the following stay **UNVERIFIED** until real-device evidence exists:

- `getAppsInfo` output (count, the `show` flag, ids);
- `launch` and `launchAppControl` success for each app;
- the privilege level and certificate needed;
- whether "Autorun Last App" exists;
- whether a sideloaded app survives firmware updates.

The existing L1 harness variant `LoriXpL001.LORIExpLaunch` covers launching only. **Before E6, add an L2 read-only check:**

- record `getAppsInfo` (ids and names only, kept private, not exported);
- record the privilege errors;
- run the filter rules from §3.1 and count what they hide;
- launch two user-chosen apps and confirm return with Back.

L2 needs the same signing and installation approvals as S1.

### 3.3 Packaging

LORI Home is a **separate package and app id**, not part of `O12p0Tvvrb.LORITVProduction`. The production app keeps its locked privileges and CSP (DEC-24 is blocked). LORI Home declares only `application.info`, `application.launch` and `tv.inputdevice`, with no network origins. It opens LORI TV with `launch` and a deep-link `appControl`, and reads no LORI TV data directly. Shared items (Continue Watching tiles) would need a later, separately approved contract.

### 3.4 Architectural preparation now (no TV access)

- `AppCatalogPort` provides `list()` and `launch(id, appControl?)`. It is implemented on the TV by Tizen, and in tests by a mock.
- Pure functions:
  - filtering (system rules, user hidden list, self-exclusion);
  - ordering (favorites first, then the user's order, then the name);
  - layout validation with limits;
  - "reset to defaults".
- A per-profile layout document stored through `KeyValueStore`, with a schema version and the previous version kept for rollback.

These are host-testable and do not touch `main.ts` or the production bundle.

## 4. Debloat design (E7)

### 4.1 Allowed actions, all performed by the user in Samsung's own UI

1. **Inventory:** the installed app list (from L2 or the Samsung menu), storage use, and the apps on the Home row.
2. **Baseline measurement:** the cold start time of LORI TV, free storage, and Home responsiveness. The method is fixed before measuring.
3. **Proposal:** a list of unused **user-removable** apps (Samsung offers Delete for them) and Home-row entries Samsung allows to move or remove. Each item gives its reason and its exact restore step (for example: reinstall from the Samsung Apps store; add back to Home).
4. **Approval for each item**, then the user performs it.
5. **After-measurement** and a recorded result. Anything without a measurable benefit is reported as such.

Samsung settings that reduce background or promotional activity (for example autoplay of Home previews, or the advertising and viewing-information services in the privacy menus) are listed **only where they exist on this TV**. For each, the current value is recorded **before** any change.

### 4.2 Restoration of original settings

- Before any change, a dated **baseline record** lists every setting and app that the proposal touches, with its current value. Photos taken by the user are acceptable evidence.
- Every change has a rollback step, tested on one item before the rest.
- "Reset Smart Hub" or a factory reset is **never** a routine rollback. It removes accounts and apps, so it needs its own explicit approval.
- Removing LORI itself follows Couch TV's undo model:
  - uninstall the app;
  - delete any leftover tile;
  - turn Developer Mode off and restart the TV;
  - remove any remote-device permission.

## 5. Manager integration (H9)

The Manager edits the **LORI Home layout document**:

- rows;
- favorites;
- shortcuts;
- hidden app ids;
- wallpaper references.

The document uses the same rules as other control documents: a schema version, a monotonically increasing sequence, size limits and validation on the TV. It is signed once DEC-10 settles signing; until then it is test-only.

The TV keeps the last accepted version for rollback. Shortcuts may contain only:

- LORI deep links;
- app ids with an allow-listed `appControl` operation.

Shortcuts may never contain arbitrary URLs or scripts.

The Manager may show the debloat **checklist and records**. It never performs system changes.

## 6. Acceptance (extends AC-EXT-7; a new AC-EXT-8 is proposed for E7)

- **E6:**
  - arrows, OK and Back always work, and Back from a launched app returns to LORI Home where Samsung allows;
  - discovery shows user apps and hides the system entries;
  - hidden apps can be shown again with one action;
  - "Reset layout" restores the defaults;
  - a corrupt or oversized Manager document is rejected and the previous one kept;
  - focus and animation performance are measured on the target.
- **E7:**
  - a baseline record exists before the first change;
  - each change has user approval and a tested rollback;
  - the before-and-after measurements are recorded;
  - nothing outside §4.1 was changed.

## 7. Approvals still required (nothing here is approved by this document)

- Signing and installing any LORI Home or L2 package on the TV.
- Any change to TV settings, any app removal, and any Home-row change.
- Opening a network origin or privilege for LORI Home beyond §3.3.
- Starting E6 or E7.
