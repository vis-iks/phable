// Tiny Joust on Phaser: the table is a stack of grassy lanes; every pair charges at once. Mount, saddle, knight and lance are
// separate sprites from joust.art.js composed at one pixel scale, and the duel is played back from the server clock (joust.ui.js pose()).
import { initKit, tickKit, word, burst, shout, pill, card, hex } from '../lib/kit.js';
import { WORLDS, ACCENTS } from '../shared/palette.js';
import { INK } from '../lib/pixel.js';
import * as A from './joust.art.js';
import { stats, bars, geom, starter, canBuy, GEAR, LOOK, LOOK_KEYS, TRACK, SHOULDER } from '../shared/joust-model.js';
import { ui, panel, pose, sync, preview, verdict, cellCount } from './joust.ui.js';

const WORLD = WORLDS.joust;
export const stage = { background: WORLD.a, create, update };

function create(scene, f) {
  initKit(scene, f, WORLD);
  const blank = A.mountTexture(scene, starter('goose')); scene.blank = blank;
  A.tiltTexture(scene);
  Object.assign(scene, { lanesG: scene.add.graphics(), objs: [], decor: [], laneKey: '', worldKey: '', bannerKey: '', pan: scene.add.graphics(), pw: {}, rows: [], icons: [] });
  scene.world.addAt(scene.lanesG, 1);
  scene.ui.add(scene.pan);
  for (let i = 0; i < 9; i++) { scene.icons[i] = scene.add.image(0, 0, blank, 0).setOrigin(0.5, A.MG / A.MH).setVisible(false); scene.ui.add(scene.icons[i]); }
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
  for (const o of scene.objs) for (const k of ['banner', 'mount', 'saddle', 'rider', 'lance', 'label']) o[k].destroy();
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
      const banner = img(A.bannerTexture(scene, pl.color, acc), 0).setScale(sc).setVisible(false);
      const lance = img(A.lanceTexture(scene, pl.color), 0).setScale(sc);                    // behind the mount: it passes the far side of the neck, so the animal stays in view
      const mount = img(scene.blank, 0).setOrigin(0.5, A.MG / A.MH).setScale(sc);
      const saddle = img(A.saddleTexture(scene, pl.color, acc), 0).setOrigin(A.SD_OX / A.SDW, A.SD_OY / A.SDH).setScale(sc);
      const rider = img(A.riderTexture(scene, pl.color, acc), 0).setOrigin(A.RCX / A.RW, A.RCY / A.RH).setScale(sc);
      const label = word(scene, scene.stuff, 0, 0, pl.name, 3, '#ffffff');
      scene.objs.push({ id, side, lane: i, banner, mount, saddle, rider, lance, label, color: pl.color, acc, fired: false, lastTxt: '', punch: 0 });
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
  for (const o of scene.objs) {
    const lane = s.lanes[o.lane]; if (!lane) continue;
    const gy = o.lane * lh + lh * 0.66, d = lane.duel;
    const pl = s.players.find((p) => p.id === o.id);
    const G0 = s.mounts[o.id] || starter('goose'), h0 = stats(G0).h, x0 = o.side === 'a' ? 0 : TRACK;
    const idle = { x: x0, g: G0, dir: o.side === 'a' ? 1 : -1, impact: false, t: -1, hit: false, hop: 0, running: false, rider: { x: x0, y: h0 + 2, rot: 0, down: false }, lance: { x: x0, y: h0 + SHOULDER, ang: 0, len: 12, broken: false } };
    const p = d ? pose(d, o.side, f.now) : idle, G = p.g, m = geom(G), M = { h: m.seatY / A.PX }, flip = p.dir < 0, hop = p.hop;
    const travelled = Math.abs(p.x - x0), frame = p.running ? 1 + Math.floor(((travelled / A.stride(G)) % 1) * 4) : 0, bob = A.mountBob(G, frame) / A.PX;
    const breathe = p.running ? 0 : Math.sin(f.now / 420 + o.lane) * 0.12, mk = A.mountKey(G);
    if (mk !== o.mk) { o.mk = mk; A.mountTexture(scene, G); }
    o.mount.setTexture(mk, frame).setFlipX(flip).setPosition(X(p.x), gy - hop * mmU);
    const seat = [m.seatX], up = (y) => gy - (y + hop + bob) * mmU;
    o.saddle.setFlipX(flip).setPosition(X(p.x) + p.dir * seat[0] * sc, up(M.h));
    const res = d ? (o.side === 'a' ? d.a : d.b) : null, thrown = !!(d && p.impact && res.falls);
    const mood = p.rider.down ? 'dead' : thrown || p.rider.y > M.h + 3 ? 'shock' : 'normal';
    o.punch *= 0.86;
    const gear = s.gear?.[o.id] || [], look = s.looks?.[o.id], gk = gear.join() + JSON.stringify(look || 0);
    if (gk !== o.gk) { o.gk = gk; o.rkey = A.riderTexture(scene, o.color, o.acc, gear, look); }
    o.banner.setVisible(gear.includes('banner') && !p.rider.down && !thrown).setFrame(Math.floor(f.now / (p.running ? 70 : 150)) % A.B_FRAMES).setFlipX(flip).setOrigin(flip ? 1 - A.B_OX / A.BW : A.B_OX / A.BW, 1)
      .setPosition(X(p.rider.x) + p.dir * (seat[0] - 6) * sc, up(p.rider.y - 1.5));
    o.rider.setTexture(o.rkey, A.riderFrame(p.rider.down || !p.running ? 'up' : 'lean', mood)).setFlipX(flip)
      .setPosition(X(p.rider.x) + (thrown ? 0 : p.dir * seat[0] * sc) - p.dir * o.punch * mmU, thrown ? gy - (p.rider.y + hop) * mmU : up(p.rider.y + breathe))
      .setRotation(-p.rider.rot * p.dir + (p.running ? 0.07 * p.dir : 0) - o.punch * 0.12 * p.dir);
    const showLance = !p.rider.down || p.lance.broken, a = (p.lance.ang * Math.PI) / 180;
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
  const used = new Set(), P = ui.active ? panel(v.dw, v.dh, cellCount()) : null, knight = ui.tab === 'knight', G = scene.pan.clear();
  const lab = (key, x, y, str, size, color = '#ffffff') => {
    const w = scene.pw[key] || (scene.pw[key] = word(scene, scene.ui, 0, 0, ' ', size, color)); used.add(key);
    w.setText(str).setVisible(true).setPosition(x, y); w.setColor(color); return w;
  };
  if (scene.prev) for (const im of Object.values(scene.prev)) im.setVisible(!!P);
  scene.icons.forEach((im, i) => im.setVisible(!!P && !knight && i < ui.opts.length));
  if (P) {
    const mine = s.mounts[f.me], kid = preview(f), top = P.top - 2, box = (r, on, c = 0xff8a5c) => { G.fillStyle(on ? c : 0x2e1f3e, on ? 1 : 0.8).fillRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4).lineStyle(0.6, hex(INK), 1).strokeRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4); };
    // the fitting room: the mount you are about to ride, large, with what it is good at. Only this phone shows it.
    G.fillStyle(hex(WORLD.a), 1).fillRect(0, 17, v.dw, v.dh - 17);
    G.fillStyle(0xf6e3c0, 0.8).fillRoundedRect(3, top - 4.5, v.dw * 0.6, 5, 2.5);
    if (!scene.prev && me) {
      const acc = scene.prevAcc = accentOf(me, s) === me.color ? '#fff3dc' : accentOf(me, s), im = (key) => { const o = scene.add.image(0, 0, key, 0); scene.ui.add(o); return o; };
      scene.prev = { banner: im(A.bannerTexture(scene, me.color, acc)).setOrigin(A.B_OX / A.BW, 1), mount: im(scene.blank).setOrigin(0.5, A.MG / A.MH), saddle: im(A.saddleTexture(scene, me.color, acc)).setOrigin(A.SD_OX / A.SDW, A.SD_OY / A.SDH),
        rider: im(A.riderTexture(scene, me.color, acc)).setOrigin(A.RCX / A.RW, A.RCY / A.RH), lance: im(A.lanceTexture(scene, me.color)).setOrigin(A.L_OX / A.LW, A.L_OY / A.LH) };
    }
    if (scene.prev && knight) {                                               // the knight editor: the rider alone, large
      const ps = Math.min(1.5, (top - 28) / 34), cx = v.dw / 2;
      for (const k of ['mount', 'saddle', 'lance', 'banner']) scene.prev[k].setVisible(false);
      scene.prev.rider.setTexture(A.riderTexture(scene, me.color, scene.prevAcc, ui.gear, ui.look), A.riderFrame('up', 'normal')).setScale(ps).setPosition(cx, top - 4.5 - 11 * ps);
      lab('kid', cx, 20, 'YOUR KNIGHT', 3.2, '#fff3dc');
    } else if (scene.prev && kid) {
      const m = geom(kid), cx = 3 + v.dw * 0.27, ps = Math.min(0.7, (top - 27) / (Math.max(m.top, m.seatY + 26) + 2), (v.dw * 0.64 - cx) / (m.hx + m.hr + 9)), u = ps * A.PX, gy = top - 3;
      const frame = 1 + Math.floor(((f.now / 620) % 1) * 4), bob = A.mountBob(kid, frame) / A.PX, sx = cx + m.seatX * ps, h = m.seatY / A.PX, up = (y) => gy - (y + bob) * u;
      scene.prev.mount.setTexture(A.mountTexture(scene, kid), frame).setScale(ps).setPosition(cx, gy);
      scene.prev.saddle.setScale(ps).setPosition(sx, up(h));
      scene.prev.rider.setTexture(A.riderTexture(scene, me.color, scene.prevAcc, ui.gear, ui.look), A.riderFrame('up', 'normal')).setScale(ps).setPosition(sx, up(h + 2));
      scene.prev.banner.setVisible(ui.gear.includes('banner')).setFrame(Math.floor(f.now / 150) % A.B_FRAMES).setScale(ps).setPosition(sx - 6 * ps, up(h + 0.5));
      scene.prev.lance.setVisible(false);                                              // the fitting room is for looking at the animal
      lab('kid', 3 + v.dw * 0.3, 20, kid.name.toUpperCase(), 3.6, '#fff3dc'); if (s.round <= 1) lab('gen', 3 + v.dw * 0.3, 24.2, 'pick your animal', 2.2, '#2e1f3e');
      const bx = v.dw * 0.66, bw = v.dw - bx - 3, was = mine && s.round > 1 ? bars(mine) : null, bh = Math.min(4.4, (top - 21) / 6 - 0.9);
      bars(kid).forEach(([name, val], i) => {
        const y = 19 + i * (bh + 0.9); G.fillStyle(0x2e1f3e, 0.8).fillRoundedRect(bx, y, bw, bh, 1.2); G.fillStyle(0xffd84d, 1).fillRoundedRect(bx, y, Math.max(1.6, bw * val), bh, 1.2);
        if (was) G.fillStyle(0xffffff, 1).fillRect(bx + bw * was[i][1] - 0.3, y - 0.3, 0.6, bh + 0.6);                        // where your current mount stands
        lab('bar' + i, bx + bw / 2, y + bh / 2 - 0.4, name, Math.min(2.1, bh * 0.55));
      });
    }
    G.fillStyle(0x2e1f3e, 0.35).fillRoundedRect(1, P.top - 3, v.dw - 2, v.dh - P.top + 2, 2);
    for (const t of P.tabs) { box(t, ui.tab === t.k, 0xffd84d); lab('t' + t.k, t.x + t.w / 2, t.y + t.h / 2 - 1.2, t.k === 'knight' ? 'KNIGHT' : s.round <= 1 ? 'ANIMAL' : 'BREED WITH', 2.4, ui.tab === t.k ? '#2e1f3e' : '#ffffff'); }
    const cell = P.cells[0], is = Math.min((cell.w - 2) / 50, (cell.h - 4) / 48);
    if (knight) LOOK_KEYS.forEach((k, i) => { const c = P.cells[i]; box(c, false); lab('lk' + i, c.x + c.w / 2, c.y + c.h * 0.3 - 1, k.toUpperCase(), 2, '#ffd84d'); lab('lv' + i, c.x + c.w / 2, c.y + c.h * 0.68 - 1, LOOK[k][ui.look[k]], 2.3); });
    else ui.opts.forEach((o, i) => {
      const c = P.cells[i], G1 = o.g || mine || o.child, m = geom(G1), k = Math.min(is, (c.h - 4.5) / (m.top + 1));
      box(c, ui.sel === o.key);
      scene.icons[i].setTexture(A.mountTexture(scene, G1), 0).setScale(k).setPosition(c.x + c.w / 2 - 3 * k, c.y + c.h - 3.6);
      lab('o' + i, c.x + c.w / 2, c.y + c.h - 2.4, o.label.slice(0, 11), 2.1, o.color || '#ffffff');
    });
    lab('shop', v.dw / 2, P.shopY - 1.6, `SHOP  ${ui.coins} COIN${ui.coins === 1 ? '' : 'S'}`, 2.2, '#ffd84d');
    P.shop.forEach((c) => {
      const it = GEAR[c.k], own = ui.gear.includes(c.k), can = canBuy(ui.coins, ui.gear, c.k);
      box(c, own, 0x58c98b); lab('g' + c.k, c.x + c.w / 2, c.y + c.h / 2 - 1.3, own ? it.name : `${it.name} ${it.cost}`, 2.4, own ? '#0b4d36' : can ? '#ffffff' : '#9a8fa8');
    });
    box(P.lock, true, 0x58c98b); lab('lock', P.lock.x + P.lock.w / 2, P.lock.y + P.lock.h / 2 - 1.8, 'RIDE!', 3.8, '#0b4d36');
    lab('time', v.dw - 8, 12, `${Math.max(0, Math.ceil((s.endsAt - f.now) / 1000)) || ''}`, 4, '#ffd84d');
  } else if (s.phase === 'setup') {
    lab('wait', v.dw / 2, v.dh - 20, s.mounts[f.me] ? 'Waiting for the others...' : 'Spectating', 3.6, '#fff3dc');
  }
  for (const [key, w] of Object.entries(scene.pw)) if (!used.has(key)) w.setVisible(false);
  scene.rows.forEach((r) => r.destroy()); scene.rows = [];
  if (!P && s.phase !== 'setup') [...s.players].sort((a, b) => b.score - a.score).slice(0, 8).forEach((p, i) => scene.rows.push(word(scene, scene.ui, v.dw - 4, v.dh - 6 - i * 5, `${p.name} ${p.score}`, 3.6, p.color).setOrigin(1)));
  const bk = s.phase === 'intro' ? `R${s.round}` : s.phase === 'done' ? 'done' : '';
  if (bk !== scene.bannerKey) {
    scene.bannerKey = bk; scene.over.removeAll(true); scene.letters = [];
    if (bk === 'done') { const w = s.players.filter((p) => s.winners?.includes(p.id)).map((p) => p.name).join(' & '); card(scene, v, { title: `${w} WINS`, top: 'TINY JOUST', color: '#9b7bf0', hold: 0 }); }
    else if (bk) card(scene, v, { title: `ROUND ${s.round}`, top: 'TINY JOUST', sub: s.round <= 1 ? 'pick your animal' : 'time to breed', color: '#f25c6e', hold: 1500 });
  }
}
