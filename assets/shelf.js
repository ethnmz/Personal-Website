// the favorites cabinet on the about page, drawn in the same flat cut-out style as avatar.js.
// it draws the wood around wherever the covers land. the colors are in about/index.njk
(function () {
  'use strict';
  var box = document.getElementById('fav-case');
  if (!box || document.body.classList.contains('business')) return;

  var TOP = 1; // where the top board starts, px from the top of the case
  var ids = 0, seed = 7;
  function r() { return (seed = seed * 16807 % 2147483647) / 2147483647; }
  function n(v) { return Math.round(v * 10) / 10; }

  /* ---------- scissors ---------- */

  // a smooth cut through points; a 1 in third place keeps that corner sharp
  function cut(p) {
    var L = p.length, d = 'M' + n(p[0][0]) + ' ' + n(p[0][1]);
    for (var i = 0; i < L; i++) {
      var a = p[(i - 1 + L) % L], b = p[i], c = p[(i + 1) % L], e = p[(i + 2) % L];
      var x1 = b[2] ? b[0] : b[0] + (c[0] - a[0]) / 6, y1 = b[2] ? b[1] : b[1] + (c[1] - a[1]) / 6;
      var x2 = c[2] ? c[0] : c[0] - (e[0] - b[0]) / 6, y2 = c[2] ? c[1] : c[1] - (e[1] - b[1]) / 6;
      d += 'C' + [x1, y1, x2, y2, c[0], c[1]].map(n).join(' ');
    }
    return d + 'Z';
  }
  // a rectangle nobody used a ruler for
  function slab(x, y, w, h, c, j) {
    j = j === undefined ? 1 : j; c = Math.min(c, w / 2, h / 2);
    function k() { return (r() - 0.5) * 2 * j; }
    var a = [x + k(), y + k()], b = [x + w + k(), y + k()], d = [x + w + k(), y + h + k()], e = [x + k(), y + h + k()];
    return 'M' + n(a[0] + c) + ' ' + n(a[1]) + 'L' + n(b[0] - c) + ' ' + n(b[1]) + 'Q' + n(b[0]) + ' ' + n(b[1]) + ' ' + n(b[0]) + ' ' + n(b[1] + c) + 'L' + n(d[0]) + ' ' + n(d[1] - c) + 'Q' + n(d[0]) + ' ' + n(d[1]) + ' ' + n(d[0] - c) + ' ' + n(d[1]) + 'L' + n(e[0] + c) + ' ' + n(e[1]) + 'Q' + n(e[0]) + ' ' + n(e[1]) + ' ' + n(e[0]) + ' ' + n(e[1] - c) + 'L' + n(a[0]) + ' ' + n(a[1] + c) + 'Q' + n(a[0]) + ' ' + n(a[1]) + ' ' + n(a[0] + c) + ' ' + n(a[1]) + 'Z';
  }
  function fill(d, c, more) { return '<path d="' + d + '" fill="' + c + '"' + (more || '') + '/>'; }
  function pen(d, c, w, more) { return '<path d="' + d + '" fill="none" stroke="' + c + '" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round"' + (more || '') + '/>'; }
  // a shape with its shadow side, the shadow never leaks out
  function piece(d, c, shade, sc) { var id = 'sh' + (++ids); return '<clipPath id="' + id + '"><path d="' + d + '"/></clipPath>' + fill(d, c) + fill(shade, sc, ' clip-path="url(#' + id + ')"'); }

  /* ---------- the wood ---------- */

  function cabinet(W, H, rows) {
    seed = 7;
    var s = '', base = rows.length ? rows[rows.length - 1] : H - 44, i, y;
    s += '<rect x="9" y="' + (TOP + 6) + '" width="' + (W - 18) + '" height="' + (base - TOP) + '" fill="var(--back)"/>';
    function under(y) { return fill(cut([[10, y, 1], [W - 10, y, 1], [W - 10, y + 7, 1], [W * 0.7, y + 9], [W * 0.35, y + 7], [10, y + 9, 1]]), 'var(--back-shade)'); }
    s += under(TOP + 12);
    rows.slice(0, -1).forEach(function (b) {
      s += under(b + 9) + piece(slab(12, b, W - 24, 11, 2, 0.8), 'var(--wood-lit)', slab(8, b + 6, W - 16, 9, 1, 0.8), 'var(--wood-shade)');
    });
    // sides
    [4, W - 18].forEach(function (x, k) {
      s += piece(slab(x, TOP + 6, 14, H - TOP - 14, 2), 'var(--wood)', slab(x + (k ? 9 : 10), TOP, 9, H, 1), 'var(--wood-shade)');
    });
    // feet, base, top board
    [14, W - 40].forEach(function (x) { s += fill(cut([[x, H - 11, 1], [x + 26, H - 11, 1], [x + 22, H - 1, 1], [x + 4, H - 1, 1]]), 'var(--back)'); });
    s += piece(slab(4, base, W - 8, H - base - 8, 3), 'var(--wood)', slab(0, H - 15, W, 12, 1), 'var(--wood-shade)');
    s += piece(slab(10, base, W - 20, 6, 2, 0.6), 'var(--wood-lit)', '', 'none');
    s += piece(slab(0.8, TOP, W - 1.6, 15, 4, 0.7), 'var(--wood-lit)', slab(-2, TOP + 9, W + 4, 12, 1), 'var(--wood-shade)');
    // a few strokes of grain
    y = (base + H) / 2;
    [[0.05, 26, -3], [0.11, 14, 5], [0.86, 22, 4], [0.92, 16, -4]].forEach(function (g) { s += pen('M' + n(W * g[0]) + ' ' + n(y + g[2]) + 'q' + g[1] / 2 + ' -2 ' + g[1] + ' 0', 'var(--wood-shade)', 1.8); });
    [[0.21, 30], [0.49, 40], [0.76, 24]].forEach(function (g) { s += pen('M' + n(W * g[0]) + ' ' + (TOP + 5) + 'q' + g[1] / 2 + ' 1.5 ' + g[1] + ' 0', 'var(--wood)', 1.8); });
    return s;
  }

  /* ---------- put it together ---------- */

  var art = document.createElement('div'), wood = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  art.className = 'fav-art';
  wood.setAttribute('aria-hidden', 'true');
  art.appendChild(wood);
  box.insertBefore(art, box.firstChild);

  // boards go wherever the covers actually landed
  function rows() {
    var panel = box.querySelector('.fav-panel:not([hidden])'), out = [];
    Array.prototype.forEach.call(panel.children, function (e) {
      var b = Math.round(panel.offsetTop + e.offsetTop + e.offsetHeight);
      if (!out.some(function (o) { return Math.abs(o - b) < 3; })) out.push(b);
    });
    return out.sort(function (a, b) { return a - b; });
  }
  function build() {
    var W = box.clientWidth, H = box.clientHeight;
    wood.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    wood.setAttribute('width', W);
    wood.setAttribute('height', H);
    wood.innerHTML = cabinet(W, H, rows());
  }
  build();
  box.addEventListener('shelfchange', build);
  if ('ResizeObserver' in window) {
    var was = box.clientWidth + 'x' + box.clientHeight;
    new ResizeObserver(function () { var now = box.clientWidth + 'x' + box.clientHeight; if (now !== was) { was = now; build(); } }).observe(box);
  }
})();
