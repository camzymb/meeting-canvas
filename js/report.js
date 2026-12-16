/** Reads, shows and exports the meeting report. */
import { CONFIG, MEETINGS } from './config.js';
import { platform } from './platform.js';
import { app, findings } from './state.js';
import { closeSheet, copyText, showSheet } from './ui.js';
import { el, objects, siteOf, str } from './util.js';

export const VERDICT = {
  holds: { text: 'Checked, holds up', tone: 'good' },
  unsure: { text: 'Checked, not certain', tone: '' },
  wrong: { text: 'Corrected in the check', tone: 'bad' },
};

const cells = (row) => (Array.isArray(row) ? row : []).map((cell) => str(cell));

/** Keeps only the parts of Claude's reply that have the right shape. */
export function readReport(data, type, check) {
  const sections = objects(data.sections)
    .slice(0, 8)
    .map((section) => ({
      title: str(section.title, 120),
      items: cells(section.items).filter(Boolean),
      head: cells(section.head),
      // Rows are stored as text, because the store does not take lists inside lists.
      rows: (Array.isArray(section.rows) ? section.rows : [])
        .slice(0, 40)
        .map((row) => JSON.stringify(cells(row))),
    }))
    .filter((section) => section.title && (section.items.length || section.rows.length));
  return {
    type,
    at: Date.now(),
    summary: str(data.summary, 3000),
    sections,
    subject: str(data.subject, 200),
    email: str(data.email, 6000),
    check,
  };
}

/** One research answer with its verdict and links. Also used in the Research tab. */
export function findingView(question) {
  const { state, check, sources } = question;
  const view = el('div', { className: 'finding' }, el('b', {}, question.q));
  const small = (text) => view.append(el('small', {}, text));
  if (state === 'open') small('Waiting. It runs during the meeting or when you press Finish.');
  if (state === 'looking') small('Looking it up');
  if (state === 'failed') small('This could not be looked up. Finish tries it again.');
  if (state !== 'done') return view;

  view.append(el('p', {}, question.answer));
  if (question.detail) small(question.detail);
  if (check) {
    const { text, tone } = VERDICT[check.verdict];
    const note = check.note ? `. ${check.note}` : '';
    view.append(el('span', { className: `verdict ${tone}` }, text + note));
  }
  for (const { title, url } of sources) {
    const link = { href: url, target: '_blank', rel: 'noopener noreferrer' };
    view.append(el('a', link, title ? `${title} (${siteOf(url)})` : siteOf(url)));
  }
  if (!sources.length) small('No source link came back, so treat this as unverified.');
  return view;
}

const list = (items) => el('ul', {}, ...items.map((item) => el('li', {}, item)));

function table({ head, rows }) {
  const row = (tag, values) => el('tr', {}, ...values.map((value) => el(tag, {}, value)));
  return el(
    'div',
    { className: 'scroll' },
    el(
      'table',
      {},
      el('thead', {}, row('th', head)),
      el('tbody', {}, ...rows.map((r) => row('td', JSON.parse(r)))),
    ),
  );
}

export function showReport({ again }) {
  const { name, report, use } = app.meeting;
  const research = findings();
  const checked = report.check ? `Fact-checked once by ${report.check.by}.` : 'Not fact-checked.';
  const heading = (text) => el('h3', {}, text);

  showSheet({
    name: 'report',
    title: name || 'Report',
    body: [
      el('p', {}, el('small', {}, MEETINGS[report.type].name)),
      el('p', {}, report.summary),
      ...(report.check?.notes.length
        ? [heading('Know this before you act'), list(report.check.notes)]
        : []),
      ...report.sections.flatMap((section) => [
        heading(section.title),
        section.rows.length ? table(section) : list(section.items),
      ]),
      ...(research.length ? [heading('What the web says'), ...research.map(findingView)] : []),
      heading('Follow-up email'),
      el('p', { className: 'pre' }, `${report.subject}\n\n${report.email}`),
      el(
        'p',
        {},
        el(
          'small',
          {},
          `${checked} AI can still be wrong, so open the sources for anything important. Claude calls: ${use.fast} fast, ${use.main} standard, ${use.check} fact check.`,
        ),
      ),
    ],
    buttons: [
      el('button', { onclick: (e) => copyText(e.currentTarget, toMarkdown()) }, 'Copy report'),
      el(
        'button',
        {
          onclick: (e) => copyText(e.currentTarget, `${report.subject}\n\n${report.email}`),
        },
        'Copy email',
      ),
      ...(platform.saveFile
        ? [el('button', { onclick: (e) => download(e.currentTarget) }, 'Download')]
        : []),
      el(
        'button',
        {
          onclick: () => {
            closeSheet();
            again();
          },
        },
        'Run again',
      ),
    ],
  });
}

async function download(button) {
  const name = (app.meeting.name || 'Meeting').replace(/[^\p{L}\p{N} _-]/gu, '').trim();
  try {
    await platform.saveFile(`${name || 'Meeting'} report.md`, toMarkdown());
  } catch {
    button.textContent = 'Not saved';
  }
}

/** The report as Markdown, for copying and downloading. */
export function toMarkdown() {
  const { name, report } = app.meeting;
  const bullets = (items) => items.map((item) => `- ${item}`).join('\n');
  const tableRow = (values) => `| ${values.map((v) => v.replace(/\|/g, '/')).join(' | ')} |`;
  const tableText = ({ head, rows }) =>
    [
      tableRow(head),
      tableRow(head.map(() => '---')),
      ...rows.map((r) => tableRow(JSON.parse(r))),
    ].join('\n');
  const findingText = (r) => {
    const verdict = r.check ? ` (${VERDICT[r.check.verdict].text})` : '';
    const links = r.sources.map(
      (s) => `\n  - ${(s.title || siteOf(s.url)).replace(/[[\]]/g, '')}: ${s.url}`,
    );
    return `- ${r.q} ${r.answer}${verdict}${links.join('')}`;
  };

  const part = (title, text) => (text ? `## ${title}\n${text}` : '');
  return [
    `# ${name || 'Meeting report'}`,
    report.summary,
    part('Know this before you act', bullets(report.check?.notes ?? [])),
    ...report.sections.map((s) => part(s.title, s.rows.length ? tableText(s) : bullets(s.items))),
    part('What the web says', findings().map(findingText).join('\n')),
    part('Follow-up email', `${report.subject}\n\n${report.email}`),
    report.check ? `Fact-checked once by ${CONFIG.checkerName}.` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}
