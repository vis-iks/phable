// Tiny Battle Simulator on Phaser: armies of jelly-blobs in hats. Prep shows the two sides and the placement panel; the fight is the
// server's physics (snapshots), so shoves and explosions look the same on every phone. Units knocked off the table fall off with a scream.
import { sampleBodies } from '../lib/snapshots.js';
import { WORLDS } from '../shared/palette.js';
import { initKit, tickKit, word, blob, setFace, poke, burst, shout, pill, card, hex } from '../lib/kit.js';
import { pixelTexture, INK } from '../lib/pixel.js';
import { UNITS, TRAPS, FORMATIONS, PICK_KEYS, FORM_KEYS, costOf, isTrap, formation, zone } from '../shared/battle-model.js';
import { ui, panel, voteButtons, sync, AI_COLOR, teamName } from './battle.ui.js';

const WORLD = WORLDS.battle;
export const stage = { background: WORLD.a, create, update };

const HATS = {
  knight: { rows: ['...r...', '..ggg..', '.ggggg.', 'ggggggg', 'gooooog'], pal: { g: '#c8d0e0', r: '#f25c6e', o: INK } },
  archer: { rows: ['..ggg..', '.ggggg.', 'ggggggg', 'g.....g'], pal: { g: '#2f9e4f' } },
  wizard: { rows: ['....p....', '...ppp...', '...pyp...', '..ppppp..', '.ppppppp.', 'ppppppppp'], pal: { p: '#9b7bf0', y: '#ffd84d' } },
  bomber: { rows: ['....y.', '...oy.', '..oo..', '.oooo.', 'oooooo', 'oooooo', '.oooo.'], pal: { o: INK, y: '#ffa53c' } },
};
const SHAPE = { knight: 'bean', archer: 'egg', jelly: 'ball', bomber: 'pear', wizard: 'egg' };
const SHORT = { knight: 'Knight', archer: 'Archer', jelly: 'Jelly', bomber: 'Bomb', wizard: 'Wizard', spikes: 'Spikes', mine: 'Mine' };

function create(scene, f) {
  initKit(scene, f, WORLD);
  for (const [k, h] of Object.entries(HATS)) pixelTexture(scene, 'bh_' + k, h.rows, h.pal);
  Object.assign(scene, { zonesG: scene.add.graphics(), trapsG: scene.add.graphics(), fxG: scene.add.graphics(), barsG: scene.add.graphics(), edgeG: scene.add.graphics(), pan: scene.add.graphics(), pw: {}, rows: [], bannerKey: '', worldKey: '', unitHat: new Map() });
  scene.world.addAt(scene.zonesG, 1); scene.world.addAt(scene.trapsG, 2); scene.world.add(scene.fxG); scene.world.add(scene.barsG); scene.world.add(scene.edgeG);
  scene.ui.add(scene.pan);
  scene.pill = pill(scene);
  scene.top = word(scene, scene.ui, 0, 0, ' ', 4, '#ffffff');
}

