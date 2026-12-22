/* NEON RUSH 3D - pooled obstacles, collision tests and the fair row spawner */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const C = NR.CONFIG;
  const U = NR.Utils;

  /*
   * Obstacle types
   *  barrier : low block          -> jump over (or change lane)
   *  laser   : energy gate        -> slide under (or change lane)
   *  wall    : tall block         -> must change lane
   *  mover   : low drone sweeping across all lanes -> jump over
   */
  const DEFS = {
    barrier: { hx: 0.92, hy: 0.41, hz: 0.28, cy: 0.41 },   // hitbox a touch smaller than the mesh (forgiving)
    wall: { hx: 0.92, hy: 1.5, hz: 0.38, cy: 1.5 },
    laser: { hx: 0.95, hy: 0.62, hz: 0.15, cy: 1.33 },
    mover: { hx: 0.76, hy: 0.41, hz: 0.42, cy: 0.41 }
  };

  class Obstacles {
    constructor(scene) {
      this.scene = scene;
      this.group = new THREE.Group();
      scene.add(this.group);
      this.pools = { barrier: [], wall: [], laser: [], mover: [] };
      this.active = [];
      this._buildAssets();
      // pre-warm pools so nothing is allocated mid-run
      const warm = { barrier: 12, wall: 12, laser: 8, mover: 3 };
      Object.keys(warm).forEach((t) => {
        for (let i = 0; i < warm[t]; i++) this.pools[t].push(this._create(t));
      });
    }

    _buildAssets() {
      const S = NR.Shaders;
      const col = C.COLORS;
      this.geo = {
        barrier: new THREE.BoxGeometry(1.9, 0.9, 0.6),
        wall: new THREE.BoxGeometry(1.9, 3.0, 0.8),
        mover: new THREE.BoxGeometry(1.6, 0.9, 0.9),
        beam: new THREE.BoxGeometry(1.9, 0.1, 0.1),
        node: new THREE.BoxGeometry(0.18, 1.4, 0.18),
        curtain: new THREE.PlaneGeometry(1.84, 1.15),
        ring: new THREE.TorusGeometry(0.42, 0.05, 6, 24),
        wallCap: new THREE.BoxGeometry(1.9, 0.12, 0.84)
      };
      this.mat = {
        barrier: S.neonBox({ color: col.barrier, half: [0.95, 0.45, 0.3], fill: 0.22, stripes: true, edge: 0.07 }),
        wall: S.neonBox({ color: col.wall, half: [0.95, 1.5, 0.4], fill: 0.3, pulse: 0.15, edge: 0.1 }),
        wallCap: S.neonBox({ color: 0xffffff, half: [0.95, 0.06, 0.42], fill: 0.6, edge: 0.03 }),
        mover: S.neonBox({ color: col.mover, half: [0.8, 0.45, 0.45], fill: 0.25, pulse: 0.35, edge: 0.07 }),
        beam: S.neonBox({ color: col.laser, half: [0.95, 0.05, 0.05], fill: 1.4, edge: 0.02 }),
        node: S.neonBox({ color: 0xff2bd6, half: [0.09, 0.7, 0.09], fill: 0.45, edge: 0.03 }),
        curtain: S.curtain(col.laser),
        ring: new THREE.MeshBasicMaterial({ color: col.mover, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
      };
    }

    _create(type) {
      const g = new THREE.Group();
      const parts = {};
      const def = DEFS[type];
      switch (type) {
        case 'barrier': {
          const m = new THREE.Mesh(this.geo.barrier, this.mat.barrier);
          m.position.y = 0.45;
          g.add(m);
          break;
        }
        case 'wall': {
          const m = new THREE.Mesh(this.geo.wall, this.mat.wall);
          m.position.y = 1.5;
          const cap = new THREE.Mesh(this.geo.wallCap, this.mat.wallCap);
          cap.position.y = 3.0;
          g.add(m, cap);
          break;
        }
        case 'mover': {
          const m = new THREE.Mesh(this.geo.mover, this.mat.mover);
          m.position.y = 0.45;
          const ring = new THREE.Mesh(this.geo.ring, this.mat.ring);
          ring.position.y = 1.2;
          ring.rotation.x = Math.PI / 2;
          g.add(m, ring);
          parts.body = m;
          parts.ring = ring;
          break;
        }
        case 'laser': {
          [0.8, 1.33, 1.86].forEach((y) => {
            const b = new THREE.Mesh(this.geo.beam, this.mat.beam);
            b.position.y = y;
            g.add(b);
          });
          [-0.98, 0.98].forEach((x) => {
            const n = new THREE.Mesh(this.geo.node, this.mat.node);
            n.position.set(x, 1.33, 0);
            g.add(n);
          });
          const c = new THREE.Mesh(this.geo.curtain, this.mat.curtain);
          c.position.y = 1.33;
          c.renderOrder = 3;
          const tag = U.labelSprite('SLIDE', '#00f0ff');
          tag.position.y = 2.5;
          tag.scale.set(2.0, 1.0, 1);
          g.add(c, tag);
          break;
        }
      }
      g.visible = false;
      this.group.add(g);
      return { type: type, group: g, parts: parts, active: false, x: 0, z: 0,
        hx: def.hx, hy: def.hy, hz: def.hz, cy: def.cy, phase: 0, speed: 0 };
    }

    spawn(type, lane, z, opts) {
      const pool = this.pools[type];
      const o = pool.length ? pool.pop() : this._create(type);
      o.active = true;
      o.x = C.LANES[lane];
      o.z = z;
      o.phase = opts && opts.phase !== undefined ? opts.phase : Math.random() * Math.PI * 2;
      o.speed = opts && opts.speed ? opts.speed : 0;
      o.group.visible = true;
      o.group.position.set(o.x, 0, o.z);
      this.active.push(o);
      return o;
    }

    release(o) {
      o.active = false;
      o.group.visible = false;
      this.pools[o.type].push(o);
      const i = this.active.indexOf(o);
      if (i >= 0) { this.active[i] = this.active[this.active.length - 1]; this.active.pop(); }
    }

    update(dt, dz, time) {
      for (let i = this.active.length - 1; i >= 0; i--) {
        const o = this.active[i];
        o.z += dz;
        if (o.type === 'mover') {
          o.x = Math.sin(time * o.speed + o.phase) * C.LANE_WIDTH;
          o.parts.ring.rotation.z += dt * 4;
          o.parts.ring.position.y = 1.2 + Math.sin(time * 5 + o.phase) * 0.1;
        }
        o.group.position.set(o.x, 0, o.z);
        if (o.z - o.hz > C.DESPAWN_Z) {
          o.active = false;
          o.group.visible = false;
          this.pools[o.type].push(o);
          this.active[i] = this.active[this.active.length - 1];
          this.active.pop();
        }
      }
    }

    /** Sphere vs. axis-aligned box test against every live obstacle. */
    hitTest(s) {
      for (let i = 0; i < this.active.length; i++) {
        const o = this.active[i];
        if (Math.abs(o.z) > 3) continue;
        const cx = U.clamp(s.x, o.x - o.hx, o.x + o.hx);
        const cy = U.clamp(s.y, o.cy - o.hy, o.cy + o.hy);
        const cz = U.clamp(s.z, o.z - o.hz, o.z + o.hz);
        const dx = s.x - cx, dy = s.y - cy, dz = s.z - cz;
        if (dx * dx + dy * dy + dz * dz < s.r * s.r) return o;
      }
      return null;
    }

    clear() {
      while (this.active.length) {
        const o = this.active.pop();
        o.active = false;
        o.group.visible = false;
        this.pools[o.type].push(o);
      }
    }

    dispose() {
      this.clear();
      this.scene.remove(this.group);
      Object.values(this.geo).forEach((g) => g.dispose());
      Object.values(this.mat).forEach((m) => m.dispose());
    }
  }

  /**
   * Generates rows of obstacles far ahead. Every row always leaves at least one
   * lane passable (free, jumpable or slidable), and spacing scales with speed so
   * there is always enough reaction time.
   */
  class Spawner {
    constructor(obstacles, collectibles) {
      this.obstacles = obstacles;
      this.collectibles = collectibles;
      this.reset();
    }

    reset() {
      this.distToNext = 0;
      this.prevGap = 30;
      this.powerupCooldown = 180;
      this.rows = 0;
    }

    gapFor(game) {
      const d = game.difficulty;
      const t = U.lerp(1.3, 0.72, d); // seconds of reaction time between rows
      return Math.max(13, game.speed * t) + U.rand(0, 7 * (1 - d * 0.7));
    }

    /** Fill the visible track at the start of a run (first row ~4 seconds ahead). */
    prefill(game) {
      let z = -62;
      while (z > C.SPAWN_Z) {
        this.spawnRow(z, game);
        const gap = this.gapFor(game);
        this.prevGap = gap;
        z -= gap;
      }
      this.distToNext = C.SPAWN_Z - z;
    }

    update(dz, game) {
      this.powerupCooldown -= dz;
      this.distToNext -= dz;
      let guard = 0;
      while (this.distToNext <= 0 && guard++ < 4) {
        const z = C.SPAWN_Z - this.distToNext;
        this.spawnRow(z, game);
        const gap = this.gapFor(game);
        this.prevGap = gap;
        this.distToNext += gap;
      }
    }

    spawnRow(z, game) {
      const dist = game.distance;
      const d = game.difficulty;
      const gapPrev = this.prevGap;
      this.rows++;
      const types = ['barrier', 'wall'];
      if (dist > C.UNLOCK.laser) types.push('laser', 'laser');

      // sweeping drone row (always jumpable)
      if (dist > C.UNLOCK.mover && Math.random() < 0.09 + 0.07 * d) {
        this.obstacles.spawn('mover', 1, z, { speed: 1.5 + d * 1.0 });
        if (Math.random() < 0.6) this._arc(C.LANES[U.randInt(0, 2)], z, 7);
        return;
      }

      const r = Math.random();
      const p1 = 0.62 - 0.37 * d;
      const p3 = dist > C.UNLOCK.triple ? 0.07 + 0.16 * d : 0;
      const count = r < p1 ? 1 : (r < 1 - p3 ? 2 : 3);
      const lanes = U.shuffle([0, 1, 2]);
      const row = [null, null, null];
      for (let i = 0; i < count; i++) row[lanes[i]] = U.choice(types);
      if (count === 3 && row.every((t) => t === 'wall')) row[lanes[0]] = 'barrier';
      if (count === 3 && row.filter((t) => t === 'wall').length === 2 && Math.random() < 0.5) {
        // make full rows a bit more readable: sometimes the whole row is the same action
        const act = types.indexOf('laser') >= 0 && Math.random() < 0.5 ? 'laser' : 'barrier';
        row[0] = row[1] = row[2] = act;
      }
      for (let l = 0; l < 3; l++) if (row[l]) this.obstacles.spawn(row[l], l, z);

      const coinLane = this._coins(row, z, gapPrev);
      this._powerup(row, z, gapPrev, coinLane, game);
    }

    _coins(row, z, gapPrev) {
      if (Math.random() > 0.78) return -1;
      const free = [], action = [];
      for (let l = 0; l < 3; l++) {
        if (!row[l]) free.push(l);
        else if (row[l] !== 'wall') action.push(l);
      }
      let lane;
      let mode;
      if (free.length && (Math.random() < 0.6 || !action.length)) { lane = U.choice(free); mode = 'line'; }
      else if (action.length) { lane = U.choice(action); mode = row[lane] === 'barrier' ? 'arc' : 'low'; }
      else return -1;
      const x = C.LANES[lane];
      const c = this.collectibles;
      if (mode === 'line') {
        const n = Math.min(8, Math.floor((gapPrev - 5) / 2.2) + 1);
        for (let i = 0; i < n; i++) c.spawnCoin(x, 0.6, z + 2 + i * 2.2);
      } else if (mode === 'arc') {
        this._arc(x, z, 7);
      } else {
        for (let i = 0; i < 5; i++) c.spawnCoin(x, 0.36, z + 4.2 - i * 1.4);
      }
      return lane;
    }

    _arc(x, z, n) {
      const half = (n - 1) / 2;
      for (let i = 0; i < n; i++) {
        const k = (i - half) / (half + 0.6);
        this.collectibles.spawnCoin(x, 0.65 + 1.45 * (1 - k * k), z + 0.6 + (i - half) * 1.45);
      }
    }

    _powerup(row, z, gapPrev, coinLane, game) {
      if (game.distance < 150 || this.powerupCooldown > 0 || this.collectibles.powerupOnField()) return;
      if (Math.random() > 0.22) return;
      const lanes = [0, 1, 2].filter((l) => l !== coinLane);
      const lane = U.choice(lanes);
      const types = ['shield', 'magnet', 'double'];
      const type = U.choice(types);
      this.collectibles.spawnPowerup(type, C.LANES[lane], 0.95, z + gapPrev * 0.5);
      this.powerupCooldown = U.rand(320, 560);
    }
  }

  NR.Obstacles = Obstacles;
  NR.Spawner = Spawner;
})();
