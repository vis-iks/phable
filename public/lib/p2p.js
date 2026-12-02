// WebRTC DataChannel transport with automatic fallback.
//
//   joiner  <-- DataChannels (LAN, direct) -->  host (a browser tab running the Room)
//      \________ relay through the signalling server (works everywhere, slower) ________/
//
// Every peer link has two channels: 'r' reliable+ordered (lobby, layout, game meta) and 'u' unreliable+unordered
// (binary snapshot frames, pings, finger moves: "latest wins", no head-of-line blocking). If WebRTC cannot connect
// (client isolation on guest wifi, blocked mDNS ...) everything keeps working through the relay, and if the
// channels open later the link upgrades itself without anyone noticing.
const ICE = { iceServers: [] };            // LAN only: host candidates need no STUN (and no third party sees your IP)
const noRtc = () => typeof RTCPeerConnection === 'undefined' || new URLSearchParams(location.search).has('norTC');

const b64 = (data) => { let s = ''; const u = new Uint8Array(data); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

/** Shared by both ends: owns one RTCPeerConnection and picks the best path for each send. */
class PeerLinkBase {
  constructor(relaySend) { this.relaySend = relaySend; this.r = null; this.u = null; this.pc = null; this.closed = false; this.onData = null; }
  get readyState() { return this.closed ? 3 : 1; }              // the relay is always there
  get kind() { return this.u?.readyState === 'open' ? 'rtc' : 'relay'; }
  get open() { return !this.closed; }
  send(data, opts) {
    const unreliable = typeof opts === 'object' ? !!opts?.unreliable : !!opts;
    const ch = unreliable && this.u?.readyState === 'open' ? this.u : this.r?.readyState === 'open' ? this.r : null;
    try { if (ch) return ch.send(data); } catch { /* fall through to relay (e.g. message too large for the unreliable channel) */ }
    this.relaySend(typeof data === 'string' ? { text: data } : { b64: b64(data) });
  }
  recvRelay(m) { this.onData?.(m.text !== undefined ? m.text : unb64(m.b64)); }
  wireChannel(ch) {
    ch.binaryType = 'arraybuffer';
    ch.onmessage = (e) => this.onData?.(e.data);
    if (ch.label === 'r') this.r = ch; else this.u = ch;
  }
  newPc(signal) {
    this.pc = new RTCPeerConnection(ICE);
    this.pc.onicecandidate = (e) => e.candidate && signal({ kind: 'ice', data: e.candidate });
    return this.pc;
  }
  async onSignal(m, signal) {
    const pc = this.pc; if (!pc || this.closed) return;
    try {
      if (m.kind === 'ice') await pc.addIceCandidate(m.data);
      else if (m.kind === 'offer') { await pc.setRemoteDescription(m.data); await pc.setLocalDescription(await pc.createAnswer()); signal({ kind: 'answer', data: pc.localDescription }); }
      else if (m.kind === 'answer') await pc.setRemoteDescription(m.data);
    } catch (e) { console.warn('signal', e); }
  }
  close() { this.closed = true; try { this.pc?.close(); } catch {} }
}

/** Host side, one per remote phone. */
export class HostPeerLink extends PeerLinkBase {
  constructor(sendToServer, peerId) {
    super((payload) => sendToServer({ type: 'relay', peerId, ...payload }));
    this.signal = (m) => sendToServer({ type: 'signal', peerId, ...m });
    if (noRtc()) return;
    const pc = this.newPc(this.signal);
    this.wireChannel(pc.createDataChannel('r'));
    this.wireChannel(pc.createDataChannel('u', { ordered: false, maxRetransmits: 0 }));
    pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => this.signal({ kind: 'offer', data: pc.localDescription }));
  }
}

/** Joiner side. Wraps the existing signalling WebSocket transport; plugs into PartyClient as `client.p2p`. */
export class P2PClientTransport extends PeerLinkBase {
  constructor(wsTransport, info, deliver) {
    super((payload) => wsTransport.send(JSON.stringify({ type: 'relay', ...payload })));
    this.info = info; this.onData = deliver; this.ws = wsTransport;
    this.signal = (m) => wsTransport.send(JSON.stringify({ type: 'signal', ...m }));
  }
  start() {
    if (!noRtc()) {
      const pc = this.newPc(this.signal);
      pc.ondatachannel = (e) => this.wireChannel(e.channel);
    }
    this.onready?.();                                       // the relay path works immediately; RTC upgrades in the background
  }
  onServerMessage(m) {
    if (m.type === 'signal') this.onSignal(m, this.signal);
    else if (m.type === 'relay') this.recvRelay(m);
  }
}

/** In-page pipe: the host's own PartyClient talks to the Room running in the same tab. */
export function loopbackPair() {
  const mk = () => ({ open: true, readyState: 1, kind: 'local', onmessage: null, onopen: null, onclose: null, peer: null,
    send(data) { queueMicrotask(() => this.peer.onmessage?.(data)); }, close() {} });
  const a = mk(), b = mk(); a.peer = b; b.peer = a;
  return [a, b];
}
