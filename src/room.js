import { computeLayout, chainOrder } from './layout.js';
import { ROTS } from '../public/shared/xform.js';
import { games } from './games/index.js';
import { encodeFrame, sameFrame } from '../public/shared/frames.js';

/** Hard limits. A room is public-facing code: every number a client sends is untrusted. */
export const LIMITS = { devices: 12, name: 14 };
const GRACE_MS = 45000;                       // a dropped phone keeps its seat this long (mobile networks drop constantly)
const DEAD_LINK = { readyState: 3, send() {} };
const randomToken = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
import { PLAYER_COLORS } from '../public/shared/palette.js';
const COLORS = PLAYER_COLORS;

/**
 * A Room holds devices and one running game.
 *  mode 'screen' : one big screen (role 'screen') + phones as controllers.
 *  mode 'phones' : phones only. Phones are placed in grid slots and together form ONE surface.
 * In both modes games see the same thing: a `world` (mm) and per-device `views` onto it.
 */
export class Room {
  constructor(code, mode, onEmpty, { onError } = {}) {
    this.onError = onError;
    this.code = code;
    this.mode = mode;
    this.onEmpty = onEmpty;
    this.devices = new Map();          // id -> device
    this.layout = { cols: 1, rows: 1, auto: 'row', align: 'center', free: false };
    this.place = {};                   // free layout: device id -> {x,y} (mm, top-left of its footprint)
    this.layoutVersion = 0;            // bumped whenever views change (games cache derived geometry on it)
    this.slots = [];                   // slot index -> device id | null
    this.gap = 12;                     // mm of bezel/table between phones
    this.world = { w: 0, h: 0 };
    this.owner = null;
    this.game = null;                  // game definition
    this.state = null;                 // game state, synced to everyone
    this.data = {};                    // game-private server state (physics world etc.), never synced
    this._lastSent = '';
    this._timer = null;
    this._last = Date.now();
    this._nextId = 1;
  }

  now() { return Date.now(); }

  get phones() { return [...this.devices.values()].filter((d) => d.role === 'phone'); }
  /** Phones in table order (slot order), spectators last. Games use this as the player list. */
  get players() {
    const rank = (d) => (d.slot >= 0 ? d.slot : 1e6 + d.n);
    return this.phones.sort((a, b) => rank(a) - rank(b));
  }
  get surfaceDevices() {
    if (this.mode === 'screen') return [...this.devices.values()].filter((d) => d.role === 'screen');
    return this.phones.filter((d) => d.slot >= 0);
  }

  // ---- membership -------------------------------------------------------------------
  join(ws, { role, name, screen }) {
    if (this.devices.size >= LIMITS.devices) return null;
    const id = 'd' + this._nextId++;
    const n = this._nextId;
    const phoneCount = this.phones.length;
    const dev = {
      id, n, ws, role,
      name: cleanName(name) || (role === 'screen' ? 'Screen' : `Player ${phoneCount + 1}`),
      color: COLORS[(n - 1) % COLORS.length],
      size: toMm(screen), rot: 0, slot: -1, token: randomToken(), away: false, need: 0,
    };
    this.devices.set(id, dev);
    if (!this.owner || (this.mode === 'screen' && role === 'screen')) this.owner = id;
    this.rebuildSlots();
    this.send(dev, 'welcome', { id, code: this.code, mode: this.mode, role, color: dev.color, token: dev.token });
    if (this.rd !== undefined) this.send(dev, 'sync', { rd: Math.round(this.rd), who: this.rdWho || '' });
    this.broadcastLobby();
    this.pushLayouts();
    if (this.game) this.sendState(dev, true);
    return dev;
  }

  /** Connection lost (not a deliberate leave): keep the seat for a while so the phone can resume it. */
  disconnect(dev, ws) {
    if (dev.ws !== ws || !this.devices.has(dev.id)) return;     // already replaced by a resumed connection / gone
    dev.ws = DEAD_LINK; dev.away = true;
    clearTimeout(dev.timer); dev.timer = setTimeout(() => this.leave(dev), GRACE_MS);
    this.broadcastLobby();
  }
  /** A phone came back with its session token: re-attach the new socket to the same seat. */
  resume(ws, id, token, screen) {
    const dev = this.devices.get(id);
    if (!dev || dev.token !== token) return null;
    clearTimeout(dev.timer);
    try { if (dev.ws !== DEAD_LINK) dev.ws.close?.(); } catch {}
    dev.ws = ws; dev.away = false;
    if (screen) { dev.size = toMm(screen); this.rebuildSlots(); this.game?.onLayout?.(this); }
    this.send(dev, 'welcome', { id, code: this.code, mode: this.mode, role: dev.role, color: dev.color, token: dev.token, resumed: true });
    this.broadcastLobby(); this.pushLayouts();
    if (this.rd !== undefined) this.send(dev, 'sync', { rd: Math.round(this.rd), who: this.rdWho || '' });
    if (this.game) this.sendState(dev);
    return dev;
  }

