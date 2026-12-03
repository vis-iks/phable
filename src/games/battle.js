// Tiny Battle Simulator: everyone gets a budget and places knights, archers, strange creatures, traps and specials (alone or in a
// formation) on their half of the table. Lock in, and the armies fight by themselves on the server's physics: shoves, fireballs and
// explosions fling people about, and the table edge is a cliff. Versus (two sides) or co-op against a computer army; two rounds, the
// sides swap in round two. Units are visible to everybody while placing (the engine broadcasts one state).
import { defineGame } from '../engine/index.js';
import { Physics } from '../physics.js';
import { BUDGET, ROUNDS, BATTLE_MS, UNITS, TRAPS, FORMATIONS, PICK_KEYS, costOf, isTrap, unitScale, zone, formation, buildArmy } from '../../public/shared/battle-model.js';

export const BATTLE = { rounds: ROUNDS, voteMs: 9000, prepMs: 60000, goMs: 1600, resultMs: 5000, doneMs: 9000 };

export default defineGame({
  id: 'battle',
  name: 'Tiny Battle Simulator',
  blurb: 'Spend a budget on knights, archers, jellies and traps. Lock in, then watch your plan succeed or fall off the table.',
  needs: '2+ phones, any layout',
  minPlayers: 2,
  hz: 30,
  first: 'vote',

  setup(g) {
    Object.assign(g.state, { round: 0, rounds: ROUNDS, mode: 'versus', units: [], traps: [], shots: [], bodies: [], S: unitScale(g.world), result: null, ready: [] });
    Object.assign(g.data, { round: 0, votes: {}, sel: {}, groups: {}, ready: new Set(), seq: 0, kills: {}, phys: null, units: new Map(), traps: new Map() });
  },

  phases: {
    vote: {
      ms: BATTLE.voteMs, next: 'prep',
      until(g) { return g.players.every((p) => g.data.votes[p.id]); },
      leave(g) {
        const v = Object.values(g.data.votes), co = v.filter((x) => x === 'coop').length;
        g.state.mode = co > v.length - co ? 'coop' : 'versus';                                      // a tie plays versus
      },
    },
    prep: {
      ms: BATTLE.prepMs, next: 'battle',
      enter(g) {
        const s = g.state, d = g.data;
        d.round++; s.round = d.round; s.result = null; s.units = []; s.traps = []; s.shots = []; s.bodies = []; d.ready = new Set(); d.groups = {}; d.kills = {};
        d.units.clear(); d.traps.clear();
        assignTeams(g);
        for (const p of s.players) { d.sel[p.id] ||= { kind: 'knight', form: 'solo' }; p.spent = 0; p.gain = 0; p.kills = 0; }
        if (s.mode === 'coop') {
          const total = s.players.reduce((a, p) => a + p.budget, 0), army = buildArmy(g.rand, Math.round(total * (d.round === 1 ? 0.85 : 1.15)), g.world, 1);
          for (const a of army) addPiece(g, a.k, 1, 'ai', a.x, a.y);
        }
        syncReady(g);
      },
      until(g) { return g.players.length > 0 && g.players.every((p) => g.data.ready.has(p.id)); },
    },
    battle: {
      ms: BATTLE_MS + BATTLE.goMs, next: 'result',
      enter(g) {
        const s = g.state, d = g.data, now = g.now();
        d.phys = new Physics(); d.goAt = now + BATTLE.goMs; d.nextLook = 0; d.fellBy = {};
        for (const u of d.units.values()) {
          const U = UNITS[u.k];
          d.phys.addCircle({ id: u.id, x: u.x, y: u.y, r: U.r * s.S, density: U.dens, restitution: 0.35, friction: 0, damping: 1.4, angularDamping: 2 });
          Object.assign(u, { hp: U.hp, cdAt: d.goAt + 200, tgt: null, want: { x: 0, y: 0 }, hitBy: null });
        }
        for (const t of d.traps.values()) t.cdAt = 0;
        d.phys.onStep(() => steer(g));
        s.bodies = d.phys.snapshot(); s.goAt = d.goAt; s.t0 = now; syncUnits(g);
      },
      tick(g, dt) { battleTick(g, dt); },
      until(g) { return g.data.over; },
      leave(g) { g.state.bodies = []; g.data.phys = null; g.data.over = false; },
    },
    result: {
      ms: BATTLE.resultMs, next: (g) => (g.data.round >= ROUNDS ? 'done' : 'prep'),
      enter(g) { scoreRound(g); },
    },
    done: {
      ms: BATTLE.doneMs, next: 'RESTART',
      enter(g) {
        const s = g.state, top = Math.max(...s.players.map((p) => p.score));
        s.winners = s.players.filter((p) => p.score === top).map((p) => p.id); g.fx('win');
      },
    },
  },

  input(g, player, m) {
    const s = g.state, d = g.data;
    if (s.phase === 'vote') { if (m.k === 'v' && (m.ph === 'versus' || m.ph === 'coop')) d.votes[player.id] = m.ph; return; }
    if (s.phase !== 'prep' || d.ready.has(player.id)) return;
    const sel = d.sel[player.id] ||= { kind: 'knight', form: 'solo' }, me = s.players.find((p) => p.id === player.id);
    if (!me) return;
    if (m.k === 'u' && PICK_KEYS.includes(m.ph)) sel.kind = m.ph;
    else if (m.k === 'f' && Object.hasOwn(FORMATIONS, m.ph)) sel.form = m.ph;
    else if (m.k === 'z') undo(g, player.id);
    else if (m.k === 'l') { d.ready.add(player.id); syncReady(g); }
    else if (m.k === 'x' && m.u >= 0 && m.u <= 1 && m.v >= 0 && m.v <= 1) place(g, me, sel, m.u * g.world.w, m.v * g.world.h);
  },

  onLeave(g, dev) {
    const s = g.state, d = g.data;
    d.ready?.delete(dev.id);
    if (s.phase === 'prep') { for (const id of d.groups[dev.id]?.flat() || []) removePiece(g, id); delete d.groups[dev.id]; }
    if (s.phase === 'prep' && s.mode === 'versus') assignTeams(g);
    syncReady(g);
  },
});

