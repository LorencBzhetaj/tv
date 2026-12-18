// node yt-return.mjs <port> open <SINGLE|GROUP>   opens the official YouTube app from LORI with the given documented launch mode
// node yt-return.mjs <port> read                  what LORI saw since (visibility), to compare with what the viewer saw
// Uses only tizen.application.launchAppControl and ApplicationControlLaunchMode (Samsung Application API). Finding 4.
import path from 'node:path'; import { execFileSync } from 'node:child_process';
const [port, cmd, mode] = process.argv.slice(2), here = path.dirname(new URL(import.meta.url).pathname.slice(1));
const ev = e => JSON.parse(execFileSync('node', [path.join(here, 'cdp.mjs'), port, e], { encoding: 'utf8' }));
if (cmd === 'open') { if (!['SINGLE', 'GROUP'].includes(mode)) process.exit(64);
  console.log(JSON.stringify(ev(`(async () => { const L = window.__yt = { mode: '${mode}', log: [] }, t0 = Date.now(), add = e => L.log.push([Date.now() - t0, e, document.hidden]);
    if (!window.__ytOn) { window.__ytOn = 1; document.addEventListener('visibilitychange', () => window.__yt.log.push([Date.now(), 'visibility', document.hidden])); }
    const c = new tizen.ApplicationControl('http://tizen.org/appcontrol/operation/default', null, null, null, [], '${mode}'); add('modeSet ' + c.launchMode);
    await new Promise(r => { try { tizen.application.launchAppControl(c, '9Ur5IzDKqV.TizenYouTube', () => { add('launched'); r(); }, e => { add('error ' + e.name + ' ' + e.message); r(); }); } catch (e) { add('throw ' + e.name + ' ' + e.message); r(); } }); return L; })()`))); }
else console.log(JSON.stringify(ev('({ ...window.__yt, hiddenNow: document.hidden, screen: document.querySelector("#frame-screen h2")?.textContent ?? null })')));
