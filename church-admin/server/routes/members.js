/* Member directory: searchable/filterable list, add-member form, profile. */
const express = require('express');
const members = require('../services/members');
const { setFlash } = require('../lib/http');

const router = express.Router();

router.get('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const q = String(req.query.q || '').trim();
  const group = String(req.query.group || '');
  const status = String(req.query.status || '');
  res.render('pages/members', {
    title: 'Members',
    active: 'members',
    members: members.list(ws, { q, group, status }),
    groups: members.groups(ws),
    counts: members.counts(ws),
    q, group, status
  });
});

router.post('/', (req, res) => {
  const ws = res.locals.user.workspace_id;
  const name = String(req.body.name || '').trim().slice(0, 100);
  if (!name) {
    setFlash(res, 'error', 'A member needs a name.');
    return res.redirect('/app/members#new');
  }
  members.create(ws, {
    name,
    email: String(req.body.email || '').trim().slice(0, 120),
    phone: String(req.body.phone || '').trim().slice(0, 40),
    role: ['Member', 'Volunteer', 'Leader'].includes(req.body.role) ? req.body.role : 'Member',
    group: String(req.body.group || 'General').trim().slice(0, 40) || 'General'
  });
  setFlash(res, 'success', `${name} added to the directory.`);
  return res.redirect('/app/members');
});

router.get('/:id', (req, res, next) => {
  const ws = res.locals.user.workspace_id;
  const member = members.get(ws, Number(req.params.id));
  if (!member) return next();
  res.render('pages/member-detail', {
    title: member.name,
    active: 'members',
    member,
    served: members.eventsFor(ws, member.id)
  });
});

module.exports = router;
