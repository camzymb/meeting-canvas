/** Claude's side: an endless canvas with steps, notes, arrows and templates. */
import { CONFIG, NOTES } from './config.js';
import {
  app,
  changed,
  dueOf,
  emit,
  findCard,
  findItem,
  findLink,
  findThing,
  findVisual,
  isStep,
  labelOf,
  on,
  remember,
  removeItem,
  setDue,
  setLabel,
  undo,
} from './state.js';
import { VERDICT } from './report.js';
import { copyText, toast } from './ui.js';
import { $, el, uid } from './util.js';
import { addItem, fill, showBig, visualView } from './visuals.js';

const NOTE_WIDTH = 232;
const COLUMN = 264;
const ROW_GAP = 50;
const TOP = 70; // room for the bar above the canvas
const BOTTOM = 112; // room for the tools below it

const view = { x: 0, y: 0, zoom: 1, follow: true }; // follow: keep everything in view
const places = new Map(); // id -> {x, y, w, h} on the canvas
const nodes = new Map(); // id -> element
const laneTitles = {};
let editing = null;
let linking = false;
let linkFrom = null;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Questions are shown together in one note, so they are not separate things on the canvas. */
const questions = () => app.meeting.cards.filter((c) => c.type === 'question');
const groups = () => {
  const { groups: all, asks } = app.meeting;
  return [...(questions().length ? [all.questions] : []), ...(asks.length ? [all.asks] : [])];
};
const things = () => {
  const { plan, cards, visuals } = app.meeting;
  return [...plan, ...cards.filter((c) => c.type !== 'question'), ...groups(), ...visuals];
};
const placeOf = (id) =>
  places.get(id) ?? (findCard(id)?.type === 'question' ? places.get('questions') : undefined);

/* ---------- Pan and zoom ---------- */

function moveView(glide = false) {
  $('world').classList.toggle('glide', glide);
  $('world').style.transform = `translate(${view.x}px,${view.y}px) scale(${view.zoom})`;
  const gap = 24 * view.zoom * (view.zoom < 0.5 ? 2 : 1);
  $('stage').style.backgroundSize = `${gap}px ${gap}px`;
  $('stage').style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('zoomLevel').textContent = `${Math.round(view.zoom * 100)}%`;
  placeToolbar();
}

function zoomTo(zoom, x = $('stage').clientWidth / 2, y = $('stage').clientHeight / 2) {
  const next = clamp(zoom, 0.2, 2.5);
  const ratio = next / view.zoom;
  Object.assign(view, {
    x: x - (x - view.x) * ratio,
    y: y - (y - view.y) * ratio,
    zoom: next,
    follow: false,
  });
  moveView();
}

/** Shows everything, or only the thing with this id. */
export function fit(glide = true, only = null, whole = false) {
  const { clientWidth, clientHeight } = $('stage');
  if (!clientWidth) return;
  view.follow = !only;
  const boxes = only ? [places.get(only)].filter(Boolean) : [...places.values()];
  if (!boxes.length) {
    Object.assign(view, { x: clientWidth / 2, y: clientHeight / 2, zoom: 1 });
    moveView();
    return;
  }
  const side = clientWidth < 560 ? 14 : 26;
  const width = clientWidth - 2 * side;
  const height = clientHeight - TOP - BOTTOM;
  const left = Math.min(...boxes.map((b) => b.x));
  const top = Math.min(...boxes.map((b) => b.y));
  const contentWidth = Math.max(...boxes.map((b) => b.x + b.w)) - left;
  const contentHeight = Math.max(...boxes.map((b) => b.y + b.h)) - top;

  // Fill the width. Only the Fit button may shrink the text a lot to show the whole height.
  const byWidth = width / contentWidth;
  const readable = whole ? 0 : Math.min(byWidth, 0.72);
  view.zoom = clamp(Math.max(Math.min(byWidth, height / contentHeight), readable), 0.25, 1);
  view.x = side + Math.max(0, (width - contentWidth * view.zoom) / 2) - left * view.zoom;
  view.y = TOP + Math.max(0, (height - contentHeight * view.zoom) / 2) - top * view.zoom;
  moveView(glide);
}

