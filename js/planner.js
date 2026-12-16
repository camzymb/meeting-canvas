/** Turns what was said into steps and notes, and answers the chat. */
import { askClaude, canAsk, explain, inTurn, ready } from './claude.js';
import { CONFIG, MEETINGS, NOTES } from './config.js';
import { chatPrompt, planPrompt } from './prompts.js';
import { research, researchLive, addQuestions } from './research.js';
import {
  app,
  changed,
  emit,
  findCard,
  findItem,
  forgetLast,
  remember,
  removeItem,
  unplanned,
} from './state.js';
import { toast } from './ui.js';
import { objects, sameText, str, uid } from './util.js';

let lastPlan = 0;
let pause = 0;

/**
 * Plans from the transcript.
 * live: runs by itself while people talk, with the cheapest model and no messages.
 * last: the final round, which also asks for things worth looking up.
 */
export function plan({ live = false, last = false } = {}) {
  if (app.planning || (live ? !canAsk() : !ready())) return Promise.resolve();
  if (!unplanned() && !last) {
    if (!live) toast('Nothing new to plan yet. Turn on the mic or paste what was said.');
    return Promise.resolve();
  }
  setPlanning(true);
  lastPlan = Date.now();

  return inTurn(async () => {
    const meeting = app.meeting;
    const read = meeting.lines.map((line) => [line, line.t.length]);
    const { data } = await askClaude(planPrompt({ last }), live ? 'fast' : 'main');
    for (const [line, length] of read) line.p = length;
    if (app.meeting !== meeting) return;

    if (MEETINGS[data.type]) meeting.guess = data.type;
    if (!meeting.name) meeting.name = str(data.name, 60);
    app.waitingFor = str(data.missing, 160);
    if (Array.isArray(data.ask)) {
      meeting.asks = data.ask
        .map((question) => str(question, 160))
        .filter(Boolean)
        .slice(0, 4);
    }
    const summary = applyUpdate(data);
    if (summary) meeting.chat.push({ r: 'sys', t: summary, at: Date.now() });
    changed();
    emit('draw', { message: summary });
    if (!last) researchLive();
  })
    .catch((error) => {
      if (last) throw error;
      toast(explain(error), 7000);
    })
    .finally(() => setPlanning(false));
}

function setPlanning(value) {
  app.planning = value;
  emit('planning');
}

/**
 * Called whenever new words arrive. Plans once enough was said, but not too often,
 * and also when people go quiet, so the last sentences are not left waiting.
 */
export function planLive() {
  clearTimeout(pause);
  if (!app.autoPlan) return;
  const { planEverySeconds, planAfterCharacters, planAfterSilence } = CONFIG;
  const idle = () => !app.planning && !app.thinking && !app.job;
  const waited = Date.now() - lastPlan > planEverySeconds * 1000;
  if (waited && idle() && unplanned() >= planAfterCharacters) {
    plan({ live: true });
    return;
  }
  pause = setTimeout(() => {
    if (idle() && unplanned() >= planAfterCharacters / 2) plan({ live: true });
  }, planAfterSilence * 1000);
}

/** Sends a chat message. label is what the person sees, when it differs from the question. */
export async function chat(question, label) {
  if (!ready()) return;
  const meeting = app.meeting;
  meeting.chat.push({ r: 'me', t: label ?? question, at: Date.now() });
  meeting.chat = meeting.chat.slice(-80);
  app.thinking = true;
  changed();
  emit('feed');
  try {
    await inTurn(async () => {
      const selectedId = findItem(app.selected)?.id;
      const prompt = chatPrompt({ meaning: label && question, selectedId });
      const { data } = await askClaude(prompt, 'main');
      if (app.meeting !== meeting) return;
      const summary = applyUpdate(data, { byPerson: true });
      const reply = str(data.reply, 4000) || summary || 'Done.';
      meeting.chat.push({ r: 'claude', t: reply, at: Date.now() });
      changed();
      emit('draw');
      research();
    });
  } catch (error) {
    meeting.chat.push({ r: 'sys', t: explain(error), at: Date.now() });
  }
  app.thinking = false;
  emit('feed');
}

/**
 * Puts Claude's changes on the canvas and returns a short summary of them.
 * byPerson: the person asked for this in the chat, so their own notes may change too.
 * byChecker: the final check, which may remove notes that Claude made.
 */
