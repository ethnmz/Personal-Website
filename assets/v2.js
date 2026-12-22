(function () {
  'use strict';

  var FPS = 8;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var state = { party: false, frame: 0 };
  var bannerEl = document.querySelector('.path-bar[data-scene]');
  var pageName = bannerEl ? bannerEl.getAttribute('data-scene') : 'home';

  function isNight() { return document.body.classList.contains('dark'); }
  function musicPlaying() { return !!document.querySelector('.np-disc.playing'); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- color, randomness, bitmaps ---------- */

  function rgb(hex) {
    var n = parseInt(hex.slice(1), 16);
    var c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    c.css = hex;
    return c;
  }

  function palette(obj) {
    var out = {};
    Object.keys(obj).forEach(function (k) {
      out[k] = Array.isArray(obj[k]) ? obj[k].map(rgb) : rgb(obj[k]);
    });
    return out;
  }

  function random(seed) {
    return function () {
      seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function dither(x, y) { return (BAYER[((y & 3) << 2) | (x & 3)] + 0.5) / 16; }

  function Bitmap(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint8ClampedArray(w * h * 4);
  }
  Bitmap.prototype.put = function (x, y, c) {
    x = Math.floor(x);
    y = Math.floor(y);
    if (!c || x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    var i = (y * this.w + x) << 2, d = this.d;
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  };
  Bitmap.prototype.painter = function () {
    var self = this;
    return function (x, y, c) { self.put(x, y, c); };
  };
  Bitmap.prototype.canvas = function () {
    var cv = document.createElement('canvas');
    cv.width = this.w;
    cv.height = this.h;
    cv.getContext('2d').putImageData(new ImageData(this.d, this.w, this.h), 0, 0);
    return cv;
  };

  function ctxPainter(ctx) {
    return function (x, y, c) {
      if (!c) return;
      ctx.fillStyle = c.css;
      ctx.fillRect(Math.floor(x), Math.floor(y), 1, 1);
    };
  }

  /* ---------- drawing primitives ---------- */

  function rect(put, x, y, w, h, c) {
    for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) put(x + i, y + j, c);
  }

  function halo(put, cx, cy, r0, r1, c, minY) {
    for (var dy = -r1; dy <= r1; dy++) {
      for (var dx = -r1; dx <= r1; dx++) {
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d <= r0 || d > r1 || (minY !== undefined && cy + dy < minY)) continue;
        var t = 1 - (d - r0) / (r1 - r0);
        if (t * 0.9 > dither(cx + dx, cy + dy)) put(cx + dx, cy + dy, c);
      }
    }
  }

  function line(put, x0, y0, x1, y1, c, dotted) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy, n = 0;
    for (;;) {
      if (!dotted || (n++ & 1) === 0) put(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }

  /* ---------- the moon (real phase) ---------- */

  var SYNODIC = 29.530588853;
  var NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14);

  function moonPhase(d) {
    var days = (d.getTime() - NEW_MOON_REF) / 86400000;
    var p = (days % SYNODIC) / SYNODIC;
    return p < 0 ? p + 1 : p;
  }
  /* ---------- sprites ---------- */

  function Sprite(rows) {
    this.rows = rows;
    this.w = rows[0].length;
    this.h = rows.length;
  }

  function drawSprite(put, s, x, y, colors, flip) {
    for (var r = 0; r < s.h; r++) {
      var row = s.rows[r];
      for (var c = 0; c < s.w; c++) {
        var ch = row.charAt(flip ? s.w - 1 - c : c);
        if (ch !== '.' && colors[ch]) put(x + c, y + r, colors[ch]);
      }
    }
  }

  var CAT = new Sprite([
    '...K.....K.',
    '...KK...KK.',
    '...KKKKKKK.',
    '...KEKKKEK.',
    '...KKKPKKK.',
    '....KWWWK..',
    '....KKWKK..',
    '...KKWWWKK.',
    '..KKKWWWKKK',
    '..KKKKWKKKK',
    '..KKKKKKKKK',
    '..KKWWKWWKK'
  ]);
  var CAT_CLOSED = new Sprite(CAT.rows.map(function (r) { return r.replace(/E/g, 'K'); }));
  var TAILS = [
    new Sprite(['...', '...', '.K.', 'K..', 'K..', 'KK.']),
    new Sprite(['...', '...', '...', '...', '...', 'KK.']),
    new Sprite(['...', '.K.', 'K..', 'K..', 'K..', '.K.'])
  ];
  var HAT = new Sprite(['..A..', '..C..', '.CBC.', 'BCBCB']);
  var HEART = new Sprite(['.H.H.', 'HHHHH', '.HHH.', '..H..']);

  var SIGN_NOTE = new Sprite(['.NN', '.N.', 'NN.']);

  /* ---------- palettes ---------- */

  var CAT_COLORS = {
    day: palette({ K: '#1e1b18', W: '#f1ebe2', E: '#d9ae45', P: '#d88f8a', H: '#d86f76', A: '#f0c24e', B: '#5f86b0', C: '#c9453a' }),
    night: palette({ K: '#0c0b0a', W: '#5f5850', E: '#f2cf62', P: '#6e4a47', H: '#c9636b', A: '#f0c24e', B: '#5f86b0', C: '#c9453a' })
  };

  /* ---------- the cat ---------- */

  function Cat(x, y, opts) {
    opts = opts || {};
    this.x = x;
    this.y = y;
    this.flip = !!opts.flip;
    this.bob = opts.bob || false; // true bobs to the music player; a function decides for itself
    this.seed = Math.floor(Math.random() * 97);
    this.happyUntil = -1;
    this.hearts = [];
  }
  Cat.prototype.part = function (put, s, ox, oy, colors, dy) {
    var x = this.flip ? this.x + (CAT.w - ox - s.w) : this.x + ox;
    drawSprite(put, s, x, this.y + oy + dy, colors, this.flip);
  };
  Cat.prototype.draw = function (put, f, night) {
    var c = night ? CAT_COLORS.night : CAT_COLORS.day;
    var grooving = typeof this.bob === 'function' ? this.bob() : this.bob && musicPlaying();
    var dy = grooving && !reduceMotion ? (f >> 1) & 1 : 0;
    var closed = f < this.happyUntil || (!reduceMotion && (f + this.seed) % 43 === 0);
    var tail = reduceMotion ? 0 : [0, 1, 0, 2][Math.floor((f + this.seed) / 9) % 4];
    this.part(put, TAILS[tail], 0, 6, c, dy);
    this.part(put, closed ? CAT_CLOSED : CAT, 0, 0, c, dy);
    var hat = state.party ? 'party' : state.hat;
    if (hat) {
      var H = HATS[hat];
      this.part(put, H.s, H.ox, H.oy, hat === 'party' ? c : HAT_COLORS[night ? 'night' : 'day'], dy);
    }
    for (var i = this.hearts.length - 1; i >= 0; i--) {
      var h = this.hearts[i];
      drawSprite(put, HEART, Math.round(h.x), Math.round(h.y), c);
      h.y -= 0.7;
      h.life -= 1;
      if (h.life <= 0) this.hearts.splice(i, 1);
    }
  };
  Cat.prototype.hit = function (ax, ay) {
    return ax >= this.x - 1 && ax <= this.x + CAT.w + 1 && ay >= this.y - 5 && ay <= this.y + CAT.h + 1;
  };
  Cat.prototype.pet = function (f) {
    this.happyUntil = f + 12;
    if (!reduceMotion) this.hearts.push({ x: this.x + (this.flip ? 2 : 4), y: this.y - (state.party || state.hat ? 11 : 6), life: 10 });
  };

  var LINES = {
    all: ['mrrp.', 'meow', '*purrs*', '*slow blink*', 'pet accepted ✦', 'this is my website too'],
    home: ['welcome in ✦', 'psst. try the konami code', 'i watch the sky for you'],
    about: ['that\'s my human up there', 'i\'m the best part of this page', 'i guard the good shelf', 'put on discovery next', 'we\'ve come a long way', 'what\'s next?'],
    portfolio: ['my human built all this. i supervised.', 'one day i\'ll reach the top'],
    resume: ['hire my human pls. i need treats', 'where does this road go?'],
    vgm: ['this one slaps', '*bops head*', 'turn it up'],
    edc: ['the most important carry item is me', 'no marshmallows? rude'],
    apps: ['did you check your to-do list?', '*sits on the keyboard*', 'i have 99+ unread messages']
  };

  function pickLine() {
    var own = LINES[pageName] || [];
    var pool = LINES.all.concat(own, own);
    return pool[Math.floor(Math.random() * pool.length)];
  }

  /* ---------- the calendar: real seasons + holidays, in texas time ---------- */

  // ?date=2026-10-31 previews another day for the rest of the visit; ?date=today goes back
  function today() {
    var forced = null;
    try {
      var q = new URLSearchParams(location.search).get('date');
      if (q === 'today') sessionStorage.removeItem('v2-date');
      else if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) sessionStorage.setItem('v2-date', q);
      forced = sessionStorage.getItem('v2-date');
    } catch (e) {}
    var ymd = forced || new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    var p = ymd.split('-').map(Number);
    return { y: p[0], m: p[1], d: p[2] };
  }

  function almanac(t) {
    var md = t.m * 100 + t.d, holiday = null;
    if (md >= 1231 || md <= 101) holiday = 'newyear';
    else if (md >= 1201) holiday = 'december';
    else if (md >= 1024 && md <= 1031) holiday = 'halloween';
    else if (md >= 213 && md <= 214) holiday = 'valentine';
    else if (md >= 703 && md <= 704) holiday = 'july4';
    else if (md === 712) holiday = 'birthday';
    return {
      year: t.y,
      season: t.m >= 3 && t.m <= 5 ? 'spring' : t.m >= 6 && t.m <= 8 ? 'summer' : t.m >= 9 && t.m <= 11 ? 'fall' : 'winter',
      holiday: holiday
    };
  }

  var cal = almanac(today());
  state.hat = { halloween: 'witch', december: 'santa', newyear: 'party', july4: 'party', birthday: 'party' }[cal.holiday] || null;

  var HATS = {
    party: { s: HAT, ox: 4, oy: -4 },
    witch: { s: new Sprite(['....M..', '...MM..', '..MMM..', '..OOO..', 'MMMMMMM']), ox: 2, oy: -5 },
    santa: { s: new Sprite(['...W...', '..RRR..', '.RRRRR.', 'WWWWWWW']), ox: 2, oy: -4 }
  };
  var HAT_COLORS = {
    day: palette({ M: '#5a3d7a', O: '#e08d3b', R: '#c9453a', W: '#f1ebe2' }),
    night: palette({ M: '#6a4a90', O: '#f0a050', R: '#c9453a', W: '#e8e0d4' })
  };

  /* ---------- about: the favorites cabinet ---------- */

  var SHELF_TOP = 18; // art rows above the cabinet for the stuff sitting on it

  var SHELF = {
    day: palette({
      out: '#4e392b', wood: '#9c7a5c', woodLit: '#b28e6c', woodDark: '#80614a', grain: '#8d6d51',
      back: '#6b5242', backSeam: '#5e4839', backDot: '#735949', shade: '#5d4739', shade2: '#523e32',
      plankTop: '#c4a07b', plank: '#a07d5d', plankDark: '#7c5e46',
      brass: '#c9a45a', brassLit: '#e6c985', brassDark: '#8f6f35',
      leaf: '#6f8a4e', leafDark: '#556e3b', leafLit: '#8fa866', pot: '#b0643e', potDark: '#8d4b31', potLit: '#c77a50',
      crt: '#d8cdb9', crtShade: '#b5a891', crtOut: '#6b5d4e', knob: '#6b5b4b',
      screen: '#26302b', screenAlt: '#2c3731', screenLit: '#a9d49a', screenPeak: '#e6f2c8', screenDim: '#4f6b4a',
      ttOut: '#3e3128', ttTop: '#7a6350', ttFront: '#624f40', vinyl: '#1f1b18', vinylLit: '#6a625a',
      label: '#c9453a', spindle: '#e8e0d0', arm: '#dcd5c8',
      caseA: '#b5523a', caseA2: '#8f3f2c', caseB: '#5f86b0', caseB2: '#476a8f', caseC: '#d9ae45', caseC2: '#b08a30', caseW: '#efe6d6',
      books: ['#b5523a', '#5f86b0', '#6f8a4e', '#d9ae45', '#8d5b8f', '#c77a50'], bookBand: '#efe6d6',
      gold: '#d9ae45', goldDark: '#a8822f', goldLit: '#f6e3a0',
      lamp: '#557a5c', lampDark: '#3f5e46', lampLit: '#6f967a', stem: '#b8964f', stemDark: '#8f7038', bulb: '#e8e0cc',
      note: '#8d5b3f'
    }),
    night: palette({
      out: '#110d0a', wood: '#35291f', woodLit: '#433428', woodDark: '#2a2019', grain: '#30251c',
      back: '#1d1713', backSeam: '#18130f', backDot: '#211a15', shade: '#16110d', shade2: '#120e0b',
      plankTop: '#4d3d2e', plank: '#3a2c21', plankDark: '#2a2019',
      led: '#f0c070', ledGlow: '#5a4128', ledGlow2: '#3a2b1d', glow: '#4a3624',
      brass: '#8a6c38', brassLit: '#a8864a', brassDark: '#5c4523',
      leaf: '#2a3520', leafDark: '#1f2818', leafLit: '#34422a', pot: '#4a2a1c', potDark: '#3a2016', potLit: '#5a3524',
      crt: '#4a443b', crtShade: '#3a352e', crtOut: '#1a1714', knob: '#1f1b17',
      screen: '#16201a', screenAlt: '#1a251e', screenLit: '#9be08a', screenPeak: '#e0ffd0', screenDim: '#3a5a36',
      ttOut: '#0f0c0a', ttTop: '#2e241c', ttFront: '#241c16', vinyl: '#0c0a09', vinylLit: '#3a342e',
      label: '#7a2e24', spindle: '#8a8276', arm: '#8a8478',
      caseA: '#5a2a1e', caseA2: '#461f16', caseB: '#2c3e52', caseB2: '#22303f', caseC: '#6a5424', caseC2: '#52411b', caseW: '#6a6258',
      books: ['#5a2a1e', '#2c3e52', '#2f3b22', '#6a5424', '#43304a', '#5a3524'], bookBand: '#6a6258',
      gold: '#8a6c30', goldDark: '#5c4820', goldLit: '#c8a860',
      lamp: '#2c4232', lampDark: '#1f3024', lampLit: '#3a5642', stem: '#6a5530', stemDark: '#4a3b22', bulb: '#fff0c0',
      note: '#e0a868'
    })
  };

  var PARTY = palette({ c: ['#e0503a', '#f0c24e', '#8fa866', '#5f86b0', '#b07ab8'] }).c;

  var PLANT = new Sprite([
    '...l..g...',
    '..glG.lg..',
    '.lgGgGgGl.',
    'gGglgGlgGg',
    '.GgGgGgGG.',
    '..gGGgGg..',
    '.rrrrrrrr.',
    '.qppppppq.',
    '..pppppq..',
    '..pppppq..',
    '..pppppq..',
    '...qqqq...'
  ]);

  var CASES = new Sprite([
    '.AAwwAAA.',
    '.aaaaaaa.',
    'BBBBwwBBB',
    'bbbbbbbbb',
    '.CCwwCCCC',
    '.cccccccc'
  ]);

  var CRT = new Sprite([
    '..a......a....',
    '...a....a.....',
    '....a..a......',
    '.....aa.......',
    '.OOOOOOOOOOOO.',
    'OccccccccccccO',
    'OcSSSSSSSSScsO',
    'OcSSSSSSSSSckO',
    'OcSSSSSSSSScsO',
    'OcSSSSSSSSSckO',
    'OcSSSSSSSSScsO',
    'OcSSSSSSSSScsO',
    'OssssssssssssO',
    '.OOOOOOOOOOOO.',
    '..OO......OO..'
  ]);

  var TURNTABLE = new Sprite([
    'OOOOOOOOOOOOOOOOOOOO',
    'OTTTTvvvvvvvTTTTTTTO',
    'OTTvvvvvvvvvvvTTmmTO',
    'OTvvvvvlLlvvvvvTTTTO',
    'OTTvvvvvvvvvvvTTTTTO',
    'OTTTTvvvvvvvTTTTkTTO',
    'OttttttttttttttttttO',
    'OOOOOOOOOOOOOOOOOOOO',
    '.OO..............OO.'
  ]);

  var TROPHY = new Sprite([
    '..YYYYY..',
    'yyYgYYYyy',
    'y.YgYYY.y',
    '.yYYYYYy.',
    '..yYYYy..',
    '...yYy...',
    '....Y....',
    '..ddddd..',
    '..DDDDD..'
  ]);

  var LAMP = new Sprite([
    '..SSSS..',
    '.ShSSSS.',
    'ShSSSSSS',
    'ssssssss',
    '........',
    '...mm...',
    '....m...',
    '....m...',
    '....m...',
    '....m...',
    '...mmm..',
    '.MMMMMM.',
    'MMMMMMMM'
  ]);

  function pingpong(n, m) { return m - Math.abs((n % (2 * m)) - m); }

  function buildShelf(w, h, night, rows, albums) {
    var P = night ? SHELF.night : SHELF.day;
    var back = new Bitmap(w, h), put = back.painter(), r = random(4242);
    var T = SHELF_TOP, xL = 1, xR = w - 2, inL = xL + 4, inR = xR - 4;
    var baseTop = clamp(rows.length ? rows[rows.length - 1] : h - 12, T + 8, h - 9);
    var x, y, i;

    // back wall: vertical boards with a few knots
    for (y = T + 4; y < baseTop; y++) {
      for (x = inL; x <= inR; x++) {
        var seam = (x - inL) % 16 === 15;
        put(x, y, seam ? P.backSeam : r() < 0.04 ? P.backDot : P.back);
      }
    }
    for (y = T + 4; y < baseTop; y++) {
      put(inL, y, P.shade2);
      put(inR, y, P.shade2);
      if (dither(inL + 1, y) < 0.5) put(inL + 1, y, P.shade);
      if (dither(inR - 1, y) < 0.5) put(inR - 1, y, P.shade);
    }

    // light (night) or shadow (day) falling under the crown and every plank
    function under(y0) {
      for (var k = 0; k < 3; k++) {
        for (var xx = inL; xx <= inR; xx++) {
          var d = dither(xx, y0 + k);
          if (night) {
            if (d < [0.75, 0.5, 0.25][k]) put(xx, y0 + k, k ? P.ledGlow2 : P.ledGlow);
          } else if (d < [1, 0.6, 0.3][k]) {
            put(xx, y0 + k, k ? P.shade : P.shade2);
          }
        }
      }
    }
    under(T + 4);

    // planks (the last row sits on the base instead)
    rows.slice(0, -1).forEach(function (b) {
      under(b + 4);
      for (var xx = inL; xx <= inR; xx++) {
        put(xx, b, P.plankTop);
        put(xx, b + 1, P.plank);
        put(xx, b + 2, r() < 0.15 ? P.plankDark : P.plank);
        put(xx, b + 3, night ? (xx & 1 ? P.led : P.ledGlow) : P.plankDark);
      }
      [[inL, 1], [inR, -1]].forEach(function (e) {
        for (var k = 0; k < 3; k++) for (var j = 0; j < 3 - k; j++) put(e[0] + j * e[1], b + 4 + k, P.woodDark);
        put(e[0] + e[1], b + 1, P.brass);
      });
    });

    // side frames, with a little wandering grain
    for (i = 0; i < 2; i++) {
      var cols = i ? [xR, xR - 1, xR - 2, xR - 3] : [xL, xL + 1, xL + 2, xL + 3];
      var tones = i ? [P.out, P.woodDark, P.wood, P.woodDark] : [P.out, P.woodLit, P.wood, P.woodDark];
      for (var c = 0; c < 4; c++) {
        var on = false;
        for (y = T + 4; y < h - 2; y++) {
          if (r() < 0.12) on = !on;
          put(cols[c], y, on && c > 0 && c < 3 ? P.grain : tones[c]);
        }
      }
    }

    // crown, overhanging by a pixel each side
    for (x = 0; x < w; x++) {
      var edge = x === 0 || x === w - 1;
      put(x, T, P.out);
      put(x, T + 1, edge ? P.out : P.woodLit);
      put(x, T + 2, edge ? P.out : r() < 0.2 ? P.grain : P.wood);
      put(x, T + 3, edge ? P.out : P.woodDark);
    }

    // the base: bottom shelf, front panel, brass plaque, feet
    for (x = inL; x <= inR; x++) {
      put(x, baseTop, P.plankTop);
      put(x, baseTop + 1, P.plankDark);
      for (y = baseTop + 2; y < h - 3; y++) put(x, y, r() < 0.12 ? P.grain : P.wood);
    }
    for (x = xL; x <= xR; x++) put(x, h - 3, P.out);
    [xL + 1, xR - 4].forEach(function (fx) {
      for (var k = 0; k < 4; k++) { put(fx + k, h - 2, P.woodDark); put(fx + k, h - 1, P.out); }
      put(fx - 1, h - 2, P.out);
      put(fx + 4, h - 2, P.out);
    });
    var pw = Math.min(w - 16, Math.max(80, Math.round(w * 0.62)));
    var plate = { x: Math.floor((w - pw) / 2), y: baseTop + 3, w: pw, h: Math.max(3, h - 5 - (baseTop + 3) + 1) };
    for (y = plate.y; y < plate.y + plate.h; y++) {
      for (x = plate.x; x < plate.x + plate.w; x++) {
        var rim = y === plate.y || y === plate.y + plate.h - 1 || x === plate.x || x === plate.x + plate.w - 1;
        put(x, y, rim ? P.brassDark : y === plate.y + 1 ? P.brassLit : P.brass);
      }
    }
    var mid = plate.y + (plate.h >> 1);
    put(plate.x + 2, mid, P.brassDark);
    put(plate.x + plate.w - 3, mid, P.brassDark);

    // what's sitting on top
    var L = {
      plant: 3,
      cases: w >= 150 ? 15 : -1,
      crt: Math.round(w * 0.28),
      books: w >= 170 ? Math.round(w * 0.6) : -1,
      lamp: w - 28,
      cat: w - 15
    };
    L.tt = L.crt + 17;
    L.trophy = L.books + 17;
    var crt = { x: L.crt, y: T - CRT.h };
    var tt = { x: L.tt, y: T - TURNTABLE.h };
    var lamp = { x: L.lamp, y: T - LAMP.h };

    if (night) halo(put, lamp.x + 4, lamp.y + 4, 1, 14, P.glow, lamp.y + 4);

    if (L.cases >= 0) {
      drawSprite(put, CASES, L.cases, T - CASES.h, {
        A: P.caseA, a: P.caseA2, B: P.caseB, b: P.caseB2, C: P.caseC, c: P.caseC2, w: P.caseW
      });
    }
    drawSprite(put, CRT, crt.x, crt.y, { a: P.crtOut, O: P.crtOut, c: P.crt, s: P.crtShade, k: P.knob, S: P.screen });
    drawSprite(put, TURNTABLE, tt.x, tt.y, {
      O: P.ttOut, T: P.ttTop, t: P.ttFront, v: P.vinyl, l: P.label, L: P.spindle, m: P.arm, k: P.arm
    });
    if (L.books >= 0) {
      var heights = [9, 11, 10, 8, 11, 9];
      heights.forEach(function (bh, k) {
        var bx = L.books + k * 2, col = P.books[k % P.books.length];
        rect(put, bx, T - bh, 2, bh, col);
        put(bx, T - bh + 2, P.bookBand);
        put(bx + 1, T - bh + 2, P.bookBand);
        if (k & 1) { put(bx, T - 3, P.bookBand); put(bx + 1, T - 3, P.bookBand); }
      });
      var endX = L.books + heights.length * 2;
      rect(put, endX, T - 6, 1, 6, P.woodDark);
      rect(put, endX + 1, T - 2, 2, 2, P.woodDark);
      drawSprite(put, TROPHY, L.trophy, T - TROPHY.h, { Y: P.gold, y: P.goldDark, g: P.goldLit, d: P.woodDark, D: P.out });
    }
    drawSprite(put, LAMP, lamp.x, lamp.y, { S: P.lamp, s: P.lampDark, h: P.lampLit, m: P.stem, M: P.stemDark });
    drawSprite(put, PLANT, L.plant, T - PLANT.h, {
      l: P.leafLit, g: P.leaf, G: P.leafDark, r: P.potLit, p: P.pot, q: P.potDark
    });
    // a pothos vine trailing down the side of the cabinet
    x = L.plant + 1;
    for (i = 0, y = T - 6; i < 28; i++, y++) {
      put(x, y, P.leafDark);
      if (i % 3 === 1) {
        var side = (i / 3) & 1 ? 1 : -1;
        put(x + side, y, P.leaf);
        put(x + side, y - 1, P.leafLit);
      }
      if (i % 5 === 4) x = clamp(x + (r() < 0.5 ? -1 : 1), 1, 4);
    }

    var cat = new Cat(L.cat, T - CAT.h, { bob: albums });

    return {
      back: back,
      plate: plate,
      cats: [cat],
      mid: function (p, f) {
        var playing = albums(), still = reduceMotion ? 3 : f;
        var lit = state.party ? PARTY[f % PARTY.length] : P.screenLit;

        // the crt plays pong for games and a visualizer for albums
        var sx = crt.x + 2, sy = crt.y + 6;
        for (var row = 0; row < 6; row++) rect(p, sx, sy + row, 9, 1, row & 1 ? P.screenAlt : P.screen);
        if (playing) {
          for (var k = 0; k < 5; k++) {
            var bh = reduceMotion ? 2 + (k % 3) : 1 + Math.round((Math.sin(f * 0.9 + k * 1.3) * Math.cos(f * 0.31 + k) * 0.5 + 0.5) * 5);
            for (var j = 0; j < bh; j++) p(sx + k * 2, sy + 5 - j, j === bh - 1 ? P.screenPeak : lit);
          }
        } else {
          var bx = 1 + pingpong(still, 6), by = pingpong(still + 2, 5);
          for (var d = 0; d < 6; d += 2) p(sx + 4, sy + d, P.screenDim);
          rect(p, sx, sy + clamp(by - 1, 0, 4), 1, 2, lit);
          rect(p, sx + 8, sy + clamp(pingpong(still + 3, 5) - 1, 0, 4), 1, 2, lit);
          p(sx + bx, sy + by, P.screenPeak);
        }

        // the record spins while the albums are out
        var a = playing ? f * 0.9 : -0.6;
        p(tt.x + 8 + Math.round(4.5 * Math.cos(a)), tt.y + 3 + Math.round(1.5 * Math.sin(a)), P.vinylLit);
        p(tt.x + 8 - Math.round(4.5 * Math.cos(a)), tt.y + 3 - Math.round(1.5 * Math.sin(a)), P.vinylLit);
        if (playing) {
          line(p, tt.x + 16, tt.y + 3, tt.x + 12, tt.y + 4, P.arm);
          p(tt.x + 11, tt.y + 4, P.spindle);
        } else {
          line(p, tt.x + 17, tt.y + 3, tt.x + 17, tt.y + 5, P.arm);
        }

        var bulb = state.party ? PARTY[(f >> 1) % PARTY.length] : P.bulb;
        if (night || state.party) { p(lamp.x + 3, lamp.y + 4, bulb); p(lamp.x + 4, lamp.y + 4, bulb); }
      },
      top: function (p, f) {
        if (!albums() || reduceMotion) return;
        for (var k = 0; k < 3; k++) {
          var age = (f + k * 4) % 12;
          var nx = tt.x + 5 + k * 3 + Math.round(Math.sin((f + k * 4) * 0.5));
          drawSprite(p, SIGN_NOTE, nx, tt.y - 3 - Math.floor(age / 2), { N: state.party ? PARTY[k] : P.note });
        }
      }
    };
  }

  /* ---------- home: the bulletin board ---------- */

  var CORK = {
    day: palette({ cork: '#c49a6c', corkDark: '#b0875b', corkDeep: '#9d764c', corkLight: '#d3ab7e', hole: '#6e5238' }),
    night: palette({ cork: '#3f3124', corkDark: '#35291e', corkDeep: '#2c2219', corkLight: '#4a3a2b', hole: '#1a130d' })
  };

  function buildBoard(w, h, night) {
    var P = night ? CORK.night : CORK.day, W = night ? SHELF.night : SHELF.day;
    var back = new Bitmap(w, h), put = back.painter(), r = random(1717);
    var x, y, i;

    // cork: speckled granules plus a few clumps
    for (y = 4; y < h - 4; y++) {
      for (x = 4; x < w - 4; x++) {
        var v = r();
        put(x, y, v < 0.12 ? P.corkDark : v < 0.16 ? P.corkLight : v < 0.18 ? P.corkDeep : P.cork);
      }
    }
    for (i = w * h / 60; i > 0; i--) {
      var cx = 4 + Math.floor(r() * (w - 8)), cy = 4 + Math.floor(r() * (h - 8)), c = r() < 0.6 ? P.corkDark : P.corkLight;
      put(cx, cy, c);
      put(cx + 1, cy, c);
      put(cx, cy + 1, c);
    }
    // old pin holes from photos that came and went
    for (i = w * h / 420; i > 0; i--) put(4 + Math.floor(r() * (w - 8)), 4 + Math.floor(r() * (h - 8)), P.hole);
    for (y = 4; y < h - 4; y++) {
      put(4, y, P.corkDeep);
      if (dither(5, y) < 0.5) put(5, y, P.corkDeep);
    }
    for (x = 4; x < w - 4; x++) {
      put(x, 4, P.corkDeep);
      if (dither(x, 5) < 0.5) put(x, 5, P.corkDeep);
    }

    // the frame: lit from the top left, grain on the middle ring
    for (var ring = 0; ring < 4; ring++) {
      for (x = ring; x < w - ring; x++) {
        for (var side = 0; side < 2; side++) {
          y = side ? h - 1 - ring : ring;
          put(x, y, [W.out, side ? W.woodDark : W.woodLit, r() < 0.2 ? W.grain : W.wood, W.woodDark][ring]);
        }
      }
      for (y = ring; y < h - ring; y++) {
        for (side = 0; side < 2; side++) {
          x = side ? w - 1 - ring : ring;
          put(x, y, [W.out, side ? W.woodDark : W.woodLit, r() < 0.2 ? W.grain : W.wood, W.woodDark][ring]);
        }
      }
    }
    [[1, 1, 1, 1], [w - 2, 1, -1, 1], [1, h - 2, 1, -1], [w - 2, h - 2, -1, -1]].forEach(function (k) {
      for (var j = 0; j < 3; j++) {
        put(k[0] + j * k[2], k[1], W.brass);
        put(k[0], k[1] + j * k[3], W.brass);
      }
      put(k[0], k[1], W.brassLit);
    });

    return { back: back };
  }

  /* ---------- views + render loop ---------- */

  var views = [];

  function mountView(v) {
    var size = v.size();
    var round = v.fit === 'floor' ? Math.floor : Math.ceil;
    var w = Math.max(1, round(size.w / v.scale)), h = Math.max(1, round(size.h / v.scale));
    v.canvas.width = w;
    v.canvas.height = h;
    v.canvas.style.width = w * v.scale + 'px';
    v.canvas.style.height = h * v.scale + 'px';
    v.ctx = v.canvas.getContext('2d');
    v.ctx.imageSmoothingEnabled = false;
    v.put = ctxPainter(v.ctx);
    v.scene = v.build(w, h, isNight());
    v.backC = v.scene.back ? v.scene.back.canvas() : null;
    v.frontC = v.scene.front ? v.scene.front.canvas() : null;
    if (v.onMount) v.onMount(v.scene);
    render(v);
  }

  function render(v) {
    var c = v.ctx, s = v.scene, f = state.frame, night = isNight();
    c.clearRect(0, 0, v.canvas.width, v.canvas.height);
    if (v.backC) c.drawImage(v.backC, 0, 0);
    if (s.mid) s.mid(v.put, f, c);
    if (v.frontC) c.drawImage(v.frontC, 0, 0);
    if (s.cats) s.cats.forEach(function (cat) { cat.draw(v.put, f, night); });
    if (s.top) s.top(v.put, f, c);
  }

  function addView(v) {
    v.visible = true;
    views.push(v);
    mountView(v);
    if (v.observe && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) { v.visible = entries[0].isIntersecting; }).observe(v.el);
    }
    if (v.resizeWith && 'ResizeObserver' in window) {
      var last = v.resizeWith.clientWidth, timer;
      new ResizeObserver(function () {
        if (v.resizeWith.clientWidth === last) return;
        last = v.resizeWith.clientWidth;
        clearTimeout(timer);
        timer = setTimeout(function () { mountView(v); }, 120);
      }).observe(v.resizeWith);
    }
    return v;
  }

  function say(v, cat, text) {
    var old = v.el.querySelector('.cat-bubble');
    if (old) old.remove();
    var b = document.createElement('div');
    b.className = 'cat-bubble';
    b.setAttribute('role', 'status');
    b.textContent = text;
    var cx = (cat.x + CAT.w / 2) * v.scale + v.canvas.offsetLeft;
    var cy = (cat.y - (state.party || state.hat ? 6 : 1)) * v.scale + v.canvas.offsetTop;
    b.style.left = cx + 'px';
    b.style.top = cy + 'px';
    v.el.appendChild(b);
    var overflow = b.getBoundingClientRect();
    if (overflow.left < 4) b.style.left = (cx + 4 - overflow.left) + 'px';
    if (overflow.right > window.innerWidth - 4) b.style.left = (cx - (overflow.right - window.innerWidth + 4)) + 'px';
    setTimeout(function () {
      b.classList.add('out');
      setTimeout(function () { b.remove(); }, 400);
    }, 2600);
  }

  function enableCats(v) {
    function catAt(e) {
      var r = v.canvas.getBoundingClientRect();
      var ax = (e.clientX - r.left) / v.scale, ay = (e.clientY - r.top) / v.scale;
      var cats = (v.scene && v.scene.cats) || [];
      for (var i = 0; i < cats.length; i++) if (cats[i].hit(ax, ay)) return cats[i];
      return null;
    }
    v.canvas.addEventListener('click', function (e) {
      var cat = catAt(e);
      if (!cat) return;
      cat.pet(state.frame);
      say(v, cat, pickLine());
      render(v);
    });
    v.canvas.addEventListener('mousemove', function (e) {
      v.canvas.style.cursor = catAt(e) ? 'var(--cursor-pet)' : '';
    });
  }

  function setupWorld() {
    var cv = document.createElement('canvas');
    cv.id = 'world-bg';
    cv.className = 'pixel-canvas';
    cv.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(cv, document.body.firstChild);
    addView({
      el: cv, canvas: cv, scale: 3,
      size: function () { return { w: window.innerWidth, h: window.innerHeight }; },
      build: function (w, h, night) {
        return window.PixelWorld(w, h, {
          night: night, cal: cal, still: reduceMotion, phase: moonPhase(new Date()),
          margin: (window.innerWidth - 900) / 2 / 3, // the content column covers the middle
          cat: function (x, y) { return new Cat(x, y); }
        });
      }
    });
  }

  // what the season leaves on top of the boxes: a 240x7 strip boxes.css tiles along their edges
  function paintTrim() {
    var cv = document.createElement('canvas'), ctx = cv.getContext('2d'), night = isNight(), s = cal.season, seed = 4242, x, i;
    cv.width = 240;
    cv.height = 7;
    function p(px, py, c, w, h) { ctx.fillStyle = c; ctx.fillRect(px, py, w || 1, h || 1); }
    function r() { return (seed = seed * 16807 % 2147483647) / 2147483647; }
    if (s === 'winter') {
      var snow = night ? ['#8fa0b5', '#b9c6d6', '#dbe4ee'] : ['#c3d2e2', '#eaf1f7', '#ffffff'];
      for (x = 0; x < 240; x++) {
        // periods that divide 240, so the drifts meet at the seam
        var u = x * Math.PI / 120, d = Math.min(4, Math.round((Math.sin(u * 4) + Math.sin(u * 2 + 2) * 1.2 + Math.sin(u * 10) * 0.5) * 1.7 + 1.5));
        if (d < 1) continue;
        p(x, 5 - d, snow[2]);
        if (d > 1) p(x, 6 - d, snow[1], 1, d - 1);
        p(x, 5, snow[0]);
        if (d > 2 && x % 7 === 3) p(x, 6, snow[0]);
      }
    } else {
      var c = { spring: ['#e9a6b9', '#f7cbd6', '#c97f97'], summer: ['#6f9a52', '#93b86a', '#4d7440'], fall: ['#d9743a', '#eaa24e', '#a8472c'] }[s];
      for (i = 0; i < 17; i++) {
        x = Math.floor(r() * 234);
        var k = Math.floor(r() * 3);
        if (s === 'summer') {
          var t = 1 + Math.floor(r() * 3);
          p(x, 5 - t, c[k], 1, t + 1);
          p(x + 2, 4 - (t > 1), c[(k + 1) % 3], 1, 2 + (t > 1));
          p(x + 1, 5, c[2]);
          if (r() < 0.3) p(x, 4 - t, '#fff3d6');
        } else {
          p(x, 4, c[k], 3, 1);
          p(x + 1, 3, c[1], 2, 1);
          p(x + (r() < 0.5 ? 0 : 1), 5, c[2], 2, 1);
          if (r() < 0.35) p(x + 4, 5, c[1], 2, 1);
        }
      }
      if (night) {
        ctx.globalCompositeOperation = 'source-atop';
        p(0, 0, 'rgba(18, 18, 30, 0.42)', 240, 7);
      }
    }
    document.documentElement.style.setProperty('--trim', 'url(' + cv.toDataURL() + ')');
  }

  function setupShelf() {
    var box = document.getElementById('fav-case');
    if (!box) return;
    var plaque = box.querySelector('.fav-plaque');
    var art = document.createElement('div');
    art.className = 'fav-art';
    var cv = document.createElement('canvas');
    cv.className = 'pixel-canvas';
    cv.setAttribute('aria-hidden', 'true');
    art.appendChild(cv);
    box.insertBefore(art, box.firstChild);

    function albums() { return box.getAttribute('data-tab') === 'albums'; }

    // planks go wherever the covers actually landed, in 3px art rows
    function shelfRows() {
      var panel = box.querySelector('.fav-panel:not([hidden])'), rows = [];
      if (!panel) return rows;
      Array.prototype.forEach.call(panel.children, function (el) {
        var b = Math.round((panel.offsetTop + el.offsetTop + el.offsetHeight) / 3);
        if (rows.indexOf(b) < 0) rows.push(b);
      });
      return rows.sort(function (a, b) { return a - b; });
    }

    var v = addView({
      el: box, canvas: cv, scale: 3, fit: 'floor', observe: true, resizeWith: box,
      size: function () { return { w: box.clientWidth, h: box.clientHeight }; },
      build: function (w, h, night) { return buildShelf(w, h, night, shelfRows(), albums); },
      onMount: function (scene) {
        var p = scene.plate;
        plaque.style.left = (p.x + 3) * 3 + 'px';
        plaque.style.top = p.y * 3 + 'px';
        plaque.style.width = (p.w - 6) * 3 + 'px';
        plaque.style.height = plaque.style.lineHeight = p.h * 3 + 'px';
        plaque.style.right = plaque.style.bottom = 'auto';
      }
    });
    enableCats(v);
    box.addEventListener('shelfchange', function () { mountView(v); });
  }

  function setupBoard() {
    var board = document.getElementById('board');
    if (!board) return;
    var art = document.createElement('div');
    art.className = 'board-art';
    var cv = document.createElement('canvas');
    cv.className = 'pixel-canvas';
    cv.setAttribute('aria-hidden', 'true');
    art.appendChild(cv);
    board.insertBefore(art, board.firstChild);
    addView({
      el: board, canvas: cv, scale: 3, fit: 'floor', observe: true, resizeWith: board,
      size: function () { return { w: board.clientWidth, h: board.clientHeight }; },
      build: buildBoard
    });
  }

  /* ---------- little extras ---------- */

  function toast(text) {
    var t = document.createElement('div');
    t.className = 'v2-toast';
    t.setAttribute('role', 'status');
    t.textContent = text;
    document.body.appendChild(t);
    setTimeout(function () {
      t.classList.add('out');
      setTimeout(function () { t.remove(); }, 400);
    }, 2400);
  }

  function setupClock() {
    var clock = document.querySelector('.top-header .local-time');
    if (!clock) return;
    clock.title = 'my local time';
    var fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' });
    function update() { clock.textContent = fmt.format(new Date()).toLowerCase() + ' in texas'; }
    update();
    return update;
  }

  function setupKonami() {
    var seq = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a'];
    var pos = 0;
    document.addEventListener('keydown', function (e) {
      var k = (e.key || '').toLowerCase();
      pos = k === seq[pos] ? pos + 1 : k === seq[0] ? 1 : 0;
      if (pos < seq.length) return;
      pos = 0;
      state.party = !state.party;
      document.documentElement.classList.toggle('party', state.party);
      var overlay = document.querySelector('.crt-overlay');
      if (!overlay) {
        overlay = document.createElement('div');
        overlay.className = 'crt-overlay';
        overlay.setAttribute('aria-hidden', 'true');
        document.body.appendChild(overlay);
      }
      toast(state.party ? 'cheat code accepted ✦ party mode on' : 'party mode off. back to work');
      views.forEach(render);
    });
  }

  /* ---------- business mode: same pages, none of the pixel art ---------- */

  // sentence case for headings and nav, with acronyms and names spelled the way people expect
  var PROPER = { edc: 'EDC', vg: 'VG', github: 'GitHub', tiktok: 'TikTok', i: 'I', "i'm": "I'm", "i've": "I've", 'tl;dr': 'TL;DR' };

  function sentenceCase(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), node, first = true;
    while ((node = walker.nextNode())) {
      var text = node.nodeValue.replace(/[a-z][a-z;']*/gi, function (w) {
        var fix = PROPER[w.toLowerCase()];
        return fix && w === w.toLowerCase() ? fix : w;
      });
      if (first && /[a-z]/i.test(text)) {
        text = text.replace(/[a-z]/i, function (c) { return c.toUpperCase(); });
        first = false;
      }
      node.nodeValue = text;
    }
  }

  function setupBusiness() {
    Array.prototype.forEach.call(document.querySelectorAll('.nav-header'), function (h) {
      h.textContent = h.textContent.replace(/—/g, '').trim();
    });
    Array.prototype.forEach.call(document.querySelectorAll('h1, h2, h3, .nav-link, .fav-tab, .case-cta, .back-link, .toc a, .chip-nav a'), sentenceCase);
    var tick = setupClock();
    if (tick) setInterval(tick, 30000);
  }

  /* ---------- boot ---------- */

  // business mode skips the art entirely, so no animation loop runs in the background
  if (document.body.classList.contains('business')) {
    setupBusiness();
    return;
  }

  setupWorld();
  paintTrim();
  setupShelf();
  setupBoard();
  var updateClock = setupClock();
  setupKonami();
  if (cal.holiday === 'birthday' && cal.year > 2026) {
    try {
      if (!sessionStorage.getItem('v2-bday')) {
        sessionStorage.setItem('v2-bday', '1');
        var age = cal.year - 2026;
        setTimeout(function () { toast('happy birthday ethnmz.com ✦ ' + age + (age === 1 ? ' year' : ' years') + ' old today'); }, 800);
      }
    } catch (e) {}
  }

  var lastNight = isNight();
  new MutationObserver(function () {
    if (isNight() === lastNight) return;
    lastNight = isNight();
    paintTrim();
    views.forEach(mountView);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { mountView(views[0]); }, 180);
  });

  setInterval(function () {
    if (updateClock) updateClock();
  }, 30000);

  if (reduceMotion) return;
  var last = 0;
  requestAnimationFrame(function loop(t) {
    if (t - last >= 1000 / FPS) {
      last = t;
      state.frame += 1;
      for (var i = 0; i < views.length; i++) if (views[i].visible) render(views[i]);
    }
    requestAnimationFrame(loop);
  });
})();