/* ---------- Drawing ---------- */

export function draw() {
  const list = things();
  const ids = new Set(list.map((x) => x.id));
  for (const [id, node] of nodes) {
    if (ids.has(id)) continue;
    node.remove();
    nodes.delete(id);
  }
  for (const id of [...places.keys()]) if (!ids.has(id)) places.delete(id);

  for (const thing of list) {
    if (!nodes.has(thing.id)) {
      nodes.set(thing.id, el('div', { tabIndex: 0 }));
      nodes.get(thing.id).dataset.id = thing.id;
      $('cards').append(nodes.get(thing.id));
    }
    if (thing.kind) drawVisual(thing, nodes.get(thing.id));
    else if (app.meeting.groups[thing.id]) drawGroup(thing, nodes.get(thing.id));
    else drawNote(thing, nodes.get(thing.id));
  }
  $('empty').hidden = list.length > 0;
  layout();
  drawToolbar();
}

const classes = (node, ...names) => {
  if (node.classList.contains('drag')) names.push('drag');
  node.className = names.filter(Boolean).join(' ');
};

/** Text that someone is typing in must not be redrawn under their cursor. */
const isTyping = (node) => node.contains(document.activeElement) && document.activeElement !== node;

function drawNote(thing, node) {
  if (!node.firstChild) {
    node.append(el('div', { className: 'text' }), el('div', { className: 'meta' }));
  }
  const [text, meta] = node.children;
  const { id } = thing;
  classes(
    node,
    'card',
    isStep(thing) ? 'step' : thing.type,
    thing.done && 'done',
    thing.mine && thing.type !== 'note' && 'mine',
    app.fresh.has(id) && 'new',
    app.selected === id && 'selected',
    linkFrom === id && 'from',
  );
  if (editing !== id && text.textContent !== labelOf(thing)) text.textContent = labelOf(thing);
  meta.textContent = metaOf(thing);
  meta.hidden = !meta.textContent;
  const kind = isStep(thing) ? 'Step' : NOTES[thing.type].name;
  node.setAttribute('aria-label', `${kind}, ${labelOf(thing) || 'empty'}. ${metaOf(thing)}`);
}

function metaOf(thing) {
  if (thing.type !== 'finding') return [thing.owner, dueOf(thing)].filter(Boolean).join(', ');
  const question = app.meeting.research.find((r) => r.id === thing.rid);
  if (question?.check) return VERDICT[question.check.verdict].text;
  const count = question?.sources.length ?? 0;
  return count === 1 ? '1 source' : `${count} sources`;
}

/** One note with a list: the open questions, or good questions to ask next. */
function drawGroup({ id }, node) {
  classes(node, 'card', 'group', id, app.selected === id && 'selected');
  const asks = id === 'asks';
  const picture = JSON.stringify(asks ? app.meeting.asks : questions());
  if (node.dataset.picture === picture || isTyping(node)) return;
  node.dataset.picture = picture;
  const title = asks ? 'Good questions to ask' : NOTES.question.plural;
  const rows = asks
    ? app.meeting.asks.map((text) => el('li', {}, text))
    : questions().map(questionRow);
  node.setAttribute('aria-label', title);
  node.replaceChildren(el('div', { className: 'text' }, title), el('ul', {}, ...rows));
}

function questionRow(card) {
  const text = el('span', { contentEditable: 'true', spellcheck: false }, card.text);
  text.onkeydown = (event) => {
    event.stopPropagation();
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    text.blur();
  };
  text.onblur = () => {
    const value = text.textContent.trim();
    if (value === card.text) return;
    if (value) update(card.id, (x) => Object.assign(x, { text: value, mine: true }));
    else remove(card.id);
  };
  const tick = el('button', { onclick: () => update(card.id, (x) => (x.done = !x.done)) });
  tick.className = 'tick';
  tick.setAttribute('aria-label', card.done ? 'Mark as open' : 'Mark as answered');
  return el('li', { className: card.done ? 'done' : '' }, tick, text);
}

