// STRICT AVPlay mock enforcing Samsung's documented state table; an illegal call throws
// InvalidStateError. Shared by the controller and resolver suites. Mock evidence only.
export function strictAvPlay(clock, behaviour = {}) {
  let native = 'NONE', listener = {}, time = 0, url = null, frozen = false;
  const calls = [];
  const fail = name => { const e = new Error(`${name} in ${native}`); e.name = 'InvalidStateError'; throw e; };
  const av = {
    getState: () => native,
    open(u) { calls.push(`open ${u}`); if (native !== 'NONE') fail('open'); if (behaviour.openThrows?.(u)) { const e = new Error('bad'); e.name = 'PLAYER_ERROR_INVALID_URI'; throw e; } url = u; time = 0; frozen = !!behaviour.frozenFrom?.(u); native = 'IDLE'; },
    setListener(l) { if (native !== 'IDLE') fail('setListener'); listener = l; },
    setDisplayRect() { if (native === 'NONE') fail('setDisplayRect'); },
    setDisplayMethod() {},
    prepareAsync(ok, bad) {
      if (native !== 'IDLE') fail('prepareAsync');
      calls.push('prepare');
      const mode = behaviour.prepare?.(url) ?? 'ready';
      if (mode === 'hang') return;
      clock.set(() => {
        if (native !== 'IDLE') return;
        if (mode === 'error') bad(behaviour.prepareError?.(url) ?? { name: 'PLAYER_ERROR_CONNECTION_FAILED' }); else { native = 'READY'; ok(); }
      }, behaviour.prepareMs ?? 200);
    },
    play() { if (native !== 'READY' && native !== 'PAUSED') fail('play'); native = 'PLAYING'; },
    pause() { if (native !== 'PLAYING') fail('pause'); native = 'PAUSED'; },
    stop() { if (!['IDLE', 'READY', 'PLAYING', 'PAUSED'].includes(native)) fail('stop'); native = 'IDLE'; },
    close() { calls.push('close'); if (behaviour.closeStuck) return; native = 'NONE'; },
    seekTo(ms, ok) { if (!['READY', 'PLAYING', 'PAUSED'].includes(native)) fail('seekTo'); time = ms; calls.push(`seek ${ms}`); clock.set(ok, 20); },
    getCurrentTime: () => time,
    getDuration: () => behaviour.duration ?? 600000,
    getTotalTrackInfo: () => behaviour.tracks ?? [{ type: 'AUDIO', index: 0, extra_info: 'en' }, { type: 'AUDIO', index: 1, extra_info: 'sq' }, { type: 'TEXT', index: 2, extra_info: 'en' }],
    setSelectTrack(type, index) { calls.push(`track ${type} ${index}`); },
    setSilentSubtitle(silent) { calls.push(`silent ${silent}`); },
  };
  return {
    av, calls,
    native: () => native,
    url: () => url,
    freeze(v = true) { frozen = v; },
    emit(name, ...args) { listener[name]?.(...args); },
    staleListener: () => listener,
    tickMedia(ms) { if (native === 'PLAYING' && !frozen) { time += ms; listener.oncurrentplaytime?.(time); } },
  };
}
export async function run(clock, mock, ms) { for (let t = 0; t < ms; t += 250) { mock.tickMedia(250); await clock.advance(250); } }
