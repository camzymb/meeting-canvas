/** The smallest browser that the code needs, so the logic can be tested without one. */
globalThis.localStorage = {
  data: new Map(),
  getItem: (key) => globalThis.localStorage.data.get(key) ?? null,
  setItem: (key, value) => globalThis.localStorage.data.set(key, String(value)),
};
