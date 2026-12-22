/* NEON RUSH 3D - bootstrap: checks, loading screen and error handling */
(function () {
  'use strict';

  const loadErrors = window.__loadErrors || [];
  let booted = false;
  let ui = null;

  function fallbackError(message) {
    // Works even if ui.js itself failed to load.
    const scr = document.getElementById('screen-error');
    const msg = document.getElementById('error-message');
    const loading = document.getElementById('screen-loading');
    if (msg) msg.textContent = message;
    if (loading) loading.classList.add('hidden');
    if (scr) scr.classList.remove('hidden');
    const btn = document.getElementById('btn-error-reload');
    if (btn) btn.onclick = () => location.reload();
  }

  function showError(message) {
    console.error('[NEON RUSH 3D]', message);
    if (ui) ui.showError(message); else fallbackError(message);
  }

  // Errors before the game is running are fatal; later ones are logged (the loop guards itself).
  window.addEventListener('error', (e) => {
    if (e && e.target && e.target.tagName === 'SCRIPT') return; // handled by NR_FAIL
    if (!booted) showError('Startup error: ' + (e.message || 'unknown error'));
  });
  window.addEventListener('unhandledrejection', (e) => {
    if (!booted) showError('Startup error: ' + ((e.reason && e.reason.message) || e.reason || 'unknown error'));
  });

  async function boot() {
    const watchdog = setTimeout(() => {
      if (!booted) showError('Loading is taking too long. Check that every project file is present and reload the page.');
    }, 20000);

    try {
      if (loadErrors.length) {
        throw new Error('These files could not be loaded: ' + loadErrors.join(', ') +
          '. Make sure the whole project folder was extracted (keep the css/, js/ and assets/ folders next to index.html).');
      }
      if (typeof window.THREE === 'undefined') throw new Error('The 3D engine (js/lib/three.min.js) is missing or blocked.');
      const NR = window.NR;
      const required = ['CONFIG', 'Utils', 'Storage', 'Shaders', 'AudioManager', 'Input', 'Effects', 'World', 'Player', 'Obstacles', 'Spawner', 'Collectibles', 'UI', 'Game'];
      const missing = required.filter((k) => !NR || !NR[k]);
      if (missing.length) throw new Error('Game modules failed to initialise: ' + missing.join(', ') + '.');

      ui = new NR.UI();
      const progress = (p, text) => ui.setLoading(p, text);
      progress(0.08, 'Checking your device…');
      await NR.Utils.nextFrame();
      if (!NR.Utils.webglAvailable()) {
        throw new Error('Your browser or device does not support WebGL, which is needed for 3D graphics. ' +
          'Enable hardware acceleration in your browser settings, or try another browser.');
      }

      const audio = new NR.AudioManager();
      const container = document.getElementById('game-container');
      const game = new NR.Game(container, ui, audio);
      window.NEON_RUSH = game; // handy for testing in the browser console
      await game.init(progress);

      progress(1, 'Ready');
      await NR.Utils.wait(250);
      booted = true;
      clearTimeout(watchdog);
      ui.hide('loading');
      ui.show('start');
      window.addEventListener('beforeunload', () => { try { game.dispose(); } catch (e) { /* ignore */ } });
    } catch (err) {
      clearTimeout(watchdog);
      showError(err && err.message ? err.message : String(err));
    }
  }

  boot();
})();