function drawVisual(visual, node) {
  classes(node, 'frame', app.selected === visual.id && 'selected');
  node.setAttribute('aria-label', `Template, ${visual.title}`);
  const picture = JSON.stringify([visual.title, visual.items]);
  if (node.dataset.picture === picture || isTyping(node)) return;
  node.dataset.picture = picture;
  node.replaceChildren(el('div', { className: 'grip' }), visualView(visual, true));
}

/** Gives every note a place. Notes that were dragged stay put, and the rest flow around them. */
function layout() {
  const { plan, cards, visuals } = app.meeting;
  const width = $('stage').clientWidth;
  const columns = width < 560 ? 2 : width < 1000 ? 3 : 4;
  const sizeOf = (id) => ({ w: nodes.get(id).offsetWidth, h: nodes.get(id).offsetHeight });

  const pinned = things().filter((x) => x.pin);
  for (const x of pinned) places.set(x.id, { x: x.x, y: x.y, ...sizeOf(x.id) });
  const taken = pinned.map((x) => places.get(x.id));

  const place = (id, x, startY) => {
    const { w, h } = sizeOf(id);
    let y = startY;
    const inTheWay = () =>
      taken.find((b) => x < b.x + b.w && b.x < x + w && y < b.y + b.h + 12 && b.y < y + h + 12);
    for (let box = inTheWay(); box; box = inTheWay()) y = box.y + box.h + 14;
    places.set(id, { x, y, w, h });
    return y + h;
  };

  let y = 0;
  const steps = plan.filter((s) => !s.pin);
  for (let i = 0; i < steps.length; i += columns) {
    const ends = steps.slice(i, i + columns).map((s, col) => place(s.id, col * COLUMN, y));
    y = Math.max(...ends) + ROW_GAP;
  }

  let bottom = y;
  lanesFor(columns).forEach((types, col) => {
    let laneY = y;
    for (const type of types) {
      const group = groups().find((g) => g.id === type);
      if (group && !group.pin) laneY = place(type, col * COLUMN, laneY + 4) + 18;
      if (!NOTES[type]) continue;
      const lane = cards.filter((c) => c.type === type && !c.pin);
      const title = laneTitles[type];
      title.hidden = !lane.length;
      if (!lane.length) continue;
      title.style.left = `${col * COLUMN + 2}px`;
      title.style.top = `${laneY}px`;
      laneY += 28;
      for (const card of lane) laneY = place(card.id, col * COLUMN, laneY) + 12;
      laneY += 20;
    }
    bottom = Math.max(bottom, laneY);
  });

  for (const visual of visuals) if (!visual.pin) bottom = place(visual.id, 0, bottom + 24) + 12;

  for (const [id, box] of places) {
    const node = nodes.get(id);
    if (node.classList.contains('drag')) continue;
    node.style.left = `${box.x}px`;
    node.style.top = `${box.y}px`;
  }
  drawArrows();
  placeToolbar();
}

const lanesFor = (columns) => {
  const questionLists = ['questions', 'asks'];
  const rest = ['idea', 'finding', 'note'];
  if (columns === 4) return [['todo'], ['decision'], questionLists, rest];
  if (columns === 3) return [['todo', 'decision'], questionLists, rest];
  return [
    ['todo', ...questionLists],
    ['decision', ...rest],
  ];
};

/* ---------- Arrows ---------- */

function shape(tag, attributes) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function drawArrows() {
  const { plan, links } = app.meeting;
  const arrows = [
    ...plan.slice(1).map((step, i) => arrow(plan[i].id, step.id)),
    ...links.map((link) => arrow(link.a, link.b, link.id)),
  ];
  $('arrows').replaceChildren(...arrows.flat());
}

