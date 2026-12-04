// Contact sheet of the creature generator (open /creatures.html): one row per creature, every mood, plus the walk cycle.
import { design, drawCreature, CW, CH, MOODS, SHAPE_KEYS } from './lib/creature.js';
const COLORS = ['#ffc93c', '#8ac926', '#4cc9f0', '#ff6f91', '#b388ff', '#ff8a3d', '#2ee6a8', '#ee4266'];
const names = ['Player 1', 'Player 2', 'Bart', 'Anna', 'Mo', 'Zoë', 'Kees', 'Sam', 'Juno', 'Pip', 'Otto', 'Lux'];
const c = document.getElementById('c'), cols = MOODS.length + 4; c.width = cols * CW; c.height = names.length * CH;
const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
names.forEach((n, r) => {
  const d = design(n, COLORS[r % COLORS.length], r >= 8 ? { shape: SHAPE_KEYS[r % SHAPE_KEYS.length], plain: r > 9 } : {});
  MOODS.forEach((m, i) => { g.save(); g.translate(i * CW, r * CH); drawCreature(g, d, m, i === 0 ? 0 : 1); g.restore(); });
  for (let f = 2; f < 6; f++) { g.save(); g.translate((MOODS.length + f - 2) * CW, r * CH); drawCreature(g, d, 'normal', f); g.restore(); }
});
