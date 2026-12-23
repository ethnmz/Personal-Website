// the little guy who lives around the boxes: his body goes behind them and his hands go over the edge.
// avatar.js draws him, this decides where he is and what he's doing
(function () {
  'use strict';

  // main: beside the box, follows you down the page
  // pinned: stays put on the page, and main hides while it's on screen
  var PAGES = {
    '/': { pinned: { pose: 'hang', face: 'smile', hover: 'happy' } },
    '/about/': { main: { pose: 'lean', face: 'smug', hover: 'smile' } },
    '/portfolio/': { main: { pose: 'plug', face: 'deadpan', hover: 'smile' } },
    '/resume/': { main: { pose: 'climb', face: 'grumpy', hover: 'deadpan' } },
    '/vgm/': { pinned: { pose: 'perch', face: 'happy', hover: 'kitty' }, main: { pose: 'peek', face: 'kitty', hover: 'happy' } },
    '/edc/': { main: { pose: 'phone', face: 'smile', hover: 'happy', look: [1, 1] } },
    '/apps/': { main: { pose: 'nap', face: 'sleepy', hover: 'deadpan' } }
  };
  var SIZE = 0.4;

  var page = PAGES[location.pathname.replace(/index\.html$/, '')];
  if (!page || !window.Avatar || document.body.classList.contains('business')) return;

  var root = document.documentElement;
  var container = document.querySelector('.container'), main = document.querySelector('main'), aside = document.querySelector('aside');
  var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var mouse = null, guys = [];

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function sketch(o) { return window.Avatar.make(Object.assign({ style: 'cutout', outfit: 'hoodie', build: 'tall' }, o)); }
  function layer(cls) {
    var d = document.createElement('div');
    d.className = cls;
    d.setAttribute('aria-hidden', 'true');
    return document.body.appendChild(d);
  }

  function Guy(c, pinned) {
    var g = this, tag = pinned ? ' pinned' : '';
    g.c = c;
    g.pinned = pinned;
    g.cache = new Map();
    g.lift = 0;
    g.start = Math.random() * 4000;
    g.away = {};
    g.back = layer('guy back' + tag);
    g.front = layer('guy front' + tag);
    g.hit = layer('guy-hit' + tag);
    g.back.appendChild(document.createElement('canvas'));
    g.front.appendChild(document.createElement('canvas'));
    g.meta = sketch({ pose: c.pose, px: 0.05 }).meta;
    g.hit.addEventListener('mouseenter', function () { g.over = true; tick(); });
    g.hit.addEventListener('mouseleave', function () { g.over = false; tick(); });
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
    if (pose === 'hang') {
      var boxes = aside.querySelectorAll('.box'), last = boxes[boxes.length - 1].getBoundingClientRect();
      px = Math.min(SIZE, last.width / W);
      w = W * px;
      h = H * px;
      x = last.left + (last.width - w) / 2;
      y = last.bottom - (m.ceil - v[1]) * px;
      g.gone = narrow || box.bottom - last.bottom < h - 20;
    } else {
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
      } else {
        y = floor - h;
      }
    }
    g.vh = vh;
    g.rect = { x: x, y: y, w: w, h: h };
    if (px !== g.px) {
      g.px = px;
      g.cache.clear();
      g.key = '';
    }
    var ox = x + (g.pinned ? scrollX : 0), oy = y + (g.pinned ? scrollY : 0), wall = pose === 'hang' ? 0 : (m.wall - v[0]) * px, head = pose === 'hang' ? 20 : 0;
    function put(e, l, t, wide, tall) {
      e.style.cssText = 'left:' + l + 'px;top:' + t + 'px;width:' + wide + 'px;height:' + tall + 'px;--duck:' + (wall - w - 10) + 'px;' + (g.gone ? 'display:none' : '');
    }
    put(g.back, ox, oy, w, h);
    put(g.front, ox, oy, w, h);
    put(g.hit, ox + wall, oy + head, Math.max(0, w - wall), Math.max(0, h - head));
    g.seen = !g.gone && (!g.pinned || (y < vh - h * 0.45 && y > -h * 0.4));
  };

  // drawings are kept, so a loop is only drawn once
  Guy.prototype.frame = function (part, o) {
    var g = this, key = part + JSON.stringify(o), c = g.cache.get(key), ratio = clamp(window.devicePixelRatio || 1, 1, 2);
    if (c) g.cache.delete(key);
    else c = sketch(Object.assign({}, o, { pose: g.c.pose, layer: part, px: g.px * ratio, ratio: ratio }));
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
    else if (pose === 'perch') t = Math.floor(n / (music ? 250 : 620)) % 4;
    else if (pose === 'hang') t = Math.floor(n / (g.over ? 220 : 480)) % 4;
    else if (pose === 'plug') t = Math.floor(n / 600) % 2;

    var o = { t: t, seed: still ? 0 : Math.floor(n / 400) % 3 }, f = Object.assign({ face: face }, o), open = !/sleepy|happy/.test(face);
    if (music && pose === 'perch') f.music = 1;
    if (open && !still && n % 4700 > 4560) {
      f.blink = 1;
    } else if (g.c.look && !g.over && face === g.c.face) {
      f.look = g.c.look; // busy with something, until you hover
    } else if (open && mouse && !still) {
      var look = [
        clamp(Math.round((mouse[0] - g.rect.x - g.rect.w * 0.5) / 220), -1, 1),
        clamp(Math.round((mouse[1] - g.rect.y - g.rect.h * 0.25) / 200), -1, 1)
      ];
      if (look[0] || look[1]) f.look = look;
    }

    var key = JSON.stringify(f);
    if (key === g.key) return;
    g.key = key;
    [[g.back, g.frame('body', f)], [g.front, g.frame('hands', o)]].forEach(function (p) {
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

  if (page.pinned) guys.push(new Guy(page.pinned, true));
  if (page.main) guys.push(new Guy(page.main, false));
  window.addEventListener('scroll', soon, { passive: true });
  window.addEventListener('resize', soon);
  window.addEventListener('load', soon);
  window.addEventListener('mousemove', function (e) { mouse = [e.clientX, e.clientY]; }, { passive: true });
  if ('ResizeObserver' in window) new ResizeObserver(soon).observe(main);
  place();
  tick();
  setInterval(tick, 120);
})();