function arrow(from, to, id) {
  const a = placeOf(from);
  const b = placeOf(to);
  if (!a || !b) return [];
  const { path, tip } = !id && b.x < a.x - 40 && b.y > a.y + a.h + 20 ? nextRow(a, b) : curve(a, b);
  const state = id && app.selected === id ? 'selected' : '';
  const parts = [
    shape('path', { d: path, class: state }),
    shape('polygon', { points: tip, class: state }),
  ];
  if (id) {
    const target = shape('path', { d: path, class: 'target' });
    target.dataset.link = id;
    parts.push(target);
  }
  return parts;
}

/** An arrow with corners, from the end of one row of steps to the start of the next. */
function nextRow(a, b) {
  const x1 = a.x + a.w / 2;
  const x2 = b.x + b.w / 2;
  const turn = b.y - 24;
  return {
    path: `M${x1},${a.y + a.h}V${turn - 9}Q${x1},${turn} ${x1 - 9},${turn}H${x2 + 9}Q${x2},${turn} ${x2},${turn + 9}V${b.y - 11}`,
    tip: `${x2},${b.y - 3} ${x2 - 5},${b.y - 12} ${x2 + 5},${b.y - 12}`,
  };
}

function curve(a, b) {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  const dy = b.y + b.h / 2 - (a.y + a.h / 2);
  const sideways = Math.abs(dx) > (a.w + b.w) * 0.45 && Math.abs(dx) >= Math.abs(dy) * 0.6;
  const sign = Math.sign(sideways ? dx : dy) || 1;
  const sameRow = Math.abs(a.y - b.y) < 4;
  const middle = (box) => box.y + (sameRow ? Math.min(a.h, b.h) : box.h) / 2;

  if (sideways) {
    const [x1, y1] = [a.x + (sign > 0 ? a.w : 0), middle(a)];
    const [tipX, y2] = [b.x + (sign > 0 ? 0 : b.w) - sign * 3, middle(b)];
    const x2 = tipX - sign * 8;
    const bend = sign * Math.min(90, Math.abs(x2 - x1) / 2);
    return {
      path: `M${x1},${y1}C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`,
      tip: `${tipX},${y2} ${x2 - sign},${y2 - 5} ${x2 - sign},${y2 + 5}`,
    };
  }
  const [x1, y1] = [a.x + a.w / 2, a.y + (sign > 0 ? a.h : 0)];
  const [x2, tipY] = [b.x + b.w / 2, b.y + (sign > 0 ? 0 : b.h) - sign * 3];
  const y2 = tipY - sign * 8;
  const bend = sign * Math.min(90, Math.abs(y2 - y1) / 2);
  return {
    path: `M${x1},${y1}C${x1},${y1 + bend} ${x2},${y2 - bend} ${x2},${y2}`,
    tip: `${x2},${tipY} ${x2 - 5},${y2 - sign} ${x2 + 5},${y2 - sign}`,
  };
}

/* ---------- Choosing and editing ---------- */

function select(id) {
  if (app.selected === id) return;
  stopEditing();
  app.selected = id;
  draw();
}

function stopEditing() {
  if (editing) nodes.get(editing)?.firstChild.blur();
}

function edit(id) {
  const item = findItem(id);
  if (!item) return;
  app.selected = id;
  editing = id;
  draw();
  const node = nodes.get(id).firstChild;
  node.contentEditable = 'plaintext-only';
  if (node.contentEditable !== 'plaintext-only') node.contentEditable = 'true';
  node.focus();
  getSelection().selectAllChildren(node);
  getSelection().collapseToEnd();
  node.oninput = layout;
  node.onkeydown = (event) => {
    event.stopPropagation();
    const finished = (event.key === 'Enter' && !event.shiftKey) || event.key === 'Escape';
    if (!finished) return;
    event.preventDefault();
    node.blur();
    $('stage').focus({ preventScroll: true });
  };
  node.onblur = () => {
    node.onblur = null;
    editing = null;
    node.removeAttribute('contenteditable');
    saveText(id, node.innerText.trim());
  };
}

