// Table Defense on Phaser: a toy-town path, hatted blob towers, lumpy enemy blobs marching along a closed-form path.
import { makePath, pathAt } from '../shared/path.js';
import { TOWERS, towerStats, ENEMIES, enemyDist } from '../shared/td-model.js';
import { initKit, tickKit, word, blob, setFace, poke, shout, burst, card, hex, pick, SHOUT } from '../lib/kit.js';
import { INK } from '../lib/pixel.js';
import { syncTd, selectedTower, PICK_H, KEYS } from './td.js';

const WORLD = { kind: 'check', a: '#7fd36b', b: '#72c75f', speed: 0.001 };
const COLORS = { g: 0xffe066, b: 0xff8a3d, f: 0x7fd8ff }, HAT = { g: 'cone', b: 'top', f: 'sprout' };
export const stage = { background: '#7fd36b', create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  Object.assign(scene, { road: scene.add.graphics(), fx: scene.add.graphics(), hud: scene.add.graphics(), hudWords: [], hudKey: '', roadKey: '', hpBars: scene.add.graphics(), seenShots: new Set(), enemies: new Map(), phaseKey: '', topWords: null });
  scene.world.addAt(scene.road, 1); scene.world.add([scene.hpBars, scene.fx]); scene.ui.add(scene.hud);
  scene.top = word(scene, scene.ui, 3, 3, ' ', 4, '#ffffff').setOrigin(0);
  scene.wave = word(scene, scene.ui, 3, 9, ' ', 3.6, '#ffe66d').setOrigin(0);
}

function drawRoad(scene, s) {
  const g = scene.road.clear(), P = s.path, ink = hex(INK);
  const line = (w, c, a = 1) => { g.lineStyle(w, c, a).beginPath(); P.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.strokePath(); };
  line(14, ink, 0.55); line(12, 0xb48a54); line(9, 0xd9b26f);
  const e = P[P.length - 1], st = P[0];
  g.fillStyle(ink, 1).fillCircle(st[0], st[1], 6).fillStyle(0x2a1a14, 1).fillCircle(st[0], st[1], 4.6);            // the hole they crawl out of
  g.fillStyle(0xe8e0d0, 1).fillRect(e[0] - 6, e[1] - 4, 12, 9).lineStyle(1, ink, 1).strokeRect(e[0] - 6, e[1] - 4, 12, 9);   // the castle
  g.fillStyle(0xee4266, 1).fillTriangle(e[0] - 6, e[1] - 4, e[0], e[1] - 11, e[0] + 6, e[1] - 4).lineStyle(1, ink, 1).strokeTriangle(e[0] - 6, e[1] - 4, e[0], e[1] - 11, e[0] + 6, e[1] - 4);
  g.fillStyle(ink, 1).fillRect(e[0] - 1.5, e[1] + 0.5, 3, 4.5);
}

function hud(scene, f, s, v) {
  const sel = selectedTower(), gold = s.gold, key = `${sel}|${gold >= 50}|${gold >= 60}|${gold >= 80}|${v.dw}x${v.dh}`;
  if (key === scene.hudKey) return;
  scene.hudKey = key; scene.hud.clear(); scene.hudWords.forEach((w) => w.destroy()); scene.hudWords = [];
  const h = PICK_H({ w: v.dw, h: v.dh }), bw = v.dw / KEYS.length, y = v.dh - h;
  KEYS.forEach((k, i) => {
    const T = TOWERS[k], ok = gold >= T.cost;
    scene.hud.fillStyle(0xfff7d6, ok ? 0.95 : 0.55).fillRoundedRect(i * bw + 1, y + 1, bw - 2, h - 2, 2).lineStyle(k === sel ? 1.6 : 0.7, k === sel ? COLORS[k] : hex(INK), 1).strokeRoundedRect(i * bw + 1, y + 1, bw - 2, h - 2, 2);
    scene.hud.fillStyle(COLORS[k], ok ? 1 : 0.5).fillCircle(i * bw + bw * 0.22, y + h / 2, h * 0.22).lineStyle(0.6, hex(INK), 1).strokeCircle(i * bw + bw * 0.22, y + h / 2, h * 0.22);
    scene.hudWords.push(word(scene, scene.ui, i * bw + bw * 0.62, y + h / 2, `${T.name} ${T.cost}`, Math.min(h * 0.26, (bw * 0.6) / ((T.name.length + 4) * 0.62)), '#1a2330'));
  });
}

