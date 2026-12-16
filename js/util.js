/** Small helpers with no knowledge of the app. */

export const $ = (id) => document.getElementById(id);

/** Builds an element. Text always goes in as text, never as HTML. */
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

/** Turns anything from outside into a short, safe string. */
export function str(value, max = 300) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim().slice(0, max)
    : '';
}

/** Keeps only the objects of a list that came from outside. */
export const objects = (value) =>
  Array.isArray(value) ? value.filter((x) => x && typeof x === 'object') : [];

export const squash = (value) => value.replace(/\s+/g, ' ').trim();
export const sameText = (value) => squash(value).toLowerCase();

export const uid = (prefix) =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export const clock = (time) =>
  new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Reads JSON from a reply that may have a code fence or a sentence around it. */
export function parseJson(reply) {
  const start = reply.search(/[{[]/);
  const end = Math.max(reply.lastIndexOf('}'), reply.lastIndexOf(']'));
  const fenced = reply.match(/```(?:json)?\s*([\s\S]*?)```/)?.[1];
  for (const part of [reply, fenced, start >= 0 ? reply.slice(start, end + 1) : '']) {
    if (!part) continue;
    try {
      return JSON.parse(part);
    } catch {
      /* try the next way of reading it */
    }
  }
  throw Object.assign(new Error('The reply held no JSON'), { code: 'invalid_json' });
}

/** The site name of a web link, or '' when it is not a normal web link. */
export function siteOf(link) {
  try {
    const url = new URL(link);
    return /^https?:$/.test(url.protocol) ? url.hostname.replace(/^www\./, '') : '';
  } catch {
    return '';
  }
}

/** Small per-browser settings. The app works without them. */
export const prefs = {
  get(key, fallback) {
    try {
      return localStorage.getItem(key) ?? fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private windows may refuse this */
    }
  },
};
