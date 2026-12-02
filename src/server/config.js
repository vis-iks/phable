/** All tunables in one place, overridable by environment variables (12-factor). */
const int = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);

export function loadConfig(env = process.env, overrides = {}) {
  return {
    port: int(env.PORT, 3000),
    host: env.HOST || '0.0.0.0',
    maxRooms: int(env.MAX_ROOMS, 200),
    maxConnsPerIp: int(env.MAX_CONNS_PER_IP, 30),          // a cafe NAT puts many phones behind one IP: keep it generous
    maxPayload: int(env.MAX_PAYLOAD, 16 * 1024),            // bytes per websocket message (LAN relay of SDP is the largest)
    msgPerSec: int(env.MSG_PER_SEC, 120),                   // sustained, per socket (a finger sends ~60/s)
    msgBurst: int(env.MSG_BURST, 240),
    heartbeatMs: int(env.HEARTBEAT_MS, 10000),
    allowedOrigins: (env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),   // empty = any
    trustProxy: env.TRUST_PROXY === '1',                    // read client IP from x-forwarded-for (set behind Fly/nginx)
    tlsKey: env.TLS_KEY || '', tlsCert: env.TLS_CERT || '',     // optional https for LAN use (mkcert); behind Fly/nginx leave empty
    logLevel: env.LOG_LEVEL || 'info',
    ...overrides,
  };
}