function saveText(id, value) {
  const item = findItem(id);
  if (!item) return;
  if (!value) {
    remove(id);
    return;
  }
  if (value !== labelOf(item)) {
    remember();
    setLabel(item, value);
    item.mine = true;
    changed();
  }
  draw();
}

function remove(id) {
  const item = findItem(id);
  remember();
  if (item && labelOf(item)) app.meeting.gone = [...app.meeting.gone, labelOf(item)].slice(-40);
  removeItem(id);
  changed();
  draw();
}

/** Makes a copy next to the original. A step's copy becomes the next step. */
export function duplicate(id) {
  const { plan, cards, visuals } = app.meeting;
  const thing = findItem(id) ?? findVisual(id);
  if (!thing) return;
  remember();
  const copy = { ...JSON.parse(JSON.stringify(thing)), id: uid(id[0]), mine: true };
  if (isStep(thing) && !thing.kind) plan.splice(plan.indexOf(thing) + 1, 0, copy);
  else {
    const { x, y, h } = places.get(id);
    Object.assign(copy, { x: Math.round(x + 28), y: Math.round(y + Math.min(h, 60)), pin: true });
    (thing.kind ? visuals : cards).push(copy);
  }
  app.selected = copy.id;
  changed();
  draw();
}

/** Adds one of the person's own notes in the middle of the canvas. */
export function addNote(text = '') {
  stopEditing();
  remember();
  const { clientWidth, clientHeight } = $('stage');
  const note = {
    id: uid('c'),
    type: 'note',
    text,
    owner: '',
    due: '',
    done: false,
    mine: true,
    pin: true,
    x: Math.round((clientWidth / 2 - view.x) / view.zoom - NOTE_WIDTH / 2),
    y: Math.round((clientHeight * 0.42 - view.y) / view.zoom - 24),
  };
  const covered = () =>
    [...places.values()].some((b) => Math.abs(b.x - note.x) < 12 && Math.abs(b.y - note.y) < 12);
  while (covered()) {
    note.x += 24;
    note.y += 24;
  }
  app.meeting.cards.push(note);
  view.follow = false;
  changed();
  app.selected = note.id;
  draw();
  if (!text) edit(note.id);
}

/* ---------- The small bar above the chosen thing ---------- */

function drawToolbar() {
  const bar = $('selection');
  const { selected } = app;
  const thing = findThing(selected);
  bar.hidden = !thing && !findLink(selected);
  const state = JSON.stringify([
    selected,
    thing?.type,
    thing?.done,
    thing?.owner,
    thing && dueOf(thing),
  ]);
  if (bar.hidden || bar.dataset.state === state) {
    placeToolbar();
    return;
  }
  bar.dataset.state = state;
  const button = (label, onclick) => el('button', { onclick }, label);
  const deleteButton = (label) => button(label, () => remove(selected));
  const copyButton = button('Duplicate', () => duplicate(selected));
  if (!thing) bar.replaceChildren(deleteButton('Delete arrow'));
  else if (app.meeting.groups[selected]) bar.replaceChildren(...groupTools(selected));
  else if (findVisual(selected)) {
    bar.replaceChildren(
      button('Fill from meeting', () => fill(selected)),
      button('Add part', () => addItem(selected)),
      button('Show big', () => showBig(selected)),
      copyButton,
      deleteButton('Delete'),
    );
  } else
    bar.replaceChildren(...noteTools(thing), copyButton, deleteButton('Delete'), ...fields(thing));
  placeToolbar();
}

