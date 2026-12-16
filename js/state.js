/** Everything the app knows right now, and the few ways to change it. */
import { uid } from './util.js';

export function blankMeeting() {
  const now = Date.now();
  return {
    v: 2,
    id: uid('m'),
    name: '',
    goal: '',
    type: 'auto',
    guess: 'general',
    created: now,
    updated: now,
    plan: [], // steps: {id, title, owner, when, done}
    cards: [], // notes: {id, type, text, owner, due, done}
    links: [], // arrows: {id, a, b}
    visuals: [], // templates on the canvas: {id, kind, title, items: [{label, text, value}]}
    asks: [], // good questions to ask next, as plain texts
    groups: { questions: { id: 'questions' }, asks: { id: 'asks' } }, // where the two lists are
    gone: [], // texts the person deleted, so they do not come back
    lines: [], // transcript: {k: 'mic' | 'captions' | 'typed', t: text, at, end, p: characters planned, mark}
    tail: [], // last two pasted lines, to spot what is new in the next paste
    chat: [], // {r: 'me' | 'claude' | 'sys', t, at}
    research: [], // {id, q, about, state, answer, detail, sure, sources, check}
    report: null,
    use: { fast: 0, main: 0, check: 0 },
  };
}

export const app = {
  meeting: blankMeeting(),
  meetings: new Map(),
  touched: false, // the open meeting changed since it was opened
  selected: null,
  fresh: new Set(), // ids that Claude just added or changed
  thinking: false,
  planning: false,
  looking: false,
  drawing: false, // filling a template
  waitingFor: '', // what Claude still needs to hear before it can plan
  job: null, // progress of Finish
  autoPlan: true,
  autoResearch: true,
};

/* A tiny event system, so the parts of the app do not have to know each other. */
const listeners = {};
export const on = (name, fn) => {
  (listeners[name] ??= []).push(fn);
};
export const emit = (name, data) => Promise.all((listeners[name] ?? []).map((fn) => fn(data)));

/* Steps and notes have slightly different fields. These hide the difference. */
export const isStep = (x) => 'title' in x;
export const labelOf = (x) => (isStep(x) ? x.title : x.text);
export const dueOf = (x) => (isStep(x) ? x.when : x.due) || '';
export const setLabel = (x, value) => {
  x[isStep(x) ? 'title' : 'text'] = value;
};
export const setDue = (x, value) => {
  x[isStep(x) ? 'when' : 'due'] = value;
};

export const findCard = (id) => app.meeting.cards.find((c) => c.id === id);
export const findStep = (id) => app.meeting.plan.find((s) => s.id === id);
export const findVisual = (id) => app.meeting.visuals.find((v) => v.id === id);
export const findItem = (id) => findCard(id) ?? findStep(id);
export const findThing = (id) => findItem(id) ?? findVisual(id) ?? app.meeting.groups[id];
export const findLink = (id) => app.meeting.links.find((l) => l.id === id);
export const findings = () => app.meeting.research.filter((r) => r.state === 'done');

export const isEmpty = (m) =>
  ![m.cards, m.plan, m.lines, m.chat, m.visuals, m.name, m.goal].some((part) => part?.length);

/** Characters of transcript that Claude has not planned from yet. */
export const unplanned = () =>
  app.meeting.lines.reduce((sum, l) => sum + Math.max(0, l.t.length - (l.p || 0)), 0);

export function changed() {
  app.touched = true;
  app.meeting.updated = Date.now();
  app.meetings.set(app.meeting.id, app.meeting);
  emit('changed');
}

/* Undo */
const history = [];
const BOARD = ['cards', 'plan', 'links', 'visuals', 'asks', 'groups', 'gone'];

export function remember() {
  const board = Object.fromEntries(BOARD.map((key) => [key, app.meeting[key]]));
  history.push(JSON.stringify(board));
  if (history.length > 60) history.shift();
  emit('history', history.length);
}
export function forgetLast() {
  history.pop();
  emit('history', history.length);
}
export function clearHistory() {
  history.length = 0;
  emit('history', 0);
}
export function undo() {
  const last = history.pop();
  if (!last) return;
  Object.assign(app.meeting, JSON.parse(last));
  app.fresh.clear();
  if (!findThing(app.selected) && !findLink(app.selected)) app.selected = null;
  emit('history', history.length);
  changed();
  emit('draw');
}

/** Takes a step, note or arrow off the canvas. */
export function removeItem(id) {
  const m = app.meeting;
  m.cards = m.cards.filter((c) => c.id !== id);
  m.plan = m.plan.filter((s) => s.id !== id);
  m.visuals = m.visuals.filter((v) => v.id !== id);
  m.links = m.links.filter((l) => l.id !== id && l.a !== id && l.b !== id);
  if (app.selected === id) app.selected = null;
}
