/*
 * App-shell behavior: flash auto-dismiss, mobile sidebar drawer, destructive
 * form confirmations, dashboard quick-note (JSON with form-post fallback),
 * event carousel arrows, print buttons, and #new deep-link panels.
 * All user text is inserted with textContent (never innerHTML).
 */
(function () {
  // Flash messages: dismiss + auto-hide.
  document.querySelectorAll('[data-flash]').forEach(function (flash) {
    function hide() {
      flash.style.transition = 'opacity 200ms ease';
      flash.style.opacity = '0';
      setTimeout(function () { flash.remove(); }, 220);
    }
    var close = flash.querySelector('[data-dismiss-flash]');
    if (close) close.addEventListener('click', hide);
    setTimeout(hide, 6000);
  });

  // Sidebar drawer (mobile).
  var body = document.body;
  var menuBtn = document.getElementById('menu-toggle');
  var scrim = document.querySelector('[data-close-sidebar]');
  function setNav(open) {
    body.classList.toggle('nav-open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
    if (scrim) scrim.hidden = !open;
  }
  if (menuBtn) {
    menuBtn.addEventListener('click', function () {
      setNav(!body.classList.contains('nav-open'));
    });
  }
  if (scrim) scrim.addEventListener('click', function () { setNav(false); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && body.classList.contains('nav-open')) setNav(false);
  });

  // Confirmation for destructive forms.
  document.querySelectorAll('form[data-confirm]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      if (!window.confirm(form.getAttribute('data-confirm'))) event.preventDefault();
    });
  });

  // Quick note in the dashboard rail: save via JSON, fall back to a normal form post.
  document.querySelectorAll('form[data-quick-note]').forEach(function (form) {
    form.addEventListener('submit', function (event) {
      if (!window.fetch) return; // let the form post normally
      event.preventDefault();
      var input = form.querySelector('input[name="body"]');
      var status = form.parentElement.querySelector('[data-note-status]');
      var value = input.value.trim();
      if (!value) return;
      fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: value })
      }).then(function (res) {
        if (!res.ok) throw new Error('save failed');
        return res.json();
      }).then(function (note) {
        var line = document.createElement('p');
        line.className = 'note-line';
        line.textContent = note.body;
        form.parentElement.insertBefore(line, form);
        input.value = '';
        if (status) status.textContent = 'Note saved';
        setTimeout(function () { if (status) status.textContent = ''; }, 2500);
      }).catch(function () {
        if (status) status.textContent = 'Could not save. Submitting the form instead.';
        form.submit();
      });
    });
  });

  // Carousel arrows scroll the event row when it overflows.
  document.querySelectorAll('[data-carousel]').forEach(function (row) {
    var section = row.closest('.section');
    if (!section) return;
    var prev = section.querySelector('[data-carousel-prev]');
    var next = section.querySelector('[data-carousel-next]');
    if (prev) prev.addEventListener('click', function () { row.scrollBy({ left: -380, behavior: 'smooth' }); });
    if (next) next.addEventListener('click', function () { row.scrollBy({ left: 380, behavior: 'smooth' }); });
  });

  // Print buttons.
  document.querySelectorAll('[data-print]').forEach(function (btn) {
    btn.addEventListener('click', function () { window.print(); });
  });

  // Deep link: /app/members#new, /app/events#new, /app/announcements#new, /app/tasks#new
  function openHashPanel() {    if (window.location.hash !== '#new') return;
    var panel = document.querySelector('details#new');
    if (!panel) return;
    panel.open = true;
    var first = panel.querySelector('input:not([type="hidden"]), select, textarea');
    if (first) first.focus({ preventScroll: true });
    // Run after the browser's own fragment scroll so the panel clears the sticky topbar.
    window.setTimeout(function () {
      var y = panel.getBoundingClientRect().top + window.scrollY - 88;
      window.scrollTo(0, Math.max(0, y));
    }, 60);
  }
  openHashPanel();
  window.addEventListener('load', openHashPanel);
  window.addEventListener('hashchange', openHashPanel);
})();
