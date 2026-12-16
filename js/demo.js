/** A made-up meeting, so people can see how it works without a microphone. */
import { ready } from './claude.js';
import { plan } from './planner.js';
import { rename } from './meetings.js';
import { app, emit } from './state.js';
import { sleep } from './util.js';
import { hear } from './you.js';

const TALK = [
  'Maya: Okay, the spring campaign. We want it live on the 2nd of March, yes?',
  'Jonas: Yes, 2nd of March works. Let’s lock that.',
  'Maya: I think we should do three short videos instead of one long one.',
  'Jonas: Agreed, three short ones. Can you write the scripts, Maya?',
  'Maya: I can have them ready by Friday. Who is filming?',
  'Jonas: I’ll ask Lena if she’s free the week after. If not, we need a freelancer.',
  'Maya: And how long should each video be for LinkedIn? I have no idea what works now.',
  'Jonas: Me neither, we should look that up. And I need to check the budget with finance.',
  'Maya: One idea, we could reuse the clips in the newsletter too.',
  'Jonas: Nice. So scripts first, then filming, then editing, and everything approved one week before launch.',
];

export async function playDemo() {
  if (!ready()) return;
  const { meeting } = app;
  rename('Spring campaign (made up)');
  emit('renamed');
  for (const line of TALK) {
    if (app.meeting !== meeting) return;
    hear(line, 'captions');
    await sleep(700);
  }
  plan({ live: true });
}
