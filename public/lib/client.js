// PartyClient: transport-agnostic connection + clock sync + typed events + snapshot history.
import { decodeFrame, peekIdv } from '../shared/frames.js';

/** Plain WebSocket transport (cloud room). Other transports (see p2p.js) implement the same tiny interface. */
export class WsTransport {
  constructor(url) {
    this.kind = 'ws';
    this.ws = new WebSocket(url);
    this.ws.binaryType = 'arraybuffer';
    this.ws.onopen = () => this.onopen?.();
    this.ws.onmessage = (e) => this.onmessage?.(e.data);
    this.ws.onclose = () => this.onclose?.();
  }
  get open() { return this.ws.readyState === 1; }
  send(data) { if (this.open) this.ws.send(data); }
  close() { this.ws.close(); }
}
const wsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class PartyClient {
  /** `makeTransport` creates a fresh transport for (re)connects. Default: WebSocket to the page's origin. */
  constructor({ makeTransport } = {}) {
    this.makeTransport = makeTransport || (() => new WsTransport(wsUrl()));
    this.handlers = {};
    this.offset = 0;            // serverTime - clientTime (ms)
    this.samples = [];
    this.rtt = 0; this.rttMin = 0; this.rttJitter = 0;
    this.layout = { world: { w: 1, h: 1 }, view: null, slot: -1, cols: 1, rows: 1 };
    this.lobby = null;
    this.game = null; this.state = null; this.stateAt = 0;
    this.meta = null; this.ids = null; this.idv = 0; this.lastBodies = [];
    this.history = [];          // recent [{t, state}] for snapshot interpolation
    this.seq = 0; this.inputLog = []; this.ack = -1;     // inputs we sent / highest seq the server has applied
    this.arrival = { last: 0, mean: 33, jitter: 4 };    // snapshot inter-arrival stats (HUD)
    this.owd = []; this._need = 60; this._sentNeed = 0; // one-way-delay samples -> how big a jitter buffer this link needs
    this.syncDelay = null; this.syncWho = '';           // room-wide render delay chosen by the server (same on every phone)
    this.bytes = 0; this.msgs = 0; this.lastRx = 0;
    this.session = null; this.reconnecting = false; this.closing = false; this.reconnects = 0;
  }
  on(type, fn) { (this.handlers[type] ||= []).push(fn); return this; }
  emit(type, data) { (this.handlers[type] || []).forEach((f) => f(data)); }

  /** Server-synchronised time in ms. Use this (not Date.now()) for anything that must line up across devices. */
  now() { return performance.timeOrigin + performance.now() + this.offset; }
  get transportKind() { return this.p2p ? this.p2p.kind : this.transport?.kind || '-'; }

  connect(hello, transport = this.makeTransport()) {
    return new Promise((resolve, reject) => {
      this._resolve = resolve; this._reject = reject; this._hello = hello;
      this.attach(transport, hello);
    });
  }
  attach(t, hello) {
    this.transport = t;
    t.onopen = () => this.send('hello', hello);
    t.onclose = () => this.onTransportClose(t);
    t.onmessage = (data) => { this.lastRx = performance.now(); this.onData(data); };
    if (t.open) t.onopen();
  }
  /** Leave for good (no reconnect). */
  close() {
    this.closing = true; clearInterval(this._sync); clearInterval(this._watch); clearInterval(this._needTimer);
    try { this.send('bye'); this.transport?.close(); } catch {}
  }

  /** Low-level outgoing: JSON message. `unreliable` is a hint for transports that have such a channel. */
  send(type, data = {}, unreliable = false) {
    const str = JSON.stringify({ type, ...data });
    if (this.p2p) this.p2p.send(str, unreliable); else this.transport?.send(str, unreliable);
  }

  /** Game input: sequence-numbered (server echoes the highest applied seq back in snapshot frames) and logged for prediction. */
  sendInput(msg, unreliable = false) {
    const seq = ++this.seq;
    this.inputLog.push({ seq, t: this.now(), msg });
    if (this.inputLog.length > 240) this.inputLog.shift();
    this.send('input', { ...msg, seq, ur: unreliable ? 1 : 0 }, unreliable);
  }

  // ---- connection loss: mobile networks drop constantly (handover, tunnels, radio sleep) ----------------
  onTransportClose(t) {
    if (t !== this.transport || this.closing) return;
    if (this.p2p || !this.session) { this.emit('close'); return; }     // LAN rooms / not yet joined: no resume
    this.reconnect();
  }
  /** Re-open the socket and resume the same seat (id + slot + game state) within the server's grace period. */
  async reconnect() {
    if (this.reconnecting) return;
    this.reconnecting = true; this.emit('reconnecting', {});
    for (let n = 0; n < 14 && !this.closing; n++) {
      await new Promise((r) => setTimeout(r, n === 0 ? 100 : Math.min(300 * 2 ** n, 4000) * (0.7 + Math.random() * 0.6)));
      const t = this.makeTransport();
      const res = await new Promise((resolve) => {
        const timer = setTimeout(() => resolve(false), 6000);
        this._resumeRes = (v) => { clearTimeout(timer); resolve(v); };
        this.attach(t, { resume: this.session, screen: this._hello?.screen });
        const prev = t.onclose; t.onclose = () => { prev(); resolve(false); };
      });
      this._resumeRes = null;
      if (res === true) { this.reconnecting = false; this.reconnects++; this.emit('reconnected', {}); return; }
      try { t.onclose = null; t.close(); } catch {}
      if (res === 'fatal') break;                                   // seat expired on the server
    }
    this.reconnecting = false; this.session = null; this.emit('close');
  }

  // ---- incoming ----------------------------------------------------------------------
  onData(data) {
    this.msgs++;
    if (typeof data !== 'string') { this.bytes += data.byteLength; return this.onFrame(data); }
    this.bytes += data.length;
    this.onMessage(JSON.parse(data));
  }
  onMessage(m) {
    switch (m.type) {
      case 'p2p-join': return this.startP2P(m);                // server says: this room is hosted by a peer
      case 'signal': case 'relay': case 'peer-closed': return this.p2p?.onServerMessage(m);
      case 'welcome':
        this.me = m; if (m.token) this.session = { room: m.code, id: m.id, token: m.token };
        if (m.resumed) { this.samples = []; this.startClockSync(true); this._resumeRes?.(true); }
        else { this.startClockSync(); this._resolve?.(m); }
        break;
      case 'error':
        if (this._resumeRes) this._resumeRes('fatal'); else this._reject?.(new Error(m.message));
        break;
      case 'pong': this.onPong(m); break;
      case 'sync': this.syncDelay = m.rd; this.syncWho = m.who || ''; break;
      case 'layout': this.layout = m; break;
      case 'lobby': this.lobby = m; break;
      case 'state':
        this.game = m.game; this.meta = m.state;
        if (!m.state) { this.state = null; this.history = []; this.ids = null; this.lastBodies = []; this.ack = -1; break; }
        if (m.ids) { this.ids = m.ids; this.idv = m.idv; this.state = { ...m.state, bodies: this.lastBodies }; }
        else { this.ids = null; this.state = m.state; }
        this.stateAt = m.t; this.pushHistory(m.t, this.state); this.noteArrival(m.t);
        break;
    }
    this.emit(m.type, m);
  }
  onFrame(buf) {
    if (!this.ids || !this.meta) return;
    if (peekIdv(buf) !== this.idv) return;                 // built against another id list (meta not here yet / already replaced)
    const f = decodeFrame(buf, this.ids); if (!f) return;
    if (f.t < this.stateAt) return;                        // reordered on the unreliable channel: older than what we show
    this.lastBodies = f.bodies;
    const a = f.acks.get(this.me?.id); if (a !== undefined) this.ack = a;
    this.state = { ...this.meta, bodies: f.bodies };
    this.stateAt = f.t; this.pushHistory(f.t, this.state); this.noteArrival(f.t);
    this.emit('frame', f);
  }
  pushHistory(t, state) {
    const h = this.history;
    if (h.length && t < h[h.length - 1].t) return;            // out-of-order (unreliable channel): drop
    h.push({ t, state }); if (h.length > 40) h.shift();
  }

  // ---- jitter buffer sizing ------------------------------------------------------------------
  /** Called for every server-timestamped snapshot. One-way delay (incl. the constant clock error) minus its
   *  minimum = how late this snapshot is relative to the best case on this link. */
  noteArrival(serverT) {
    const nowP = performance.now(), a = this.arrival;
    if (a.last) { const dt = nowP - a.last; if (dt < 120) { a.mean += (dt - a.mean) * 0.04; a.jitter += (Math.abs(dt - a.mean) - a.jitter) * 0.04; } }
    a.last = nowP;
    this.owd.push(this.now() - serverT);
    if (this.owd.length > 300) this.owd.shift();
  }
  /** How far behind "now" THIS link needs to render so (almost) every snapshot has arrived: p95 lateness
   *  + 1.5 snapshot intervals + margin. Rises immediately, falls slowly (radio conditions come in waves). */
  ownNeed() {
    if (this.owd.length >= 20) {
      const base = Math.min(...this.owd), late = this.owd.map((x) => x - base).sort((a, b) => a - b);
      const raw = clamp(late[Math.floor(late.length * 0.95)] + 1.5 * this.arrival.mean + 12, 40, 300);
      const t = performance.now(), dt = Math.min(2000, t - (this._needAt || t)); this._needAt = t;
      this._need = raw > this._need ? raw : this._need + (raw - this._need) * Math.min(1, dt / 15000);
    }
    return this._need;
  }
  /** The delay everyone renders at. In a shared surface the SERVER picks one value (the slowest phone's need) so a
   *  puck crossing a seam is drawn at the same server instant on adjacent phones. Falls back to our own need. */
  interpDelay() { return Math.round(this.syncDelay ?? this.ownNeed()); }

  // ---- clock sync: median offset of the best (lowest-RTT) samples --------------------------------
  sendPing() { this._sentNeed = Math.round(this.ownNeed()); this.send('ping', { t0: performance.timeOrigin + performance.now(), need: this._sentNeed }, true); }
  startClockSync(burst = false) {
    clearInterval(this._sync); clearInterval(this._needTimer);
    let n = 0;
    this._sync = setInterval(() => { this.sendPing(); if (++n === 12) { clearInterval(this._sync); this._sync = setInterval(() => this.sendPing(), 2000); } }, 100);
    this._needTimer = setInterval(() => { if (Math.abs(this.ownNeed() - this._sentNeed) >= 20) this.sendPing(); }, 250);   // tell the server quickly when we get worse
    clearInterval(this._watch);
    this._watch = setInterval(() => {                      // half-open TCP (LTE radio sleep/handover) never fires `close`: detect by silence
      const t = this.transport;
      if (!this.reconnecting && !this.closing && t?.open && this.lastRx && performance.now() - this.lastRx > 6000) {
        t.onclose = null; try { t.close(); } catch {}
        this.onTransportClose(t);
      }
    }, 2000);
  }
  onPong({ t0, ts }) {
    const t1 = performance.timeOrigin + performance.now(), rtt = t1 - t0;
    this.samples.push({ rtt, offset: ts + rtt / 2 - t1 });
    if (this.samples.length > 24) this.samples.shift();
    const best = [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, 5).map((x) => x.offset).sort((a, b) => a - b);
    this.offset = best[best.length >> 1];
    this.rtt = rtt; this.rttMin = Math.min(...this.samples.map((x) => x.rtt));
    this.rttJitter += (Math.abs(rtt - this.rttMin) - this.rttJitter) * 0.1;
  }
  /** Tab came back to the foreground / network changed: re-measure the clock right away. */
  wake() { if (this.me) this.startClockSync(true); }

  async startP2P(m) {
    const { P2PClientTransport } = await import('./p2p.js');
    this.p2p = new P2PClientTransport(this.transport, m, (data) => this.onData(data));
    this.p2p.onready = () => this.send('hello', this._hello);
    this.p2p.start();
  }
}

