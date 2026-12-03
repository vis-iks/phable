// Tower-defense rules shared by the server (authority) and the client (drawing ranges, picker). Units: mm, ms.

/** Tower kinds. `k` is the one-letter id sent over the wire. */
export const TOWERS = {
  g: { id: 'g', name: 'Gun', icon: '🔫', cost: 50, blurb: 'fast, single target' },
  b: { id: 'b', name: 'Blast', icon: '💥', cost: 80, blurb: 'splash damage, slow reload' },
  f: { id: 'f', name: 'Frost', icon: '❄️', cost: 60, blurb: 'slows enemies, low damage' },
};
/** Sell is a picker choice too: tap one of your towers with it selected and get 70% back. */
export const SELL_REFUND = 0.7;
export const PICKS = { ...TOWERS, x: { id: 'x', name: 'Sell', icon: '$', cost: 0, blurb: 'tap a tower: 70% back' } };
export const MAXLV = 3;
export const UPGRADE_MUL = [0.8, 1.4];                                    // upgrade cost = kind cost × this (lv1->2, lv2->3)
export const upgradeCost = (kind, lv) => Math.round(TOWERS[kind].cost * UPGRADE_MUL[lv - 1]);

/** Per-level stats. `shell` = projectile speed (mm/s), `splash` = radius around the impact point, `slow` = speed factor while slowed. */
export function towerStats(kind, lv) {
  switch (kind) {
    case 'b': return { range: 30 + lv * 6, dmg: 12 + lv * 9, cd: 1800 - (lv - 1) * 150, shell: 170, splash: 11 + lv * 2.5, splashMul: 0.6 };
    case 'f': return { range: 26 + lv * 6, dmg: 2 + lv * 1.5, cd: 800, shell: 300, splash: 9 + lv * 2, slow: 0.5, slowMs: 1500 + lv * 500 };
    default: return { range: 34 + lv * 8, dmg: 7 + lv * 6, cd: 1000 / (1 + (lv - 1) * 0.3), shell: 240, splash: 0 };
  }
}

/** Enemy kinds: hp and speed are multipliers of the wave baseline. `leak` = lives lost if it reaches the base. */
export const ENEMIES = {
  grunt:  { hp: 1,    spd: 1,   r: 3.4, leak: 1, gold: 6,   color: '#e5484d' },
  runner: { hp: 0.55, spd: 1.8, r: 2.6, leak: 1, gold: 6,   color: '#ff9f43' },
  swarm:  { hp: 0.4,  spd: 1.1, r: 2.2, leak: 1, gold: 3,   color: '#f78fb3' },
  tank:   { hp: 3.2,  spd: 0.65, r: 5,  leak: 2, gold: 16,  color: '#8b2c2f' },
  boss:   { hp: 16,   spd: 0.5, r: 8,   leak: 5, gold: 80,  color: '#7c4dff' },
};
export const WAVES = 8;
export const waveHp = (w) => 14 + 8 * w;
export const waveSpeed = (w) => 14 + 1.2 * w;

/** What each wave sends: [kind, count, gap between spawns in ms]. Groups spawn one after the other. */
export function waveSpec(w) {
  return [
    [['grunt', 6, 1100]],
    [['grunt', 9, 1000]],
    [['grunt', 5, 900], ['runner', 6, 700]],
    [['swarm', 14, 350], ['tank', 2, 2200]],
    [['runner', 8, 600], ['tank', 4, 1800]],
    [['swarm', 18, 300], ['grunt', 8, 800], ['tank', 3, 1800]],
    [['tank', 6, 1500], ['runner', 10, 500], ['swarm', 14, 300]],
    [['swarm', 12, 300], ['tank', 6, 1500], ['boss', 1, 0], ['runner', 10, 500]],
  ][Math.min(w, WAVES) - 1];
}

/** Distance along the path of an enemy at time t. Speed changes (slows) re-anchor `base`/`tb`, so this stays closed-form. */
export const enemyDist = (e, t) => e.base + Math.max(0, (t - e.tb) / 1000) * e.spd;