  leave(dev) {
    clearTimeout(dev.timer);
    this.devices.delete(dev.id); delete this.place[dev.id];
    if (this.owner === dev.id) {
      const next = this.mode === 'screen' ? [...this.devices.values()].find((d) => d.role === 'screen') : this.phones[0];
      this.owner = next ? next.id : null;
    }
    if (this.devices.size === 0) { this.stopGame(); this.onEmpty?.(); return; }
    // a phone physically removed from a row: close the gap
    if (this.layout.auto || this.layout.free) this.slots = this.slots.filter((s) => s && s !== dev.id);
    this.rebuildSlots();
    this.game?.onLeave?.(this, dev);
    this.broadcastLobby();
    this.pushLayouts();
  }

  // ---- layout ---------------------------------------------------------------------
  /** Keep `slots` consistent with the current devices and grid shape. */
  rebuildSlots() {
    const phones = this.phones.sort((a, b) => a.n - b.n);
    if (this.mode === 'screen') {
      phones.forEach((p) => (p.slot = -1));
      this.layout = { cols: 1, rows: 1, auto: null, align: 'center', free: false };
      this.slots = [this.owner];
    } else if (this.layout.free) {
      const ids = new Set(phones.map((p) => p.id));
      const cur = this.slots.filter((s) => s && ids.has(s));
      for (const p of phones) if (!cur.includes(p.id)) cur.push(p.id);
      this.slots = cur;
      this.layout = { ...this.layout, cols: Math.max(cur.length, 1), rows: 1, auto: null };
    } else {
      const ids = new Set(phones.map((p) => p.id));
      if (this.layout.auto) {
        const cur = this.slots.filter((s) => s && ids.has(s));
        for (const p of phones) if (!cur.includes(p.id)) cur.push(p.id);
        this.slots = cur;
        const n = Math.max(cur.length, 1);
        if (this.layout.auto === 'row') this.layout = { ...this.layout, cols: n, rows: 1, auto: 'row' };
        else this.layout = { ...this.layout, cols: 1, rows: n, auto: 'col' };
      } else {
        const size = this.layout.cols * this.layout.rows;
        const cur = Array.from({ length: size }, (_, i) => (ids.has(this.slots[i]) ? this.slots[i] : null));
        for (const p of phones) if (!cur.includes(p.id)) { const f = cur.indexOf(null); if (f >= 0) cur[f] = p.id; }
        this.slots = cur;
      }
      phones.forEach((p) => (p.slot = this.slots.indexOf(p.id)));
    }
    const sizes = {};
    for (const d of this.devices.values()) sizes[d.id] = d.size;
    const rots = {};
    for (const d of this.devices.values()) rots[d.id] = this.mode === 'screen' ? 0 : d.rot;
    const out = computeLayout({ ...this.layout, slots: this.slots, sizes, rots, gap: this.mode === 'screen' ? 0 : this.gap, free: this.layout.free && this.mode === 'phones' ? this.place : null });
    this.world = out.world;
    this.views = out.views;
    if (this.layout.free && this.mode === 'phones') {
      // free layouts have no rows: give games an order where each phone neighbours the previous one
      this.slots = chainOrder(out.views);
      phones.forEach((p) => (p.slot = this.slots.indexOf(p.id)));
      for (const id of this.slots) this.place[id] = { x: out.views[id].x, y: out.views[id].y };      // keep placements normalised
    }
    this.layoutVersion++;
  }

  setLayout(dev, msg) {
    if (this.mode !== 'phones') return;
    const align = this.layout.align;
    if (msg.free === true) {
      // switch to free placement, starting from where the grid currently puts everyone
      this.place = Object.fromEntries(Object.entries(this.views).map(([id, v]) => [id, { x: v.x, y: v.y }]));
      this.layout = { ...this.layout, free: true, auto: null };
    } else if (msg.auto === 'row' || msg.auto === 'col') this.layout = { ...this.layout, auto: msg.auto, free: false };
    else {
      const cols = clamp(finite(msg.cols, 1) | 0, 1, 6), rows = clamp(finite(msg.rows, 1) | 0, 1, 6);
      const keep = this.slots.filter(Boolean);
      this.layout = { cols, rows, auto: null, align, free: false };
      this.slots = Array.from({ length: cols * rows }, (_, i) => keep[i] || null);
    }
    this.afterLayoutChange();
  }

