import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import './fakes.mjs';
import { applyUpdate } from '../js/planner.js';
import { app, blankMeeting, undo } from '../js/state.js';

const step = (id, title, more = {}) => ({ id, title, owner: '', when: '', done: false, ...more });
const card = (id, type, text, more = {}) => ({
  id,
  type,
  text,
  owner: '',
  due: '',
  done: false,
  ...more,
});

beforeEach(() => {
  app.meeting = blankMeeting();
});

test('adds notes and steps, and says what changed', () => {
  const summary = applyUpdate({
    plan: [{ id: '', title: 'Write the script', owner: 'Maya', when: 'Friday' }],
    add: [{ type: 'todo', text: 'Ask Lena' }],
  });
  assert.equal(summary, 'Updated the plan, added 1 note.');
  assert.equal(app.meeting.plan[0].owner, 'Maya');
  assert.equal(app.meeting.cards[0].text, 'Ask Lena');
});

test('ignores repeats, deleted notes, unknown types and wrong shapes', () => {
  app.meeting.cards = [card('c1', 'todo', 'Ask Lena')];
  app.meeting.gone = ['Old idea'];
  const summary = applyUpdate({
    add: [
      { type: 'todo', text: ' ask  lena ' },
      { type: 'idea', text: 'Old idea' },
      { type: 'virus', text: 'x' },
      { type: 'finding', text: 'Not allowed here' },
      null,
      'text',
      { type: 'todo' },
    ],
    plan: 'nothing',
    change: { id: 'c1' },
  });
  assert.equal(summary, '');
  assert.equal(app.meeting.cards.length, 1);
});

test('never changes what the person edited, unless the person asks', () => {
  app.meeting.cards = [card('c1', 'todo', 'My words', { mine: true })];
  app.meeting.plan = [step('s1', 'My step', { mine: true }), step('s2', 'Second')];
  const change = { change: [{ id: 'c1', text: 'New words', done: true }], plan: [step('s2', 'B')] };

  applyUpdate(change);
  assert.equal(app.meeting.cards[0].text, 'My words');
  assert.equal(app.meeting.cards[0].done, true);
  assert.deepEqual(
    app.meeting.plan.map((s) => s.title),
    ['My step', 'B'],
  );

  applyUpdate(change, { byPerson: true });
  assert.equal(app.meeting.cards[0].text, 'New words');
  assert.deepEqual(
    app.meeting.plan.map((s) => s.title),
    ['B'],
  );
});

test('only removes notes for the person or the final check', () => {
  app.meeting.cards = [card('c1', 'todo', 'A'), card('c2', 'note', 'B', { mine: true })];
  applyUpdate({ remove: ['c1', 'c2'] });
  assert.equal(app.meeting.cards.length, 2);
  applyUpdate({ remove: ['c1', 'c2'] }, { byChecker: true });
  assert.deepEqual(
    app.meeting.cards.map((c) => c.id),
    ['c2'],
  );
});

test('connects a new note to a step through its name', () => {
  app.meeting.plan = [step('s1', 'Film')];
  applyUpdate(
    { add: [{ ref: 'n1', type: 'todo', text: 'Book a room' }], links: [{ from: 'n1', to: 's1' }] },
    { byPerson: true },
  );
  const [link] = app.meeting.links;
  assert.deepEqual([link.a, link.b], [app.meeting.cards[0].id, 's1']);
});

test('undo brings the board back', () => {
  app.meeting.cards = [card('c1', 'todo', 'A')];
  applyUpdate({ add: [{ type: 'idea', text: 'B' }] });
  assert.equal(app.meeting.cards.length, 2);
  undo();
  assert.equal(app.meeting.cards.length, 1);
});
