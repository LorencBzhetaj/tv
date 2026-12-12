# Adding providers without a new signed installation: investigation (2026-12-12)

The owner asked whether future provider additions can be supported securely without a new signed TV installation each time. The conditions are:

- CSP, origin restrictions and the other controls are not weakened;
- no mandatory proxy;
- no personal media server.

This is analysis of facts already established in this project. Nothing was changed on the TV, the VPS or production.

## Short answer

**Within the current security model, a server LORI has never been allowed to contact needs a new signed package.** This holds for a server's API and for its media files alike.

Three safe measures reduce how often a new installation is needed:

1. **Approve exact origins in batches.** One installation can list several approved servers, each still activated by the owner's yes on the TV.
2. **Prefer providers on origins that are already approved.** New titles on those origins need no new installation once a signed catalog refresh exists.
3. **A short reinstall that keeps all data.** This was proven with build `fdd4cf8`, which kept profiles, progress and settings.

## Why

| Control | What binds it | Can it change at run time without weakening? |
|---|---|---|
| App requests (fetch/XHR) to a provider's API | `connect-src` in the signed package's CSP. On Tizen 10, `<access>` restricts nothing beyond the CSP (S1 H3) | **No.** A page can add a stricter policy at run time, but it cannot relax the package's policy |
| AVPlay media | Nothing on the platform: AVPlay ignores the CSP and `<access>` (S1 H1). LORI's own origin check before AVPlay is the control | Technically yes. But see the next row |
| Media check before playback (redirects, byte ranges, HLS children, placeholders) | Uses fetch, so it is bound by `connect-src` | **No.** A media origin outside the CSP fails the check and is refused. Skipping the check for "run-time approved" origins would weaken the model, so it is rejected |

So **a new media origin needs a new package as well, not only a new API origin.**

The current code enforces exactly this:

- `buildOrigins` / `mediaOrigins` in the connector and add-ons;
- `mediaOriginApproved`;
- the preflight.

## Options considered

| Option | Keeps every control? | Verdict |
|---|---|---|
| A. Batch approval of exact origins (the owner's provider, its stream hosts, a fallback) in one profile; each is used only after a yes on the TV | Yes | **Recommended** |
| B. Choose providers whose API and files sit on already-approved origins (one Jellyfin server, an add-on hosted on an approved origin, more films on `video.blender.org`) | Yes | **Recommended** where possible |
| C. A signed catalog refresh (DEC-10 keys, DEC-19 host) for new titles on approved origins | Yes | Useful later. It needs infrastructure approval, which is not given, and it does not add origins |
| D. A data-keeping reinstall with one command (`package-dev.mjs --net-profile <local profile>`) | Yes | **Recommended** as the routine path. Each signing and installation still needs the owner's approval |
| E. A wide CSP (`https:`) or wildcards | No | **Rejected:** weakens the network control |
| F. Skip the media check for origins approved at run time | No | **Rejected:** removes the only redirect and placeholder protection |
| G. A LORI relay or proxy that fetches for the TV | Only with a mandatory service | **Rejected as a requirement.** At most an optional extra later; infrastructure approval needed |
| H. The phone (LORI Remote) fetches provider data and passes it on | Media would still need the TV's CSP | Does not remove the reinstall. Not recommended |
| I. A native Tizen service or hybrid app | Unknown; new privileges | Not proven on this TV. Out of scope |

## Practical consequences for package 3

- **The owner's own source:**
  1. Name its API host and every stream host. Providers often serve streams from other hosts or CDNs.
  2. Those origins go into a local, untracked profile: `apps/tv/net-profiles/*.local.json` (`*.local.json` is already in `.gitignore`).
  3. The owner approves the exact list.
  4. One signed build follows.
  5. On the TV, each source still asks before its first use.
- **A redirect to a host that is not listed** is refused by the media check. That is the right outcome; the fix is to list the host, after approval.
- **Plain HTTP on the home network (P3-D):**
  - the profile parser accepts public `https` DNS names only;
  - the playback gate refuses plain `http` unless private-host HTTP is allowed;
  - a local Jellyfin over HTTP would need both changed, with the owner's approval. Neither was changed.

## Recommendation

- Use A, B and D now.
- Revisit C when the owner decides DEC-10 and DEC-19.
- Do not implement E, F, G or H.
