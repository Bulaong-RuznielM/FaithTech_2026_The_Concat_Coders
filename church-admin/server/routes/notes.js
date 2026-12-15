/* Private notes pages (form posts; the JSON quick-note API is in api.js). */
const express = require('express');
const notes = require('../services/notes');
const { setFlash } = require('../lib/http');

const router = express.Router();

router.get('/', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  res.render('pages/notes', {
    title: 'Notes',
    active: 'notes',
    notes: notes.list(ws, userId)
  });
});

router.post('/', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  const body = String(req.body.body || '').trim();
  if (!body) {
    setFlash(res, 'error', 'Write something before saving.');
    return res.redirect('/app/notes');
  }
  notes.add(ws, userId, body);
  setFlash(res, 'success', 'Note saved.');
  res.redirect('/app/notes');
});

router.post('/:id/delete', (req, res) => {
  const { workspace_id: ws, id: userId } = res.locals.user;
  notes.remove(ws, userId, Number(req.params.id));
  setFlash(res, 'success', 'Note deleted.');
  res.redirect('/app/notes');
});

module.exports = router;
