const [host, channel] = process.argv.slice(2); const t0 = Date.now(); const log = [];
const open = who => new Promise(res => { const ws = new WebSocket(`ws://${host}:8001/api/v2/channels/${channel}?name=${Buffer.from(who).toString('base64')}`);
  ws.onopen = () => { log.push({ who, t: Date.now() - t0, open: true }); res(ws); };
  ws.onmessage = m => { let j; try { j = JSON.parse(m.data); } catch { j = { raw: String(m.data).slice(0, 80) }; } log.push({ who, t: Date.now() - t0, event: j.event, data: JSON.stringify(j.data ?? null).slice(0, 200) }); };
  ws.onclose = e => log.push({ who, t: Date.now() - t0, close: e.code }); ws.onerror = () => log.push({ who, error: true }); });
const a = await open('A'), b = await open('B');
setTimeout(() => a.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'lori.ping', to: 'broadcast', data: 'from-A' } })), 800);
setTimeout(() => a.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'lori.ping', to: 'all', data: 'to-all' } })), 1200);
setTimeout(() => { a.close(); b.close(); setTimeout(() => { console.log(JSON.stringify(log)); process.exit(0); }, 300); }, 3500);
