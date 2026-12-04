import { ui, panel, pose, sync, preview, cellCount, pointer as ptr, hint as h } from './joust.ui.js';
import { stats, starter, GEAR, LOOK, LOOK_KEYS, TRACK, SHOULDER } from '../shared/joust-model.js';
export { stage } from './joust.stage.js';
export const hint = h;
export const pointer = ptr;

/** Canvas 2D fallback: plain lanes, boxes for mounts and circles for knights; the same choices and the same playback. */
export function draw(ctx, f) {
  sync(f);
  const { state: s, world: W, now, surface } = f, n = Math.max(1, s.lanes.length), lh = W.h / n, mm = (W.w - 24) / TRACK, INK = '#2e1f3e';
  ctx.fillStyle = '#b9e769'; ctx.fillRect(0, 0, W.w, W.h);
  const pl = (id) => s.players.find((p) => p.id === id) || {};
  s.lanes.forEach((l, i) => {
    const gy = i * lh + lh * 0.66, X = (u) => 12 + u * mm;
    ctx.fillStyle = INK; ctx.fillRect(0, gy, W.w, 0.8);
    for (const side of ['a', 'b']) {
      const id = l[side]; if (!id) continue;
      const g0 = s.mounts[id] || starter('goose'), h0 = stats(g0).h, x0 = side === 'a' ? 0 : TRACK;
      const p = l.duel ? pose(l.duel, side, now) : { x: x0, g: g0, dir: side === 'a' ? 1 : -1, hop: 0, rider: { x: x0, y: h0 + 2 }, lance: { x: x0, y: h0 + SHOULDER, ang: 0, len: 12 } };
      const hh = stats(p.g).h * mm;
      ctx.fillStyle = p.g.c1; ctx.fillRect(X(p.x) - 5, gy - hh - p.hop * mm, 10, hh); ctx.strokeStyle = INK; ctx.strokeRect(X(p.x) - 5, gy - hh - p.hop * mm, 10, hh);
      ctx.fillStyle = pl(id).color || '#999'; ctx.beginPath(); ctx.arc(X(p.rider.x), gy - (p.rider.y + p.hop) * mm, 3.2, 0, 7); ctx.fill(); ctx.stroke();
      const a = (p.lance.ang * Math.PI) / 180, ly = gy - (p.lance.y + p.hop) * mm; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(X(p.lance.x), ly); ctx.lineTo(X(p.lance.x) + Math.cos(a) * p.lance.len * mm * p.dir, ly - Math.sin(a) * p.lance.len * mm); ctx.stroke(); ctx.lineWidth = 1;
      ctx.fillStyle = INK; ctx.font = '3px system-ui'; ctx.textAlign = side === 'a' ? 'left' : 'right'; ctx.fillText(`${pl(id).name || ''} (${p.g.name})`, side === 'a' ? 3 : W.w - 3, i * lh + 5);
    }
  });
  surface?.screen(ctx, (dev) => {
    ctx.fillStyle = '#fff'; ctx.font = 'bold 4px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`ROUND ${s.round}/${s.rounds}  ${s.phase.toUpperCase()}`, 3, 3);
    if (!ui.active) return;
    const P = panel(dev.w, dev.h, cellCount()), kid = preview(f);
    const btn = (r, label, on) => { ctx.fillStyle = on ? '#ffd84d' : '#000a'; ctx.fillRect(r.x + 0.5, r.y, r.w - 1, r.h); ctx.fillStyle = on ? INK : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '3px system-ui'; ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2); };
    P.tabs.forEach((t) => btn(t, t.k === 'knight' ? 'Knight' : 'Mount', ui.tab === t.k));
    if (ui.tab === 'knight') LOOK_KEYS.forEach((k, i) => btn(P.cells[i], `${k}: ${LOOK[k][ui.look[k]]}`, false));
    else ui.opts.forEach((o, i) => btn(P.cells[i], o.label, ui.sel === o.key));
    P.shop.forEach((c) => btn(c, ui.gear.includes(c.k) ? GEAR[c.k].name : `${GEAR[c.k].name} ${GEAR[c.k].cost}`, ui.gear.includes(c.k)));
    ctx.fillStyle = INK; ctx.fillText(`Shop: ${ui.coins} coins`, dev.w / 2, P.shopY - 2);
    btn(P.lock, 'RIDE!', true);
    if (kid) { ctx.fillStyle = INK; ctx.textAlign = 'center'; ctx.fillText(`${s.round <= 1 ? 'Start on' : 'You will ride'}: ${kid.name}`, dev.w / 2, P.top - 5); }
  });
}
