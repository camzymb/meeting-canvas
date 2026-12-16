/** Starts the app and connects the buttons that belong to no other part. */
import { startCanvas } from './canvas.js';
import { onRateLimit } from './claude.js';
import { playDemo } from './demo.js';
import { finishOrShow } from './finish.js';
import { openHome, startHome } from './home.js';
import { rename, save, startMeetings } from './meetings.js';
import { startMenu } from './menu.js';
import { connectMic, isPhone, startMic } from './mic.js';
import { openPanel, startPanel } from './panel.js';
import { plan } from './planner.js';
import { platform, startPlatform } from './platform.js';
import { app, changed, emit, on, unplanned } from './state.js';
import { startUi, toast } from './ui.js';
import { $, clock } from './util.js';
import { markLast, startYou } from './you.js';

const WIDE_ENOUGH_FOR_CHAT = 1280;

/** The line on Claude's side that says what is going on. */
function drawStatus() {
  const { meeting, planning, drawing, job, looking, waitingFor } = app;
  const planned = meeting.plan.length + meeting.cards.length > 0;
  const updated = meeting.updated ? `Up to date at ${clock(meeting.updated)}` : '';
  let status = 'Waits for a few sentences, then starts planning';
  if (job) status = 'Finishing the meeting';
  else if (planning) status = 'Planning';
  else if (drawing) status = 'Filling the template';
  else if (looking) status = 'Looking something up';
  else if (waitingFor && !planned) status = `Still needs: ${waitingFor}`;
  else if (planned) status = unplanned() ? 'Listening for more' : updated;
  $('claudeStatus').textContent = status;
  $('claudeStatus').classList.toggle('busy', planning || drawing || looking || Boolean(job));
  $('planNow').disabled = planning || Boolean(job);
  $('finish').textContent = job ? 'Working' : meeting.report ? 'Report' : 'Finish';
}

function drawNames() {
  if (document.activeElement !== $('name')) $('name').value = app.meeting.name;
  if (document.activeElement !== $('goal')) $('goal').value = app.meeting.goal;
}

/** On a small screen, only one side shows at a time. */
function showSide(side) {
  document.body.dataset.side = side;
  $('showYou').setAttribute('aria-pressed', side === 'you');
  $('showClaude').setAttribute('aria-pressed', side === 'claude');
}

function connectButtons() {
  $('name').oninput = () => rename($('name').value);
  $('goal').oninput = () => {
    app.meeting.goal = $('goal').value;
    changed();
  };
  for (const id of ['name', 'goal']) {
    $(id).onkeydown = (event) => {
      if (event.key === 'Enter') event.target.blur();
    };
  }
  $('demo').onclick = playDemo;
  $('planNow').onclick = () => plan();
  $('finish').onclick = finishOrShow;
  $('mark').onclick = markLast;
  $('homeButton').onclick = openHome;
  $('showYou').onclick = () => showSide('you');
  $('showClaude').onclick = () => showSide('claude');
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && app.touched) save();
  });
}

startUi();
startMenu();
startYou();
startCanvas();
startPanel();
startMic();
startHome();
connectButtons();
showSide('claude');
if (isPhone())
  $('emptyText').textContent = 'Turn on the mic on your computer, and follow along here.';
if (innerWidth >= WIDE_ENOUGH_FOR_CHAT) openPanel(true, 'chat');

for (const name of ['changed', 'planning', 'feed', 'draw', 'job', 'opened', 'arrived']) {
  on(name, drawStatus);
}
for (const name of ['opened', 'arrived', 'draw', 'renamed']) on(name, drawNames);
on('draw', ({ message } = {}) => {
  if (message && $('panel').hidden) toast(message, 2500);
});
onRateLimit(() => (app.autoPlan = false));
drawStatus();

startPlatform((part) => {
  if (part === 'store') startMeetings();
  if (part === 'speech') connectMic();
  if (part === 'files') emit('files');
  if (part === 'ask' && !platform.ask) toast('Claude is not connected yet.', 6000);
});
