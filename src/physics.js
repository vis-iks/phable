// Physics helper: a thin planck.js (Box2D) wrapper that speaks MILLIMETRES, the same unit as
// the shared world, and produces compact snapshots for the clients' interpolation buffer.
//
//   const phys = new Physics();              // top-down: no gravity by default
//   phys.addCircle({ id: 'p1', x, y, r: 10, restitution: 0.9 });
//   phys.step(dt);                           // fixed 60 Hz sub-steps internally
//   room.state.bodies = phys.snapshot();     // [[id, x, y, angle, vx, vy], ...]
import * as P from 'planck';
const planck = P.default ?? P;          // Node (CJS interop) has a default export; the browser's ESM build only has named ones

const K = 0.1;            // mm -> sim units (1 unit = 10 mm keeps Box2D in its sweet spot)
const STEP = 1 / 60;

export class Physics {
  constructor({ gravity = [0, 0] } = {}) {
    this.world = planck.World({ gravity: planck.Vec2(gravity[0] * K, gravity[1] * K) });
    this.bodies = new Map();
    this.acc = 0;
    this.contacts = [];           // drained by the game each tick: [{a, b, x, y, impulse}]
    this.hooks = [];              // per-substep callbacks (custom forces: curl, wind, gravity wells...)
    this.targets = new Map();     // id -> follow target for kinematic bodies (paddles)
    this.world.on('post-solve', (c, imp) => {
      const a = c.getFixtureA().getBody().getUserData(), b = c.getFixtureB().getBody().getUserData();
      const wm = c.getWorldManifold(null), p = wm?.points?.[0];
      const impulse = imp.normalImpulses[0] || 0;
      if (p && impulse > 0.02) this.contacts.push({ a, b, x: p.x / K, y: p.y / K, impulse });
    });
  }

  /** Circle (or static peg). Returns the planck body for anything exotic. */
  addCircle({ id, x, y, r, density = 1, restitution = 0.5, friction = 0.1, damping = 0, angularDamping = 0, isStatic = false, kinematic = false, bullet = false, fixedRotation = false }) {
    const body = this.world.createBody({
      type: isStatic ? 'static' : kinematic ? 'kinematic' : 'dynamic', position: planck.Vec2(x * K, y * K),
      linearDamping: damping, angularDamping, bullet, fixedRotation, userData: id,
    });
    body.createFixture(planck.Circle(r * K), { density, restitution, friction });
    this.bodies.set(id, body);
    return body;
  }

  /** Static axis-aligned wall/box (centre x,y; size w,h in mm). */
  addBox({ id, x, y, w, h, restitution = 0.6 }) {
    const body = this.world.createBody({ type: 'static', position: planck.Vec2(x * K, y * K), userData: id });
    body.createFixture(planck.Box((w / 2) * K, (h / 2) * K), { restitution });
    this.bodies.set(id, body);
    return body;
  }

  remove(id) { const b = this.bodies.get(id); if (b) { this.world.destroyBody(b); this.bodies.delete(id); } }
  has(id) { return this.bodies.has(id); }

  pos(id) { const p = this.bodies.get(id)?.getPosition(); return p ? { x: p.x / K, y: p.y / K } : null; }
  vel(id) { const v = this.bodies.get(id)?.getLinearVelocity(); return v ? { x: v.x / K, y: v.y / K } : null; }
  mass(id) { return this.bodies.get(id)?.getMass() ?? 0; }
  setPos(id, x, y, vx = 0, vy = 0) {
    const b = this.bodies.get(id); if (!b) return;
    b.setPosition(planck.Vec2(x * K, y * K)); b.setLinearVelocity(planck.Vec2(vx * K, vy * K)); b.setAngularVelocity(0);
  }
  /** Instant velocity change in mm/s (a "kick"). */
  kick(id, dvx, dvy) { const b = this.bodies.get(id); if (b) { const v = b.getLinearVelocity(); b.setLinearVelocity(planck.Vec2(v.x + dvx * K, v.y + dvy * K)); } }
  /** Force in (mm/s^2 * sim-mass). Prefer steer() for player control. */
  force(id, fx, fy) { this.bodies.get(id)?.applyForceToCenter(planck.Vec2(fx * K, fy * K), true); }
  /** Accelerate toward a desired velocity (mm/s), responsiveness in 1/s. Great for finger-chasing. */
  steer(id, vx, vy, responsiveness = 8) {
    const b = this.bodies.get(id); if (!b) return;
    const v = b.getLinearVelocity(), m = b.getMass();
    b.applyForceToCenter(planck.Vec2((vx * K - v.x) * responsiveness * m, (vy * K - v.y) * responsiveness * m), true);
  }
  clampSpeed(id, max) {
    const b = this.bodies.get(id); if (!b) return;
    const v = b.getLinearVelocity(), s = Math.hypot(v.x, v.y) / K;
    if (s > max) b.setLinearVelocity(planck.Vec2((v.x * max) / s, (v.y * max) / s));
  }

