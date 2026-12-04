// A low-poly, flat-shaded tentacle for Three.js, driven by the same Tentacle maths as the 2D one (shared/tentacle.js).
// The arm is solved flat on the table (x,z) and then arched up in y so it reads as a creature, not a drawing.
import { Tentacle } from '../shared/tentacle.js';

/** @returns {{ group, update(dt, base:{x,z}, target:{x,z}), tip }} Add `group` to a scene; call update() every frame. */
export function tentacleMesh(THREE, { color = 0xff7aa8, length = 24, radius = 2, segments = 10, radial = 6, lift = 4, eyes = true, amp = 1.2 } = {}) {
  const model = new Tentacle({ segments, length, amp, freq: 1.3, speed: 3 }), n = segments + 1;
  const pos = new Float32Array(n * radial * 3), index = [];
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + ((j + 1) % radial), c = (i + 1) * radial + j, d = (i + 1) * radial + ((j + 1) % radial);
    index.push(a, c, b, b, c, d);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  mesh.castShadow = true; mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(mesh);
  let eye;
  if (eyes) {
    eye = new THREE.Group();
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.5, 6, 4), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
      const p = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.25, 5, 4), new THREE.MeshBasicMaterial({ color: 0x2e1f3e }));
      w.position.set(0, 0, s * radius * 0.55); p.position.set(radius * 0.3, radius * 0.1, s * radius * 0.55);
      eye.add(w, p);
    }
    group.add(eye);
  }
  let started = false, time = 0;
  const api = {
    group, model, get tip() { return model.tip; },
    update(dt, base, target) {
      if (!started) { model.reset(base.x, base.z); started = true; }
      time += dt;
      model.step(dt, { x: base.x, y: base.z }, { x: target.x, y: target.z });
      const P = model.pts;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1), a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)];
        let tx = b.x - a.x, tz = b.y - a.y; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const sx = -tz, sz = tx, r = radius * (1 - 0.78 * u) + 0.15, h = r + lift * Math.sin(Math.PI * u) * (0.8 + 0.2 * Math.sin(time * 2 + u * 4));
        for (let j = 0; j < radial; j++) {
          const th = (j / radial) * Math.PI * 2, c = Math.cos(th) * r, s = Math.sin(th) * r, k = (i * radial + j) * 3;
          pos[k] = P[i].x + sx * c; pos[k + 1] = h + s; pos[k + 2] = P[i].y + sz * c;
        }
      }
      geo.attributes.position.needsUpdate = true; geo.computeVertexNormals();
      if (eye) {                                                                  // the eyes sit near the tip and look the way it points
        const i = n - 3, a = P[i - 1], b = P[i + 1], u = i / (n - 1);
        eye.position.set(P[i].x, radius * (1 - 0.78 * u) + 0.15 + lift * Math.sin(Math.PI * u) + radius * 0.5, P[i].y);
        eye.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x);
      }
      return api;
    },
  };
  return api;
}