function groupTools(id) {
  const list = id === 'asks' ? app.meeting.asks : questions().map((c) => c.text);
  const copy = (event) => copyText(event.currentTarget, list.map((q) => `- ${q}`).join('\n'));
  const add = () => {
    remember();
    const text = 'New question';
    const card = { id: uid('c'), type: 'question', text, owner: '', due: '', done: false };
    app.meeting.cards.push({ ...card, mine: true });
    changed();
    draw();
  };
  const tools = [el('button', { onclick: copy }, 'Copy list')];
  return id === 'asks' ? tools : [el('button', { onclick: add }, 'Add question'), ...tools];
}

/** Changes the chosen item. The item is looked up again, because undo replaces it. */
function update(id, change) {
  const item = findItem(id);
  if (!item) return;
  remember();
  change(item);
  changed();
  draw();
}

function noteTools(thing) {
  const { id } = thing;
  const tools = [];
  if (!isStep(thing) && thing.type !== 'finding') {
    for (const [type, { name }] of Object.entries(NOTES)) {
      if (type === 'finding') continue;
      const dot = el('button', {
        className: `dot ${type}${thing.type === type ? ' on' : ''}`,
        title: name,
        onclick: () => update(id, (x) => Object.assign(x, { type, mine: true })),
      });
      dot.setAttribute('aria-label', `Make it: ${name}`);
      tools.push(dot);
    }
  }
  if (isStep(thing) || ['todo', 'question'].includes(thing.type)) {
    const toggle = () => update(id, (x) => (x.done = !x.done));
    tools.push(el('button', { onclick: toggle }, thing.done ? 'Not done' : 'Done'));
  }
  if (thing.rid) tools.push(el('button', { onclick: () => emit('source', thing.rid) }, 'Sources'));
  return tools;
}

function fields(thing) {
  if (!isStep(thing) && thing.type !== 'todo') return [];
  const field = (label, value, set) => {
    const input = el('input', { placeholder: label, value, maxLength: 60 });
    input.setAttribute('aria-label', label);
    input.onchange = () =>
      update(thing.id, (x) => {
        set(x, input.value.trim());
        x.mine = true;
      });
    input.onkeydown = (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') input.blur();
    };
    return input;
  };
  return [
    el('i'),
    field('Who', thing.owner || '', (x, value) => (x.owner = value)),
    field('When', dueOf(thing), setDue),
  ];
}

function placeToolbar() {
  const bar = $('selection');
  if (bar.hidden) return;
  let box = places.get(app.selected);
  const link = findLink(app.selected);
  if (link) {
    const [a, b] = [placeOf(link.a), placeOf(link.b)];
    if (!a || !b) return;
    box = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + 20, w: NOTE_WIDTH, h: 0 };
  }
  if (!box) return;
  const { clientWidth, clientHeight } = $('stage');
  const left = view.x + (box.x + box.w / 2) * view.zoom - bar.offsetWidth / 2;
  const above = view.y + box.y * view.zoom - bar.offsetHeight - 12;
  const below = view.y + (box.y + box.h) * view.zoom + 12;
  bar.style.left = `${clamp(left, 8, Math.max(8, clientWidth - bar.offsetWidth - 8))}px`;
  bar.style.top = `${clamp(above < TOP ? below : above, TOP, clientHeight - bar.offsetHeight - 96)}px`;
}

/* ---------- Mouse, touch and keyboard ---------- */

export function setLinking(value) {
  linking = value;
  linkFrom = null;
  $('stage').classList.toggle('linking', value);
  $('arrowTool').setAttribute('aria-pressed', value);
  if (value) toast('Tap one note, then another.');
  draw();
}

function connect(id) {
  if (!linkFrom) {
    linkFrom = id;
    draw();
    return;
  }
  const { links } = app.meeting;
  if (linkFrom !== id && !links.some((l) => l.a === linkFrom && l.b === id)) {
    remember();
    links.push({ id: uid('l'), a: linkFrom, b: id });
    changed();
  }
  setLinking(false);
}

