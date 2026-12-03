import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room } from '../room.js';
import { loadConfig } from './config.js';
import { createLogger } from './log.js';
import { createStatic } from './static.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';          // no I or O (look like 1 and 0): 24 letters, 4 long = 331k codes
const RELAY_TYPES = new Set(['signal', 'relay']);

/**
 * Create (but do not start) a PartyTable server.
 *   const s = createServer({ port: 0 }); await s.listen(); ... await s.close();
 * Everything stateful lives inside the returned object, so tests can run many servers in one process.
 */
export function createServer(overrides = {}) {
  const config = loadConfig(process.env, overrides);
  const log = overrides.logger || createLogger(config.logLevel);
  const stats = { started: Date.now(), connections: 0, rejected: 0, rateLimited: 0, gameErrors: 0, messages: 0 };

  // The browser can host a room itself (LAN mode), so it needs the same engine code and planck.
  const planckSrc = path.join(root, 'node_modules/planck/dist/planck.mjs'), planckDst = path.join(root, 'public/vendor/planck.mjs');
  const phaserSrc = path.join(root, 'node_modules/phaser/dist/phaser.min.js'), phaserDst = path.join(root, 'public/vendor/phaser.min.js');
  try { if (fs.existsSync(phaserSrc) && !fs.existsSync(phaserDst)) fs.copyFileSync(phaserSrc, phaserDst); } catch (e) { log.warn('could not copy phaser', e); }
  const threeSrc = path.join(root, 'node_modules/three/build/three.module.min.js'), threeDst = path.join(root, 'public/vendor/three.module.min.js');
  try { if (fs.existsSync(threeSrc) && !fs.existsSync(threeDst)) fs.copyFileSync(threeSrc, threeDst); } catch (e) { log.warn('could not copy three', e); }
  try { if (fs.existsSync(planckSrc) && !fs.existsSync(planckDst)) fs.copyFileSync(planckSrc, planckDst); } catch (e) { log.warn('could not copy planck', e); }

  // static roots: /src/* (engine, shared with the LAN host), /public/* (alias so engine imports of ../public/shared work), everything else from public/
  const serveStatic = createStatic([['/src/', path.join(root, 'src')], ['/public/', path.join(root, 'public')], ['/', path.join(root, 'public')]]);
  const rooms = new Map();        // code -> Room            (cloud rooms: this server is authoritative)
  const p2p = new Map();          // code -> { mode, host, peers }   (LAN rooms: a browser is authoritative; we only introduce + relay)
  const ipCount = new Map();

  const snapshot = () => ({
    ok: true, uptimeS: Math.round((Date.now() - stats.started) / 1000),
    rooms: rooms.size, p2pRooms: p2p.size, devices: [...rooms.values()].reduce((n, r) => n + r.devices.size, 0),
    ...stats,
  });

  const handler = (req, res) => {
    const url = req.url.split('?')[0];
    if (url === '/healthz') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end('{"ok":true}'); return; }
    if (url === '/stats') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(snapshot())); return; }
    try { serveStatic(req, res); } catch (e) { log.error('static handler failed', e); if (!res.headersSent) res.writeHead(500).end('error'); else res.destroy(); }
  };
  // https matters on a LAN too: phones only allow screen wake lock / some sensors on secure origins.
  const tls = config.tlsKey && config.tlsCert ? { key: fs.readFileSync(config.tlsKey), cert: fs.readFileSync(config.tlsCert) } : null;
  const server = tls ? https.createServer(tls, handler) : http.createServer(handler);

  const wss = new WebSocketServer({
    server, path: '/ws', maxPayload: config.maxPayload, perMessageDeflate: false,    // deflate costs CPU+latency; our frames are already compact
    verifyClient: ({ origin }) => !config.allowedOrigins.length || !origin || config.allowedOrigins.includes(origin),
  });

  const newCode = () => {
    for (let i = 0; i < 100; i++) {
      const c = Array.from({ length: 4 }, () => ALPHABET[Math.random() * ALPHABET.length | 0]).join('');
      if (!rooms.has(c) && !p2p.has(c)) return c;
    }
    return null;
  };
  const json = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const fail = (ws, message) => json(ws, { type: 'error', message });
  const clientIp = (req) => (config.trustProxy && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress || '?';

  // Heartbeat: mobile connections die silently (radio sleep, handover, NAT timeout). Ping every interval; no pong ->
  // terminate, which puts the phone's seat into its resume grace period instead of leaving a zombie socket.
  const beat = setInterval(() => {
    for (const ws of wss.clients) { if (ws.alive === false) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
  }, config.heartbeatMs);
  beat.unref();

  const onGameError = (err, ctx) => { stats.gameErrors++; log.error('game error', { ...ctx, err: { name: err.name, message: err.message, stack: String(err.stack).split('\n').slice(0, 6).join('\n') } }); };

  wss.on('connection', (ws, req) => {
    const ip = clientIp(req);
    const n = (ipCount.get(ip) || 0) + 1;
    if (n > config.maxConnsPerIp) { stats.rejected++; ws.close(1013, 'too many connections'); return; }
    ipCount.set(ip, n);
    stats.connections++;
    ws.alive = true; ws.on('pong', () => { ws.alive = true; });
    ws.on('error', (e) => log.debug('socket error', { message: e.message }));

    // token bucket: protects the room from a client that floods (bug or malice)
    let tokens = config.msgBurst, last = Date.now();
    const allow = () => {
      const now = Date.now();
      const k = hosting ? 10 : 1;                           // a LAN host relays game frames for every peer through this one socket
      tokens = Math.min(config.msgBurst * k, tokens + ((now - last) / 1000) * config.msgPerSec * k); last = now;
      if (tokens < 1) return false;
      tokens -= 1; return true;
    };

    let room = null, dev = null;          // cloud room membership
    let hosting = null;                   // LAN room this socket hosts
    let peer = null;                      // { pr, id } LAN room this socket joined

    const handle = (m) => {
      // ---- LAN rooms: this server only introduces peers and relays (signalling + fallback transport) ----
      if (hosting) {                                           // host -> a peer
        const target = typeof m.peerId === 'string' ? hosting.peers.get(m.peerId) : null;
        if (target && RELAY_TYPES.has(m.type)) json(target, { ...m, peerId: undefined });
        return;
      }
      if (peer) {                                              // peer -> host
        if (RELAY_TYPES.has(m.type)) json(peer.pr.host, { ...m, peerId: peer.id });
        return;
      }

      if (!dev) {
        if (m.type !== 'hello') return;
        if (m.resume && typeof m.resume === 'object') {          // a phone coming back after a dropped connection
          const r = rooms.get(String(m.resume.room || '').toUpperCase());
          const d = r?.resume(ws, m.resume.id, m.resume.token, m.screen);
          if (!d) return fail(ws, 'Session expired');
          room = r; dev = d; return;
        }
        if (m.create && m.host === 'p2p') {
          if (rooms.size + p2p.size >= config.maxRooms) return fail(ws, 'Server is full, try again later');
          const code = newCode(); if (!code) return fail(ws, 'Server is full, try again later');
          const mode = m.create === 'screen' ? 'screen' : 'phones';
          hosting = { code, mode, host: ws, peers: new Map(), n: 0 }; p2p.set(code, hosting);
          log.info('lan room created', { code, mode });
          return json(ws, { type: 'host-ready', code, mode });
        }
        const code = String(m.room || '').toUpperCase().slice(0, 8);
        if (!m.create && p2p.has(code)) {
          const pr = p2p.get(code);
          if (pr.peers.size >= 12) return fail(ws, 'Room is full');
          const id = 'c' + ++pr.n;
          pr.peers.set(id, ws); peer = { pr, id };
          json(ws, { type: 'p2p-join', code, peerId: id, mode: pr.mode });
          return json(pr.host, { type: 'peer-join', peerId: id });
        }
        let r;
        if (m.create) {
          if (rooms.size + p2p.size >= config.maxRooms) return fail(ws, 'Server is full, try again later');
          const c = newCode(); if (!c) return fail(ws, 'Server is full, try again later');
          r = new Room(c, m.create === 'screen' ? 'screen' : 'phones', () => { rooms.delete(c); log.info('room closed', { code: c }); }, { onError: onGameError });
          rooms.set(c, r);
          log.info('room created', { code: c, mode: r.mode });
        } else {
          r = rooms.get(code);
          if (!r) return fail(ws, 'Room not found');
        }
        const role = r.mode === 'screen' && m.create ? 'screen' : 'phone';
        const d = r.join(ws, { role, name: m.name, screen: m.screen });
        if (!d) { fail(ws, 'Room is full'); if (m.create) rooms.delete(r.code); return; }
        room = r; dev = d;
        return;
      }
      if (m.type === 'bye') { room.leave(dev); dev = null; room = null; ws.close(); return; }
      room.handle(dev, m.type, m);
    };

    ws.on('message', (raw) => {
      stats.messages++;
      if (!allow()) { if (++stats.rateLimited % 1000 === 1) log.warn('rate limiting a client', { ip }); return; }
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object' || typeof m.type !== 'string') return;
      try { handle(m); } catch (e) { log.error('message handler failed', e); }        // one bad message must never take the server down
    });

    ws.on('close', () => {
      const left = (ipCount.get(ip) || 1) - 1; if (left <= 0) ipCount.delete(ip); else ipCount.set(ip, left);
      try {
        if (room && dev) room.disconnect(dev, ws);
        if (hosting) {
          for (const w of hosting.peers.values()) { fail(w, 'Host left'); w.close(); }
          p2p.delete(hosting.code); log.info('lan room closed', { code: hosting.code });
        }
        if (peer) { peer.pr.peers.delete(peer.id); json(peer.pr.host, { type: 'peer-leave', peerId: peer.id }); }
      } catch (e) { log.error('close handler failed', e); }
    });
  });

  return {
    config, rooms, p2p, wss, server, stats, snapshot,
    listen() {
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => { server.off('error', reject); this.port = server.address().port; resolve(this.port); });
      });
    },
    /** Tell everyone, stop accepting, close sockets. Safe to call twice. */
    async close() {
      clearInterval(beat);
      for (const ws of wss.clients) { try { fail(ws, 'Server restarting'); ws.close(1001, 'going away'); } catch { /* already gone */ } }
      for (const r of rooms.values()) r.stopGame();
      await new Promise((res) => wss.close(() => res()));
      await new Promise((res) => { server.close(() => res()); server.closeAllConnections?.(); });
    },
  };
}
