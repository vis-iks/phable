// Effects channel: games push short-lived, timestamped events into `state.fx`; every phone plays them at the right time
// (sound, particles, screen shake), only on the phone(s) near (x, y), or everywhere when there is no position.
//   fx(state, 'goal', now, { x, y, s: 1 })      kinds are free-form strings the client juice kit knows (see public/lib/juice.js, sfx.js)
export function fx(state, kind, now, { x, y, s = 1, c } = {}) {
  const list = (state.fx ||= []);
  list.push({ k: kind, t: now, s: +s.toFixed(2), ...(x === undefined ? {} : { x: Math.round(x), y: Math.round(y) }), ...(c ? { c } : {}) });
  state.fx = list.filter((e) => now - e.t < 1500).slice(-16);
}
/** Drop expired events (call from tick so the list does not keep resending an unchanged state). */
export function fxPrune(state, now) {
  if (state.fx && state.fx.some((e) => now - e.t >= 1500)) state.fx = state.fx.filter((e) => now - e.t < 1500);
}
