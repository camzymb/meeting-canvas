import assert from 'node:assert/strict';
import { test } from 'node:test';
import './fakes.mjs';
import { cleaned, upgrade } from '../js/meetings.js';
import { readReport, toMarkdown } from '../js/report.js';
import { addQuestions, fillIn } from '../js/research.js';
import { app, blankMeeting } from '../js/state.js';
import { parseJson, siteOf } from '../js/util.js';
import { numberIn } from '../js/visuals.js';
import { newPart } from '../js/you.js';

test('reads JSON with text or a code fence around it', () => {
  assert.deepEqual(parseJson('{"a":1}'), { a: 1 });
  assert.deepEqual(parseJson('Here it is:\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(parseJson('Sure. {"a":1} Done.'), { a: 1 });
  assert.throws(() => parseJson('no data'), { code: 'invalid_json' });
});

test('only normal web links count as links', () => {
  assert.equal(siteOf('https://www.example.com/a'), 'example.com');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'x']) {
    assert.equal(siteOf(bad), '');
  }
});

test('keeps only sources that the search returned', () => {
  const question = { state: 'looking' };
  const answer = {
    answer: 'Yes',
    sure: 'yes',
    sources: [
      { title: 'Real', url: 'https://real.com/page?utm=1' },
      { title: 'Made up', url: 'https://made-up.com' },
      { title: 'Bad', url: 'javascript:alert(1)' },
    ],
  };
  fillIn(question, answer, [{ title: 'Real', url: 'https://real.com/page' }]);
  assert.deepEqual(
    question.sources.map((s) => s.title),
    ['Real'],
  );
  fillIn(question, undefined, []);
  assert.equal(question.state, 'failed');
});

test('does not ask the same question twice', () => {
  app.meeting = blankMeeting();
  addQuestions([{ q: 'How long?' }, { q: ' how  LONG? ' }, { q: '' }]);
  assert.equal(app.meeting.research.length, 1);
});

test('finds only the new part of a pasted transcript', () => {
  const first = newPart('Ana: hi\nBen: we ship on', []);
  assert.equal(first.text, 'Ana: hi\nBen: we ship on');
  const second = newPart('Ana: hi\nBen: we ship on Tuesday\nAna: ok', first.tail);
  assert.equal(second.text, 'Tuesday\nAna: ok');
  assert.equal(newPart('Ana: hi\nBen: we ship on Tuesday\nAna: ok', second.tail).text, '');
});

test('reads numbers the way people write them', () => {
  assert.equal(numberIn('1,200 kr'), 1200);
  assert.equal(numberIn('45%'), 45);
  assert.equal(numberIn('3,5 million'), 3.5);
  assert.equal(numberIn('none'), 0);
});

test('opens meetings from the first version', () => {
  const old = { id: 'm1', cards: [{ id: 'c', type: 'todo', text: 'x', pin: true, y: 10 }] };
  const meeting = upgrade(old);
  assert.equal(meeting.cards[0].y, 240);
  assert.deepEqual(meeting.visuals, []);
});

test('a strange backup file cannot break the app', () => {
  const meeting = cleaned({
    id: '../../x',
    v: 2,
    name: { html: '<b>' },
    plan: 'text',
    cards: [{ id: 'c1', type: 'unknown', text: 'x' }, null, { id: 'c2', type: 'todo', text: 'ok' }],
    visuals: [{ id: 'v1', kind: 'nope', title: 'x', items: [] }],
  });
  assert.match(meeting.id, /^m\w+$/);
  assert.equal(meeting.name, '');
  assert.deepEqual(meeting.plan, []);
  assert.deepEqual(
    meeting.cards.map((c) => c.id),
    ['c2'],
  );
  assert.deepEqual(meeting.visuals, []);
});

test('writes the report as Markdown', () => {
  app.meeting = blankMeeting();
  app.meeting.name = 'Numbers';
  const data = {
    summary: 'All good.',
    sections: [
      { title: 'Table', head: ['What', 'Value'], rows: [['Visits', '10|20']] },
      { title: 'Empty' },
      { title: 'List', items: ['One'] },
    ],
    subject: 'Hi',
    email: 'Text',
  };
  app.meeting.report = readReport(data, 'numbers', null);
  const text = toMarkdown();
  assert.match(text, /\| Visits \| 10\/20 \|/);
  assert.match(text, /## List\n- One/);
  assert.doesNotMatch(text, /Empty/);
});
