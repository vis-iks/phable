// Tiny Joust on Phaser: the table is a stack of grassy lanes; every pair charges at once. Mount, saddle, knight and lance are
// separate sprites from joust.art.js composed at one pixel scale, and the duel is played back from the server clock (joust.ui.js pose()).
import { initKit, tickKit, word, burst, shout, pill, card, hex } from '../lib/kit.js';
import { WORLDS, ACCENTS } from '../shared/palette.js';
import { INK } from '../lib/pixel.js';
import * as A from './joust.art.js';
import { MOUNTS, STANCES, TRACK } from '../shared/joust-model.js';
import { ui, panel, pose, sync, angleU, speedU, verdict } from './joust.ui.js';

const WORLD = WORLDS.joust;
export const stage = { background: WORLD.a, create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  for (const k of Object.keys(MOUNTS)) A.mountTexture(scene, k);
  A.tiltTexture(scene);
  Object.assign(scene, { lanesG: scene.add.graphics(), objs: [], decor: [], laneKey: '', worldKey: '', bannerKey: '', pan: scene.add.graphics(), pw: {}, rows: [], icons: {} });
  scene.world.addAt(scene.lanesG, 1);
  scene.ui.add(scene.pan);
  for (const k of Object.keys(MOUNTS)) { scene.icons[k] = scene.add.image(0, 0, 'jm2_' + k, 0).setOrigin(0.5, A.MG / A.MH).setVisible(false); scene.ui.add(scene.icons[k]); }
  scene.pill = pill(scene);
}

const accentOf = (pl, s) => ACCENTS[Math.max(0, s.players.findIndex((p) => p.id === pl.id)) % ACCENTS.length];

function drawLanes(scene, W, n) {
  const g = scene.lanesG.clear(), lh = W.h / n;
  for (let i = 0; i < n; i++) {
    if (i % 2) g.fillStyle(hex(WORLD.b), 0.55).fillRect(0, i * lh, W.w, lh);
    const gy = i * lh + lh * 0.66;
    g.fillStyle(0xf6e3c0, 0.75).fillRoundedRect(4, gy - 1.2, W.w - 8, 4.2, 2);                      // the sandy track
    for (let b = 0; b < 14; b++) g.fillStyle(0x58c98b, 0.9).fillRect(((b * 37 + i * 13) % 100) / 100 * W.w, gy + 4.5 + (b % 3) * 2, 0.8, 1.3);
  }
}

