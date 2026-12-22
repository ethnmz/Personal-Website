// The background world: a lake valley under real mountains, drawn from scratch in the browser.
// The peaks are actual 3D terrain (a small voxel renderer), the lake reflects whatever is
// behind it, and the seasons, holidays, moon phase, and dark mode all repaint the scene.
// v2.js calls PixelWorld(w, h, opts) and runs the frame loop.
(function () {
  'use strict';

  /* ---------- math, noise, color ---------- */

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }

  function random(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // a 256x256 table of random values makes noise cheap enough to run per pixel
  var TABLE = new Float32Array(65536);
  (function () { var r = random(90210); for (var i = 0; i < 65536; i++) TABLE[i] = r(); })();
  function hash(x, y) { return TABLE[((y & 255) << 8) | (x & 255)]; }
  function noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    var a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }
  function fbm(x, y, n) {
    var s = 0, a = 0.5, t = 0;
    for (var i = 0; i < n; i++) { s += noise(x, y) * a; t += a; a *= 0.5; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; }
    return s / t;
  }
  // sharp crests with eroded gullies between them
  function ridged(x, y, n) {
    var s = 0, a = 0.55, w = 1;
    for (var i = 0; i < n; i++) {
      var v = 1 - Math.abs(noise(x, y) * 2 - 1);
      v *= v;
      s += v * a * w;
      w = clamp(v * 1.6, 0, 1);
      a *= 0.5;
      x = x * 2.07 + 31.3;
      y = y * 2.07 + 12.9;
    }
    return s;
  }

  var BAYER = (function () {
    var m = [0];
    for (var n = 1; n < 8; n *= 2) {
      var out = new Array(4 * n * n);
      for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
        var v = m[y * n + x] * 4;
        out[y * 2 * n + x] = v;
        out[y * 2 * n + x + n] = v + 2;
        out[(y + n) * 2 * n + x] = v + 3;
        out[(y + n) * 2 * n + x + n] = v + 1;
      }
      m = out;
    }
    return m.map(function (v) { return (v + 0.5) / 64; });
  })();
  function dither(x, y) { return BAYER[((y & 7) << 3) | (x & 7)]; }

  function hex(s) { var n = parseInt(s.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function css(c) { return 'rgb(' + Math.round(c[0]) + ',' + Math.round(c[1]) + ',' + Math.round(c[2]) + ')'; }
  function mix(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function ramp(list) { return list.split(' ').map(hex); }
  function fogged(list, fog, t) { return list.map(function (c) { return mix(c, fog, t); }); }

  // stretch a few key colors into n even steps
  function expand(list, n) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var f = i / (n - 1) * (list.length - 1), k = Math.min(list.length - 2, Math.floor(f));
      out.push(mix(list[k], list[k + 1], f - k));
    }
    return out;
  }
  // pick a ramp step for a 0..1 light value, dithering softly between neighbors
  function tone(list, t, x, y, soft) {
    var f = clamp(t, 0, 0.9999) * (list.length - 1), k = Math.floor(f), s = soft === undefined ? 1 : soft;
    return list[f - k > 0.5 + (dither(x, y) - 0.5) * s ? k + 1 : k];
  }

  /* ---------- a small RGBA surface ---------- */

  function Layer(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint8ClampedArray(w * h * 4);
  }
  Layer.prototype.set = function (x, y, c) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    var i = (y * this.w + x) << 2, d = this.d;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  };
  Layer.prototype.blend = function (x, y, c, a) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    var i = (y * this.w + x) << 2, d = this.d;
    if (!d[i + 3]) return;
    d[i] += (c[0] - d[i]) * a; d[i + 1] += (c[1] - d[i + 1]) * a; d[i + 2] += (c[2] - d[i + 2]) * a;
  };
  Layer.prototype.rect = function (x, y, w, h, c) {
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) this.set(x + i, y + j, c);
  };
  Layer.prototype.line = function (x0, y0, x1, y1, c, t) {
    var n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
    for (var i = 0; i <= n; i++) {
      var x = Math.round(lerp(x0, x1, i / n)), y = Math.round(lerp(y0, y1, i / n));
      for (var k = 0; k < (t || 1); k++) this.set(x, y + k, c);
    }
  };
  // warm light falling on whatever is already drawn, in dithered rings
  Layer.prototype.glow = function (cx, cy, rx, ry, c, power) {
    for (var y = Math.floor(cy - ry); y <= cy + ry; y++) for (var x = Math.floor(cx - rx); x <= cx + rx; x++) {
      var dx = (x - cx) / rx, dy = (y - cy) / ry, d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) continue;
      var a = (1 - d) * (1 - d) * power * 16;
      this.blend(x, y, c, (Math.floor(a) + (a % 1 > dither(x, y) ? 1 : 0)) / 16);
    }
  };
  Layer.prototype.canvas = function () {
    var cv = document.createElement('canvas');
    cv.width = this.w;
    cv.height = this.h;
    cv.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0);
    return cv;
  };

  function sprite(L, rows, x, y, colors) {
    for (var r = 0; r < rows.length; r++) for (var c = 0; c < rows[r].length; c++) {
      var k = colors[rows[r].charAt(c)];
      if (k) L.set(x + c, y + r, k);
    }
  }

  /* ---------- palettes: every season gets its own day and night light ---------- */

  // ramps run shadow -> light
  var LOOK = {
    winter: {
      sky: '#8fa9c4 #a5bbd0 #bccddb #d3dbe1 #e9ddd8 #f5d9c8', sun: '#fff3e0', sunGlow: '#fbe3cf',
      cloud: '#a9b8ca #bfcad8 #d6dce4 #ebeaea #fbf4ee', haze: '#dcdde2',
      rock: '#5f6d82 #75829a #8d98ab #a7aebb #c3c3c8', snow: '#9fb4cf #b7c8dc #d2dde8 #ebeff3 #fdf8f2', snowline: 0.2,
      hillTree: '#4d6470 #5f7782 #79909a #9db0b8 #cbd6dc', hillGround: '#b3c3d2 #c6d3de #dbe3ea #eef1f4', clearing: 0.42,
      water: '#7d9ab4', deep: '#5d7c98', ripple: '#d9e5ee',
      ground: '#92a8c2 #aabdd2 #c4d2e0 #dae3eb #eef2f5 #fcfaf6', bank: '#7d8ea3',
      pine: '#1f3a40 #2b4b4d #3b5f5c #50766d #6b8f82', pineSnow: '#94aac6 #b5c6da #d6e0ea #f0f3f6 #fffdf8',
      leaf: null, wood: '#3b332f #51463f #6b5d52 #8a7a6b', blades: '#a89f86 #c2b89c #8c8470'
    },
    spring: {
      sky: '#93b4c4 #aac5cd #c3d4d1 #dcdfd2 #efe1d2 #f6d8cd', sun: '#fff4de', sunGlow: '#fbe4d0',
      cloud: '#b0b9c4 #c8cdd2 #dfdfdc #f2ebe4 #fdf7ef', haze: '#dcdfd8',
      rock: '#6b7480 #828a92 #9b9fa2 #b5b4b0 #cfc9c0', snow: '#a8b9cb #c3cfda #dde4e7 #f2f1ed #fdf8f0', snowline: 0.34,
      hillTree: '#54705a #67856a #80997a #9db18c #bcc9a3', hillGround: '#94ac7c #a7bc8b #bccb9d #cfd8b0', clearing: 0.44,
      water: '#86a9b4', deep: '#5f8794', ripple: '#e2ebe6',
      ground: '#56714a #6a8655 #809a62 #98ae72 #b0c186 #c8d29c', bank: '#7d7158',
      pine: '#26443a #335746 #456c54 #5c8464 #7a9c76', pineSnow: null,
      leaf: '#a65f78 #c47c92 #dc9cae #efbcc8 #fbdde0', wood: '#41342f #59473f #756053 #937d6c', blades: '#8ba566 #a5ba78 #6c8852'
    },
    summer: {
      sky: '#7fb0c6 #98c1cd #b4d1d1 #d1ddcf #e9e3c7 #f5e2b8', sun: '#fff7dc', sunGlow: '#fbecc4',
      cloud: '#a9bcc6 #c4d1d4 #dfe4df #f4efe2 #fffaf0', haze: '#d5ddd0',
      rock: '#66747c #7e8a8c #989f9b #b3b3a8 #cdc8b6', snow: '#aebfcb #c8d3d9 #e1e6e5 #f4f2ea #fdf9ee', snowline: 0.5,
      hillTree: '#43664d #54795a #6b8f67 #88a677 #a9bd8a', hillGround: '#85a366 #9ab375 #b2c387 #c8d09b', clearing: 0.4,
      water: '#78a7b0', deep: '#4b8290', ripple: '#e3eee3',
      ground: '#47693f #5b7f49 #729555 #8caa63 #a7bd75 #c3cf8b', bank: '#80714f',
      pine: '#1f4034 #2b533f #3b694c #52825a #70996a', pineSnow: null,
      leaf: '#2f5a37 #437043 #5c8a50 #7ba35f #a0bd76', wood: '#3f342b #57483a #72604d #908068', blades: '#85a558 #a3bb6b #648547'
    },
    fall: {
      sky: '#a3b1b9 #b8bfbd #cfcbbd #e3d2b6 #f0cfa3 #f3be8d', sun: '#fff0d2', sunGlow: '#fbd9ab',
      cloud: '#a8a7ac #c0b8b4 #dac9b9 #efdbc2 #fbecd4', haze: '#dfd0bc',
      rock: '#6f6a70 #878083 #a19793 #bbaea2 #d5c5b1', snow: '#b1b4c0 #cbcbce #e3dedb #f4ebe0 #fdf5e8', snowline: 0.36,
      hillTree: '#7a5a42 #96694a #b17f50 #c79a5c #d9b573', hillGround: '#b09462 #c2a670 #d2b983 #dfca98', clearing: 0.4,
      water: '#97a5a4', deep: '#6c7f82', ripple: '#f1e2c8',
      ground: '#75603c #8d7547 #a58b55 #bda167 #d1b67c #e2ca94', bank: '#7f6a4b',
      pine: '#2d4236 #3b5441 #4f694d #67805a #859868', pineSnow: null,
      leaf: '#8a3a26 #ad4e2c #cb6a34 #e08c45 #f0b263', wood: '#3f312a #574338 #715a49 #8f755f', blades: '#c0a060 #d4b674 #977b49'
    }
  };

  var NIGHT = {
    winter: { sky: '#080b14 #0b101c #101828 #172235 #203043 #2c4052', tint: [0.19, 0.225, 0.285], add: [2, 4, 8], haze: '#1b2836' },
    spring: { sky: '#0a0c16 #0f1220 #171a2d #22233a #322e45 #4a3d4e', tint: [0.22, 0.225, 0.275], add: [3, 3, 7], haze: '#2a2a3e' },
    summer: { sky: '#090d16 #0d1421 #141f2f #1e2c3d #2c3b47 #455048', tint: [0.2, 0.235, 0.275], add: [2, 4, 7], haze: '#22303a' },
    fall: { sky: '#0d0b11 #14111a #1f1924 #2e222b #452e2d #633f2e', tint: [0.25, 0.215, 0.235], add: [3, 2, 5], haze: '#33282d' }
  };

  var FROST_LEAF = ramp('#9db2cc #bccbdc #dbe4ec #f3f5f7');

  function look(season, night) {
    var src = LOOK[season], N = NIGHT[season], P = {};
    function dark(c) { return [c[0] * N.tint[0] + N.add[0], c[1] * N.tint[1] + N.add[1], c[2] * N.tint[2] + N.add[2]]; }
    Object.keys(src).forEach(function (k) {
      var v = src[k];
      if (typeof v !== 'string') { P[k] = v; return; }
      v = ramp(v);
      if (night) v = v.map(dark);
      P[k] = v.length === 1 ? v[0] : v;
    });
    P.sky = night ? ramp(N.sky) : ramp(src.sky);
    if (night) P.haze = hex(N.haze);
    if (night) P.cloud = expand([mix(P.sky[1], P.haze, 0.35), mix(P.haze, [190, 200, 225], 0.2)], 5);
    // moonlight catches the snowfields
    if (night) P.snow = P.snow.map(function (c, n) { return mix(c, [150, 168, 198], 0.06 + n * 0.06); });
    P.dark = function (c) { return night ? dark(c) : c; };
    return P;
  }

  /* ---------- sky ---------- */

  function paintSky(L, P, horizon, sun, night, r) {
    var w = L.w, h = L.h, steps = expand(P.sky, 22), glow = night ? mix(P.haze, [215, 220, 235], 0.45) : P.sunGlow;
    var reach = h * (night ? 0.24 : 0.42);
    for (var y = 0; y < h; y++) {
      var t = Math.pow(clamp(y / horizon, 0, 1), 1.15);
      for (var x = 0; x < w; x++) {
        // thin wind-pulled cloud, stretched wide and tilted a little
        var wisp = 0;
        if (y < horizon) {
          wisp = fbm(x * 0.011 + y * 0.012, y * 0.062 + 40, 4);
          wisp = sstep(0.55, 0.82, wisp) * (1 - t * 0.5);
        }
        var c = tone(steps, t, x, y);
        if (wisp > 0) {
          var lv = Math.floor(wisp * 5 + dither(x, y)) / 5;
          c = mix(c, night ? P.haze : P.cloud[4], lv * (night ? 0.4 : 0.55));
        }
        var dx = x - sun.x, dy = y - sun.y, d = Math.sqrt(dx * dx + dy * dy);
        if (d < reach) {
          var g = Math.pow(1 - d / reach, 2.2) * 8;
          c = mix(c, glow, (Math.floor(g + dither(x, y)) / 8) * (night ? 0.5 * sun.power : 0.9));
        }
        L.set(x, y, c);
      }
    }
    if (!night) {
      var R = sun.r;
      for (y = -R; y <= R; y++) for (x = -R; x <= R; x++) {
        var q = x * x + y * y;
        if (q <= R * R + R * 0.7) L.set(sun.x + x, sun.y + y, q > (R - 1.6) * (R - 1.6) ? mix(P.sun, P.sunGlow, 0.45) : P.sun);
      }
      return [];
    }

    // the milky way: a dusty diagonal band, then stars of a few sizes and colors
    for (y = 0; y < horizon; y++) for (x = 0; x < w; x++) {
      var band = (x - w * 0.5) * 0.5 + (y - horizon * 0.3), wide = h * 0.2;
      var m = 1 - Math.abs(band + (noise(x * 0.02, y * 0.02) - 0.5) * 50) / wide;
      if (m <= 0) continue;
      m *= sstep(0.3, 0.75, fbm(x * 0.03, y * 0.035 + 9, 4)) * (1 - y / horizon);
      L.blend(x, y, [150, 160, 200], Math.floor(m * 6 + dither(x, y)) / 6 * 0.3);
      if (hash(x * 3 + 7, y * 5 + 1) < m * 0.045) L.blend(x, y, [225, 228, 245], 0.55);
    }
    var tints = ramp('#ffffff #dfe8ff #fff0d8 #ffdcc4 #cfdcff'), list = [];
    for (var i = Math.round(w * h / 300); i > 0; i--) {
      var s = { x: Math.floor(r() * w), y: Math.floor(Math.pow(r(), 1.3) * horizon * 0.95), c: tints[Math.floor(r() * 5)], b: r() };
      if (Math.pow(s.x - sun.x, 2) + Math.pow(s.y - sun.y, 2) < Math.pow(sun.r + 5, 2)) continue;
      var near = 1 - s.y / horizon * 0.6;
      L.blend(s.x, s.y, s.c, (0.25 + s.b * s.b * 0.75) * near);
      if (s.b > 0.96) {
        L.blend(s.x - 1, s.y, s.c, 0.35); L.blend(s.x + 1, s.y, s.c, 0.35);
        L.blend(s.x, s.y - 1, s.c, 0.35); L.blend(s.x, s.y + 1, s.c, 0.35);
      }
      if (s.b > 0.6) list.push(s);
    }
    return list;
  }

  // the real moon: tonight's phase, soft terminator, and the big dark seas
  function paintMoon(L, m, phase) {
    var R = m.r, k = Math.cos(2 * Math.PI * phase), wax = phase < 0.5;
    var face = expand(ramp('#8f93a3 #c4c4c8 #e9e4d8 #fffaec'), 7);
    var seas = [[-0.35, -0.3, 0.36], [0.2, -0.38, 0.26], [0.42, -0.05, 0.22], [-0.42, 0.18, 0.3], [0.05, 0.12, 0.2]];
    for (var y = -R; y <= R; y++) for (var x = -R; x <= R; x++) {
      if (x * x + y * y > R * R + R * 0.5) continue;
      var nx = x / (R + 0.4), ny = y / (R + 0.4), half = Math.sqrt(Math.max(0, 1 - ny * ny));
      var edge = wax ? nx - half * k : -half * k - nx;
      var lit = sstep(-0.06, 0.2, edge), v = 0.95 - 0.12 * (nx * nx + ny * ny);
      seas.forEach(function (s) {
        var d = Math.sqrt(Math.pow(nx - s[0], 2) + Math.pow(ny - s[1], 2)) / s[2];
        if (d < 1.1) v -= 0.34 * (1 - d * 0.75);
      });
      v += (hash(x + 60, y + 60) - 0.5) * 0.1;
      if (Math.abs(nx - 0.12) + Math.abs(ny - 0.68) < 0.13) v = 1;
      var c = tone(face, v, x + 32, y + 32);
      L.blend(m.x + x, m.y + y, c, 0.07 + 0.93 * Math.floor(lit * 5 + dither(x + 32, y + 32)) / 5);
    }
  }

  // clouds are clumps of lit spheres with torn edges, so they have real volume
  function paintCloud(r, P, w, h) {
    var L = new Layer(w, h), blobs = [], n = Math.round(w / 6), base = h - 3;
    for (var i = 0; i < n; i++) {
      var u = (i + 0.5) / n, hump = Math.sin(u * Math.PI);
      var R = h * (0.13 + 0.25 * hump * (0.55 + r() * 0.6));
      blobs.push([w * (0.1 + 0.8 * u) + (r() - 0.5) * 6, base - R * 0.55 - r() * hump * h * 0.38, R]);
    }
    var ox = Math.floor(r() * 200);
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var best = -1, nx = 0, ny = 0;
      var ex = x + (noise(x * 0.3 + ox, y * 0.3) - 0.5) * 5, ey = y + (noise(x * 0.3, y * 0.3 + ox) - 0.5) * 4;
      for (i = 0; i < blobs.length; i++) {
        var b = blobs[i], dx = (ex - b[0]) / b[2], dy = (ey - b[1]) / b[2], z = 1 - dx * dx - dy * dy;
        if (z > 0 && Math.sqrt(z) * b[2] > best) { best = Math.sqrt(z) * b[2]; nx = dx; ny = dy; }
      }
      if (best < 0 || y > base + noise(x * 0.2, 3) * 2) continue;
      var light = 0.5 - nx * 0.3 - ny * 0.42 - (y / h - 0.5) * 0.55 + (noise(x * 0.35 + ox, y * 0.4) - 0.5) * 0.25;
      L.set(x, y, tone(P.cloud, light, x, y, 0.7));
    }
    return L.canvas();
  }

  /* ---------- mountains: a heightfield, marched front to back and lit by the sun ---------- */

  function paintMountains(L, P, horizon, peaks, cx) {
    var w = L.w, h = L.h, N = 150, step = 1.5 / N, unit = h * 0.42;
    var rock = expand(P.rock, 9), snow = expand(P.snow, 9);
    function height(x, z, sx) {
      var lift = 0.32;
      for (var i = 0; i < peaks.length; i++) {
        var p = peaks[i], d = (sx - p[0]) / p[1];
        lift += p[2] * Math.exp(-d * d);
      }
      var rise = sstep(1, 1.75, z) * (1 - sstep(2.05, 2.7, z) * 0.7);
      return (ridged(x * 0.0105 + 5.2 + noise(x * 0.03, z * 3) * 0.16, z * 1.7, 6) * 0.86 + noise(x * 0.012, z) * 0.12) * lift * rise;
    }
    for (var sx = 0; sx < w; sx++) {
      var low = horizon + 4, wx = sx - cx;
      for (var i = 0; i < N && low > 0; i++) {
        var z = 1 + i * step, X = wx * (0.62 + z * 0.22), H = height(X, z, sx);
        var top = Math.round(horizon - H * unit / (0.55 + z * 0.25));
        if (top >= low) continue;
        var gx = height(X + 1.6, z, sx) - H, gz = height(X, z + 0.018, sx) - H;
        // sun from the upper left; slopes facing right fall into blue shadow
        var tilt = gx * 15 + gz * 6 - 0.12, light = 0.5 + 0.56 * tilt / (0.45 + Math.abs(tilt)), steep = Math.abs(gx) * 9 + Math.abs(gz) * 5;
        for (var y = low - 1; y >= top; y--) {
          var alt = (horizon - y) / unit, grain = noise(sx * 0.16, y * 0.22);
          var white = alt > P.snowline + (grain - 0.5) * 0.3 + (steep - 0.25) * 0.5;
          var c = white ? tone(snow, light + 0.06, sx, y, 0.6) : tone(rock, light - 0.04 + (grain - 0.5) * 0.3, sx, y, 0.6);
          var f = clamp(0.16 + (z - 1) * 0.16 + Math.pow(1 - clamp(alt / 0.5, 0, 1), 2) * 0.7, 0, 0.92);
          L.set(sx, y, mix(c, P.haze, Math.floor(f * 12 + dither(sx, y)) / 12));
        }
        low = top;
      }
    }
  }

  /* ---------- forested hills with mist settling between them ---------- */

  function tinyPine(L, x, base, h, cols, cap) {
    for (var i = 0; i < h; i++) {
      var hw = Math.floor(i * 0.42 + (i % 3 === 2 ? 0.6 : 0));
      for (var dx = -hw; dx <= hw; dx++) {
        var k = dx < 0 ? 3 : dx === 0 ? 2 : 1;
        if (i % 3 === 0 && i > 1) k = Math.max(0, k - 1);
        if (cap && ((dx <= 0 && i % 3 === 1) || i === 0 || (dx < 0 && dx === -hw))) k = 4;
        L.set(x + dx, base - h + i, cols[k]);
      }
    }
  }
  function tinyRound(L, x, base, rad, cols) {
    L.set(x, base - 1, cols[0]);
    for (var y = -rad; y <= rad; y++) for (var dx = -rad; dx <= rad; dx++) {
      if (dx * dx + y * y > rad * rad + 0.8) continue;
      L.set(x + dx, base - 1 - rad + y, cols[clamp(2 - Math.round((dx + y) / rad * 1.1 + hash(x + dx, base + y) - 0.5), 0, 4)]);
    }
  }

  function paintHills(L, P, water, season, night, r) {
    var w = L.w, h = L.h, k = h / 287;
    var layers = [
      { y: water - 30 * k, amp: 26 * k, f: 0.014, fog: 0.62, size: 5, seed: 11 },
      { y: water - 17 * k, amp: 20 * k, f: 0.018, fog: 0.4, size: 7, seed: 57 },
      { y: water - 5 * k, amp: 14 * k, f: 0.022, fog: 0.17, size: 10, seed: 93 }
    ];
    var bright = { fall: ramp('#8c3f2b #ad5230 #cc7239 #e39a52 #f3c077'), spring: ramp('#b07488 #c98ea0 #dfabb8 #efc8cf #fae0e2') }[season];
    layers.forEach(function (l, n) {
      var trees = fogged(P.hillTree, P.haze, l.fog), land = fogged(P.hillGround, P.haze, l.fog), pop = bright && fogged(bright.map(P.dark), P.haze, l.fog);
      var tops = [], x, y;
      for (x = 0; x < w; x++) tops[x] = Math.round(l.y - (fbm(x * l.f + l.seed, l.seed, 4) - 0.35) * l.amp * 2);
      for (x = 0; x < w; x++) {
        var slope = tops[Math.min(w - 1, x + 3)] - tops[Math.max(0, x - 3)];
        for (y = tops[x]; y < water + 2; y++) {
          var lit = 0.62 - slope * 0.07 - (y - tops[x]) * 0.012 + (noise(x * 0.09, y * 0.2 + l.seed) - 0.5) * 0.5;
          L.set(x, y, tone(land, lit, x, y, 0.7));
        }
      }
      // trees row by row, back to front, leaving open clearings
      var gap = 2.5 + n * 1.5;
      for (var row = 0; row < 60 * k; row += gap) {
        for (x = Math.floor(r() * 3) - 2; x < w + 2; x += 2 + n + Math.floor(r() * (3 + n * 2))) {
          var ix = clamp(x, 0, w - 1), by = tops[ix] + row;
          if (by > water + 1) continue;
          if (noise(x * 0.035 + l.seed, by * 0.09) < P.clearing + (row < gap * 2 ? -0.08 : 0)) continue;
          var size = l.size + Math.floor(r() * (2 + n * 1.5));
          if (pop && r() < 0.36) tinyRound(L, x, by, 1 + (n > 1 ? 1 : 0) + (r() < 0.3 ? 1 : 0), pop);
          else tinyPine(L, x, by, size, trees, season === 'winter');
        }
      }
      // mist pooled at the foot of each ridge
      for (y = Math.floor(l.y - 12 * k); y < water + 2; y++) for (x = 0; x < w; x++) {
        var m = sstep(l.y - 10 * k, water, y) * (0.3 + noise(x * 0.02 + l.seed, y * 0.05) * 0.7) * (0.85 - n * 0.27);
        if (m > 0) L.blend(x, y, P.haze, Math.floor(m * 7 + dither(x, y)) / 7 * 0.8);
      }
    });

    // a few houses across the water, with lamps lit after dark
    var homes = [];
    [0.1, 0.17, 0.245, 0.62, 0.745, 0.79].forEach(function (u, i) {
      var x = Math.round(u * w), y = water - 1 - (i % 3), wall = mix(P.dark(hex(['#b88e6c', '#c9b79a', '#a8705c'][i % 3])), P.haze, 0.2);
      var roof = mix(season === 'winter' ? P.snow[3] : P.dark(hex('#6e4d44')), P.haze, 0.15), side = mix(wall, [0, 0, 0], 0.22), under = mix(P.dark(hex('#4c3a38')), P.haze, 0.1);
      L.rect(x, y - 4, 4, 5, wall);
      L.rect(x + 4, y - 4, 5, 5, side);
      L.rect(x + 1, y - 5, 2, 1, wall);
      for (var j = 0; j < 4; j++) { L.rect(x + 2 + j, y - 8 + j, 6, 1, roof); L.set(x + 1 - j, y - 7 + j, roof); L.set(x + 2 + j, y - 7 + j, under); }
      L.rect(x + 5, y - 4, 5, 1, under);
      L.rect(x + 6, y - 10, 1, 2, under);
      var lamp = night ? hex('#ffc873') : mix(wall, [60, 50, 45], 0.6);
      L.rect(x + 1, y - 2, 1, 2, lamp);
      L.set(x + 6, y - 2, lamp);
      if (night) { L.glow(x + 3, y - 1, 9, 6, hex('#e89a4a'), 0.5); L.rect(x + 1, y - 2, 1, 2, lamp); L.set(x + 6, y - 2, lamp); }
      homes.push(x + 3);
    });
    return homes;
  }

  /* ---------- trees up close ---------- */

  // boughs are drawn from the ground up so each tier hangs over the one below it
  function bigPine(L, x, base, H, R, P, seed) {
    var r = random(seed), cols = expand(P.pine, 8), snow = P.pineSnow && expand(P.pineSnow, 7), tiers = Math.max(5, Math.round(H / 7.5));
    var th = Math.max(3, Math.round(H * 0.07)), tw = Math.max(1, Math.round(H / 34));
    for (var y = 0; y < th + 4; y++) for (var i = -tw; i <= tw; i++) L.set(x + i, base - y, P.wood[i < 0 ? 2 : i === 0 ? 1 : 0]);
    var top = base - H, span = H - th;
    for (var n = tiers - 1; n >= 0; n--) {
      var t = (n + 0.6) / tiers, ty = top + span * Math.pow(n / tiers, 0.93), hgt = span / tiers * 2;
      var left = R * Math.pow(t, 0.85) * (0.82 + r() * 0.3), right = R * Math.pow(t, 0.85) * (0.82 + r() * 0.3), s = Math.floor(r() * 200);
      for (var dx = -Math.round(left); dx <= Math.round(right); dx++) {
        var side = dx < 0 ? left : right, u = Math.abs(dx) / Math.max(1, side);
        var jag = hash((dx + 100) >> 1, s) * hgt * 0.3, y0 = ty + u * hgt * 0.62, y1 = ty + hgt * (0.94 - u * 0.06) - jag + (u > 0.75 ? 1.5 : 0);
        for (y = Math.floor(y0); y <= y1; y++) {
          var v = (y - y0) / Math.max(1, y1 - y0), needle = hash(x + dx, y + s) - 0.5;
          var light = 0.78 - v * 0.62 - dx / (R + 1) * 0.3 + needle * 0.34;
          var c = cols[clamp(Math.round(light * 7), 0, 7)];
          if (snow && v < 0.5 + (hash((dx + 90) >> 1, s + 9) - 0.5) * 0.55) c = snow[clamp(Math.round((0.86 - v * 0.7 - dx / (R + 1) * 0.42) * 6), 0, 6)];
          L.set(x + dx, y, c);
        }
      }
    }
    L.set(x, top - 1, snow ? snow[6] : cols[6]);
    L.set(x, top, snow ? snow[5] : cols[5]);
  }

  // a branching tree: grown limb by limb, then dressed in leaf clusters lit from the upper left
  function bigTree(L, x, base, H, P, seed, frost) {
    var r = random(seed), tips = [], wood = P.wood;
    function limb(bx, by, ang, len, thick, depth) {
      var n = Math.ceil(len), a = ang;
      for (var i = 0; i < n; i++) {
        a += (r() - 0.5) * 0.16;
        bx += Math.cos(a);
        by += Math.sin(a);
        var tk = Math.max(1, Math.round(thick * (1 - i / n * 0.35)));
        for (var j = 0; j < tk; j++) {
          var u = tk === 1 ? 0.5 : j / (tk - 1);
          L.set(bx - tk / 2 + j, by, wood[clamp(Math.round(2.9 - u * 2.9 + (hash(Math.floor(bx) + j, Math.floor(by) >> 1) - 0.5) * 1.6), 0, 3)]);
        }
        if (frost && depth < 5 && Math.abs(Math.cos(a)) > 0.35 && hash(i, n) > 0.2) L.set(bx, by - tk / 2 - 0.6, FROSTED[2 + (i & 1)]);
      }
      if (depth <= 2) tips.push([bx, by, depth]);
      if (!depth) return;
      var kids = depth > 2 ? 3 : 2 + (r() < 0.5 ? 1 : 0);
      for (i = 0; i < kids; i++) {
        var spread = (i / (kids - 1) - 0.5) * 1.55 + (r() - 0.5) * 0.4;
        limb(bx, by, a + spread, len * (0.66 + r() * 0.18), thick * 0.62, depth - 1);
      }
    }
    var FROSTED = FROST_LEAF.map(P.dark), tw = Math.max(3, H / 17);
    for (var i = 0; i < 5; i++) L.rect(x - tw / 2 - (5 - i) * 0.7, base - i, tw + (5 - i) * 1.4, 1, wood[i > 2 ? 1 : 0]);
    limb(x, base, -Math.PI / 2 + 0.06, H * (P.leaf ? 0.3 : 0.27), tw, P.leaf ? 4 : 5);
    if (!P.leaf) return;

    var leaves = expand(P.leaf, 8), minY = Infinity, maxY = -Infinity, minX = Infinity, maxX = -Infinity;
    tips.forEach(function (t) { minY = Math.min(minY, t[1]); maxY = Math.max(maxY, t[1]); minX = Math.min(minX, t[0]); maxX = Math.max(maxX, t[0]); });
    tips.sort(function (a, b) { return b[1] - a[1] + (b[0] - a[0]) * 0.3; });
    tips.forEach(function (t, n) {
      var R = H * (0.055 + r() * 0.045) + 2, crown = 0.2 - (t[1] - minY) / (maxY - minY + 1) * 0.3 - (t[0] - minX) / (maxX - minX + 1) * 0.16;
      for (var dy = -Math.ceil(R); dy <= R; dy++) for (var dx = -Math.ceil(R * 1.25); dx <= R * 1.25; dx++) {
        var nx = dx / (R * 1.25), ny = dy / R, d = nx * nx + ny * ny, px = Math.floor(t[0]) + dx, py = Math.floor(t[1]) + dy;
        var clump = hash((px >> 1) + n * 3, py >> 1), leaf = hash(px + n, py);
        if (d > 0.62 + clump * 0.5 || (d > 0.55 && leaf < 0.25)) continue;
        L.set(px, py, leaves[clamp(Math.round((0.48 - nx * 0.26 - ny * 0.36 + crown + (clump - 0.5) * 0.34 + (leaf - 0.5) * 0.16) * 7), 0, 7)]);
      }
    });
  }

  function shrub(L, x, base, R, cols, seed, snow) {
    for (var dy = -R; dy <= 1; dy++) for (var dx = -Math.round(R * 1.5); dx <= R * 1.5; dx++) {
      var nx = dx / (R * 1.5), ny = dy / R, c = hash((x + dx) >> 1, ((base + dy) >> 1) + seed);
      if (nx * nx + ny * ny > 0.7 + c * 0.45) continue;
      var l = 0.45 - nx * 0.25 - ny * 0.4 - 0.2 + (c - 0.5) * 0.5;
      L.set(x + dx, base + dy, snow && -ny > 0.42 + Math.abs(nx) * 0.2 + (c - 0.5) * 0.4 ? snow[clamp(Math.round((0.8 - nx * 0.4) * (snow.length - 1)), 0, snow.length - 1)] : cols[clamp(Math.round(l * (cols.length - 1)), 0, cols.length - 1)]);
    }
  }

  /* ---------- the cabin: log walls, a gable end in the sun, and one long roof ---------- */

  function paintCabin(L, P, x, base, night, winter) {
    var D = P.dark, i, y, dx;
    var log = ramp('#5a3b2b #7a5138 #9a6b49 #b9875d').map(D), logDark = ramp('#452e24 #5d3f2f #75513b #8b644a').map(D);
    var roof = ramp('#4a3634 #604643 #785a53 #917067').map(D), trim = D(hex('#dcc6a2')), stone = ramp('#6d665f #89817a #a69d93 #bdb4a8').map(D);
    var snow = P.pineSnow ? expand(P.pineSnow, 6) : null;
    var GW = 20, SW = 33, WH = 15, GH = 14, side = x + GW, eave = base - WH;
    var winA = hex(night ? '#ffd58a' : '#f3dcae'), winB = hex(night ? '#f7ab55' : '#c9b48e'), frame = D(hex('#3f2b22'));

    // chimney behind the roof
    for (y = 0; y < 17; y++) for (dx = 0; dx < 7; dx++) {
      var brick = (Math.floor(y / 3) + (dx + (Math.floor(y / 3) & 1) * 2 >> 2)) % 3;
      L.set(side + 14 + dx, eave - GH - 7 + y, y % 3 === 2 ? stone[0] : stone[clamp((dx < 3 ? 2 : 1) + (brick === 0 ? 1 : 0), 0, 3)]);
    }
    L.rect(side + 13, eave - GH - 8, 9, 2, stone[2]);
    if (snow) { L.rect(side + 13, eave - GH - 10, 9, 2, snow[4]); L.rect(side + 13, eave - GH - 10, 4, 1, snow[5]); }

    // long wall in half shade, logs two shades thick with round ends at the corner
    for (y = 0; y < WH; y++) for (dx = 0; dx < SW; dx++) {
      var band = y % 3, g = hash((side + dx) >> 2, base - y) < 0.2 ? 1 : 0;
      L.set(side + dx, base - y, logDark[band === 2 ? 3 - g : band === 1 ? 2 - g : 0]);
    }
    L.rect(side, eave + 1, SW, 2, logDark[0]);
    // gable end
    for (y = 0; y < WH + GH; y++) {
      var half = y < WH ? GW / 2 : GW / 2 * (1 - (y - WH) / GH);
      for (dx = Math.ceil(GW / 2 - half); dx < GW / 2 + half; dx++) {
        band = y % 3; g = hash((x + dx) >> 2, base - y) < 0.2 ? 1 : 0;
        L.set(x + dx, base - y, log[band === 2 ? 3 - g : band === 1 ? 2 - g : 0]);
      }
    }
    for (y = 1; y < WH; y += 3) { L.rect(side - 1, base - y - 1, 2, 2, log[3]); L.set(side, base - y, log[1]); L.rect(x - 1, base - y - 1, 1, 2, log[2]); }

    // the roof plane, shingled, running back from the gable
    var apexX = x + GW / 2, len = SW + 3;
    for (i = 0; i <= GH + 3; i++) {
      var sx = apexX + i * (GW / 2) / GH, ry = eave - GH + i;
      for (dx = 0; dx < len; dx++) {
        var px = Math.round(sx + dx), row = Math.floor(i / 2), c = roof[(i % 2 ? 1 : 2) + (hash(((px + row * 2) >> 2) + 40, row) > 0.62 ? 1 : 0)];
        if ((px + row * 2) % 4 === 0 && i % 2) c = roof[0];
        if (snow) {
          var lump = noise(px * 0.22, 7) * 2.4;
          if (i < GH + 2 + lump * 0.4) c = snow[clamp(Math.round((0.72 - i / GH * 0.32 + (noise(px * 0.13, i * 0.3) - 0.5) * 0.5) * 5), 0, 5)];
        }
        L.set(px, ry, c);
      }
    }
    if (snow) for (dx = 0; dx < len; dx++) {
      px = Math.round(apexX + dx);
      L.set(px, eave - GH - 1, snow[5]);
      if (hash(px, 77) > 0.4) L.set(px, eave - GH - 2, snow[4]);
      px = Math.round(apexX + (GH + 3) * (GW / 2) / GH + dx);
      var ice = Math.floor(hash(px, 31) * 4);
      for (y = 0; y < ice && px % 2; y++) L.set(px, eave + 4 + y, mix(snow[4], P.sky[2], y * 0.25));
    }
    // both edges of the gable
    for (i = -1; i <= GH + 3; i++) {
      var ox = i * (GW / 2) / GH, ey = eave - GH + i;
      L.rect(Math.round(apexX - ox) - 1, ey, 2, 2, snow ? snow[5] : roof[3]);
      L.rect(Math.round(apexX + ox) - 1, ey, 2, 2, snow ? snow[3] : roof[2]);
      L.set(Math.round(apexX - ox), ey + 2, trim);
      L.set(Math.round(apexX + ox) - 1, ey + 2, mix(trim, [0, 0, 0], 0.25));
    }

    function pane(wx, wy, ww, wh) {
      L.rect(wx - 1, wy - 1, ww + 2, wh + 2, frame);
      for (var j = 0; j < wh; j++) for (var k = 0; k < ww; k++) L.set(wx + k, wy + j, (k + j) * 2 < ww + wh - 2 ? winA : winB);
      L.rect(wx + (ww >> 1), wy, 1, wh, frame);
      L.rect(wx, wy + (wh >> 1), ww, 1, frame);
      L.rect(wx - 1, wy + wh + 1, ww + 2, 1, snow ? snow[5] : trim);
    }
    pane(x + 7, base - 10, 5, 6);
    pane(x + 8, eave - 7, 3, 4);
    pane(side + 4, base - 10, 5, 5);
    pane(side + 23, base - 10, 5, 5);
    // door with a step and a wreath
    L.rect(side + 12, base - 11, 8, 12, frame);
    for (y = 0; y < 10; y++) for (dx = 0; dx < 6; dx++) L.set(side + 13 + dx, base - y, D(hex(dx % 2 ? '#8a4a38' : '#a05a42')));
    L.set(side + 17, base - 4, hex('#e8c070'));
    L.rect(side + 11, base + 1, 10, 1, stone[3]);
    L.rect(side + 10, base + 2, 12, 1, stone[1]);
    // porch lamp
    L.rect(side + 21, base - 9, 1, 2, night ? hex('#ffe2a0') : D(hex('#e6cf9a')));
    L.set(side + 21, base - 10, frame);

    return {
      door: side + 16, right: side + SW, chimney: [side + 17, eave - GH - 11],
      windows: [[x + 9, base - 7], [side + 6, base - 8], [side + 25, base - 8], [side + 21, base - 8]],
      // where a string of holiday lights would hang
      eaves: (function () {
        var out = [];
        for (var a = 0; a <= GH + 2; a += 3) out.push([Math.round(apexX - a * (GW / 2) / GH), eave - GH + a + 2]);
        out.reverse();
        for (a = 3; a <= GH + 2; a += 3) out.push([Math.round(apexX + a * (GW / 2) / GH) - 1, eave - GH + a + 2]);
        for (a = 3; a < SW; a += 3) out.push([side + a, eave + 4 + (a % 2)]);
        return out;
      })()
    };
  }

  /* ---------- little things ---------- */

  var SNOWMAN = [
    '....KKKK...', '....KKKK...', '....RRRR...', '..KKKKKKKK.', '...wwwwws..', '...wewwes..', '...wwnnws..', '...wwwwss..',
    '..RRRRRRR..', '..wwwwRws..', 'b.wwwwRwss.', '.bwwewwwssb', '..wwwwwwsb.', '.wwwwewwwss', '.wwwwwwwwss', '.wwwwwwwsss', '..wwwwwsss.'
  ];
  var PUMPKIN = ['....g...', '...gg...', '.oOOoOo.', 'oOeOoeOd', 'oOOeeOod', 'oOeeeeod', '.oOoOod.'];
  var BOAT = [
    'a..................a', 'baaaaaaaaaaaaaaaaaab', '.bccccccccccccccccb.', '.bbccccccccccccccbb.', '..dbbbbbbbbbbbbbbd..', '...dddddddddddddd...'
  ];
  var DUCK = ['..gg...', '..ggy..', '..w....', 'bbbbbb.', '.bbbbb.'];
  var BIRD = [['x...x', '.x.x.', '..x..'], ['.....', 'xx.xx', '..x..']];
  var BAT = [['x.....x', 'xx.x.xx', '.xxxxx.', '..x.x..'], ['...x...', '.xxxxx.', 'xx.x.xx', 'x.....x']];
  var HEART = ['.x.x.', 'xxxxx', '.xxx.', '..x..'];
  var BULBS = ['#ff5a4a', '#ffd166', '#6fe08a', '#6cb8ff', '#ff9ad0'];

  /* ---------- the whole scene ---------- */

  window.PixelWorld = function (w, h, o) {
    var night = o.night, cal = o.cal, season = cal.season, still = o.still, winter = season === 'winter';
    var P = look(season, night), D = P.dark, r = random(4417), k = clamp(h / 287, 0.5, 1.5), x, y, i;
    var m = Math.max(24, o.margin), cx = w >> 1, water = Math.round(h * 0.7);

    /* sky */
    var sky = new Layer(w, h), phase = o.phase || 0, full = (1 - Math.cos(2 * Math.PI * phase)) / 2;
    var sun = { x: Math.round(clamp(m * 0.5, 16, w * 0.3)), y: Math.round(h * 0.17), r: Math.round((night ? 12 : 10) * clamp(k, 0.7, 1.2)), power: full };
    var stars = paintSky(sky, P, water, sun, night, r);
    if (night) paintMoon(sky, sun, phase);

    /* land */
    var land = new Layer(w, h);
    var farPeaks = [[m * 0.95, w * 0.1 + 26, 0.62], [w - m * 0.62, w * 0.11 + 30, 0.95], [w * 0.5, w * 0.16, 0.42]];
    paintMountains(land, P, water, farPeaks, cx);
    var homes = paintHills(land, P, water, season, night, r);
    // shoreline
    for (x = 0; x < w; x++) {
      var sh = 1 + Math.floor(noise(x * 0.09, 2) * 2.4);
      for (y = 0; y < sh; y++) land.set(x, water + 1 - y, y === sh - 1 ? P.ground[winter ? 4 : 3] : P.bank);
    }

    /* the lake: everything above the waterline, flipped, cooled down, and rippled each frame */
    var depth = h - water, mirror = new Layer(w, depth);
    for (y = 0; y < depth; y++) {
      var srcY = clamp(water - 1 - Math.round(y * 1.12), 0, h - 1), near = y / depth;
      for (x = 0; x < w; x++) {
        var si = (srcY * w + x) << 2, from = land.d[si + 3] ? land.d : sky.d;
        var c = mix([from[si], from[si + 1], from[si + 2]], mix(P.water, P.deep, near), 0.2 + near * 0.5);
        var chop = noise(x * (0.09 - near * 0.05), y * 0.9 + 3);
        if (chop > 0.66 + (1 - near) * 0.06) c = mix(c, P.ripple, 0.28 - near * 0.1);
        else if (chop < 0.3) c = mix(c, P.deep, 0.3);
        mirror.set(x, y, c);
      }
    }
    var lamp = hex('#ffb85c');
    if (night) homes.forEach(function (hx) {
      for (y = 1; y < 24 * k; y++) if (noise(hx, y * 0.8) > 0.32) for (var q = -1; q <= 1; q++) mirror.blend(hx + q, y, lamp, (q ? 0.22 : 0.6) * (1 - y / (24 * k)));
    });

    /* the near shore */
    var fore = new Layer(w, h), shore = [];
    var cabinW = 53, cabinX = Math.round(w - cabinW - 9 - Math.max(0, m - 105) * 0.4), cabinMid = cabinX + 26;
    if (m < 60) cabinX = Math.round(w - cabinW * 0.72);
    var bankR = Math.round(h * 0.865);
    for (x = 0; x < w; x++) {
      var ys = h * 0.925 + Math.sin(x * 0.03 + 1) * 2.5 + (noise(x * 0.07, 5) - 0.5) * 5;
      ys = lerp(ys, h * 0.885 + (noise(x * 0.06, 8) - 0.5) * 3, sstep(m * 0.62, 0, x));
      ys = lerp(ys, bankR + (noise(x * 0.08, 6) - 0.5) * 2, sstep(cabinX - 62, cabinX - 8, x));
      shore[x] = Math.round(ys);
    }
    var ground = expand(P.ground, 12);
    for (x = 0; x < w; x++) {
      var slope = shore[Math.min(w - 1, x + 4)] - shore[Math.max(0, x - 4)];
      for (y = shore[x]; y < h; y++) {
        var dn = y - shore[x], drift = fbm(x * 0.024 + y * 0.01, y * 0.085, 3), g = hash(x, y);
        var lit = winter ? 0.76 + (drift - 0.5) * 1.15 - dn / h * 0.7 - slope * 0.025 : 0.7 + (drift - 0.5) * 0.8 - dn / h * 1.5 - slope * 0.03 + (hash(x, y >> 1) - 0.5) * 0.24;
        var col = tone(ground, lit, x, y, winter ? 0.8 : 0.5);
        if (dn === 0) col = ground[winter ? 11 : 9];
        if (winter && g > 0.993) col = ground[11];
        fore.set(x, y, col);
      }
      // a wet edge where the bank meets the lake
      fore.set(x, shore[x] - 1, winter ? P.ground[3] : P.bank);
      if (noise(x * 0.3, 1) > 0.5) fore.set(x, shore[x] - 2, winter ? P.ground[4] : mix(P.bank, P.ripple, 0.3));
    }
    function floor(gx) { return shore[clamp(Math.round(gx), 0, w - 1)]; }

    // long soft shadow falling away from the light
    function shadow(sx, sy, len, wide) {
      for (var j = 0; j < 7; j++) for (var q = 0; q < len; q++) {
        var bx = sx + q + j * 1.6, by = sy + j - 1 + q * 0.09, a = (1 - q / len) * (1 - Math.abs(j - 3) / (wide || 4));
        if (by >= floor(bx) && a > dither(Math.floor(bx), Math.floor(by)) * 0.7) fore.blend(bx, by, P.ground[0], night ? 0.45 : 0.5);
      }
    }

    // the path from the cabin door
    var cabinBase = bankR + 4, doorX = cabinX + 36, pathAt = [];
    for (y = cabinBase + 2; y < h; y++) {
      var pt = (y - cabinBase) / (h - cabinBase), pc = doorX - pt * pt * 34 + Math.sin(pt * 4) * 3, pw = 2.6 + pt * 6;
      pathAt[y] = [pc, pw];
      for (x = Math.floor(pc - pw - 1); x <= pc + pw + 1; x++) {
        var off = Math.abs(x + 0.5 - pc) / pw + (hash(x, y) - 0.5) * 0.25;
        if (off > 1.05) continue;
        var dirt = winter ? P.ground : ramp('#8c755a #a58c6d #bba381 #cfb996').map(D);
        fore.set(x, y, off > 0.82 ? dirt[winter ? 1 : 0] : hash((x >> 1) + 5, y) > 0.8 ? dirt[3] : dirt[winter ? 2 + (hash(x, y + 9) > 0.7 ? -1 : 0) : 1 + (hash(x, y) > 0.5 ? 1 : 0)]);
      }
    }
    function onPath(px, py) { var a = pathAt[Math.round(py)]; return a && Math.abs(px - a[0]) < a[1] + 2; }

    // pines behind the cabin
    var pines = [[w - 9, 104, 21, 31], [cabinX + 57, 76, 16, 32], [cabinX - 10, 66, 15, 33], [cabinX + 14, 84, 17, 34]];
    if (m > 125) pines.push([cabinX - 34, 50, 12, 35], [cabinX + 84, 92, 19, 36]);
    pines.sort(function (a, b) { return b[1] - a[1]; }).forEach(function (t) {
      bigPine(fore, Math.round(t[0]), bankR + 3, Math.round(t[1] * k), Math.round(t[2] * k), P, t[3]);
    });

    shadow(cabinX + 40, cabinBase, 46, 5);
    var cabin = paintCabin(fore, P, cabinX, cabinBase, night, winter);

    // firewood stacked against the right wall
    var bark = ramp('#5a4334 #7d6049 #c9a477 #e0c294').map(D);
    for (i = 0; i < 12; i++) {
      var fx = cabin.right + 1 + (i % 4) * 3 + (Math.floor(i / 4) & 1), fy = cabinBase - Math.floor(i / 4) * 3;
      fore.rect(fx, fy - 2, 3, 3, bark[1]);
      fore.set(fx + 1, fy - 1, bark[3]); fore.set(fx, fy - 1, bark[2]); fore.set(fx + 1, fy - 2, bark[2]); fore.set(fx + 2, fy, bark[0]);
    }
    if (winter) fore.rect(cabin.right + 1, cabinBase - 9, 13, 1, P.pineSnow[4]);

    // a rail fence running down toward the water
    var rail = ramp('#5f4c3e #84705d #a8937b').map(D);
    for (i = 0; i < 6; i++) {
      var px = cabinX - 8 - i * 11, py = floor(px) + 4 + i;
      if (i < 5) { fore.line(px, py - 5, px - 11, floor(px - 11) + i, rail[1]); fore.line(px, py - 2, px - 11, floor(px - 11) + i + 3, rail[0]); }
      fore.rect(px, py - 8, 2, 9, rail[1]);
      fore.rect(px, py - 8, 1, 9, rail[2]);
      if (winter) fore.rect(px, py - 9, 2, 1, P.pineSnow[4]);
    }

    // the left shore: one big tree that tells you what season it is, and a dock
    var treeX = Math.round(clamp(m * 0.13, 6, 40)), treeBase = floor(treeX) + 4;
    shadow(treeX + 4, treeBase, 60, 5);
    bigTree(fore, treeX, treeBase, Math.round(128 * k), P, season === 'fall' ? 21 : 8, winter);

    var plank = ramp('#54453b #75624f #96806a #b39c82').map(D), dockY = Math.round(h * 0.86), dockL = Math.round(m * 0.34), dockR = Math.round(m * 0.34 + clamp(m * 0.46, 26, 62));
    for (x = dockL; x < dockR; x++) {
      for (y = 0; y < 5; y++) fore.set(x + (4 - y) * 0.8, dockY + y, (x - dockL) % 5 === 0 ? plank[0] : plank[y === 0 ? 3 : 2 - (hash((x - dockL) / 5 | 0, y) > 0.6 ? 1 : 0)]);
      fore.set(x, dockY + 5, plank[1]);
      fore.set(x, dockY + 6, plank[0]);
      if (winter) for (y = 0; y < 5; y++) if (noise(x * 0.14, y * 0.5 + 60) > 0.36) fore.set(x + (4 - y) * 0.8, dockY + y, P.pineSnow[y ? 3 : 4]);
    }
    for (x = dockL + 4; x <= dockR; x += 14) {
      fore.rect(x, dockY + 5, 2, Math.max(4, Math.min(9, floor(x) - dockY - 2)), plank[0]);
      fore.rect(x, dockY - 4, 2, 6, plank[1]);
      fore.rect(x, dockY - 4, 1, 6, plank[3]);
      if (winter) fore.rect(x, dockY - 5, 2, 1, P.pineSnow[4]);
    }
    var postX = dockR - 2, lampY = dockY - 17;
    fore.rect(postX, dockY - 18, 2, 19, plank[0]);
    fore.rect(postX, dockY - 18, 1, 19, plank[2]);
    fore.rect(postX - 4, dockY - 18, 5, 1, plank[1]);
    fore.rect(postX - 5, lampY + 1, 3, 4, night ? hex('#ffd98c') : D(hex('#e9d9b0')));
    fore.rect(postX - 5, lampY, 3, 1, plank[0]);
    fore.rect(postX - 5, lampY + 5, 3, 1, plank[0]);

    // ground cover: grass, flowers, reeds, and shrubs, thickest along the bottom edge
    var blades = P.blades, petals = ({ spring: '#f7c6d2 #fff2e4 #e8a3c0 #cdb4e6', summer: '#fff3d6 #f5c04e #e8775c #b7a3e0', fall: '#e8a04a #d9724a #f0d9a4' })[season];
    petals = petals && ramp(petals).map(D);
    for (i = 0; i < w * (winter ? 0.35 : 2.3); i++) {
      var gx = Math.floor(r() * w), gy = floor(gx) + 1 + Math.floor(Math.pow(r(), 0.8) * (h + 3 - floor(gx)));
      if (onPath(gx, gy) || (gx > cabinX - 3 && gx < cabin.right + 14 && gy < cabinBase + 3) || (gx > dockL - 2 && gx < dockR + 4 && gy < dockY + 9)) continue;
      var gl = 2 + Math.floor(r() * 3 + (gy - floor(gx)) / 9), gc = blades[Math.floor(r() * 3)], lean = r() - 0.5;
      for (var j = 0; j < gl; j++) fore.set(gx + lean * j * 0.7, gy - j, j > gl - 2 ? gc : mix(gc, P.ground[0], 0.55 - j / gl * 0.4));
      if (petals && r() < (season === 'fall' ? 0.05 : 0.13)) {
        var pc2 = petals[Math.floor(r() * petals.length)];
        fore.set(gx + lean * gl * 0.7, gy - gl, pc2);
        if (r() < 0.5) { fore.set(gx + lean * gl * 0.7 + 1, gy - gl, pc2); fore.set(gx + lean * gl * 0.7, gy - gl - 1, mix(pc2, [255, 255, 255], night ? 0.1 : 0.4)); }
      }
    }
    // fallen leaves and petals under the big tree
    if (P.leaf && season !== 'summer') for (i = 0; i < m * 1.6; i++) {
      gx = Math.floor(r() * m * 1.1); gy = floor(gx) + 1 + Math.floor(r() * (h - floor(gx)));
      if (gx < dockL || gy > dockY + 8) fore.set(gx, gy, P.leaf[1 + Math.floor(r() * 4)]);
    }
    for (i = 0; i < 26; i++) {
      gx = Math.floor(i < 15 ? m * 0.78 + r() * m * 0.5 : cabinX - 70 + r() * 34);
      gy = floor(gx) + 1; gl = 6 + Math.floor(r() * 8 * k);
      lean = (r() - 0.4) * 0.3;
      var reed = D(hex(winter ? '#b09a74' : season === 'fall' ? '#b8904e' : '#7f8f56'));
      for (j = 0; j < gl; j++) fore.set(gx + lean * j, gy - j, j < 3 ? mix(reed, P.ground[0], 0.4) : reed);
      if (r() < 0.45) fore.rect(gx + lean * gl, gy - gl - 2, 1, 3, D(hex('#6d4a33')));
    }
    var bush = expand(winter ? ramp('#4b4a4a #6b655e #8a8072 #a89c88').map(D) : P.pine, 6);
    if (!winter) for (i = 0; i < w / 26; i++) {
      gx = Math.floor(r() * w);
      if (onPath(gx, h - 4) || onPath(gx + 8, h - 4) || onPath(gx - 8, h - 4)) continue;
      shrub(fore, gx, h + 2, Math.round((5 + r() * 6) * k), bush, i * 7, P.pineSnow);
    }
    shrub(fore, cabinX - 4, cabinBase + 1, 4, bush, 3, P.pineSnow);
    shrub(fore, cabin.right + 16, cabinBase + 2, 5, bush, 4, P.pineSnow);

    /* holiday guests */
    var tree = null, jacks = [], SNOW = [];
    if (winter) {
      var smx = cabinX - 7, smy = cabinBase - 5;
      SNOW.push(function () { shadow(smx + 5, smy + 16, 14, 4);
      sprite(fore, SNOWMAN, smx, smy, {
        K: D(hex('#2f2b33')), R: D(hex('#c44b42')), w: P.pineSnow[4], s: P.pineSnow[1], e: D(hex('#2a2a30')), n: D(hex('#ef8a3c')), b: P.wood[1]
      }); });
    }
    if (cal.holiday === 'december') {
      // the front-yard tree gets dressed up
      var tx = Math.round(cabinX - 21), tH = Math.round(50 * k), tR = Math.round(15 * k), tb = cabinBase + 5;
      shadow(tx, tb, 22, 5);
      bigPine(fore, tx, tb, tH, tR, P, 77);
      tree = { x: tx, top: tb - tH, bulbs: [] };
      for (i = 0; i < 26; i++) {
        var tu = 0.14 + i / 26 * 0.76, sweep = Math.sin(i * 2.4);
        tree.bulbs.push([Math.round(tx + sweep * tR * tu * 0.86), Math.round(tb - tH + tu * tH * 0.94)]);
      }
    }
    SNOW.forEach(function (draw) { draw(); });
    if (cal.holiday === 'halloween') {
      [[cabinX + 26, 6], [cabinX + 44, 5], [cabinX - 12, 9], [dockL - 10, 14]].forEach(function (p) {
        var jy = (p[0] > cabinX - 4 ? cabinBase : floor(p[0])) + p[1] - 6;
        jacks.push([p[0], jy]);
        sprite(fore, PUMPKIN, p[0], jy, { g: D(hex('#5d7040')), O: D(hex('#e8863a')), o: D(hex('#cf6d2b')), d: D(hex('#a04f22')), e: night ? hex('#ffd56a') : hex('#5a2c14') });
      });
    }

    /* lamplight on everything around it */
    if (night) {
      var warm = hex('#ffb35e');
      cabin.windows.forEach(function (p, n) {
        if (n === 3) fore.glow(p[0], p[1], 13, 11, warm, 0.5);
        else fore.glow(p[0] + 3, cabinBase + 6, 17, 7, warm, 0.62);
      });
      fore.glow(cabinX + 34, cabinBase - 4, 52, 28, warm, 0.26);
      fore.glow(postX - 3, dockY + 2, 28, 12, warm, 0.6);
      fore.glow(postX - 3, lampY + 3, 12, 12, warm, 0.5);
      jacks.forEach(function (p) { fore.glow(p[0] + 4, p[1] + 5, 13, 8, warm, 0.55); });
      if (tree) fore.glow(tree.x, tree.top + 26 * k, 26, 34, hex('#ffc27a'), 0.3);
      for (y = 2; y < 26; y++) if (noise(3, y * 0.7) > 0.3) for (i = -1; i <= 1; i++) mirror.blend(postX - 4 + i, dockY - water + 4 + y, lamp, 0.5 * (1 - y / 26));
      cabin.windows.forEach(function (p) { fore.set(p[0], p[1], hex('#ffe9b8')); });
    }

    // the star or moon path glittering on the water
    var glints = [];
    for (i = 0; i < 150; i++) {
      var gd = Math.pow(r(), 0.8), gw = 5 + gd * 26;
      glints.push([Math.round(sun.x + (r() + r() - 1) * gw), Math.round(water + 3 + gd * (depth - 8)), 1 + Math.floor(r() * 2 + gd * 3), r() * 6.28]);
    }

    /* moving parts */
    var landC = land.canvas(), mirrorC = mirror.canvas(), clouds = [], mist = [], birds = [], flakes = [], motes = [], ducks = [], bats = [];
    for (i = 0; i < (night ? 3 : 7); i++) {
      var big = i < 3, cw = Math.round((big ? 74 + r() * 46 : 30 + r() * 26) * k), ch = Math.round(cw * (0.36 + r() * 0.08));
      clouds.push({ c: paintCloud(r, P, cw, ch), x: ((i * 0.37 + r() * 0.12) % 1) * (w + cw) - cw, y: Math.round(big ? h * (0.27 + r() * 0.14) : h * (0.1 + r() * 0.16)), v: big ? 0.035 + r() * 0.02 : 0.06 + r() * 0.04 });
    }
    for (i = 0; i < 3; i++) {
      var mw = Math.round(170 * k), mh = Math.round(13 * k), ml = new Layer(mw, mh);
      for (y = 0; y < mh; y++) for (x = 0; x < mw; x++) {
        var a = Math.sin(x / mw * Math.PI) * Math.sin((y + 0.5) / mh * Math.PI) * noise(x * 0.05 + i * 40, y * 0.25);
        if (a > 0.12) { ml.set(x, y, P.haze); ml.d[((y * mw + x) << 2) + 3] = Math.floor(a * 5 + dither(x, y)) / 5 * 190; }
      }
      mist.push({ c: ml.canvas(), x: r() * w, y: water - Math.round((9 - i * 3) * k), v: 0.05 + i * 0.03 });
    }
    if (!night) for (i = 0; i < 6; i++) birds.push({ x: w * 0.1 + (season === 'fall' ? Math.abs(i - 2.5) * -9 : r() * w * 0.8), y: h * 0.24 + (season === 'fall' ? (i - 2.5) * 6 : r() * h * 0.18), v: season === 'fall' ? 0.28 : 0.15 + r() * 0.14, p: Math.floor(r() * 6) });
    if (!winter) for (i = 0; i < 3; i++) ducks.push({ x: m * 0.95 + i * 13, y: water + Math.round(depth * (0.3 + i * 0.09)), p: i * 2 });
    if (cal.holiday === 'halloween') for (i = 0; i < 9; i++) bats.push({ x: r() * w, y: h * (0.1 + r() * 0.36), v: 0.4 + r() * 0.5, p: r() * 6.28 });
    if (winter) for (i = 0; i < w * h / 330; i++) flakes.push({ x: r() * w, y: r() * h, z: r() * r(), p: r() * 6.28 });
    if (season === 'spring') for (i = 0; i < w * h / 2600; i++) flakes.push({ x: r() * w, y: r() * h, z: r(), p: r() * 6.28, petal: true });
    if (night && (season === 'summer' || season === 'spring')) for (i = 0; i < 26; i++) motes.push({ x: r() < 0.5 ? r() * m : w - r() * m, y: h * (0.72 + r() * 0.26), p: r() * 6.28, s: 0.12 + r() * 0.2 });
    var party = { newyear: 1, july4: 1, birthday: 1 }[cal.holiday], paper = party && !night ? (cal.holiday === 'july4' ? ['#c9453a', '#f4f1ea', '#3d5f9e'] : ['#e0503a', '#f0c24e', '#5f86b0', '#8fa866', '#b07ab8']) : null;
    if (paper) for (i = 0; i < w * h / 1100; i++) flakes.push({ x: r() * w, y: r() * h, z: r(), p: r() * 6.28, css: paper[i % paper.length] });

    var flakeCss = winter ? (night ? ['#8495ab', '#b3c0d0', '#e6edf5'] : ['#e3ebf3', '#f3f7fb', '#ffffff']) : ramp('#e8a9bb #f3c4cf #fce3e6').map(D).map(css);
    var smoke = [], rockets = [], sparks = [], shooting = null;
    for (i = 0; i < 26; i++) smoke.push(i * 2.2);
    var smokeC = [mix(P.haze, [255, 255, 255], night ? 0.22 : 0.6), mix(P.haze, [255, 255, 255], night ? 0.1 : 0.3)].map(css);

    // northern lights on winter nights: one soft column of light, bent into ribbons each frame
    var aurora = null;
    if (night && winter) {
      aurora = document.createElement('canvas');
      aurora.width = 3; aurora.height = 64;
      var actx = aurora.getContext('2d');
      ['#54e3a6', '#4fc9c4', '#8f86e0'].forEach(function (col, n) {
        for (var q = 0; q < 64; q++) {
          var up = q / 64, al = up < 0.82 ? Math.pow(up / 0.82, 2.4) : 1 - (up - 0.82) / 0.18;
          actx.globalAlpha = Math.round(al * 9) / 9;
          actx.fillStyle = up < 0.42 ? css(mix(hex(col), hex('#8a74d8'), 0.7 - up)) : col;
          actx.fillRect(n, q, 1, 1);
        }
      });
    }

    function dot(ctx, dx, dy, c, ww, hh) { ctx.fillStyle = c; ctx.fillRect(Math.round(dx), Math.round(dy), ww || 1, hh || 1); }
    function stamp(ctx, rows, dx, dy, colors) {
      for (var a = 0; a < rows.length; a++) for (var b = 0; b < rows[a].length; b++) {
        var c = colors[rows[a].charAt(b)];
        if (c) dot(ctx, dx + b, dy + a, c);
      }
    }
    function flake(ctx, p, f) {
      if (!still) {
        p.y += p.petal ? 0.35 + p.z * 0.4 : p.css ? 0.4 + p.z * 0.4 : 0.35 + p.z * 1.3;
        p.x += p.petal ? 0.35 + Math.sin(f * 0.13 + p.p) * 0.5 : 0.12 + p.z * 0.3 + Math.sin(f * 0.09 + p.p) * 0.28;
        if (p.y > h) { p.y = -3; p.x = Math.random() * w; }
        if (p.x > w + 2) p.x = -2;
      }
      var big = p.petal ? p.z > 0.4 && ((f >> 2) + p.p | 0) % 3 : p.css ? ((f >> 1) + p.p | 0) % 2 : p.z > 0.5;
      dot(ctx, p.x, p.y, p.css || flakeCss[p.z > 0.4 ? 2 : p.z > 0.12 ? 1 : 0], big ? 2 : 1, p.z > 0.5 && !p.petal && !p.css ? 2 : 1);
    }

    var birdC = css(D(hex('#4d5560'))), boatC = { a: css(D(hex('#d9c4a0'))), b: css(D(hex('#a8553f'))), c: css(D(hex('#6d4636'))), d: css(D(hex('#743729'))) };
    if (winter) boatC.c = css(P.pineSnow[3]);
    var duckC = { g: css(D(hex('#3d6b52'))), y: css(D(hex('#e2a840'))), w: css(D(hex('#f2eee4'))), b: css(D(hex('#8a6f58'))) };
    var rippleC = css(mix(P.ripple, P.water, 0.25)), glintC = night ? css(mix([255, 246, 222], P.water, 0.7 - full * 0.6)) : css(mix(P.sun, P.ripple, 0.2));
    var boatX = dockR + 5, boatY = Math.min(dockY + 3, floor(boatX) - 6);

    return {
      back: sky,
      front: fore,
      cats: [o.cat(Math.round(lerp(dockL, dockR, 0.42)), dockY - 11)],
      ground: floor,

      // between the sky and the near shore
      mid: function (put, f, ctx) {
        if (night) {
          for (i = 0; i < 16 && stars.length; i++) {
            var s = stars[(i * 37 + (f >> 2) * 5) % stars.length], tw = (f + i * 3) % 8;
            if (still || tw > 4) continue;
            ctx.globalAlpha = tw === 2 ? 1 : 0.55;
            dot(ctx, s.x, s.y, '#ffffff');
            if (tw === 2 && s.b > 0.85) { ctx.globalAlpha = 0.4; dot(ctx, s.x - 1, s.y, '#fff', 3, 1); dot(ctx, s.x, s.y - 1, '#fff', 1, 3); }
          }
          ctx.globalAlpha = 1;
        }
        if (aurora) {
          for (var rib = 0; rib < 2; rib++) for (x = 0; x < w; x += 2) {
            var ph = x * (0.012 + rib * 0.005) + f * 0.012 * (rib ? -1 : 1) + rib * 2;
            var ay = h * (0.2 + rib * 0.07) + Math.sin(ph) * h * 0.06 + Math.sin(ph * 2.7 + 1) * h * 0.022;
            var ab = noise(x * 0.018 + f * 0.012 + rib * 50, 3) * 0.75 + noise(x * 0.16 + rib * 9, f * 0.05) * 0.4 - 0.32;
            ab *= sstep(sun.r + 4, sun.r + 40, Math.abs(x - sun.x));
            if (ab <= 0.03) continue;
            var ah = h * (0.17 + noise(x * 0.05 + f * 0.02, 20 + rib) * 0.13);
            ctx.globalAlpha = Math.min(0.42, Math.round(ab * 11) / 14);
            ctx.drawImage(aurora, rib ? 1 : 0, 0, 1, 64, x, Math.round(ay - ah * 0.7), 2, Math.round(ah));
          }
          ctx.globalAlpha = 1;
        }
        clouds.forEach(function (c) {
          if (!still) { c.x += c.v; if (c.x > w) c.x = -c.c.width; }
          if (night) ctx.globalAlpha = 0.8;
          ctx.drawImage(c.c, Math.round(c.x), c.y);
        });
        ctx.globalAlpha = 1;
        if (party && night) {
          if (!still && f % 12 === 0 && Math.random() < 0.85) rockets.push({ x: Math.random() < 0.5 ? Math.random() * m : w - Math.random() * m, y: water, top: h * (0.1 + Math.random() * 0.25), c: BULBS[Math.floor(Math.random() * 5)] });
          rockets = rockets.filter(function (q) {
            q.y -= 4;
            dot(ctx, q.x, q.y, '#ffe9b8', 1, 3);
            if (q.y > q.top) return true;
            for (var n = 0; n < 44; n++) {
              var an = n / 44 * 6.283, sp = (n % 2 ? 1.7 : 1) * (0.85 + Math.random() * 0.3);
              sparks.push({ x: q.x, y: q.y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp, life: 15 + Math.random() * 9, c: n % 2 ? q.c : '#fff3d0' });
            }
            return false;
          });
          sparks = sparks.filter(function (q) {
            q.x += q.vx; q.y += q.vy; q.vy += 0.055; q.vx *= 0.95; q.vy *= 0.97; q.life--;
            ctx.globalAlpha = clamp(q.life / 10, 0.15, 1);
            dot(ctx, q.x, q.y, q.c);
            return q.life > 0;
          });
          ctx.globalAlpha = 1;
        }
        if (night && !shooting && !still && Math.random() < 0.004) shooting = { x: Math.random() * w * 0.8, y: Math.random() * h * 0.2, t: 0 };
        if (shooting) {
          for (i = 0; i < 12; i++) if (shooting.t - i * 0.4 > 0) { ctx.globalAlpha = 1 - i / 12; dot(ctx, shooting.x + (shooting.t * 3 - i * 1.4), shooting.y + (shooting.t * 3 - i * 1.4) * 0.42, '#ffffff'); }
          ctx.globalAlpha = 1;
          if (++shooting.t > 16) shooting = null;
        }

        ctx.drawImage(landC, 0, 0);
        birds.forEach(function (b) {
          if (!still) { b.x += b.v; if (b.x > w + 20) b.x = -20; }
          stamp(ctx, BIRD[still ? 0 : ((f + b.p) >> 1) & 1], b.x, b.y + Math.sin(f * 0.05 + b.p) * 2, { x: birdC });
        });
        bats.forEach(function (b) {
          if (!still) { b.x += b.v; if (b.x > w + 8) b.x = -8; }
          stamp(ctx, BAT[still ? 0 : (f >> 1) & 1], b.x, b.y + Math.sin(f * 0.25 + b.p) * 4, { x: night ? '#0b0810' : '#3b2c3a' });
        });

        // each row of the reflection slides a little, more the closer it gets
        for (y = 0; y < depth; y++) {
          var sway = still ? 0 : Math.round(Math.sin(y * 0.85 - f * 0.32) * (0.5 + y / depth * 2.2) + Math.sin(y * 0.31 + f * 0.13) * (y / depth) * 1.6);
          if (sway > 0) ctx.drawImage(mirrorC, 0, y, 1, 1, 0, water + y, sway, 1);
          if (sway < 0) ctx.drawImage(mirrorC, w - 1, y, 1, 1, w + sway, water + y, -sway, 1);
          ctx.drawImage(mirrorC, 0, y, w, 1, sway, water + y, w, 1);
        }
        for (i = 0; i < glints.length; i++) {
          var gq = glints[i], on = Math.sin(f * 0.28 + gq[3]);
          if (on < 0.1) continue;
          ctx.globalAlpha = on > 0.7 ? 0.9 : 0.5;
          dot(ctx, gq[0], gq[1], glintC, gq[2], 1);
        }
        ctx.globalAlpha = 1;
        mist.forEach(function (q) {
          if (!still) { q.x += q.v; if (q.x > w) q.x = -q.c.width; }
          ctx.drawImage(q.c, Math.round(q.x), q.y);
        });
        ducks.forEach(function (q) {
          var qx = q.x + (still ? 0 : Math.sin(f * 0.012) * 16), bob = still ? 0 : Math.sin(f * 0.2 + q.p) > 0.5 ? 1 : 0;
          stamp(ctx, DUCK, qx, q.y - 4 + bob, duckC);
          dot(ctx, qx - 2, q.y + 1, rippleC, 10, 1);
          dot(ctx, qx - 6 - (f >> 2) % 3, q.y + 2, rippleC, 4, 1);
        });
        var bob2 = still ? 0 : Math.round(Math.sin(f * 0.14) * 0.7);
        if (m > 60) {
          stamp(ctx, BOAT, boatX, boatY - 4 + bob2, boatC);
          dot(ctx, boatX + 1, boatY + 2, rippleC, 18, 1);
          dot(ctx, boatX - 3, boatY - 3 + bob2, css(plank[2]), 4, 1);
        }
        flakes.forEach(function (p) { if (winter && p.z <= 0.12) flake(ctx, p, f); });
      },

      // in front of everything
      top: function (put, f, ctx) {
        for (i = 0; i < smoke.length; i++) {
          if (!still) smoke[i] = (smoke[i] + 0.55) % 57;
          var age = smoke[i], sw = Math.sin(age * 0.13 + i * 0.7 + f * 0.02) * (0.6 + age * 0.05);
          var sx = cabin.chimney[0] + age * 0.42 + sw, sy = cabin.chimney[1] - age * 0.95;
          if (cal.holiday === 'valentine') { if (i % 5 === 0) stamp(ctx, HEART, sx - 2, sy, { x: night ? '#d9708a' : '#dc6a86' }); continue; }
          ctx.globalAlpha = Math.round((1 - age / 57) * 6) / 6 * (night ? 0.5 : 0.7);
          var puff = 2 + Math.floor(age / 11);
          dot(ctx, sx - puff / 2, sy, smokeC[i % 2], puff, Math.max(1, puff - 1));
        }
        ctx.globalAlpha = 1;

        if (cal.holiday === 'december') {
          var lit = function (p, n, slow) {
            var on = still || (n + (f >> slow)) % 4 !== 0, c = BULBS[n % 5];
            ctx.globalAlpha = on ? 1 : 0.45;
            dot(ctx, p[0], p[1], c);
            if (on && night) { ctx.globalAlpha = 0.28; dot(ctx, p[0] - 1, p[1], c, 3, 1); dot(ctx, p[0], p[1] - 1, c, 1, 3); }
            ctx.globalAlpha = 1;
          };
          cabin.eaves.forEach(function (p, n) { lit(p, n, 3); });
          tree.bulbs.forEach(function (p, n) { lit(p, n * 3 + 1, 2); });
          stamp(ctx, ['..x..', '.xxx.', 'xxxxx', '.xxx.', '.x.x.'], tree.x - 2, tree.top - 5, { x: '#ffdf7e' });
          dot(ctx, tree.x, tree.top - 3, '#fffbe6');
          if (night) { ctx.globalAlpha = 0.16 + (still ? 0 : Math.sin(f * 0.3) * 0.06); dot(ctx, tree.x - 7, tree.top - 3, '#ffdf7e', 15, 1); dot(ctx, tree.x, tree.top - 10, '#ffdf7e', 1, 15); ctx.globalAlpha = 1; }
        }
        if (night) {
          // the fire inside makes the windows breathe a little
          if (!still && Math.sin(f * 0.21) + Math.sin(f * 0.077) > 0.9) { ctx.globalAlpha = 0.16; cabin.windows.forEach(function (p) { dot(ctx, p[0] - 2, p[1] - 2, '#fff0c0', 5, 5); }); ctx.globalAlpha = 1; }
          motes.forEach(function (q) {
            var b = Math.sin(f * q.s + q.p), qx = q.x + Math.sin(f * 0.04 + q.p) * 6, qy = q.y + Math.cos(f * 0.033 + q.p * 2) * 4;
            if (b < 0.1) return;
            ctx.globalAlpha = b * 0.3; dot(ctx, qx - 1, qy, '#e8e07a', 3, 1); dot(ctx, qx, qy - 1, '#e8e07a', 1, 3);
            ctx.globalAlpha = Math.min(1, b + 0.2); dot(ctx, qx, qy, '#fbf3a8');
          });
          ctx.globalAlpha = 1;
        }
        flakes.forEach(function (p) { if (!winter || p.css || p.z > 0.12) flake(ctx, p, f); });
      }
    };
  };
})();