  /** Constant acceleration in mm/s^2 (mass-independent), e.g. curl or wind. Call from an onStep hook. */
  accel(id, ax, ay) { const b = this.bodies.get(id); if (b) b.applyForceToCenter(planck.Vec2(ax * K * b.getMass(), ay * K * b.getMass()), true); }
  /** Is something solid under this body? (a touching contact whose normal points mostly "down", gravity +y). For platformers. */
  grounded(id, minNy = 0.6) {
    const b = this.bodies.get(id); if (!b) return false;
    for (let ce = b.getContactList(); ce; ce = ce.next) {
      const c = ce.contact;
      if (!c.isTouching() || c.getFixtureA().isSensor() || c.getFixtureB().isSensor()) continue;
      const wm = c.getWorldManifold(null); if (!wm) continue;
      const ny = c.getFixtureA().getBody() === b ? wm.normal.y : -wm.normal.y;       // normal points from A to B
      if (ny > minNy) return true;
    }
    return false;
  }
  speed(id) { const v = this.bodies.get(id)?.getLinearVelocity(); return v ? Math.hypot(v.x, v.y) / K : 0; }
  stop(id) { const b = this.bodies.get(id); if (b) { b.setLinearVelocity(planck.Vec2(0, 0)); b.setAngularVelocity(0); } }
  setSpin(id, w) { this.bodies.get(id)?.setAngularVelocity(w); }

  /** Kinematic paddle control: the body is driven toward (x,y) at up to maxSpeed mm/s and, because it
   *  has real velocity, transfers momentum to whatever it hits. */
  follow(id, x, y, maxSpeed = 1000) { this.targets.set(id, { x: x * K, y: y * K, max: maxSpeed * K }); }
  unfollow(id) { this.targets.delete(id); this.stop(id); }

  /** Register a callback run before every fixed 60 Hz substep: fn(stepSeconds). */
  onStep(fn) { this.hooks.push(fn); }

  /** True when every dynamic body is slower than `eps` mm/s (turn-based games: "everything stopped"). */
  isSettled(eps = 4) {
    for (const b of this.bodies.values()) {
      if (b.isStatic() || b.isKinematic()) continue;
      const v = b.getLinearVelocity();
      if (Math.hypot(v.x, v.y) / K > eps) return false;
    }
    return true;
  }

  step(dt) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) {
      for (const [id, t] of this.targets) {
        const b = this.bodies.get(id); if (!b) { this.targets.delete(id); continue; }
        const p = b.getPosition();
        let vx = (t.x - p.x) / STEP, vy = (t.y - p.y) / STEP; const s = Math.hypot(vx, vy);
        if (s > t.max) { vx = (vx * t.max) / s; vy = (vy * t.max) / s; }
        b.setLinearVelocity(planck.Vec2(vx, vy));
      }
      for (const h of this.hooks) h(STEP);
      this.world.step(STEP, 8, 3);
      this.acc -= STEP;
    }
  }

  /** Dynamic bodies only, rounded for small JSON. Static bodies are sent once by the game. */
  snapshot(ids) {
    const out = [];
    for (const [id, b] of this.bodies) {
      if (b.isStatic() || (ids && !ids.has(id))) continue;
      const p = b.getPosition(), v = b.getLinearVelocity();
      out.push([id, r1(p.x / K), r1(p.y / K), r2(b.getAngle()), r1(v.x / K), r1(v.y / K)]);
    }
    return out;
  }

  drainContacts() { const c = this.contacts; this.contacts = []; return c; }
}
/** Append drained contacts to a synced `hits` list (timestamped, short-lived) so every phone shows/vibrates together. */
export function pushHits(state, contacts, now, { min = 0.15, keep = 600, max = 12 } = {}) {
  for (const c of contacts) if (c.impulse > min) state.hits.push({ x: Math.round(c.x), y: Math.round(c.y), t: now, s: +Math.min(1, c.impulse / 1.5).toFixed(2) });
  state.hits = state.hits.filter((h) => now - h.t < keep).slice(-max);
}
const r1 = (n) => Math.round(n * 10) / 10, r2 = (n) => Math.round(n * 100) / 100;
