/* NEON RUSH 3D - instanced coins (one draw call) and power-up pickups */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const C = NR.CONFIG;
  const U = NR.Utils;

  const MAX_COINS = 96;

  class Collectibles {
    constructor(scene, effects) {
      this.scene = scene;
      this.effects = effects;
      const n = MAX_COINS;
      this.cx = new Float32Array(n);
      this.cy = new Float32Array(n);
      this.cz = new Float32Array(n);
      this.cphase = new Float32Array(n);
      this.cactive = new Uint8Array(n);
      this.cmag = new Uint8Array(n);
      this.free = [];
      for (let i = n - 1; i >= 0; i--) this.free.push(i);

      // coins
      const geo = new THREE.CylinderGeometry(0.36, 0.36, 0.09, 22);
      geo.rotateX(Math.PI / 2);
      this.coinMesh = new THREE.InstancedMesh(geo, NR.Shaders.coin(C.COLORS.coin), n);
      this.coinMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.coinMesh.frustumCulled = false;
      const arr = this.coinMesh.instanceMatrix.array;
      for (let i = 0; i < n; i++) for (let k = 0; k < 16; k++) arr[i * 16 + k] = 0; // all hidden
      scene.add(this.coinMesh);

      // soft halos behind coins
      this.haloPos = new Float32Array(n * 3);
      this.haloSize = new Float32Array(n);
      this.haloAlpha = new Float32Array(n);
      const hc = new Float32Array(n * 3);
      const gold = new THREE.Color(C.COLORS.coin);
      for (let i = 0; i < n; i++) { hc[i * 3] = gold.r; hc[i * 3 + 1] = gold.g * 0.8; hc[i * 3 + 2] = gold.b * 0.4; }
      const hg = new THREE.BufferGeometry();
      this.aHaloPos = new THREE.BufferAttribute(this.haloPos, 3).setUsage(THREE.DynamicDrawUsage);
      this.aHaloSize = new THREE.BufferAttribute(this.haloSize, 1).setUsage(THREE.DynamicDrawUsage);
      this.aHaloAlpha = new THREE.BufferAttribute(this.haloAlpha, 1).setUsage(THREE.DynamicDrawUsage);
      hg.setAttribute('position', this.aHaloPos);
      hg.setAttribute('aSize', this.aHaloSize);
      hg.setAttribute('aAlpha', this.aHaloAlpha);
      hg.setAttribute('aColor', new THREE.BufferAttribute(hc, 3));
      this.halos = new THREE.Points(hg, NR.Shaders.points());
      this.halos.frustumCulled = false;
      this.halos.renderOrder = 4;
      scene.add(this.halos);

      this._buildPowerups();
      this.coinCount = 0;
    }

    _buildPowerups() {
      const S = NR.Shaders;
      const make = (type, color, buildCore, tag) => {
        const g = new THREE.Group();
        const core = buildCore();
        const cage = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 1), new THREE.MeshBasicMaterial({
          color: color, wireframe: true, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false
        }));
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({
          map: U.glowTexture(), color: color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.95
        }));
        glow.scale.set(4.6, 4.6, 1);
        const label = U.labelSprite(tag, '#' + new THREE.Color(color).getHexString());
        label.position.y = 1.4;
        label.scale.set(2.3, 1.15, 1);
        g.add(glow, core, cage, label);
        g.visible = false;
        this.scene.add(g);
        return { type: type, group: g, core: core, cage: cage, color: color };
      };

      // Shield: glowing energy orb
      const shieldCore = () => new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 2),
        S.fresnel({ color: C.COLORS.shield, core: 0x111122, bands: 0.8, rimPower: 1.6 }));

      // Magnet: a real horseshoe magnet, red and white tips
      const magnetCore = () => {
        const grp = new THREE.Group();
        const bar = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.14, 12, 36, Math.PI),
          new THREE.MeshBasicMaterial({ color: C.COLORS.magnet }));
        const tipRed = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28),
          new THREE.MeshBasicMaterial({ color: 0xff3355 }));
        const tipWhite = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.28),
          new THREE.MeshBasicMaterial({ color: 0xe8fbff }));
        tipRed.position.set(-0.42, -0.18, 0);
        tipWhite.position.set(0.42, -0.18, 0);
        grp.add(bar, tipRed, tipWhite);
        return grp;
      };

      // Double score: glowing green gem
      const doubleCore = () => new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0),
        S.fresnel({ color: C.COLORS.double, core: 0x0b2a18, bands: 0.8, rimPower: 1.6 }));

      this.powerups = {
        shield: make('shield', C.COLORS.shield, shieldCore, 'SHIELD'),
        magnet: make('magnet', C.COLORS.magnet, magnetCore, 'MAGNET'),
        double: make('double', C.COLORS.double, doubleCore, 'x2')
      };
      this.pu = null; // the power-up currently on the track
    }

    spawnCoin(x, y, z) {
      if (!this.free.length) return -1;
      const i = this.free.pop();
      this.cx[i] = x; this.cy[i] = y; this.cz[i] = z;
      this.cphase[i] = z * 0.35;
      this.cactive[i] = 1;
      this.cmag[i] = 0;
      return i;
    }

    _releaseCoin(i) {
      this.cactive[i] = 0;
      this.free.push(i);
      const o = i * 16, a = this.coinMesh.instanceMatrix.array;
      for (let k = 0; k < 16; k++) a[o + k] = 0;
      this.haloAlpha[i] = 0;
    }

    spawnPowerup(type, x, y, z) {
      const p = this.powerups[type];
      if (!p) return;
      this.pu = { def: p, x: x, y: y, z: z, t: 0 };
      p.group.visible = true;
      p.group.position.set(x, y, z);
    }

    powerupOnField() { return !!this.pu; }

    /**
     * @param player  Player instance
     * @param magnet  true while the magnet power-up is active
     * @param cb      { coin(x,y,z), powerup(type) }
     */
    update(dt, dz, time, player, magnet, cb) {
      const px = player.x;
      const py = player.root.position.y;
      const arr = this.coinMesh.instanceMatrix.array;
      const range = C.MAGNET_RANGE;
      let count = 0;
      for (let i = 0; i < MAX_COINS; i++) {
        if (!this.cactive[i]) continue;
        let z = this.cz[i] + dz;
        let x = this.cx[i];
        let y = this.cy[i];
        if (player.alive) {
          if (magnet && !this.cmag[i] && z > -range && z < 1.5 && Math.abs(x - px) < 7.5) this.cmag[i] = 1;
          if (this.cmag[i]) {
            const k = 1 - Math.exp(-14 * dt);
            x += (px - x) * k;
            y += (py - y) * k;
            z += (0 - z) * k;
          }
          const dx = x - px, dy = y - py;
          const touching = dx * dx + dy * dy + z * z < 0.95 * 0.95;
          // magnetised coins settle just behind the ball, so accept them inside a wider window
          const magnetHit = this.cmag[i] && Math.abs(dx) < 1.3 && Math.abs(dy) < 1.5 && z > -1.6 && z < 1.6;
          if (touching || magnetHit) {
            cb.coin(x, y, z);
            this._releaseCoin(i);
            continue;
          }
        }
        if (z > C.DESPAWN_Z) { this._releaseCoin(i); continue; }
        this.cx[i] = x; this.cy[i] = y; this.cz[i] = z;
        count++;
        // rotation about Y, written straight into the instance matrix (no allocations)
        const a = time * 3.2 + this.cphase[i];
        const c = Math.cos(a), s = Math.sin(a);
        const bob = Math.sin(time * 3 + this.cphase[i]) * 0.06;
        const o = i * 16;
        arr[o] = c; arr[o + 1] = 0; arr[o + 2] = -s; arr[o + 3] = 0;
        arr[o + 4] = 0; arr[o + 5] = 1; arr[o + 6] = 0; arr[o + 7] = 0;
        arr[o + 8] = s; arr[o + 9] = 0; arr[o + 10] = c; arr[o + 11] = 0;
        arr[o + 12] = x; arr[o + 13] = y + bob; arr[o + 14] = z; arr[o + 15] = 1;
        const h = i * 3;
        this.haloPos[h] = x; this.haloPos[h + 1] = y + bob; this.haloPos[h + 2] = z - 0.05;
        this.haloSize[i] = 1.5;
        this.haloAlpha[i] = 0.45;
      }
      this.coinCount = count;
      this.coinMesh.instanceMatrix.needsUpdate = true;
      this.aHaloPos.needsUpdate = true;
      this.aHaloSize.needsUpdate = true;
      this.aHaloAlpha.needsUpdate = true;

      // power-up pickup
      const pu = this.pu;
      if (pu) {
        pu.t += dt;
        pu.z += dz;
        const g = pu.def.group;
        g.position.set(pu.x, pu.y + Math.sin(time * 3) * 0.15, pu.z);
        pu.def.core.rotation.y = Math.sin(time * 2.2) * 0.6;   // gentle wobble keeps the shape readable
        pu.def.cage.rotation.y -= dt * 1.2;
        const s = 1 + Math.sin(time * 6) * 0.06;
        g.scale.set(s, s, s);
        if (player.alive) {
          const dx = pu.x - px, dy = g.position.y - py;
          if (dx * dx + dy * dy + pu.z * pu.z < 1.25 * 1.25) {
            cb.powerup(pu.def.type, pu.def.color, pu.x, g.position.y, pu.z);
            this._hidePowerup();
            return;
          }
        }
        if (pu.z > C.DESPAWN_Z) this._hidePowerup();
      }
    }

    _hidePowerup() {
      if (this.pu) this.pu.def.group.visible = false;
      this.pu = null;
    }

    clear() {
      for (let i = 0; i < MAX_COINS; i++) if (this.cactive[i]) this._releaseCoin(i);
      this.coinMesh.instanceMatrix.needsUpdate = true;
      this.aHaloAlpha.needsUpdate = true;
      this._hidePowerup();
    }

    dispose() {
      this.scene.remove(this.coinMesh, this.halos);
      this.coinMesh.geometry.dispose();
      this.coinMesh.material.dispose();
      this.coinMesh.dispose();
      this.halos.geometry.dispose();
      this.halos.material.dispose();
      Object.values(this.powerups).forEach((p) => { this.scene.remove(p.group); U.disposeObject(p.group); });
    }
  }

  NR.Collectibles = Collectibles;
})();
