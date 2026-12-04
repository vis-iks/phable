// Tiny Joust on Phaser: the table is a stack of grassy lanes; every pair charges at once. Mounts are outlined pixel sprites,
// knights are blobs in their colour, and the duel is played back from the server clock (see joust.ui.js pose()).
import { initKit, tickKit, word, blob, setFace, poke, burst, shout, pill, card, hex, T } from '../lib/kit.js';
import { WORLDS } from '../shared/palette.js';
import { pixelTexture, INK } from '../lib/pixel.js';
import { MOUNTS, STANCES, TRACK } from '../shared/joust-model.js';
import { ui, panel, pose, sync, angleU, speedU, verdict } from './joust.ui.js';

const WORLD = WORLDS.joust;
export const stage = { background: WORLD.a, create, update };

const ART = {
  goose: { pal: { o: INK, w: '#fffdf5', y: '#ffa53c' }, rows: [
    '..........oo....', '.........owwo...', '........owwwoyy.', '........owwwo...', '.......owwwo....', '.ooooo.owwwo....', 'owwwwwoowwwo....', 'owwwwwwwwwwo....', '.owwwwwwwwo.....', '..oooooooo......', '...y..y.........', '...y..y.........', '..yy.yy.........'] },
  pig: { pal: { o: INK, p: '#ff9ec2', d: '#e0709c', n: '#ffc4dc' }, rows: [
    '..oo........oo..', '.opdo.oooooopdo.', 'oppppoppppppppoo', 'opppppppppppppnno', 'oppppppppppppnonno', '.opppppppppppnnno', '..oppppppppppppo.', '..ooo.oooooo.oo..', '..odo.odoodo.odo.'].map((r) => r.slice(0, 17)) },
  llama: { pal: { o: INK, c: '#f2e2c0', d: '#d9c294', r: '#f25c6e' }, rows: [
    '..........oo....', '.........occo...', '........occcco..', '........occcoo..', '.......occco....', '.......occo.....', '.......occo.....', '.ooooo.occo.....', 'occcccoocco.....', 'occrrrcccco.....', 'occcccccco......', '.occcccco.......', '.oo.oo.oo.......', '.od.od.od.......'] },
  snail: { pal: { o: INK, c: '#c98a4b', r: '#8c5a2b', s: '#ffd36b' }, rows: [
    '.....ooooo......', '....occcccco....', '...occrrrrcco...', '...ocrccccrco...', '...ocrcrrrcco...', '..oocrcccccco...', '.ossoocccccco.os', 'osssssooooooossso', 'osssssssssssssso.', '.ooooooooooooooo.'] },
  frog: { pal: { o: INK, g: '#4cd964', d: '#2fa044', w: '#ffffff' }, rows: [
    '....oo..oo......', '...owwoowwo.....', '...owogwogo.....', '..ogggggggo.....', '.ogggggggggo....', 'oggggggggggdo...', 'ogggggggggggdo..', '.ogggggggggddo..', '..oo.ooooo.oo...', '..ogo.....ogo...'] },
};

function create(scene, f) {
  initKit(scene, f, WORLD);
  for (const k of Object.keys(ART)) pixelTexture(scene, 'jm_' + k, ART[k].rows, ART[k].pal);
  Object.assign(scene, { lanesG: scene.add.graphics(), lanceG: scene.add.graphics(), objs: [], laneKey: '', worldKey: '', bannerKey: '', pan: scene.add.graphics(), pw: {}, rows: [] });
  scene.world.addAt(scene.lanesG, 1); scene.world.add(scene.lanceG);
  scene.ui.add(scene.pan);
  scene.pill = pill(scene);
}

