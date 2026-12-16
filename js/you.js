/** Your side: what the microphone hears in pink, and what you write in purple. */
import { plan, planLive } from './planner.js';
import { app, changed, emit, on } from './state.js';
import { toast } from './ui.js';
import { $, clock, el, squash } from './util.js';

const NEW_NOTE_AFTER_MS = 15_000;
const FULL_NOTE = 170; // characters, after which the next sentence starts a new note
const LONGEST_NOTE = 320;

const nodes = new WeakMap(); // transcript line -> element
let guess = '';

/** Adds words to the transcript. source is 'mic', 'captions' or 'typed'. */
export function hear(text, source) {
  const now = Date.now();
  const { lines } = app.meeting;
  const last = lines.at(-1);
  const full =
    last && (last.t.length > LONGEST_NOTE || (last.t.length > FULL_NOTE && /[.!?]$/.test(last.t)));
  const goesOn =
    source === 'mic' && last?.k === 'mic' && now - last.end < NEW_NOTE_AFTER_MS && !full;
  if (goesOn) {
    last.t += text;
    last.end = now;
  } else {
    lines.push({ k: source, t: text.trim(), at: now, end: now, p: 0 });
  }
  guess = '';
  changed();
  drawYou();
  planLive();
}

/** Shows words that are still being recognised. */
export function showGuess(text) {
  guess = text;
  $('guess').textContent = text;
  $('guess').hidden = !text;
  scrollDown();
}

/** Finds what is new when someone pastes the same, longer transcript again. */
export function newPart(text, tail) {
  const lines = text.split('\n').map(squash).filter(Boolean);
  const [before, last] = tail;
  let from = 0;
  let rest = '';
  for (let i = lines.length - 1; last && i >= 0; i--) {
    if (!lines[i].startsWith(last)) continue;
    if (i > 0 && before && lines[i - 1] !== before) continue;
    from = i + 1;
    rest = lines[i].slice(last.length).trim();
    break;
  }
  return {
    text: [rest, ...lines.slice(from)].filter(Boolean).join('\n'),
    tail: lines.length > 1 ? lines.slice(-2) : [last ?? '', lines[0] ?? ''],
  };
}

function submit(event) {
  event.preventDefault();
  const raw = $('yourText').value.trim();
  if (!raw) return;
  $('yourText').value = '';
  $('yourText').style.height = '';
  if (!raw.includes('\n') && raw.length < 400) {
    hear(raw, 'typed');
    return;
  }
  const pasted = newPart(raw, app.meeting.tail);
  app.meeting.tail = pasted.tail;
  if (!pasted.text) {
    toast('Nothing new in that paste.');
    return;
  }
  hear(pasted.text, 'captions');
  plan();
}

export function markLast() {
  const last = app.meeting.lines.at(-1);
  if (!last) return;
  last.mark = true;
  last.end = 0; // the next words start a new note
  changed();
  drawYou();
  toast('Marked as important.', 1800);
}

function makeNote(line) {
  const text = el('div', { className: 'text', contentEditable: 'true', spellcheck: false });
  text.setAttribute('aria-label', 'What was said. You can change it.');
  text.onkeydown = (event) => {
    if (event.key !== 'Escape' && !(event.key === 'Enter' && !event.shiftKey)) return;
    event.preventDefault();
    text.blur();
  };
  text.onblur = () => {
    const value = text.innerText.trim();
    if (value === line.t) return;
    if (value) Object.assign(line, { t: value, p: 0 });
    else removeLine(line);
    changed();
    drawYou();
    planLive();
  };
  const star = el('button', { className: 'star', title: 'Mark as important' }, '★');
  star.onclick = () => {
    line.mark = !line.mark;
    changed();
    drawYou();
  };
  const copy = el('button', { title: 'Duplicate' }, '⧉');
  copy.setAttribute('aria-label', 'Duplicate this note');
  copy.onclick = () => {
    const { lines } = app.meeting;
    lines.splice(lines.indexOf(line) + 1, 0, { ...line, p: line.t.length, end: 0 });
    changed();
    drawYou();
  };
  const send = el('button', { title: 'Copy to the canvas' }, '→');
  send.setAttribute('aria-label', 'Copy this note to the canvas');
  send.onclick = () => emit('to-canvas', line.t);
  const bin = el('button', { title: 'Delete' }, '×');
  bin.setAttribute('aria-label', 'Delete this note');
  bin.onclick = () => {
    removeLine(line);
    changed();
    drawYou();
  };
  const top = el(
    'div',
    { className: 'top' },
    el('time', {}, clock(line.at)),
    star,
    copy,
    send,
    bin,
  );
  return el('div', {}, top, text);
}

function removeLine(line) {
  app.meeting.lines = app.meeting.lines.filter((l) => l !== line);
}

export function drawYou() {
  const list = $('yourNotes');
  const atBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 90;
  const { lines } = app.meeting;
  const wanted = lines.map((line) => {
    if (!nodes.has(line)) nodes.set(line, makeNote(line));
    const node = nodes.get(line);
    node.className = `yours ${line.k === 'typed' ? 'typed' : 'heard'}${line.mark ? ' marked' : ''}`;
    node.querySelector('.star').setAttribute('aria-pressed', Boolean(line.mark));
    const text = node.lastChild;
    if (text !== document.activeElement && text.textContent !== line.t) text.textContent = line.t;
    return node;
  });
  // Only touch the page where something moved, so nobody loses their cursor.
  wanted.forEach((node, i) => {
    if (list.children[i] !== node) list.insertBefore(node, list.children[i] ?? null);
  });
  while (list.children.length > wanted.length) list.lastChild.remove();
  $('youEmpty').hidden = lines.length > 0 || Boolean(guess);
  $('guess').hidden = !guess;
  if (atBottom) scrollDown();
}

const scrollDown = () => {
  $('yourNotes').parentElement.scrollTop = $('yourNotes').parentElement.scrollHeight;
};

export function startYou() {
  $('yourForm').onsubmit = submit;
  const box = $('yourText');
  box.oninput = () => {
    box.style.height = 'auto';
    box.style.height = `${Math.min(140, box.scrollHeight)}px`;
  };
  box.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    $('yourForm').requestSubmit();
  };
  on('opened', drawYou);
  on('arrived', drawYou);
  drawYou();
  emit('feed');
}
