import assert from 'node:assert/strict';
import { request } from 'node:http';
import { after, before, test } from 'node:test';
import { makeServer } from '../server.mjs';

const KEY = 'test-key-that-must-stay-secret';
let server;
let port;
let asked = [];

before(async () => {
  const ask = async (question) => {
    asked.push(question);
    return { text: '{}', sources: [], model: question.model };
  };
  server = makeServer({ key: KEY, ask });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  ({ port } = server.address());
});
after(() => server.close());

/** Plain http, because fetch does not allow changing the Host and Origin headers. */
function call(path, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((done, fail) => {
    const options = { port, path, method, headers: { host: `localhost:${port}`, ...headers } };
    const req = request(options, async (response) => {
      let text = '';
      for await (const part of response) text += part;
      done({ status: response.statusCode, headers: response.headers, text });
    });
    req.on('error', fail);
    req.end(body);
  });
}
const post = (body, headers = {}) =>
  call('/api/ask', {
    method: 'POST',
    headers: {
      origin: `http://localhost:${port}`,
      'content-type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('serves the page with safe headers, and never the key', async () => {
  const page = await call('/');
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /default-src 'self'/);
  const status = await call('/api/status');
  assert.deepEqual(JSON.parse(status.text), { ready: true });
  assert.ok(!(page.text + status.text).includes(KEY));
});

test('opens no other files', async () => {
  for (const path of ['/.env', '/server.mjs', '/js/../.env', '/js/%2e%2e/.env', '/package.json']) {
    assert.equal((await call(path)).status, 404, path);
  }
});

test('refuses other websites', async () => {
  assert.equal((await post({ prompt: 'x' }, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/', { headers: { host: 'evil.example' } })).status, 403);
});

test('checks the question before it costs anything', async () => {
  asked = [];
  const wrong = [
    {},
    { prompt: 5 },
    { prompt: 'x', tier: 'constructor' },
    { prompt: 'x', model: 'y' },
  ];
  for (const body of wrong) assert.equal((await post(body)).status, 400);
  assert.equal((await post('not json')).status, 400);
  assert.equal((await post({ prompt: 'x' }, { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await post({ prompt: 'x'.repeat(400_000) })).status, 413);
  assert.equal(asked.length, 0);
});

test('uses the model that fits the job', async () => {
  asked = [];
  await post({ prompt: 'x', tier: 'quick' });
  await post({ prompt: 'x', tier: 'complex', model: 'claude-fable-5-2', search: true });
  assert.deepEqual(
    asked.map((q) => [q.model, q.search]),
    [
      ['claude-haiku-5-5', false],
      ['claude-fable-5-2', true],
    ],
  );
});

test('slows down when there are too many questions', async () => {
  const replies = [];
  for (let i = 0; i < 31; i++) replies.push((await post({ prompt: 'x' })).status);
  assert.equal(replies.at(-1), 429);
});