// ------------------------------------------------------------------ prep
function assignTeams(g) {
  const s = g.state, d = g.data, n = s.players.length;
  if (s.mode === 'coop') { for (const p of s.players) { p.team = 0; p.budget = BUDGET; } return; }
  s.players.forEach((p, i) => { p.team = (i + (d.round > 1 ? 1 : 0)) % 2; });
  const size = [0, 0]; for (const p of s.players) size[p.team]++;
  const big = Math.max(...size, 1);
  for (const p of s.players) p.budget = Math.round((BUDGET * big) / Math.max(1, size[p.team]));
  void n;
}
const spentBy = (g, id) => { let n = 0; for (const u of g.data.units.values()) if (u.o === id) n += costOf(u.k); for (const t of g.data.traps.values()) if (t.o === id) n += costOf(t.k); return n; };
function syncReady(g) { g.state.ready = g.players.filter((p) => g.data.ready.has(p.id)).map((p) => p.id); for (const p of g.state.players) p.spent = spentBy(g, p.id); }

function addPiece(g, k, team, o, x, y) {
  const d = g.data, s = g.state, id = (isTrap(k) ? 't' : 'u') + ++d.seq;
  if (isTrap(k)) { const t = { id, k, t: team, o, x, y }; d.traps.set(id, t); s.traps.push({ id, k, t: team, o, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 }); }
  else { const u = { id, k, t: team, o, x, y }; d.units.set(id, u); s.units.push({ id, k, t: team, o, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, h: 8 }); }
  return id;
}
function removePiece(g, id) {
  const s = g.state; g.data.units.delete(id); g.data.traps.delete(id);
  s.units = s.units.filter((u) => u.id !== id); s.traps = s.traps.filter((t) => t.id !== id);
}
function place(g, me, sel, x, y) {
  const s = g.state, d = g.data, S = s.S, z = zone(g.world, me.team), cost1 = costOf(sel.kind), offs = formation(sel.form, sel.kind, me.team, S);
  const pts = offs.map(([dx, dy]) => [x + dx, y + dy]);
  const ok = spentBy(g, me.id) + cost1 * pts.length <= me.budget
    && pts.every(([px, py]) => px >= z.x0 && px <= z.x1 && py >= z.y0 && py <= z.y1
      && ![...d.units.values(), ...d.traps.values()].some((o) => Math.hypot(o.x - px, o.y - py) < S * 2.05));
  if (!ok) { g.fx('nope', { x, y }); return; }
  (d.groups[me.id] ||= []).push(pts.map(([px, py]) => addPiece(g, sel.kind, me.team, me.id, px, py)));
  g.fx('plop', { x, y, c: me.color }); syncReady(g);
}
function undo(g, id) { const grp = g.data.groups[id]?.pop(); if (grp) { for (const p of grp) removePiece(g, p); syncReady(g); } }

