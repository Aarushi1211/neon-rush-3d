/* NEON RUSH 3D - game configuration and tuning values */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});

  const LANE_WIDTH = 2.2;

  NR.CONFIG = {
    VERSION: '1.0.0',
    STORAGE_KEY: 'neonrush3d.save.v1',

    // ---- track ----
    LANE_WIDTH: LANE_WIDTH,
    LANES: [-LANE_WIDTH, 0, LANE_WIDTH],
    TRACK_HALF_WIDTH: LANE_WIDTH * 1.5,   // outer lane edge (x = +-3.3)
    SPAWN_Z: -150,                        // where new rows appear (far ahead)
    DESPAWN_Z: 14,                        // objects behind the camera are recycled
    TRAVEL_WRAP: 1320,                    // keeps shader scroll values small (multiple of all pattern periods)

    // ---- player ----
    PLAYER_RADIUS: 0.5,
    HIT_RADIUS: 0.38,           // slightly forgiving collision sphere
    SLIDE_HIT_RADIUS: 0.3,
    GRAVITY: 30,
    JUMP_VELOCITY: 10,
    SLAM_VELOCITY: -26,
    SLIDE_TIME: 0.7,
    LANE_SMOOTHING: 18,
    JUMP_BUFFER: 0.15,

    // ---- speed & difficulty ----
    START_SPEED: 15,
    MAX_SPEED: 42,
    SPEED_RAMP: 2600,           // distance over which speed approaches max
    DIFFICULTY_DISTANCE: 2200,  // distance at which difficulty reaches 1
    UNLOCK: { laser: 220, mover: 520, triple: 750 },
    MENU_SPEED: 9,

    // ---- scoring ----
    COIN_VALUE: 10,
    POWERUP_BONUS: 50,
    MILESTONE: 500,

    // ---- power-ups (seconds) ----
    POWERUP_TIME: { magnet: 9, double: 10 },
    MAGNET_RANGE: 15,
    INVULNERABLE_TIME: 1.3,

    // ---- visuals ----
    FOG_NEAR: 38,
    FOG_FAR: 158,
    CAMERA: { height: 3.1, distance: 6.8, lookAhead: -8, baseFov: 62, speedFov: 12 },

    COLORS: {
      fog: 0x2a0a4a,
      skyTop: 0x05010f,
      skyHorizon: 0x2a0a4a,
      skyGlow: 0xff2bd6,
      floor: 0x07031a,
      grid: 0x8a2bff,
      lane: 0x00f0ff,
      edge: 0xff2bd6,
      player: 0x00f0ff,
      playerCore: 0xe8ffff,
      barrier: 0xff2bd6,
      wall: 0xff3355,
      laser: 0x00f0ff,
      mover: 0xff8a1f,
      coin: 0xffd23f,
      shield: 0x3d8bff,
      magnet: 0xff4d6d,
      double: 0x39ff88,
      cityA: 0x00f0ff,
      cityB: 0xff2bd6,
      cityC: 0x8a2bff,
      cityD: 0x3d8bff
    }
  };
})();
