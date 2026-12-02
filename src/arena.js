// Where can things actually be SEEN? On a table of mixed phones (portrait next to landscape, L-shapes, free placement) the
// world's bounding rectangle contains "dead space" that no screen shows. A puck, stone or sumo bumper there is lost.
//
// Arena rasterises the world into small cells and marks a cell open if it lies within `reach` mm of some phone's screen. `reach`
// is half the largest gap between neighbouring phones (plus a little), so things can still travel behind the bezels between
// phones, but not across a big blank area.
//
//   const a = getArena(room);
//   a.open(x, y)            -> is this point on, or just between, phone screens?
//   a.nearestOpen(x, y)     -> closest open point (for spawns)
//   a.deadBoxes(keepClear)  -> static rectangles covering the dead space (walls for physics games)
//   a.lane(y0)              -> the y of the widest straight horizontal corridor, nearest y0
export function getArena(room, opts = {}) {
  const key = `${room.layoutVersion}:${room.world.w}x${room.world.h}:${opts.cell || 2.5}`;
  if (room._arena?.key === key) return room._arena;
  return (room._arena = buildArena(room.world, Object.values(room.views || {}), { ...opts, key }));
}

const rectDist = (a, b) => Math.hypot(Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0), Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0));

export function buildArena(world, views, { cell = 2.5, key = '' } = {}) {
  const nx = Math.max(1, Math.ceil(world.w / cell)), ny = Math.max(1, Math.ceil(world.h / cell));
  // reach: half of the widest "nearest neighbour" gap, so every phone is connected to the others
  let maxGap = 0;
  for (const a of views) { let d = Infinity; for (const b of views) if (a !== b) d = Math.min(d, rectDist(a, b)); if (d < Infinity) maxGap = Math.max(maxGap, d); }
  const reach = Math.min(21, Math.max(6, maxGap / 2 + 1));
  const grid = new Uint8Array(nx * ny);
  let openCount = 0;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const px = (i + 0.5) * cell, py = (j + 0.5) * cell;
      if (!views.length) { grid[j * nx + i] = 1; openCount++; continue; }          // no screens known (tests, screen mode before layout): everything is open
      for (const v of views) {
        const dx = Math.max(v.x - px, 0, px - (v.x + v.w)), dy = Math.max(v.y - py, 0, py - (v.y + v.h));
        if (dx * dx + dy * dy <= reach * reach) { grid[j * nx + i] = 1; openCount++; break; }
      }
    }
  }
  const cellAt = (x, y) => { const i = Math.floor(x / cell), j = Math.floor(y / cell); return i < 0 || j < 0 || i >= nx || j >= ny ? 0 : grid[j * nx + i]; };
  return {
    key, cell, reach, nx, ny, openFraction: openCount / (nx * ny),
    open: (x, y) => cellAt(x, y) === 1,
    nearestOpen(x, y) {
      if (cellAt(x, y)) return { x, y };
      let best = null, bd = Infinity;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        if (!grid[j * nx + i]) continue;
        const cx = (i + 0.5) * cell, cy = (j + 0.5) * cell, d = (cx - x) ** 2 + (cy - y) ** 2;
        if (d < bd) { bd = d; best = { x: cx, y: cy }; }
      }
      return best || { x: world.w / 2, y: world.h / 2 };
    },
    /** Static boxes {x,y,w,h} (centre + size) covering dead cells, except inside `keepClear` rects {x,y,w,h} (top-left + size). */
    deadBoxes(keepClear = []) {
      const clear = (cx, cy) => keepClear.some((r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h);
      const dead = (i, j) => !grid[j * nx + i] && !clear((i + 0.5) * cell, (j + 0.5) * cell);
      const runs = [];                                              // horizontal runs per row, merged downwards when identical
      let active = new Map();
      for (let j = 0; j < ny; j++) {
        const next = new Map();
        for (let i = 0; i < nx;) {
          if (!dead(i, j)) { i++; continue; }
          let k = i; while (k < nx && dead(k, j)) k++;
          const id = `${i}:${k}`, prev = active.get(id);
          if (prev) { prev.j1 = j + 1; next.set(id, prev); } else { const r = { i0: i, i1: k, j0: j, j1: j + 1 }; runs.push(r); next.set(id, r); }
          i = k;
        }
        active = next;
      }
      return runs.map((r) => ({ x: ((r.i0 + r.i1) / 2) * cell, y: ((r.j0 + r.j1) / 2) * cell, w: (r.i1 - r.i0) * cell, h: (r.j1 - r.j0) * cell }));
    },
    /** y of the horizontal row of cells with the longest unbroken open run, preferring y near `y0` on ties/near-ties. */
    lane(y0 = world.h / 2) {
      let best = y0, score = -Infinity;
      for (let j = 0; j < ny; j++) {
        let run = 0, longest = 0;
        for (let i = 0; i < nx; i++) { run = grid[j * nx + i] ? run + 1 : 0; longest = Math.max(longest, run); }
        const y = (j + 0.5) * cell, s = longest * cell - Math.abs(y - y0) * 0.5;
        if (s > score) { score = s; best = y; }
      }
      return best;
    },
  };
}
