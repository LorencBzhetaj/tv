// LORI Remote Probe (feasibility only). Joins the local Multiscreen channel as the TV-side party,
// records every event in window.__probe for CDP, and echoes 'lori.ping' back as 'lori.pong'.
(function () {
  var log = document.getElementById('log'), t0 = Date.now(), out = window.__probe = { events: [] };
  function note(o) { o.t = Date.now() - t0; out.events.push(o); log.textContent = out.events.map(function (e) { return JSON.stringify(e); }).join('\n'); }
  function join(host) {
    var url = 'ws://' + host + ':8001/api/v2/channels/com.lori.remote.probe?name=' + btoa('LORI TV');
    var ws; try { ws = new WebSocket(url); } catch (e) { note({ host: host, thrown: String(e && e.name) }); return; }
    out.ws = ws;
    ws.onopen = function () { note({ host: host, open: true }); };
    ws.onerror = function () { note({ host: host, error: true }); };
    ws.onclose = function (e) { note({ host: host, close: e.code }); };
    ws.onmessage = function (m) {
      var j; try { j = JSON.parse(m.data); } catch (e) { j = { raw: String(m.data).slice(0, 80) }; }
      var clients = j.data && j.data.clients ? j.data.clients.map(function (c) { return { isHost: c.isHost, name: c.attributes && c.attributes.name ? atob(c.attributes.name) : null }; }) : undefined;
      note({ event: j.event, from: j.from || undefined, data: typeof j.data === 'string' ? j.data : undefined, clients: clients, message: j.data && j.data.message });
      if (j.event === 'lori.ping') ws.send(JSON.stringify({ method: 'ms.channel.emit', params: { event: 'lori.pong', to: j.from || 'broadcast', data: 'pong:' + j.data } }));
    };
  }
  join('127.0.0.1');
})();
