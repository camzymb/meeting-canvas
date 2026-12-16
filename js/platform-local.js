/** Runs the app on your own computer. server.mjs holds the API key, this page never sees it. */
const PREFIX = 'meeting-canvas:';
const SPEECH_LANGUAGES = { en: 'en-US', no: 'nb-NO', de: 'de-DE', fr: 'fr-FR' };

export async function connect(platform, onReady) {
  platform.saveFile = saveFile;
  platform.store = localStore;
  onReady('store');
  platform.speech = browserSpeech();
  platform.speechChecked = true;
  onReady('speech');

  const status = await fetch('api/status')
    .then((response) => response.json())
    .catch(() => ({}));
  if (status.ready) {
    platform.ask = ask;
    platform.canSearch = true;
  }
  onReady('ask');
}

async function ask(prompt, options) {
  const response = await fetch('api/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, ...options }),
  });
  const reply = await response.json().catch(() => ({ code: 'upstream_error' }));
  if (!response.ok) throw reply;
  return reply;
}

const localStore = {
  watch(onChanges, onError) {
    try {
      const keys = Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
      onChanges(
        keys.map((key) => ({
          id: key.slice(PREFIX.length),
          data: JSON.parse(localStorage.getItem(key)),
        })),
        true,
      );
    } catch (error) {
      onError(error);
    }
  },
  async save(id, fields) {
    const saved = JSON.parse(localStorage.getItem(PREFIX + id) ?? '{}');
    localStorage.setItem(PREFIX + id, JSON.stringify({ ...saved, ...fields }));
  },
  async remove(id) {
    localStorage.removeItem(PREFIX + id);
  },
};

async function saveFile(filename, text, type = 'text/markdown') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The browser's own speech recognition. In Chrome, Google turns the sound into text. */
function browserSpeech() {
  const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Recognition) return null;
  let recognition = null;
  let handlers = { partial() {}, final() {}, state() {} };
  let reason = 'stopped';

  return {
    active: () => Boolean(recognition),
    onPartial: (fn) => (handlers.partial = fn),
    onFinal: (fn) => (handlers.final = fn),
    onState: (fn) => (handlers.state = fn),
    async start(language) {
      recognition = new Recognition();
      reason = '';
      Object.assign(recognition, {
        lang: SPEECH_LANGUAGES[language] ?? language,
        continuous: true,
        interimResults: true,
        onstart: () => handlers.state({ state: 'listening' }),
        onresult(event) {
          let guess = '';
          for (const result of [...event.results].slice(event.resultIndex)) {
            if (result.isFinal) handlers.final(' ' + result[0].transcript.trim());
            else guess += result[0].transcript;
          }
          handlers.partial(guess);
        },
        onerror(event) {
          if (event.error === 'not-allowed') reason = 'not_granted';
          else if (event.error === 'language-not-supported') reason = 'unavailable';
          else if (event.error === 'audio-capture') reason = 'upstream_error';
        },
        // Chrome ends a session after a silence, so start again until the person stops it.
        onend() {
          if (!reason) return recognition.start();
          recognition = null;
          handlers.state({ state: 'idle', reason });
        },
      });
      handlers.state({ state: 'starting' });
      recognition.start();
    },
    async stop() {
      if (!recognition) return;
      reason ||= 'stopped';
      const ended = new Promise((done) => recognition.addEventListener('end', done));
      recognition.stop();
      await ended;
    },
  };
}
