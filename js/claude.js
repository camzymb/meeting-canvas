/** One place for every question to Claude: which model, in what order, and what went wrong. */
import { CONFIG } from './config.js';
import { platform } from './platform.js';
import { app } from './state.js';
import { toast } from './ui.js';
import { parseJson } from './util.js';

const BLOCKED = new Set([
  'not_granted',
  'sampling_disabled',
  'not_declared',
  'capability_disabled',
  'capability_removed',
]);
let blocked = false;

export const canAsk = () => Boolean(platform.ask) && !blocked;
export const canSearch = () => canAsk() && platform.canSearch;

/** Tells the person when Claude cannot be used. */
export function ready() {
  if (canAsk()) return true;
  toast(
    blocked
      ? explain({ code: 'not_granted' })
      : 'Claude is not connected. See "Start" in the guide.',
    6000,
  );
  return false;
}

/** Turns an error into a sentence that says what to do next. */
export function explain(error) {
  const code = error?.code;
  if (BLOCKED.has(code)) {
    blocked = true;
    return 'Claude is not allowed to work on this page. Allow it in the page permissions, then reload.';
  }
  if (code === 'rate_limited') {
    emitPause();
    return error.reason === 'usage_limit'
      ? 'You have reached your Claude usage limit, so planning is paused. The transcript keeps going.'
      : 'Too many requests at once, so automatic planning is off. Press Plan in a minute.';
  }
  if (code === 'session_expired') return 'Please sign in to Claude again.';
  if (code === 'bad_key') return 'The API key was refused. Check it in your .env file.';
  return 'That did not work. Nothing is lost, so try again.';
}
let emitPause = () => {};
export const onRateLimit = (fn) => (emitPause = fn);
export const mustStop = (error) => blocked || error?.code === 'rate_limited';

/** Asks Claude and reads the JSON in the reply. job is 'fast', 'main' or 'check'. */
export async function askClaude(prompt, job, search = false) {
  const meeting = app.meeting;
  const reply = await platform.ask(prompt, { ...CONFIG.models[job], search });
  meeting.use[job] = (meeting.use[job] ?? 0) + 1;
  return { data: parseJson(reply.text) ?? {}, sources: reply.sources, model: reply.model };
}

/* Work that changes the canvas runs one at a time, in order. */
let queue = Promise.resolve();
export function inTurn(work) {
  const result = queue.then(work);
  queue = result.catch(() => {});
  return result;
}
export const whenIdle = () => queue;
