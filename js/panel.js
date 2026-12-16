/** The side panel with the chat, the web research and the tools. */
import { canSearch, ready } from './claude.js';
import { SHORTCUTS, TEMPLATES } from './config.js';
import { chat } from './planner.js';
import { findingView } from './report.js';
import { addQuestions, research } from './research.js';
import { app, changed, on } from './state.js';
import { toast } from './ui.js';
import { $, el } from './util.js';
import { addVisual } from './visuals.js';

const TABS = {
  chat: { button: 'tabChat', hint: 'Ask, or type / for shortcuts', send: 'Send' },
  research: { button: 'tabResearch', hint: 'What should be looked up?', send: 'Look up' },
  tools: { button: 'tabTools', hint: 'What should it show? (optional)', send: '' },
};
let tab = 'chat';

export const isNarrow = () => innerWidth < 900;

export function openPanel(open, next = tab) {
  tab = next;
  $('panel').hidden = !open;
  $('chatTool').setAttribute('aria-pressed', open && tab !== 'tools');
  $('toolsTool').setAttribute('aria-pressed', open && tab === 'tools');
  if (open) drawPanel(true);
}
const toggle = (name) => openPanel($('panel').hidden || tab !== name, name);

function chatView() {
  const rows = app.meeting.chat.map((c) => el('p', { className: c.r }, c.t));
  if (!rows.length) {
    const tries = SHORTCUTS.slice(0, 4).map(([label, question]) =>
      el('button', { className: 'try', onclick: () => chat(question, label) }, label),
    );
    rows.push(hint('Ask about the meeting, or say what to change on the canvas.'), ...tries);
  }
  if (app.thinking) rows.push(hint('Thinking'));
  return rows;
}

function researchView() {
  const rows = app.meeting.research.map((question) => {
    const view = findingView(question);
    view.id = `research-${question.id}`;
    return view;
  });
  if (rows.length) return rows;
  return [
    hint(
      canSearch()
        ? 'Questions from the meeting that the web can answer show up here with their sources. Only the question is sent to the search, never your transcript.'
        : 'Web search is not available here.',
    ),
  ];
}

function toolsView() {
  const tiles = Object.entries(TEMPLATES).map(([kind, { name }]) =>
    el(
      'button',
      {
        className: 'tile',
        onclick: () => {
          addVisual(kind, $('panelText').value.trim());
          $('panelText').value = '';
          if (isNarrow()) openPanel(false);
        },
      },
      el('span', { className: `icon ${kind}` }, ...Array.from({ length: 4 }, () => el('i'))),
      name,
    ),
  );
  return [
    hint('Pick one. Claude fills it from the meeting, and you can click any text to change it.'),
    el('div', { className: 'tiles' }, ...tiles),
  ];
}

const hint = (text) => el('p', { className: 'hint' }, text);

export function drawPanel(toEnd = false) {
  if ($('panel').hidden) return;
  const feed = $('feed');
  const atEnd = toEnd || feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80;
  for (const [name, { button }] of Object.entries(TABS)) {
    $(button).setAttribute('aria-selected', tab === name);
  }
  $('panelText').placeholder = TABS[tab].hint;
  $('panelSend').textContent = TABS[tab].send;
  $('panelSend').hidden = !TABS[tab].send;
  feed.replaceChildren(...{ chat: chatView, research: researchView, tools: toolsView }[tab]());
  if (atEnd && tab === 'chat') feed.scrollTop = feed.scrollHeight;
}

/** The list of shortcuts that opens when the message starts with a slash. */
function drawShortcuts() {
  const value = $('panelText').value;
  const word = value.slice(1).toLowerCase();
  const open = tab === 'chat' && value.startsWith('/');
  const matches = open ? SHORTCUTS.filter(([label]) => label.toLowerCase().includes(word)) : [];
  $('shortcuts').hidden = !matches.length;
  $('shortcuts').replaceChildren(
    ...matches.map(([label, question]) =>
      el('button', { type: 'button', onclick: () => send(question, label) }, label),
    ),
  );
}

function clearBox() {
  $('panelText').value = '';
  $('panelText').style.height = '';
  drawShortcuts();
}

function send(question, label) {
  clearBox();
  chat(question, label);
}

function submit(event) {
  event.preventDefault();
  const value = $('panelText').value.trim();
  if (!value || tab === 'tools') return;
  if (!$('shortcuts').hidden) {
    $('shortcuts').firstChild.click();
    return;
  }
  if (tab === 'chat') {
    if (!app.thinking) send(value);
    return;
  }
  if (!ready()) return;
  if (!canSearch()) {
    toast('Web search is not available here.');
    return;
  }
  clearBox();
  addQuestions([{ q: value }]);
  changed();
  research();
  drawPanel(true);
}

export function startPanel() {
  for (const [name, { button }] of Object.entries(TABS)) {
    $(button).onclick = () => {
      openPanel(true, name);
      drawShortcuts();
    };
  }
  $('chatTool').onclick = () => toggle(tab === 'tools' ? 'chat' : tab);
  $('toolsTool').onclick = () => toggle('tools');
  $('panelClose').onclick = () => openPanel(false);
  $('panelForm').onsubmit = submit;
  const box = $('panelText');
  box.oninput = () => {
    drawShortcuts();
    box.style.height = 'auto';
    box.style.height = `${Math.min(150, box.scrollHeight)}px`;
  };
  box.onkeydown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    $('panelForm').requestSubmit();
  };
  for (const name of ['feed', 'draw', 'arrived']) on(name, () => drawPanel());
  on('opened', () => drawPanel(true));
  on('source', (id) => {
    openPanel(true, 'research');
    $(`research-${id}`)?.scrollIntoView({ block: 'center' });
  });
}
