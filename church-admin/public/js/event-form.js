/*
 * Event form behavior: disables recurrence fields unless the event repeats,
 * converts PHT form times to UTC ISO for the live conflict check
 * (POST /api/events/check), and renders findings with textContent only.
 */
(function () {
  var form = document.getElementById('event-form');
  if (!form) return;

  var repeat = form.querySelector('[data-repeat]');
  function syncRepeat() {
    var repeating = repeat && repeat.value !== 'none';
    form.querySelectorAll('.recurrence-row input, .recurrence-row select').forEach(function (el) {
      if (el === repeat) return;
      el.disabled = !repeating;
    });
  }
  if (repeat) {
    repeat.addEventListener('change', syncRepeat);
    syncRepeat();
  }

  function isoFrom(date, time) {
    if (!date) return null;
    return new Date(date + 'T' + (time || '00:00') + ':00+08:00').toISOString();
  }

  var button = document.getElementById('check-conflicts');
  var output = document.getElementById('live-conflicts');
  if (!button || !output) return;

  button.addEventListener('click', function () {
    var data = {
      title: form.elements.title.value || 'Untitled event',
      starts_at: isoFrom(form.elements.date.value, form.elements.start.value),
      ends_at: isoFrom(form.elements.end_date.value || form.elements.date.value, form.elements.end.value),
      room_id: form.elements.room_id.value || null,
      expected_attendance: form.elements.expected_attendance.value || null,
      eventId: button.getAttribute('data-event-id') || null
    };
    if (!data.starts_at || !data.ends_at) {
      output.textContent = 'Choose a date first.';
      return;
    }
    output.textContent = 'Checking…';
    fetch('/api/events/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    })
      .then(function (res) { return res.json(); })
      .then(function (result) {
        var conflicts = result.conflicts || [];
        output.textContent = '';
        if (!conflicts.length) {
          output.textContent = 'No conflicts found.';
          return;
        }
        conflicts.forEach(function (c) {
          var row = document.createElement('div');
          row.className = 'conflict-item';
          var label = document.createElement('span');
          label.className = 'badge ' + (c.severity === 'block' ? 'badge-danger' : c.severity === 'warn' ? 'badge-warning' : 'badge-neutral');
          label.textContent = c.severity;
          var text = document.createElement('span');
          text.textContent = c.message;
          row.appendChild(label);
          row.appendChild(text);
          output.appendChild(row);
        });
      })
      .catch(function () {
        output.textContent = 'Could not check conflicts. Save the event to run the server-side check.';
      });
  });
})();
