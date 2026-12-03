import { ui, panel, angleU, speedU, pose, sync, pointer as ptr, hint as h } from './joust.ui.js';
import { MOUNTS, STANCES, TRACK, LANCE } from '../shared/joust-model.js';
export { stage } from './joust.stage.js';
export const hint = h;
export const pointer = ptr;

/** Canvas 2D fallback: plain lanes and circles, the same controls and the same playback. */
export function draw(ctx, f) {
  sync(f);
  const { state: s, world: W, now, surface } = f, n = Math.max(1, s.lanes.length), lh = W.h / n, mm = (W.w - 24) / TRACK, INK = '#1a1c2c';
  ctx.fillStyle = '#9ad46b'; ctx.fillRect(0, 0, W.w, W.h);
  const name = (id) => s.players.find((p) => p.id === id)?.name || '';
  const col = (id) => s.players.find((p) => p.id === id)?.color || '#999';
  s.lanes.forEach((l, i) => {
    const gy = i * lh + lh * 0.66, X = (u) => 12 + u * mm;
    ctx.fillStyle = i % 2 ? '#8cc95e' : '#a6dd76'; ctx.fillRect(0, i * lh, W.w, lh);
    ctx.fillStyle = INK; ctx.fillRect(0, gy, W.w, 0.8);
    for (const side of ['a', 'b']) {
      const id = side === 'a' ? l.a : l.b; if (!id) continue;
      const p = l.duel ? pose(l.duel, side, now) : { x: side === 'a' ? 0 : TRACK, k: { mount: 'goose', angle: 0, stance: 'up' }, dir: side === 'a' ? 1 : -1, rider: { x: side === 'a' ? 0 : TRACK, y: 8, rot: 0 }, lance: { x: side === 'a' ? 0 : TRACK, y: 9, ang: 0, len: LANCE } };
      const M = MOUNTS[p.k.mount];
      ctx.fillStyle = '#fff'; ctx.fillRect(X(p.x) - 4, gy - M.h * mm, 8, M.h * mm); ctx.strokeStyle = INK; ctx.strokeRect(X(p.x) - 4, gy - M.h * mm, 8, M.h * mm);
      ctx.fillStyle = col(id); ctx.beginPath(); ctx.arc(X(p.rider.x), gy - p.rider.y * mm, 3.2, 0, 7); ctx.fill(); ctx.stroke();
      const a = (p.lance.ang * Math.PI) / 180; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(X(p.lance.x), gy - p.lance.y * mm); ctx.lineTo(X(p.lance.x) + Math.cos(a) * p.lance.len * mm * p.dir, gy - p.lance.y * mm - Math.sin(a) * p.lance.len * mm); ctx.stroke(); ctx.lineWidth = 1;
      ctx.fillStyle = INK; ctx.font = '3px system-ui'; ctx.textAlign = side === 'a' ? 'left' : 'right'; ctx.fillText(name(id), side === 'a' ? 3 : W.w - 3, i * lh + 5);
    }
  });
  surface?.screen(ctx, (dev) => {
    ctx.fillStyle = '#fff'; ctx.font = 'bold 4px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`ROUND ${s.round}/${s.rounds}  ${s.phase.toUpperCase()}`, 3, 3);
    if (!ui.active) return;
    const P = panel(dev.w, dev.h), k = ui.kit;
    const btn = (r, label, on) => { ctx.fillStyle = on ? '#ffe66d' : '#000a'; ctx.fillRect(r.x + 0.5, r.y, r.w - 1, r.h); ctx.fillStyle = on ? INK : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '3px system-ui'; ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2); };
    P.mounts.forEach((m) => btn(m, MOUNTS[m.k].name, k.mount === m.k)); P.stances.forEach((m) => btn(m, STANCES[m.k].name, k.stance === m.k));
    btn(P.angle, `Lance ${k.angle > 0 ? '+' : ''}${k.angle}°`, false); btn(P.speed, `Speed ${k.speed}/5`, false); btn(P.lock, 'LOCK IN', true);
    void angleU; void speedU;
  });
}