function drawLanes(scene, W, n) {
  const g = scene.lanesG.clear(), lh = W.h / n;
  for (let i = 0; i < n; i++) {
    if (i % 2) g.fillStyle(hex(WORLD.b), 0.55).fillRect(0, i * lh, W.w, lh);
    const gy = i * lh + lh * 0.66;
    g.fillStyle(hex(INK), 1).fillRect(0, gy, W.w, 0.7);
    g.fillStyle(0xffffff, 0.9).fillRect(W.w / 2 - 0.4, gy - 6, 0.8, 6);          // the middle post
    g.fillStyle(0xf25c6e, 1).fillTriangle(W.w / 2 + 0.4, gy - 6, W.w / 2 + 4, gy - 4.6, W.w / 2 + 0.4, gy - 3.2);
    for (let b = 0; b < 12; b++) g.fillStyle(0x58c98b, 0.9).fillRect(((b * 37 + i * 13) % 100) / 100 * W.w, gy + 1.6 + (b % 3) * 2, 0.8, 1.3);
  }
}

function build(scene, f, s) {
  scene.objs.forEach((o) => { o.mount.destroy(); o.rider.destroy(); o.label.destroy(); scene.blobs.delete(o.key); });
  scene.objs = [];
  s.lanes.forEach((l, i) => {
    for (const side of ['a', 'b']) {
      const id = l[side]; if (!id) continue;
      const pl = s.players.find((p) => p.id === id); if (!pl) continue;
      const key = `j_${id}`, mount = scene.add.image(0, 0, 'jm_goose').setOrigin(0.5, 1); scene.stuff.add(mount);
      const rider = blob(scene, pl, 0, 0, { big: 0.85, key }); rider.bob = 0;
      const label = word(scene, scene.stuff, 0, 0, pl.name, 3, '#ffffff');
      scene.objs.push({ id, side, lane: i, mount, rider, label, key, fired: false, lastTxt: '' });
    }
  });
}

