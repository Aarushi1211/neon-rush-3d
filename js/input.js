/* NEON RUSH 3D - keyboard, swipe and tap controls */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});

  const KEYMAP = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'jump', KeyW: 'jump', Space: 'jump',
    ArrowDown: 'slide', KeyS: 'slide',
    KeyP: 'pause', Escape: 'pause',
    KeyM: 'mute',
    Enter: 'confirm', NumpadEnter: 'confirm'
  };

  class Input {
    /**
     * @param {HTMLElement} surface element that receives swipes/taps (the game canvas layer)
     * @param {(action:string)=>void} onAction
     */
    constructor(surface, onAction) {
      this.surface = surface;
      this.onAction = onAction;
      this.enabled = true;
      this.pointer = null;

      this._onKeyDown = this._onKeyDown.bind(this);
      this._onDown = this._onDown.bind(this);
      this._onMove = this._onMove.bind(this);
      this._onUp = this._onUp.bind(this);
      this._onCancel = this._onCancel.bind(this);
      this._preventTouch = (e) => { if (e.target === this.surface || this.surface.contains(e.target)) e.preventDefault(); };

      window.addEventListener('keydown', this._onKeyDown);
      surface.addEventListener('pointerdown', this._onDown);
      window.addEventListener('pointermove', this._onMove, { passive: true });
      window.addEventListener('pointerup', this._onUp);
      window.addEventListener('pointercancel', this._onCancel);
      // stop iOS scroll / zoom gestures on the play field
      surface.addEventListener('touchstart', this._preventTouch, { passive: false });
      surface.addEventListener('touchmove', this._preventTouch, { passive: false });
      surface.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    _emit(action) { if (this.enabled && this.onAction) this.onAction(action); }

    _onKeyDown(e) {
      const action = KEYMAP[e.code] || KEYMAP[e.key];
      if (!action) return;
      const t = e.target;
      const onButton = t && (t.tagName === 'BUTTON' || t.tagName === 'INPUT');
      // let a focused button handle its own Enter / Space activation
      if (onButton && (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter')) return;
      if (action !== 'confirm' && action !== 'pause' && action !== 'mute') e.preventDefault();
      if (e.repeat && (action === 'left' || action === 'right' || action === 'pause' || action === 'mute' || action === 'confirm')) return;
      this._emit(action);
    }

    _threshold() {
      return Math.max(22, Math.min(window.innerWidth, window.innerHeight) * 0.045);
    }

    _onDown(e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), handled: false };
    }

    _onMove(e) {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId || p.handled) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      const th = this._threshold();
      if (Math.abs(dx) < th && Math.abs(dy) < th) return;
      p.handled = true; // one gesture = one action, fired as soon as the swipe is recognised
      if (Math.abs(dx) > Math.abs(dy)) this._emit(dx > 0 ? 'right' : 'left');
      else this._emit(dy > 0 ? 'slide' : 'jump');
    }

    _onUp(e) {
      const p = this.pointer;
      if (!p || p.id !== e.pointerId) return;
      this.pointer = null;
      if (p.handled) return;
      const dt = performance.now() - p.t;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (dt < 350 && Math.hypot(dx, dy) < this._threshold()) this._emit('tap');
    }

    _onCancel() { this.pointer = null; }

    dispose() {
      window.removeEventListener('keydown', this._onKeyDown);
      this.surface.removeEventListener('pointerdown', this._onDown);
      window.removeEventListener('pointermove', this._onMove);
      window.removeEventListener('pointerup', this._onUp);
      window.removeEventListener('pointercancel', this._onCancel);
      this.surface.removeEventListener('touchstart', this._preventTouch);
      this.surface.removeEventListener('touchmove', this._preventTouch);
    }
  }

  NR.Input = Input;
})();