  /** Who may change a device's rotation/placement: the device itself, or the room owner on its behalf. */
  target(dev, id) {
    const t = typeof id === 'string' ? this.devices.get(id) : dev;
    return t && t.role === 'phone' && (t === dev || dev.id === this.owner) ? t : null;
  }
  setAlign(dev, align) {
    if (this.mode !== 'phones' || !['start', 'center', 'end'].includes(align)) return;
    this.layout = { ...this.layout, align }; this.afterLayoutChange();
  }
  rotate(dev, msg) {
    const t = this.target(dev, msg.id);
    if (!t || this.mode !== 'phones') return;
    t.rot = Number.isFinite(msg.rot) && ROTS.includes(msg.rot) ? msg.rot : (t.rot + 90) % 360;      // no value: turn clockwise
    this.afterLayoutChange();
  }
  /** Free layout: put a phone's footprint top-left at (x,y) mm. Snapped to 0.5 mm, kept within a sane range. */
  placeDevice(dev, msg) {
    const t = this.target(dev, msg.id);
    if (!t || this.mode !== 'phones' || !this.layout.free || !Number.isFinite(msg.x) || !Number.isFinite(msg.y)) return;
    this.place[t.id] = { x: Math.round(clamp(msg.x, -3000, 3000) * 2) / 2, y: Math.round(clamp(msg.y, -3000, 3000) * 2) / 2 };
    this.afterLayoutChange();
  }

  swapSlots(dev, a, b) {
    if (this.mode !== 'phones' || this.layout.free || this.layout.auto && b >= this.slots.length) return;
    if (b < 0 || b >= this.layout.cols * this.layout.rows) return;
    while (this.slots.length <= Math.max(a, b)) this.slots.push(null);
    [this.slots[a], this.slots[b]] = [this.slots[b], this.slots[a]];
    this.afterLayoutChange();
  }

  afterLayoutChange() {
    this.rebuildSlots();
    this.game?.onLayout?.(this);
    this.broadcastLobby();
    this.pushLayouts();
  }

  pushLayouts() {
    for (const d of this.devices.values()) {
      const view = this.views[d.id] || null;
      const surface = this.surfaceDevices.includes(d);
      this.send(d, 'layout', { world: this.world, view: surface ? view : null, slot: d.slot, cols: this.layout.cols, rows: this.layout.rows });
    }
  }

  /** Is world point (x,y) on some phone's screen (not in a bezel gap)? In screen mode: inside the screen. */
  pointInViews(x, y, margin = 0) {
    if (this.mode === 'screen') return x >= margin && y >= margin && x <= this.world.w - margin && y <= this.world.h - margin;
    return Object.values(this.views).some((v) => x >= v.x + margin && x <= v.x + v.w - margin && y >= v.y + margin && y <= v.y + v.h - margin);
  }
  /**
   * One render delay for the whole surface. Every phone interpolates snapshots `rd` ms behind real time; if each phone
   * chose its own (LTE links differ a lot), a puck crossing a seam would appear at different moments on neighbouring
   * phones. So the SLOWEST screen sets it for everyone. It rises at once (avoid underruns) and falls 10 ms per update.
   */
  updateSync() {
    const surf = this.surfaceDevices.filter((d) => d.need > 0 && !d.away);
    if (!surf.length) return;
    let who = surf[0]; for (const d of surf) if (d.need > who.need) who = d;
    const target = Math.max(40, Math.min(300, who.need));
    this.rd = this.rd === undefined || target > this.rd ? target : Math.max(target, this.rd - 10);
    if (this.rdSent === undefined || Math.abs(this.rd - this.rdSent) >= 4 || this.rdWho !== who.name) {
      this.rdSent = this.rd; this.rdWho = who.name;
      this.broadcast('sync', { rd: Math.round(this.rd), who: who.name });
    }
  }
  notify(message) { const o = this.devices.get(this.owner); if (o) this.send(o, 'notice', { message }); }