function update(scene, f) {
  const s = f.state, W = f.world, v = f.surface.view; if (!v) return;
  sync(f);
  const n = Math.max(1, s.lanes.length), lh = W.h / n, mmU = (W.w - 24) / TRACK, X = (u) => 12 + u * mmU;
  const wk = `${Math.round(W.w)}x${Math.round(W.h)}x${n}`;
  if (wk !== scene.worldKey) { scene.worldKey = wk; drawLanes(scene, W, n); }
  const lk = `${s.round}|${s.lanes.map((l) => l.a + '/' + l.b).join(',')}|${s.players.length}`;
  if (lk !== scene.laneKey) { scene.laneKey = lk; build(scene, f, s); }
  tickKit(scene, f);
  const L = scene.lanceG.clear();
  for (const o of scene.objs) {
    const lane = s.lanes[o.lane]; if (!lane) continue;
    const gy = o.lane * lh + lh * 0.66, d = lane.duel, mine = o.id === f.me;
    const pl = s.players.find((p) => p.id === o.id);
    const idle = { x: o.side === 'a' ? 0 : TRACK, k: mine ? ui.kit : { mount: 'goose', stance: 'up', angle: 0 }, dir: o.side === 'a' ? 1 : -1, impact: false, t: -1, hit: false };
    const base = idle.k, M0 = MOUNTS[base.mount];
    idle.rider = { x: idle.x, y: M0.h + 2, rot: 0, down: false }; idle.lance = { x: idle.x, y: M0.h + STANCES[base.stance].shoulder, ang: base.angle, len: 12, broken: false };
    const p = d ? pose(d, o.side, f.now) : idle, M = MOUNTS[p.k.mount];
    const secret = !d && !mine && s.phase === 'setup';
    const hop = M.hop && p.running ? Math.abs(Math.sin(f.now / 90)) * 1.6 : 0;
    o.mount.setTexture('jm_' + p.k.mount).setFlipX(p.dir < 0).setPosition(X(p.x), gy - hop * mmU);
    o.mount.setDisplaySize(o.mount.width * ((M.h + 2.5) * mmU) / o.mount.height, (M.h + 2.5) * mmU);
    if (secret !== o.secret) { o.secret = secret; if (secret) o.mount.setTint(0x5a3a6e).setTintMode(window.Phaser.TintModes.FILL); else o.mount.clearTint().setTintMode(window.Phaser.TintModes.MULTIPLY); }
    const r = o.rider; r.x = X(p.rider.x); r.y = gy - (p.rider.y + hop) * mmU; r.lean = p.rider.rot * 57 * p.dir * -1 + (p.running ? 4 * p.dir : 0);
    setFace(scene, r, p.rider.down ? 'dead' : p.rider.y > M.h + 3 || (d && p.impact && (o.side === 'a' ? d.a : d.b).falls) ? 'shock' : p.running ? 'strain' : 'normal');
    if (!secret) { const a = (p.lance.ang * Math.PI) / 180, lx = X(p.lance.x), ly = gy - p.lance.y * mmU, len = p.lance.len * mmU; if (!p.rider.down || p.lance.broken) {
      const ex = lx + Math.cos(a) * len * p.dir, ey = ly - Math.sin(a) * len;
      L.lineStyle(1.6, hex(INK), 1).beginPath().moveTo(lx, ly).lineTo(ex, ey).strokePath();
      L.lineStyle(0.9, p.lance.broken ? 0xffa53c : 0xffffff, 1).beginPath().moveTo(lx, ly).lineTo(ex, ey).strokePath(); } }
    // clash
    if (d && !o.fired) {
      if (p.impact) {
        o.fired = true;
        if (p.t - d.impactT < 1.2) {
          const res = o.side === 'a' ? d.a : d.b, other = o.side === 'a' ? d.b : d.a;
          if (res.hit || other.hit) burst(scene, X(p.rider.x), gy - 8 * mmU, 0xffffff, 12, 22, 6);
          poke(r, res.falls ? 5 : other.hit ? 3 : 0);
          if (o.side === 'a') shout(scene, X(p.x), gy - 14 * mmU, verdict(d), d.outcome === 'pass' ? '#ffffff' : '#ffd84d', 5.5);
        }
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
  if (P) {
    G.fillStyle(0x2e1f3e, 0.35).fillRoundedRect(1, P.mounts[0].y - 4, v.dw - 2, v.dh - P.mounts[0].y + 3, 2);
    const k = ui.kit, box = (r, on, c = 0xff8a5c) => { G.fillStyle(on ? c : 0x2e1f3e, on ? 1 : 0.8).fillRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4).lineStyle(0.6, hex(INK), 1).strokeRoundedRect(r.x + 0.4, r.y, r.w - 0.8, r.h, 1.4); };
    for (const m of P.mounts) { box(m, k.mount === m.k); lab('m' + m.k, m.x + m.w / 2, m.y + m.h / 2 - 1.2, MOUNTS[m.k].name.slice(0, 5), 2.8); }
    for (const m of P.stances) { box(m, k.stance === m.k); lab('s' + m.k, m.x + m.w / 2, m.y + m.h / 2 - 1.5, STANCES[m.k].name, 3.2); }
    for (const [key, r, u, text] of [['a', P.angle, angleU(k), `LANCE ${k.angle > 0 ? '+' : ''}${k.angle}`], ['p', P.speed, speedU(k), `SPEED ${k.speed}/5`]]) {
      box(r, false); G.fillStyle(0xffd84d, 1).fillRoundedRect(r.x + 0.4, r.y, Math.max(2, (r.w - 0.8) * u), r.h, 1.4);
      lab('sl' + key, r.x + r.w / 2, r.y + r.h / 2 - 1.5, text, 3.2, '#ffffff');
    }
    box(P.lock, true, 0x58c98b); lab('lock', P.lock.x + P.lock.w / 2, P.lock.y + P.lock.h / 2 - 1.8, 'LOCK IN', 3.8, '#0b4d36');
    lab('help', v.dw / 2, P.mounts[0].y - 3.5, MOUNTS[k.mount].blurb, 2.6, '#fff3dc');
    lab('time', v.dw - 8, 12, `${Math.max(0, Math.ceil((s.endsAt - f.now) / 1000)) || ''}`, 4, '#ffd84d');
  } else if (s.phase === 'setup') {
    const lane = s.lanes.find((l) => l.a === f.me || l.b === f.me);
    lab('wait', v.dw / 2, v.dh - 20, lane ? 'LOCKED. Waiting...' : 'Spectating', 3.6, '#fff3dc');
  }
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
void T;
