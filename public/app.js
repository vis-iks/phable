import { PartyClient, screenInfo, getPxPerMm, setPxPerMm } from './lib/client.js';
import { Surface } from './lib/surface.js';

const $ = (s) => document.querySelector(s);
const ui = $('#ui'), canvas = $('#c'), menu = $('#menu');
const client = new PartyClient();
const surface = new Surface(canvas, client);
window.pt = client; // handy for debugging in devtools
let mod = null, modId = null, gameStartedOnce = false;
const params = new URLSearchParams(location.search);

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const qrSvg = (text) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 6, margin: 0, scalable: true }); };
const joinUrl = (code) => `${location.origin}/?room=${code}`;

// ---------------------------------------------------------------- home
function home() {
  ui.innerHTML = `<div class="wrap">
    <h1>🎉 PartyTable</h1>
    <p class="mut">Party games where phones become one big shared screen.</p>
    <div class="card"><h2>Join a room</h2>
      <div class="row"><input id="code" type="text" placeholder="CODE" maxlength="4" autocapitalize="characters"><button id="join">Join</button></div></div>
    <div class="card"><h2>Start a room</h2>
      <button id="host">📺 Main screen (TV / laptop) — phones join by QR</button>
      <button id="table" class="ghost">📱 Phones only — lay them on the table</button>
      <label class="mut" style="display:flex;gap:8px;align-items:flex-start"><input id="lan" type="checkbox" ${localStorage.getItem('lan') === '1' ? 'checked' : ''} style="margin-top:4px">
        <span><b style="color:var(--fg)">⚡ LAN mode</b> — lowest latency, but <b>everyone must be on the same wifi</b> (not for 4G/5G: leave it off there). This device runs the game; keep this tab open &amp; in the foreground.</span></label></div></div>`;
  $('#join').onclick = () => start({ room: $('#code').value });
  const lan = () => { const on = $('#lan').checked; localStorage.setItem('lan', on ? '1' : '0'); return on; };
  $('#host').onclick = () => (lan() ? startLan('screen') : start({ create: 'screen' }));
  $('#table').onclick = () => (lan() ? startLan('phones') : start({ create: 'phones' }));
}

async function start(extra, transport) {
  try {
    await client.connect({ type: 'hello', screen: screenInfo(), name: localStorage.getItem('name') || '', ...extra }, transport);
  } catch (e) { alert(e.message); return; }
  const q = new URLSearchParams(location.search); q.set('room', client.me.code);
  history.replaceState(null, '', '?' + q);
  render();
}
/** LAN mode: this tab hosts the Room (authoritative); phones connect over WebRTC with relay fallback. */
async function startLan(mode) {
  try {
    const { HostSession } = await import('./lib/host.js');
    const hs = (window.hostSession = new HostSession());
    await hs.open(mode);
    await start({}, hs.loopback);
  } catch (e) { alert('LAN mode failed: ' + e.message); }
}
client.on('close', () => { toast?.remove(); toast = null; ui.style.display = 'block'; ui.innerHTML = '<div class="wrap"><h1>Disconnected</h1><button onclick="location.reload()">Reconnect</button></div>'; canvas.style.display = menu.style.display = 'none'; });
client.on('lobby', () => { if (!client.game) render(); else refreshMenu(); });
// mobile networks drop all the time: say so, keep the game on screen, and resume the same seat automatically
let toast = null;
const showToast = (text) => {
  if (!toast) { toast = document.createElement('div'); toast.style.cssText = 'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:20;padding:6px 14px;border-radius:99px;background:#d64545;color:#fff;font:600 14px system-ui;pointer-events:none'; document.body.appendChild(toast); }
  toast.textContent = text;
};
client.on('reconnecting', () => showToast('📶 Connection lost — reconnecting…'));
client.on('reconnected', () => { toast?.remove(); toast = null; lastLobbyKey = ''; render(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) client.wake(); });
addEventListener('online', () => client.wake());
client.on('state', () => render());
client.on('notice', (m) => alert(m.message));
addEventListener('resize', () => { surface.resize(); client.send('screen', screenInfo()); });

