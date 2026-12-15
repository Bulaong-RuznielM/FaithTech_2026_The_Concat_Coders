/*
 * Converts server-rendered Manila (PHT) timestamps marked [data-utc] into
 * the viewer's local timezone via Intl.DateTimeFormat. With JS off, the
 * Manila time rendered by the server remains visible.
 */
(function () {
  var nodes = document.querySelectorAll('[data-utc]');
  if (!nodes.length) return;

  var formatter;
  try {
    formatter = new Intl.DateTimeFormat(undefined, {
      weekday: 'short', month: 'short', day: 'numeric',
      hour: 'numeric', minute: '2-digit'
    });
  } catch (e) {
    return;
  }

  var zone = '';
  try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { zone = ''; }
  var zoneLabel = zone ? zone.replace(/_/g, ' ') : 'your local time';

  nodes.forEach(function (node) {
    var iso = node.getAttribute('data-utc');
    if (!iso) return;
    var date = new Date(iso);
    if (Number.isNaN(date.getTime())) return;
    var text = formatter.format(date);
    node.textContent = 'Your time: ' + text + ' · ' + zoneLabel;
    node.setAttribute('title', 'Converted from Manila time (PHT)');
  });
})();
