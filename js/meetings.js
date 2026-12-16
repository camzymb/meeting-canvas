/** Opens, saves and deletes meetings, and keeps two devices in step. */
import { platform } from './platform.js';
import { NOTES, TEMPLATES } from './config.js';
import { app, blankMeeting, changed, clearHistory, emit, isEmpty, on } from './state.js';
import { toast } from './ui.js';
import { objects, str, uid } from './util.js';

const MAX_BYTES = 225_000; // the store takes up to 256 KB per meeting
const saved = new Map(); // what the store last held: id -> {field: json}
let timer = 0;
let saving = false;
let saveAgain = false;

const pack = (m) =>
  Object.fromEntries(Object.entries(m).map(([key, value]) => [key, JSON.stringify(value)]));

/** A copy that fits the store. Very long meetings lose their oldest transcript lines. */
function fitted(meeting) {
  const copy = JSON.parse(JSON.stringify(meeting));
  while (new Blob([JSON.stringify(copy)]).size > MAX_BYTES && copy.lines.length) {
    copy.lines.shift();
  }
  return copy;
}

/** Brings a stored meeting up to the shape that this version uses. */
export function upgrade(stored) {
  const meeting = { ...blankMeeting(), ...JSON.parse(JSON.stringify(stored)) };
  if (!stored.v) {
    meeting.v = 2;
    // The first version measured notes from below the plan.
    for (const card of meeting.cards) if (card.pin) card.y += 230;
  }
  return meeting;
}

/** Saves only the fields that changed, so two devices do not overwrite each other. */
export async function save() {
  clearTimeout(timer);
  const meeting = app.meeting;
  if (!platform.store || (isEmpty(meeting) && !saved.has(meeting.id))) return;
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  try {
    const copy = fitted(meeting);
    const now = pack(copy);
    const before = saved.get(meeting.id);
    const keys = Object.keys(copy).filter((key) => now[key] !== before?.[key]);
    if (keys.length) {
      const fields = Object.fromEntries(keys.map((key) => [key, copy[key]]));
      await platform.store.save(meeting.id, fields, !before);
      saved.set(meeting.id, { ...before, ...now });
    }
  } catch {
    toast('This could not be saved. Copy your notes before you leave.', 8000);
  }
  saving = false;
  if (saveAgain) {
    saveAgain = false;
    save();
  }
}

/** Takes in a change from another device, field by field. True if the open meeting changed. */
function receive(stored) {
  const incoming = upgrade(stored);
  const there = pack(stored);
  const before = saved.get(incoming.id);
  const mine = app.meetings.get(incoming.id);
  saved.set(incoming.id, there);
  if (!mine) app.meetings.set(incoming.id, incoming);
  if (!mine || !before) return false;

  const here = pack(fitted(mine));
  let hit = false;
  for (const key of Object.keys(there)) {
    const onlyTheyChanged = there[key] !== before[key] && here[key] === before[key];
    if (!onlyTheyChanged) continue;
    mine[key] = incoming[key];
    if (key !== 'updated') hit = true;
  }
  return hit && mine === app.meeting;
}

export async function openMeeting(meeting) {
  await emit('leaving');
  if (app.touched) await save();
  app.meeting = meeting;
  app.touched = false;
  app.selected = null;
  app.fresh.clear();
  clearHistory();
  emit('opened');
}

export const newest = () =>
  [...app.meetings.values()]
    .filter((m) => m !== app.meeting && !isEmpty(m))
    .sort((a, b) => b.updated - a.updated);

export async function deleteMeeting() {
  const meeting = app.meeting;
  clearTimeout(timer);
  try {
    await platform.store?.remove(meeting.id);
  } catch {
    toast('That meeting could not be deleted. Try again.');
    return;
  }
  app.meetings.delete(meeting.id);
  saved.delete(meeting.id);
  app.touched = false;
  await openMeeting(newest()[0] ?? blankMeeting());
  toast('Meeting deleted.');
}

/** Starts saving once the platform is known, and opens the latest meeting. */
export function startMeetings() {
  if (!platform.store) {
    toast('Meetings cannot be saved in this view.', 6000);
    return;
  }
  const slow = setTimeout(() => toast('Your meetings are taking a while to load.'), 10_000);
  platform.store.watch(
    (changes, first) => {
      let hit = false;
      for (const { id, data } of changes) {
        if (data) {
          hit = receive(data) || hit;
          continue;
        }
        app.meetings.delete(id);
        saved.delete(id);
        if (id !== app.meeting.id || first) continue;
        app.touched = false;
        openMeeting(blankMeeting());
      }
      if (first) {
        clearTimeout(slow);
        if (app.touched) save();
        else if (newest().length) emit('home');
      } else if (hit) {
        emit('arrived');
      }
    },
    () => {
      clearTimeout(slow);
      toast('Your meetings could not be loaded. Reload to try again.', 9000);
    },
  );
}

on('changed', () => {
  clearTimeout(timer);
  timer = setTimeout(save, 1500);
});

/* Backup: one file with every meeting, to keep in Google Drive or anywhere else. */
export const backup = () =>
  JSON.stringify({ app: 'meeting-canvas', meetings: [...app.meetings.values()] }, null, 1);

/** Brings back meetings from a backup file. Returns how many. */
export async function restore(file) {
  const { app: source, meetings } = JSON.parse(file);
  if (source !== 'meeting-canvas') throw new Error('Not a backup of this app');
  let count = 0;
  for (const raw of objects(meetings).slice(0, 2000)) {
    const meeting = cleaned(raw);
    const known = app.meetings.get(meeting.id);
    if (known && known.updated >= meeting.updated) continue;
    if (known) meeting.id = uid('m');
    const copy = fitted(meeting);
    await platform.store.save(meeting.id, copy, true);
    saved.set(meeting.id, pack(copy));
    app.meetings.set(meeting.id, meeting);
    count++;
  }
  return count;
}

/** A backup file can come from anywhere, so only the parts with the right shape are kept. */
export function cleaned(raw) {
  const blank = blankMeeting();
  const meeting = upgrade(raw);
  for (const [key, value] of Object.entries(blank)) {
    if (Array.isArray(value) && !Array.isArray(meeting[key])) meeting[key] = [];
    if (typeof value === 'string') meeting[key] = str(meeting[key], 200);
    if (typeof value === 'number' && !Number.isFinite(meeting[key])) meeting[key] = value;
  }
  if (!/^[\w-]{3,60}$/.test(meeting.id)) meeting.id = blank.id;
  const withText = (list, key) =>
    objects(list).filter((x) => str(x.id) && typeof x[key] === 'string');
  meeting.plan = withText(meeting.plan, 'title');
  meeting.cards = withText(meeting.cards, 'text').filter((c) => NOTES[c.type]);
  meeting.visuals = withText(meeting.visuals, 'title').filter(
    (v) => TEMPLATES[v.kind] && objects(v.items).length,
  );
  meeting.lines = objects(meeting.lines).filter((l) => typeof l.t === 'string');
  meeting.chat = objects(meeting.chat).filter((c) => typeof c.t === 'string');
  meeting.research = withText(meeting.research, 'q').map((r) => ({
    ...r,
    sources: objects(r.sources),
    check: null,
  }));
  Object.assign(meeting, { report: null, groups: blank.groups, use: blank.use });
  return meeting;
}

export function rename(name) {
  app.meeting.name = name;
  changed();
}