// ---------------------------------------------------------------- lobby
let lastLobbyKey = '';
function render() {
  const L = client.lobby; if (!L) return;
  if (client.game) return enterGame();
  leaveGame();
  const key = JSON.stringify([L, client.layout.slot]);
  if (key === lastLobbyKey && ui.dataset.view === 'lobby') return;     // avoid clobbering inputs
  lastLobbyKey = key; ui.dataset.view = 'lobby';
  const isOwner = L.owner === client.me.id, isScreen = client.me.role === 'screen';
  const url = joinUrl(L.code);
  const games = L.games.map((g) => `<button data-game="${g.id}" ${isOwner ? '' : 'disabled'}>${esc(g.name)}<div class="mut" style="color:#000a;font-weight:400">${esc(g.blurb)}</div>${g.needs ? `<div class="mut" style="color:#000c;font-weight:600">${esc(g.needs)}</div>` : ''}</button>`).join('');
  const players = L.players.map((p) => `<span class="chip" style="${p.away ? 'opacity:.45' : ''}"><span class="dot" style="background:${p.color}"></span>${esc(p.name)}${p.away ? ' · reconnecting' : ''}</span>`).join('') || '<span class="mut">Waiting for players…</span>';
  let html = `<div class="wrap">`;
  if (window.hostSession) html += `<div class="card"><h2>⚡ LAN mode</h2><div class="mut">This device is running the game. Keep this tab open and in the foreground.</div></div>`;
  if (isScreen) {
    html += `<h1>Join on your phone</h1><div id="qr">${qrSvg(url)}</div><div class="code">${L.code}</div><div class="mut" style="text-align:center">${esc(location.host)}</div>`;
  } else {
    html += `<h1>Room ${L.code}</h1>`;
  }
  html += `<div class="card"><h2>Players (${L.players.length})</h2><div class="row">${players}</div></div>`;
  html += `<div class="card"><h2>Connection</h2><div id="net" class="mut">${netLabel()}</div></div>`;
  if (!isScreen) html += phoneSetup(L, url);
  html += `<div class="card"><h2>${isOwner ? 'Pick a game' : 'Waiting for host to pick a game'}</h2>${games}</div></div>`;
  ui.innerHTML = html; ui.style.display = 'block'; canvas.style.display = menu.style.display = 'none';
  ui.querySelectorAll('[data-game]').forEach((b) => (b.onclick = () => { requestFs(); client.send('startGame', { id: b.dataset.game }); }));
  wirePhoneSetup(L);
}

/** What kind of path the game traffic takes, in words a player understands. Refreshed while the lobby is open. */
function netLabel() {
  const host = location.hostname, local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)|\.local$/.test(host);
  const kind = window.hostSession ? 'This device is the host (LAN mode)' : client.p2p ? (client.transportKind === 'rtc' ? 'Direct to host (LAN mode)' : 'Via relay (LAN mode, direct link unavailable)') : local ? 'Local server' : 'Cloud server';
  const rtt = client.rtt > 0 ? ` · ${client.rtt.toFixed(0)} ms` : '';
  const warn = window.isSecureContext ? '' : '<br>⚠ Not https: this browser may let the screen sleep during play. Raise the screen timeout in phone settings.';
  return esc(kind) + rtt + warn;
}
setInterval(() => { const el = document.getElementById('net'); if (el) el.innerHTML = netLabel(); }, 2000);

function phoneSetup(L, url) {
  if (L.mode === 'screen') {
    return `<div class="card"><h2>You</h2><input id="name" type="text" maxlength="14" value="${esc(L.players.find((p) => p.id === client.me.id)?.name || '')}"><div class="mut">Your phone is a controller. Eyes on the big screen!</div></div>`;
  }
  const { cols, rows } = L.layout;
  let cells = '';
  for (let i = 0; i < cols * rows; i++) {
    const id = L.slots[i], p = L.players.find((p) => p.id === id);
    cells += `<div class="slot ${p ? 'full' : ''} ${id === client.me.id ? 'me' : ''}" data-slot="${i}" style="${p ? `border-color:${p.color}` : ''}">${p ? esc(p.name) + (id === client.me.id ? '<br>(you)' : '') : ''}</div>`;
  }
  const ppm = getPxPerMm();
  return `
    <div class="card"><h2>You</h2><input id="name" type="text" maxlength="14" value="${esc(L.players.find((p) => p.id === client.me.id)?.name || '')}"></div>
    <div class="card"><h2>Table layout</h2>
      <div class="mut">Arrange phones in this pattern. Tap a slot to move yourself there.</div>
      <div class="row">
        <button class="ghost" data-layout="row">Row ↔</button><button class="ghost" data-layout="col">Column ↕</button>
        <button class="ghost" data-layout="2x2">2 × 2</button><button class="ghost" data-layout="3x2">3 × 2</button></div>
      <div class="slots" style="grid-template-columns:repeat(${cols},1fr);max-width:${Math.min(cols * 90, 520)}px">${cells}</div>
      <label class="mut">Gap between phones: <span id="gapv">${L.gap}</span> mm<input id="gap" type="range" min="0" max="30" value="${L.gap}" style="width:100%"></label></div>
    <div class="card"><h2>Calibrate this phone</h2>
      <div class="mut">Hold a bank card against the screen and slide until the bar is exactly as wide as the card (85.6 mm). This makes motion line up between different phones.</div>
      <div id="cardbar" style="height:14px;background:var(--acc);border-radius:3px;width:${85.6 * ppm}px;max-width:100%"></div>
      <input id="ppm" type="range" min="3" max="9" step="0.05" value="${ppm}" style="width:100%"></div>
    <div class="card"><h2>Invite more phones</h2><div id="qr">${qrSvg(url)}</div></div>`;
}

