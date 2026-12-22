/* NEON RUSH 3D - procedural GLSL materials (no textures needed, very light on mobile GPUs) */
(function () {
  'use strict';
  const NR = (window.NR = window.NR || {});
  const C = NR.CONFIG;

  // Colours are authored in sRGB and output as-is (classic, predictable neon look).
  THREE.ColorManagement.enabled = false;

  /** Uniforms shared by every material; updating them once updates the whole scene. */
  const common = {
    uTime: { value: 0 },
    uTravel: { value: 0 },
    uFogColor: { value: new THREE.Color(C.COLORS.fog) },
    uFogNear: { value: C.FOG_NEAR },
    uFogFar: { value: C.FOG_FAR },
    uPointScale: { value: 600 }
  };

  const FOG_V = 'varying float vFogDepth;';
  const FOG_F_PARS = 'uniform vec3 uFogColor; uniform float uFogNear; uniform float uFogFar; varying float vFogDepth;';
  const FOG_F = 'col = mix(col, uFogColor, smoothstep(uFogNear, uFogFar, vFogDepth));';

  function color(c) { return c instanceof THREE.Color ? c : new THREE.Color(c); }
  function shared() {
    return {
      uTime: common.uTime, uTravel: common.uTravel, uFogColor: common.uFogColor,
      uFogNear: common.uFogNear, uFogFar: common.uFogFar, uPointScale: common.uPointScale
    };
  }

  // ------------------------------------------------------------------
  // Neon box: dark glassy body with glowing edges (obstacles, city, arches)
  // ------------------------------------------------------------------
  const NEON_BOX_V = `
    ${FOG_V}
    uniform vec3 uColor;
    varying vec3 vPos; varying vec3 vHalf; varying vec3 vN; varying vec3 vColor;
    #ifdef INSTANCED_SCALE
      attribute vec3 aScale;
    #else
      uniform vec3 uHalf;
    #endif
    void main() {
      #ifdef INSTANCED_SCALE
        vHalf = 0.5 * aScale;
        vPos = position * aScale;
      #else
        vHalf = uHalf;
        vPos = position;
      #endif
      #ifdef USE_INSTANCING_COLOR
        vColor = instanceColor;
      #else
        vColor = uColor;
      #endif
      vN = normal;
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        p = instanceMatrix * p;
      #endif
      vec4 mv = modelViewMatrix * p;
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;

  const NEON_BOX_F = `
    ${FOG_F_PARS}
    uniform float uTime; uniform float uEdge; uniform float uFill; uniform float uPulse;
    uniform float uStripes; uniform float uWindows; uniform float uIntensity;
    varying vec3 vPos; varying vec3 vHalf; varying vec3 vN; varying vec3 vColor;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec3 a = max(vHalf - abs(vPos), 0.0);
      float mn = min(a.x, min(a.y, a.z));
      float mx = max(a.x, max(a.y, a.z));
      float e = a.x + a.y + a.z - mn - mx;           // distance to the nearest edge of this face
      float edge = 1.0 - smoothstep(uEdge * 0.45, uEdge, e);
      float glow = exp(-e * 8.0);
      float pulse = 1.0 + uPulse * sin(uTime * 5.0 + vPos.y * 2.0);
      vec3 base = vColor * uFill;
      float scan = smoothstep(0.94, 1.0, sin(vPos.y * 7.0 - uTime * 4.0) * 0.5 + 0.5);
      base += vColor * scan * 0.35;
      if (uStripes > 0.5) {
        float s = step(0.55, fract((vPos.x + vPos.y) * 1.4 - uTime * 0.9));
        base += vColor * s * 0.28 * (1.0 - abs(vN.y));
      }
      if (uWindows > 0.5) {
        vec2 wp = abs(vN.x) > 0.5 ? vPos.zy : vPos.xy;
        vec2 g = wp * vec2(0.75, 0.6);
        vec2 cell = floor(g);
        vec2 f = fract(g);
        float win = step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.7);
        float lit = step(0.7, hash(cell + vHalf.xz * 3.1));
        float vertical = 1.0 - abs(vN.y);
        base += mix(vColor, vec3(1.0, 0.9, 0.75), 0.45) * win * lit * vertical * 0.6;
      }
      vec3 col = base + vColor * (edge * 1.5 + glow * 0.4) * pulse + vec3(1.0) * edge * 0.3;
      col *= uIntensity;
      ${FOG_F}
      gl_FragColor = vec4(col, 1.0);
    }`;

  function neonBox(opts) {
    opts = opts || {};
    const half = opts.half || [0.5, 0.5, 0.5];
    const mat = new THREE.ShaderMaterial({
      uniforms: Object.assign(shared(), {
        uColor: { value: color(opts.color || 0xffffff) },
        uHalf: { value: new THREE.Vector3(half[0], half[1], half[2]) },
        uEdge: { value: opts.edge !== undefined ? opts.edge : 0.07 },
        uFill: { value: opts.fill !== undefined ? opts.fill : 0.18 },
        uPulse: { value: opts.pulse || 0 },
        uStripes: { value: opts.stripes ? 1 : 0 },
        uWindows: { value: opts.windows ? 1 : 0 },
        uIntensity: { value: opts.intensity !== undefined ? opts.intensity : 1 }
      }),
      vertexShader: NEON_BOX_V,
      fragmentShader: NEON_BOX_F
    });
    if (opts.instanced) mat.defines = { INSTANCED_SCALE: '' };
    return mat;
  }

  // ------------------------------------------------------------------
  // Fresnel energy material (player core, pickups, shield bubble)
  // ------------------------------------------------------------------
  const FRESNEL_V = `
    ${FOG_V}
    varying vec3 vNormalV; varying vec3 vViewDir; varying vec3 vObj;
    void main() {
      vObj = position;
      vNormalV = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vViewDir = normalize(-mv.xyz);
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const FRESNEL_F = `
    ${FOG_F_PARS}
    uniform vec3 uColor; uniform vec3 uCore; uniform float uTime; uniform float uOpacity;
    uniform float uBands; uniform float uRimPower; uniform float uRimOnly; uniform float uFlash;
    varying vec3 vNormalV; varying vec3 vViewDir; varying vec3 vObj;
    void main() {
      float f = pow(1.0 - clamp(dot(normalize(vNormalV), normalize(vViewDir)), 0.0, 1.0), uRimPower);
      float b1 = smoothstep(0.86, 1.0, sin(vObj.y * 16.0 + uTime * 5.0) * 0.5 + 0.5);
      float b2 = smoothstep(0.9, 1.0, sin((vObj.x + vObj.z) * 11.0 - uTime * 3.0) * 0.5 + 0.5);
      vec3 col = mix(uCore, uColor, clamp(f * 1.3, 0.0, 1.0)) + uColor * f * 1.4;
      col += uColor * (b1 + b2 * 0.6) * uBands;
      col = mix(col, vec3(1.0), uFlash);
      float alpha = uOpacity * mix(1.0, clamp(f * 1.6 + (b1 + b2) * 0.25 * uBands, 0.0, 1.0), uRimOnly);
      ${FOG_F}
      gl_FragColor = vec4(col, alpha);
    }`;

  function fresnel(opts) {
    opts = opts || {};
    const transparent = !!opts.rimOnly || (opts.opacity !== undefined && opts.opacity < 1);
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(shared(), {
        uColor: { value: color(opts.color || 0x00f0ff) },
        uCore: { value: color(opts.core || 0xffffff) },
        uOpacity: { value: opts.opacity !== undefined ? opts.opacity : 1 },
        uBands: { value: opts.bands !== undefined ? opts.bands : 0.6 },
        uRimPower: { value: opts.rimPower || 2.2 },
        uRimOnly: { value: opts.rimOnly ? 1 : 0 },
        uFlash: { value: 0 }
      }),
      vertexShader: FRESNEL_V,
      fragmentShader: FRESNEL_F,
      transparent: transparent,
      depthWrite: !transparent,
      blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: opts.side || THREE.FrontSide
    });
  }

  // ------------------------------------------------------------------
  // Instanced gold coins
  // ------------------------------------------------------------------
  const COIN_V = `
    ${FOG_V}
    varying vec3 vNormalV; varying vec3 vViewDir; varying vec3 vObj;
    void main() {
      vObj = position;
      vec3 n = normal;
      vec4 p = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        n = mat3(instanceMatrix) * n;
        p = instanceMatrix * p;
      #endif
      vNormalV = normalize(normalMatrix * n);
      vec4 mv = modelViewMatrix * p;
      vViewDir = normalize(-mv.xyz);
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const COIN_F = `
    ${FOG_F_PARS}
    uniform vec3 uColor; uniform float uTime;
    varying vec3 vNormalV; varying vec3 vViewDir; varying vec3 vObj;
    void main() {
      float f = pow(1.0 - clamp(abs(dot(normalize(vNormalV), normalize(vViewDir))), 0.0, 1.0), 1.6);
      float r = length(vObj.xy);
      float ring = 1.0 - smoothstep(0.015, 0.045, abs(r - 0.25));
      float sweep = smoothstep(0.92, 1.0, sin(vObj.x * 5.0 + vObj.y * 5.0 - uTime * 6.0) * 0.5 + 0.5);
      vec3 col = uColor * (0.85 + 0.9 * f) + uColor * ring * 0.7 + vec3(1.0) * sweep * 0.7;
      ${FOG_F}
      gl_FragColor = vec4(col, 1.0);
    }`;

  function coin(c) {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(shared(), { uColor: { value: color(c) } }),
      vertexShader: COIN_V,
      fragmentShader: COIN_F
    });
  }

  // ------------------------------------------------------------------
  // Scrolling neon track floor
  // ------------------------------------------------------------------
  const FLOOR_V = `
    ${FOG_V}
    varying vec3 vLocal;
    void main() {
      vLocal = position;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;
  const FLOOR_F = `
    ${FOG_F_PARS}
    uniform float uTravel; uniform float uTime;
    uniform vec3 uBase; uniform vec3 uGrid; uniform vec3 uLane; uniform vec3 uEdgeCol;
    uniform float uLaneWidth; uniform float uHalfWidth;
    varying vec3 vLocal;
    float lineD(float coord, float spacing) { return abs(fract(coord / spacing - 0.5) - 0.5) * spacing; }
    void main() {
      float x = vLocal.x;
      float z = vLocal.z - uTravel;
      float fwz = fwidth(z);
      float fwx = fwidth(x);
      vec3 col = uBase;
      // horizontal grid lines moving toward the player
      float dz = lineD(z, 3.0);
      float cross = 1.0 - smoothstep(0.03, 0.03 + fwz * 1.5, dz);
      col += uGrid * (cross * 0.85 + exp(-dz * 7.0) * 0.12);
      // subtle tiles
      float tile = mod(floor(z / 3.0) + floor((x + uHalfWidth) / uLaneWidth), 2.0);
      col += uGrid * tile * 0.025;
      // dashed lane dividers
      float dl = abs(abs(x) - uLaneWidth * 0.5);
      float dash = step(0.4, fract(z / 4.0));
      float lane = (1.0 - smoothstep(0.035, 0.035 + fwx * 1.5, dl)) * dash;
      col += uLane * (lane * 1.3 + exp(-dl * 9.0) * dash * 0.25);
      // glowing outer edges
      float de = abs(abs(x) - uHalfWidth);
      float edge = 1.0 - smoothstep(0.07, 0.07 + fwx * 1.5, de);
      col += uEdgeCol * (edge * 1.6 + exp(-de * 3.5) * 0.45);
      // pulse wave running down the track
      float wave = exp(-abs(fract(z / 60.0 + uTime * 0.05) - 0.5) * 40.0);
      col += uLane * wave * 0.08;
      ${FOG_F}
      gl_FragColor = vec4(col, 1.0);
    }`;

  function floor(opts) {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(shared(), {
        uBase: { value: color(opts.base) },
        uGrid: { value: color(opts.grid) },
        uLane: { value: color(opts.lane) },
        uEdgeCol: { value: color(opts.edge) },
        uLaneWidth: { value: C.LANE_WIDTH },
        uHalfWidth: { value: C.TRACK_HALF_WIDTH }
      }),
      vertexShader: FLOOR_V,
      fragmentShader: FLOOR_F
    });
  }

  // ------------------------------------------------------------------
  // Huge faint grid below the floating track
  // ------------------------------------------------------------------
  const GROUND_F = `
    ${FOG_F_PARS}
    uniform float uTravel; uniform vec3 uGrid;
    varying vec3 vLocal;
    float lineD(float coord, float spacing) { return abs(fract(coord / spacing - 0.5) - 0.5) * spacing; }
    void main() {
      float x = vLocal.x; float z = vLocal.z - uTravel;
      float dx = lineD(x, 5.0); float dz = lineD(z, 5.0);
      float lx = 1.0 - smoothstep(0.04, 0.04 + fwidth(x) * 1.5, dx);
      float lz = 1.0 - smoothstep(0.04, 0.04 + fwidth(z) * 1.5, dz);
      float l = max(lx, lz);
      vec3 col = vec3(0.012, 0.004, 0.04) + uGrid * l * 0.55;
      ${FOG_F}
      gl_FragColor = vec4(col, 1.0);
    }`;

  function ground(gridColor) {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(shared(), { uGrid: { value: color(gridColor) } }),
      vertexShader: FLOOR_V,
      fragmentShader: GROUND_F
    });
  }

  // ------------------------------------------------------------------
  // Sky dome & synthwave sun
  // ------------------------------------------------------------------
  const SKY_V = `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const SKY_F = `
    uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGlow;
    varying vec3 vDir;
    void main() {
      float h = vDir.y;
      vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.42, h));
      col += uGlow * exp(-abs(h - 0.02) * 16.0) * 0.55;
      col = mix(col, uHorizon * 0.6, smoothstep(0.0, -0.25, h));
      gl_FragColor = vec4(col, 1.0);
    }`;

  function sky() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: color(C.COLORS.skyTop) },
        uHorizon: { value: color(C.COLORS.skyHorizon) },
        uGlow: { value: color(C.COLORS.skyGlow) }
      },
      vertexShader: SKY_V,
      fragmentShader: SKY_F,
      side: THREE.BackSide,
      depthWrite: false
    });
  }

  const SUN_V = `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const SUN_F = `
    uniform float uTime; uniform vec3 uTopColor; uniform vec3 uBottomColor;
    varying vec2 vUv;
    void main() {
      vec2 p = (vUv * 2.0 - 1.0) * 1.5;
      float r = length(p);
      float disk = 1.0 - smoothstep(0.985, 1.0, r);
      float y = p.y * 0.5 + 0.5;
      vec3 col = mix(uBottomColor, uTopColor, smoothstep(0.0, 1.0, y));
      float stripe = 1.0;
      if (y < 0.55) {
        float s = fract(y * 13.0 + uTime * 0.12);
        float thick = mix(0.6, 0.06, y / 0.55);
        stripe = step(thick, s);
      }
      float halo = exp(-max(r - 1.0, 0.0) * 5.0) * (1.0 - disk) * 0.6;
      float a = clamp(disk * stripe + halo, 0.0, 1.0);
      vec3 outCol = col * disk * stripe + uBottomColor * halo;
      gl_FragColor = vec4(outCol / max(a, 0.001), a);
    }`;

  function sun() {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: common.uTime,
        uTopColor: { value: color(0xffe45c) },
        uBottomColor: { value: color(0xff2bd6) }
      },
      vertexShader: SUN_V,
      fragmentShader: SUN_F,
      transparent: true,
      depthWrite: false
    });
  }

  // ------------------------------------------------------------------
  // Additive glowing points (particles, coin halos, dust)
  // ------------------------------------------------------------------
  const POINTS_V = `
    uniform float uPointScale;
    attribute float aSize; attribute float aAlpha; attribute vec3 aColor;
    varying float vAlpha; varying vec3 vColor;
    void main() {
      vAlpha = aAlpha; vColor = aColor;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_PointSize = aSize * uPointScale / max(-mv.z, 0.1);
      gl_Position = projectionMatrix * mv;
    }`;
  const POINTS_F = `
    varying float vAlpha; varying vec3 vColor;
    void main() {
      float d = length(gl_PointCoord - 0.5);
      float a = smoothstep(0.5, 0.0, d);
      a *= a;
      if (vAlpha * a < 0.003) discard;
      gl_FragColor = vec4(vColor * (1.0 + a), vAlpha * a);
    }`;

  function points() {
    return new THREE.ShaderMaterial({
      uniforms: { uPointScale: common.uPointScale },
      vertexShader: POINTS_V,
      fragmentShader: POINTS_F,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
  }

  const DUST_V = `
    uniform float uPointScale; uniform float uTravel;
    attribute float aSize; attribute vec3 aColor;
    varying float vAlpha; varying vec3 vColor;
    void main() {
      vec3 p = position;
      p.z = mod(p.z + uTravel, 220.0) - 200.0;
      vColor = aColor;
      vAlpha = smoothstep(-200.0, -150.0, p.z) * (1.0 - smoothstep(4.0, 20.0, p.z)) * 0.7;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_PointSize = aSize * uPointScale / max(-mv.z, 0.1);
      gl_Position = projectionMatrix * mv;
    }`;

  function dust() {
    return new THREE.ShaderMaterial({
      uniforms: { uPointScale: common.uPointScale, uTravel: common.uTravel },
      vertexShader: DUST_V,
      fragmentShader: POINTS_F,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
  }

  // ------------------------------------------------------------------
  // Laser curtain (animated energy sheet)
  // ------------------------------------------------------------------
  const CURTAIN_F = `
    ${FOG_F_PARS}
    uniform vec3 uColor; uniform float uTime;
    varying vec2 vUv;
    void main() {
      float flick = 0.75 + 0.25 * sin(uTime * 30.0);
      float lines = smoothstep(0.7, 1.0, sin(vUv.y * 60.0 + uTime * 8.0) * 0.5 + 0.5);
      float sweep = exp(-abs(fract(vUv.x - uTime * 0.8) - 0.5) * 9.0);
      float edgeFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x);
      float a = (0.12 + lines * 0.25 + sweep * 0.25) * flick * edgeFade;
      vec3 col = uColor * (1.0 + lines);
      ${FOG_F}
      a *= 1.0 - smoothstep(uFogNear, uFogFar, vFogDepth);
      gl_FragColor = vec4(col, a);
    }`;
  const CURTAIN_V = `
    ${FOG_V}
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vFogDepth = -mv.z;
      gl_Position = projectionMatrix * mv;
    }`;

  function curtain(c) {
    return new THREE.ShaderMaterial({
      uniforms: Object.assign(shared(), { uColor: { value: color(c) } }),
      vertexShader: CURTAIN_V,
      fragmentShader: CURTAIN_F,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    });
  }

  NR.Shaders = { common, neonBox, fresnel, coin, floor, ground, sky, sun, points, dust, curtain };
})();
