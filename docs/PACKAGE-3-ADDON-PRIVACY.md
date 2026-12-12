# User add-ons: what an add-on server learns (verified 2026-12-12)

**Verified by:** the code at `365c73e`, and the request log of the fixture add-on in `apps/tv/tests/p3-integration.test.mjs` ("add-on privacy").

**Not verified on the Samsung TV:** the HTTP headers the TV's browser engine adds to each request.

## Requests an add-on server receives

| When | Request | What it tells the add-on |
|---|---|---|
| You press "Use", and at each app start while the add-on is on | `GET <your manifest address>` | That this TV uses the add-on. If the address carries a personal token, the token identifies you |
| **Each Play of a title for which LORI knows an IMDb id** | `GET <base>/stream/movie/<tt…>.json`, or `/stream/series/<tt…>:<season>:<episode>.json` | **Which film or episode you are about to watch, and when.** It is sent even when LORI's own catalog can play the film, because Play asks every source at once (hybrid discovery) |
| Play of a title without an IMDb id | Nothing | Nothing |

- **Today the add-on learns these titles:** Elephants Dream, Big Buck Bunny, Sintel and Sprite Fright from LORI's catalog (the seed's `imdbRef`), plus titles of your own sources that carry an IMDb id.
- **Not sent:** Tears of Steel (its IMDb id is ambiguous) and Apollo 11.

## Never sent to an add-on

- Profile, kids flag or PIN.
- Progress, position, watch time, completion, "watched", or player and library events. Their routes are not implemented, on purpose.
- Search text, browsing, and LORI's catalog.
- Your other sources, or any of their addresses or passwords. The test checks that the Xtream account reaches only the Xtream server and the Jellyfin token only Jellyfin.
- Cookies: requests omit credentials.

## Implied by any request

- **The TV's public IP address**, and the time of the request.
- **The request headers the TV adds** (for example its User-Agent). Not inspected on the TV yet.
- **When a source from an add-on is tried:** the media check and AVPlay contact that file's server. That server is always one of this package's approved media origins.

## Options for the owner (not implemented; the current default keeps the hybrid design)

1. **Keep "ask every source"** (current). Best fallback; the add-on learns each played title that has an IMDb id.
2. **Ask add-ons only when LORI has no playable source.** Fewer disclosures; less fallback for LORI's own films.
3. **Turn add-ons off** (the default), or remove one. No request at all; tested.
