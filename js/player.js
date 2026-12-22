/* NEON RUSH 3D - the glowing player ball: lanes, jumping, sliding, squash & stretch */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const C = NR.CONFIG;
  const U = NR.Utils;

  class Player {
    constructor(scene, effects) {
      this.scene = scene;
      this.effects = effects;
      this.root = new THREE.Group();     // position in the world
      this.body = new THREE.Group();     // squash / stretch
      this.root.add(this.body);
      scene.add(this.root);

      const S = NR.Shaders;
      this.coreMat = S.fresnel({ color: C.COLORS.player, core: 0x1a3a66, bands: 0.9, rimPower: 1.8 });
      this.core = new THREE.Mesh(new THREE.IcosahedronGeometry(C.PLAYER_RADIUS, 4), this.coreMat);
      this.body.add(this.core);

      this.shellMat = new THREE.MeshBasicMaterial({
        color: 0xff2bd6, wireframe: true, transparent: true, opacity: 0.55,
        blending: THREE.AdditiveBlending, depthWrite: false
      });
      this.shell = new THREE.Mesh(new THREE.IcosahedronGeometry(C.PLAYER_RADIUS * 1.18, 1), this.shellMat);
      this.body.add(this.shell);

      this.glowMat = new THREE.SpriteMaterial({
        map: U.glowTexture(), color: C.COLORS.player, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75
      });
      this.glow = new THREE.Sprite(this.glowMat);
      this.glow.scale.set(2.8, 2.8, 1);
      this.root.add(this.glow);

      // glow pool on the floor under the ball
      this.floorGlowMat = new THREE.MeshBasicMaterial({
        map: U.glowTexture(), color: C.COLORS.player, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8
      });
      this.floorGlow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), this.floorGlowMat);
      this.floorGlow.rotation.x = -Math.PI / 2;
      this.floorGlow.position.y = 0.02;
      this.floorGlow.renderOrder = 2;
      scene.add(this.floorGlow);

      // shield bubble
      this.shieldMat = S.fresnel({ color: C.COLORS.shield, core: 0x000000, rimOnly: true, opacity: 0.9, additive: true, bands: 0.5, rimPower: 2.5 });
      this.shieldMesh = new THREE.Mesh(new THREE.IcosahedronGeometry(0.92, 3), this.shieldMat);
      this.shieldMesh.visible = false;
      this.root.add(this.shieldMesh);

      // magnet ring
      this.magnetMat = new THREE.MeshBasicMaterial({ color: C.COLORS.magnet, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      this.magnetRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.035, 8, 48), this.magnetMat);
      this.magnetRing.rotation.x = Math.PI / 2;
      this.magnetRing.visible = false;
      this.root.add(this.magnetRing);

      this._trailColorA = new THREE.Color(C.COLORS.player);
      this._trailColorB = new THREE.Color(0xff2bd6);
      this._trailColor = new THREE.Color();
      this.reset();
    }

    reset() {
      this.lane = 1;
      this.x = C.LANES[1];
      this.targetX = this.x;
      this.y = C.PLAYER_RADIUS;
      this.vy = 0;
      this.grounded = true;
      this.slideTimer = 0;
      this.jumpBuffer = 0;
      this.slideQueued = false;
      this.alive = true;
      this.squash = 0;
      this.tilt = 0;
      this.flash = 0;
      this.invulnerable = 0;
      this.root.visible = true;
      this.floorGlow.visible = true;
      this.body.scale.set(1, 1, 1);
      this.root.position.set(this.x, this.y, 0);
      this.events = { landed: false, autoJump: false };
    }

    get sliding() { return this.slideTimer > 0; }

    moveLeft() { return this._move(-1); }
    moveRight() { return this._move(1); }

    _move(dir) {
      const next = this.lane + dir;
      if (next < 0 || next > 2) { this.squash = 0.35; return false; }
      this.lane = next;
      this.targetX = C.LANES[next];
      return true;
    }

    /** @returns true if a jump started now */
    jump() {
      if (this.grounded) {
        this.vy = C.JUMP_VELOCITY;
        this.grounded = false;
        this.slideTimer = 0;
        this.slideQueued = false;
        this.squash = -0.35;
        return true;
      }
      this.jumpBuffer = C.JUMP_BUFFER; // remember the press and jump on landing
      return false;
    }

    /** @returns 'slide' | 'slam' */
    slide() {
      if (this.grounded) {
        this.slideTimer = C.SLIDE_TIME;
        this.jumpBuffer = 0;
        return 'slide';
      }
      this.vy = Math.min(this.vy, C.SLAM_VELOCITY);
      this.slideQueued = true;
      this.jumpBuffer = 0;
      return 'slam';
    }

    update(dt, speed, time) {
      this.events.landed = false;
      this.events.autoJump = false;
      if (!this.alive) return;

      // lateral lane movement
      const prevX = this.x;
      this.x = U.damp(this.x, this.targetX, C.LANE_SMOOTHING, dt);
      if (Math.abs(this.x - this.targetX) < 0.002) this.x = this.targetX;

      // vertical physics
      if (!this.grounded) {
        this.vy -= C.GRAVITY * dt;
        this.y += this.vy * dt;
        if (this.y <= C.PLAYER_RADIUS) {
          this.y = C.PLAYER_RADIUS;
          this.grounded = true;
          const impact = Math.min(Math.abs(this.vy) / 20, 1);
          this.vy = 0;
          this.squash = 0.25 + impact * 0.35;
          this.events.landed = true;
          if (this.jumpBuffer > 0) {
            this.jumpBuffer = 0;
            this.jump();
            this.events.autoJump = true;
          } else if (this.slideQueued) {
            this.slideQueued = false;
            this.slideTimer = C.SLIDE_TIME;
          }
        }
      }
      if (this.jumpBuffer > 0) this.jumpBuffer -= dt;
      if (this.slideTimer > 0) this.slideTimer -= dt;
      if (this.invulnerable > 0) this.invulnerable -= dt;

      // ---- visuals ----
      const R = C.PLAYER_RADIUS;
      this.core.rotation.x -= (speed * dt) / R;                 // rolling
      this.core.rotation.z = U.damp(this.core.rotation.z, (prevX - this.x) * 6, 10, dt);
      this.shell.rotation.x += dt * 1.6 + (speed * dt) / (R * 2.5);
      this.shell.rotation.y += dt * 1.1;

      this.squash = U.damp(this.squash, 0, 9, dt);
      let sy = 1 - this.squash;
      if (!this.grounded) sy += U.clamp(Math.abs(this.vy) / 40, 0, 0.12);
      if (this.sliding) sy = Math.min(sy, 0.5);
      sy = U.clamp(sy, 0.45, 1.35);
      const sxz = 1 / Math.sqrt(sy);
      const cur = this.body.scale;
      const ny = U.damp(cur.y, sy, 22, dt);
      const nxz = U.damp(cur.x, sxz, 22, dt);
      this.body.scale.set(nxz, ny, nxz);

      // keep the bottom of the squashed ball on the floor
      const visualY = this.y - R + R * ny;
      this.root.position.set(this.x, visualY, 0);

      const h = this.y - R;
      this.floorGlow.position.x = this.x;
      const fg = 1 / (1 + h * 0.8);
      this.floorGlow.scale.set(fg * (1 + (this.sliding ? 0.4 : 0)), fg, 1);
      this.floorGlowMat.opacity = 0.85 * fg;

      this.glowMat.opacity = 0.6 + 0.15 * Math.sin(time * 6);
      this.shieldMesh.rotation.y += dt * 0.8;
      this.magnetRing.rotation.z += dt * 5;
      this.magnetRing.position.y = Math.sin(time * 4) * 0.25;

      // flash while invulnerable
      if (this.invulnerable > 0) {
        this.body.visible = Math.floor(this.invulnerable * 14) % 2 === 0;
      } else {
        this.body.visible = true;
      }
      this.flash = U.damp(this.flash, 0, 6, dt);
      this.coreMat.uniforms.uFlash.value = this.flash;

      // neon trail (particles are world-bound so they stream away behind the ball)
      const t = 0.5 + 0.5 * Math.sin(time * 3);
      this._trailColor.copy(this._trailColorA).lerp(this._trailColorB, t);
      const ty = this.sliding ? 0.2 : visualY;
      this.effects.emit(this.x + U.rand(-0.12, 0.12), ty + U.rand(-0.15, 0.15), 0.35,
        U.rand(-0.3, 0.3), U.rand(-0.2, 0.3), 0, this._trailColor, U.rand(0.22, 0.38), 0.4, 1.5, 0, 1);
      if (this.sliding) {
        this.effects.emit(this.x + U.rand(-0.4, 0.4), 0.05, 0.3, U.rand(-2, 2), U.rand(1, 3), 0, 0xffffff, 0.12, 0.3, 3, 8, 1);
      }
    }

    /** Collision sphere (smaller & lower while sliding). */
    getHitSphere(out) {
      if (this.sliding && this.grounded) {
        out.x = this.x; out.y = C.SLIDE_HIT_RADIUS; out.z = 0; out.r = C.SLIDE_HIT_RADIUS;
      } else {
        out.x = this.x; out.y = this.y; out.z = 0; out.r = C.HIT_RADIUS;
      }
      return out;
    }

    setShield(on) { this.shieldMesh.visible = on; }
    setMagnet(on) { this.magnetRing.visible = on; }

    explode() {
      this.alive = false;
      this.root.visible = false;
      this.floorGlow.visible = false;
      const e = this.effects;
      const p = this.root.position;
      e.burst(p.x, p.y, 0, 90, C.COLORS.player, 14, 0.55, 1.2, { drag: 2.2, gravity: 6, world: 0.25, lift: 2 });
      e.burst(p.x, p.y, 0, 60, 0xff2bd6, 10, 0.45, 1.0, { drag: 2, gravity: 6, world: 0.25, lift: 2 });
      e.burst(p.x, p.y, 0, 30, 0xffffff, 6, 0.3, 0.7, { drag: 3, world: 0.25 });
    }

    dispose() {
      this.scene.remove(this.root);
      this.scene.remove(this.floorGlow);
      U.disposeObject(this.root);
      U.disposeObject(this.floorGlow);
    }
  }

  NR.Player = Player;
})();
