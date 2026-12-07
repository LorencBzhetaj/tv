// node cdp.mjs <localPort> <expression>   (evaluates in the page, awaits promises, prints JSON)
// node cdp.mjs <localPort> --metrics      (prints the page's Performance.getMetrics counters as JSON)
// Every call is bounded (LORI_CDP_TIMEOUT_MS, default 300 s; a closed socket fails at once), so a dropped
// SDB forward or a hung page ends the call with exit 2 instead of blocking a soak (2026-12-07: 2.9 h hang).
const [port, expr] = process.argv.slice(2);
const limitMs = Number(process.env.LORI_CDP_TIMEOUT_MS) || 300000;
const fail = msg => { console.error(msg); process.exit(2); };
const guard = setTimeout(() => fail(`cdp timeout after ${limitMs} ms`), limitMs);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(15000) })).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let id = 0; const pending = new Map();
ws.onmessage = m => { const d = JSON.parse(m.data); pending.get(d.id)?.(d); pending.delete(d.id); };
ws.onclose = () => fail('cdp socket closed before the reply');
const call = (method, params = {}) => new Promise(resolve => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
let out;
if (expr === '--metrics') {
  await call('Performance.enable');
  const r = await call('Performance.getMetrics');
  out = Object.fromEntries((r.result?.metrics ?? []).map(x => [x.name, x.value]));
  await call('Performance.disable');
} else {
  const reply = await call('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 240000 });
  out = reply.result?.result?.value ?? reply.result?.exceptionDetails ?? reply;
}
console.log(JSON.stringify(out, null, 1));
clearTimeout(guard); ws.onclose = null; ws.close();
