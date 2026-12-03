// Desktop-Tower-Defense geometry, shared by the server (authority) and every client (drawing). Pure functions, mm.
// The table is a grid of CELL-mm squares. Towers are 2x2 cells and BLOCK them; enemies walk the shortest 8-way route
// from the left edge to the right edge around the towers, so the players build the maze. Routes are deterministic
// (fixed neighbour order, doubles), so server and phones compute the same one from the same towers: nothing per frame goes over the wire.
import { makePath, pathAt } from './path.js';
import { enemyDist } from './td-model.js';

export const CELL = 6;
export const EDGE = 3;                                           // columns at each side that stay free: where enemies enter and the castle stands

export function gridFor(world) {
  const cols = Math.max(12, Math.floor(world.w / CELL)), rows = Math.max(6, Math.floor(world.h / CELL)), mid = Math.floor(rows / 2);
  return { cell: CELL, cols, rows, sx: 0, sy: mid, ex: cols - 1, ey: mid };
}
export const cellCenter = (g, cx, cy) => [(cx + 0.5) * g.cell, (cy + 0.5) * g.cell];
export const cellOf = (g, x, y) => [Math.max(0, Math.min(g.cols - 1, Math.floor(x / g.cell))), Math.max(0, Math.min(g.rows - 1, Math.floor(y / g.cell)))];
/** Tower anchor (top-left cell) for a tap; the tower's centre then sits on a grid line. */
export const anchorFor = (g, x, y) => [Math.round(x / g.cell) - 1, Math.round(y / g.cell) - 1];
export const towerCenter = (g, cx, cy) => [(cx + 1) * g.cell, (cy + 1) * g.cell];
export const inBuildZone = (g, cx, cy) => cx >= EDGE && cx + 1 <= g.cols - 1 - EDGE && cy >= 0 && cy + 1 <= g.rows - 1;

export function blockedFor(g, towers) {
  const b = new Uint8Array(g.cols * g.rows);
  for (const t of towers) for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) b[(t.cy + dy) * g.cols + t.cx + dx] = 1;
  return b;
}

// ---- shortest-route field (Dijkstra from the exit over an 8-way grid, no corner cutting) ----
const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]];
const DIAG = Math.SQRT2;

function free(g, b, x, y) { return x >= 0 && y >= 0 && x < g.cols && y < g.rows && !b[y * g.cols + x]; }
function step(g, b, x, y, d) {
  const nx = x + d[0], ny = y + d[1];
  if (!free(g, b, nx, ny)) return null;
  if (d[0] && d[1] && !(free(g, b, x + d[0], y) && free(g, b, x, y + d[1]))) return null;
  return [nx, ny, d[0] && d[1] ? DIAG : 1];
}

export function distanceField(g, b) {
  const dist = new Float64Array(g.cols * g.rows).fill(Infinity), heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { let m = k; const l = 2 * k + 1, r = l + 1; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const e = g.ey * g.cols + g.ex;
  if (b[e]) return dist;
  dist[e] = 0; push(0, e);
  while (heap.length) {
    const [d, i] = pop();
    if (d > dist[i]) continue;
    const x = i % g.cols, y = (i / g.cols) | 0;
    for (const dir of DIRS) {
      const s = step(g, b, x, y, dir); if (!s) continue;
      const j = s[1] * g.cols + s[0], nd = d + s[2];
      if (nd < dist[j]) { dist[j] = nd; push(nd, j); }
    }
  }
  return dist;
}

/** Cells from (cx,cy) down the field to the exit, or null when walled in. */
export function routeCells(g, b, dist, cx, cy) {
  if (!Number.isFinite(dist[cy * g.cols + cx])) return null;
  const out = [[cx, cy]];
  for (let guard = 0; guard < g.cols * g.rows; guard++) {
    const [x, y] = out[out.length - 1];
    if (x === g.ex && y === g.ey) return out;
    let best = null, bd = Infinity;
    for (const dir of DIRS) { const s = step(g, b, x, y, dir); if (!s) continue; const v = dist[s[1] * g.cols + s[0]] + s[2]; if (v < bd - 1e-9) { bd = v; best = s; } }
    if (!best) return null;
    out.push([best[0], best[1]]);
  }
  return null;
}

/** Everything a side needs to place enemies: the towers' field, and each enemy's polyline (cached until the towers change). */
export class Router {
  constructor(grid) { this.g = grid; this.key = null; this.set([]); }
  set(towers) {
    const key = towers.map((t) => `${t.cx},${t.cy}`).join(';');
    if (key === this.key) return false;
    this.key = key; this.blocked = blockedFor(this.g, towers); this.dist = distanceField(this.g, this.blocked); this.cache = new Map();
    return true;
  }
  /** The polyline an enemy follows from its anchor point (x0,y0). */
  pathFor(e) {
    const k = e.id + '|' + e.x0 + '|' + e.y0;
    let p = this.cache.get(k);
    if (!p) {
      const [cx, cy] = cellOf(this.g, e.x0, e.y0), cells = routeCells(this.g, this.blocked, this.dist, cx, cy);
      const pts = [[e.x0, e.y0]];
      if (cells) cells.slice(1).forEach(([x, y]) => pts.push(cellCenter(this.g, x, y)));
      else pts.push(cellCenter(this.g, this.g.ex, this.g.ey));
      p = makePath(pts); this.cache.set(k, p);
    }
    return p;
  }
  pos(e, t) { return pathAt(this.pathFor(e), enemyDist(e, t)); }
  total(e) { return this.pathFor(e).total; }
  /** The route from the entrance with the current towers (for the dotted guide and for bots). */
  guide() { const c = routeCells(this.g, this.blocked, this.dist, this.g.sx, this.g.sy); return c ? c.map(([x, y]) => cellCenter(this.g, x, y)) : null; }
  /** Would these towers still leave a way through from the entrance and from every given cell? */
  open(towers, cells = []) {
    const b = blockedFor(this.g, towers), d = distanceField(this.g, b);
    return [[this.g.sx, this.g.sy], ...cells].every(([x, y]) => Number.isFinite(d[y * this.g.cols + x]));
  }
}
