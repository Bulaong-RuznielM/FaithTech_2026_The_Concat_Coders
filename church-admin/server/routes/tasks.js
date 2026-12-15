/*
 * Tasks: list (open/done/all), create, toggle, delete. The toggle redirect
 * back to the Referer is forced same-origin (safeSameOriginPath) so it can
 * never become an open redirect.
 */
const express = require('express');
const tasks = require('../services/tasks');
const { setFlash, safeSameOriginPath } = require('../lib/http');

const router = express.Router();

router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const show = ['open', 'done', 'all'].includes(req.query.show) ? req.query.show : 'open';
  res.render('pages/tasks', {
    title: 'Tasks',
    active: 'tasks',
    tasks: tasks.list(ws, { show }),
    counts: tasks.counts(ws),
    show
  });
});

router.post('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const title = String(req.body.title || '').trim().slice(0, 200);
  if (!title) {
    setFlash(res, 'error', 'Task needs a title.');
    return res.redirect('/app/tasks');
  }
  tasks.create(ws, {
    title,
    assignee: String(req.body.assignee || '').trim().slice(0, 80),
    due: req.body.due || '',
    priority: ['low', 'normal', 'high'].includes(req.body.priority) ? req.body.priority : 'normal'
  });
  setFlash(res, 'success', 'Task added.');
  res.redirect('/app/tasks');
});

router.post('/:id/toggle', (req, res) => {
  tasks.toggle(res.locals.user.workspace_id, Number(req.params.id));
  res.redirect(safeSameOriginPath(req.get('referer'), req.get('host'), '/app/tasks'));
});

router.post('/:id/delete', (req, res) => {
  tasks.remove(res.locals.user.workspace_id, Number(req.params.id));
  setFlash(res, 'success', 'Task removed.');
  res.redirect('/app/tasks');
});

module.exports = router;
