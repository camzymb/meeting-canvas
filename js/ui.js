/** Short messages and the pop-up sheet. */
import { $, el } from './util.js';

let timer = 0;
export function toast(message, ms = 3500) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), ms);
}

let current = '';
/** Is the sheet with this name open right now? */
export const sheetIs = (name) => $('sheet').open && current === name;

export function showSheet({ name = '', title, body, buttons = [] }) {
  current = name;
  $('sheetTitle').textContent = title;
  $('sheetBody').replaceChildren(...body);
  $('sheetButtons').replaceChildren(...buttons, el('button', { onclick: closeSheet }, 'Close'));
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
}
export const closeSheet = () => $('sheet').close();

export async function copyText(button, value) {
  const label = button.textContent;
  try {
    await navigator.clipboard.writeText(value);
    button.textContent = 'Copied';
  } catch {
    button.textContent = 'Select the text and copy it';
  }
  setTimeout(() => (button.textContent = label), 1800);
}

export function startUi() {
  $('sheet').onclick = (event) => {
    if (event.target === $('sheet')) closeSheet();
  };
}