export function applyUpdate(update, { byPerson = false, byChecker = false } = {}) {
  remember();
  app.fresh.clear();
  const refs = new Map(); // names Claude gave to new things -> their real ids
  const idOf = (value) => refs.get(str(value)) ?? str(value);

  const removed = byPerson || byChecker ? removeFrom(update, byPerson) : 0;
  const edited = changeCards(update, byPerson);
  const added = addCards(update, byPerson, refs);
  const planned = replacePlan(update, byPerson, refs);
  addLinks(update, byPerson, idOf);
  addQuestions(objects(update.lookups).slice(0, 4), idOf);

  const count = (n, verb) => n > 0 && `${verb} ${n} note${n > 1 ? 's' : ''}`;
  const summary = [
    planned && 'updated the plan',
    count(added, 'added'),
    count(edited, 'changed'),
    count(removed, 'removed'),
  ]
    .filter(Boolean)
    .join(', ');
  if (!summary) {
    forgetLast();
    return '';
  }
  return summary[0].toUpperCase() + summary.slice(1) + '.';
}

function removeFrom(update, byPerson) {
  const ids = (Array.isArray(update.remove) ? update.remove : []).map((id) => str(id));
  const allowed = ids.filter((id) => {
    const item = findItem(id);
    return item && (byPerson || (!item.mine && !item.rid));
  });
  allowed.forEach(removeItem);
  return allowed.length;
}

function changeCards(update, byPerson) {
  let count = 0;
  for (const change of objects(update.change)) {
    const card = findCard(str(change.id));
    if (!card) continue;
    const before = JSON.stringify(card);
    if (typeof change.done === 'boolean') card.done = change.done;
    if (!card.mine || byPerson) {
      if (NOTES[change.type]) card.type = change.type;
      for (const key of ['text', 'owner', 'due']) {
        if (str(change[key])) card[key] = str(change[key]);
      }
    }
    if (JSON.stringify(card) === before) continue;
    app.fresh.add(card.id);
    count++;
  }
  return count;
}

function addCards(update, byPerson, refs) {
  const m = app.meeting;
  const taken = new Set([...m.cards.map((c) => c.text), ...(byPerson ? [] : m.gone)].map(sameText));
  let count = 0;
  for (const note of objects(update.add).slice(0, byPerson ? 20 : 8)) {
    const text = str(note.text);
    const known = NOTES[note.type] && note.type !== 'finding';
    if (!text || !known || taken.has(sameText(text))) continue;
    taken.add(sameText(text));
    const plain = note.type === 'decision';
    const card = {
      id: uid('c'),
      type: note.type,
      text,
      owner: plain ? '' : str(note.owner, 60),
      due: plain ? '' : str(note.due, 60),
      done: false,
    };
    m.cards.push(card);
    app.fresh.add(card.id);
    if (str(note.ref)) refs.set(str(note.ref), card.id);
    count++;
  }
  return count;
}

/** Swaps in the new list of steps, but keeps the steps that the person edited. */
function replacePlan(update, byPerson, refs) {
  const m = app.meeting;
  if (!Array.isArray(update.plan) || (!update.plan.length && m.plan.length)) return false;
  const picture = () => JSON.stringify(m.plan.map((s) => [s.title, s.owner, s.when, !!s.done]));
  const before = picture();
  const old = new Map(m.plan.map((s) => [s.id, s]));

  const next = [];
  for (const step of objects(update.plan).slice(0, byPerson ? 16 : 9)) {
    const existing = old.get(str(step.id));
    const done = typeof step.done === 'boolean' ? step.done : Boolean(existing?.done);
    const fields = { owner: str(step.owner, 60), when: str(step.when, 60), done };
    const title = str(step.title, 120);
    if (existing) {
      old.delete(existing.id);
      const keep = existing.mine && !byPerson;
      next.push(
        keep
          ? { ...existing, done: existing.done || done }
          : { ...existing, ...fields, title: title || existing.title },
      );
    } else if (title) {
      const created = { id: uid('s'), title, ...fields };
      if (str(step.id)) refs.set(str(step.id), created.id);
      next.push(created);
    }
  }
  if (!byPerson) {
    m.plan.forEach((step, index) => {
      if (step.mine && old.has(step.id)) next.splice(Math.min(index, next.length), 0, step);
    });
  }
  m.plan = next;
  m.links = m.links.filter((l) => findItem(l.a) && findItem(l.b));
  return picture() !== before;
}

function addLinks(update, byPerson, idOf) {
  const m = app.meeting;
  for (const link of objects(update.links).slice(0, byPerson ? 20 : 4)) {
    const a = idOf(link.from);
    const b = idOf(link.to);
    const exists = m.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
    if (a !== b && findItem(a) && findItem(b) && !exists) m.links.push({ id: uid('l'), a, b });
  }
}
