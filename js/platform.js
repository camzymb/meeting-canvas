/**
 * The app can run as a page inside Claude, or on your own computer with server.mjs.
 * Everything that differs between the two goes through this one object.
 *
 *   ask(prompt, {tier, model, effort, search}) -> {text, sources: [{title, url}], model}
 *   speech   {start(language), stop(), active(), onPartial, onFinal, onState}
 *   store    {watch(onChanges, onError), save(id, fields, isNew), remove(id)}
 *   saveFile(name, text, type)
 *   install  {state, go()}
 *
 * A part stays null when it is not available, and the app says so instead of failing.
 */
export const platform = {
  ask: null,
  canSearch: false,
  speech: null,
  speechChecked: false,
  store: null,
  saveFile: null,
  install: null,
  inApp: false,
};

/** Fills in the platform. onReady gets the name of each part as it becomes known. */
export async function startPlatform(onReady) {
  const runsInClaude = Boolean(globalThis.claude?.use);
  const { connect } = await (runsInClaude
    ? import('./platform-claude.js')
    : import('./platform-local.js'));
  return connect(platform, onReady);
}
