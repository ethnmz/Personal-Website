// ethan, drawn by hand in code from mix-and-match parts: Avatar.make({ face, pose, style, outfit, extra, build }) gives back a canvas
(function () {
  'use strict';
  var W = 1000, H = 1270;
  function rng(s) { return function () { s |= 0; s = s + 0x6D2B79F5 | 0; var t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function hex(c) { return '#' + c.map(function (v) { v = Math.max(0, Math.min(255, Math.round(v))); return (v < 16 ? '0' : '') + v.toString(16); }).join(''); }
  function blend(a, b, t) { a = rgb(a); b = rgb(b); return hex([0, 1, 2].map(function (i) { return a[i] + (b[i] - a[i]) * t; })); }
  function lum(h) { var c = rgb(h); return (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255; }
  function lerp(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }

  /* a smooth line through points; [x, y, 1] is a sharp corner */
  function curve(p, closed) {
    var out = [], n = p.length, i, k; function at(i) { return closed ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]; }
    for (i = 0; i < (closed ? n : n - 1); i++) {
      var a = at(i), b = at(i + 1), pa = a[2] ? a : at(i - 1), nb = b[2] ? b : at(i + 2), s = Math.max(4, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 6)), t = 0.18, c1 = [a[0] + (b[0] - pa[0]) * t, a[1] + (b[1] - pa[1]) * t], c2 = [b[0] - (nb[0] - a[0]) * t, b[1] - (nb[1] - a[1]) * t];
      for (k = 0; k < s; k++) { var u = k / s, v = 1 - u; out.push([v * v * v * a[0] + 3 * v * v * u * c1[0] + 3 * v * u * u * c2[0] + u * u * u * b[0], v * v * v * a[1] + 3 * v * v * u * c1[1] + 3 * v * u * u * c2[1] + u * u * u * b[1]]); }
    }
    if (!closed) out.push(p[n - 1].slice(0, 2)); return out;
  }

  var OUTFITS = {
    navy: { top: '#48506c', pants: '#46444c' }, red: { top: '#b23a3e', pants: '#46444c', stripe: '#e9d3c4' }, hoodie: { top: '#a9a59b', pants: '#46444c', hood: 1, long: 1 },
    polo: { top: '#3a3d4d', pants: '#8d7a62', polo: 1 }, sweater: { top: '#6d2f3a', pants: '#5b6b86', long: 1, knit: 1 }, running: { top: '#e0ae3c', pants: '#2f3038' }
  };
  var STYLES = {
    soft: { line: 'tint', w: 1, shade: 1, brush: 1 }, sticker: { line: '#1d1718', w: 1.12, shade: 1, border: ['#ffffff', 15] }, pixel: { line: '#17120f', w: 1, shade: 1, cell: 1, edge: [242, 230, 200] },
    gameboy: { line: '#17120f', w: 1, shade: 1, cell: 1.35, tones: ['#1f3a2c', '#47704a', '#8fae5a', '#d3e0a0'], edge: [211, 224, 160] }, sketch: { line: '#3b3940', w: 0.5, hatch: 1 },
    crayon: { line: 'tint', w: 1.35, wax: 1 }, cutout: { line: 0, w: 0.8, shade: 1 }, ink: { line: '#27366b', w: 1, two: 1 }
  };

  function make(o) {
    var st = STYLES[o.style || 'soft'], fit = OUTFITS[o.outfit || 'navy'], K = { tall: 1.24, regular: 1, chibi: 0.7 }[o.build || 'regular'], px = o.px || 0.4, s = st.cell ? 1 : Math.max(0.4, px), r = rng(11);
    var cv = document.createElement('canvas'); cv.width = W * s; cv.height = H * s; var g = cv.getContext('2d'); g.scale(s, s); g.lineCap = g.lineJoin = 'round';
    // the chunky styles need lines at least a square wide, or they break up
    var dot = Math.max(1, Math.round((o.dot || 2) * (st.cell || 1))), cell = st.cell ? Math.max(3, Math.round(dot / px)) : 0, LW = 11, N = [500, 470], HS = 0.8, late = [], meta = {};
    var C = { skin: '#e2aa88', skinSh: '#c27f62', hair: '#352728', hairSh: '#1f1617', hairHi: '#6b4d42', top: fit.top, topSh: blend(fit.top, '#1a1d3a', 0.42), pants: fit.pants, pantsSh: blend(fit.pants, '#15142a', 0.45), shoe: st.line ? '#ece7df' : '#d3cabd', shoeSh: st.line ? '#b9b2b4' : '#a39a92', cat: '#2b292f', catSh: '#1b1a1f' };
    function tint(c) { // what a color turns into in each style
      if (st.two) { if (c === '#ec7d6a' || c === '#c03a34') return '#ee8a78'; var l = lum(c); return l < 0.36 ? '#27366b' : l < 0.62 ? '#9aabdc' : '#fdf8ee'; }
      if (st.wax) { var q = rgb(c), m = (q[0] + q[1] + q[2]) / 3; return hex(q.map(function (v) { return m + (v - m) * 1.35 + 12; })); } return c;
    }
    function lineOf(c) { return st.line === 'tint' ? (lum(c) > 0.62 && rgb(c)[0] - rgb(c)[2] > 60 ? '#8d4a34' : lum(c) > 0.7 ? '#4b4550' : blend(c, '#120c14', 0.62)) : st.line; }
    function path(q, closed) { g.beginPath(); q.forEach(function (p, i) { i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]); }); if (closed) g.closePath(); }
    function clip(q, fn) { g.save(); path(q, true); g.clip(); fn(); g.restore(); }
    function box(q) { var b = [9e9, 9e9, -9e9, -9e9]; q.forEach(function (p) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); }); return b; }
    function strokes(q, c, ang, gap, w, al) { clip(q, function () { var b = box(q), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, R = Math.hypot(b[2] - b[0], b[3] - b[1]) / 2 + 10, dx = Math.cos(ang), dy = Math.sin(ang); g.strokeStyle = c; for (var d = -R; d < R; d += gap) { var j = (r() - 0.5) * gap; g.globalAlpha = al * (0.6 + r() * 0.6); g.lineWidth = w * (0.7 + r() * 0.6); g.beginPath(); g.moveTo(cx - dy * (d + j) - dx * R, cy + dx * (d + j) - dy * R); g.lineTo(cx - dy * (d - j) + dx * R, cy + dx * (d - j) + dy * R); g.stroke(); } g.globalAlpha = 1; }); }
    function fill(q, c) {
      path(q, true);
      if (st.hatch) { var l = lum(c); g.fillStyle = '#fbf7ec'; g.fill(); if (l < 0.62) strokes(q, st.line, l < 0.25 ? 1.15 : l < 0.4 ? 0.8 : -0.7, l < 0.25 ? 8 : l < 0.4 ? 13 : 20, l < 0.25 ? 5 : 3, l < 0.25 ? 0.85 : 0.6); return; }
      g.fillStyle = tint(c); g.fill();
      if (st.wax) { strokes(q, blend(tint(c), '#ffffff', 0.35), 0.9, 15, 7, 0.4); strokes(q, blend(tint(c), '#000000', 0.25), 0.75, 19, 6, 0.35); }
    }
    function shade(q, sub, c) { if (!st.shade) return; clip(q, function () { path(sub, true); g.fillStyle = tint(c); g.fill(); }); }
    function brush(q, c, ang) { if (st.brush) { strokes(q, blend(c, '#ffffff', 0.16), ang, 19, 13, 0.28); strokes(q, blend(c, '#0d0a18', 0.25), ang + 0.08, 31, 12, 0.2); } }
    // the pen. ends thin out in soft; k:1 marks a line that must survive even in the cutout style
    function ink(q, w, c, k) {
      var n = q.length, i; w *= st.w; if (cell) w = Math.max(w, cell * (k ? 1 : 1.12)); if (!st.line && !k) return;
      c = st.line === 'tint' || !st.line ? c : k === 2 ? tint(c) : st.line; g.strokeStyle = c;
      if (st.hatch) { for (var t = 0; t < 2; t++) { g.globalAlpha = 0.85; g.lineWidth = w; g.beginPath(); var ox = (r() - 0.5) * 5, oy = (r() - 0.5) * 5; q.forEach(function (p, i) { var x = p[0] + ox + Math.sin(i / 7 + t) * 1.2, y = p[1] + oy + Math.cos(i / 9 + t) * 1.2; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke(); } g.globalAlpha = 1; return; }
      if (st.line !== 'tint' || k) { path(q); g.lineWidth = w; g.stroke(); return; }
      var a = r() * 9; for (i = 1; i < n; i++) { var u = i / n; g.lineWidth = w * Math.min(1, u / 0.12 + 0.4, (1 - u) / 0.12 + 0.4) * (0.88 + 0.12 * Math.sin(i / 8 + a)); g.beginPath(); g.moveTo(q[i - 1][0], q[i - 1][1]); g.lineTo(q[i][0] + (st.wax ? (r() - 0.5) * 3 : 0), q[i][1] + (st.wax ? (r() - 0.5) * 3 : 0)); g.stroke(); }
    }
    function loop(q) { return q.concat([q[0]]); }
    function solid(pts, c, w, noLine) { var q = curve(pts, true); fill(q, c); if (!noLine) ink(loop(q), w || LW, lineOf(c)); return q; }
    // joined capsules drawn as one shape: hands, mostly
    function blob(caps, c) { var l = lineOf(c); [1, 0].forEach(function (edge) { if (edge && !st.line) return; g.strokeStyle = edge ? l : st.hatch ? '#fbf7ec' : tint(c); caps.forEach(function (k) { g.lineWidth = k[4] + (edge ? (cell ? Math.max(cell * 2, LW * 1.5) : LW * 1.5 * st.w) : 0); g.beginPath(); g.moveTo(k[0], k[1]); g.lineTo(k[2] + 0.1, k[3]); g.stroke(); }); }); }

    /* ---- the body: everything below the neck is sized by build ---- */
    function B(p) { return [N[0] + (p[0] - 500) * K, N[1] + (p[1] - 470) * K, p[2]]; }
    function tube(pts, ws) {
      var c = curve(pts.map(B)), L = [], R = [], WW = [], d = [0], marks = [0], i, j = 0, n = c.length;
      for (i = 1; i < n; i++) d.push(d[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]));
      pts.map(B).forEach(function (p, m) { if (!m) return; var best = 9e9, at = 0; for (i = 0; i < n; i++) { var e = Math.hypot(c[i][0] - p[0], c[i][1] - p[1]); if (e < best) { best = e; at = i; } } marks.push(d[at]); });
      for (i = 0; i < n; i++) { while (j < marks.length - 2 && d[i] > marks[j + 1]) j++; var u = Math.min(1, (d[i] - marks[j]) / (marks[j + 1] - marks[j] || 1)), w = (ws[j] + (ws[j + 1] - ws[j]) * u) * K / 2, a = c[Math.max(0, i - 1)], b = c[Math.min(n - 1, i + 1)], x = b[0] - a[0], y = b[1] - a[1], m = Math.hypot(x, y) || 1; WW.push(w); L.push([c[i][0] + y / m * w, c[i][1] - x / m * w]); R.push([c[i][0] - y / m * w, c[i][1] + x / m * w]); }
      return { c: c, L: L, R: R, w: WW, q: L.concat(R.slice().reverse()) };
    }
    function limb(pts, ws, c, sh, o) {
      o = o || {}; var t = tube(pts, ws), m = t.c.length >> 1, right = t.L[m][0] + t.L[m][1] * 0.4 > t.R[m][0] + t.R[m][1] * 0.4 ? t.L : t.R; fill(t.q, c); if (!o.flat || st.line) shade(t.q, t.c.map(function (p, i) { return lerp(p, right[i], 0.25); }).concat(right.slice().reverse()), sh); brush(t.q, c, Math.atan2(t.c[m][1] - t.c[0][1], t.c[m][0] - t.c[0][0]));
      [t.L, t.R].forEach(function (side) { var run = []; side.concat([null]).forEach(function (p) { var out = p && !t.c.some(function (k, j) { return Math.hypot(p[0] - k[0], p[1] - k[1]) < t.w[j] * 0.8; }); if (out) run.push(p); else { if (run.length > 2) ink(run, LW, lineOf(c)); run = []; } }); });
      if (!o.open) ink([t.L[t.L.length - 1], t.R[t.R.length - 1]], LW, lineOf(c)); if (!st.line && !o.open) { g.strokeStyle = tint(sh); g.lineWidth = 5; path([t.L[t.L.length - 1], t.R[t.R.length - 1]]); g.stroke(); } return t;
    }
    function shoe(x, y, f, a) { var ca = Math.cos(a || 0), sa = Math.sin(a || 0), P = [[34, -40], [-20, -42], [-50, -24], [-74, -6], [-74, 16, 1], [38, 16, 1], [40, -12]].map(function (p) { var u = p[0] * -f, v = p[1]; return B([x + u * ca - v * sa, y + u * sa + v * ca, p[2]]); }), q = curve(P, true); fill(q, C.shoe); var A = [[-90, 2], [50, 2], [50, 30], [-90, 30]].map(function (p) { var u = p[0] * -f, v = p[1]; return B([x + u * ca - v * sa, y + u * sa + v * ca]); }); shade(q, A, C.shoeSh); ink(loop(q), LW, lineOf(C.shoe)); ink([A[0], A[1]].map(function (p, i) { return lerp(p, A[1 - i], 0.12); }), 6, lineOf(C.shoe)); }
    function leg(hip, knee, ankle, f, o) { o = o || {}; if (f) shoe(ankle[0] + f * 6, ankle[1] + 18, f, o.a); limb([hip, knee, ankle], o.w || [88, 90, 98], C.pants, C.pantsSh); }
    function hand(kind, x, y, a) {
      var p = B([x, y]), ca = Math.cos(a), sa = Math.sin(a); function c(x0, y0, x1, y1, w) { return [p[0] + (x0 * ca - y0 * sa) * K, p[1] + (x0 * sa + y0 * ca) * K, p[0] + (x1 * ca - y1 * sa) * K, p[1] + (x1 * sa + y1 * ca) * K, w * K]; }
      // drawn pointing up: y is minus toward the fingertips
      var S = { rest: [c(0, 0, 0, -12, 38), c(-14, -2, -20, -16, 14)], fist: [c(-4, -6, 6, -6, 42)], open: [c(0, -4, 0, -12, 42), c(-20, -24, -26, -44, 14), c(-6, -28, -8, -54, 14), c(8, -28, 10, -52, 14), c(20, -22, 28, -40, 13), c(-20, -4, -38, -14, 14)], peace: [c(0, -4, 0, -10, 42), c(-8, -26, -20, -60, 15), c(8, -26, 18, -60, 15), c(-14, -8, 8, -6, 15)], thumb: [c(-5, -4, 7, -4, 42), c(-8, -20, -10, -46, 17)], grip: [c(8, -22, -20, -23, 15), c(8, -7, -27, -8, 15), c(8, 8, -26, 8, 15), c(8, 22, -18, 23, 14)] }[kind];
      blob(S, C.skin); if (kind === 'thumb' || kind === 'fist') [-8, 2].forEach(function (v) { var q = c(8, v, 22, v, 1); ink([[q[0], q[1]], [q[2], q[3]]], 6, '#8d4a34'); }); if (kind === 'peace') { var z = c(-12, -4, 10, -2, 1); ink([[z[0], z[1]], [z[2], z[3]]], 6, '#8d4a34'); }
    }
    // side: -1 is the arm on the left of the drawing
    function arm(side, E, P, kind, a, o) {
      o = o || {}; if (K < 1 && P[1] < 500 && side > 0) { E = [E[0] + 62, E[1]]; P = [P[0] + 62, P[1]]; } var S = [500 + side * 80, 508 + (o.dy || 0)], from = [500 + side * 44, 492 + (o.dy || 0)]; if (o.S) { S = o.S; from = o.from; }
      if (!fit.long) limb([S, E, P], [44, 42, 34], C.skin, C.skinSh, { open: 1 });
      else limb([from, S, E, lerp(E, P, 0.92)], [36, 66, 62, 54], C.top, C.topSh);
      if (kind) hand(kind, P[0], P[1], a);
      if (o.watch && !fit.long) { var w = B(lerp(E, P, 0.72)), d = Math.atan2(P[1] - E[1], P[0] - E[0]); [[-8, -23, 8, 23, '#1f1d22'], [-13, -13, 13, 13, '#1f1d22'], [-6, -7, 6, 7, '#aebbb0']].forEach(function (b) { path([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(function (p) { p = [p[0] * K, p[1] * K]; return [w[0] + p[0] * Math.cos(d) - p[1] * Math.sin(d), w[1] + p[0] * Math.sin(d) + p[1] * Math.cos(d)]; }), true); g.fillStyle = tint(b[4]); g.fill(); }); }
      if (!fit.long) limb([from, S, lerp(S, E, 0.8)], [36, 64, 78], C.top, C.topSh);
    }
    var F0 = o.t || 0; // which animation frame
    // a point in drawing space, seen from the (possibly tilted) body
    function U(x, y) { var t = meta.turn || [0, 0, 0], a = t[0], dx = x - t[1], dy = y - t[2], X = t[1] + dx * Math.cos(a) + dy * Math.sin(a), Y = t[2] - dx * Math.sin(a) + dy * Math.cos(a); return [500 + (X - N[0]) / K, 470 + (Y - N[1]) / K]; }
    function joint(a, b, l1, l2, s) { var dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, c = Math.min(d, l1 + l2 - 1), u = (l1 * l1 - l2 * l2 + c * c) / (2 * c), h = Math.sqrt(Math.max(0, l1 * l1 - u * u)); u *= d / c; return [a[0] + dx / d * u - dy / d * h * s, a[1] + dy / d * u + dx / d * h * s]; }
    function reach(side, p, bend, across) { var S = across ? [566, 528] : [500 + side * 80, 508]; arm(side, joint(S, p, 140, 130, bend), p, 0, 0, across ? { S: S, from: [588, 500] } : 0); }
    function grip(x, y, a) { late.push(function () { var p = U(x, y); hand('grip', p[0], p[1], (a || 0) - (meta.turn || [0])[0]); }); }
    function wallShoe(y) { var p = U(meta.wall + 18, y); shoe(p[0], p[1], -1, Math.PI / 2 - (meta.turn || [0])[0]); return U(meta.wall + (st.line ? 66 : 46), y + 8); }
    function pocket(x, y, f) { var q = curve([[x - 27, y - 2, 1], [x, y - 10], [x + 32, y - 20 * f - 4, 1], [x + 30, y + 26], [x, y + 36], [x - 25, y + 26]].map(B), true); fill(q, C.pants); ink(curve([[x - 31, y - 1], [x, y - 10], [x + 32, y - 20 * f - 4]].map(B)), LW, lineOf(C.pants)); }
    function torso(P) { // from the neck down to P, so he can lean
      var dx = (P[0] - 500) / 280, dy = (P[1] - 470) / 280; function T(u, v, c) { return [500 + u * dy + v * dx, 470 + v * dy - u * dx * 0.6, c]; }
      if (fit.hood) solid([T(-66, 26), T(-58, -14), T(0, -30), T(58, -14), T(66, 26), T(0, 60)].map(B), C.topSh);
      var nk = [T(-31, -50), T(-32, -4), T(-52, 18), T(0, 52), T(52, 18), T(32, -4), T(31, -50)].map(B), q = curve(nk, true); fill(q, C.skinSh); if (st.line) { ink(curve(nk.slice(0, 3)), 8, lineOf(C.skin)); ink(curve(nk.slice(4)), 8, lineOf(C.skin)); }
      q = curve([T(-42, 8, 1), T(-88, 34), T(-86, 120), T(-92, 210), T(-96, 282, 1), T(0, 294), T(96, 282, 1), T(92, 210), T(86, 120), T(88, 34), T(42, 8, 1), T(24, 32), T(0, 40), T(-24, 32)].map(B), true);
      fill(q, C.top); shade(q, [T(48, 0), T(120, 0), T(120, 320), T(10, 320), T(44, 200)].map(B), C.topSh); brush(q, C.top, Math.atan2(dy, dx));
      if (fit.stripe) [T(0, 150), T(0, 172)].forEach(function (m, i) { clip(q, function () { ink([B(T(-110, 150 + i * 24)), B(T(110, 150 + i * 24))], i ? 7 : 13, fit.stripe, 2); }); });
      if (fit.knit) for (var i = 0; i < 5; i++) ink([B(T(-70 + i * 35, 268)), B(T(-70 + i * 35, 284))], 5, lineOf(C.top));
      ink(loop(q), LW, lineOf(C.top));
      if (fit.hood) { ink(curve([T(-14, 40), T(-18, 78)].map(B)), 7, '#f2ece0', 2); ink(curve([T(14, 40), T(18, 78)].map(B)), 7, '#f2ece0', 2); ink(curve([T(-56, 262, 1), T(-38, 204, 1), T(38, 204, 1), T(56, 262, 1)].map(B)), 8, lineOf(C.top)); }
      else if (fit.polo) { [-1, 1].forEach(function (f) { solid([T(f * 40, 0, 1), T(f * 54, 22, 1), T(f * 26, 58, 1), T(0, 36, 1)].map(B), blend(C.top, '#ffffff', 0.1), 8); }); ink([B(T(0, 40)), B(T(0, 104))], 7, lineOf(C.top)); }
      else ink(curve([T(-52, 12), T(-28, 46), T(0, 55), T(28, 46), T(52, 12)].map(B)), 7, lineOf(C.top));
    }
    function stand(d) { d = d || 0; leg([458, 742], [450 - d, 890], [442 - d, 1036], -1); leg([544, 742], [556 + d, 890], [566 + d, 1036], 1); }
    function ticks(list) { list.forEach(function (t) { ink(curve(t.map(B)), 9, st.two ? '#27366b' : '#e0a24a', 2); }); }

    /* ---- the cat ---- */
    function cat(x, y, z, loaf) {
      function p(a) { return a.map(function (q) { return [x + q[0] * z, y + q[1] * z, q[2]]; }); } function w(a, c) { fill(curve(p(a), true), c); }
      if (loaf) solid(p([[-70, 40], [-76, 6], [-40, -16], [40, -16], [76, 6], [70, 40]]), C.cat); else { solid(p([[-44, 20], [-56, 80], [-46, 132], [0, 142], [46, 132], [56, 80], [44, 20]]), C.cat); w([[-20, 40], [-22, 80], [0, 100], [22, 80], [20, 40]], '#f6f1e8'); }
      solid(p([[-50, 4], [-52, -26], [-46, -66, 1], [-20, -46], [20, -46], [46, -66, 1], [52, -26], [50, 4], [28, 26], [-28, 26]]), C.cat);
      w([[-22, 10], [0, -6], [22, 10], [14, 24], [-14, 24]], '#f6f1e8'); w([[-6, 2], [6, 2], [0, 9]], '#d98a86'); [-24, 24].forEach(function (e) { w([[e - 11, -14], [e, -25], [e + 11, -14], [e, -3]], '#e8cf5a'); w([[e - 4, -14], [e, -22], [e + 4, -14], [e, -6]], '#17120f'); });
    }

    /* ---- poses ---- */
    var lean = 0, front = null, nod = -0.05;
    var POSES = {
      peek: function () { // tucked behind the box, leaning out to look
        meta.wall = 606; meta.view = [550, 150, 900, 1300]; meta.turn = [0.2, 400, 1250]; nod = 0.02; stand(); torso([500, 750]);
        reach(-1, U(604, 610), -1); reach(1, U(612, 730), -1, 1); grip(606, 612); grip(606, 730);
      },
      cheer: function () { // same hiding spot, thumb out
        meta.wall = 606; meta.view = [550, 150, 990, 1300]; meta.turn = [0.2, 400, 1250]; nod = 0.04; stand(); torso([500, 750]);
        reach(-1, U(604, 640), -1); arm(1, [668, 590], [704 + F0 * 4, 470 - F0 * 8], 'thumb', 0.12 - 0.2); grip(606, 642);
      },
      lean: function () { // shoulder on the box, hands in the hoodie
        meta.wall = 300; meta.view = [292, 110, 820, 1230]; meta.turn = [-0.115, 560, 1200]; nod = 0.02;
        leg([544, 742], [556, 890], [548, 1036], 1); leg([458, 742], [512, 884], [624, 1030], 1); torso([500, 750]);
        arm(-1, [390, 636], [452, 706]); arm(1, [612, 636], [550, 706]); var q = solid([[438, 740, 1], [458, 676, 1], [542, 676, 1], [562, 740, 1]].map(B), C.top, 9); if (st.line) shade(q, [[520, 660], [580, 660], [580, 750], [510, 750]].map(B), C.topSh); else ink(curve([[438, 740, 1], [458, 676, 1], [542, 676, 1], [562, 740, 1]].map(B)), 7, C.topSh, 2);
      },
      phone: function () { // leaning on the box, scrolling
        meta.wall = 300; meta.view = [292, 120, 800, 1230]; meta.turn = [-0.07, 560, 1200]; nod = 0.0;
        leg([458, 742], [452, 890], [450, 1036], -1, { a: 0.07 }); leg([544, 742], [566, 890], [584, 1032], 1, { a: 0.07 }); torso([500, 750]);
        arm(-1, [388, 636], [452, 706]); var q = solid([[438, 740, 1], [458, 676, 1], [542, 676, 1], [562, 740, 1]].map(B), C.top, 9); if (st.line) shade(q, [[520, 660], [580, 660], [580, 750], [510, 750]].map(B), C.topSh); else ink(curve([[438, 740, 1], [458, 676, 1], [542, 676, 1], [562, 740, 1]].map(B)), 7, C.topSh, 2);
        solid([[636, 616], [657, 625], [666, 646], [657, 667], [636, 676], [615, 667], [606, 646], [615, 625]].map(B), C.topSh, 0, 1); arm(1, [636, 648], [590, 590]);
        solid([[517, 512, 1], [520, 505, 1], [527, 502, 1], [581, 508, 1], [587, 512, 1], [589, 519, 1], [577, 626, 1], [574, 633, 1], [567, 636, 1], [513, 630, 1], [507, 626, 1], [505, 619, 1]].map(B), '#33415f', 9); solid([[525, 514, 1], [530, 510, 1], [552, 512, 1], [556, 517, 1], [553, 545, 1], [548, 549, 1], [526, 547, 1], [522, 542, 1]].map(B), '#4a5a7d', 6);
        [[538, 521], [536, 538]].forEach(function (c) { solid([[c[0], c[1] - 6], [c[0] + 6, c[1]], [c[0], c[1] + 6], [c[0] - 6, c[1]]].map(B), '#1b2233', 4); }); hand('grip', 582, 592, 0.1);
      },
      plug: function () { // laptop on the floor, charging off the box
        N = [560, 470]; meta.wall = 196; meta.view = [188, 110, 840, 1000]; nod = -0.03;
        var cord = curve([[250, 700], [284, 706], [272, 800], [250, 900], [300, 962], [400, 960]]); ink(cord, 15, '#1c1a20', 2); ink(cord, 7, '#5d5b66', 2);
        solid([[196, 640, 1], [216, 640, 1], [216, 760, 1], [196, 760, 1]], '#f1e8d8', 9); solid([[216, 674, 1], [244, 678], [256, 700], [244, 722], [216, 726, 1]], '#33323b', 9);
        POSES.laptop();
        if (F0) ink(curve([[430, 812], [430, 806]].map(B)), 5, '#8fd18a', 2);
      },
      climb: function () { // one hand on the edge, feet on the side, resume in the other hand
        N = [560, 520]; meta.wall = 300; meta.view = [244, 120, 980, 1310]; meta.turn = [0.1, 300, 900]; nod = -0.12 + (F0 ? 0.04 : 0);
        var hi = F0 ? 398 : 340, f1 = F0 ? 1172 : 1196, f2 = F0 ? 926 : 890, a = wallShoe(f1); limb([[462, 742], joint([462, 742], a, 150, 146, 1), a], [88, 90, 90], C.pants, C.pantsSh);
        torso([500, 750]); a = wallShoe(f2); solid([[540, 698], [573, 712], [587, 745], [573, 778], [540, 792], [507, 778], [493, 745], [507, 712]].map(B), C.pants, 0, 1); limb([[540, 744], joint([540, 744], a, 150, 146, 1), a], [92, 96, 90], C.pants, C.pantsSh, { flat: 1 });
        reach(-1, U(316, hi), -1); grip(300, hi);
        var pg = [[684, 446, 1], [780, 462, 1], [760, 588, 1], [664, 572, 1]].map(B); solid(pg, '#f6f1e6', 7);
        [[0.16, 0.12, 0.6, '#8c5a4a', 9], [0.32, 0.12, 0.88, '#b9b2a8', 5], [0.45, 0.12, 0.8, '#b9b2a8', 5], [0.58, 0.12, 0.88, '#b9b2a8', 5], [0.71, 0.12, 0.66, '#b9b2a8', 5]].forEach(function (l) { var L = lerp(pg[0], pg[3], l[0]), R = lerp(pg[1], pg[2], l[0]); ink([lerp(L, R, l[1]), lerp(L, R, l[2])], l[4], l[3], 2); });
        arm(1, [620, 646], [704, 590], 'fist', 0.5);
      },
      perch: function () { // sitting on a shelf that sticks out of the box
        var sw = [-16, 0, 16, 0][F0 % 4], bob = F0 % 2 ? 6 : 0; N = [530, 440 + bob]; meta.wall = 200; meta.view = [192, 80, 980, 1250]; nod = [-0.06, 0, 0.06, 0][F0 % 4];
        solid([[200, 868, 1], [952, 868, 1], [952, 912, 1], [200, 912, 1]], '#c89a68'); shade(curve([[200, 868, 1], [952, 868, 1], [952, 912, 1], [200, 912, 1]], true), [[190, 896], [960, 896], [960, 920], [190, 920]], '#a87a4c'); solid([[204, 1040, 1], [204, 1000, 1], [300, 914, 1], [350, 914, 1]], '#a87a4c', 9);
        solid([[744, 712], [758, 698], [926, 698], [940, 712], [940, 852], [926, 866], [758, 866], [744, 852]], '#d5544c'); ink(curve([[776, 698], [782, 660], [902, 660], [908, 698]]), 14, '#33323b', 2); [[794, 800], [890, 800]].forEach(function (c) { var R1 = 38 + (F0 % 2 ? 3 : 0); solid([[c[0], c[1] - R1], [c[0] + R1, c[1]], [c[0], c[1] + R1], [c[0] - R1, c[1]]], '#33323b', 7); solid([[c[0], c[1] - 14], [c[0] + 14, c[1]], [c[0], c[1] + 14], [c[0] - 14, c[1]]], '#8c929c', 5); }); solid([[776, 716, 1], [908, 716, 1], [908, 744, 1], [776, 744, 1]], '#f1e8d8', 6);
        solid([[402, 730], [598, 730], [608, 800], [560, 822], [500, 814], [440, 822], [392, 800]].map(B), C.pantsSh, 0, 1); torso([500, 750]); leg([452, 752], [424, 812], [418 + sw, 986], -1, { w: [86, 100, 92] }); leg([548, 752], [576, 812], [584 - sw, 980], 1, { w: [86, 100, 92] });
        arm(-1, [378, 640], [366, 776], 'rest', 3.2); arm(1, [622, 640], [634, 776], 'rest', 3.1);
        if (o.music) [[770, 590, 0], [900, 540, 1]].forEach(function (n) { var x = n[0] + (F0 % 2 ? 8 : -8), y = n[1] - (F0 % 4) * 16; ink(curve([[x + 12, y + 34], [x + 12, y - 26, 1], [x + 40, y - 14]]), 9, '#6f86a8', 2); solid([[x, y + 24], [x + 13, y + 34], [x, y + 46], [x - 14, y + 35]], '#6f86a8', 5); });
      },
      nap: function () { // on the floor, back against the box, not awake yet
        N = [470, 520]; meta.wall = 296; meta.view = [288, 130, 830, 1056]; meta.turn = [-0.07, 470, 1000]; nod = -0.12; torso([500, 750]);
        shoe(424, 866, -1); limb([[458, 800], [430, 716], [422, 858]], [96, 98, 90], C.pants, C.pantsSh, { flat: 1 }); shoe(588, 866, 1); limb([[542, 800], [570, 716], [584, 858]], [96, 98, 90], C.pants, C.pantsSh, { flat: 1 });
        arm(-1, [392, 628], [462, 648]); arm(1, [608, 628], [538, 648]); solid([[460, 578, 1], [540, 578, 1], [532, 676, 1], [468, 676, 1]].map(B), '#f1e8d8'); solid([[454, 564, 1], [546, 564, 1], [544, 588, 1], [456, 588, 1]].map(B), '#8a5a3c', 8); ink([B([468, 622]), B([533, 622])], 17 * K, '#c98d5e', 2); hand('fist', 458, 640, 0.3); hand('fist', 542, 640, -0.3);
      },
      hang: function () { // holding on under the sidebar
        N = [500, 560]; meta.wall = 0; meta.view = [240, 60, 780, 1360]; meta.turn = [[-0.05, 0, 0.05, 0][F0 % 4], 500, 130]; nod = [0.05, 0, -0.05, 0][F0 % 4]; var sw = [-14, 0, 14, 0][F0 % 4]; meta.ceil = 130;
        leg([458, 742], [450 + sw, 890], [440 + sw * 2, 1030], -1); leg([544, 742], [554 + sw, 890], [562 + sw * 2, 1030], 1); torso([500, 750]);
        reach(-1, U(352, 140), 1); reach(1, U(668, 140), -1); grip(352, 130, Math.PI / 2); grip(668, 130, Math.PI / 2);
      },
      pocket: function () { stand(); torso([506, 750]); arm(1, [604, 640], [594, 756], 'rest', 3.0, { watch: 1 }); arm(-1, [384, 646], [440, 792]); pocket(444, 790, 1); },
      wave: function () { nod = 0.05; stand(); torso([500, 750]); arm(-1, [392, 640], [402, 756], 'rest', 3.2, { watch: 1 }); arm(1, [668, 520], [700, 394], 'open', 0.15); if (K >= 1) ticks([[[742, 330], [762, 352], [768, 382]], [[668, 312], [650, 326], [640, 348]]]); },
      peace: function () { nod = 0.08; stand(); torso([500, 750]); arm(-1, [384, 646], [440, 792]); pocket(444, 790, 1); arm(1, [672, 590], [682, 460], 'peace', 0.12); },
      thumbs: function () { stand(); torso([500, 750]); arm(-1, [384, 646], [440, 792]); pocket(444, 790, 1); arm(1, [640, 640], [686, 540], 'thumb', 0.1); },
      crossed: function () { nod = 0; stand(); torso([500, 750]); arm(1, [604, 630], [440, 606]); arm(-1, [396, 634], [566, 622], 'rest', 1.45); },
      gaming: function () { nod = -0.02; stand(); torso([500, 750]); arm(-1, [390, 642], [430, 668]); arm(1, [610, 642], [570, 668]); var q = solid([[416, 632, 1], [584, 632, 1], [596, 672], [584, 712, 1], [416, 712, 1], [404, 672]].map(B), '#d5544c'); solid([[450, 644, 1], [550, 644, 1], [550, 700, 1], [450, 700, 1]].map(B), '#8fb7a6', 7); hand('fist', 414, 684, 0); hand('fist', 588, 684, 0); },
      coffee: function () { stand(); torso([500, 750]); arm(-1, [384, 646], [440, 792]); pocket(444, 790, 1); arm(1, [628, 636], [546, 604]); solid([[486, 528, 1], [560, 528, 1], [553, 616, 1], [493, 616, 1]].map(B), '#f1e8d8'); solid([[480, 514, 1], [566, 514, 1], [564, 536, 1], [482, 536, 1]].map(B), '#8a5a3c', 8); ink([B([493, 566]), B([554, 566])], 16 * K, '#c98d5e', 2); hand('fist', 552, 594, -0.3); },
      cat: function () { nod = -0.08; stand(); torso([500, 750]); var c = B([500, 602]); cat(c[0], c[1], 1.02 * K); arm(1, [610, 650], [470, 694]); arm(-1, [390, 640], [540, 668], 'rest', 1.5); },
      sitting: function () { solid([[372, 800, 1], [628, 800, 1], [622, 1084, 1], [378, 1084, 1]].map(B), '#c89a68'); shade(curve([[372, 800, 1], [628, 800, 1], [622, 1084, 1], [378, 1084, 1]].map(B), true), [[560, 800], [640, 800], [640, 1090], [550, 1090]].map(B), '#a87a4c'); ink([B([384, 850]), B([616, 850])], 8, lineOf('#c89a68')); solid([[402, 730], [598, 730], [608, 806], [560, 836], [500, 822], [440, 836], [392, 806]].map(B), C.pantsSh, 0, 1); torso([500, 750]); leg([452, 752], [424, 812], [418, 968], -1, { w: [86, 100, 92] }); leg([548, 752], [576, 812], [584, 960], 1, { w: [86, 100, 92] }); arm(-1, [380, 640], [378, 768], 'rest', 3.2); arm(1, [620, 640], [624, 768], 'rest', 3.1, { watch: 1 }); },
      laptop: function () { nod = -0.03; torso([500, 750]); shoe(400, 846, -1, 0.1); shoe(600, 846, 1, -0.1); limb([[540, 740], [664, 800], [470, 848]], [84, 96, 74], C.pants, C.pantsSh); limb([[460, 740], [336, 800], [530, 850]], [84, 96, 74], C.pants, C.pantsSh); arm(-1, [386, 640], [430, 742]); arm(1, [614, 640], [570, 742]); solid([[398, 676], [402, 668], [598, 668], [602, 676], [608, 800, 1], [392, 800, 1]].map(B), '#b7bcc4'); solid([[376, 800, 1], [624, 800, 1], [628, 818], [372, 818]].map(B), '#8c929c', 8); var h = [[500, 760], [474, 734], [482, 716], [500, 726], [518, 716], [526, 734]]; fill(curve(h.map(B), true), '#ec7d6a'); },
      lying: function () {
        nod = 0.02; shoe(880, 392, 1, -1.35); limb([[700, 590], [872, 604], [884, 440]], [100, 84, 82], C.pants, C.pantsSh); shoe(806, 368, 1, -1.5); limb([[690, 596], [812, 612], [812, 418]], [104, 88, 84], C.pants, C.pantsSh);
        limb([[490, 430], [492, 540]], [58, 66], C.skinSh, C.skinSh, { open: 1 });
        var q = solid([[446, 516, 1], [470, 534], [494, 540], [518, 534], [542, 516, 1], [640, 530], [738, 540, 1], [734, 652, 1], [580, 656], [420, 652, 1], [408, 580]].map(B), C.top); shade(q, [[560, 600], [760, 560], [760, 670], [400, 670], [440, 634]].map(B), C.topSh); ink(loop(q), LW, lineOf(C.top)); ink(curve([[436, 524], [466, 550], [494, 556], [522, 550], [552, 524]].map(B)), 7, lineOf(C.top));
        [[392, 412], [598, 570]].forEach(function (a) { limb([[a[0], 634], [a[0], 550], [a[1], 452]], fit.long ? [60, 56, 48] : [44, 42, 34], fit.long ? C.top : C.skin, fit.long ? C.topSh : C.skinSh); limb([[a[0], fit.long ? 616 : 592], [a[0], 656]], [66, 70], C.top, C.topSh); });
        late.push(function () { hand('fist', 410, 440, 0.25); hand('fist', 572, 436, -0.25); });
      },
      peeking: function () { nod = 0.2; meta.wall = 452; stand(); torso([470, 750]); late.push(function () { g.clearRect(0, 0, 452, H); hand('fist', 452, 540, -1.57); hand('fist', 452, 640, -1.57); }); }
    };

    /* ---- the head ---- */
    function head() {
      var cs = Math.cos(nod) * HS, sn = Math.sin(nod) * HS; function T(p) { var x = p[0] - 392, y = p[1] - 466; return [N[0] + x * cs - y * sn, N[1] + x * sn + y * cs, p[2]]; } function M(a) { return a.map(T); } function sh(a) { return curve(M(a), true); }
      var dark = '#2a1916', frame = '#211c22', F = FACES[o.face || 'smile'], X = o.extra;
      solid(M([[262, 300], [252, 360], [262, 398], [236, 432, 1], [288, 424], [306, 460, 1], [340, 430], [440, 430], [470, 470, 1], [490, 432], [546, 442, 1], [532, 390], [544, 340], [540, 290]]), C.hairSh);
      return function () {
        solid(M([[506, 312], [528, 304], [540, 326], [530, 354], [506, 362]]), C.skinSh, 8);
        var jaw = [[254, 240], [250, 312], [260, 368], [290, 412], [334, 437], [370, 442], [412, 436], [460, 408], [496, 362], [512, 306], [514, 240], [390, 150]], q = sh(jaw); fill(q, C.skin);
        shade(q, sh([[240, 230], [530, 230], [530, 284], [480, 306], [440, 282], [404, 302], [366, 276], [326, 304], [290, 286], [240, 330]]), C.skinSh); ink(curve(M(jaw.slice(1, 11))), LW - 1, lineOf(C.skin));
        function dot(x, y, a, b, c) { path(sh([[x, y - b], [x + a, y], [x, y + b], [x - a, y]]), true); g.fillStyle = st.hatch ? (lum(c) > 0.6 ? '#fbf7ec' : st.line) : tint(c); g.fill(); }
        function pen(a, w, c, k) { ink(curve(M(a)), w, c || dark, k || 1); }
        [[282, 380], [448, 380]].forEach(function (b) { if (st.hatch) { [-9, 0, 9].forEach(function (d) { pen([[b[0] + d + 4, b[1] - 8], [b[0] + d - 4, b[1] + 8]], 6); }); return; } g.globalAlpha = st.brush ? 0.5 : F.pink ? 1 : 0.8; clip(q, function () { dot(b[0], b[1], F.pink ? 34 : 26, F.pink ? 18 : 13, '#ec7d6a'); }); g.globalAlpha = 1; });
        pen([[347, 364], [342, 373]], 8, '#8d4a34');
        ({
          smile: function () { pen([[336, 394], [351, 403], [367, 398], [376, 389]], 9); }, flat: function () { pen([[338, 398], [374, 397]], 9); }, frown: function () { pen([[334, 405], [352, 395], [374, 402]], 9); },
          open: function () { var m = sh([[328, 388, 1], [356, 392], [386, 385, 1], [376, 414], [354, 421], [336, 411]]); path(m, true); g.fillStyle = tint('#7c3530'); g.fill(); clip(m, function () { dot(356, 420, 18, 10, '#ec7d6a'); }); ink(loop(m), 8, dark, 1); },
          o: function () { dot(355, 402, 11, 14, '#7c3530'); ink(loop(sh([[355, 388], [366, 402], [355, 416], [344, 402]])), 8, dark, 1); }, smirk: function () { pen([[336, 400], [356, 402], [380, 386]], 9); pen([[384, 380], [388, 390]], 6); }, cat: function () { pen([[326, 390], [334, 401], [348, 399], [354, 389]], 8); pen([[354, 389], [361, 399], [376, 400], [384, 388]], 8); },
          tongue: function () { pen([[330, 392], [354, 399], [382, 389]], 9); var t = sh([[350, 398, 1], [374, 394, 1], [376, 410], [364, 418], [352, 411]]); path(t, true); g.fillStyle = tint('#ec7d6a'); g.fill(); ink(loop(t), 6, dark, 1); }
        })[F.mouth]();
        [[306, 333, -1], [418, 332, 1]].forEach(function (e) {
          var x = e[0], y = e[1], sd = e[2], k = F.eyes; if (o.look && /oval|half|dot|star/.test(k) && !o.blink) { x += o.look[0] * 7; y += o.look[1] * 5; } if (k === 'wink') k = sd > 0 ? 'happy' : 'oval'; if (o.blink && /oval|half|dot|wide|star/.test(k)) k = 'shut';
          if (k === 'oval') { dot(x, y - 1, 17, 25, dark); if (st.brush) dot(x, y + 13, 10, 8, '#7a4630'); dot(x - 6, y - 10, 8, 9, '#ffffff'); }
          if (k === 'dot') dot(x, y + 2, 10, 13, dark);
          if (k === 'wide') { dot(x, y, 23, 25, '#ffffff'); ink(loop(sh([[x, y - 25], [x + 23, y], [x, y + 25], [x - 23, y]])), 6, dark, 1); dot(x, y, 8, 9, dark); }
          if (k === 'half') { clip(sh([[x - 40, y - 6, 1], [x + 40, y - 6, 1], [x + 40, y + 40, 1], [x - 40, y + 40, 1]]), function () { dot(x, y, 17, 23, dark); dot(x - 6, y + 1, 6, 6, '#ffffff'); }); pen([[x - 24, y - 5], [x + 24, y - 6]], 11); }
          if (k === 'shut') pen([[x - 20, y], [x, y + 9], [x + 20, y]], 10); if (k === 'happy') pen([[x - 20, y + 7], [x, y - 11], [x + 20, y + 7]], 10);
          if (k === 'star') { dot(x, y, 22, 27, dark); var a = [], n; for (n = 0; n < 8; n++) a.push([x + Math.sin(n * 0.785) * (n % 2 ? 5 : 15), y - 2 - Math.cos(n * 0.785) * (n % 2 ? 5 : 17), 1]); path(sh(a), true); g.fillStyle = tint('#ffe9a0'); g.fill(); }
        });
        r = rng(seed + 12);
        if (F.brows) { pen([[282, 298], [332, 312]], 11); pen([[446, 296], [394, 311]], 11); }
        [[304, 332, 88, 82], [420, 331, 98, 86]].forEach(function (l) {
          var x = l[0], y = l[1], a = l[2] / 2, b = l[3] / 2, p = [[x - a, y - b * 0.35], [x - a * 0.7, y - b * 0.9], [x, y - b], [x + a * 0.7, y - b * 0.9], [x + a, y - b * 0.35], [x + a * 0.8, y + b * 0.6], [x, y + b], [x - a * 0.8, y + b * 0.6]], z = sh(p);
          if (F.eyes === 'glare') { path(z, true); g.fillStyle = tint('#e9f1f6'); g.fill(); clip(z, function () { path(sh([[x + a * 0.1, y - b, 1], [x + a * 0.7, y - b, 1], [x - a * 0.2, y + b, 1], [x - a * 0.8, y + b, 1]]), true); g.fillStyle = '#ffffff'; g.fill(); }); }
          ink(loop(z), 8, frame, 1); ink(curve(M(p.slice(0, 5))), 12, frame, 1);
        });
        pen([[348, 322], [359, 316], [371, 321]], 8, frame); pen([[469, 316], [492, 308], [512, 308]], 9, frame);
        var mop = M([[258, 376, 1], [240, 338], [218, 342, 1], [228, 296], [214, 226], [238, 150], [290, 102], [338, 84], [348, 62, 1], [378, 78], [442, 74], [514, 104], [564, 166], [584, 236], [580, 292], [604, 334, 1], [574, 334], [574, 390, 1], [544, 362], [524, 396, 1], [518, 330], [510, 266], [500, 280], [470, 300, 1], [474, 262], [458, 232], [446, 262], [410, 288, 1], [416, 250], [402, 222], [384, 250], [346, 284, 1], [352, 248], [338, 228], [324, 262], [292, 296, 1], [298, 262], [286, 244], [276, 290], [268, 330]]), m = curve(mop, true);
        fill(m, C.hair); shade(m, sh([[506, 90], [604, 170], [620, 400], [500, 400], [540, 280], [534, 180]]), C.hairSh); brush(m, C.hair, 1.5);
        if (st.brush || st.wax || !st.line) { g.globalAlpha = 0.55; path(sh([[258, 196], [286, 158, 1], [292, 184], [318, 142, 1], [326, 172], [358, 132, 1], [364, 166], [402, 130, 1], [404, 164], [436, 140, 1], [440, 172], [430, 196, 1], [414, 184], [396, 206, 1], [380, 186], [352, 212, 1], [340, 192], [312, 222, 1], [302, 204], [274, 236, 1]]), true); g.fillStyle = C.hairHi; g.fill(); g.globalAlpha = 1; }
        ink(loop(m), LW, lineOf(C.hair));
        [[[408, 176], [402, 222]], [[350, 176], [338, 228]], [[292, 192], [286, 244]], [[480, 180], [458, 232]]].forEach(function (l) { ink(curve(M(l)), 8, st.brush || st.wax ? '#1c1214' : '#f2e6c8', st.hatch ? 1 : 2); });
        if (X === 'headphones') { ink(curve(M([[236, 300], [224, 160], [320, 62], [440, 52], [556, 130], [580, 290]])), 26, '#33323b', 2); ink(curve(M([[236, 270], [226, 164], [320, 66], [440, 56], [552, 130], [576, 270]])), 8, '#77757f', 2); solid(M([[206, 296], [214, 258], [246, 262], [254, 310], [244, 356], [212, 352]]), '#4a4954'); solid(M([[560, 280], [572, 248], [604, 254], [610, 306], [598, 350], [566, 346]]), '#4a4954'); }
        if (X === 'beanie') {
          solid(M([[222, 200], [230, 118], [288, 52], [390, 26], [496, 48], [562, 116], [582, 200], [400, 216]]), '#c0693f'); [[300, 60, 288, 190], [390, 34, 392, 200], [484, 56, 500, 190]].forEach(function (l) { ink(curve(M([[l[0], l[1] + 20], [(l[0] + l[2]) / 2 + (l[0] - 390) * 0.12, (l[1] + l[3]) / 2], [l[2], l[3]]])), 6, lineOf('#c0693f')); });
          solid(M([[206, 172, 1], [296, 200], [394, 206], [500, 200], [594, 172, 1], [596, 228, 1], [500, 258], [394, 264], [296, 258], [208, 228, 1]]), '#d98452'); for (var i = 0; i < 7; i++) { var bx = 250 + i * 49, by = 16 * Math.pow((bx - 397) / 190, 2); ink(M([[bx, 214 - by * 1.6], [bx, 250 - by * 1.6]]), 6, lineOf('#d98452')); }
        }
        if (X === 'santa') {
          solid(M([[224, 196], [250, 104], [340, 26], [470, 0], [580, 40], [650, 130, 1], [596, 112], [566, 132], [582, 196], [400, 214]]), '#c03a34'); ink(curve(M([[470, 40], [540, 70], [580, 116]])), 7, lineOf('#c03a34'));
          solid(M([[206, 172], [296, 200], [394, 206], [500, 200], [594, 172], [606, 204], [594, 232], [500, 260], [394, 266], [296, 260], [208, 232], [196, 204]]), '#f6f1e8'); solid(M([[624, 140], [652, 118], [684, 138], [678, 174], [646, 184], [622, 168]]), '#f6f1e8');
        }
        if (X === 'cat') { var c = T([400, 44]); cat(c[0], c[1], 0.86, 1); }
        if (F.zzz) [[566, 92, 36], [618, 42, 26]].forEach(function (z) { pen([[z[0], z[1], 1], [z[0] + z[2], z[1], 1], [z[0], z[1] + z[2], 1], [z[0] + z[2], z[1] + z[2], 1]], 9, '#6f86a8', 2); });
        if (F.mad) { var mx = /headphones|beanie|santa/.test(X) ? 640 : 562, my = mx > 600 ? 62 : 92; if (X === 'santa') { mx = 706; my = 60; } [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (d) { pen([[mx + d[0] * 7, my + d[1] * 26], [mx + d[0] * 9, my + d[1] * 9], [mx + d[0] * 26, my + d[1] * 7]], 9, '#c03a34', 2); }); }
      };
    }
    var FACES = {
      smile: { eyes: 'oval', mouth: 'smile' }, deadpan: { eyes: 'half', mouth: 'flat' }, grumpy: { eyes: 'half', mouth: 'frown', brows: 1, mad: 1 }, happy: { eyes: 'happy', mouth: 'open', pink: 1 }, sleepy: { eyes: 'shut', mouth: 'o', zzz: 1 }, shocked: { eyes: 'wide', mouth: 'o' },
      smug: { eyes: 'half', mouth: 'smirk' }, wink: { eyes: 'wink', mouth: 'tongue', pink: 1 }, dots: { eyes: 'dot', mouth: 'smile' }, kitty: { eyes: 'oval', mouth: 'cat', pink: 1 }, starry: { eyes: 'star', mouth: 'open', pink: 1 }, glare: { eyes: 'glare', mouth: 'flat' }
    };
    // back hair goes under the body, so the head is drawn in two goes; the pose picks the tilt first
    var seed = 11 + (o.seed || 0) * 17, pose = POSES[o.pose || 'pocket'], real = g, dry = document.createElement('canvas').getContext('2d'); g = dry; pose(); g = real;
    if (meta.view) { var v = meta.view; cv.width = Math.ceil((v[2] - v[0]) * s); cv.height = Math.ceil((v[3] - v[1]) * s); g.scale(s, s); g.translate(-v[0], -v[1]); g.lineCap = g.lineJoin = 'round'; if (meta.turn) { g.translate(meta.turn[1], meta.turn[2]); g.rotate(meta.turn[0]); g.translate(-meta.turn[1], -meta.turn[2]); } o.box = [0, 0, cv.width - 1, cv.height - 1]; }
    r = rng(seed); if (o.layer !== 'hands') { late.length = 0; var face = head(); pose(); face(); }
    if (o.layer !== 'body') late.forEach(function (f) { f(); });

    /* ---- finishing ---- */
    if (st.wax) { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-out'; for (var i = 0, specks = 5200 * cv.width * cv.height / (W * H * s * s); i < specks; i++) { g.globalAlpha = 0.25 + r() * 0.5; var z = (1 + r() * 3.4) * s; g.fillRect(r() * cv.width, r() * cv.height, z, z * 0.8); } g.restore(); }
    if (cell) { cv = chunk(cv, cell, st); s = 1 / cell; }
    if (st.border) { var e = document.createElement('canvas'); e.width = cv.width; e.height = cv.height; var eg = e.getContext('2d'); for (i = 0; i < 24; i++) eg.drawImage(cv, Math.cos(i / 24 * 6.283) * st.border[1] * s, Math.sin(i / 24 * 6.283) * st.border[1] * s); eg.globalCompositeOperation = 'source-in'; eg.fillStyle = st.border[0]; eg.fillRect(0, 0, e.width, e.height); eg.globalCompositeOperation = 'source-over'; eg.drawImage(cv, 0, 0); cv = e; }
    var d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, b = [cv.width, cv.height, 0, 0]; for (var y = 0; y < cv.height; y++) for (var x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 8) { if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; if (y < b[1]) b[1] = y; if (y > b[3]) b[3] = y; }
if (o.bust) b = [340, 120, 690, 560].map(function (v) { return Math.round(v * s); }); if (o.box) b = o.box;
    var out = document.createElement('canvas'), u = (cell ? dot : px / s) / (o.ratio || 1); out.width = b[2] - b[0] + 1; out.height = b[3] - b[1] + 1; out.getContext('2d').drawImage(cv, -b[0], -b[1]);
    // size on the page in css pixels, whatever the drawing resolution was
    out.cssW = out.width * u; out.cssH = out.height * u; out.box = b; if (meta.wall) out.wall = (meta.wall * s - b[0]) * u; out.chunky = !!cell; out.meta = meta; out.u = u; return out;
  }

  // chunky styles: the most common color wins each little square, then a one-square edge goes around
  function chunk(src, cell, st) {
    var w = Math.floor(src.width / cell), h = Math.floor(src.height / cell), a = src.getContext('2d').getImageData(0, 0, src.width, src.height).data, o = document.createElement('canvas'), x, y, i, j, k; o.width = w; o.height = h; var g = o.getContext('2d'), im = g.createImageData(w, h), D = im.data, A = new Uint8Array(w * h), tones = st.tones && st.tones.map(rgb);
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      var tally = {}, best = '', top = 0; for (j = 0; j < cell; j++) for (i = 0; i < cell; i++) { k = ((y * cell + j) * src.width + x * cell + i) * 4; var c = a[k + 3] < 128 ? 'x' : (a[k] >> 2 << 18 | a[k + 1] >> 2 << 10 | a[k + 2] >> 2 << 2), n = tally[c] = (tally[c] || 0) + 1; if (n > top) { top = n; best = c; } }
      if (best === 'x') continue; k = (y * w + x) * 4; var p = [best >> 16 & 255, best >> 8 & 255, best & 255]; if (tones) { var l = (p[0] * 0.3 + p[1] * 0.59 + p[2] * 0.11) / 255; p = tones[l < 0.2 ? 0 : l < 0.45 ? 1 : l < 0.75 ? 2 : 3]; } D[k] = p[0]; D[k + 1] = p[1]; D[k + 2] = p[2]; D[k + 3] = 255; A[y * w + x] = 1;
    }
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) { i = y * w + x; if (A[i]) continue; if ((x && A[i - 1]) || (x < w - 1 && A[i + 1]) || (y && A[i - w]) || (y < h - 1 && A[i + w])) { D[i * 4] = st.edge[0]; D[i * 4 + 1] = st.edge[1]; D[i * 4 + 2] = st.edge[2]; D[i * 4 + 3] = 255; } }
    g.putImageData(im, 0, 0); return o;
  }
  window.Avatar = {
    make: make, faces: ['kitty', 'sleepy', 'deadpan', 'smile', 'smug', 'grumpy', 'happy'],
    parts: {
      face: ['smile', 'deadpan', 'grumpy', 'happy', 'sleepy', 'shocked', 'smug', 'wink', 'dots', 'kitty', 'starry', 'glare'], pose: ['pocket', 'wave', 'peace', 'thumbs', 'crossed', 'gaming', 'coffee', 'cat', 'sitting', 'laptop', 'lying', 'peeking'],
      style: ['soft', 'sticker', 'pixel', 'gameboy', 'sketch', 'crayon', 'cutout', 'ink'], outfit: ['navy', 'red', 'hoodie', 'polo', 'sweater', 'running'], extra: ['none', 'headphones', 'beanie', 'cat', 'santa'], build: ['regular', 'chibi', 'tall']
    }
  };
})();
