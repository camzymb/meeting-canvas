/** The home page, with every meeting as a card. */
import { MEETINGS } from './config.js';
import { backup, newest, openMeeting, restore, save } from './meetings.js';
import { platform } from './platform.js';
import { app, blankMeeting, isEmpty, on } from './state.js';
import { toast } from './ui.js';
import { $, el } from './util.js';

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
const isOpen = () => !$('home').hidden;

function card(meeting) {
  const { name, goal, plan, cards, created, report, type, guess, lines } = meeting;
  const day = new Date(created).toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const kind = MEETINGS[type] ?? MEETINGS[guess] ?? MEETINGS.general;
  const preview = [...plan.map((s) => s.title), ...cards.map((c) => c.text)].slice(0, 3);
  const words = [name, goal, ...plan.map((s) => s.title), ...cards.map((c) => c.text)];
  const node = el(
    'button',
    { className: 'meeting', onclick: () => leave(meeting) },
    el('strong', {}, name || 'Untitled meeting'),
    el('small', {}, `${day}, ${kind.name.toLowerCase()}`),
    el('ul', {}, ...preview.map((text) => el('li', {}, text))),
    el(
      'small',
      {},
      `${plural(plan.length, 'step')}, ${plural(cards.length, 'note')}${report ? ', report ready' : ''}`,
    ),
  );
  node.dataset.words = [...words, ...lines.map((l) => l.t)].join(' ').toLowerCase();
  return node;
}

function drawHome() {
  const open = isEmpty(app.meeting) ? [] : [app.meeting];
  const list = [...open, ...newest()].sort((a, b) => b.updated - a.updated);
  const add = el(
    'button',
    { className: 'meeting add', onclick: () => leave(blankMeeting()) },
    el('strong', {}, 'New meeting'),
  );
  $('meetings').replaceChildren(add, ...list.map(card));
  filter();
  $('backup').hidden = !platform.saveFile || !list.length;
}

function filter() {
  const wanted = $('homeSearch').value.trim().toLowerCase();
  for (const node of $('meetings').querySelectorAll('[data-words]')) {
    node.hidden = !node.dataset.words.includes(wanted);
  }
}

export function openHome() {
  if (app.touched) save();
  $('home').hidden = false;
  drawHome();
}

function leave(meeting) {
  $('home').hidden = true;
  if (meeting !== app.meeting) openMeeting(meeting);
}

async function bringBack(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    const count = await restore(await file.text());
    toast(count ? `${plural(count, 'meeting')} restored.` : 'Nothing new in that backup.');
  } catch {
    toast('That file is not a backup of this app.');
  }
  drawHome();
}

export function startHome() {
  $('homeSearch').oninput = filter;
  $('backup').onclick = async () => {
    const day = new Date().toLocaleDateString('sv'); // 2026-12-31
    try {
      await platform.saveFile(`meeting-canvas backup ${day}.json`, backup(), 'application/json');
    } catch {
      toast('The backup was not saved.');
    }
  };
  $('restore').onchange = bringBack;
  on('home', openHome);
  for (const name of ['arrived', 'opened', 'files']) on(name, () => isOpen() && drawHome());
}