// ------------------------------------------------------------------ battle
function syncUnits(g) {
  const s = g.state, d = g.data;
  s.units = [...d.units.values()].map((u) => ({ id: u.id, k: u.k, t: u.t, o: u.o, x: Math.round(u.x * 10) / 10, y: Math.round(u.y * 10) / 10, h: u.hp === undefined ? 8 : Math.max(1, Math.ceil((u.hp / UNITS[u.k].hp) * 8)) }));
  s.traps = [...d.traps.values()].map((t) => ({ id: t.id, k: t.k, t: t.t, o: t.o, x: Math.round(t.x * 10) / 10, y: Math.round(t.y * 10) / 10 }));
}
function steer(g) {
  const d = g.data, now = g.now(); if (!d.phys || now < d.goAt) return;
  for (const u of d.units.values()) d.phys.steer(u.id, u.want.x, u.want.y, 5);
}
function battleTick(g, dt) {
  const s = g.state, d = g.data, now = g.now(), S = s.S, W = g.world; if (!d.phys) return;
  const pace = Math.max(1, Math.min(2.6, W.w / 170));                                   // wide tables: march faster so the fight starts within seconds
  d.phys.step(dt);
  s.bodies = d.phys.snapshot();
  s.shots = s.shots.filter((h) => now - h.t < 800);
  if (now < d.goAt) return;
  const alive = [...d.units.values()];
  // fell off the table
  for (const u of alive) {
    const p = d.phys.pos(u.id); if (!p) continue;
    u.x = p.x; u.y = p.y;
    if (p.x < -S || p.x > W.w + S || p.y < -S || p.y > W.h + S) { kill(g, u, 'fall'); }
  }
  const live = [...d.units.values()];
  if (now >= d.nextLook) { d.nextLook = now + 280; for (const u of live) u.tgt = nearest(u, live); }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (const u of live) {
    const U = UNITS[u.k], t = u.tgt && d.units.has(u.tgt.id) ? u.tgt : (u.tgt = nearest(u, live));
    if (!t) { u.want = { x: 0, y: 0 }; continue; }
    const dd = dist(u, t), edge = U.r * S + UNITS[t.k].r * S, dx = (t.x - u.x) / (dd || 1), dy = (t.y - u.y) / (dd || 1), v = U.speed * S * pace;
    if (U.ranged) {
      u.want = dd > U.range * S * 0.95 ? { x: dx * v, y: dy * v } : dd < U.keep * S ? { x: -dx * v * 0.8, y: -dy * v * 0.8 } : { x: 0, y: 0 };
      if (dd <= U.range * S && now >= u.cdAt) {
        u.cdAt = now + U.cd;
        s.shots.push({ x0: Math.round(u.x), y0: Math.round(u.y), x1: Math.round(t.x), y1: Math.round(t.y), t: now, k: u.k === 'wizard' ? 'f' : 'a' });
        if (U.aoe) blast(g, u, t.x, t.y, U.aoe * S, U.dmg, U.kb * S, 'boom'); else hurt(g, t, U.dmg, u, 0, 0);
      }
    } else if (U.boom) {
      u.want = { x: dx * v, y: dy * v };
      if (dd <= edge + 0.7 * S) { blast(g, u, u.x, u.y, U.boom.r * S, U.boom.dmg, U.boom.kb * S, 'boom'); kill(g, u, 'boom'); }
    } else {
      u.want = dd > edge + U.reach * S ? { x: dx * v, y: dy * v } : { x: dx * v * 0.25, y: dy * v * 0.25 };
      if (dd <= edge + U.reach * S + 0.3 * S && now >= u.cdAt) { u.cdAt = now + U.cd; hurt(g, t, U.dmg, u, dx * U.kb * S, dy * U.kb * S); g.fx('hit', { x: (u.x + t.x) / 2, y: (u.y + t.y) / 2, c: '#ffffff' }); }
    }
  }
  // traps
  for (const T of [...d.traps.values()]) {
    const TD = TRAPS[T.k];
    for (const u of [...d.units.values()]) {
      if (u.t === T.t || !d.units.has(u.id)) continue;
      const dd = Math.hypot(u.x - T.x, u.y - T.y);
      if (T.k === 'spikes' && dd < (TD.r + UNITS[u.k].r) * S * 0.8 && now >= (T.cdAt || 0)) { T.cdAt = now + TD.cd; hurt(g, u, TD.dmg, { o: T.o, t: T.t }, 0, 0); g.fx('hit', { x: T.x, y: T.y, c: '#ff6f91' }); }
      if (T.k === 'mine' && dd < TD.trigger * S) { blast(g, { o: T.o, t: T.t }, T.x, T.y, TD.boom.r * S, TD.boom.dmg, TD.boom.kb * S, 'boom'); d.traps.delete(T.id); syncUnits(g); break; }
    }
  }
  // hp buckets for the phones, only when they changed
  const sig = [...d.units.values()].map((u) => Math.ceil((u.hp / UNITS[u.k].hp) * 8)).join('');
  if (sig !== d.hpSig || s.traps.length !== d.traps.size) { d.hpSig = sig; syncUnits(g); }
  // end?
  const left = [0, 0]; for (const u of d.units.values()) left[u.t]++;
  if (left[0] === 0 || left[1] === 0 || now >= s.t0 + BATTLE.goMs + BATTLE_MS) d.over = true;
}
const nearest = (u, list) => { let best = null, bd = Infinity; for (const o of list) { if (o.t === u.t) continue; const dd = (o.x - u.x) ** 2 + (o.y - u.y) ** 2; if (dd < bd) { bd = dd; best = o; } } return best; };