const fingers = new Map();
let gesture = null;
const middleOf = ([a, b]) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
  apart: Math.hypot(a.x - b.x, a.y - b.y),
});
const pointOf = (event) => {
  const { left, top } = $('stage').getBoundingClientRect();
  return { x: event.clientX - left, y: event.clientY - top };
};

function onDown(event) {
  const node = event.target.closest('[data-id]');
  const typing = event.target.closest('[contenteditable], button');
  if (typing) {
    if (node) select(node.dataset.id);
    return;
  }
  stopEditing();
  document.activeElement?.blur();
  const point = pointOf(event);
  fingers.set(event.pointerId, point);
  $('stage').setPointerCapture(event.pointerId);

  if (fingers.size === 2) {
    nodes.get(gesture?.id)?.classList.remove('drag');
    gesture = { pinch: middleOf([...fingers.values()]), zoom: view.zoom };
    layout();
    return;
  }
  const id = event.button === 0 ? node?.dataset.id : undefined;
  gesture = { id, link: event.target.dataset.link, start: point, last: point, moved: false };
  if (id) gesture.origin = { ...places.get(id) };
}

function onMove(event) {
  if (!fingers.has(event.pointerId) || !gesture) return;
  const point = pointOf(event);
  fingers.set(event.pointerId, point);

  if (gesture.pinch) {
    if (fingers.size < 2) return;
    const now = middleOf([...fingers.values()]);
    view.x += now.x - gesture.pinch.x;
    view.y += now.y - gesture.pinch.y;
    zoomTo((gesture.zoom * now.apart) / gesture.pinch.apart, now.x, now.y);
    Object.assign(gesture, { zoom: view.zoom, pinch: now });
    return;
  }

  const { id, start, last, origin } = gesture;
  if (!gesture.moved && Math.hypot(point.x - start.x, point.y - start.y) < 5) return;
  if (!gesture.moved) {
    gesture.moved = true;
    if (id && !linking) {
      remember();
      nodes.get(id).classList.add('drag');
      $('selection').hidden = true;
    }
  }
  const box = places.get(id);
  if (id && !linking && box) {
    box.x = origin.x + (point.x - start.x) / view.zoom;
    box.y = origin.y + (point.y - start.y) / view.zoom;
    nodes.get(id).style.left = `${box.x}px`;
    nodes.get(id).style.top = `${box.y}px`;
    drawArrows();
  } else {
    view.x += point.x - last.x;
    view.y += point.y - last.y;
    view.follow = false;
    moveView();
  }
  gesture.last = point;
}

function onUp(event) {
  if (!fingers.delete(event.pointerId) || !gesture) return;
  if (gesture.pinch) {
    if (!fingers.size) gesture = null;
    return;
  }
  const { id, link, moved } = gesture;
  gesture = null;
  if (moved) {
    if (id && !linking) drop(id);
    return;
  }
  if (event.type === 'pointercancel') return;
  if (linking) {
    if (id) connect(id);
    else setLinking(false);
  } else if (id && app.selected === id && findItem(id)) edit(id);
  else if (id) {
    select(id);
    nodes.get(id)?.focus({ preventScroll: true });
  } else select(link ?? null);
}

function drop(id) {
  nodes.get(id)?.classList.remove('drag');
  const thing = findThing(id);
  const box = places.get(id);
  if (thing && box) {
    Object.assign(thing, { x: Math.round(box.x), y: Math.round(box.y), pin: true });
    view.follow = false;
    app.selected = id;
    changed();
  }
  draw();
}

function onWheel(event) {
  event.preventDefault();
  const point = pointOf(event);
  const lines = event.deltaMode > 0;
  if (event.ctrlKey || event.metaKey) {
    zoomTo(view.zoom * Math.exp(-event.deltaY * (lines ? 0.05 : 0.004)), point.x, point.y);
    return;
  }
  const speed = lines ? 18 : 1;
  const sideways = event.shiftKey && !event.deltaX;
  view.x -= (sideways ? event.deltaY : event.deltaX) * speed;
  view.y -= (sideways ? 0 : event.deltaY) * speed;
  view.follow = false;
  moveView();
}