  // ---- messaging ---------------------------------------------------------------------
  handle(dev, type, msg) {
    switch (type) {
      case 'bye': return this.leave(dev);
      case 'ping':
        if (Number.isFinite(msg.need) && msg.need > 0) { dev.need = clamp(msg.need, 0, 1000); this.updateSync(); }
        return this.send(dev, 'pong', { t0: Number.isFinite(msg.t0) ? msg.t0 : 0, ts: this.now() }, true);
      case 'screen': dev.size = toMm(msg); this.rebuildSlots(); this.game?.onLayout?.(this); return this.pushLayouts();
      case 'name': dev.name = cleanName(msg.name) || dev.name; return this.broadcastLobby();
      case 'layout': return this.setLayout(dev, msg);
      case 'align': return this.setAlign(dev, msg.align);
      case 'rotate': return this.rotate(dev, msg);
      case 'place': return this.placeDevice(dev, msg);
      case 'gap': this.gap = clamp(finite(msg.gap, 0), 0, 40); return this.afterLayoutChange();
      case 'swap': return this.swapSlots(dev, dev.slot, finite(msg.to, -1) | 0);
      case 'startGame': if (dev.id === this.owner && typeof msg.id === 'string') this.startGame(msg.id); return;
      case 'endGame': if (dev.id === this.owner) this.stopGame(); return;
      case 'input': {
        if (!this.game || dev.role !== 'phone') return;
        msg = cleanInput(msg);
        if (!msg) return;
        // `seq` is monotonic per device. Unreliable (`ur`) moves can arrive out of order: drop stale ones.
        if (msg.seq !== undefined) { if (msg.ur && msg.seq <= (dev.ackSeq ?? -1)) return; dev.ackSeq = Math.max(dev.ackSeq ?? -1, msg.seq); }
        this.guard('input', () => this.game.input?.(this, dev, msg)); return;
      }
    }
  }

  /** Serialise once, send to one device. `unreliable` hints transports that have an unreliable channel. */
  send(dev, type, data, unreliable = false) { this.sendRaw(dev, JSON.stringify({ type, ...data }), unreliable); }
  sendRaw(dev, payload, unreliable = false) {
    if (dev.ws.readyState === 1) dev.ws.send(payload, unreliable ? { unreliable: true } : undefined);
  }
  broadcast(type, data) { const p = JSON.stringify({ type, ...data }); for (const d of this.devices.values()) this.sendRaw(d, p); }

  broadcastLobby() {
    this.broadcast('lobby', {
      code: this.code, mode: this.mode, owner: this.owner, gap: this.gap,
      layout: this.layout, slots: this.slots, world: this.world, views: this.views,
      players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, slot: p.slot, away: p.away, rot: p.rot })),
      game: this.game?.id || null,
      games: Object.values(games).filter((g) => g.modes.includes(this.mode)).map((g) => ({ id: g.id, name: g.name, blurb: g.blurb, needs: g.needs || '' })),
    });
  }

  // ---- game lifecycle ------------------------------------------------------------------
  startGame(id) {
    const g = Object.hasOwn(games, id) ? games[id] : null;
    if (!g || !g.modes.includes(this.mode)) return;
    if (g.minPlayers && this.players.length < g.minPlayers) return this.notify(`${g.name} needs at least ${g.minPlayers} phones.`);
    this.stopGame();
    // a game can ask for a table arrangement ({auto:'row'}) - apply it before the game reads room.world
    if (this.mode === 'phones' && g.layout?.auto && !this.layout.free && this.layout.auto !== g.layout.auto) {
      this.layout = { ...this.layout, auto: g.layout.auto };
      this.rebuildSlots(); this.pushLayouts();
    }
    this.game = g;
    this.state = {};
    this.data = {};
    if (!this.guard('start', () => g.start(this))) return;
    this._last = this.now();
    this._lastSent = ''; this._meta = null; this._lastFrame = null; this._idsKey = null;
    this.broadcastLobby();
    this.broadcastState();
    this._loop(1000 / (g.hz || 30));
  }

  /** Drift-corrected loop: setInterval rounds to whole ms and drifts, which shows up as jitter at 60 Hz. */
  _loop(period) {
    const gen = (this._gen = (this._gen || 0) + 1);
    let next = performance.now() + period;
    const step = () => {
      if (gen !== this._gen || !this.game) return;
      this.tick();
      next += period;
      const wait = next - performance.now();
      if (wait < -period * 4) next = performance.now();            // fell far behind: don't spiral
      this._timer = setTimeout(step, Math.max(0, wait));
    };
    this._timer = setTimeout(step, period);
  }

  stopGame() {
    clearTimeout(this._timer); this._gen = (this._gen || 0) + 1;
    this._meta = null; this._lastFrame = null;
    this.game = null; this.state = null; this.data = {}; this._lastSent = '';
    this.broadcast('state', { game: null, state: null, t: this.now() });
    this.broadcastLobby();
  }

  tick() {
    const t = this.now(), dt = (t - this._last) / 1000;
    this._last = t;
    if (!this.guard('tick', () => this.game?.tick?.(this, dt))) return;
    this.guard('broadcast', () => this.broadcastState());
  }

  /**
   * Run game code so that one buggy game can never take the process (and every other room) down.
   * On error the game is stopped, the owner is told, and the room stays alive in the lobby.
   */
  guard(what, fn) {
    try { fn(); return true; } catch (err) {
      this.onError?.(err, { room: this.code, game: this.game?.id, what });
      const g = this.game?.name || 'The game';
      this.stopGame();
      this.notify(`${g} crashed and was stopped. Please start another round.`);
      return false;
    }
  }

  /**
   * State sync. Games whose state has a `bodies` array (physics) are split in two:
   *  - meta (everything else, JSON, only sent when it changes; also carries the body-id list)
   *  - a binary snapshot frame every tick (unreliable on transports that support it)
   * Other games just send the JSON state when it changes.
   */
  broadcastState() {
    if (!this.game) return;
    const st = this.state, now = this.now(), phys = Array.isArray(st.bodies);
    let meta = st, ids = null;
    if (phys) {
      meta = { ...st }; delete meta.bodies; ids = st.bodies.map((b) => b[0]);
      const key = ids.join(',');
      if (key !== this._idsKey) { this._idsKey = key; this._idv = ((this._idv || 0) + 1) & 0xffff; }   // new id list -> new version
    }
    const sig = JSON.stringify(phys ? [meta, ids, this._idv] : meta);
    if (sig !== this._lastSent) {
      this._lastSent = sig;
      this._meta = JSON.stringify({ type: 'state', game: this.game.id, state: meta, ids, idv: this._idv, t: now });
      for (const d of this.devices.values()) this.sendRaw(d, this._meta);
    }
    if (phys) {
      const acks = [];
      for (const d of this.devices.values()) { const i = ids.indexOf(d.id); if (i >= 0 && d.ackSeq !== undefined) acks.push([i, d.ackSeq]); }
      const frame = encodeFrame(now, st.bodies, acks, this._idv);
      if (!sameFrame(frame, this._lastFrame)) {
        this._lastFrame = frame;
        for (const d of this.devices.values()) this.sendRaw(d, frame, true);
      }
    }
  }
  /** Bring one (late-joining) device up to date. */
  sendState(d) {
    if (this._meta) this.sendRaw(d, this._meta);
    if (this._lastFrame) this.sendRaw(d, this._lastFrame, true);
  }
}

