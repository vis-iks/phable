// Compact binary snapshot frames (shared by server/host and clients).
//   u8 kind=1 | f64 t | u16 idv | u16 n | n x (i16 x, i16 y, i16 angle, i16 vx, i16 vy) | u8 nAck | nAck x (u16 bodyIdx, u32 seq)
// Positions/velocities are quantised to 0.1 mm and 0.1 mm/s, angles to 1e-4 rad. A body is identified by its
// position in the `ids` list that travels in the (rarely changing) JSON meta message. `idv` is that list's version:
// meta (reliable channel) and frames (unreliable channel) are NOT ordered relative to each other on WebRTC, so a frame
// whose idv does not match the client's current list must be dropped instead of being decoded against the wrong ids.
// ~10 bytes per body instead of ~45 bytes of JSON, and no JSON.parse on the hot path.
const Q = 10, QA = 10000, HEADER = 13;
const clamp16 = (v) => Math.max(-32768, Math.min(32767, Math.round(v)));
const wrap = (a) => ((((a + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;

/** bodies: [[id,x,y,angle,vx,vy],...] acks: [[bodyIdx, seq],...] -> Uint8Array */
export function encodeFrame(t, bodies, acks = [], idv = 0) {
  const n = bodies.length, buf = new ArrayBuffer(HEADER + n * 10 + 1 + acks.length * 6), v = new DataView(buf);
  v.setUint8(0, 1); v.setFloat64(1, t, true); v.setUint16(9, idv & 0xffff, true); v.setUint16(11, n, true);
  let o = HEADER;
  for (const b of bodies) {
    v.setInt16(o, clamp16(b[1] * Q), true); v.setInt16(o + 2, clamp16(b[2] * Q), true);
    v.setInt16(o + 4, clamp16(wrap(b[3]) * QA), true);
    v.setInt16(o + 6, clamp16(b[4] * Q), true); v.setInt16(o + 8, clamp16(b[5] * Q), true);
    o += 10;
  }
  v.setUint8(o++, acks.length);
  for (const [i, seq] of acks) { v.setUint16(o, i, true); v.setUint32(o + 2, seq >>> 0, true); o += 6; }
  return new Uint8Array(buf);
}

/** Version of the id list a frame was built against (cheap check before decoding). */
export function peekIdv(data) {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  return new DataView(u8.buffer, u8.byteOffset, u8.byteLength).getUint16(9, true);
}

/** -> { t, idv, bodies: [[id,x,y,angle,vx,vy],...], acks: Map(id -> seq) } */
export function decodeFrame(data, ids) {
  const u8 = data instanceof Uint8Array ? data : new Uint8Array(data);
  const v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (v.getUint8(0) !== 1) return null;
  const t = v.getFloat64(1, true), idv = v.getUint16(9, true), n = v.getUint16(11, true), bodies = [];
  let o = HEADER;
  for (let i = 0; i < n; i++, o += 10) {
    bodies.push([ids[i], v.getInt16(o, true) / Q, v.getInt16(o + 2, true) / Q, v.getInt16(o + 4, true) / QA, v.getInt16(o + 6, true) / Q, v.getInt16(o + 8, true) / Q]);
  }
  const na = v.getUint8(o++), acks = new Map();
  for (let k = 0; k < na; k++, o += 6) acks.set(ids[v.getUint16(o, true)], v.getUint32(o + 2, true));
  return { t, idv, bodies, acks };
}

/** Same payload ignoring the timestamp? (used to skip sending identical frames while everything is at rest) */
export function sameFrame(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 9; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
