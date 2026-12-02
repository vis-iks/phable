// Pure layout maths: turns "which phone sits in which grid slot" plus each phone's
// physical size (mm) into one shared world coordinate space (mm).
//
//   world (mm)
//   +---------+  gap  +---------+
//   | phone 0 | <---> | phone 1 |    each phone gets a `view` rect in the world.
//   +---------+       +---------+    Anything drawn at world (x,y) appears on
//                                    whichever phone's view contains it.
export const DEFAULT_SIZE = { w: 65, h: 140 };

/**
 * @param {{cols:number, rows:number, slots:(string|null)[], sizes:Record<string,{w:number,h:number}>, gap:number}} p
 * @returns {{world:{w:number,h:number}, views:Record<string,{x:number,y:number,w:number,h:number,col:number,row:number}>}}
 */
export function computeLayout({ cols, rows, slots, sizes, gap }) {
  const colW = Array(cols).fill(0);
  const rowH = Array(rows).fill(0);
  const sizeAt = (i) => (slots[i] && sizes[slots[i]]) || DEFAULT_SIZE;
  for (let i = 0; i < cols * rows; i++) {
    const c = i % cols, r = Math.floor(i / cols), s = sizeAt(i);
    colW[c] = Math.max(colW[c], s.w);
    rowH[r] = Math.max(rowH[r], s.h);
  }
  const colX = [], rowY = [];
  let x = 0, y = 0;
  for (let c = 0; c < cols; c++) { colX[c] = x; x += colW[c] + gap; }
  for (let r = 0; r < rows; r++) { rowY[r] = y; y += rowH[r] + gap; }
  const world = { w: x - gap, h: y - gap };
  const views = {};
  for (let i = 0; i < cols * rows; i++) {
    const id = slots[i];
    if (!id) continue;
    const c = i % cols, r = Math.floor(i / cols), s = sizeAt(i);
    views[id] = {
      x: colX[c] + (colW[c] - s.w) / 2,
      y: rowY[r] + (rowH[r] - s.h) / 2,
      w: s.w, h: s.h, col: c, row: r,
    };
  }
  return { world, views };
}
