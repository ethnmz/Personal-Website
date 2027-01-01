// the visitor counter in the sidebar. it starts at 47 and goes up by one for each new browser.
// the count itself is kept by abacus (a free counter service), since this site is only static files
(function () {
  var box = document.querySelector('.visitors');
  if (!box) return;

  var START = 47;
  var API = 'https://abacus.jasoncameron.dev/';
  var KEY = '/ethnmz-site/visitors';
  var live = /(^|\.)ethnmz\.com$/.test(location.hostname); // local previews look but don't count

  function read(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  function show(n) {
    var text = String(n).padStart(5, '0');
    var zeros = text.length - String(n).length;
    box.setAttribute('aria-label', n + ' visitors');
    box.innerHTML = text.split('').map(function (d, i) {
      return '<span' + (i < zeros ? ' class="zero"' : '') + '>' + d + '</span>';
    }).join('');
  }

  // the last number this browser saw, so it doesn't jump on every page
  var last = parseInt(read('visitors-seen'), 10);
  if (last > START) show(last);

  // without storage we can't tell who's new, so only look
  save('visitors-test', '1');
  var isNew = live && read('visitors-test') === '1' && !read('visitors-counted');

  fetch(API + (isNew ? 'hit' : 'get') + KEY)
    .then(function (res) {
      if (res.status === 404) return { value: 0 }; // nobody counted yet
      if (!res.ok) throw new Error(res.status);
      return res.json();
    })
    .then(function (data) {
      if (typeof data.value !== 'number') return;
      if (isNew) save('visitors-counted', '1');
      save('visitors-seen', START + data.value);
      show(START + data.value);
    })
    .catch(function () {}); // offline or the service is down: keep the number that's there
})();
