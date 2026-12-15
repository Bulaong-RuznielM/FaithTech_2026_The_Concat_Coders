/*
 * Dark/light theme: applies the saved preference (localStorage), then keeps
 * toggle buttons, aria-pressed, titles, and the theme-color meta in sync.
 * Loaded with `defer` in every layout; storage failures are ignored.
 */
(function () {
  var KEY = 'bayanihan-theme';
  var root = document.documentElement;

  try {
    var saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') root.setAttribute('data-theme', saved);
  } catch (e) { /* storage may be blocked */ }

  function paint() {
    var isDark = root.getAttribute('data-theme') !== 'light';
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('title', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    });
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isDark ? '#1A1410' : '#FFF7ED');
  }

  function toggle() {
    var next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem(KEY, next); } catch (e) { /* ignore */ }
    paint();
  }

  document.addEventListener('click', function (event) {
    var btn = event.target.closest('[data-theme-toggle]');
    if (!btn) return;
    event.preventDefault();
    toggle();
  });

  paint();
})();