function update(scene, f) {
  const s = f.state, v = f.surface.view, now = f.now; if (!v) return;
  syncTd(f);
  tickKit(scene, f);
  const key = `${s.path.length}|${s.path[0]}|${s.path[s.path.length - 1]}`;
  if (key !== scene.roadKey) { scene.roadKey = key; drawRoad(scene, s); }
  const path = makePath(s.path), fx = scene.fx.clear(), bars = scene.hpBars.clear();
  // towers = hatted blobs, owner-coloured; level shown as pips
  const seenT = new Set();
  for (const t of s.towers) {
    seenT.add('t' + t.id);
    let o = scene.blobs.get('t' + t.id);
    if (!o) { o = blob(scene, { id: 't' + t.id, name: t.k, color: t.o }, t.x, t.y, { big: 0.55, hat: HAT[t.k] }); o.bob = 0; poke(o, 5); shout(scene, t.x, t.y - 9, pick(SHOUT.yay), '#fff7d6', 3.4); }
    if (o.lv !== t.lv) { if (o.lv) { poke(o, 6); burst(scene, t.x, t.y, COLORS[t.k], 8, 20, 4); } o.lv = t.lv; o.setData?.('lv', t.lv); }
    o.big = 0.5 + t.lv * 0.08;
    const firing = s.shots.some((h) => h.x0 === t.x && h.y0 === t.y && now - h.t0 < 250);
    setFace(scene, o, firing ? 'strain' : 'normal'); if (firing) poke(o, 0.4);
    if (firing) fx.lineStyle(0.5, 0xffffff, 0.35).strokeCircle(t.x, t.y, towerStats(t.k, t.lv).range);
    for (let i = 0; i < t.lv; i++) fx.fillStyle(0xffffff, 1).fillCircle(t.x + (i - (t.lv - 1) / 2) * 2.6, t.y + 7.5, 0.9).lineStyle(0.3, hex(INK), 1).strokeCircle(t.x + (i - (t.lv - 1) / 2) * 2.6, t.y + 7.5, 0.9);
  }
  // enemies: closed-form position, then lumpy blob with a health bar
  for (const e of s.enemies) {
    if (e.tb > now) continue;
    const E = ENEMIES[e.kind] || ENEMIES.grunt, p = pathAt(path, enemyDist(e, now)), id = 'e' + e.id;
    seenT.add(id);
    let o = scene.blobs.get(id);
    if (!o) { o = blob(scene, { id, name: e.kind, color: E.color }, p.x, p.y, { big: (E.r * 2.3) / 12.8 }); o.bob = 1; o.nextHop = 0; }
    o.x = p.x; o.y = p.y; o.baseY = p.y; o.lean = Math.cos(p.a) * 6;
    setFace(scene, o, e.slowUntil && now < e.slowUntil ? 'blink' : e.hp < e.max * 0.4 ? 'shock' : 'normal');
    if (e.hp !== o.hp) { if (o.hp !== undefined && e.hp < o.hp) poke(o, 2.5); o.hp = e.hp; }
    if (e.slowUntil && now < e.slowUntil) fx.lineStyle(0.8, 0x7fd8ff, 1).strokeCircle(p.x, p.y, E.r + 1.4);
    const bw = Math.max(6, E.r * 2.4), by = p.y - E.r - 3.4;
    bars.fillStyle(hex(INK), 0.7).fillRect(p.x - bw / 2 - 0.3, by - 0.3, bw + 0.6, 1.9).fillStyle(0x5ee27a, 1).fillRect(p.x - bw / 2, by, bw * Math.max(0, e.hp / e.max), 1.3);
  }
  for (const [id, o] of scene.blobs) if (!seenT.has(id)) {
    if (id[0] === 'e') burst(scene, o.x, o.y, hex(o.color || '#ffffff'), 6, 22, 5);
    scene.blobs.delete(id); o.destroy();
  }
  // shots + pings
  for (const h of s.shots) {
    const col = COLORS[h.k] || 0xffe066, k = (now - h.t0) / Math.max(1, h.t1 - h.t0);
    if (k >= 0 && k <= 1) { const x = h.x0 + (h.x1 - h.x0) * k, y = h.y0 + (h.y1 - h.y0) * k, k0 = Math.max(0, k - 0.25); fx.lineStyle(h.k === 'b' ? 1.8 : 1, col, 1).beginPath().moveTo(h.x0 + (h.x1 - h.x0) * k0, h.y0 + (h.y1 - h.y0) * k0).lineTo(x, y).strokePath(); }
    else if (k > 1 && k < 1.5 && h.k !== 'g') { const a = (k - 1) * 2; fx.lineStyle(1.2, col, 1 - a).strokeCircle(h.x1, h.y1, 4 + a * (h.k === 'b' ? 12 : 9)); if (h.k === 'b' && !scene.seenShots.has(h.t0 + ':' + h.x1)) { scene.seenShots.add(h.t0 + ':' + h.x1); shout(scene, h.x1, h.y1 - 6, pick(SHOUT.boom), '#ffe66d', 4); } }
  }
  for (const p of s.pings) { const a = (now - p.t) / 700; if (a < 0 || a > 1) continue; fx.lineStyle(1.3, p.ok ? 0x78ffa0 : 0xff5a5a, 1 - a).strokeCircle(p.x, p.y, 4 + a * 10); if (!p.ok) fx.lineBetween(p.x - 3, p.y - 3, p.x + 3, p.y + 3).lineBetween(p.x + 3, p.y - 3, p.x - 3, p.y + 3); }
  // HUD
  scene.top.setText(`GOLD ${s.gold}  LIVES ${s.lives}  WAVE ${Math.max(1, s.wave)}/${s.waves}`);
  const wait = (s.waveAt - now) / 1000;
  scene.wave.setText(s.phase === 'prep' && wait > 0 ? `Wave ${s.wave + 1} in ${Math.ceil(wait)}s: build!` : ' ');
  hud(scene, f, s, v);
  if (s.phase !== scene.phaseKey) {
    scene.phaseKey = s.phase; scene.over.removeAll(true); scene.letters = [];
    if (s.phase === 'won' || s.phase === 'lost') {
      const best = s.best ? ` best ${s.best.cleared}/${s.waves}${s.newBest ? ' NEW!' : ''}` : '';
      card(scene, v, { title: s.phase === 'won' ? 'TABLE DEFENDED!' : 'OVERRUN!', sub: `${s.cleared}/${s.waves} waves  ${s.kills} kills${best}`, color: s.phase === 'won' ? '#2ee6a8' : '#ee4266', hold: 0 });
    }
  }
}
