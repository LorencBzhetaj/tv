// node cdp.mjs <localPort> <expression>   (evaluates in the page, awaits promises, prints JSON)
const [port, expr] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
const reply = await new Promise(resolve => {
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) resolve(d); };
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true, timeout: 240000 } }));
});
console.log(JSON.stringify(reply.result?.result?.value ?? reply.result?.exceptionDetails ?? reply, null, 1));
ws.close();
