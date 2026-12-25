// phones only (700px and under): the menu that slides up from the tab bar, shorter project write-ups, and a browser
// bar that matches the page. how it all looks is in mobile.css
(function () {
  'use strict';
  var phone = window.matchMedia('(max-width: 700px)');
  var root = document.documentElement, menu = document.getElementById('menu');
  var tab = document.querySelector('.tab-menu'), word = tab.querySelector('span');
  var behind = document.querySelectorAll('main, .top-header');
  var open = false;

  /* ---------- the menu ---------- */

  function show(on) {
    if (on === open) return;
    open = on;
    root.classList.toggle('menu-open', on);
    tab.setAttribute('aria-expanded', on);
    word.textContent = on ? 'close' : 'menu';
    behind.forEach(function (e) { e.inert = on; });
    menu.style.transform = '';
    if (on) {
      menu.tabIndex = -1;
      menu.scrollTop = 0;
      menu.focus({ preventScroll: true });
    } else {
      menu.removeAttribute('tabindex');
      tab.focus({ preventScroll: true });
    }
  }

  tab.addEventListener('click', function (e) { e.preventDefault(); show(!open); });
  tab.addEventListener('keydown', function (e) { if (e.key === ' ') { e.preventDefault(); show(!open); } });
  document.querySelector('.menu-shade').addEventListener('click', function () { show(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') show(false); });
  // a link to somewhere on this page
  menu.addEventListener('click', function (e) { if (e.target.closest('a[href^="#"]')) show(false); });

  // or pull it down with a finger
  var from = null, pulled = 0;
  menu.addEventListener('touchstart', function (e) { from = open && menu.scrollTop <= 0 && e.touches.length === 1 ? e.touches[0].clientY : null; pulled = 0; }, { passive: true });
  menu.addEventListener('touchmove', function (e) {
    if (from === null) return;
    pulled = e.touches[0].clientY - from;
    if (pulled < 0 || menu.scrollTop > 0) { from = null; pulled = 0; }
    menu.style.transition = pulled ? 'none' : '';
    menu.style.transform = pulled ? 'translateY(' + pulled + 'px)' : '';
  }, { passive: true });
  function letGo() {
    menu.style.transition = '';
    menu.style.transform = '';
    if (pulled > 80) show(false);
    from = null;
    pulled = 0;
  }
  menu.addEventListener('touchend', letGo);
  menu.addEventListener('touchcancel', letGo);

  // coming back with the back button, or turning the phone sideways, shouldn't leave it open
  window.addEventListener('pageshow', function (e) { if (e.persisted) show(false); });
  phone.addEventListener('change', function () { show(false); trim(); });

  // the tab you're already on takes you back to the top
  document.querySelectorAll('.tab[aria-current]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (a.pathname !== location.pathname) return;
      e.preventDefault();
      show(false);
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  });

  /* ---------- long project write-ups get a "read more" ---------- */

  function trim() {
    if (!phone.matches) return;
    document.querySelectorAll('.portfolio-item:not(.portfolio-item--case) .portfolio-desc').forEach(function (p) {
      if (p.scrollHeight - p.clientHeight < 8 || p.nextElementSibling && p.nextElementSibling.className === 'read-more') return;
      var more = document.createElement('button');
      more.type = 'button';
      more.className = 'read-more';
      more.textContent = 'read more';
      more.setAttribute('aria-expanded', 'false');
      more.addEventListener('click', function () {
        var all = p.classList.toggle('all');
        more.textContent = all ? 'read less' : 'read more';
        more.setAttribute('aria-expanded', all);
      });
      p.after(more);
    });
  }
  trim();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(trim);
  window.addEventListener('resize', trim); // the portfolio filter sends this too, for projects it brings back

  /* ---------- the browser's own bar ---------- */

  var bar = document.createElement('meta');
  bar.name = 'theme-color';
  function tint() {
    if (!phone.matches) return bar.remove();
    bar.content = getComputedStyle(document.body).backgroundColor;
    if (!bar.isConnected) document.head.appendChild(bar);
  }
  tint();
  phone.addEventListener('change', tint);
  new MutationObserver(tint).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
