/**
 * Runs the app on your own computer. It serves the page and passes questions to Claude,
 * so your API key stays here and never reaches the browser.
 *
 * Want to use another AI? Change askModel() and keep what it returns the same.
 */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const MAX_BODY = 300_000; // bytes
const MAX_PER_MINUTE = 30;
const TIMEOUT = 240_000;

const MODELS = {
  quick: 'claude-haiku-5-5',
  default: 'claude-sonnet-5-5',
  complex: 'claude-opus-5-5',
};
const ALLOWED_MODELS = new Set([...Object.values(MODELS), 'claude-fable-5-2']);

const FILE_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
};

const SAFE_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
};

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    Object.assign(this, { status, code });
  }
}

export function makeServer({ key, ask = askModel } = {}) {
  let recent = [];

  /** Other websites must not be able to use this server through your browser. */
  function checkCaller(request) {
    const host = request.headers.host ?? '';
    if (!/^(localhost|127\.0\.0\.1):\d+$/.test(host)) throw new HttpError(403, 'forbidden');
    const { origin } = request.headers;
    if (request.method === 'POST' && origin !== `http://${host}`) {
      throw new HttpError(403, 'forbidden');
    }
  }

  function checkSpeed() {
    const now = Date.now();
    recent = recent.filter((time) => now - time < 60_000);
    if (recent.length >= MAX_PER_MINUTE) throw new HttpError(429, 'rate_limited');
    recent.push(now);
  }

  async function answer(request) {
    checkCaller(request);
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/api/status' && request.method === 'GET') return { ready: Boolean(key) };
    if (pathname === '/api/ask' && request.method === 'POST') {
      if (!key) throw new HttpError(503, 'bad_key');
      const question = checkQuestion(await readJson(request));
      checkSpeed();
      return ask(question, key);
    }
    if (request.method !== 'GET') throw new HttpError(405, 'not_allowed');
    return readPage(pathname);
  }

  return createServer(async (request, response) => {
    const send = (status, type, body) => {
      response.writeHead(status, {
        ...SAFE_HEADERS,
        'Content-Type': type,
        'Cache-Control': 'no-store',
      });
      response.end(body);
    };
    try {
      const result = await answer(request);
      if (result.file) send(200, result.type, result.file);
      else send(200, 'application/json', JSON.stringify(result));
    } catch (error) {
      // Only a short code goes to the browser, never the details.
      const { status = 500, code = 'upstream_error' } = error instanceof HttpError ? error : {};
      if (status === 500) console.error('Something went wrong:', error.name);
      send(status, 'application/json', JSON.stringify({ code }));
    }
  });
}

/** Only index.html and the files in css/ and js/ can be opened. */
async function readPage(pathname) {
  const path = pathname === '/' ? 'index.html' : normalize(pathname).replace(/^[/\\]+/, '');
  if (!/^(index\.html|css\/[\w-]+\.css|js\/[\w-]+\.js)$/.test(path)) {
    throw new HttpError(404, 'not_found');
  }
  const file = await readFile(join(ROOT, path)).catch(() => {
    throw new HttpError(404, 'not_found');
  });
  return { file, type: FILE_TYPES[extname(path)] };
}

async function readJson(request) {
  if (!request.headers['content-type']?.startsWith('application/json')) {
    throw new HttpError(415, 'invalid_request');
  }
  const parts = [];
  let size = 0;
  for await (const part of request) {
    size += part.length;
    if (size <= MAX_BODY) parts.push(part); // read on to the end, so the answer can still arrive
  }
  if (size > MAX_BODY) throw new HttpError(413, 'prompt_too_large');
  try {
    return JSON.parse(Buffer.concat(parts).toString('utf8'));
  } catch {
    throw new HttpError(400, 'invalid_request');
  }
}

function checkQuestion(body) {
  const { prompt, tier = 'default', model = MODELS[tier], search = false } = body ?? {};
  const valid =
    typeof prompt === 'string' &&
    prompt &&
    Object.hasOwn(MODELS, tier) &&
    ALLOWED_MODELS.has(model);
  if (!valid) throw new HttpError(400, 'invalid_request');
  return { prompt, model, search: search === true };
}

/** Asks Claude. Returns {text, sources: [{title, url}], model}. */
async function askModel({ prompt, model, search }, key) {
  const messages = [{ role: 'user', content: prompt }];
  const tools = search
    ? [{ type: 'web_search_20250305', name: 'web_search', max_uses: 6 }]
    : undefined;
  const blocks = [];

  // A long web search can pause. Sending the same messages back lets it go on.
  for (let round = 0; round < 5; round++) {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({ model, max_tokens: 16_000, messages, tools }),
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (response.status === 401) throw new HttpError(502, 'bad_key');
    if (response.status === 429) throw new HttpError(429, 'rate_limited');
    if (!response.ok) throw new HttpError(502, 'upstream_error');
    const reply = await response.json();
    blocks.push(...reply.content);
    if (reply.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: reply.content });
  }

  return {
    model,
    text: blocks
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join(''),
    sources: blocks
      .filter((block) => block.type === 'web_search_tool_result' && Array.isArray(block.content))
      .flatMap((block) => block.content.map(({ title, url }) => ({ title, url }))),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 4173;
  const key = process.env.ANTHROPIC_API_KEY;
  // 127.0.0.1 means that only this computer can open it, not others on your network.
  makeServer({ key }).listen(port, '127.0.0.1', () => {
    console.log(`Meeting canvas is running on http://localhost:${port}`);
    if (!key) console.log('No API key yet. Copy .env.example to .env and add yours.');
  });
}
