/** The menu: meetings, settings and help. */
import { tidy } from './canvas.js';
import { LANGUAGES, MEETINGS } from './config.js';
import { openHome } from './home.js';
import { deleteMeeting, openMeeting } from './meetings.js';
import { isPhone, language } from './mic.js';
import { platform } from './platform.js';
import { app, blankMeeting, changed } from './state.js';
import { showSheet } from './ui.js';
import { $, el, prefs } from './util.js';

const close = () => {
  $('menu').hidden = true;
  $('menuButton').setAttribute('aria-expanded', false);
};

function item(label, action, extra = '') {
  const run = () => {
    close();
    action();
  };
  return el('button', { onclick: run }, el('span', {}, label), el('small', {}, extra));
}

function toggle(label, key, pref) {
  const box = el('input', { type: 'checkbox', checked: app[key] });
  box.onchange = () => {
    app[key] = box.checked;
    prefs.set(pref, box.checked ? '1' : '0');
  };
  return el('label', {}, label, box);
}

function choice(label, options, value, onchange) {
  const select = el('select', {}, ...options.map(([v, text]) => el('option', { value: v }, text)));
  select.value = value;
  select.onchange = () => onchange(select.value);
  return el('label', {}, label, select);
}

function goalField() {
  const input = el('input', { value: app.meeting.goal, maxLength: 200 });
  input.onchange = () => {
    app.meeting.goal = input.value.trim();
    $('goal').value = app.meeting.goal;
    changed();
  };
  return el('label', { className: 'wide' }, 'What it is for', input);
}

function deleteButton() {
  const button = el('button', {}, 'Delete this meeting');
  let sure = false;
  button.onclick = () => {
    if (sure) {
      close();
      deleteMeeting();
      return;
    }
    sure = true;
    button.textContent = 'Press again to delete for good';
  };
  return button;
}

function open() {
  const types = Object.entries(MEETINGS).map(([key, { name }]) => [key, name]);
  const { install } = platform;
  $('menu').replaceChildren(
    item('All meetings', openHome),
    item('New meeting', () => openMeeting(blankMeeting())),
    item('Tidy up the canvas', tidy),
    el('hr'),
    goalField(),
    choice('Kind of meeting', [['auto', 'Let Claude decide'], ...types], app.meeting.type, (v) => {
      app.meeting.type = v;
      changed();
    }),
    el('hr'),
    toggle('Plan while we talk', 'autoPlan', 'autoPlan'),
    toggle('Look things up while we talk', 'autoResearch', 'autoResearch'),
    choice('Spoken language', Object.entries(LANGUAGES), language(), (v) => prefs.set('lang', v)),
    item('Hear everyone on a call', showHelp),
    ...(install
      ? [item(install.state === 'installed' ? 'Open as app' : 'Install as app', () => install.go())]
      : []),
    el('hr'),
    deleteButton(),
  );
  $('menu').hidden = false;
  $('menuButton').setAttribute('aria-expanded', true);
}

function showHelp() {
  const onLinux = /linux|cros/i.test(navigator.userAgent) && !isPhone();
  const part = (title, text) => [el('h3', {}, title), el('p', {}, text)];
  showSheet({
    title: 'Hear everyone on a call',
    body: [
      el(
        'p',
        {},
        'The mic hears your room. To get the others on the call too, pick one of these. Ask everyone first.',
      ),
      ...part(
        'Speakers',
        'Take off your headphones and play the call out loud. Have the call in another browser or app than this canvas, because Chrome can filter out its own sound.',
      ),
      ...(onLinux
        ? part(
            'Headphones on Linux',
            'Run scripts/meeting-mix.sh. It makes one microphone out of your voice and the call. Choose Meeting_mix as the microphone in Chrome, and have the call in Firefox or its own app.',
          )
        : []),
      ...part(
        'Captions, without the mic',
        'Turn on captions in the call, copy them and paste them on your side. If names are in the captions, the plan knows who said what.',
      ),
      ...part(
        'Keep this window visible',
        'The mic can stop when the window is hidden or minimised.',
      ),
    ],
  });
}

export function startMenu() {
  app.autoPlan = prefs.get('autoPlan', '1') === '1';
  app.autoResearch = prefs.get('autoResearch', '1') === '1';
  $('menuButton').onclick = () => ($('menu').hidden ? open() : close());
  document.addEventListener('pointerdown', (event) => {
    if (!event.target.closest('#menu, #menuButton')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
}
