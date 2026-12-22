/* NEON RUSH 3D - main game controller: renderer, state machine, gameplay loop, camera */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const C = NR.CONFIG;
  const U = NR.Utils;

  const STATE = { MENU: 'menu', PLAYING: 'playing', PAUSED: 'paused', RESUMING: 'resuming', DYING: 'dying', GAMEOVER: 'gameover' };

  class Game {
    constructor(container, ui, audio) {
      this.container = container;
      this.ui = ui;
      this.audio = audio;
      this.state = STATE.MENU;
      this.time = 0;
      this.travel = 0;
      this.speed = C.MENU_SPEED;
      this.distance = 0;
      this.score = 0;
      this.coins = 0;
      this.shield = false;
      this.magnet = 0;
      this.double = 0;
      this.shake = 0;
      this.errors = 0;
      this.save = NR.Storage.load();
      this.debugOn = /[?&]debug=1/.test(location.search);
      this._sphere = { x: 0, y: 0, z: 0, r: 0 };
      this._cam = { x: 0, y: C.CAMERA.height };
      this._loop = this._loop.bind(this);
      this._perf = { acc: 0, frames: 0, fps: 60, lowWindows: 0 };
      this.view = { fov: C.CAMERA.baseFov, dist: C.CAMERA.distance, height: C.CAMERA.height };
    }

    get difficulty() { return U.clamp(this.distance / C.DIFFICULTY_DISTANCE, 0, 1); }
    get multiplier() { return this.double > 0 ? 2 : 1; }

    // ================================================================ setup
    async init(progress) {
      const mobile = U.isMobile();
      this.quality = mobile ? 'low' : 'high';
      const dpr = window.devicePixelRatio || 1;
      this.maxPixelRatio = Math.min(dpr, mobile ? 1.75 : 2);
      this.minPixelRatio = Math.min(0.75, this.maxPixelRatio);
      this.pixelRatio = this.maxPixelRatio;

      progress(0.2, 'Starting graphics engine…');
      await U.nextFrame();
      try {
        this.renderer = new THREE.WebGLRenderer({
          antialias: !mobile || dpr < 2,
          powerPreference: 'high-performance',
          alpha: false,
          stencil: false,
          preserveDrawingBuffer: false
        });
      } catch (e) {
        throw new Error('WebGL could not be started on this device (' + (e && e.message ? e.message : e) + ').');
      }
      const r = this.renderer;
      r.outputColorSpace = THREE.LinearSRGBColorSpace;
      r.toneMapping = THREE.NoToneMapping;
      r.setClearColor(C.COLORS.fog, 1);
      r.setPixelRatio(this.pixelRatio);
      r.setSize(window.innerWidth, window.innerHeight, false);
      this.container.appendChild(r.domElement);
      r.domElement.setAttribute('tabindex', '-1');

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(C.CAMERA.baseFov, window.innerWidth / window.innerHeight, 0.1, 800);
      this.camera.position.set(0, C.CAMERA.height, C.CAMERA.distance);

      progress(0.35, 'Building the neon grid…');
      await U.nextFrame();
      this.world = new NR.World(this.scene, this.quality);
      this.world.build();

      progress(0.55, 'Spawning obstacles…');
      await U.nextFrame();
      this.effects = new NR.Effects(this.scene, this.quality === 'low' ? 500 : 800);
      this.player = new NR.Player(this.scene, this.effects);
      this.obstacles = new NR.Obstacles(this.scene);
      this.collectibles = new NR.Collectibles(this.scene, this.effects);
      this.spawner = new NR.Spawner(this.obstacles, this.collectibles);

      progress(0.72, 'Compiling shaders…');
      await U.nextFrame();
      this._resize();
      await this._precompile();

      progress(0.88, 'Wiring controls…');
      this.input = new NR.Input(this.container, (a) => this.handleAction(a));
      this._bindUI();
      this._bindWindow();
      this.audio.setSound(this.save.sound);
      this.audio.setMusic(this.save.music);
      this.ui.setToggles(this.save.sound, this.save.music);
      this.ui.setMenuStats(this.save.best, this.save.totalCoins);

      progress(0.95, 'Loading fonts…');
      try {
        if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, U.wait(1500)]);
      } catch (e) { /* fonts are optional */ }

      this.lastTime = performance.now();
      this.raf = requestAnimationFrame(this._loop);
    }

    /** Compile every material up front so nothing stutters the first time it appears. */
    async _precompile() {
      const toggled = [];
      const show = (o) => { if (o && !o.visible) { o.visible = true; toggled.push(o); } };
      Object.values(this.obstacles.pools).forEach((pool) => pool[0] && show(pool[0].group));
      Object.values(this.collectibles.powerups).forEach((p) => show(p.group));
      show(this.player.shieldMesh);
      show(this.player.magnetRing);
      try {
        if (this.renderer.compileAsync) await Promise.race([this.renderer.compileAsync(this.scene, this.camera), U.wait(4000)]);
        else this.renderer.compile(this.scene, this.camera);
      } catch (e) {
        console.warn('[game] precompile skipped:', e);
      }
      this.renderer.render(this.scene, this.camera);
      toggled.forEach((o) => { o.visible = false; });
    }

    _bindUI() {
      const ui = this.ui;
      ui.on('play', () => this.start());
      ui.on('howto', () => { this.audio.unlock(); this.audio.play('click'); ui.show('howto'); });
      ui.on('howtoBack', () => { this.audio.play('click'); ui.show('start'); });
      ui.on('pause', () => this.pause());
      ui.on('resume', () => this.resume());
      ui.on('restart', () => this.start());
      ui.on('menu', () => this.toMenu());
      ui.on('mute', () => this.toggleSound());
      ui.on('toggle:sound', () => this.toggleSound());
      ui.on('toggle:music', () => this.toggleMusic());
      ui.on('reload', () => location.reload());
    }

    _bindWindow() {
      this._onResize = () => { this._resizePending = true; };
      window.addEventListener('resize', this._onResize);
      window.addEventListener('orientationchange', this._onResize);
      this._onVisibility = () => {
        if (document.hidden) {
          if (this.state === STATE.PLAYING || this.state === STATE.RESUMING) this.pause();
          this.audio.suspend();
        } else {
          this.audio.resume();
          this.lastTime = performance.now();
        }
      };
      document.addEventListener('visibilitychange', this._onVisibility);
      this._onBlur = () => { if (this.state === STATE.PLAYING) this.pause(); };
      window.addEventListener('blur', this._onBlur);
      // unlock audio on the very first interaction anywhere
      this._unlock = () => {
        this.audio.unlock();
        if (this.state === STATE.MENU) this.audio.startMusic();
      };
      window.addEventListener('pointerdown', this._unlock, { once: true });
      window.addEventListener('keydown', this._unlock, { once: true });

      const canvas = this.renderer.domElement;
      this._onLost = (e) => {
        e.preventDefault();
        this.contextLost = true;
        if (this.state === STATE.PLAYING || this.state === STATE.RESUMING) this.pause();
        this.ui.notice('Graphics paused by the browser - restoring…');
      };
      this._onRestored = () => {
        this.contextLost = false;
        this.ui.notice(null);
        this._resizePending = true;
        this._needsRender = true;
      };
      canvas.addEventListener('webglcontextlost', this._onLost, false);
      canvas.addEventListener('webglcontextrestored', this._onRestored, false);
    }

    _resize() {
      this._resizePending = false;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const aspect = w / h;
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = aspect;
      // portrait screens: widen the view and pull the camera back so all three lanes stay visible
      if (aspect < 1) {
        const want = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(28)) / aspect);
        this.view.fov = Math.min(THREE.MathUtils.radToDeg(want), 88);
        this.view.dist = C.CAMERA.distance + (1 - aspect) * 3.2;
        this.view.height = C.CAMERA.height + (1 - aspect) * 1.6;
      } else {
        this.view.fov = C.CAMERA.baseFov;
        this.view.dist = C.CAMERA.distance;
        this.view.height = C.CAMERA.height;
      }
      this.camera.updateProjectionMatrix();
      this._needsRender = true;
    }

    // ================================================================ state changes
    start() {
      this.audio.unlock();
      this.audio.play('click');
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      this._resetRun();
      this.spawner.prefill(this);
      this.ui.hideAllScreens();
      this.ui.countdown(null);
      this.ui.clearToasts();
      this.ui.resetHUD();
      this.ui.showHUD(true);
      this.ui.toast('GO!', '#39ff88');
      this.state = STATE.PLAYING;
      this.audio.setMusicMuffled(false);
      this.audio.startMusic();
      this.audio.play('count', true);
      this._hintUntil = performance.now() + 6000;
      this._setHint(true);
      this.save.games = (this.save.games || 0) + 1;
      this.lastTime = performance.now();
    }

    _resetRun() {
      this._setHint(false);
      this.obstacles.clear();
      this.collectibles.clear();
      this.effects.clear();
      this.player.reset();
      this.spawner.reset();
      this.distance = 0;
      this.score = 0;
      this.coins = 0;
      this.speed = C.START_SPEED;
      this.shield = false;
      this.magnet = 0;
      this.double = 0;
      this.shake = 0;
      this.deathTimer = 0;
      this.nextMilestone = C.MILESTONE;
      this.player.setShield(false);
      this.player.setMagnet(false);
    }

    _setHint(on) {
      const el = document.getElementById('first-hint');
      if (el) el.classList.toggle('hidden', !on);
      this._hintOn = !!on;
    }

  pause() {
      if (this.state !== STATE.PLAYING && this.state !== STATE.RESUMING) return;
      this._setHint(false);
      this.state = STATE.PAUSED;
      this.ui.countdown(null);
      this.ui.show('pause');
      this.audio.setMusicMuffled(true);
      this.audio.play('click');
      this._needsRender = true;
    }

    resume() {
      if (this.state !== STATE.PAUSED) return;
      this.audio.unlock();
      this.audio.play('click');
      this.ui.hide('pause');
      this.state = STATE.RESUMING;
      this.resumeTimer = 0;
      this.resumeCount = 3;
      this.ui.countdown('3');
      this.audio.play('count', false);
      this.lastTime = performance.now();
    }

    toMenu() {
      this.audio.play('click');
      this._resetRun();
      this.speed = C.MENU_SPEED;
      this.state = STATE.MENU;
      this.ui.countdown(null);
      this.ui.clearToasts();
      this.ui.showHUD(false);
      this.ui.setMenuStats(this.save.best, this.save.totalCoins);
      this.ui.show('start');
      this.audio.setMusicMuffled(false);
      this.audio.startMusic();
    }

    toggleSound() {
      this.audio.unlock();
      this.save.sound = !this.save.sound;
      this.audio.setSound(this.save.sound);
      this.ui.setToggles(this.save.sound, this.save.music);
      NR.Storage.save(this.save);
      this.audio.play('click');
    }

    toggleMusic() {
      this.audio.unlock();
      this.save.music = !this.save.music;
      this.audio.setMusic(this.save.music);
      if (this.save.music && this.state !== STATE.GAMEOVER && this.state !== STATE.DYING) this.audio.startMusic();
      this.ui.setToggles(this.save.sound, this.save.music);
      NR.Storage.save(this.save);
      this.audio.play('click');
    }

    handleAction(a) {
      const s = this.state;
      if (a === 'mute') { this.toggleSound(); return; }
      if (s === STATE.PLAYING) {
        if (this._hintOn && (a === 'left' || a === 'right' || a === 'jump' || a === 'slide' || a === 'tap')) this._setHint(false);
        const p = this.player;
        switch (a) {
          case 'left':
          case 'right': {
            const ok = a === 'left' ? p.moveLeft() : p.moveRight();
            this.audio.play(ok ? 'lane' : 'bump');
            break;
          }
          case 'jump':
          case 'tap':
            if (p.jump()) this.audio.play('jump');
            break;
          case 'slide': {
            const r = p.slide();
            this.audio.play(r === 'slide' ? 'slide' : 'slam');
            break;
          }
          case 'pause':
            this.pause();
            break;
          default:
            break;
        }
        return;
      }
      if (s === STATE.PAUSED) {
        if (a === 'pause' || a === 'confirm') this.resume();
        return;
      }
      if (s === STATE.MENU) {
        if (a === 'confirm') {
          if (this.ui.isVisible('howto')) { this.ui.show('start'); return; }
          if (this.ui.isVisible('start')) this.start();
        }
        return;
      }
      if (s === STATE.GAMEOVER) {
        if (a === 'confirm') this.start();
      }
    }

    // ================================================================ gameplay events
    _onCoin(x, y, z) {
      this.coins++;
      this.score += C.COIN_VALUE * this.multiplier;
      this.audio.play('coin');
      this.effects.burst(x, y, z, 9, C.COLORS.coin, 4.5, 0.22, 0.35, { drag: 4, world: 0.5 });
    }

    _onPowerup(type, color, x, y, z) {
      this.audio.play('powerup');
      this.score += C.POWERUP_BONUS * this.multiplier;
      this.effects.burst(x, y, z, 36, color, 8, 0.4, 0.6, { drag: 3, world: 0.4 });
      this.player.flash = 0.8;
      const hex = '#' + new THREE.Color(color).getHexString();
      if (type === 'shield') { this.shield = true; this.player.setShield(true); this.ui.toast('SHIELD', hex); }
      else if (type === 'magnet') { this.magnet = C.POWERUP_TIME.magnet; this.player.setMagnet(true); this.ui.toast('MAGNET', hex); }
      else if (type === 'double') { this.double = C.POWERUP_TIME.double; this.ui.toast('x2 SCORE', hex); }
      this._vibrate(20);
    }

    _onHit(o) {
      if (this.shield) {
        this.shield = false;
        this.player.setShield(false);
        this.player.invulnerable = C.INVULNERABLE_TIME;
        this.audio.play('shieldBreak');
        this.ui.flash('shield');
        this.ui.toast('SHIELD BROKEN', '#3d8bff');
        this.shake = Math.max(this.shake, 0.45);
        const col = o.type === 'wall' ? C.COLORS.wall : o.type === 'laser' ? C.COLORS.laser : o.type === 'mover' ? C.COLORS.mover : C.COLORS.barrier;
        this.effects.burst(o.x, o.cy, o.z, 50, col, 9, 0.4, 0.8, { drag: 2.5, gravity: 5, world: 1 });
        this.obstacles.release(o);
        this._vibrate(40);
        return;
      }
      this._die();
    }

    _die() {
      this._setHint(false);
      this.state = STATE.DYING;
      this.deathTimer = 0;
      this.player.explode();
      this.player.setShield(false);
      this.player.setMagnet(false);
      this.audio.play('crash');
      this.audio.stopMusic();
      this.ui.flash('hit');
      this.shake = 1.1;
      this._vibrate([60, 40, 90]);
    }

    _gameOver() {
      this.state = STATE.GAMEOVER;
      const score = Math.floor(this.score);
      const distance = Math.floor(this.distance);
      const isNewBest = score > (this.save.best || 0) && score > 0;
      if (isNewBest) this.save.best = score;
      this.save.totalCoins = (this.save.totalCoins || 0) + this.coins;
      NR.Storage.save(this.save);
      this.ui.showHUD(false);
      this.ui.clearToasts();
      this.ui.showGameOver(score, distance, this.coins, this.save.best, isNewBest);
      this.audio.play(isNewBest ? 'newBest' : 'gameover');
    }

    _vibrate(p) {
      try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) { /* not supported */ }
    }

    // ================================================================ loop
    _loop(now) {
      this.raf = requestAnimationFrame(this._loop);
      let dt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      if (!(dt > 0)) dt = 0;
      dt = Math.min(dt, 0.05); // never simulate a huge step after a hitch
      try {
        this._frame(dt);
        this.errors = 0;
      } catch (err) {
        console.error('[game] frame error:', err);
        if (++this.errors > 3) {
          cancelAnimationFrame(this.raf);
          this.ui.showError('The game hit an unexpected error: ' + (err && err.message ? err.message : err));
        }
      }
    }

    _frame(dt) {
      if (this._resizePending) this._resize();
      if (this.state === STATE.PAUSED || this.contextLost) {
        if (this._needsRender && !this.contextLost) { this._render(); this._needsRender = false; }
        this._debug(dt);
        return;
      }

      this.time += dt;
      NR.Shaders.common.uTime.value = this.time;
      let dz = 0;

      switch (this.state) {
        case STATE.PLAYING:
          dz = this._stepGame(dt);
          if (this._hintOn && performance.now() >= this._hintUntil) this._setHint(false);
          break;
        case STATE.RESUMING:
          this.resumeTimer += dt;
          if (this.resumeTimer >= 0.6) {
            this.resumeTimer -= 0.6;
            this.resumeCount--;
            if (this.resumeCount > 0) {
              this.ui.countdown(String(this.resumeCount));
              this.audio.play('count', false);
            } else {
              this.ui.countdown(null);
              this.ui.toast('GO!', '#39ff88');
              this.audio.play('count', true);
              this.audio.setMusicMuffled(false);
              this.state = STATE.PLAYING;
            }
          }
          break;
        case STATE.MENU:
          this.speed = U.damp(this.speed, C.MENU_SPEED, 2, dt);
          dz = this._advance(dt, true);
          break;
        case STATE.DYING:
          this.speed = U.damp(this.speed, 0, 3.2, dt);
          dz = this._advance(dt, false);
          this.deathTimer += dt;
          if (this.deathTimer > 1.25) this._gameOver();
          break;
        case STATE.GAMEOVER:
          this.speed = U.damp(this.speed, 2.5, 1.5, dt);
          dz = this._advance(dt, false);
          break;
        default:
          break;
      }

      if (this.state !== STATE.RESUMING) this.effects.update(dt, dz);
      this._updateCamera(dt);
      this._render();
      this._adaptQuality(dt);
      this._debug(dt);
    }

    /** Moves the world without gameplay (menu attract mode, death, game over). */
    _advance(dt, playerAlive) {
      const dz = this.speed * dt;
      this.travel = (this.travel + dz) % C.TRAVEL_WRAP;
      NR.Shaders.common.uTravel.value = this.travel;
      this.world.update(dt, dz, this.camera);
      this.obstacles.update(dt, dz, this.time);
      this.collectibles.update(dt, dz, this.time, this.player, false, this._noopCb || (this._noopCb = { coin() {}, powerup() {} }));
      if (playerAlive) this.player.update(dt, this.speed, this.time);
      return dz;
    }

    _stepGame(dt) {
      // sub-step fast frames so the ball can never tunnel through a thin obstacle
      const steps = Math.max(1, Math.ceil((this.speed * dt) / 0.45));
      const h = dt / steps;
      const p = this.player;
      const cb = this._cb || (this._cb = {
        coin: (x, y, z) => this._onCoin(x, y, z),
        powerup: (t, c, x, y, z) => this._onPowerup(t, c, x, y, z)
      });
      let total = 0;
      for (let s = 0; s < steps; s++) {
        const span = C.MAX_SPEED - C.START_SPEED;
        this.speed = C.START_SPEED + span * (1 - Math.exp(-this.distance / C.SPEED_RAMP));
        const dz = this.speed * h;
        total += dz;
        this.distance += dz;
        this.score += dz * this.multiplier;
        this.travel = (this.travel + dz) % C.TRAVEL_WRAP;
        NR.Shaders.common.uTravel.value = this.travel;

        p.update(h, this.speed, this.time);
        if (p.events.landed) this.audio.play(p.events.autoJump ? 'jump' : 'land');

        this.world.update(h, dz, this.camera);
        this.obstacles.update(h, dz, this.time);
        this.collectibles.update(h, dz, this.time, p, this.magnet > 0, cb);
        this.spawner.update(dz, this);

        if (p.invulnerable <= 0) {
          const hit = this.obstacles.hitTest(p.getHitSphere(this._sphere));
          if (hit) {
            this._onHit(hit);
            if (this.state !== STATE.PLAYING) break;
          }
        }
      }

      // power-up timers
      if (this.magnet > 0) { this.magnet -= dt; if (this.magnet <= 0) { this.magnet = 0; this.player.setMagnet(false); } }
      if (this.double > 0) { this.double = Math.max(0, this.double - dt); }

      if (this.distance >= this.nextMilestone) {
        this.ui.toast(U.formatNumber(this.nextMilestone) + ' M', '#ff2bd6');
        this.audio.play('milestone');
        this.nextMilestone += C.MILESTONE;
      }

      if (this.state === STATE.PLAYING || this.state === STATE.DYING) {
        this.ui.updateHUD(Math.floor(this.score), Math.floor(this.distance), this.coins, this.save.best || 0,
          (this.speed - C.START_SPEED) / (C.MAX_SPEED - C.START_SPEED));
        this.ui.setPowerups({ shield: this.shield, magnet: this.magnet, double: this.double }, C.POWERUP_TIME);
      }
      return total;
    }

    _updateCamera(dt) {
      const cam = this.camera;
      const p = this.player;
      const lift = Math.max(0, p.y - C.PLAYER_RADIUS);
      let tx, ty, lookX;
      if (this.state === STATE.MENU) {
        tx = Math.sin(this.time * 0.25) * 1.4;
        ty = this.view.height - 0.3 + Math.sin(this.time * 0.4) * 0.25;
        lookX = 0;
      } else {
        tx = p.x * 0.55;
        ty = this.view.height + lift * 0.3;
        lookX = p.x * 0.75;
      }
      this._cam.x = U.damp(this._cam.x, tx, 6, dt);
      this._cam.y = U.damp(this._cam.y, ty, 5, dt);
      this.shake = U.damp(this.shake, 0, 5, dt);
      const sh = this.shake * 0.35;
      cam.position.set(this._cam.x + (Math.random() - 0.5) * sh, this._cam.y + (Math.random() - 0.5) * sh, this.view.dist);
      cam.lookAt(lookX, 0.9 + lift * 0.25, C.CAMERA.lookAhead);
      cam.rotation.z += (p.x - p.targetX) * 0.03;

      // speed widens the field of view slightly
      const frac = this.state === STATE.MENU ? 0 : U.clamp((this.speed - C.START_SPEED) / (C.MAX_SPEED - C.START_SPEED), 0, 1);
      const targetFov = this.view.fov + frac * C.CAMERA.speedFov * (this.view.fov > 80 ? 0.3 : 1);
      if (Math.abs(cam.fov - targetFov) > 0.01) {
        cam.fov = U.damp(cam.fov, targetFov, 3, dt);
        cam.updateProjectionMatrix();
      }
      const bufferH = this.renderer.domElement.height;
      NR.Shaders.common.uPointScale.value = bufferH / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
    }

    _render() {
      this.renderer.render(this.scene, this.camera);
    }

    /** Lowers resolution automatically if the device cannot keep up. */
    _adaptQuality(dt) {
      if (this.state !== STATE.PLAYING) return;
      const pf = this._perf;
      pf.acc += dt;
      pf.frames++;
      if (pf.acc < 2) return;
      pf.fps = pf.frames / pf.acc;
      pf.acc = 0;
      pf.frames = 0;
      if (pf.fps < 45 && this.pixelRatio > this.minPixelRatio) {
        if (++pf.lowWindows >= 2) {
          this.pixelRatio = Math.max(this.minPixelRatio, this.pixelRatio - 0.25);
          pf.lowWindows = 0;
          this._resizePending = true;
          console.info('[game] lowering resolution to pixel ratio', this.pixelRatio);
        }
      } else {
        pf.lowWindows = 0;
      }
    }

    _debug(dt) {
      if (!this.debugOn) return;
      this._dbgAcc = (this._dbgAcc || 0) + dt;
      this._dbgFrames = (this._dbgFrames || 0) + 1;
      if (this._dbgAcc < 0.5) return;
      const fps = Math.round(this._dbgFrames / this._dbgAcc);
      this._dbgAcc = 0;
      this._dbgFrames = 0;
      const info = this.renderer.info;
      this.ui.debug(
        'FPS ' + fps + '  PR ' + this.pixelRatio.toFixed(2) + '  ' + this.state +
        '\ncalls ' + info.render.calls + '  tris ' + info.render.triangles +
        '\nobstacles ' + this.obstacles.active.length + '  coins ' + this.collectibles.coinCount + '  particles ' + this.effects.alive +
        '\nspeed ' + this.speed.toFixed(1) + '  dist ' + Math.floor(this.distance) +
        '\ngeo ' + info.memory.geometries + '  tex ' + info.memory.textures
      );
    }

    dispose() {
      cancelAnimationFrame(this.raf);
      window.removeEventListener('resize', this._onResize);
      window.removeEventListener('orientationchange', this._onResize);
      window.removeEventListener('blur', this._onBlur);
      document.removeEventListener('visibilitychange', this._onVisibility);
      if (this.input) this.input.dispose();
      if (this.world) this.world.dispose();
      if (this.obstacles) this.obstacles.dispose();
      if (this.collectibles) this.collectibles.dispose();
      if (this.effects) this.effects.dispose();
      if (this.player) this.player.dispose();
      if (this.renderer) { this.renderer.dispose(); this.renderer.domElement.remove(); }
      this.audio.dispose();
    }
  }

  Game.STATE = STATE;
  NR.Game = Game;
})();
