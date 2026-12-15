/* Announcements: list with draft/published filter, create, publish, delete. */
const express = require('express');
const announcements = require('../services/announcements');
const { setFlash } = require('../lib/http');

const router = express.Router();

router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const filter = ['published', 'draft'].includes(req.query.status) ? req.query.status : '';
  res.render('pages/announcements', {
    title: 'Announcements',
    active: 'announcements',
    announcements: announcements.list(ws, { status: filter }),
    counts: announcements.counts(ws),
    filter
  });
});

router.post('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const title = String(req.body.title || '').trim().slice(0, 140);
  const body = String(req.body.body || '').trim().slice(0, 4000);
  const status = req.body.status === 'published' ? 'published' : 'draft';
  const pinned = req.body.pinned ? 1 : 0;
  if (!title || !body) {
    setFlash(res, 'error', 'Announcements need a title and a message.');
    return res.redirect('/app/announcements');
  }
  announcements.create(ws, { title, body, status, pinned }, res.locals.user.name);
  setFlash(res, 'success', status === 'published' ? 'Announcement published.' : 'Draft saved.');
  return res.redirect('/app/announcements');
});

router.post('/:id/publish', (req, res) => {
  announcements.publish(res.locals.user.workspace_id, Number(req.params.id));
  setFlash(res, 'success', 'Announcement published.');
  res.redirect('/app/announcements');
});

router.post('/:id/delete', (req, res) => {
  announcements.remove(res.locals.user.workspace_id, Number(req.params.id));
  setFlash(res, 'success', 'Announcement deleted.');
  res.redirect('/app/announcements');
});

module.exports = router;