function wirePhoneSetup(L) {
  const name = $('#name');
  if (name) name.onchange = () => { localStorage.setItem('name', name.value); client.send('name', { name: name.value }); };
  ui.querySelectorAll('[data-layout]').forEach((b) => (b.onclick = () => {
    const v = b.dataset.layout;
    if (v === 'row' || v === 'col') client.send('layout', { auto: v });
    else { const [c, r] = v.split('x').map(Number); client.send('layout', { cols: c, rows: r }); }
  }));
  ui.querySelectorAll('[data-slot]').forEach((s) => (s.onclick = () => client.send('swap', { to: +s.dataset.slot })));
  const gap = $('#gap'); if (gap) gap.onchange = () => client.send('gap', { gap: +gap.value });
  const ppm = $('#ppm');
  if (ppm) {
    ppm.oninput = () => { $('#cardbar').style.width = 85.6 * ppm.value + 'px'; };
    ppm.onchange = () => { setPxPerMm(+ppm.value); client.send('screen', screenInfo()); };
  }
}

// ---------------------------------------------------------------- game
async function enterGame() {
  if (modId !== client.game) {
    const id = client.game; modId = id; mod = null;
    mod = await import(`/games/${id}.js`);
    if (!gameStartedOnce) { gameStartedOnce = true; requestAnimationFrame(loop); }
  }
  ui.style.display = 'none'; ui.dataset.view = ''; lastLobbyKey = '';
  canvas.style.display = 'block'; refreshMenu();
}
function leaveGame() { modId = null; mod = null; }
function refreshMenu() { menu.style.display = client.lobby?.owner === client.me.id ? 'block' : 'none'; }
menu.onclick = () => { if (confirm('End game?')) client.send('endGame'); };

function loop() {
  requestAnimationFrame(loop);
  frames++; const tn = performance.now(); if (tn - lastFpsT >= 1000) { fps = frames; frames = 0; lastFpsT = tn; }
  if (!mod || !client.state || !client.game) return;
  const now = client.now();
  if (surface.view) {
    const ctx = surface.begin();
    haptics(client.state);
    mod.draw(ctx, { state: client.state, stateAt: client.stateAt, world: surface.world, now, me: client.me.id, surface, history: client.history, touches: touchList(), delay: client.interpDelay(), client });
  } else drawController(surface.begin());
}

// phones in screen mode (or spectators) have no view of the world: show a pad.
function drawController(ctx) {
  const d = surface.dpr;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  if (mod.drawController) return mod.drawController(ctx, { state: client.state, w: innerWidth, h: innerHeight, color: client.me.color, now: client.now() });
  ctx.fillStyle = client.me.color + '33'; ctx.fillRect(0, 0, innerWidth, innerHeight);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.font = 'bold 28px system-ui';
  ctx.fillText(mod.hint || 'Play!', innerWidth / 2, innerHeight / 2);
  ctx.font = '14px system-ui'; ctx.fillStyle = '#fff9';
  ctx.fillText(client.layout.slot < 0 && client.lobby?.mode === 'phones' ? 'spectating (no free slot)' : 'look at the big screen', innerWidth / 2, innerHeight / 2 + 30);
}

