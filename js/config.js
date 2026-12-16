/** Settings. This is the only file you need to change to make the app your own. */
export const CONFIG = {
  /** The name of the AI on the canvas. Change it if you connect another model. */
  aiName: 'Claude',

  /** Which Claude model does which job. Cheap ones work often, the strongest works once. */
  models: {
    fast: { tier: 'quick' }, // plans while people talk
    main: { tier: 'default' }, // chat, web research and the report
    check: { tier: 'complex', model: 'claude-fable-5-2', effort: 'medium' }, // the final fact check
  },
  checkerName: 'Fable 5.2',

  /**
   * When the AI plans by itself. It waits for a few full sentences, so no tokens are spent on
   * half a thought. 250 characters is about 3 sentences. After a pause, half of that is enough.
   */
  planAfterCharacters: 250,
  planAfterSilence: 7,
  planEverySeconds: 35,

  researchEverySeconds: 120,
  questionsPerRound: 3,
  questionsAtTheEnd: 6,

  /** Link to your own copy of the page, shown on phones. It can stay empty. */
  pageLink: '',
};

/** The kinds of notes on the canvas. The colours are in css/style.css. */
export const NOTES = {
  todo: { plural: 'To-dos', name: 'To-do' },
  decision: { plural: 'Decisions', name: 'Decision' },
  idea: { plural: 'Ideas', name: 'Idea' },
  question: { plural: 'Open questions', name: 'Question' },
  finding: { plural: 'Research', name: 'Finding' },
  note: { plural: 'Notes', name: 'Note' },
};

/**
 * Templates for the canvas. They all use the same simple shape, a title and a list of
 * {label, text, value}, so every template can be edited and filled in the same way.
 */
export const TEMPLATES = {
  timeline: {
    name: 'Timeline',
    fill: 'label is the date or moment, text is what happens. 3 to 7 items, in order.',
    sample: [
      { label: 'Week 1', text: 'First thing' },
      { label: 'Week 2', text: 'Second thing' },
      { label: 'Week 3', text: 'Done' },
    ],
  },
  process: {
    name: 'Process',
    fill: 'label is a step of 1 to 4 words, text explains it in under 14 words. 3 to 6 items, in order.',
    sample: [
      { label: 'Start', text: 'What kicks it off' },
      { label: 'Middle', text: 'What happens next' },
      { label: 'End', text: 'What comes out' },
    ],
  },
  bars: {
    name: 'Bar chart',
    fill: 'label is what is measured, value is the number as it was said, with its unit. Only real numbers from the meeting or the research, all with the same unit. 2 to 8 items.',
    sample: [
      { label: 'January', value: '40' },
      { label: 'February', value: '65' },
      { label: 'March', value: '90' },
    ],
  },
  numbers: {
    name: 'Key numbers',
    fill: 'value is the number as it was said, with its unit, label is what it means in under 8 words. Only real numbers from the meeting or the research. 2 to 4 items.',
    sample: [
      { value: '3', label: 'Things to finish' },
      { value: '2 weeks', label: 'Until launch' },
    ],
  },
  compare: {
    name: 'Comparison',
    fill: 'label is an option, text is 2 to 4 short points about it, one per line. 2 to 3 items.',
    sample: [
      { label: 'Option A', text: 'Good thing\nBad thing' },
      { label: 'Option B', text: 'Good thing\nBad thing' },
    ],
  },
  priority: {
    name: 'Priority grid',
    fill: 'Exactly 4 items with these labels in this order: Do first, Plan it, Quick wins, Leave it. text is the tasks that belong there, one per line.',
    sample: [
      { label: 'Do first', text: 'Big effect, little work' },
      { label: 'Plan it', text: 'Big effect, more work' },
      { label: 'Quick wins', text: 'Small effect, little work' },
      { label: 'Leave it', text: 'Small effect, more work' },
    ],
  },
  agenda: {
    name: 'Agenda',
    fill: 'label is a topic, value is how long it takes, text is what should come out of it. 3 to 7 items.',
    sample: [
      { label: 'Where we are', value: '5 min', text: 'Everyone is up to date' },
      { label: 'The main question', value: '20 min', text: 'A decision' },
      { label: 'Next steps', value: '5 min', text: 'Who does what' },
    ],
  },
  slides: {
    name: 'Slides',
    fill: 'Each item is a slide. label is its title, which states the point in under 9 words, text is 2 to 4 short lines, one per line. 4 to 7 items. The first is a title slide and the last is what happens next.',
    sample: [
      { label: 'What this is about', text: 'One line that says why we are here' },
      { label: 'The main point', text: 'First reason\nSecond reason' },
      { label: 'What happens next', text: 'Who does what, and by when' },
    ],
  },
};

/** The kinds of meetings, and what the report covers for each one. */
export const MEETINGS = {
  general: {
    name: 'General',
    report: 'Summary, what was agreed, who does what, what is still open.',
  },
  planning: {
    name: 'Planning',
    report:
      'The goal, the plan with owners and dates, what could go wrong, and what to do first this week.',
  },
  numbers: {
    name: 'Numbers and reports',
    report:
      'A table of the numbers that were mentioned (what, value, change), what changed and why, what it means, what to do next, and which numbers need double-checking.',
  },
  client: {
    name: 'Client call',
    report:
      'What the client wants, what worries them, what was promised to them, money and scope if mentioned, and the next step.',
  },
  brainstorm: {
    name: 'Brainstorm',
    report:
      'The strongest ideas in order with one reason each, a small way to test each one, and ideas parked for later.',
  },
  interview: {
    name: 'Interview',
    report:
      'What the person said per topic, short quotes that matter, what is still unclear, and follow-up questions.',
  },
  checkin: {
    name: 'Check-in',
    report:
      'Progress since last time, what is stuck, what was agreed, and what each person does next.',
  },
};

/** Chat shortcuts. The first four show in an empty chat, and typing / shows them all. */
export const SHORTCUTS = [
  ['Catch me up', 'Catch me up on the last few minutes in 3 short points.'],
  ['What did we agree on?', 'What did we agree on so far?'],
  [
    'What should I ask next?',
    'Suggest 3 good questions I could ask right now, based on what is unclear.',
  ],
  ['What are we forgetting?', 'What are we forgetting?'],
  [
    'Explain the hard words',
    'Explain the difficult words and ideas from this meeting in simple language.',
  ],
  ['Turn the ideas into to-dos', 'Turn the ideas into to-dos.'],
  ['What could go wrong?', 'What could go wrong with this plan? Keep it to the 3 biggest risks.'],
  ['Who does what?', 'List who does what and by when.'],
];

export const LANGUAGES = { en: 'English', no: 'Norwegian', de: 'German', fr: 'French' };
