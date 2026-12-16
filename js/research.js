/** Looks up open questions on the web. Only the questions are sent, never the transcript. */
import { askClaude, canSearch, explain } from './claude.js';
import { CONFIG } from './config.js';
import { searchPrompt } from './prompts.js';
import { app, changed, emit, findItem } from './state.js';
import { toast } from './ui.js';
import { objects, sameText, siteOf, str, uid } from './util.js';

const MAX_QUESTIONS = 40;
let lastRound = 0;

/** Adds questions to the list, without repeats. */
export function addQuestions(list, idOf = (value) => str(value)) {
  const { research } = app.meeting;
  const asked = new Set(research.map((r) => sameText(r.q)));
  for (const item of list) {
    const q = str(item.q, 240);
    if (!q || asked.has(sameText(q)) || research.length >= MAX_QUESTIONS) continue;
    asked.add(sameText(q));
    const about = findItem(idOf(item.about)) ? idOf(item.about) : '';
    research.push({
      id: uid('r'),
      q,
      about,
      state: 'open',
      answer: '',
      detail: '',
      sure: '',
      sources: [],
      check: null,
    });
  }
}

const waiting = (states) => app.meeting.research.filter((r) => states.includes(r.state));

/** Runs by itself during the meeting, at most once per CONFIG.researchEverySeconds. */
export function researchLive() {
  const waited = Date.now() - lastRound > CONFIG.researchEverySeconds * 1000;
  if (app.autoResearch && waited && !app.job) research();
}

/** Looks up the next few questions that are waiting. */
export async function research() {
  if (app.looking || !canSearch()) return;
  const round = waiting(['open']).slice(0, CONFIG.questionsPerRound);
  if (!round.length) return;
  try {
    await lookUp(round);
  } catch (error) {
    toast(explain(error), 7000);
  }
}

/** Looks up what is left at the end of the meeting. Throws when something goes wrong. */
export async function researchTheRest() {
  const rest = waiting(['open', 'failed']).slice(0, CONFIG.questionsAtTheEnd);
  for (let i = 0; i < rest.length; i += CONFIG.questionsPerRound) {
    await lookUp(rest.slice(i, i + CONFIG.questionsPerRound));
  }
}

async function lookUp(questions) {
  const meeting = app.meeting;
  app.looking = true;
  lastRound = Date.now();
  questions.forEach((r) => (r.state = 'looking'));
  emit('feed');
  try {
    const { data, sources } = await askClaude(searchPrompt(questions), 'main', true);
    const found = objects(data.found);
    for (const question of questions) {
      fillIn(
        question,
        found.find((f) => str(f.id) === question.id),
        sources,
      );
      if (question.state === 'done' && question.sure !== 'no') addFinding(meeting, question);
    }
    if (app.meeting === meeting) {
      changed();
      emit('draw');
    }
  } finally {
    for (const r of questions) if (r.state === 'looking') r.state = 'failed';
    app.looking = false;
    emit('feed');
  }
}

const bare = (url) =>
  str(url, 2000)
    .replace(/[#?].*$/, '')
    .replace(/\/$/, '');

/** Stores an answer. A link is kept only when the search itself returned that page. */
export function fillIn(question, answer, searched) {
  if (!str(answer?.answer)) {
    question.state = 'failed';
    return;
  }
  const real = new Set(searched.map((s) => bare(s.url)));
  question.state = 'done';
  question.answer = str(answer.answer, 400);
  question.detail = str(answer.detail, 600);
  question.sure = str(answer.sure, 10);
  question.sources = objects(answer.sources)
    .filter((s) => siteOf(s.url) && real.has(bare(s.url)))
    .slice(0, 3)
    .map((s) => ({ title: str(s.title, 140), url: str(s.url, 600) }));
}

/** Puts the answer on the canvas, with an arrow to the question it answers. */
function addFinding(meeting, question) {
  if (meeting.cards.some((c) => c.rid === question.id)) return;
  const card = {
    id: uid('c'),
    type: 'finding',
    text: question.answer,
    owner: '',
    due: '',
    done: false,
    rid: question.id,
  };
  meeting.cards.push(card);
  if (meeting !== app.meeting) return;
  app.fresh.add(card.id);
  if (findItem(question.about)) {
    meeting.links.push({ id: uid('l'), a: card.id, b: question.about });
  }
}