const colorOf = (s, id) => (id === 'ai' ? AI_COLOR : s.players.find((p) => p.id === id)?.color || '#999999');

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view, now = f.now; if (!v) return;
  sync(f);
  const S = s.S, me = s.players.find((p) => p.id === f.me);
  const wk = `${Math.round(W.w)}x${Math.round(W.h)}`;
  if (wk !== scene.worldKey) { scene.worldKey = wk; scene.edgeG.clear().lineStyle(1.6, hex(INK), 1).strokeRect(0, 0, W.w, W.h); }
  tickKit(scene, f, (e) => {
    if (e.x === undefined) return true;
    const big = e.s > 1.2;
    if (e.k === 'boom') { burst(scene, e.x, e.y, 0xffa53c, 16, 30, 6); burst(scene, e.x, e.y, 0xffd84d, 8, 18, 4); if (big || Math.random() < 0.5) shout(scene, e.x, e.y - 3, 'BOOM!', '#ffd84d', 5); }
    else if (e.k === 'pop') { burst(scene, e.x, e.y, 0xffa53c, 12, 26, 4); shout(scene, e.x, e.y - 3, 'POP', '#ffd84d', 4); }
    else if (e.k === 'fall') { burst(scene, e.x, e.y, e.c ? hex(e.c) : 0xffffff, 6, 14, 2); shout(scene, e.x, e.y, 'AAAH!', '#ffffff', 4.5); }
    else if (e.k === 'die') burst(scene, e.x, e.y, e.c ? hex(e.c) : 0xffffff, 8, 20, 5);
    else if (e.k === 'hit') burst(scene, e.x, e.y, hex(e.c || '#ffffff'), 3, 10, 2);
    else if (e.k === 'plop') burst(scene, e.x, e.y, hex(e.c || '#ffffff'), 5, 10, 2);
    else if (e.k === 'nope') shout(scene, e.x, e.y, 'NO', '#ff7aa8', 4);
    else return true;
    return false;
  });
  const battling = s.phase === 'battle' || (s.phase === 'result' && s.bodies?.length);
  const pos = battling ? sampleBodies(f.history, now - f.delay) : null;

  // zones
  const Z = scene.zonesG.clear();
  if (s.phase === 'prep' || s.phase === 'vote') for (const t of [0, 1]) {
    const z = zone(W, t), mine = me && me.team === t && s.mode === 'versus' || (s.mode === 'coop' && t === 0);
    Z.fillStyle(t ? 0xf25c6e : 0x5a86f2, mine ? 0.2 : 0.1).fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0).lineStyle(0.6, hex(INK), mine ? 0.7 : 0.25).strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
  }
  // traps
  const T = scene.trapsG.clear();
  for (const t of s.traps) {
    const R = TRAPS[t.k].r * S, c = hex(colorOf(s, t.o));
    if (t.k === 'spikes') { for (let i = 0; i < 4; i++) { const x = t.x + (i - 1.5) * R * 0.55; T.fillStyle(0xdde3ee, 1).fillTriangle(x - R * 0.3, t.y + R * 0.5, x + R * 0.3, t.y + R * 0.5, x, t.y - R * 0.6).lineStyle(0.4, hex(INK), 1).strokeTriangle(x - R * 0.3, t.y + R * 0.5, x + R * 0.3, t.y + R * 0.5, x, t.y - R * 0.6); } T.fillStyle(c, 1).fillRect(t.x - R * 0.9, t.y + R * 0.5, R * 1.8, 0.7); }
    else { T.fillStyle(hex(INK), 1).fillCircle(t.x, t.y, R * 0.8).fillStyle(c, 1).fillCircle(t.x, t.y, R * 0.35); if (Math.floor(now / 400) % 2) T.fillStyle(0xf25c6e, 1).fillCircle(t.x, t.y - R * 0.9, 0.7); }
  }
  // units
  const alive = new Set(), B = scene.barsG.clear();
  for (const u of s.units) {
    alive.add(u.id);
    const U = UNITS[u.k], r = U.r * S, b = pos?.get(u.id);
    let o = scene.blobs.get(u.id);
    if (!o) {
      o = blob(scene, { id: u.id, name: u.id, color: colorOf(s, u.o) }, u.x, u.y, { big: (2 * r) / 12.8, hat: null, key: u.id, look: u.o + u.k, shape: SHAPE[u.k], plain: true });
      if (HATS[u.k]) { const hi = scene.add.image(0, o.hatY, 'bh_' + u.k).setOrigin(0.5, 1).setScale(0.8); o.add(hi); o.hat = hi; }
      o.hp = u.h;
    }
    if (u.h < o.hp) poke(o, 3 + (o.hp - u.h) * 0.4); o.hp = u.h;
    o.bob = s.phase === 'prep' ? 1 : 0;
    const x = b ? b.x : u.x, y = b ? b.y : u.y; o.baseY = y; o.x = x; if (!o.bob) o.y = y;
    o.lean = b ? (b.a * 180) / Math.PI : 0;
    const sp = b ? Math.hypot(b.vx ?? 0, b.vy ?? 0) : 0;
    const win = s.phase === 'result' && s.result && s.result.win === u.t;
    setFace(scene, o, win ? 'happy' : sp > 7 * S ? 'shock' : sp > 1.5 * S ? 'strain' : 'normal');
    if (u.h < 8) { const w = r * 1.8; B.fillStyle(hex(INK), 0.85).fillRect(x - w / 2 - 0.3, y - r - 2.2, w + 0.6, 1.5).fillStyle(u.h > 4 ? 0x58c98b : u.h > 2 ? 0xffd84d : 0xf25c6e, 1).fillRect(x - w / 2, y - r - 2, w * (u.h / 8), 0.9); }
  }
  for (const [id, o] of scene.blobs) if (!alive.has(id)) {                      // fell, died or blew up: a short spin out
    scene.blobs.delete(id);
    scene.tweens.add({ targets: o, scaleX: 0, scaleY: 0, angle: o.angle + 300, alpha: 0, duration: 380, ease: 'Quad.easeIn', onComplete: () => o.destroy() });
  }
  // arrows and fireballs
  const X = scene.fxG.clear();
  for (const h of s.shots) {
    const dur = h.k === 'f' ? 450 : 260, k = (now - h.t) / dur; if (k < 0 || k > 1) continue;
    const x = h.x0 + (h.x1 - h.x0) * k, y = h.y0 + (h.y1 - h.y0) * k;
    if (h.k === 'f') X.fillStyle(0xffa53c, 1).fillCircle(x, y, 1.6).fillStyle(0xffd84d, 1).fillCircle(x, y, 0.8);
    else { const k0 = Math.max(0, k - 0.3); X.lineStyle(0.8, hex(INK), 1).beginPath().moveTo(h.x0 + (h.x1 - h.x0) * k0, h.y0 + (h.y1 - h.y0) * k0).lineTo(x, y).strokePath(); }
  }
  hud(scene, f, s, v, me);
}