function build(scene, f, s, W, n) {
  for (const o of scene.objs) for (const k of ['mount', 'saddle', 'rider', 'lance', 'label']) o[k].destroy();
  scene.decor.forEach((d) => d.destroy()); scene.decor = []; scene.objs = [];
  const lh = W.h / n, mmU = (W.w - 24) / TRACK, sc = mmU / A.PX, img = (key, frame) => { const im = scene.add.image(0, 0, key, frame); scene.stuff.add(im); return im; };
  s.lanes.forEach((l, i) => {
    const gy = i * lh + lh * 0.66;
    const tilt = scene.add.tileSprite(12 + 18 * mmU, gy, (TRACK - 36) * A.PX, A.TILT_H, 'j_tilt', 0).setOrigin(0, 1).setScale(sc); scene.stuff.add(tilt); scene.decor.push(tilt);
    for (const side of ['a', 'b']) {
      const id = l[side]; if (!id) continue;
      const pl = s.players.find((p) => p.id === id); if (!pl) continue;
      const acc = accentOf(pl, s) === pl.color ? '#fff3dc' : accentOf(pl, s);
      const pen = img(A.pennantTexture(scene, pl.color), 0).setOrigin(0.2, 1).setScale(sc).setFlipX(side === 'b').setPosition(side === 'a' ? 5 : W.w - 5, gy); scene.decor.push(pen);
      const mount = img('jm2_goose', 0).setOrigin(0.5, A.MG / A.MH).setScale(sc);
      const saddle = img(A.saddleTexture(scene, pl.color, acc), 0).setOrigin(A.SD_OX / A.SDW, A.SD_OY / A.SDH).setScale(sc);
      const rider = img(A.riderTexture(scene, pl.color, acc), 0).setOrigin(A.RCX / A.RW, A.RCY / A.RH).setScale(sc);
      const lance = img(A.lanceTexture(scene, pl.color), 0).setScale(sc);
      const label = word(scene, scene.stuff, 0, 0, pl.name, 3, '#ffffff');
      scene.objs.push({ id, side, lane: i, mount, saddle, rider, lance, label, fired: false, lastTxt: '', punch: 0 });
    }
  });
}

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view; if (!v) return;
  sync(f);
  const n = Math.max(1, s.lanes.length), lh = W.h / n, mmU = (W.w - 24) / TRACK, sc = mmU / A.PX, X = (u) => 12 + u * mmU;
  const wk = `${Math.round(W.w)}x${Math.round(W.h)}x${n}`;
  if (wk !== scene.worldKey) { scene.worldKey = wk; scene.laneKey = ''; drawLanes(scene, W, n); }
  const lk = `${s.round}|${s.lanes.map((l) => l.a + '/' + l.b).join(',')}|${s.players.length}`;
  if (lk !== scene.laneKey) { scene.laneKey = lk; build(scene, f, s, W, n); }
  tickKit(scene, f);
  const FILL = window.Phaser.TintModes.FILL, MULT = window.Phaser.TintModes.MULTIPLY;
  for (const o of scene.objs) {
    const lane = s.lanes[o.lane]; if (!lane) continue;
    const gy = o.lane * lh + lh * 0.66, d = lane.duel, mine = o.id === f.me;
    const pl = s.players.find((p) => p.id === o.id);
    const idle = { x: o.side === 'a' ? 0 : TRACK, k: mine ? ui.kit : { mount: 'goose', stance: 'up', angle: 0 }, dir: o.side === 'a' ? 1 : -1, impact: false, t: -1, hit: false };
    const base = idle.k, M0 = MOUNTS[base.mount];
    idle.rider = { x: idle.x, y: M0.h + 2, rot: 0, down: false }; idle.lance = { x: idle.x, y: M0.h + STANCES[base.stance].shoulder, ang: base.angle, len: 12, broken: false };
    const p = d ? pose(d, o.side, f.now) : idle, M = MOUNTS[p.k.mount], kind = p.k.mount, flip = p.dir < 0;
    const secret = !d && !mine && s.phase === 'setup';
    const hop = M.hop && p.running ? Math.abs(Math.sin(f.now / 90)) * 1.6 : 0;
    const travelled = Math.abs(p.x - idle.x), frame = p.running ? 1 + Math.floor(((travelled / A.STRIDE[kind]) % 1) * 4) : 0, bob = A.mountBob(kind, frame) / A.PX;
    const breathe = p.running ? 0 : Math.sin(f.now / 420 + o.lane) * 0.12;
    o.mount.setTexture('jm2_' + kind, frame).setFlipX(flip).setPosition(X(p.x), gy - hop * mmU);
    if (secret !== o.secret) { o.secret = secret; for (const im of [o.mount, o.saddle, o.rider]) { if (secret) im.setTint(0x5a3a6e).setTintMode(FILL); else im.clearTint().setTintMode(MULT); } }
    const seat = A.SEAT[kind], up = (y) => gy - (y + hop + bob) * mmU;
    o.saddle.setFlipX(flip).setPosition(X(p.x) + p.dir * seat[0] * sc, up(M.h));
    const res = d ? (o.side === 'a' ? d.a : d.b) : null, thrown = !!(d && p.impact && res.falls);
    const mood = p.rider.down ? 'dead' : thrown || p.rider.y > M.h + 3 ? 'shock' : 'normal';
    o.punch *= 0.86;
    o.rider.setFrame(A.riderFrame(p.rider.down ? 'up' : p.k.stance, mood)).setFlipX(flip)
      .setPosition(X(p.rider.x) + (thrown ? 0 : p.dir * seat[0] * sc) - p.dir * o.punch * mmU, thrown ? gy - (p.rider.y + hop) * mmU : up(p.rider.y + breathe))
      .setRotation(-p.rider.rot * p.dir + (p.running ? 0.07 * p.dir : 0) - o.punch * 0.12 * p.dir);
    const showLance = !secret && (!p.rider.down || p.lance.broken), a = (p.lance.ang * Math.PI) / 180;
    o.lance.setVisible(showLance).setFrame(p.lance.broken ? 1 : 0).setFlipX(flip).setOrigin(flip ? 1 - A.L_OX / A.LW : A.L_OX / A.LW, A.L_OY / A.LH)
      .setPosition(X(p.lance.x) + (thrown ? 0 : p.dir * seat[0] * sc), thrown ? gy - (p.lance.y + hop) * mmU : up(p.lance.y + breathe)).setRotation(-a * p.dir);
    // clash
    if (d && !o.fired && p.impact) {
      o.fired = true;
      if (p.t - d.impactT < 1.2) {
        const other = o.side === 'a' ? d.b : d.a;
        if (res.hit || other.hit) burst(scene, X(p.rider.x), gy - (M.h + 3) * mmU, 0xffffff, 12, 22, 6);
        if (other.hit && !res.falls) o.punch = 2.2;
        if (o.side === 'a') shout(scene, X(p.x), gy - 14 * mmU, verdict(d), d.outcome === 'pass' ? '#ffffff' : '#ffd84d', 5.5);
      }
    }
    const txt = s.phase === 'result' && pl ? `${pl.name} +${pl.gain}` : `${pl?.name || ''}${s.phase === 'setup' && (o.side === 'a' ? lane.la : lane.lb) ? ' LOCKED' : ''}`;
    if (txt !== o.lastTxt) { o.lastTxt = txt; o.label.setText(txt); }
    o.label.setPosition(o.side === 'a' ? 3 + o.label.textWidth / 2 : W.w - 3 - o.label.textWidth / 2, o.lane * lh + 4);
  }
  hud(scene, f, s, v);
}

