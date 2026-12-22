/* NEON RUSH 3D - pooled GPU particle system (one draw call for every spark, trail and explosion) */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});

  class Effects {
    constructor(scene, max) {
      this.max = max || 700;
      const n = this.max;
      this.pos = new Float32Array(n * 3);
      this.col = new Float32Array(n * 3);
      this.size = new Float32Array(n);
      this.alpha = new Float32Array(n);
      this.vel = new Float32Array(n * 3);
      this.life = new Float32Array(n);
      this.maxLife = new Float32Array(n);
      this.baseSize = new Float32Array(n);
      this.drag = new Float32Array(n);
      this.grav = new Float32Array(n);
      this.world = new Float32Array(n);
      this.next = 0;
      this.alive = 0;

      const geo = new THREE.BufferGeometry();
      this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
      this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
      this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
      this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', this.aPos);
      geo.setAttribute('aColor', this.aCol);
      geo.setAttribute('aSize', this.aSize);
      geo.setAttribute('aAlpha', this.aAlpha);
      this.points = new THREE.Points(geo, NR.Shaders.points());
      this.points.frustumCulled = false;
      this.points.renderOrder = 5;
      scene.add(this.points);
      this._c = new THREE.Color();
    }

    /** Spawn one particle. `color` may be a hex number or THREE.Color. */
    emit(x, y, z, vx, vy, vz, color, size, life, drag, gravity, worldBound) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const i3 = i * 3;
      const c = typeof color === 'number' ? this._c.setHex(color) : color;
      this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
      this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
      this.col[i3] = c.r; this.col[i3 + 1] = c.g; this.col[i3 + 2] = c.b;
      this.baseSize[i] = size;
      this.size[i] = size;
      this.life[i] = life;
      this.maxLife[i] = life;
      this.drag[i] = drag !== undefined ? drag : 2;
      this.grav[i] = gravity || 0;
      this.world[i] = worldBound === undefined ? 1 : worldBound;
      this.alpha[i] = 1;
    }

    burst(x, y, z, count, color, speed, size, life, opts) {
      opts = opts || {};
      for (let k = 0; k < count; k++) {
        // random direction on a sphere
        const u = Math.random() * 2 - 1;
        const th = Math.random() * Math.PI * 2;
        const r = Math.sqrt(1 - u * u);
        const s = speed * (0.35 + Math.random() * 0.65);
        this.emit(x, y, z,
          r * Math.cos(th) * s, Math.abs(u) * s * (opts.up || 1) + (opts.lift || 0), r * Math.sin(th) * s,
          color, size * (0.6 + Math.random() * 0.8), life * (0.6 + Math.random() * 0.6),
          opts.drag !== undefined ? opts.drag : 2.5, opts.gravity || 0, opts.world);
      }
    }

    update(dt, dz) {
      const n = this.max;
      let alive = 0;
      for (let i = 0; i < n; i++) {
        if (this.life[i] <= 0) {
          if (this.alpha[i] !== 0) this.alpha[i] = 0;
          continue;
        }
        alive++;
        this.life[i] -= dt;
        const t = Math.max(this.life[i] / this.maxLife[i], 0);
        const i3 = i * 3;
        const d = Math.exp(-this.drag[i] * dt);
        this.vel[i3] *= d; this.vel[i3 + 1] *= d; this.vel[i3 + 2] *= d;
        this.vel[i3 + 1] -= this.grav[i] * dt;
        this.pos[i3] += this.vel[i3] * dt;
        this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
        this.pos[i3 + 2] += this.vel[i3 + 2] * dt + dz * this.world[i];
        this.alpha[i] = t * t;
        this.size[i] = this.baseSize[i] * (0.35 + 0.65 * t);
      }
      this.alive = alive;
      this.aPos.needsUpdate = true;
      this.aCol.needsUpdate = true;
      this.aSize.needsUpdate = true;
      this.aAlpha.needsUpdate = true;
    }

    clear() {
      this.life.fill(0);
      this.alpha.fill(0);
      this.aAlpha.needsUpdate = true;
    }

    dispose() {
      this.points.geometry.dispose();
      this.points.material.dispose();
    }
  }

  NR.Effects = Effects;
})();