function hurt(g, t, dmg, src, kx, ky) {
  const d = g.data; if (!d.units.has(t.id)) return;
  t.hp -= dmg; t.hitBy = { o: src.o, at: g.now() };
  if (kx || ky) d.phys.kick(t.id, kx, ky);
  if (t.hp <= 0) kill(g, t, 'die');
}
function blast(g, src, x, y, r, dmg, kb, kind) {
  const d = g.data;
  g.fx(kind, { x, y, s: Math.min(2, r / 12) });
  for (const t of [...d.units.values()]) {
    if (t.t === src.t || t === src) continue;
    const dd = Math.hypot(t.x - x, t.y - y); if (dd > r + UNITS[t.k].r * g.state.S) continue;
    const k = 1 - dd / (r + UNITS[t.k].r * g.state.S) * 0.6, nx = (t.x - x) / (dd || 1), ny = (t.y - y) / (dd || 1);
    hurt(g, t, dmg * k, src, nx * kb * k, ny * kb * k);
  }
}
function kill(g, u, how) {
  const d = g.data, o = u.hitBy && g.now() - u.hitBy.at < 3500 ? u.hitBy.o : null;
  if (!d.units.has(u.id)) return;
  d.units.delete(u.id); d.phys?.remove(u.id);
  if (o && o !== 'ai' && o !== u.o) d.kills[o] = (d.kills[o] || 0) + 1;
  g.fx(how === 'fall' ? 'fall' : how === 'boom' ? 'pop' : 'die', { x: Math.max(0, Math.min(g.world.w, u.x)), y: Math.max(0, Math.min(g.world.h, u.y)), c: g.state.players.find((p) => p.id === u.o)?.color });
  syncUnits(g);
}

function scoreRound(g) {
  const s = g.state, d = g.data, left = [0, 0], hp = [0, 0];
  for (const u of d.units.values()) { left[u.t]++; hp[u.t] += u.hp / UNITS[u.k].hp; }
  let win = -1;
  if (left[0] && !left[1]) win = 0; else if (left[1] && !left[0]) win = 1; else if (left[0] && left[1] && Math.abs(hp[0] - hp[1]) > 0.5) win = hp[0] > hp[1] ? 0 : 1;
  for (const p of s.players) {
    const k = d.kills[p.id] || 0;
    const pts = win === -1 ? 1 : win === p.team ? (s.mode === 'coop' ? 4 : 3) : 0;
    p.kills = k; p.gain = pts + k; g.score(p.id, p.gain);
  }
  s.result = { win, mode: s.mode, left };
}
