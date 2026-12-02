// Runs a Room inside this browser tab (LAN mode). Remote phones connect over WebRTC (or the relay fallback);
// the host's own PartyClient is wired to the Room with an in-page loopback pipe.
import { Room } from '/src/room.js';
import { HostPeerLink, loopbackPair } from './p2p.js';

export class HostSession {
  /** Resolves with { code, mode } once the signalling server has allocated a room code. */
  open(mode) {
    return new Promise((resolve, reject) => {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      this.ws = new WebSocket(`${proto}://${location.host}/ws`);
      this.peers = new Map();
      this.ws.onopen = () => this.ws.send(JSON.stringify({ type: 'hello', create: mode, host: 'p2p' }));
      this.ws.onerror = () => reject(new Error('Could not reach the signalling server'));
      this.ws.onclose = () => { for (const p of this.peers.values()) p.close(); };
      this.ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === 'host-ready') { this.start(m.code, m.mode); resolve({ code: m.code, mode: m.mode }); }
        else if (m.type === 'peer-join') this.addPeer(m.peerId);
        else if (m.type === 'peer-leave') this.dropPeer(m.peerId);
        else if (m.type === 'signal') this.peers.get(m.peerId)?.onSignal(m, this.peers.get(m.peerId).signal);
        else if (m.type === 'relay') this.peers.get(m.peerId)?.recvRelay(m);
      };
    });
  }

  start(code, mode) {
    this.mode = mode;
    this.room = new Room(code, mode, () => this.ws.close());
    const [roomSide, clientSide] = loopbackPair();
    this.loopback = clientSide;                               // hand this to the host's PartyClient
    this.attach(roomSide, mode === 'screen' ? 'screen' : 'phone', clientSide);
  }

  /** Bridge one device (link) <-> Room. The first message must be `hello`; after that everything is room.handle. */
  attach(link, role, loopbackClient) {
    let dev = null;
    const handler = (data) => {
      if (typeof data !== 'string') return;
      const m = JSON.parse(data);
      if (!dev) { if (m.type === 'hello') dev = this.room.join(link, { role, name: m.name, screen: m.screen }); }
      else this.room.handle(dev, m.type, m);
    };
    link.onData = handler;
    if (loopbackClient) loopbackClient.peer.onmessage = handler;    // host PartyClient -> Room
    link.leave = () => { if (dev) this.room.leave(dev); dev = null; };
  }

  addPeer(peerId) {
    const link = new HostPeerLink((m) => this.ws.readyState === 1 && this.ws.send(JSON.stringify(m)), peerId);
    this.peers.set(peerId, link);
    this.attach(link, 'phone');
  }
  dropPeer(peerId) { const l = this.peers.get(peerId); if (!l) return; l.leave?.(); l.close(); this.peers.delete(peerId); }

  /** For the debug HUD: how are the remote phones connected? */
  linkKinds() { return [...this.peers.values()].map((p) => p.kind); }
}
