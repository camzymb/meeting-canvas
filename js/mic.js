/** The microphone button. */
import { CONFIG, LANGUAGES } from './config.js';
import { platform } from './platform.js';
import { plan } from './planner.js';
import { app, on, unplanned } from './state.js';
import { closeSheet, copyText, showSheet, toast } from './ui.js';
import { $, el, prefs } from './util.js';
import { hear, showGuess } from './you.js';

const QUIET_SECONDS = 15;

const PROBLEMS = {
  hidden: 'The mic stopped because this window was hidden. Press it to go on.',
  time_limit: 'The mic stops after 60 minutes. Press it to go on.',
  not_granted: 'The microphone is blocked. Allow it for this page in your browser.',
  unavailable: 'Listening does not work in that language here. Pick another one in the menu.',
  rate_limited: 'The microphone is busy somewhere else. Try again in a moment.',
  upstream_error: 'The mic dropped out. Press it to go on.',
  dismissed: 'Press the mic again and allow it when asked.',
};

export const language = () => {
  const saved = prefs.get('lang', 'en');
  return LANGUAGES[saved] ? saved : 'en';
};

let startedAt = 0;
let heardAnything = false;
let ticking = 0;

export const isPhone = () =>
  /android|iphone|ipad/i.test(navigator.userAgent) ||
  (/mac/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

function drawStatus() {
  const seconds = Math.floor((Date.now() - startedAt) / 1000);
  const two = (n) => String(n).padStart(2, '0');
  $('micTime').textContent = `${two(Math.floor(seconds / 60))}:${two(seconds % 60)}`;
  $('micHint').textContent = heardAnything
    ? 'Listening'
    : seconds < QUIET_SECONDS
      ? 'Listening. Say something to test it.'
      : 'Nothing heard yet. Check which microphone your browser uses.';
}

function onState({ state, reason }) {
  const live = state === 'listening';
  $('mic').classList.toggle('live', live || state === 'finishing');
  $('mic').setAttribute('aria-pressed', live);
  $('mic').setAttribute('aria-label', live ? 'Turn off the microphone' : 'Turn on the microphone');
  $('micStatus').hidden = state === 'idle';
  if (state === 'starting') {
    $('micTime').textContent = '';
    $('micHint').textContent = 'Starting. Allow the microphone if you are asked.';
  }
  if (live && !ticking) {
    startedAt = Date.now();
    heardAnything = false;
    drawStatus();
    ticking = setInterval(drawStatus, 1000);
  }
  if (state !== 'idle') return;
  clearInterval(ticking);
  ticking = 0;
  showGuess('');
  if (PROBLEMS[reason]) toast(PROBLEMS[reason], 8000);
  if (app.autoPlan && !app.job && unplanned()) plan({ live: true });
}

function askEveryone() {
  const start = el('button', {
    onclick: () => {
      prefs.set('consent', '1');
      listen();
      closeSheet();
    },
  });
  start.textContent = 'Everyone agrees, start';
  showSheet({
    title: 'Is everyone okay with this?',
    body: [
      el(
        'p',
        {},
        'The mic turns everything it hears into text, and Claude reads that text to plan the meeting. This app does not save the sound.',
      ),
      el(
        'p',
        {},
        'Tell everyone before you start, and only go on if they agree. In many countries you need their permission.',
      ),
    ],
    buttons: [start],
  });
}

function explainNoMic() {
  const phone = isPhone();
  const link = CONFIG.pageLink;
  showSheet({
    title: phone ? 'Use the mic on your computer' : 'Open this in Chrome for the mic',
    body: [
      el(
        'p',
        {},
        phone
          ? 'A phone cannot listen to the call from here. Open your canvas on your computer in Chrome and press the mic there. This screen follows along.'
          : 'The microphone does not work in this window, but it does in Chrome.',
      ),
      ...(link
        ? [el('p', {}, el('a', { href: link, target: '_blank', rel: 'noopener' }, link))]
        : []),
      el(
        'p',
        {},
        'You can also use the microphone on your keyboard, or paste captions on your side.',
      ),
    ],
    buttons: link
      ? [el('button', { onclick: (e) => copyText(e.currentTarget, link) }, 'Copy link')]
      : [],
  });
}

function listen() {
  platform.speech.start(language()).catch((error) => {
    if (error?.code !== 'stopped') toast(PROBLEMS[error?.code] ?? PROBLEMS.upstream_error, 7000);
  });
}

function press() {
  if (!platform.speech) {
    if (platform.speechChecked) explainNoMic();
    else toast('Getting the mic ready. Press again in a moment.');
  } else if (platform.speech.active()) platform.speech.stop().catch(() => {});
  else if (prefs.get('consent', '') === '1') listen();
  else askEveryone();
}

/** Called once it is known whether this window can listen. */
export function connectMic() {
  $('mic').classList.toggle('off', !platform.speech);
  if (!platform.speech) return;
  platform.speech.onPartial((text) => {
    if (text.trim()) heardAnything = true;
    showGuess(text);
  });
  platform.speech.onFinal((text) => {
    if (!text.trim()) return;
    heardAnything = true;
    showGuess('');
    hear(text, 'mic');
  });
  platform.speech.onState(onState);
}

export function startMic() {
  $('mic').onclick = press;
  on('leaving', async () => {
    if (platform.speech?.active()) await platform.speech.stop().catch(() => {});
  });
}