function hud(scene, f, s, v, me) {
  const now = f.now;
  if (me) scene.pill.set(`${me.name} ${me.score}p  ${s.round ? 'R' + s.round + '/' + s.rounds : ''}`, me.color); else scene.pill.hide();
  const used = new Set(), G = scene.pan.clear();
  const lab = (key, x, y, str, size, color = '#ffffff') => {
    const w = scene.pw[key] || (scene.pw[key] = word(scene, scene.ui, 0, 0, ' ', size, color)); used.add(key);
    w.setText(str).setVisible(true).setPosition(x, y); w.setColor(color); return w;
  };
  const box = (r, on, c = 0xff8a5c) => { G.fillStyle(on ? c : 0x2e1f3e, on ? 1 : 0.82).fillRoundedRect(r.x + 0.3, r.y, r.w - 0.6, r.h, 1.2).lineStyle(0.5, hex(INK), 1).strokeRoundedRect(r.x + 0.3, r.y, r.w - 0.6, r.h, 1.2); };
  if (s.phase === 'vote') {
    G.fillStyle(0x2e1f3e, 0.45).fillRoundedRect(2, v.dh * 0.26, v.dw - 4, v.dh * 0.5, 2);
    lab('vt', v.dw / 2, v.dh * 0.29, 'HOW DO WE FIGHT?', 4, '#ffd84d');
    for (const b of voteButtons(v.dw, v.dh)) { box(b, ui.voted === b.k); lab('v' + b.k, b.x + b.w / 2, b.y + b.h / 2 - 2.2, b.k === 'versus' ? 'VERSUS' : 'CO-OP vs AI', 4.4); }
    lab('vh', v.dw / 2, v.dh * 0.71, 'most votes wins, a tie fights each other', 2.4, '#fff3dc');
  } else if (s.phase === 'prep' && me) {
    const bud = me.budget || 1, left = bud - (me.spent || 0);
    G.fillStyle(hex(INK), 0.8).fillRect(4, 11.5, v.dw - 8, 2.6).fillStyle(left < 0 ? 0xf25c6e : 0xffd84d, 1).fillRect(4.3, 11.8, (v.dw - 8.6) * Math.max(0, left / bud), 2);
    lab('bud', v.dw / 2, 15.5, `${left} LEFT OF ${bud}  ${teamName(me.team)} SIDE`, 3.2, '#ffffff');
    if (ui.ready) lab('wait', v.dw / 2, v.dh - 20, 'READY! waiting for the others...', 3.6, '#fff3dc');
    else {
      const P = panel(v.dw, v.dh), k = ui.kind, n = isTrap(k) || ui.form === 'solo' ? 1 : formation(ui.form, k, me.team, 1).length;
      G.fillStyle(0x2e1f3e, 0.3).fillRoundedRect(1, P.top, v.dw - 2, v.dh - P.top + 1, 2);
      for (const b of P.picks) { box(b, ui.kind === b.k); lab('p' + b.k, b.x + b.w / 2, b.y + 2.2, SHORT[b.k], 2, '#ffffff'); lab('c' + b.k, b.x + b.w / 2, b.y + 7.3, String(costOf(b.k)), 3.4, '#ffd84d'); }
      for (const b of P.forms) { box(b, ui.form === b.k && !isTrap(k), 0x58c98b); lab('f' + b.k, b.x + b.w / 2, b.y + 2.8, FORMATIONS[b.k], 3); }
      box(P.undo, false); lab('undo', P.undo.x + P.undo.w / 2, P.undo.y + 3, 'UNDO', 3.4); box(P.ready, true, 0x58c98b); lab('rdy', P.ready.x + P.ready.w / 2, P.ready.y + 2.6, 'READY', 4.2);
      const info = (UNITS[k] || TRAPS[k]).blurb;
      lab('info', v.dw / 2, P.top - 3.3, `${SHORT[k]} x${n} = ${costOf(k) * n}: ${info}`, 2.3, '#fff3dc');
    }
  } else if (s.phase === 'battle' || s.phase === 'result') {
    const cnt = [0, 0]; for (const u of s.units) cnt[u.t]++;
    const left = Math.max(0, Math.ceil((s.endsAt - now) / 1000));
    lab('cnt', v.dw / 2, 12, `${cnt[0]}  v  ${cnt[1]}${s.phase === 'battle' && now > (s.goAt || 0) ? '   ' + left + 's' : ''}`, 4.4, '#ffffff');
  }
  for (const [key, w] of Object.entries(scene.pw)) if (!used.has(key)) w.setVisible(false);
  scene.rows.forEach((r) => r.destroy()); scene.rows = [];
  if (s.phase !== 'vote' && !(s.phase === 'prep' && !ui.ready)) [...s.players].sort((a, b) => b.score - a.score).slice(0, 8).forEach((p, i) => scene.rows.push(word(scene, scene.ui, v.dw - 3, v.dh - 5 - i * 4.6, `${p.name} ${p.score}${p.gain && s.phase === 'result' ? ' +' + p.gain : ''}`, 3.3, p.color).setOrigin(1)));
  // title cards
  const r = s.result, mode = s.mode;
  const bk = s.phase === 'prep' ? `P${s.round}` : s.phase === 'battle' && now < (s.goAt || 0) + 900 ? `B${s.round}` : s.phase === 'result' ? `R${s.round}` : s.phase === 'done' ? 'done' : '';
  if (bk !== scene.bannerKey) {
    scene.bannerKey = bk; scene.over.removeAll(true); scene.letters = [];
    const meTeam = me?.team;
    if (bk[0] === 'P') card(scene, v, { title: `ROUND ${s.round}`, top: 'TINY BATTLE', sub: mode === 'coop' ? 'beat the AI army!' : 'place your army!', color: '#5a86f2', hold: 1600 });
    else if (bk[0] === 'B') card(scene, v, { title: 'FIGHT!', color: '#f25c6e', hold: 700 });
    else if (bk[0] === 'R' && r) {
      const title = r.win === -1 ? 'DRAW' : mode === 'coop' ? (r.win === 0 ? 'VICTORY!' : 'DEFEATED') : `${teamName(r.win)} WINS`;
      card(scene, v, { title, sub: me ? `+${me.gain || 0} points` : '', color: r.win === -1 ? '#9b7bf0' : mode === 'coop' ? (r.win === 0 ? '#58c98b' : '#f25c6e') : (r.win === meTeam ? '#58c98b' : '#f25c6e'), hold: 3200 });
    } else if (bk === 'done') { const w = s.players.filter((p) => s.winners?.includes(p.id)).map((p) => p.name).join(' & '); card(scene, v, { title: `${w} WINS`, top: 'TINY BATTLE', color: '#9b7bf0', hold: 0 }); }
  }
}
void PICK_KEYS; void FORM_KEYS;
