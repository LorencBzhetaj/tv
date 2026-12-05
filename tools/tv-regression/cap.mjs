// node cap.mjs <localPort> <out.png>  — Page.captureScreenshot of the app's page (what the app renders)
import fs from 'node:fs';
const [port, out] = process.argv.slice(2);
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
const reply = await new Promise(resolve => { ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id === 1) resolve(d); }; ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } })); });
if (reply.result?.data) { fs.writeFileSync(out, Buffer.from(reply.result.data, 'base64')); console.log('saved', out); } else console.log(JSON.stringify(reply).slice(0, 300));
ws.close();
