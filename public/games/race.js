// Client side of Horse Race. draw() renders the WHOLE world; the Surface clips it to this device.
export { stage } from './race.stage.js';           // Phaser renderer; draw() below is the Canvas 2D fallback
export const hint = 'Tap as fast as you can!';

export function draw(ctx, f) {
  const { state: s, world: W, now, me } = f;
  const lanes = s.horses.length || 1, laneH = W.h / lanes, m = Math.min(12, W.w * 0.04);
  const trackX0 = m, trackX1 = W.w - m;
  // lanes + finish line
  s.horses.forEach((h, i) => {
    ctx.fillStyle = i % 2 ? '#1c2230' : '#222a3b'; ctx.fillRect(0, i * laneH, W.w, laneH);
  });
  for (let k = 0; k < 8; k++) {
    ctx.fillStyle = k % 2 ? '#fff' : '#111';
    ctx.fillRect(trackX1 + 2, (W.h / 8) * k, 4, W.h / 8);
  }
  ctx.fillStyle = '#ffffff22'; ctx.fillRect(trackX0, 0, 1, W.h);

  const size = Math.min(laneH * 0.8, 60);
  ctx.fillStyle = '#fff'; // colour emoji inherit fillStyle alpha
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  s.horses.forEach((h, i) => {
    const age = Math.max(0, (now - f.stateAt) / 1000);                 // extrapolate between 20Hz updates
    const x = Math.min(1, h.x + h.v * age * (s.phase === 'racing' ? 1 : 0));
    const px = trackX0 + x * (trackX1 - trackX0 - size * 0.5) + size * 0.5, py = i * laneH + laneH / 2;
    ctx.save();
    ctx.translate(px, py); ctx.scale(-1, 1);                              // emoji horse faces left; flip to face right
    ctx.font = `${size}px serif`; ctx.fillText('🐎', 0, 0);
    ctx.restore();
    ctx.font = `bold ${Math.max(3, size * 0.22)}px system-ui`;
    ctx.fillStyle = h.color; ctx.fillText(h.name + (h.id === me ? ' ★' : ''), px - size * 0.2, py - size * 0.62);
  });

  // countdown, identical on every phone because it derives from the shared server clock
  const left = (s.startAt - now) / 1000;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (left > 0) {
    ctx.font = `bold ${Math.min(W.h * 0.8, 80)}px system-ui`;
    ctx.fillText(Math.ceil(left), W.w / 2, W.h / 2);
  } else if (left > -0.8) {
    ctx.font = `bold ${Math.min(W.h * 0.5, 50)}px system-ui`; ctx.fillText('GO!', W.w / 2, W.h / 2);
  }
  if (s.phase === 'done') {
    const w = s.horses.find((h) => h.id === s.winner);
    const fs = Math.min(W.h * 0.22, 24);
    ctx.font = `bold ${fs}px system-ui`;
    ctx.fillStyle = '#000b'; ctx.fillRect(0, W.h / 2 - fs, W.w, fs * 2);
    ctx.fillStyle = '#ffd84d'; ctx.fillText(`🏆 ${w ? w.name : '?'} wins!`, W.w / 2, W.h / 2);
  }
}

export function pointer(e) { return e.type === 'down' ? { tap: 1 } : null; }
