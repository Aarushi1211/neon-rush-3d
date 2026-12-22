/* NEON RUSH 3D - small helpers shared by every module */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});

  const Utils = {
    clamp(v, min, max) { return v < min ? min : v > max ? max : v; },
    lerp(a, b, t) { return a + (b - a) * t; },
    /** Frame-rate independent smoothing toward a target. */
    damp(current, target, lambda, dt) { return current + (target - current) * (1 - Math.exp(-lambda * dt)); },
    rand(min, max) { return min + Math.random() * (max - min); },
    randInt(min, max) { return Math.floor(min + Math.random() * (max - min + 1)); },
    choice(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    },
    formatNumber(n) { return Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); },

    isTouchDevice() {
      try {
        return ('ontouchstart' in window) || navigator.maxTouchPoints > 0 ||
          (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      } catch (e) { return false; }
    },
    isMobile() {
      const ua = navigator.userAgent || '';
      return /Android|iPhone|iPad|iPod|Mobile|Silk|Kindle/i.test(ua) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    },

    webglAvailable() {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        const ok = !!(gl && gl.getParameter);
        const lose = gl && gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        return ok;
      } catch (e) { return false; }
    },
    webgl2Available() {
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2');
        const lose = gl && gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
        return !!gl;
      } catch (e) { return false; }
    },

    nextFrame() { return new Promise((r) => requestAnimationFrame(() => r())); },
    wait(ms) { return new Promise((r) => setTimeout(r, ms)); },

    /** Soft radial glow texture, generated once and shared. */
    glowTexture() {
      if (Utils._glowTex) return Utils._glowTex;
      const size = 128;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(0.18, 'rgba(255,255,255,0.8)');
      grd.addColorStop(0.45, 'rgba(255,255,255,0.25)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, size, size);
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      Utils._glowTex = tex;
      return tex;
    },

    /** Text label sprite (e.g. "x2", "SHIELD", "SLIDE") that stays readable from far away. */
    labelSprite(text, color) {
      Utils._labelTex = Utils._labelTex || {};
      const key = text + '|' + color;
      let tex = Utils._labelTex[key];
      if (!tex) {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 128;
        const g = c.getContext('2d');
        g.font = '900 84px "Arial Black", Impact, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 16;
        g.strokeStyle = 'rgba(8, 2, 28, 0.95)';
        g.strokeText(text, 128, 66);
        g.shadowColor = color;
        g.shadowBlur = 26;
        g.fillStyle = '#ffffff';
        g.fillText(text, 128, 66);
        tex = new THREE.CanvasTexture(c);
        Utils._labelTex[key] = tex;
      }
      return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    },

    /** Recursively dispose geometries/materials of an object tree (used on teardown). */
    disposeObject(obj) {
      if (!obj) return;
      obj.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) {
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => m.dispose());
        }
      });
    }
  };

  /** localStorage wrapper that never throws (private mode, file://, quota...). */
  const Storage = {
    _mem: null,
    load() {
      const defaults = { best: 0, totalCoins: 0, sound: true, music: true, games: 0 };
      let data = null;
      try {
        const raw = window.localStorage.getItem(NR.CONFIG.STORAGE_KEY);
        if (raw) data = JSON.parse(raw);
      } catch (e) { data = Storage._mem; }
      return Object.assign({}, defaults, data || {});
    },
    save(data) {
      Storage._mem = Object.assign({}, data);
      try { window.localStorage.setItem(NR.CONFIG.STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
    }
  };

  NR.Utils = Utils;
  NR.Storage = Storage;
})();
