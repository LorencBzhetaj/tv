# LORI Manager (local only)

The admin dashboard for LORI TV. It runs on this PC, bound to `127.0.0.1`. It has no deployment, no VPS and no dependencies beyond Node 24.

## Use it

1. Set the admin passphrase (at least 12 characters, hidden prompt):

   ```powershell
   node services/manager/bin/manager.mjs passphrase
   ```

2. Start the server, then open http://127.0.0.1:8787/:

   ```powershell
   node services/manager/bin/manager.mjs serve
   ```

## Where data lives

Everything lives in `%USERPROFILE%\.lori\manager\`, outside the repository. You can override this with `LORI_MANAGER_DIR`; a folder inside the repository is refused.

| File | Contents |
|---|---|
| `auth.json` | scrypt hash of the admin passphrase |
| `auth-viewer.json` | scrypt hash of the optional viewer passphrase |
| `sources.json` | public source descriptors (redacted endpoint only) |
| `secrets.json` | source URLs, Xtream credentials and per-channel stream references. Never sent to the browser, exported or logged. |
| `catalog.json` | categories, channels, guide channels, media and publication settings |
| `audit.log.jsonl` | append-only, hash-chained audit log |
| `exports/<time>/` | export output |

## Roles

- **Admin:** the passphrase set with `passphrase`. Can change everything.
- **Viewer (optional):** a second passphrase the admin sets in Settings → Read-only viewer, after re-entering the admin passphrase. It must differ from the admin passphrase.
  - A viewer can read every screen and the audit log.
  - Every change, import, export, restore and passphrase action is refused (`403 ROLE`) and audited with the viewer as the actor.
  - Setting or clearing the viewer passphrase signs out every viewer.

The audit log shows who did each action, and can be filtered by action.

## Catalog revisions (rollback)

- Every export also writes `catalog-snapshot.json`: the Manager catalog only. No source URL or credential is in it, and it is scanned for secrets like the other export files.
- Settings → Catalog revisions lists them newest first. **Restore** (press twice) does the following:
  1. keeps the current catalog as a `…-before-restore` revision, so a restore can be undone;
  2. replaces the catalog;
  3. audits `CATALOG_RESTORE`.
- Sources and secrets are never touched by a restore.
- To publish a restored catalog, export again and sign it with a **higher** sequence. The TV refuses older sequences by design, so a rollback is always a new publication.

## Rights gate

A source contributes to an export only if all three hold:
- it is **enabled**;
- you marked it **authorized by me**;
- the authorization has a **note**.

Changing a source's URL, credentials or origins clears its authorization.

The export produces:
- `lori-manager.seed.json`, for `apps/tv/scripts/publish-addon.mjs`. It holds movies from direct sources.
- `live-lineup.json`, which is metadata only and carries no stream URL and no credential.
  - Schema version 2 adds your manual channel merges and unmerges (Channels → Quality variants).
  - Series export their episodes. An episode without an approved source stays metadata only.

To sign the lineup with your key outside the repository (test-only without a key):

```powershell
node apps/tv/scripts/sign-lineup.mjs --lineup <export>live-lineup.json --out <new empty folder> --sequence <n> --sign-key <key outside the repo> --key-id <id> --valid-days 14
```

Before anything is written, the output is scanned for every stored secret.

Signing stays your step, with your key outside the repository:

```powershell
node apps/tv/scripts/publish-addon.mjs --seed <export>\lori-manager.seed.json --out <new empty folder> --sign-key <key outside the repo> --key-id <id> --valid-days 14
```

## Untrusted input

M3U, XMLTV and Xtream responses are parsed with size, count, line and time limits. Parsing follows these rules:
- no DTD or entities;
- a linear XML scan;
- https only, or http to a private LAN host you allowed;
- no userinfo.

Fetching runs only when you start an import, and only for an authorized source. The fetcher:
- refuses loopback, link-local, metadata and private addresses (private ones unless allowed). The check runs again inside DNS resolution, so a DNS answer cannot change the destination after validation;
- follows at most 3 redirects, re-validating each one;
- caps the size, including after decompression.

## Tests

```powershell
node --test services/manager/tests/
```

`apps/tv/scripts/test.mjs` also runs these tests.
