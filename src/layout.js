// Pure layout maths: turns "which phone sits where" plus each phone's physical size (mm) and rotation into one shared
// world coordinate space (mm).
//
//   world (mm)
//   +---------+  gap  +---------+
//   | phone 0 | <---> | phone 1 |    each phone gets a `view` rect (its footprint on the table).
//   +---------+       +---------+    Anything drawn at world (x,y) appears on whichever phone's view contains it.
//
// Two ways to place phones:
//   grid : cols x rows cells separated by `gap`; a phone smaller than its cell is aligned `start | center | end`.
//   free : every phone has an explicit position (`free[id] = {x, y}`, its footprint's top-left in mm). Real tables, L-shapes, anything.
// Either way a phone may be turned 0/90/180/270° (`rots[id]`); its footprint swaps width and height accordingly.
import { footprint, normRot } from '../public/shared/xform.js';

export const DEFAULT_SIZE = { w: 65, h: 140 };
const ALIGN = { start: 0, center: 0.5, end: 1 };

/**
 * @param {{cols:number, rows:number, slots:(string|null)[], sizes:Record<string,{w:number,h:number}>, gap:number,
 *          rots?:Record<string,number>, align?:'start'|'center'|'end', free?:Record<string,{x:number,y:number}>|null}} p
 * @returns {{world:{w:number,h:number}, views:Record<string,{x:number,y:number,w:number,h:number,dw:number,dh:number,rot:number,col:number,row:number}>}}
 *   w/h = footprint on the table, dw/dh = the phone's own screen size in mm (differs from w/h when turned 90°/270°).
 */
export function computeLayout({ cols, rows, slots, sizes, gap, rots = {}, align = 'center', free = null }) {
  const sizeOf = (id) => (id && sizes[id]) || DEFAULT_SIZE;
  const rotOf = (id) => normRot(rots[id]);
  const fpOf = (id) => footprint(sizeOf(id), rotOf(id));
  const mk = (id, x, y, col, row) => {
    const f = fpOf(id), s = sizeOf(id);
    return { x, y, w: f.w, h: f.h, dw: s.w, dh: s.h, rot: rotOf(id), col, row };
  };

  if (free) {
    const ids = slots.filter(Boolean);
    let right = -Infinity, top = Infinity;
    for (const id of ids) if (free[id]) { right = Math.max(right, free[id].x + fpOf(id).w); top = Math.min(top, free[id].y); }
    const raw = {};
    for (const id of ids) {
      if (free[id]) raw[id] = free[id];
      else { raw[id] = { x: Number.isFinite(right) ? right + gap : 0, y: Number.isFinite(top) ? top : 0 }; right = raw[id].x + fpOf(id).w; }     // newcomer: to the right of the rest
    }
    const ox = ids.length ? Math.min(...ids.map((id) => raw[id].x)) : 0, oy = ids.length ? Math.min(...ids.map((id) => raw[id].y)) : 0;
    const views = {};
    let w = 0, h = 0;
    ids.forEach((id, i) => {
      const v = mk(id, raw[id].x - ox, raw[id].y - oy, i, 0);
      views[id] = v; w = Math.max(w, v.x + v.w); h = Math.max(h, v.y + v.h);
    });
    return { world: ids.length ? { w, h } : { ...DEFAULT_SIZE }, views };
  }

  const colW = Array(cols).fill(0), rowH = Array(rows).fill(0);
  for (let i = 0; i < cols * rows; i++) {
    const c = i % cols, r = Math.floor(i / cols), f = fpOf(slots[i]);
    colW[c] = Math.max(colW[c], f.w);
    rowH[r] = Math.max(rowH[r], f.h);
  }
  const colX = [], rowY = [];
  let x = 0, y = 0;
  for (let c = 0; c < cols; c++) { colX[c] = x; x += colW[c] + gap; }
  for (let r = 0; r < rows; r++) { rowY[r] = y; y += rowH[r] + gap; }
  const world = { w: x - gap, h: y - gap };
  const k = ALIGN[align] ?? 0.5, views = {};
  for (let i = 0; i < cols * rows; i++) {
    const id = slots[i];
    if (!id) continue;
    const c = i % cols, r = Math.floor(i / cols), f = fpOf(id);
    views[id] = mk(id, colX[c] + (colW[c] - f.w) * k, rowY[r] + (rowH[r] - f.h) * k, c, r);
  }
  return { world, views };
}

/**
 * Order phones into a chain where each is next to the previous one (greedy nearest neighbour from the left-most).
 * Free layouts have no rows, but games that walk "through the phones in order" (tower defense) and team games need an order.
 */
export function chainOrder(views) {
  const ids = Object.keys(views);
  if (ids.length <= 1) return ids;
  const c = (id) => ({ x: views[id].x + views[id].w / 2, y: views[id].y + views[id].h / 2 });
  let cur = ids.reduce((a, b) => (c(b).x < c(a).x || (c(b).x === c(a).x && c(b).y < c(a).y) ? b : a));
  const left = new Set(ids), out = [];
  while (left.size) {
    out.push(cur); left.delete(cur);
    let best = null, bd = Infinity;
    for (const id of left) { const d = Math.hypot(c(id).x - c(cur).x, c(id).y - c(cur).y); if (d < bd) { bd = d; best = id; } }
    cur = best;
  }
  return out;
}
