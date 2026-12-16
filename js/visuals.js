/** Editable templates: timeline, charts, comparison, agenda, slides and more. */
import { askClaude, canAsk, explain, inTurn } from './claude.js';
import { TEMPLATES } from './config.js';
import { templatePrompt } from './prompts.js';
import { app, changed, emit, findVisual, remember } from './state.js';
import { showSheet, toast } from './ui.js';
import { el, objects, str, uid } from './util.js';

const copy = (items) => items.map((item) => ({ label: '', text: '', value: '', ...item }));

/** Puts a template on the canvas. Claude fills it when there is something to fill it with. */
export async function addVisual(kind, wish = '') {
  const m = app.meeting;
  const visual = {
    id: uid('v'),
    kind,
    title: TEMPLATES[kind].name,
    items: copy(TEMPLATES[kind].sample),
  };
  remember();
  m.visuals.push(visual);
  app.selected = visual.id;
  changed();
  emit('draw', { show: visual.id });
  if (canAsk() && (m.lines.length || m.cards.length || m.plan.length)) await fill(visual.id, wish);
}

/** Asks Claude to fill a template again from what is known now. */
export async function fill(id, wish = '') {
  const meeting = app.meeting;
  app.drawing = true;
  emit('planning');
  try {
    await inTurn(async () => {
      const { kind } = findVisual(id);
      const { data } = await askClaude(templatePrompt({ kind, wish }), 'main');
      const visual = app.meeting === meeting && findVisual(id);
      if (!visual) return;
      const items = objects(data.items)
        .slice(0, 10)
        .map((item) => ({
          label: str(item.label, 120),
          text: str(item.text, 400),
          value: str(item.value, 40),
        }));
      if (!items.length) {
        const missing = str(data.missing, 200) || 'Not enough was said for this yet.';
        toast(`The template stays empty for now. ${missing}`, 7000);
        return;
      }
      remember();
      Object.assign(visual, { title: str(data.title, 120) || visual.title, items });
      changed();
    });
  } catch (error) {
    toast(explain(error), 7000);
  }
  app.drawing = false;
  emit('planning');
  emit('draw');
}

/** Reads the number in a text such as "1,200 kr" or "45%". */
export function numberIn(value) {
  const match = value.replace(/(\d)[ ,.](?=\d{3}(\D|$))/g, '$1').match(/-?\d+(?:[.,]\d+)?/);
  return match ? Number(match[0].replace(',', '.')) : 0;
}

/**
 * Draws one visual. With edit, every text can be changed in place and items can be
 * added and removed. Without it, the same drawing is used for the big view.
 */
export function visualView(visual, edit) {
  const { kind, items } = visual;
  const top = Math.max(...items.map((item) => Math.abs(numberIn(item.value ?? ''))), 1);

  const field = (target, key, className) => {
    const node = el('div', { className });
    node.textContent = target[key] ?? '';
    if (edit) makeEditable(node, target, key, visual.id);
    return node;
  };
  const view = el('div', { className: `visual ${kind}` }, field(visual, 'title', 'name'));
  const list = el('div', { className: 'items' });
  items.forEach((item, index) => {
    const box = el('div', { className: 'item' });
    if (kind === 'bars') {
      const bar = el('div', { className: 'bar' });
      bar.style.width = `${Math.max(1, (Math.abs(numberIn(item.value)) / top) * 100)}%`;
      box.append(field(item, 'label', 'label'), el('div', { className: 'track' }, bar));
      box.append(field(item, 'value', 'value'));
    } else if (kind === 'numbers') {
      box.append(field(item, 'value', 'value'), field(item, 'label', 'label'));
    } else if (kind === 'agenda') {
      box.append(field(item, 'value', 'value'), field(item, 'label', 'label'));
      box.append(field(item, 'text', 'text'));
    } else {
      box.append(field(item, 'label', 'label'), field(item, 'text', 'text'));
    }
    if (edit && kind !== 'priority') {
      const remove = el('button', { className: 'remove', title: 'Remove' }, '×');
      remove.setAttribute('aria-label', 'Remove this part');
      remove.onclick = () => change(visual.id, (v) => v.items.splice(index, 1));
      box.append(remove);
    }
    list.append(box);
  });
  view.append(list);
  return view;
}

function change(id, edit) {
  const visual = findVisual(id);
  if (!visual) return;
  remember();
  edit(visual);
  changed();
  emit('draw');
}
export const addItem = (id) =>
  change(id, (v) => v.items.push({ label: 'New', text: 'Write here', value: '10' }));

function makeEditable(node, target, key, id) {
  node.contentEditable = 'true';
  node.spellcheck = false;
  node.onkeydown = (event) => {
    event.stopPropagation();
    if (event.key === 'Escape' || (event.key === 'Enter' && key !== 'text')) {
      event.preventDefault();
      node.blur();
    }
  };
  node.onpaste = (event) => {
    event.preventDefault();
    const plain = event.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, plain);
  };
  node.onblur = () => {
    const value = node.innerText.trim();
    if (value !== target[key]) change(id, () => (target[key] = value));
  };
}

/** Shows a visual big, for sharing your screen. Slides get next and previous buttons. */
export function showBig(id) {
  const visual = findVisual(id);
  if (visual.kind !== 'slides') {
    showSheet({ name: 'big', title: visual.title, body: [visualView(visual, false)] });
    return;
  }
  let index = 0;
  const go = (step) => {
    index = Math.min(visual.items.length - 1, Math.max(0, index + step));
    const one = { ...visual, items: [visual.items[index]] };
    showSheet({
      name: 'big',
      title: `${index + 1} of ${visual.items.length}`,
      body: [visualView(one, false)],
      buttons: [
        el('button', { onclick: () => go(1), disabled: index === visual.items.length - 1 }, 'Next'),
        el('button', { onclick: () => go(-1), disabled: index === 0 }, 'Previous'),
      ],
    });
  };
  go(0);
}
