// Crazy Course on Phaser: a doodled paper world, blobs running a trap course that the players built against each other.
import { sampleBodies } from '../lib/snapshots.js';
import { PIECES, CHAR, sawPos, rectOf } from '../shared/course-model.js';
import { newEvents } from '../lib/juice.js';
import { initKit, tickKit, word, blob, setFace, poke, shout, burst, hex, pick, SHOUT, CREAM } from '../lib/kit.js';
import { INK, hatTexture } from '../lib/pixel.js';
import { syncCourse, heldKeys, selected, stripH as STRIP } from './course.js';

const WORLD = { kind: 'dots', a: '#f3ead7', b: '#eadfc6', speed: 0.002 };
export const stage = { background: '#f3ead7', create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  Object.assign(scene, { art: scene.add.graphics(), hud: scene.add.graphics(), hudWords: [], hudKey: '', seenFx: {}, phaseKey: '', tags: [] });
  scene.world.addAt(scene.art, 1); scene.ui.add(scene.hud);
  scene.top = word(scene, scene.ui, 0, 0, ' ', 3.8, '#1a2330').setOrigin(0);
  scene.banner = null;
}

function pieces(scene, f, s) {
  const g = scene.art.clear(), now = f.now, ink = hex(INK);
  (s.base || []).forEach((r, i) => { g.fillStyle(i ? 0x9bd18b : 0x8fb7e8, 1).fillRect(r.x, r.y, r.w, r.h + 40).lineStyle(1, ink, 1).strokeRect(r.x, r.y, r.w, r.h + 40); });
  const B = s.base || [];
  if (B[1]) { const x = B[1].x + B[1].w * 0.7, y = B[1].y; g.lineStyle(1, ink, 1).beginPath().moveTo(x, y).lineTo(x, y - 20).strokePath(); g.fillStyle(0xff6b6b, 1).fillTriangle(x, y - 20, x + 10 + Math.sin(now / 150) * 1.5, y - 16, x, y - 12); }
  const one = (p, a) => {
    if (p.kind === 'saw') {
      const q = sawPos(p, now);
      g.lineStyle(0.6, ink, 0.25 * a).beginPath().moveTo(p.x - p.amp, p.y).lineTo(p.x + p.amp, p.y).strokePath();
      const pts = []; for (let i = 0; i < 16; i++) { const an = (i / 16) * Math.PI * 2 + now / 90, r = i % 2 ? p.r * 0.8 : p.r; pts.push({ x: q.x + Math.cos(an) * r, y: q.y + Math.sin(an) * r }); }
      g.fillStyle(0xd9dde6, a).fillPoints(pts, true).lineStyle(0.8, ink, a).strokePoints(pts, true);
      return;
    }
    const r = rectOf(p);
    if (p.kind === 'spikes') {
      const n = Math.round(r.w / 4);
      for (let i = 0; i < n; i++) { const x = r.x + (i * r.w) / n, w = r.w / n; g.fillStyle(0xc9ccd6, a).fillTriangle(x, r.y + r.h, x + w / 2, r.y - 1, x + w, r.y + r.h).lineStyle(0.7, ink, a).strokeTriangle(x, r.y + r.h, x + w / 2, r.y - 1, x + w, r.y + r.h); }
    } else {
      g.fillStyle(p.kind === 'spring' ? 0xffd166 : p.kind === 'belt' ? 0x9aa4bd : 0xd7b98a, a).fillRect(r.x, r.y, r.w, r.h).lineStyle(0.9, ink, a).strokeRect(r.x, r.y, r.w, r.h);
      if (p.kind === 'spring') g.lineStyle(0.6, ink, a).beginPath().moveTo(r.x + 3, r.y + 1.5).lineTo(r.x + r.w - 3, r.y + 1.5).strokePath();
    }
    if (p.owner) { const o = s.players.find((q) => q.id === p.owner); if (o) g.fillStyle(hex(o.color), a).fillCircle(p.x, p.y + p.h / 2 + 1.6, 0.9); }
  };
  for (const p of s.pieces) one(p, 1);
  const ghost = selected.ghost;
  if (s.phase === 'place' && s.ready.includes(f.me) && ghost) one(ghost, 0.45);
  for (const q of s.pings) { const a = (now - q.t) / 700; if (a >= 0 && a <= 1) g.lineStyle(1, 0xdc3232, 1 - a).strokeCircle(q.x, q.y, 3 + a * 8); }
  for (const p of s.pieces) if (p.kind === 'belt') { const k = `${p.id}b`; (scene.belts ||= new Map()); let w = scene.belts.get(k); if (!w) { w = word(scene, scene.world, p.x, p.y, p.dir > 0 ? '▶▶▶' : '◀◀◀', 4, '#1a2330'); scene.belts.set(k, w); } }
}

