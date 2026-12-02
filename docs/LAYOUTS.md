# Layouts: grids, mixed phones, rotation, free placement

The lobby's *Table layout* card shows a to-scale map of the table, which is exactly what the game sees.

## Ways to place phones

| Mode | How | Use for |
|---|---|---|
| **Row / Column** | Phones are added in join order | The default: a line of phones |
| **2×2, 3×2** | Tap a slot to move yourself there | Grids |
| **Free ✥** | Drag each phone on the map to where it really lies; edges snap to neighbours (keeping the table gap) | L-shapes, offset phones, anything |

Switching to *Free* starts from where the grid currently puts everyone. In free mode the phones are ordered as a chain of neighbours
(nearest next to nearest) rather than by join order; games that walk "through the phones in order" (tower defense) use that order.
A phone that joins in free mode lands to the right of the others; a phone that leaves frees its place.

## Mixed portrait / landscape and different phone models

Every phone reports its own screen size. In a grid, a phone smaller than its row or column is aligned **start / center / end**
(buttons under the map). In free mode you place it exactly.

## Rotation

A phone lying sideways or upside down needs to be told, otherwise the world appears rotated on it. The **↻** button on each phone in the
map turns it clockwise in 90° steps (a phone can turn itself; the room owner can turn anyone's). The map shows a small notch on the
phone's top edge.

- The world is drawn on that phone rotated, so a puck flowing across the table flows across the screens consistently.
- Touch is mapped back, so dragging a finger north on the table moves north in the game, whichever way the phone lies.
- Text anchored to a phone (scoreboards, buttons) stays upright for whoever holds it (see `surface.screen()` below). Text drawn in the
  world (a "GOAL!" banner spanning phones) is part of the shared picture and reads correctly from one side of the table only.

Face-to-face hockey: put two phones end to end, turn one 180°.

The orientation is not detected automatically: browsers cannot tell how a phone lies on a flat table (the accelerometer sees only "flat").

## Dead space

Mixed shapes leave blank areas inside the world's bounding box, where no screen shows anything. `src/arena.js` rasterises the world
(2.5 mm cells) and marks a cell open if it lies within `reach` of a screen, where `reach` is half the widest gap between neighbouring
phones (6 to 21 mm). So things still cross the gaps between phones, but not a big blank area.

| Game | What dead space does |
|---|---|
| Hockey | Becomes wall (static boxes); the goal mouths are kept clear |
| Bumper | Is the void: falling in costs a life. Pegs and spawn points are moved onto screens |
| Curling | Stones that end up there are out of play. The sheet runs along the straightest corridor of screens (`arena.lane()`) |
| Tower defense | Towers can only be built on screens (`room.pointInViews`) |

Phones placed more than ~40 mm apart are treated as separate islands: the blank table between them is dead.

## For game authors

- Draw the world as before. Use `surface.screen(ctx, ({w, h}) => ...)` for anything fixed to the phone: it runs in the phone's own upright
  screen mm with (0, 0) at its top-left.
- Pointer events carry `wx, wy` (world mm), `u, v` (0..1 of the world), `lx, ly` (this phone's own screen mm, upright) and `vx, vy`
  already rotated into world axes.
- `view` has `x, y, w, h` (footprint on the table), `dw, dh` (the phone's own screen in mm) and `rot`.
- Server side: `getArena(room)` gives `open(x,y)`, `nearestOpen(x,y)`, `deadBoxes(keepClear)`, `lane(y0)`.
  `room.layoutVersion` changes whenever the layout does, so cache derived geometry on it.

## Not done

Rotation by arbitrary angles, phones that are not flat (stands), and auto-detecting placement (camera or QR adjacency).
