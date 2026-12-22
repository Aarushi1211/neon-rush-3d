/* NEON RUSH 3D - environment: sky, sun, mountains, track, city skyline, arches and dust */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const C = NR.CONFIG;
  const U = NR.Utils;

  /**
   * A set of axis-aligned neon boxes drawn with ONE instanced draw call.
   * Each item scrolls toward the camera and loops back to the horizon.
   */
  class ScrollingBoxes {
    constructor(scene, material, capacity) {
      this.capacity = capacity;
      this.items = [];
      const geo = new THREE.BoxGeometry(1, 1, 1);
      this.scaleAttr = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      this.scaleAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aScale', this.scaleAttr);
      this.mesh = new THREE.InstancedMesh(geo, material, capacity);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.count = 0;
      this._color = new THREE.Color();
      scene.add(this.mesh);
    }

    add(item) {
      if (this.items.length >= this.capacity) return null;
      item.index = this.items.length;
      this.items.push(item);
      this.mesh.count = this.items.length;
      this._writeScale(item);
      this.mesh.setColorAt(item.index, this._color.setHex(item.color));
      this._writeMatrix(item);
      return item;
    }

    _writeScale(item) {
      const a = this.scaleAttr.array, i = item.index * 3;
      a[i] = item.sx; a[i + 1] = item.sy; a[i + 2] = item.sz;
      this.scaleAttr.needsUpdate = true;
    }

    _writeMatrix(item) {
      const e = this.mesh.instanceMatrix.array, o = item.index * 16;
      e[o] = item.sx; e[o + 1] = 0; e[o + 2] = 0; e[o + 3] = 0;
      e[o + 4] = 0; e[o + 5] = item.sy; e[o + 6] = 0; e[o + 7] = 0;
      e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = item.sz; e[o + 11] = 0;
      e[o + 12] = item.x; e[o + 13] = item.y; e[o + 14] = item.z; e[o + 15] = 1;
    }

    update(dz) {
      for (let k = 0; k < this.items.length; k++) {
        const it = this.items[k];
        it.z += dz;
        if (it.z - it.sz * 0.5 > C.DESPAWN_Z + 10) {
          it.z -= it.loop;
          if (it.onWrap) {
            it.onWrap(it);
            this._writeScale(it);
            this.mesh.setColorAt(it.index, this._color.setHex(it.color));
            this.mesh.instanceColor.needsUpdate = true;
          }
        }
        this._writeMatrix(it);
      }
      this.mesh.instanceMatrix.needsUpdate = true;
    }

    dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.dispose(); }
  }

  class World {
    constructor(scene, quality) {
      this.scene = scene;
      this.quality = quality; // 'high' | 'low'
      this.objects = [];
      this.scrollers = [];
    }

    build() {
      this._buildSky();
      this._buildSunAndMountains();
      this._buildTrack();
      this._buildCity();
      this._buildArches();
      this._buildDust();
    }

    _add(obj) { this.scene.add(obj); this.objects.push(obj); return obj; }

    _buildSky() {
      const sky = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 16), NR.Shaders.sky());
      sky.renderOrder = -10;
      sky.frustumCulled = false;
      this.sky = this._add(sky);

      // stars (static, far away)
      const count = this.quality === 'low' ? 260 : 520;
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const size = new Float32Array(count);
      const alpha = new Float32Array(count);
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = U.rand(0.08, 1.35);
        const r = 470;
        pos[i * 3] = Math.cos(th) * Math.cos(ph) * r;
        pos[i * 3 + 1] = Math.sin(ph) * r - 20;
        pos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r - 100;
        c.setHex(Math.random() < 0.2 ? 0xff9bf0 : (Math.random() < 0.3 ? 0x9bf7ff : 0xffffff));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        size[i] = U.rand(0.9, 2.6);
        alpha[i] = U.rand(0.35, 1);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
      const stars = new THREE.Points(geo, NR.Shaders.points());
      stars.renderOrder = -9;
      stars.frustumCulled = false;
      this.stars = this._add(stars);
    }

    _buildSunAndMountains() {
      const sun = new THREE.Mesh(new THREE.PlaneGeometry(330, 330), NR.Shaders.sun());
      sun.position.set(0, 52, -470);
      sun.renderOrder = -8;
      this.sun = this._add(sun);

      // retro wireframe mountains with a valley for the track
      const geo = new THREE.PlaneGeometry(1000, 280, 70, 18);
      geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const valley = U.clamp((Math.abs(x) - 45) / 170, 0, 1);
        const n = Math.abs(Math.sin(x * 0.021 + z * 0.013) * 0.6 + Math.sin(x * 0.057 - z * 0.04) * 0.3 + Math.sin(x * 0.13 + z * 0.09) * 0.12);
        const depth = U.clamp((-z + 140) / 280, 0.25, 1);
        p.setY(i, Math.pow(valley, 1.25) * (25 + 85 * n) * depth);
      }
      geo.computeVertexNormals();
      const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0x0c0326, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1
      }));
      const wire = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: 0xff2bd6, wireframe: true, transparent: true, opacity: 0.32, depthWrite: false
      }));
      const mountains = new THREE.Group();
      mountains.add(fill, wire);
      mountains.position.set(0, -9, -380);
      this.mountains = this._add(mountains);
    }

    _buildTrack() {
      const len = 420;
      // glowing scrolling floor
      const floorGeo = new THREE.PlaneGeometry(C.TRACK_HALF_WIDTH * 2 + 0.5, len, 1, 1);
      floorGeo.rotateX(-Math.PI / 2);
      floorGeo.translate(0, 0, -len / 2 + 30);
      const floor = new THREE.Mesh(floorGeo, NR.Shaders.floor({
        base: C.COLORS.floor, grid: C.COLORS.grid, lane: C.COLORS.lane, edge: C.COLORS.edge
      }));
      floor.frustumCulled = false;
      this.floor = this._add(floor);

      // the slab under the floor makes the track feel like a floating platform
      const slabW = C.TRACK_HALF_WIDTH * 2 + 0.5;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(slabW, 0.7, len),
        NR.Shaders.neonBox({ color: 0x8a2bff, half: [slabW / 2, 0.35, len / 2], fill: 0.06, edge: 0.06 })
      );
      slab.position.set(0, -0.37, -len / 2 + 30);
      slab.frustumCulled = false;
      this._add(slab);

      // side rails
      const railMat = NR.Shaders.neonBox({ color: C.COLORS.edge, half: [0.09, 0.14, len / 2], fill: 0.5, edge: 0.05, pulse: 0.1 });
      const railGeo = new THREE.BoxGeometry(0.18, 0.28, len);
      [-1, 1].forEach((s) => {
        const rail = new THREE.Mesh(railGeo, railMat);
        rail.position.set(s * (C.TRACK_HALF_WIDTH + 0.32), 0.14, -len / 2 + 30);
        rail.frustumCulled = false;
        this._add(rail);
      });

      // huge faint grid far below
      const gGeo = new THREE.PlaneGeometry(700, 520, 1, 1);
      gGeo.rotateX(-Math.PI / 2);
      gGeo.translate(0, 0, -230);
      const ground = new THREE.Mesh(gGeo, NR.Shaders.ground(0x6a1bd6));
      ground.position.y = -7;
      ground.frustumCulled = false;
      this._add(ground);
    }

    _buildCity() {
      const count = this.quality === 'low' ? 46 : 76;
      const mat = NR.Shaders.neonBox({ instanced: true, windows: true, fill: 0.07, edge: 0.12, color: 0xffffff });
      const city = new ScrollingBoxes(this.scene, mat, count);
      const palette = [C.COLORS.cityA, C.COLORS.cityB, C.COLORS.cityC, C.COLORS.cityD];
      const loop = 340;
      const randomize = (it) => {
        const side = it.side;
        it.sx = U.rand(3, 8);
        it.sz = U.rand(3, 8);
        it.sy = Math.random() < 0.15 ? U.rand(28, 52) : U.rand(6, 26);
        it.x = side * U.rand(9.5, 46);
        it.y = it.sy / 2 - 8;
        it.color = U.choice(palette);
      };
      for (let i = 0; i < count; i++) {
        const it = { side: i % 2 === 0 ? -1 : 1, loop: loop, onWrap: randomize };
        randomize(it);
        it.z = 24 - (i / count) * loop + U.rand(-3, 3);
        city.add(it);
      }
      city.mesh.instanceColor.needsUpdate = true;
      this.scrollers.push(city);
    }

    _buildArches() {
      const mat = NR.Shaders.neonBox({ instanced: true, fill: 0.28, edge: 0.06, pulse: 0.2, color: 0xffffff });
      const archCount = 7;
      const spacing = 42;
      const postCount = this.quality === 'low' ? 24 : 36;
      const postSpacing = 260 / (postCount / 2);
      const boxes = new ScrollingBoxes(this.scene, mat, archCount * 3 + postCount);
      const w = C.TRACK_HALF_WIDTH + 1.1;
      for (let i = 0; i < archCount; i++) {
        const z = -i * spacing - 20;
        const color = i % 2 === 0 ? C.COLORS.lane : C.COLORS.edge;
        const loop = archCount * spacing;
        boxes.add({ x: -w, y: 2.6, z: z, sx: 0.35, sy: 5.2, sz: 0.35, color: color, loop: loop });
        boxes.add({ x: w, y: 2.6, z: z, sx: 0.35, sy: 5.2, sz: 0.35, color: color, loop: loop });
        boxes.add({ x: 0, y: 5.35, z: z, sx: w * 2 + 0.35, sy: 0.3, sz: 0.35, color: color, loop: loop });
      }
      // small light posts along the rails
      for (let i = 0; i < postCount; i++) {
        const side = i % 2 === 0 ? -1 : 1;
        const z = -Math.floor(i / 2) * postSpacing;
        boxes.add({ x: side * (C.TRACK_HALF_WIDTH + 0.7), y: 0.5, z: z, sx: 0.18, sy: 1.0, sz: 0.18, color: 0x8a2bff, loop: 260 });
      }
      boxes.mesh.instanceColor.needsUpdate = true;
      this.scrollers.push(boxes);
    }

    _buildDust() {
      const count = this.quality === 'low' ? 140 : 280;
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const size = new Float32Array(count);
      const c = new THREE.Color();
      for (let i = 0; i < count; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        pos[i * 3] = Math.random() < 0.25 ? U.rand(-4, 4) : side * U.rand(4.5, 30);
        pos[i * 3 + 1] = U.rand(0.6, 16);
        pos[i * 3 + 2] = U.rand(0, 220);
        c.setHex(Math.random() < 0.5 ? C.COLORS.lane : C.COLORS.edge);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
        size[i] = U.rand(0.06, 0.16);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      const dust = new THREE.Points(geo, NR.Shaders.dust());
      dust.frustumCulled = false;
      dust.renderOrder = 4;
      this.dust = this._add(dust);
    }

    /** @param dz distance travelled this frame (world moves toward +z) */
    update(dt, dz, camera) {
      for (let i = 0; i < this.scrollers.length; i++) this.scrollers[i].update(dz);
      // sky follows the camera so it can never be clipped
      this.sky.position.copy(camera.position);
    }

    dispose() {
      this.scrollers.forEach((s) => s.dispose());
      this.objects.forEach((o) => { this.scene.remove(o); U.disposeObject(o); });
      this.scrollers = [];
      this.objects = [];
    }
  }

  NR.World = World;
})();