function hud(scene, f, s, v) {
  const sel = selected.k, held = heldKeys(), me = f.me, offers = s.offers[me] || [];
  const mode = s.phase === 'pick' || s.phase === 'place' ? 'strip' : s.phase === 'run' ? 'pad' : '';
  const key = `${mode}|${offers.join()}|${sel}|${held.join()}|${v.dw}x${v.dh}`;
  if (key === scene.hudKey) return;
  scene.hudKey = key; scene.hud.clear(); scene.hudWords.forEach((w) => w.destroy()); scene.hudWords = [];
  const ink = hex(INK);
  if (mode === 'strip') {
    const h = STRIP(v.dw, v.dh), bw = v.dw / 3, y = v.dh - h;
    offers.forEach((k, i) => {
      const on = k === sel; scene.hud.fillStyle(0xffffff, on ? 0.95 : 0.7).fillRoundedRect(i * bw + 1, y + 1, bw - 2, h - 2, 2).lineStyle(on ? 1.2 : 0.6, on ? 0xe63946 : ink, 1).strokeRoundedRect(i * bw + 1, y + 1, bw - 2, h - 2, 2);
      scene.hudWords.push(word(scene, scene.ui, i * bw + bw / 2, y + h / 2, PIECES[k].name, Math.min(h * 0.26, (bw * 0.9) / (PIECES[k].name.length * 0.62)), '#1a2330'));
    });
  } else if (mode === 'pad') {
    const h = STRIP(v.dw, v.dh) * 1.4, y = v.dh - h, bw = v.dw / 4, xs = [0, bw, bw * 2], ws = [bw, bw, v.dw - bw * 2];
    [['◀', 'l'], ['▶', 'r'], ['JUMP', 'j']].forEach(([t, k], i) => {
      scene.hud.fillStyle(held.includes(k) ? 0xffd166 : 0xffffff, 0.85).fillRoundedRect(xs[i] + 1, y + 1, ws[i] - 2, h - 2, 2).lineStyle(0.6, ink, 1).strokeRoundedRect(xs[i] + 1, y + 1, ws[i] - 2, h - 2, 2);
      scene.hudWords.push(word(scene, scene.ui, xs[i] + ws[i] / 2, y + h / 2, t, h * 0.4, '#1a2330'));
    });
  }
}

function banner(scene, f, s, v) {
  const now = f.now; let t = '', sub = '';
  if (s.phase === 'pick') { t = 'PICK'; sub = `${Math.ceil((s.endsAt - now) / 1000)}s`; }
  else if (s.phase === 'place') { t = 'PLACE IT'; sub = s.ready.includes(f.me) ? 'placed! waiting...' : 'tap the table'; }
  else if (s.phase === 'run' && now < s.goAt) t = Math.ceil((s.goAt - now) / 500) > 1 ? 'READY' : 'GO!';
  else if (s.phase === 'score' || s.phase === 'done') { t = s.phase === 'done' ? `${s.players.find((p) => p.id === s.winner)?.name} WINS!` : s.result?.note || ''; sub = s.players.map((p) => `${p.name} ${p.score}${p.gain ? ` +${p.gain}` : ''}`).join('  '); }
  const key = `${t}|${sub}`;
  if (key === scene.bannerKey) return;
  scene.bannerKey = key; scene.banner?.forEach((o) => o.destroy()); scene.banner = [];
  if (!t) return;
  const size = Math.min(8, (v.dw * 0.8) / (Math.max(t.length, 3) * 0.62));
  const band = scene.add.rectangle(v.dw / 2, 18, v.dw, sub ? 18 : 12, 0xffffff, 0.8); scene.ui.add(band);
  scene.banner.push(band, word(scene, scene.ui, v.dw / 2, sub ? 15 : 18, t, size, '#1a2330'));
  if (sub) scene.banner.push(word(scene, scene.ui, v.dw / 2, 22.5, sub, Math.min(3.6, (v.dw * 0.9) / (sub.length * 0.62)), '#1a2330'));
}

function update(scene, f) {
  const s = f.state, v = f.surface.view; if (!v) return;
  syncCourse(f);
  tickKit(scene, f);
  pieces(scene, f, s);
  const pos = sampleBodies(f.history, f.now - f.delay), alive = new Set();
  for (const pl of s.players) {
    const b = pos.get(pl.id); if (!b || pl.status !== 'run') continue;
    alive.add(pl.id);
    let o = scene.blobs.get(pl.id);
    if (!o) { o = blob(scene, pl, b.x, b.y, { big: (CHAR.r * 2.3) / 12.8 }); o.bob = 0; o.tag = word(scene, scene.stuff, 0, 0, pl.name, 3, '#1a2330'); }
    const vx = b.vx ?? 0, vy = b.vy ?? 0;
    o.x = b.x; o.y = b.y; o.lean = Math.max(-14, Math.min(14, vx * 0.12));
    setFace(scene, o, Math.abs(vy) > 60 ? 'shock' : Math.abs(vx) > 5 ? 'strain' : 'normal');
    o.tag.setPosition(b.x, b.y - CHAR.r - 2.5);
  }
  for (const [id, o] of scene.blobs) if (!alive.has(id)) { o.tag?.destroy(); scene.blobs.delete(id); o.destroy(); }
  for (const e of newEvents(s.fx, scene.seenFx, f.now)) {
    if (e.k === 'splat' || e.k === 'smash') { burst(scene, e.x, e.y, hex(e.c || '#ffffff'), 14, 38, 6); shout(scene, e.x, e.y - 8, pick(SHOUT.splat), '#ee4266', 5); }
    else if (e.k === 'coin') burst(scene, e.x, e.y, 0xffd60a, 10, 28, 6);
    else if (e.k === 'boing' || e.k === 'jump') { burst(scene, e.x, e.y + CHAR.r, 0xffffff, 4, 14, 2); const o = scene.blobs.get(e.id); if (o) poke(o, 3); }
  }
  const mine = s.players.find((p) => p.id === f.me);
  scene.top.setPosition(3, 3).setText(`R${s.round}  *${mine?.score ?? 0}`);
  hud(scene, f, s, v); banner(scene, f, s, v);
  if (s.phase !== scene.phaseKey) {
    scene.phaseKey = s.phase;
    if (s.phase === 'done') { const wb = scene.blobs.get(s.winner); wb?.hat?.setTexture(hatTexture(scene, 'crown')); }
  }
  void CREAM;
}
