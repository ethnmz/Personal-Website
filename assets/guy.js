// the little guy who lives around the boxes: his body goes behind them and his hands go over the edge.
// on the home page he's inside one instead. avatar.js draws him, this decides where he is and what he's doing.
// a phone has no room beside the boxes, so there he only shows up on pages that save him a spot inside one (.guy-nook, sized in mobile.css)
(function () {
  'use strict';

  // main: beside the box, follows you down the page
  // pinned: stays put on the page, and main hides while it's on screen
  // nook: what he does on a phone, if it isn't main
  var PAGES = {
    '/': { inside: { pose: 'sprawl', face: 'smile', hover: 'happy' } },
    '/about/': { main: { pose: 'lean', face: 'smug', hover: 'smile' } },
    '/portfolio/': { main: { pose: 'plug', face: 'deadpan', hover: 'smile' }, nook: { pose: 'plug', face: 'smile', hover: 'happy', unplugged: 1, view: [298, 124, 826, 990] } },
    '/resume/': { main: { pose: 'climb', face: 'grumpy', hover: 'deadpan' } },
    '/vgm/': { pinned: { pose: 'perch', face: 'vibe', hover: 'smile', extra: 'headphones' }, main: { pose: 'peek', face: 'kitty', hover: 'vibe', extra: 'headphones' } },
    '/edc/': { main: { pose: 'walk', face: 'smile', hover: 'happy', look: [-1, 0], extra: 'headphones' } },
    '/apps/': { main: { pose: 'nap', face: 'sleepy', hover: 'deadpan' } }
  };
  var SIZE = 0.4;

  var page = PAGES[location.pathname.replace(/index\.html$/, '')];
  if (!page || !window.Avatar || document.body.classList.contains('business')) return;

  var root = document.documentElement;
  var container = document.querySelector('.container'), main = document.querySelector('main');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var phone = window.matchMedia('(max-width: 700px)'), hovers = window.matchMedia('(hover: hover)').matches;
  var mouse = null, guys = [];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sketch(o) { return window.Avatar.make(Object.assign({ style: 'cutout', outfit: 'hoodie', build: 'tall' }, o)); }
  function layer(cls, into) {
    var d = document.createElement('div');
    d.className = cls;
    d.setAttribute('aria-hidden', 'true');
    return (into || document.body).appendChild(d);
  }

  function Guy(c, pinned, nook) {
    var g = this, tag = pinned ? ' pinned' : '';
    g.c = c;
    g.pinned = pinned;
    g.nook = nook;
    g.cache = new Map();
    g.lift = 0;
    g.start = Math.random() * 4000;
    g.away = {};
    g.back = layer('guy back' + tag, nook);
    g.front = layer('guy front' + tag, nook);
    g.hit = layer('guy-hit' + tag, nook);
    g.back.appendChild(document.createElement('canvas'));
    g.front.appendChild(document.createElement('canvas'));
    g.meta = sketch({ pose: c.pose, view: c.view, px: 0.05 }).meta;
    if (c.pose === 'walk') g.back.classList.add('walk');
    if (hovers) {
      g.hit.addEventListener('mouseenter', function () { g.over = true; tick(); });
      g.hit.addEventListener('mouseleave', function () { g.over = false; tick(); });
    }
    g.hit.addEventListener('click', function () { g.poke(); });
    if (c.pose === 'peek') {
      g.hide('start', true);
      setTimeout(function () { g.hide('start', false); }, still ? 0 : 450);
    }
  }

  // reasons to be hidden behind the box; he comes back when there are none left
  Guy.prototype.hide = function (why, on) {
    if (on) this.away[why] = 1; else delete this.away[why];
    var ducked = Object.keys(this.away).length > 0;
    [this.back, this.front, this.hit].forEach(function (e) { e.classList.toggle('duck', ducked); });
  };

  Guy.prototype.poke = function () {
    var g = this;
    g.angry = performance.now() + 1500;
    tick();
    if (g.c.pose === 'peek') {
      g.hide('poke', true);
      clearTimeout(g.timer);
      g.timer = setTimeout(function () {
        g.lift = (Math.random() - 0.5) * 0.36;
        g.over = false;
        place();
        g.hide('poke', false);
      }, 1100);
      return;
    }
    [g.back, g.front].forEach(function (e) {
      e.classList.remove('hop');
      void e.offsetWidth; // restart the animation
      e.classList.add('hop');
    });
  };

  Guy.prototype.place = function () {
    var g = this, pose = g.c.pose, m = g.meta, v = m.view, W = v[2] - v[0], H = v[3] - v[1];
    var vw = root.clientWidth, vh = window.innerHeight, box = main.getBoundingClientRect(), narrow = container.getBoundingClientRect().width < 700;
    var px, x, y, w, h;
    if (g.nook) { // the css already decided where and how big, so he just fills it
      var spot = g.nook.getBoundingClientRect();
      g.vh = vh;
      g.gone = !spot.width;
      g.rect = { x: spot.left, y: spot.top, w: spot.width, h: spot.height };
      g.resize(spot.width / W);
      return;
    }
    px = Math.min(SIZE, (vw - box.right - 6) / (v[2] - m.wall), vh * 0.62 / H);
    g.gone = narrow || px < 0.17;
    w = W * px;
    h = H * px;
    x = box.right - (m.wall - v[0]) * px;
    var floor = Math.min(vh, box.bottom), top = main.querySelector('.box').getBoundingClientRect().bottom + 24;
    if (g.pinned) {
      if (g.y === undefined || g.vh !== vh || g.px !== px) g.y = Math.min(vh, box.bottom + scrollY) - h - 24;
      y = g.y - scrollY;
    } else if (pose === 'peek') {
      y = clamp(vh * (0.44 + g.lift) - h * 0.4, Math.max(20, top), floor - h * 0.75);
    } else if (pose === 'climb') {
      var range = root.scrollHeight - vh, p = range > 40 ? clamp(scrollY / range, 0, 1) : 0.25, low = floor - h - 6;
      y = low - p * Math.max(0, low - Math.max(16, top - 60));
    } else if (pose === 'walk') { // out in the open instead of up against the box
      x = box.right + Math.max(8, (vw - box.right - w) / 2);
      y = floor - h - 14;
    } else {
      y = floor - h;
    }
    g.vh = vh;
    g.rect = { x: x, y: y, w: w, h: h };
    g.resize(px);
    var ox = x + (g.pinned ? scrollX : 0), oy = y + (g.pinned ? scrollY : 0), wall = (m.wall - v[0]) * px;
    function put(e, l, t, wide, tall) {
      e.style.cssText = 'left:' + l + 'px;top:' + t + 'px;width:' + wide + 'px;height:' + tall + 'px;--duck:' + (wall - w - 10) + 'px;' + (g.gone ? 'display:none' : '');
    }
    put(g.back, ox, oy, w, h);
    put(g.front, ox, oy, w, h);
    put(g.hit, ox + wall, oy, Math.max(0, w - wall), h);
    g.seen = !g.gone && (!g.pinned || (y < vh - h * 0.45 && y > -h * 0.4));
  };

  Guy.prototype.resize = function (px) {
    if (px === this.px) return;
    this.px = px;
    this.cache.clear();
    this.key = '';
  };

  // drawings are kept, so a loop is only drawn once
  Guy.prototype.frame = function (part, o) {
    var g = this, key = part + JSON.stringify(o), c = g.cache.get(key), ratio = clamp(window.devicePixelRatio || 1, 1, g.nook ? 3 : 2);
    if (c) g.cache.delete(key);
    else c = sketch(Object.assign({}, o, { pose: g.c.pose, extra: g.c.extra, view: g.c.view, unplugged: g.c.unplugged, layer: part, px: g.px * ratio, ratio: ratio }));
    g.cache.set(key, c);
    if (g.cache.size > 40) g.cache.delete(g.cache.keys().next().value);
    return c;
  };

  Guy.prototype.tick = function (now) {
    var g = this, pose = g.c.pose, n = now + g.start, t = 0;
    if (g.gone || g.rect.y > g.vh || g.rect.y + g.rect.h < 0) return;
    var music = !!document.querySelector('.np-disc.playing');
    var face = g.angry > now ? 'grumpy' : g.over ? g.c.hover : g.c.face;
    if (pose === 'climb') t = Math.floor(scrollY / 60) % 2;
    else if (still) t = 0;
    else if (pose === 'perch') t = Math.floor(n / (music ? 115 : 170)) % 16; // a little quicker when the song is on
    else if (pose === 'plug') t = Math.floor(n / 600) % 2;

    var o = { t: t, seed: still || /perch|walk/.test(pose) ? 0 : Math.floor(n / 400) % 3 }, f = Object.assign({ face: face }, o), open = !/sleepy|happy|vibe/.test(face);
    if (music && pose === 'perch') f.music = 1;
    if (open && !still && pose !== 'walk' && n % 4700 > 4560) {
      f.blink = 1;
    } else if (g.c.look && !g.over && face === g.c.face) {
      f.look = g.c.look; // busy with something, until you hover
    } else if (open && mouse && !still) {
      var look = [
        clamp(Math.round((mouse[0] - g.rect.x - g.rect.w * 0.5) / 220), -1, 1) * (g.meta.flip ? -1 : 1),
        clamp(Math.round((mouse[1] - g.rect.y - g.rect.h * 0.25) / 200), -1, 1)
      ];
      if (look[0] || look[1]) f.look = look;
    }

    var key = JSON.stringify(f);
    if (key === g.key) return;
    g.key = key;
    [[g.back, g.frame('body', f)], [g.front, g.frame('hands', /perch|walk/.test(pose) ? {} : o)]].forEach(function (p) {
      var c = p[0].firstChild, art = p[1];
      if (c.width !== art.width || c.height !== art.height) {
        c.width = art.width;
        c.height = art.height;
      }
      var ctx = c.getContext('2d');
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(art, 0, 0);
    });
  };

  /* ---------- on his stomach in the welcome box, lit up by the laptop ---------- */

  // screen colors: dusty ones that sit with the tan and red of the site, in an order where neighbors look good together
  var LIGHTS = [[232, 191, 102], [226, 146, 104], [214, 116, 122], [176, 128, 168], [122, 152, 192], [138, 182, 160]];
  function light(t) {
    var n = LIGHTS.length, i = Math.floor(t), f = t - i, a = LIGHTS[i % n], b = LIGHTS[(i + 1) % n];
    f = f * f * (3 - 2 * f);
    return a.map(function (v, k) { return v + (b[k] - v) * f; });
  }
  function css(c, alpha, cream) {
    return 'rgba(' + c.map(function (v, k) { return Math.round(v + ([255, 243, 220][k] - v) * (cream || 0)); }).join(',') + ',' + alpha + ')';
  }

  // the things he's into, on a 64 square: [color, path], or [color, path, line width] for lines.
  // the stickers are from the old photo board: { gif, wide, tall, the box the character sits in }
  var THINGS = [
    // video games
    [['#d5544c', 'M18 17C23 15 27 18 32 18 37 18 42 15 47 17 55 20 60 33 61 44 62 53 55 56 50 51L43 43C36 44 28 44 21 43L14 51C9 56 2 53 3 44 4 33 9 20 18 17Z'], ['#f6ead6', 'M17.5 23.5L22.5 23.3 22.7 27.8 27.2 27.7 27.4 32.6 22.8 32.8 22.9 37.3 17.9 37.4 17.8 33 13.3 33 13.1 28.1 17.6 28Z'], ['#f0b64a', 'M44 22.4a3.3 3.3 0 1 0 .1 0ZM44 32.6a3.3 3.3 0 1 0 .1 0Z'], ['#9fd0b9', 'M38.8 27.5a3.3 3.3 0 1 0 .1 0ZM49.2 27.3a3.3 3.3 0 1 0 .1 0Z']],
    { gif: 'star', w: 249, h: 249, box: [0, 0, 249, 249] },
    // listening to music
    [['#3f9a8f', 'M9 40C6 18 17 6 32 6 47 6 58 18 55 40L48 39C50 23 43 13 32 13 21 13 14 23 16 39Z'], ['#e9a13b', 'M8 34C12 32 18 33 19 36L20 53C20 57 13 58 10 56 4 52 3 37 8 34ZM56 34C61 37 60 52 54 56 51 58 44 57 44 53L45 36C46 33 52 32 56 34Z']],
    { gif: 'kirby', w: 200, h: 200, box: [16, 4, 200, 168] },
    // reading
    [['#3f7f66', 'M3 15L30 17 33 17 60 14 62 51 34 55 31 55 2 52Z'], ['#f8eed9', 'M7 13C15 10 25 11 31 16L31 50C24 45 15 45 7 47Z'], ['#eadcc0', 'M57 12C49 9 39 10 33 16L33 50C40 45 49 44 58 46Z'], ['#b9a788', 'M12 20.5L26 23M12 28L26 30.5M12 35.5L26 38M38 23.5L52 20M38 31L52 27.5M38 38.5L52 35', 2.6]],
    // web design
    [['#5f7bd0', 'M6 11L57 10C59 10 60 11 60 13L61 51C61 53 60 54 58 54L7 55C5 55 4 54 4 52L3 14C3 12 4 11 6 11Z'], ['#41579f', 'M6 11L57 10C59 10 60 11 60 13L60.2 20 3.2 21 3 14C3 12 4 11 6 11Z'], ['#f6ead6', 'M10 13.6a2.2 2.2 0 1 0 .1 0ZM17 13.5a2.2 2.2 0 1 0 .1 0Z'], ['#ffe29a', 'M22 29L14 37 22 46M42 29L50 37 42 45M35 27L29 48', 4.4]],
    { gif: 'sonic', w: 249, h: 249, box: [39, 64, 209, 248] },
    // politics, the international half
    [['#4c93c9', 'M32 6C47 5 58 17 58 32 58 47 47 58 32 58 17 58 6 47 6 32 6 17 17 7 32 6Z'], ['#8cbf6a', 'M14 17C20 10 28 9 33 11 34 15 29 17 30 20 27 24 21 23 20 28 18 33 11 31 8 28 9 24 11 20 14 17ZM24 34C30 32 36 36 37 40 35 45 30 47 29 53 25 53 24 47 22 44 19 41 20 36 24 34ZM42 17C48 17 54 23 56 29 55 35 52 38 48 36 47 32 42 32 41 27 39 23 39 19 42 17Z']],
    // video game music
    [['#c9496b', 'M22 12L52 6 52 44C52 50 46 54 41 53 36 52 35 46 39 42 41 40 44 40 46 40L46 19 28 23 28 51C28 57 22 61 17 60 12 59 11 53 15 49 17 47 20 47 22 47Z']],
    { gif: 'mario', w: 256, h: 152, box: [0, 0, 116, 152] },
    // psychology
    [['#ec93a2', 'M31 10C26 5 17 7 16 13 9 14 6 21 9 26 4 30 5 39 11 42 11 50 20 55 26 52 28 55 31 55 32 53 33 55 37 55 39 52 45 55 53 50 53 42 59 39 60 30 55 26 58 21 55 14 48 13 47 7 37 5 31 10Z'], ['#c7607a', 'M32 12L32 51M16 14C20 14 22 17 21 20M10 27C15 24 20 27 19 32M12 41C16 42 18 38 22 39 25 40 25 44 23 46M25 25C28 26 29 29 27 32M48 14C44 15 43 18 45 21M55 27C50 25 45 28 46 33M52 41C48 42 46 38 42 40M39 25C36 27 36 30 38 32', 2.8]],
    // being organized
    [['#b5794a', 'M12 9L51 8 53 59 13 60Z'], ['#f8eed9', 'M17 14L47 13 48 54 18 55Z'], ['#8c929c', 'M24 5L40 5 41 14 23 15Z'], ['#4f9d62', 'M21 24L24 27.5 29 20.5M21 35L24 38.5 29 31.5M21 46L24 49.5 29 42.5', 3.4], ['#b9a788', 'M34 25L43 24.6M34 36L43 35.6M34 47L41 46.7', 3]],
    { gif: 'dog', w: 180, h: 200, box: [0, 0, 165, 200] },
    // more video games
    [['#8f86c9', 'M17 4L46 3C49 3 51 5 51 8L52 50C52 57 48 61 43 61L20 61C15 61 13 59 13 55L13 8C13 5 14 4 17 4Z'], ['#4c4675', 'M19 10L45 9 46 31 19 32Z'], ['#b9cf6d', 'M24 14L40.5 13.4 41 27 24 27.6Z'], ['#f6ead6', 'M22 38L26 38 26 42 30 42 30 46 26 46 26 50 22 50 22 46 18 46 18 42 22 42Z'], ['#e0607a', 'M44 37a3 3 0 1 0 .1 0ZM37.5 42.5a3 3 0 1 0 .1 0Z']],
    // more music
    [['#e0ae3c', 'M5 15L58 13C60 13 61 14 61 16L62 49C62 51 61 52 59 52L7 53C5 53 4 52 4 50L3 18C3 16 4 15 5 15Z'], ['#f6ead6', 'M9 19L55 18 56 41 10 42Z'], ['#d5544c', 'M9 19L55 18 55.2 22.4 9.2 23.4Z'], ['#5a4632', 'M17 27L47 26 47 37 17 38Z'], ['#f6ead6', 'M24.5 28.7a3.6 3.6 0 1 0 .1 0ZM40 28.2a3.6 3.6 0 1 0 .1 0Z'], ['#b78726', 'M17 53L20 45 44 44 48 52Z']],
    // politics, the domestic half
    [['#bf9a58', 'M9 31L55 30 56 51 8 52Z'], ['#ecd6a4', 'M21 23C21 11 26 7 31 6L31 1 34 1 34 6C39 7 43 11 43 22ZM6 34L32 21 58 33 58 36 6 37ZM12 38L17 38 17 50 12 50ZM23 38L28 38 28 50 23 50ZM36 37.6L41 37.6 41 50 36 50ZM47 37.4L52 37.4 52 50 47 50ZM5 50L59 49 60 57 4 58Z']]
  ];
  // the ways things fly out, from behind the lid to where they fade: [start x, y, end x, y].
  // back to back ones go different ways, and the paths fan apart so nothing bumps into anything
  var WAYS = [[352, 740, 348, 420], [292, 772, -80, 668], [262, 700, 44, 432], [298, 806, -50, 806], [290, 700, 196, 410], [276, 736, -80, 534]];
  var FLIGHT = 6000, EVERY = 1150, SIZE_OF_THING = 86;

  function lounge(spot, c) {
    var view, W, H, back = document.createElement('canvas'), me = document.createElement('canvas'), dye = document.createElement('canvas');
    var parts = {}, icons = [], glow, tinted = document.createElement('canvas'), px = 0, ratio = 1, over = false, angry = 0, last = 0, seen = true;
    spot.appendChild(back);
    var stickers = THINGS.map(function (thing) { // real images, so the gifs keep moving
      if (!thing.gif) return null;
      var e = document.createElement('img');
      e.alt = '';
      e.draggable = false;
      e.src = '/media/board/sticker-' + thing.gif + '.gif';
      if (still) e.onload = function () { draw(performance.now()); };
      else spot.appendChild(e);
      return e;
    });
    spot.appendChild(me);

    function part(o) {
      var key = JSON.stringify(o);
      return parts[key] || (parts[key] = sketch(Object.assign({ pose: c.pose, view: view, px: px * ratio, ratio: ratio }, o)));
    }
    function size() {
      var wide = spot.clientWidth, r = clamp(window.devicePixelRatio || 1, 1, 2);
      if (!wide) return;
      var left = wide < 460 ? -30 : -132; // less room for floating things on a phone, so he can stay bigger
      if (view && view[0] === left && wide / W === px && r === ratio) return;
      view = [left, 356, 1424, 912];
      W = view[2] - view[0];
      H = view[3] - view[1];
      spot.style.aspectRatio = W + ' / ' + H;
      px = wide / W;
      ratio = r;
      parts = {};
      var a = part({ face: c.face });
      [back, me, dye].forEach(function (e) { e.width = a.width; e.height = a.height; });
      shape();
      icons = THINGS.map(function (thing, i) {
        if (thing.gif) {
          var k = thing.k = SIZE_OF_THING * px / Math.max(thing.box[2] - thing.box[0], thing.box[3] - thing.box[1]);
          stickers[i].style.width = thing.w * k + 'px';
          stickers[i].style.height = thing.h * k + 'px';
          return stickers[i];
        }
        var e = document.createElement('canvas'), x = e.getContext('2d'), n = Math.ceil(SIZE_OF_THING * px * ratio * 1.15);
        e.width = e.height = n;
        x.scale(n / 64, n / 64);
        x.lineCap = x.lineJoin = 'round';
        thing.forEach(function (p) {
          x.fillStyle = x.strokeStyle = p[0];
          x.lineWidth = p[2] || 0;
          x[p[2] ? 'stroke' : 'fill'](new Path2D(p[1]));
        });
        return e;
      });
    }
    // where the screen's light goes. every bit of the screen shines forward and less to the sides, so none of it ends up behind the lid
    function shape() {
      var cell = 12, w = Math.ceil(W / cell), h = Math.ceil(H / cell), v = [], top = 0, i, k;
      for (i = 0; i < w * h; i++) {
        var X = view[0] + (i % w + 0.5) * cell, Y = view[1] + (Math.floor(i / w) + 0.5) * cell, sum = 0;
        for (k = 0; k < 10; k++) {
          var dx = X - (446 - 43 * k / 9), dy = Y - (896 - 172 * k / 9), d = Math.max(10, Math.hypot(dx, dy));
          sum += Math.max(0, (dx * 0.972 - dy * 0.234) / d) / d / (1 + d * d / 40000);
        }
        var fade = clamp(1 - Math.hypot(X - 425, Y - 810) / 400, 0, 1);
        v.push(sum * fade * fade * (3 - 2 * fade));
        top = Math.max(top, v[i]);
      }
      glow = document.createElement('canvas');
      glow.width = tinted.width = w;
      glow.height = tinted.height = h;
      var x = glow.getContext('2d'), data = x.createImageData(w, h);
      v.forEach(function (n, i) { data.data[i * 4 + 3] = 255 * n / top; });
      x.putImageData(data, 0, 0);
    }
    // light landing on him: one color up close, the next one farther out
    function spread(x, far, stops) {
      var s = me.width / W, cx = (440 - view[0]) * s, cy = (800 - view[1]) * s, q = x.createRadialGradient(cx, cy, 40 * s, cx, cy, far * s);
      stops.forEach(function (v) { q.addColorStop(v[0], v[1]); });
      x.fillStyle = q;
      x.fillRect(0, 0, me.width, me.height);
    }
    function shine(x, layer, far, stops, mode, alpha) {
      var d = dye.getContext('2d');
      d.globalCompositeOperation = 'copy';
      d.drawImage(part({ layer: layer }), 0, 0);
      d.globalCompositeOperation = 'source-in';
      spread(d, far, stops);
      x.globalCompositeOperation = mode;
      x.globalAlpha = alpha;
      x.drawImage(dye, 0, 0);
      x.globalCompositeOperation = 'source-over';
      x.globalAlpha = 1;
    }
    // the light edge he gets at night, same as on the other pages
    function edge() {
      if (parts.edge) return parts.edge;
      var e = document.createElement('canvas'), x = e.getContext('2d'), a = part({ face: c.face });
      e.width = me.width;
      e.height = me.height;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { x.drawImage(a, d[0] * ratio, d[1] * ratio); });
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = '#e9dcc0';
      x.fillRect(0, 0, e.width, e.height);
      return (parts.edge = e);
    }

    // the glow, and everything floating out from behind the left side of the screen
    function drawBack(now) {
      var x = back.getContext('2d'), s = back.width / W, t = still ? 0.4 : now / 2600, night = document.body.classList.contains('dark');
      var d = tinted.getContext('2d');
      d.globalCompositeOperation = 'copy';
      d.drawImage(glow, 0, 0);
      d.globalCompositeOperation = 'source-in';
      d.fillStyle = css(light(t), 1);
      d.fillRect(0, 0, tinted.width, tinted.height);
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, back.width, back.height);
      x.imageSmoothingQuality = 'high';
      x.globalAlpha = night ? 0.5 : 0.62;
      x.drawImage(tinted, 0, 0, tinted.width * 12 * s, tinted.height * 12 * s);
      x.globalAlpha = 1;
      stickers.forEach(function (e) { if (e) e.style.visibility = 'hidden'; });
      var clock = still ? EVERY * 8.6 : now + EVERY * 2;
      for (var i = Math.floor(clock / EVERY); i >= 0; i--) {
        var u = (clock - i * EVERY) / FLIGHT;
        if (u >= 1) break;
        var which = i % icons.length, icon = icons[which], thing = THINGS[which], way = WAYS[i % WAYS.length], squeeze = view[0] < -100 ? 1 : 0.72;
        // quick off the screen, then it slows down and floats
        var far = 1 - Math.pow(1 - u, 3), grow = Math.min(1, u / 0.18), big = 0.2 + 0.8 * grow * (2 - grow), side = i % 2 ? 1 : -1;
        var ix = way[0] + (285 + (way[2] - 285) * squeeze - way[0]) * far + Math.sin(u * 8 + i) * 6, iy = way[1] + (way[3] - way[1]) * far + Math.sin(u * 10 + i * 2) * 7 * far;
        var tilt = side * 0.8 * (1 - far) + Math.sin(u * 7 + i * 1.7) * 0.12, see = clamp((1 - u) / 0.18, 0, 1);
        if (thing.gif) {
          var mx = (thing.box[0] + thing.box[2]) / 2 * thing.k, my = (thing.box[1] + thing.box[3]) / 2 * thing.k;
          if (still) {
            x.setTransform(ratio, 0, 0, ratio, (ix - view[0]) * s, (iy - view[1]) * s);
            x.globalAlpha = see;
            if (icon.complete && icon.naturalWidth) x.drawImage(icon, -mx, -my, thing.w * thing.k, thing.h * thing.k);
          } else {
            icon.style.visibility = '';
            icon.style.opacity = see;
            icon.style.transform = 'translate(' + (ix - view[0]) * px + 'px,' + (iy - view[1]) * px + 'px) rotate(' + tilt + 'rad) scale(' + big + ') translate(' + -mx + 'px,' + -my + 'px)';
          }
          continue;
        }
        x.setTransform(s, 0, 0, s, (ix - view[0]) * s, (iy - view[1]) * s);
        x.rotate(tilt);
        x.globalAlpha = see;
        x.drawImage(icon, -SIZE_OF_THING * big / 2, -SIZE_OF_THING * big / 2, SIZE_OF_THING * big, SIZE_OF_THING * big);
      }
      x.globalAlpha = 1;
    }
    function drawMe(now) {
      var x = me.getContext('2d'), t = still ? 0.4 : now / 2600, A = light(t), Z = light(t + 1);
      var face = { face: angry > now ? 'grumpy' : over ? c.hover : c.face };
      if (!still && !/happy/.test(face.face) && now % 4700 > 4540) face.blink = 1;
      else if (!/happy/.test(face.face)) face.look = over ? [0, 0] : [-1, 1];
      x.clearRect(0, 0, me.width, me.height);
      if (document.body.classList.contains('dark')) x.drawImage(edge(), 0, 0);
      x.drawImage(part(face), 0, 0);
      shine(x, 'light', 440, [[0, css(A, 0.95)], [0.55, css(Z, 0.55)], [1, css(Z, 0)]], 'overlay', 1);
      shine(x, 'rim', 410, [[0, css(A, 1, 0.5)], [0.6, css(Z, 0.85, 0.35)], [1, css(Z, 0)]], 'source-over', 0.75);
    }
    function draw(now) {
      size();
      if (!px) return;
      drawBack(now);
      drawMe(now);
    }

    spot.addEventListener('mouseenter', function () { over = true; });
    spot.addEventListener('mouseleave', function () { over = false; });
    spot.addEventListener('click', function () {
      angry = performance.now() + 1500;
      me.classList.remove('hop');
      void me.offsetWidth;
      me.classList.add('hop');
      if (still) { draw(performance.now()); setTimeout(function () { draw(performance.now()); }, 1600); }
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(function (e) { seen = e[e.length - 1].isIntersecting; }).observe(spot);
    draw(performance.now());
    if (still) {
      window.addEventListener('resize', function () { draw(performance.now()); });
      new MutationObserver(function () { draw(performance.now()); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return;
    }
    requestAnimationFrame(function loop(now) {
      requestAnimationFrame(loop);
      if (!seen) return;
      if (now - last > 70) { // he only needs a few frames a second, the floating things need all of them
        last = now;
        draw(now);
      } else if (px) drawBack(now);
    });
  }

  if (page.inside) {
    var spot = document.querySelector('.guy-spot');
    if (spot) lounge(spot, page.inside);
    return;
  }

  function place() {
    guys.forEach(function (g) { g.place(); });
    var busy = guys.some(function (g) { return g.pinned && g.seen; });
    guys.forEach(function (g) { if (!g.pinned) g.hide('elsewhere', busy); });
  }
  function tick() {
    if (document.hidden) return;
    var now = performance.now();
    guys.forEach(function (g) { g.tick(now); });
  }
  var queued = 0;
  function soon() {
    if (!queued) queued = requestAnimationFrame(function () { queued = 0; place(); tick(); });
  }

  function start() {
    guys.forEach(function (g) { [g.back, g.front, g.hit].forEach(function (e) { e.remove(); }); });
    guys = [];
    if (phone.matches) {
      var nook = document.querySelector('.guy-nook');
      if (nook) guys.push(new Guy(page.nook || page.main, false, nook));
    } else {
      if (page.pinned) guys.push(new Guy(page.pinned, true));
      if (page.main) guys.push(new Guy(page.main, false));
    }
    place();
    tick();
  }
  phone.addEventListener('change', start); // turning the phone sideways can switch between the two

  window.addEventListener('scroll', soon, { passive: true });
  window.addEventListener('resize', soon);
  window.addEventListener('load', soon);
  window.addEventListener('mousemove', function (e) { mouse = [e.clientX, e.clientY]; }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(soon).observe(main);
  start();
  setInterval(tick, page.pinned ? 40 : 120);
})();