// ---------------------------------------------------------------- input
// Multi-touch: every pointer has its own track. Games get `id` in the event and can read `touches` in draw().
const tracks = new Map();          // pointerId -> [{x,y,t}]
const lastMoveAt = new Map();
function norm(px, py) {
  if (surface.view) {
    const p = surface.toWorld(px, py), W = surface.world;
    return { wx: p.x, wy: p.y, u: p.x / W.w, v: p.y / W.h, scale: 1 / surface.pxPerMm };
  }
  return { wx: 0, wy: 0, u: px / innerWidth, v: py / innerHeight, scale: 1 / getPxPerMm() };
}
function send(type, ev) {
  if (!mod?.pointer) return;
  const tr = tracks.get(ev.pointerId) || [];
  const n = norm(ev.clientX, ev.clientY);
  let vx = 0, vy = 0;
  if (type === 'up' && tr.length > 1) {
    const a = tr[Math.max(0, tr.length - 5)], b = tr[tr.length - 1], dt = Math.max(16, b.t - a.t) / 1000;
    vx = ((b.x - a.x) / dt) * n.scale; vy = ((b.y - a.y) / dt) * n.scale;
  }
  const msg = mod.pointer({ type, id: ev.pointerId, ...n, vx, vy });
  if (msg) client.sendInput(msg, type === 'move');     // moves are loss-tolerant (unreliable channel); down/up are not
}
/** Active touches in world mm (only meaningful when this device has a view). */
function touchList() {
  const out = [];
  if (!surface.view) return out;
  for (const [id, tr] of tracks) { const l = tr[tr.length - 1]; const w = surface.toWorld(l.x, l.y); out.push({ id, x: w.x, y: w.y }); }
  return out;
}
canvas.addEventListener('pointerdown', (e) => {
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  tracks.set(e.pointerId, [{ x: e.clientX, y: e.clientY, t: performance.now() }]);
  send('down', e);
});
canvas.addEventListener('pointermove', (e) => {
  const tr = tracks.get(e.pointerId); if (!tr) return;
  for (const c of e.getCoalescedEvents?.() || [e]) tr.push({ x: c.clientX, y: c.clientY, t: c.timeStamp || performance.now() });
  while (tr.length > 12) tr.shift();
  const now = performance.now(), gap = mod?.moveInterval ?? 40;
  if (now - (lastMoveAt.get(e.pointerId) || 0) >= gap) { lastMoveAt.set(e.pointerId, now); send('move', e); }
});
const endTouch = (e) => { if (!tracks.has(e.pointerId)) return; send('up', e); tracks.delete(e.pointerId); };
canvas.addEventListener('pointerup', endTouch);
canvas.addEventListener('pointercancel', endTouch);

// Haptics: hits carry a world position, so only the phone whose screen contains the impact buzzes.
let lastHitT = 0;
function haptics(state) {
  if (!state.hits || !surface.view || !navigator.vibrate) return;
  for (const h of state.hits) {
    if (h.t <= lastHitT) continue;
    lastHitT = Math.max(lastHitT, h.t);
    if (surface.visible(h.x, h.y, 4) && h.s > 0.25) navigator.vibrate(Math.round(10 + h.s * 25));
  }
}

// ---------------------------------------------------------------- debug HUD (?debug=1, or tap the corner 5x)
let hud = null, fps = 0, frames = 0, lastFpsT = performance.now(), prevBytes = 0, prevMsgs = 0;
function toggleHud(on = !hud) {
  if (!on) { hud?.remove(); hud = null; return; }
  hud = document.createElement('pre');
  hud.style.cssText = 'position:fixed;bottom:4px;left:4px;z-index:9;margin:0;padding:4px 6px;font:11px/1.25 ui-monospace,monospace;background:#000b;color:#7CFC9A;border-radius:6px;pointer-events:none;white-space:pre';
  document.body.appendChild(hud);
}
setInterval(() => {
  if (!hud) return;
  const a = client.arrival, b = client.bytes, m = client.msgs, r = (b - prevBytes) / 1, n = m - prevMsgs; prevBytes = b; prevMsgs = m;
  hud.textContent = [
    `link   ${client.transportKind}${window.hostSession ? '  peers: ' + (window.hostSession.linkKinds().join(',') || '-') : ''}`,
    `rtt    ${client.rtt.toFixed(0)} ms (min ${client.rttMin.toFixed(0)}, jit ${client.rttJitter.toFixed(1)})`,
    `clock  ${client.offset.toFixed(1)} ms`,
    `snap   ${(1000 / a.mean).toFixed(0)} Hz  jit ${a.jitter.toFixed(1)} ms`,
    `delay  ${client.interpDelay()} ms room-wide${client.syncWho ? ' (set by ' + client.syncWho + ')' : ''}  mine ${Math.round(client.ownNeed())}`,
    `rx     ${n} msg/s  ${(r / 1024).toFixed(1)} KB/s`,
    `fps    ${fps}   ack ${client.ack}/${client.seq}`,
  ].join('\n');
}, 1000);
let cornerTaps = [];
addEventListener('pointerdown', (e) => {
  if (e.clientX > 40 || e.clientY > 40 || !client.me) return;
  const t = performance.now(); cornerTaps = cornerTaps.filter((x) => t - x < 1500); cornerTaps.push(t);
  if (cornerTaps.length >= 5) { cornerTaps = []; toggleHud(); }
}, true);
if (params.get('debug')) toggleHud(true);

function requestFs() {
  try { document.documentElement.requestFullscreen?.(); } catch {}
  try { navigator.wakeLock?.request('screen').catch(() => {}); } catch {}
}

if (params.get('room')) { home(); $('#code').value = params.get('room'); start({ room: params.get('room') }); } else home();