/** CSS px -> mm. Anything implausible (NaN, 0, a 3 m phone) falls back to a typical phone. */
function toMm(s) {
  const ok = s && [s.w, s.h, s.pxPerMm].every(Number.isFinite) && s.w > 0 && s.h > 0 && s.pxPerMm > 0.5 && s.pxPerMm < 40;
  const d = { w: 65, h: 140 };
  if (!ok) return d;
  return { w: clamp(s.w / s.pxPerMm, 20, 400), h: clamp(s.h / s.pxPerMm, 20, 400) };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (v, d) => (Number.isFinite(v) ? v : d);
const cleanName = (n) => (typeof n === 'string' ? [...n].filter((c) => c >= ' ' && c !== '<' && c !== '>' && c !== '\x7f').join('').trim().slice(0, LIMITS.name) : '');

/**
 * Whitelist what a game may see of a client input. Numbers are finite and in range (a single NaN would poison a
 * physics world for everyone), strings are bounded, unknown fields are dropped. Returns null for unusable input.
 */
export function cleanInput(m) {
  if (!m || typeof m !== 'object') return null;
  const o = {};
  const num = (k, lo, hi) => { if (m[k] === undefined) return true; if (!Number.isFinite(m[k])) return false; o[k] = clamp(m[k], lo, hi); return true; };
  if (!num('u', 0, 1) || !num('v', 0, 1) || !num('vx', -5000, 5000) || !num('vy', -5000, 5000) || !num('seq', 0, 2 ** 31) || !num('t', 0, 1e14)) return null;      // `t`: when the phone says it happened (its synced clock, ms); games must bound how far they trust it
  for (const k of ['down', 'up', 'tap', 'ur']) if (m[k]) o[k] = true;
  if (typeof m.ph === 'string' && m.ph.length < 8) o.ph = m.ph;
  if (typeof m.k === 'string' && m.k.length === 1) o.k = m.k;          // a game-defined one-letter choice (tower kind...)
  const hasPos = o.u !== undefined && o.v !== undefined;
  if (!hasPos && !o.up && !o.tap && o.k === undefined) return null;           // nothing a game could act on
  return o;
}