/**
 * CSS px per physical mm. A browser cannot ask a screen how big it is, so this is an estimate from what it does tell us; the
 * calibration slider in the lobby stores the real value. iPhones are known exactly enough from their CSS size and pixel ratio.
 */
export function guessPxPerMm() {
  if (!matchMedia('(pointer: coarse)').matches) return 3.78;                 // desktop: the CSS reference pixel
  const ua = navigator.userAgent, s = Math.min(screen.width, screen.height), l = Math.max(screen.width, screen.height), dpr = devicePixelRatio || 1;
  if (/iPhone/.test(ua)) return dpr < 2.5 ? 6.42 : s === 414 && l === 736 ? 5.26 : 6.04;      // 326 ppi @2x; the Plus models; everything @3x
  if (/iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return s <= 744 ? 6.42 : 5.2;   // iPad mini; other iPads
  return 6.0;                                                                 // Android phones: 5.5 to 6.4, depending on the maker
}
export function getPxPerMm() {
  try { const v = +localStorage.getItem('pxPerMm'); if (v > 1) return v; } catch {}
  return guessPxPerMm();
}
export function setPxPerMm(v) { try { localStorage.setItem('pxPerMm', v); } catch {} }
export function screenInfo() { return { w: innerWidth, h: innerHeight, pxPerMm: getPxPerMm() }; }
