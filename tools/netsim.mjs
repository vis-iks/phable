// A cellular-network simulator: a WebSocket proxy that delays messages per direction (base + jitter), keeps TCP-like
// ordering (a delayed message holds back everything behind it -> bursts after stalls), injects occasional stalls
// (retransmits / radio state changes), and can drop all connections (handover). Use it to test over "4G" locally:
//   import { startProxy, PROFILES } from './tools/netsim.mjs'
//   const p = startProxy({ port: 4001, target: 'ws://localhost:3000/ws', ...PROFILES.lte })
import { WebSocketServer, WebSocket } from 'ws';

/** One-way profiles in ms. RTT ~= up.base + down.base (+ jitter). Rough, hand-picked ballparks, not measurements. */
export const PROFILES = {
  wifi:    { up: { base: 4,  jitter: 2 },  down: { base: 4,  jitter: 2 } },
  lteGood: { up: { base: 25, jitter: 8 },  down: { base: 20, jitter: 6 } },
  lte:     { up: { base: 35, jitter: 15, stallP: 0.0008, stallMs: 250 }, down: { base: 28, jitter: 15, stallP: 0.0008, stallMs: 250 } },
  lteBad:  { up: { base: 60, jitter: 35, stallP: 0.002, stallMs: 400 }, down: { base: 45, jitter: 35, stallP: 0.002, stallMs: 400 } },
};

function pipe(from, to, prof = {}) {
  let free = 0;                                           // earliest delivery time of the next message (in-order, like TCP)
  const queue = [];
  const flush = () => { while (queue.length && to.readyState === 1) { const [data, bin] = queue.shift(); to.send(data, { binary: bin }); } };
  to.on?.('open', flush);
  from.on('message', (data, isBinary) => {
    const now = Date.now();
    let d = (prof.base ?? 0) + (Math.random() * 2 - 1) * (prof.jitter ?? 0);
    if (Math.random() < (prof.stallP ?? 0)) d += prof.stallMs ?? 0;
    const at = Math.max(now + Math.max(0, d), free); free = at;
    setTimeout(() => { if (to.readyState === 1) to.send(data, { binary: isBinary }); else if (to.readyState === 0) { queue.push([data, isBinary]); } }, at - now);
  });
}

export function startProxy({ port, target, up = {}, down = {} }) {
  const wss = new WebSocketServer({ port, path: '/ws' });
  const conns = new Set();
  wss.on('connection', (client) => {
    const server = new WebSocket(target);
    conns.add(client);
    pipe(client, server, up); pipe(server, client, down);
    const end = () => { conns.delete(client); client.terminate(); server.terminate(); };
    client.on('close', end); server.on('close', end); client.on('error', end); server.on('error', end);
  });
  return {
    port,
    /** Simulate a handover / tunnel: every connection dies abruptly. */
    dropAll() { for (const c of [...conns]) c.terminate(); },
    close() { for (const c of conns) c.terminate(); wss.close(); },
  };
}
