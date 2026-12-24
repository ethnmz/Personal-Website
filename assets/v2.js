(function () {
  'use strict';

  var FPS = 8;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var state = { party: false, frame: 0 };

  function isNight() { return document.body.classList.contains('dark'); }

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
    this.seed = Math.floor(Math.random() * 97);
  }
  Cat.prototype.part = function (put, s, ox, oy, colors) {
    var x = this.flip ? this.x + (CAT.w - ox - s.w) : this.x + ox;
    drawSprite(put, s, x, this.y + oy, colors, this.flip);
  };
  Cat.prototype.draw = function (put, f, night) {
    var c = night ? CAT_COLORS.night : CAT_COLORS.day;
    var closed = !reduceMotion && (f + this.seed) % 43 === 0;
    var tail = reduceMotion ? 0 : [0, 1, 0, 2][Math.floor((f + this.seed) / 9) % 4];
    this.part(put, TAILS[tail], 0, 6, c);
    this.part(put, closed ? CAT_CLOSED : CAT, 0, 0, c);
    var hat = state.party ? 'party' : state.hat;
    if (hat) {
      var H = HATS[hat];
      this.part(put, H.s, H.ox, H.oy, hat === 'party' ? c : HAT_COLORS[night ? 'night' : 'day']);
    }
  };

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

  /* ---------- views + render loop ---------- */

  var views = [];

  function mountView(v) {
    var size = v.size();
    var w = Math.max(1, Math.ceil(size.w / v.scale)), h = Math.max(1, Math.ceil(size.h / v.scale));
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
    return v;
  }

  // the pixel lake, only on the pages that load world.js
  function setupWorld() {
    var cv = document.createElement('canvas');
    cv.id = 'world-bg';
    cv.className = 'pixel-canvas';
    cv.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(cv, document.body.firstChild);
    return addView({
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

  // what the season leaves on top of the boxes: a 240x7 strip boxes.css tiles along their edges. nothing in winter
  function paintTrim() {
    if (cal.season === 'winter') return;
    var cv = document.createElement('canvas'), ctx = cv.getContext('2d'), night = isNight(), s = cal.season, seed = 4242, x, i;
    cv.width = 240;
    cv.height = 7;
    function p(px, py, c, w, h) { ctx.fillStyle = c; ctx.fillRect(px, py, w || 1, h || 1); }
    function r() { return (seed = seed * 16807 % 2147483647) / 2147483647; }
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
    document.documentElement.style.setProperty('--trim', 'url(' + cv.toDataURL() + ')');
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

  var world = window.PixelWorld ? setupWorld() : null;
  paintTrim();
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
  if (world) window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { mountView(world); }, 180);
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