function hud(scene, f, s, v) {
  const me = s.players.find((p) => p.id === f.me);
  if (me) scene.pill.set(`${me.name} ${me.score}p  R${s.round}/${s.rounds}`, me.color); else scene.pill.hide();
  const used = new Set(), P = ui.active ? panel(v.dw, v.dh) : null, G = scene.pan.clear();
  const lab = (key, x, y, str, size, color = '#ffffff') => {
    const w = scene.pw[key] || (scene.pw[key] = word(scene, scene.ui, 0, 0, ' ', size, color)); used.add(key);
    w.setText(str).setVisible(true).setPosition(x, y); w.setColor(color); return w;
  };
  if (scene.prev) for (const im of Object.values(scene.prev)) im.setVisible(!!P);
  if (P) {
    const k = ui.kit, top = P.mounts[0].y - 6;
    // the fitting room: your knight, large, above the controls. Only this phone sees it.
    G.fillStyle(hex(WORLD.a), 1).fillRect(0, 17, v.dw, v.dh - 17);
    G.fillStyle(0xf6e3c0, 0.8).fillRoundedRect(6, top - 4.5, v.dw - 12, 5, 2.5);
    if (!scene.prev && me) {
      const acc = accentOf(me, s) === me.color ? '#fff3dc' : accentOf(me, s), im = (key) => { const o = scene.add.image(0, 0, key, 0); scene.ui.add(o); return o; };
      scene.prev = { mount: im('jm2_goose').setOrigin(0.5, A.MG / A.MH), saddle: im(A.saddleTexture(scene, me.color, acc)).setOrigin(A.SD_OX / A.SDW, A.SD_OY / A.SDH),
        rider: im(A.riderTexture(scene, me.color, acc)).setOrigin(A.RCX / A.RW, A.RCY / A.RH), lance: im(A.lanceTexture(scene, me.color)).setOrigin(A.L_OX / A.LW, A.L_OY / A.LH) };
    }
    if (scene.prev) {
      const M = MOUNTS[k.mount], ps = Math.min(0.7, (top - 22) / 50, (v.dw - 10) / 76), u = ps * A.PX, gy = top - 3, cx = v.dw / 2 - 6 * ps;
      const frame = 1 + Math.floor(((f.now / (900 - k.speed * 110)) % 1) * 4), bob = A.mountBob(k.mount, frame) / A.PX, seat = A.SEAT[k.mount], sx = cx + seat[0] * ps, up = (y) => gy - (y + bob) * u;
      scene.prev.mount.setTexture('jm2_' + k.mount, frame).setScale(ps).setPosition(cx, gy);
      scene.prev.saddle.setScale(ps).setPosition(sx, up(M.h));
      scene.prev.rider.setFrame(A.riderFrame(k.stance, 'normal')).setScale(ps).setPosition(sx, up(M.h + 2));
      scene.prev.lance.setScale(ps).setPosition(sx, up(M.h + STANCES[k.stance].shoulder)).setRotation((-k.angle * Math.PI) / 180);
    }
    G.fillStyle(0x2e1f3e, 0.35).fillRoundedRect(1, P.mounts[0].y - 4, v.dw - 2, v.dh - P.mounts[0].y + 3, 2);
    const box = (r, on, c = 0xff8a5c) => { G.fillStyle(on ? c : 0x2e1f3e, on ? 1 : 0.8).fillRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4).lineStyle(0.6, hex(INK), 1).strokeRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4); };
    const is = Math.min((P.mounts[0].w - 1.5) / 44, (P.mounts[0].h - 4.5) / 46);
    for (const m of P.mounts) { box(m, k.mount === m.k); scene.icons[m.k].setVisible(true).setScale(is).setPosition(m.x + m.w / 2 - 2 * is, m.y + m.h - 3.6); lab('m' + m.k, m.x + m.w / 2, m.y + m.h - 2.6, MOUNTS[m.k].name.slice(0, 5), 2.1); }
    for (const m of P.stances) { box(m, k.stance === m.k); lab('s' + m.k, m.x + m.w / 2, m.y + m.h / 2 - 1.5, STANCES[m.k].name, 3.2); }
    for (const [key, r, u, text] of [['a', P.angle, angleU(k), `LANCE ${k.angle > 0 ? '+' : ''}${k.angle}`], ['p', P.speed, speedU(k), `SPEED ${k.speed}/5`]]) {
      box(r, false); G.fillStyle(0xffd84d, 1).fillRoundedRect(r.x + 0.4, r.y, Math.max(2, (r.w - 0.8) * u), r.h, 1.4);
      lab('sl' + key, r.x + r.w / 2, r.y + r.h / 2 - 1.5, text, 3.2, '#ffffff');
    }
    box(P.lock, true, 0x58c98b); lab('lock', P.lock.x + P.lock.w / 2, P.lock.y + P.lock.h / 2 - 1.8, 'LOCK IN', 3.8, '#0b4d36');
    lab('help', v.dw / 2, 19.5, MOUNTS[k.mount].blurb, 2.6, '#fff3dc');
    lab('time', v.dw - 8, 12, `${Math.max(0, Math.ceil((s.endsAt - f.now) / 1000)) || ''}`, 4, '#ffd84d');
  } else if (s.phase === 'setup') {
    const lane = s.lanes.find((l) => l.a === f.me || l.b === f.me);
    lab('wait', v.dw / 2, v.dh - 20, lane ? 'LOCKED. Waiting...' : 'Spectating', 3.6, '#fff3dc');
  }
  if (!P) for (const im of Object.values(scene.icons)) im.setVisible(false);
  for (const [key, w] of Object.entries(scene.pw)) if (!used.has(key)) w.setVisible(false);
  scene.rows.forEach((r) => r.destroy()); scene.rows = [];
  if (!P && s.phase !== 'setup') [...s.players].sort((a, b) => b.score - a.score).slice(0, 8).forEach((p, i) => scene.rows.push(word(scene, scene.ui, v.dw - 4, v.dh - 6 - i * 5, `${p.name} ${p.score}`, 3.6, p.color).setOrigin(1)));
  const bk = s.phase === 'intro' ? `R${s.round}` : s.phase === 'done' ? 'done' : '';
  if (bk !== scene.bannerKey) {
    scene.bannerKey = bk; scene.over.removeAll(true); scene.letters = [];
    if (bk === 'done') { const w = s.players.filter((p) => s.winners?.includes(p.id)).map((p) => p.name).join(' & '); card(scene, v, { title: `${w} WINS`, top: 'TINY JOUST', color: '#9b7bf0', hold: 0 }); }
    else if (bk) card(scene, v, { title: `ROUND ${s.round}`, top: 'TINY JOUST', sub: 'mount up!', color: '#f25c6e', hold: 1500 });
  }
}
