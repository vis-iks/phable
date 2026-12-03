import { ui, panel, voteButtons, sync, pointer as ptr, hint as h, AI_COLOR } from './battle.ui.js';
import { UNITS, TRAPS, FORMATIONS, zone } from '../shared/battle-model.js';
import { sampleBodies } from '../lib/snapshots.js';
export { stage } from './battle.stage.js';
export const hint = h;
export const pointer = ptr;

/** Canvas 2D fallback: coloured circles and a plain control panel. */
export function draw(ctx, f) {
  sync(f);
  const { state: s, world: W, now, surface } = f, INK = '#1a1c2c', pos = sampleBodies(f.history, now - f.delay);
  ctx.fillStyle = '#9ad46b'; ctx.fillRect(0, 0, W.w, W.h);
  if (s.phase === 'prep') for (const t of [0, 1]) { const z = zone(W, t); ctx.fillStyle = t ? '#ee426622' : '#4361ee22'; ctx.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); }
  const col = (id) => (id === 'ai' ? AI_COLOR : s.players.find((p) => p.id === id)?.color || '#999');
  for (const t of s.traps) { ctx.fillStyle = t.k === 'mine' ? INK : '#ccd'; ctx.beginPath(); ctx.arc(t.x, t.y, TRAPS[t.k].r * s.S, 0, 7); ctx.fill(); }
  for (const u of s.units) {
    const b = pos.get(u.id), x = b ? b.x : u.x, y = b ? b.y : u.y, r = UNITS[u.k].r * s.S;
    ctx.fillStyle = col(u.o); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 0.6; ctx.stroke();
    ctx.fillStyle = INK; ctx.font = `${r}px system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(u.k[0].toUpperCase(), x, y);
  }
  surface?.screen(ctx, (dev) => {
    ctx.fillStyle = '#fff'; ctx.font = 'bold 4px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(`ROUND ${s.round}/${s.rounds} ${s.phase.toUpperCase()}`, 3, 3);
    const btn = (r, label, on) => { ctx.fillStyle = on ? '#ff8a3d' : '#000a'; ctx.fillRect(r.x + 0.4, r.y, r.w - 0.8, r.h); ctx.fillStyle = '#fff'; ctx.font = '2.6px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, r.x + r.w / 2, r.y + r.h / 2); };
    if (s.phase === 'vote') for (const b of voteButtons(dev.w, dev.h)) btn(b, b.k === 'versus' ? 'VERSUS' : 'CO-OP vs AI', ui.voted === b.k);
    if (s.phase === 'prep' && !ui.ready) { const P = panel(dev.w, dev.h); P.picks.forEach((b) => btn(b, b.k.slice(0, 5), ui.kind === b.k)); P.forms.forEach((b) => btn(b, FORMATIONS[b.k], ui.form === b.k)); btn(P.undo, 'UNDO', false); btn(P.ready, 'READY', true); }
  });
}
