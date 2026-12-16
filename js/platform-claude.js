/** Runs the app inside Claude. Uses the person's own Claude plan, so no API key is needed. */
const use = (name) => globalThis.claude.use(name).catch(() => null);

export async function connect(platform, onReady) {
  await Promise.all([
    connectClaude(platform).then(() => onReady('ask')),
    connectSpeech(platform).then(() => onReady('speech')),
    connectStore(platform).then(() => onReady('store')),
    connectFiles(platform).then(() => onReady('files')),
    connectInstall(platform),
  ]);
}

async function connectClaude(platform) {
  const sample = await use('sample');
  if (!sample) return;
  const limits = await sample.limits().catch(() => null);
  platform.canSearch = Boolean(limits?.webSearch);
  platform.ask = async (prompt, { tier, model, effort, search }) => {
    const options = { modelTier: tier, cache: false };
    if (model) options.model = model;
    if (effort) options.effort = effort;
    if (search) options.webSearch = true;
    const reply = await sample(prompt, options);
    return { text: reply.text, sources: reply.sources ?? [], model: reply.modelApplied ?? '' };
  };
}

async function connectSpeech(platform) {
  const dictation = await use('dictation');
  platform.speechChecked = true;
  if (!dictation) return;
  platform.speech = {
    start: (language) => dictation.start({ language }),
    stop: () => dictation.stop(),
    active: () => dictation.active(),
    onPartial: (fn) => dictation.onPartial(({ text }) => fn(text)),
    onFinal: (fn) => dictation.onFinal(({ text }) => fn(text)),
    onState: (fn) => dictation.onState(fn),
  };
}

/** Saves to the private part of the page's database, which only this person can read. */
async function connectStore(platform) {
  const [db, user] = await Promise.all([use('db'), use('user')]);
  const id = db && user ? await user.id() : null;
  if (!id) return;
  const meetings = db.collection('data/users/' + id);
  platform.store = {
    watch(onChanges, onError) {
      let started = false;
      meetings.onSnapshot((snapshot) => {
        if (!started && snapshot.metadata.fromCache && snapshot.empty) return;
        const changes = snapshot
          .docChanges()
          .filter((change) => !change.doc.metadata.hasPendingWrites)
          .map((change) => ({
            id: change.doc.id,
            data: change.type === 'removed' ? null : change.doc.data(),
          }));
        onChanges(changes, !started);
        started = true;
      }, onError);
    },
    save: (docId, fields, isNew) =>
      isNew ? meetings.doc(docId).set(fields) : meetings.doc(docId).update(fields),
    remove: (docId) => meetings.doc(docId).delete(),
  };
}

async function connectFiles(platform) {
  const downloads = await use('downloads');
  if (!downloads) return;
  platform.saveFile = (filename, text, type = 'text/markdown') =>
    downloads.save({ filename, data: new Blob([text], { type }) });
}

async function connectInstall(platform) {
  const desktop = await use('desktop');
  if (!desktop) return;
  if (desktop.app) {
    platform.inApp = true;
    desktop.app.dock.setIcon(drawIcon()).catch(() => {});
    return;
  }
  const state = await desktop.install?.state().catch(() => 'unavailable');
  if (state !== 'available' && !(state === 'installed' && desktop.install.open)) return;
  platform.install = {
    state,
    async go() {
      const action = this.state === 'installed' ? 'open' : 'request';
      const result = await desktop.install[action]().catch(() => '');
      if (result === 'installed') this.state = 'installed';
    },
  };
}

function drawIcon() {
  const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const g = canvas.getContext('2d');
  const box = (x, y, w, h, radius, colour) => {
    g.fillStyle = colour;
    g.beginPath();
    g.roundRect(x, y, w, h, radius);
    g.fill();
  };
  box(0, 0, 256, 256, 56, '#18181b');
  box(44, 62, 74, 60, 14, '#ffe98f');
  box(138, 134, 74, 60, 14, '#bde7ff');
  g.strokeStyle = '#e62e5c';
  g.lineWidth = 10;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(82, 138);
  g.bezierCurveTo(82, 166, 100, 166, 124, 164);
  g.stroke();
  return canvas.toDataURL('image/png');
}