const ARROW_KEYS = {
  ArrowLeft: [-12, 0],
  ArrowRight: [12, 0],
  ArrowUp: [0, -12],
  ArrowDown: [0, 12],
};

function onKey(event) {
  const { key } = event;
  if (event.target.closest?.('input, textarea, select, [contenteditable], dialog')) return;
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'z') {
    event.preventDefault();
    undo();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && key.toLowerCase() === 'd' && app.selected) {
    event.preventDefault();
    duplicate(app.selected);
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (key === 'Escape') {
    if (linking) setLinking(false);
    else select(null);
    return;
  }
  if (event.target.closest?.('button, #panel, #you')) return;
  const thing = findThing(app.selected);
  const removable = app.selected && !app.meeting.groups[app.selected];
  if (removable && (key === 'Delete' || key === 'Backspace')) remove(app.selected);
  else if (key === 'Enter' && findItem(app.selected)) edit(app.selected);
  else if (ARROW_KEYS[key] && thing) {
    const box = places.get(thing.id);
    remember();
    thing.x = Math.round(box.x + ARROW_KEYS[key][0]);
    thing.y = Math.round(box.y + ARROW_KEYS[key][1]);
    thing.pin = true;
    changed();
    layout();
  } else if (key === 'n') addNote();
  else if (key === '+' || key === '=') zoomTo(view.zoom * 1.2);
  else if (key === '-') zoomTo(view.zoom / 1.2);
  else return;
  event.preventDefault();
}

/** Puts every note back in its own column. */
export function tidy() {
  if (things().some((x) => x.pin)) {
    remember();
    for (const thing of things()) {
      delete thing.pin;
      delete thing.x;
      delete thing.y;
    }
    changed();
    draw();
  }
  fit();
}

export function startCanvas() {
  for (const [type, { plural }] of Object.entries(NOTES)) {
    laneTitles[type] = el('div', { className: 'lane', hidden: true }, plural);
    $('cards').append(laneTitles[type]);
  }
  const stage = $('stage');
  stage.addEventListener('pointerdown', onDown);
  stage.addEventListener('pointermove', onMove);
  stage.addEventListener('pointerup', onUp);
  stage.addEventListener('pointercancel', onUp);
  stage.addEventListener('wheel', onWheel, { passive: false });
  stage.addEventListener('focusin', ({ target }) => {
    if (target.dataset.id && target.matches(':focus-visible')) select(target.dataset.id);
  });
  document.addEventListener('keydown', onKey);

  $('zoomIn').onclick = () => zoomTo(view.zoom * 1.2);
  $('zoomOut').onclick = () => zoomTo(view.zoom / 1.2);
  $('zoomLevel').onclick = () => zoomTo(1);
  $('fit').onclick = () => fit(true, null, true);
  $('undo').onclick = undo;
  $('noteTool').onclick = () => addNote();
  $('arrowTool').onclick = () => setLinking(!linking);
  on('to-canvas', addNote);
  on('history', (count) => ($('undo').disabled = !count));

  on('draw', ({ show } = {}) => {
    draw();
    if (show) fit(true, show);
    else if (view.follow) fit();
  });
  on('arrived', () => {
    draw();
    if (view.follow) fit();
  });
  on('opened', () => {
    nodes.forEach((node) => node.remove());
    nodes.clear();
    places.clear();
    editing = null;
    if (linking) setLinking(false);
    draw();
    fit(false);
  });

  const resized = new ResizeObserver(() => {
    if (!stage.clientWidth) return;
    layout();
    if (view.follow) fit(false);
  });
  resized.observe(stage);
  document.fonts?.ready.then(() => {
    draw();
    if (view.follow) fit(false);
  });
  $('aiName').textContent = CONFIG.aiName;
  draw();
  fit(false);
}
