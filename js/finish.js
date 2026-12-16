/** Finish: plan the rest, research, one check by the strongest model, then the report. */
import { askClaude, canSearch, explain, inTurn, mustStop, ready, whenIdle } from './claude.js';
import { CONFIG, MEETINGS } from './config.js';
import { applyUpdate, plan } from './planner.js';
import { checkPrompt, reportPrompt } from './prompts.js';
import { readReport, showReport } from './report.js';
import { researchTheRest } from './research.js';
import { app, changed, emit, findings, isEmpty, unplanned } from './state.js';
import { closeSheet, sheetIs, showSheet, toast } from './ui.js';
import { el, objects, sleep, str } from './util.js';

const VERDICTS = ['holds', 'unsure', 'wrong'];
const moved = { code: 'moved' };

/** The Finish button. It opens the report when there is one and nothing new was said. */
export function finishOrShow() {
  if (app.job) showProgress();
  else if (app.meeting.report && !unplanned()) showReport({ again: finish });
  else finish();
}

async function finish() {
  const meeting = app.meeting;
  if (isEmpty(meeting) || !(meeting.lines.length || meeting.cards.length || meeting.plan.length)) {
    toast('There is nothing to finish yet.');
    return;
  }
  if (!ready()) return;
  await emit('leaving'); // turns the microphone off

  meeting.report = null;
  app.job = {
    steps: [
      { name: 'Planning the last part', run: planTheRest },
      { name: 'Looking things up on the web', run: lookUpTheRest },
      { name: 'Fact check', run: check },
      { name: 'Writing the report', run: write },
    ].map((step) => ({ ...step, state: 'wait', note: '' })),
    check: null,
  };
  emit('job');
  showProgress();

  let problem = null;
  try {
    await whenIdle();
    for (const step of app.job.steps) await runStep(step, meeting);
  } catch (error) {
    problem = error;
  }
  app.job = null;
  emit('job');
  if (problem) {
    if (sheetIs('job')) closeSheet();
    toast(
      problem === moved ? 'You opened another meeting, so this stopped.' : explain(problem),
      8000,
    );
  } else if (meeting.report) {
    showReport({ again: finish });
  } else {
    toast('The report could not be written. Press Finish to try again.', 7000);
  }
}

/** One failed step does not stop the rest, unless Claude cannot be used at all. */
async function runStep(step, meeting) {
  step.state = 'now';
  refreshProgress();
  try {
    step.note = await step.run();
  } catch (error) {
    step.note = explain(error);
    if (mustStop(error)) throw error;
  }
  step.state = 'done';
  refreshProgress();
  if (app.meeting !== meeting) throw moved;
}

async function planTheRest() {
  const { research, plan: steps, cards } = app.meeting;
  while (app.planning) await sleep(200);
  if (unplanned() || !research.length) await plan({ last: true });
  const notes = cards.filter((c) => c.type !== 'finding').length;
  return `${app.meeting.plan.length || steps.length} steps, ${notes} notes`;
}

async function lookUpTheRest() {
  if (!canSearch()) return 'Web search is not available here';
  while (app.looking) await sleep(300);
  await researchTheRest();
  const count = findings().length;
  return count ? `${count} answered` : 'Nothing needed looking up';
}

function check() {
  return inTurn(async () => {
    const search = canSearch();
    const { data, model } = await askClaude(checkPrompt({ search }), 'check', search);
    for (const item of objects(data.checks)) applyVerdict(item);
    const summary = applyUpdate(data, { byChecker: true });
    const notes = Array.isArray(data.notes) ? data.notes : [];
    // Claude may answer with another model than the one asked for, so the report names the one that really answered.
    const asked = CONFIG.models.check.model;
    const by = !model
      ? 'the strongest model on your plan'
      : !asked || model.startsWith(asked)
        ? CONFIG.checkerName
        : model;
    app.job.check = {
      by,
      model,
      notes: notes
        .map((note) => str(note))
        .filter(Boolean)
        .slice(0, 4),
    };
    changed();
    emit('draw');
    return `By ${app.job.check.by}. ${summary || 'Nothing on the canvas had to change.'}`;
  });
}

function applyVerdict({ id, verdict, note, fix }) {
  const question = app.meeting.research.find((r) => r.id === str(id));
  if (!question || !VERDICTS.includes(verdict)) return;
  question.check = { verdict, note: str(note, 200) };
  if (verdict !== 'wrong' || !str(fix)) return;
  question.answer = str(fix, 400);
  const card = app.meeting.cards.find((c) => c.rid === question.id);
  if (card) card.text = question.answer;
}

function write() {
  return inTurn(async () => {
    const { meeting, job } = app;
    const type = MEETINGS[meeting.type] ? meeting.type : meeting.guess;
    const { data } = await askClaude(reportPrompt({ type, notes: job.check?.notes ?? [] }), 'main');
    meeting.report = readReport(data, type, job.check);
    changed();
    return MEETINGS[type].name;
  });
}

const progress = () => [
  el(
    'ol',
    { className: 'steps' },
    ...app.job.steps.map((step) =>
      el(
        'li',
        { className: step.state },
        el('i'),
        el('div', {}, step.name, ...(step.note ? [el('small', {}, step.note)] : [])),
      ),
    ),
  ),
  el('p', {}, 'You can close this and keep working. The report opens when it is ready.'),
];
const showProgress = () =>
  showSheet({ name: 'job', title: 'Finishing the meeting', body: progress() });
function refreshProgress() {
  if (sheetIs('job')) document.getElementById('sheetBody').replaceChildren(...progress());
}
