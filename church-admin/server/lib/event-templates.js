// Default planning templates per event type: roles, duration, room and checklist.
const TYPES = [
  'Service', 'Special Service', 'Wedding', 'Funeral', 'Baptism', 'Youth',
  'Prayer', 'Outreach', 'Training', 'Leaders Meeting', 'Retreat', 'Conference', 'Meeting'
];

const TEMPLATES = {
  Service: {
    room: 'Main Auditorium', durationMin: 120,
    roles: [['Worship', 4], ['Ushers', 4], ['Media', 2], ['Kids', 3]],
    checklist: [
      ['Confirm volunteers', 7], ['Print bulletins', 3], ['Prepare communion', 2],
      ['Set up auditorium', 1], ['Submit attendance report', -1]
    ]
  },
  'Special Service': {
    room: 'Main Auditorium', durationMin: 120,
    roles: [['Worship', 5], ['Ushers', 4], ['Media', 2], ['Kids', 3]],
    checklist: [['Confirm guests and volunteers', 14], ['Print programs', 3], ['Set up', 1], ['Submit report', -1]]
  },
  Wedding: {
    room: 'Main Auditorium', durationMin: 180,
    roles: [['Coordinator', 1], ['Ushers', 4], ['Media', 2], ['Worship', 2]],
    checklist: [
      ['Planning meeting with couple', 30], ['Rehearsal', 14], ['Confirm flowers and décor', 7],
      ['Sound check', 1], ['Send photos follow-up', -1]
    ]
  },
  Funeral: {
    room: 'Main Auditorium', durationMin: 120,
    roles: [['Coordinator', 1], ['Ushers', 4], ['Media', 1], ['Worship', 2]],
    checklist: [['Meet the family', 3], ['Set up chairs', 1], ['Follow up with family', -1]]
  },
  Baptism: {
    room: 'Main Auditorium', durationMin: 60,
    roles: [['Coordinator', 1], ['Ushers', 2], ['Media', 1], ['Worship', 2]],
    checklist: [['Confirm candidates', 7], ['Prepare certificates', 2], ['Fill the font', 1]]
  },
  Youth: {
    room: 'Youth Hall', durationMin: 120,
    roles: [['Youth Leaders', 3], ['Worship', 2], ['Media', 1]],
    checklist: [['Confirm leaders', 7], ['Prepare games', 1], ['Send follow-up', -1]]
  },
  Prayer: {
    room: 'Prayer Room', durationMin: 60,
    roles: [['Facilitator', 1], ['Worship', 1]],
    checklist: [['Prepare prayer guide', 2], ['Set up prayer room', 1]]
  },
  Outreach: {
    room: 'Barangay Hall', durationMin: 240,
    roles: [['Leads', 2], ['Logistics', 4], ['Medical', 2], ['Media', 1]],
    checklist: [['Confirm partner barangay', 14], ['Prepare supplies', 7], ['Pack food', 1], ['Submit report', -1]]
  },
  Training: {
    room: 'Fellowship Hall', durationMin: 180,
    roles: [['Facilitator', 1], ['Logistics', 2], ['Media', 1]],
    checklist: [['Prepare materials', 7], ['Set up room', 1], ['Send certificates', -1]]
  },
  'Leaders Meeting': {
    room: 'Conference Room', durationMin: 90,
    roles: [['Chair', 1], ['Notetaker', 1]],
    checklist: [['Send agenda', 3], ['Share minutes', -1]]
  },
  Retreat: {
    room: 'Rizal Retreat Center', durationMin: 1440,
    roles: [['Coordinator', 1], ['Worship', 3], ['Logistics', 4], ['Safety', 2]],
    checklist: [['Book the venue', 30], ['Open registration', 14], ['Assign rooms', 7], ['Send packing list', 3], ['Submit report', -1]]
  },
  Conference: {
    room: 'Main Auditorium', durationMin: 480,
    roles: [['Coordinator', 1], ['Ushers', 4], ['Media', 2], ['Worship', 2]],
    checklist: [['Confirm speakers', 30], ['Open registration', 14], ['Print materials', 7], ['Set up', 1]]
  },
  Meeting: {
    room: 'Conference Room', durationMin: 60,
    roles: [['Chair', 1], ['Notetaker', 1]],
    checklist: [['Send agenda', 1], ['Share minutes', -1]]
  }
};

function templateFor(type) {
  return TEMPLATES[type] || TEMPLATES.Meeting;
}

function checklistFor(type, startsAtIso) {
  const base = new Date(startsAtIso).getTime();
  return templateFor(type).checklist.map(([title, offsetDays]) => ({
    title,
    dueAt: new Date(base - offsetDays * 86400000).toISOString(),
    templateKey: title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  }));
}

module.exports = { TYPES, TEMPLATES, templateFor, checklistFor };
