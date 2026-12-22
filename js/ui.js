/* NEON RUSH 3D - DOM interface: screens, HUD, toasts and countdown */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const U = NR.Utils;

  const $ = (id) => document.getElementById(id);

  class UI {
    constructor() {
      this.screens = {
        loading: $('screen-loading'),
        error: $('screen-error'),
        start: $('screen-start'),
        howto: $('screen-howto'),
        pause: $('screen-pause'),
        gameover: $('screen-gameover')
      };
      this.el = {
        hud: $('hud'),
        score: $('hud-score'),
        distance: $('hud-distance'),
        best: $('hud-best'),
        coins: $('hud-coins'),
        coinsWrap: $('hud-coins-wrap'),
        multiplier: $('hud-multiplier'),
        powerups: $('hud-powerups'),
        speed: $('hud-speed-fill'),
        mute: $('btn-mute'),
        toastLayer: $('toast-layer'),
        countdown: $('countdown'),
        notice: $('notice'),
        debug: $('debug'),
        hitFlash: $('hit-flash'),
        startBest: $('start-best'),
        startCoins: $('start-coins'),
        finalScore: $('final-score'),
        finalDistance: $('final-distance'),
        finalCoins: $('final-coins'),
        finalBest: $('final-best'),
        newBest: $('new-best')
      };
      this.handlers = {};
      this._last = {};
      this._puEls = {};
      this._toastCount = 0;

      const bind = (id, action) => {
        const b = $(id);
        if (!b) return;
        b.addEventListener('click', (e) => {
          e.preventDefault();
          b.blur(); // keep Space/Enter free for gameplay
          this._fire(action);
        });
      };
      bind('btn-play', 'play');
      bind('btn-howto', 'howto');
      bind('btn-howto-back', 'howtoBack');
      bind('btn-pause', 'pause');
      bind('btn-mute', 'mute');
      bind('btn-resume', 'resume');
      bind('btn-restart', 'restart');
      bind('btn-pause-menu', 'menu');
      bind('btn-again', 'restart');
      bind('btn-gameover-menu', 'menu');
      bind('btn-error-reload', 'reload');
      document.querySelectorAll('[data-toggle]').forEach((b) => {
        b.addEventListener('click', (e) => {
          e.preventDefault();
          b.blur();
          this._fire('toggle:' + b.getAttribute('data-toggle'));
        });
      });
      // HUD buttons must not start swipes on the canvas underneath
      [this.el.mute, $('btn-pause')].forEach((b) => b && b.addEventListener('pointerdown', (e) => e.stopPropagation()));

      if (U.isTouchDevice()) document.body.classList.add('is-touch');
    }

    on(action, fn) { this.handlers[action] = fn; }
    _fire(action) { const fn = this.handlers[action]; if (fn) fn(); }

    show(name) {
      Object.keys(this.screens).forEach((k) => {
        const s = this.screens[k];
        if (!s) return;
        if (k === name) { s.classList.remove('hidden'); s.classList.add('visible'); }
        else if (k !== 'loading' && k !== 'error') { s.classList.add('hidden'); s.classList.remove('visible'); }
      });
    }
    hide(name) { const s = this.screens[name]; if (s) { s.classList.add('hidden'); s.classList.remove('visible'); } }
    hideAllScreens() { Object.keys(this.screens).forEach((k) => this.hide(k)); }
    isVisible(name) { const s = this.screens[name]; return !!s && !s.classList.contains('hidden'); }

    showHUD(on) { this.el.hud.classList.toggle('hidden', !on); }

    setLoading(p, text) {
      const bar = $('loading-bar');
      if (bar) bar.style.width = Math.round(U.clamp(p, 0, 1) * 100) + '%';
      if (text) $('loading-text').textContent = text;
    }

    showError(message) {
      $('error-message').textContent = message;
      this.hide('loading');
      Object.keys(this.screens).forEach((k) => { if (k !== 'error') this.hide(k); });
      this.showHUD(false);
      this.screens.error.classList.remove('hidden');
    }

    // ---------------------------------------------------------------- HUD
    _set(key, el, value) {
      if (this._last[key] === value) return;
      this._last[key] = value;
      el.textContent = value;
    }

    updateHUD(score, distance, coins, best, speedFrac) {
      this._set('score', this.el.score, U.formatNumber(score));
      this._set('distance', this.el.distance, U.formatNumber(distance));
      this._set('best', this.el.best, U.formatNumber(Math.max(best, score)));
      if (this._last.coins !== coins) {
        this._set('coins', this.el.coins, String(coins));
        this.el.coinsWrap.classList.remove('bump');
        void this.el.coinsWrap.offsetWidth; // restart CSS animation
        this.el.coinsWrap.classList.add('bump');
      }
      const w = Math.round(U.clamp(speedFrac, 0, 1) * 100);
      if (this._last.speed !== w) { this._last.speed = w; this.el.speed.style.width = w + '%'; }
    }

    resetHUD() {
      this._last = {};
      this.el.coinsWrap.classList.remove('bump');
      this.setPowerups({ shield: false, magnet: 0, double: 0 }, {});
    }

    /** @param state {shield:boolean, magnet:seconds, double:seconds} */
    setPowerups(state, maxTimes) {
      const defs = [
        { key: 'shield', label: 'SHIELD', on: state.shield, frac: 1 },
        { key: 'magnet', label: 'MAGNET', on: state.magnet > 0, frac: state.magnet / (maxTimes.magnet || 1), left: state.magnet },
        { key: 'double', label: 'x2', on: state.double > 0, frac: state.double / (maxTimes.double || 1), left: state.double }
      ];
      defs.forEach((d) => {
        let el = this._puEls[d.key];
        if (d.on && !el) {
          el = document.createElement('div');
          el.className = 'pu pu-' + d.key;
          el.innerHTML = '<div class="pu-dot"></div><span>' + d.label + '</span>' + (d.key === 'shield' ? '' : '<div class="pu-bar"><div></div></div>');
          this.el.powerups.appendChild(el);
          this._puEls[d.key] = el;
        } else if (!d.on && el) {
          el.remove();
          delete this._puEls[d.key];
          return;
        }
        if (el && d.key !== 'shield') {
          el.querySelector('.pu-bar > div').style.width = Math.round(U.clamp(d.frac, 0, 1) * 100) + '%';
          el.classList.toggle('ending', d.left < 2);
        }
      });
      this.el.multiplier.classList.toggle('hidden', !(state.double > 0));
    }

    setMuted(muted) {
      this.el.mute.classList.toggle('muted', muted);
      this.el.mute.setAttribute('aria-pressed', muted ? 'true' : 'false');
    }

    setToggles(sound, music) {
      document.querySelectorAll('[data-toggle]').forEach((b) => {
        const key = b.getAttribute('data-toggle');
        const on = key === 'sound' ? sound : music;
        b.classList.toggle('off', !on);
        b.innerHTML = (key === 'sound' ? 'SOUND' : 'MUSIC') + ': <b>' + (on ? 'ON' : 'OFF') + '</b>';
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      this.setMuted(!sound);
    }

    setMenuStats(best, totalCoins) {
      this.el.startBest.textContent = U.formatNumber(best);
      this.el.startCoins.textContent = U.formatNumber(totalCoins);
    }

    showGameOver(score, distance, coins, best, isNewBest) {
      this.el.finalScore.textContent = U.formatNumber(score);
      this.el.finalDistance.textContent = U.formatNumber(distance) + ' M';
      this.el.finalCoins.textContent = String(coins);
      this.el.finalBest.textContent = U.formatNumber(best);
      this.el.newBest.classList.toggle('hidden', !isNewBest);
      this.show('gameover');
    }

    toast(text, color) {
      if (this._toastCount > 3) return;
      const t = document.createElement('div');
      t.className = 'toast';
      t.textContent = text;
      if (color) t.style.setProperty('--c', color);
      this._toastCount++;
      let done = false;
      const remove = () => { if (done) return; done = true; t.remove(); this._toastCount = Math.max(0, this._toastCount - 1); };
      t.addEventListener('animationend', remove);
      setTimeout(remove, 1600); // fallback if animations are throttled
      this.el.toastLayer.appendChild(t);
    }

    clearToasts() {
      this.el.toastLayer.innerHTML = '';
      this._toastCount = 0;
    }

    countdown(text) {
      const c = this.el.countdown;
      if (text === null) { c.classList.add('hidden'); return; }
      c.classList.remove('hidden', 'tick');
      c.textContent = text;
      void c.offsetWidth;
      c.classList.add('tick');
    }

    flash(kind) {
      const f = this.el.hitFlash;
      f.classList.toggle('shield', kind === 'shield');
      f.classList.add('on');
      clearTimeout(this._flashT);
      this._flashT = setTimeout(() => f.classList.remove('on'), 60);
    }

    notice(text) {
      if (!text) { this.el.notice.classList.add('hidden'); return; }
      this.el.notice.textContent = text;
      this.el.notice.classList.remove('hidden');
    }

    debug(text) {
      if (text === null) { this.el.debug.classList.add('hidden'); return; }
      this.el.debug.classList.remove('hidden');
      this.el.debug.textContent = text;
    }
  }

  NR.UI = UI;
})();
