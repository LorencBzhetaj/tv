// A real, isolated Chromium for the application test: headless, its own empty profile folder, no outside address
// reachable, driven over the DevTools protocol. The page comes from a server on this computer that serves one stage.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
const FOUND = [process.env.LORI_TEST_BROWSER, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && fs.existsSync(p)) ?? null;
export const browserName = FOUND ? path.basename(FOUND) : null;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.mp4': 'video/mp4', '.png': 'image/png', '.svg': 'image/svg+xml', '.srt': 'text/plain; charset=utf-8', '.txt': 'text/plain', '.webp': 'image/webp', '.jpg': 'image/jpeg' };

/** Serves a stage folder on a free loopback port. `patch(file, bytes)` may change one answer, or return DOWN for a server that refuses it. */
export const DOWN = Symbol('503');
export async function serveStage(dir, patch = null) {
  const server = http.createServer((q, s) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html', file = path.join(dir, name);
    if (!file.startsWith(path.resolve(dir)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { s.writeHead(404); return s.end(); }
    let body = fs.readFileSync(file); if (patch) body = patch(name, body) ?? body; if (body === DOWN) { s.writeHead(503); return s.end(); }
    const head = { 'content-type': TYPES[path.extname(name)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-store' }, r = /^bytes=(\d+)-(\d*)$/.exec(q.headers.range ?? '');
    if (r) { const a = +r[1], b = r[2] ? Math.min(+r[2], body.length - 1) : body.length - 1; s.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${body.length}` }); return s.end(body.subarray(a, b + 1)); }
    s.writeHead(200, head); s.end(body);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close(); } };
}

/** `profile` keeps the saved data between two starts of the browser; `init` runs in the page before any of its scripts. */
export async function openBrowser({ url, profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lori-app-browser-')), init = '' }) {
  if (!FOUND) throw new Error('NO_BROWSER: Chrome or Edge is needed for the application test (LORI_TEST_BROWSER names another one).');
  fs.rmSync(path.join(profile, 'DevToolsActivePort'), { force: true });
  const child = spawn(FOUND, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--window-size=1920,1080', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const gone = new Promise(r => child.once('exit', r)); let port = 0;
  for (let i = 0; i < 150 && !port; i++) { await sleep(100); try { port = +fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { /* not started yet */ } }
  if (!port) { child.kill(); throw new Error('BROWSER_START'); }
  const target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
  let id = 0; const waiting = new Map(), problems = [], requests = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { const w = waiting.get(d.id); waiting.delete(d.id); d.error ? w?.[1](new Error(d.error.message)) : w?.[0](d.result); return; }
    if (d.method === 'Runtime.exceptionThrown') problems.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
    if (d.method === 'Network.requestWillBeSent') requests.push(d.params.request.url);
  };
  ws.onclose = () => { for (const [, bad] of waiting.values()) bad(new Error('BROWSER_CLOSED')); waiting.clear(); };
  const send = (method, params = {}) => new Promise((ok, bad) => { waiting.set(++id, [ok, bad]); ws.send(JSON.stringify({ id, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  if (init) await send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  const run = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
  const until = async (expression, ms = 8000) => { const end = Date.now() + ms; let last; for (;;) { try { last = await run(expression); if (last) return last; } catch (e) { last = e.message; } if (Date.now() > end) throw new Error(`Not reached in ${ms} ms: ${expression} (last: ${last})`); await sleep(40); } };
  const CODES = { Enter: 13, Escape: 27, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 };
  const key = async k => { const p = { key: k, code: k, windowsVirtualKeyCode: CODES[k] }; await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...p }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); };
  return { profile, problems, requests, send, run, until, key, goto: u => send('Page.navigate', { url: u ?? url }),
    /** 'power': the process is ended at once, as when the TV loses power. */
    async close(how = 'normal') { if (how === 'power') child.kill('SIGKILL'); else await send('Browser.close').catch(() => undefined); await Promise.race([gone, sleep(5000)]); if (child.exitCode === null && child.signalCode === null) { child.kill('SIGKILL'); await gone; } } };
}
