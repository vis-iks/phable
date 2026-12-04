// @ts-check
// A number on a spring: it is drawn to a target, overshoots and settles. What horns, antlers, ears and
// antennae wobble on, and with a stiff, well-damped spring what a wing follows its beat with. Pure maths, no
// renderer; the unit of the value is whatever the caller makes of it (here mostly radians).

/** The longest time one step may cover, and the longest piece it is cut into, seconds. */
const MAX_STEP = 0.05;
const PIECE = 1 / 240;

/** A value on a damped spring. */
export class Spring {
  /**
   * @param {{ stiffness?: number, damping?: number }} [options]
   *   stiffness is the pull per unit away from the target, damping the drag per unit of speed. A spring
   *   swings about sqrt(stiffness) / 6.3 times a second, and stops swinging at all when damping reaches
   *   2 * sqrt(stiffness).
   */
  constructor({ stiffness = 300, damping = 8 } = {}) {
    this.stiffness = stiffness;
    this.damping = damping;
    this.value = 0;
    this.speed = 0;
  }

  /**
   * Let `dt` seconds pass while the spring is drawn to `target`.
   * @param {number} dt
   * @param {number} [target]
   */
  step(dt, target = 0) {
    let left = Math.min(MAX_STEP, Math.max(0, dt));
    while (left > 0) {
      const h = Math.min(PIECE, left);
      left -= h;
      this.speed += (this.stiffness * (target - this.value) - this.damping * this.speed) * h;
      this.value += this.speed * h;
    }
    return this.value;
  }

  /**
   * A knock: change the speed at once.
   * @param {number} speed
   */
  kick(speed) {
    this.speed += speed;
  }
}
