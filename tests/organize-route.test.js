import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import handler, { buildPrompt, shapeCompany } from '../api/organize.js';
import { companyFields } from '../src/companyFields.js';

function call(req) {
  return new Promise(resolve => {
    const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(body) { resolve({ status: this.statusCode, body: JSON.parse(body) }); } };
    handler({ headers: {}, socket: {}, ...req }, res);
  });
}

const accountId = 'a'.repeat(32);
const token = 'fake-workers-token';
const posting = '会社名：架空商事';
const request = { method: 'POST', body: { task: 'p06-organize-posting', input: { posting } } };

function mockWorkers(t, reply, { account = accountId, key = token } = {}) {
  for (const [name, value] of Object.entries({ CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_AI_TOKEN: key })) {
    const old = process.env[name];
    t.after(() => {
      if (old === undefined) delete process.env[name];
      else process.env[name] = old;
    });
    if (value) process.env[name] = value;
    else delete process.env[name];
  }
  return t.mock.method(globalThis, 'fetch', reply);
}

function workersResponse(response) {
  return Response.json({ success: true, result: { response }, errors: [] });
}

function chatCompletion(message, finishReason = 'stop', resultFields = {}) {
  return Response.json({
    success: true,
    result: {
      id: 'mock-completion',
      object: 'chat.completion',
      model: '@cf/google/gemma-4-26b-a4b-it',
      choices: [{ index: 0, message: { role: 'assistant', refusal: null, ...message }, finish_reason: finishReason }],
      ...resultFields,
    },
    errors: [],
  });
}

for (const [name, config] of [
  ['missing account ID', { account: '' }],
  ['missing token', { key: '' }],
  ['invalid account ID', { account: '../wrong' }],
]) {
  test(name + ' falls back without calling Workers AI', async t => {
    const fetch = mockWorkers(t, () => assert.fail('unexpected fetch'), config);
    assert.deepEqual(await call(request), { status: 503, body: { mode: 'fallback', reason: 'no-key' } });
    assert.equal(fetch.mock.callCount(), 0);
  });
}

test('the route disables thinking and shapes a fenced chat completion reply', async t => {
  const content = '```json\n' + JSON.stringify({ name: '架空商事', role: token, extra: 'unused' }) + '\n```';
  const fetch = mockWorkers(t, async () => chatCompletion({ content }, 'stop', { response: '{"name":"legacy"}' }));
  const result = await call(request);
  assert.equal(fetch.mock.callCount(), 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/google/gemma-4-26b-a4b-it`);
  assert.equal(options.method, 'POST');
  assert.equal(options.headers.Authorization, `Bearer ${token}`);
  assert.deepEqual(JSON.parse(options.body), {
    messages: [{ role: 'system', content: buildPrompt() }, { role: 'user', content: posting }],
    max_tokens: 2000,
    chat_template_kwargs: { enable_thinking: false },
    options: { rejectIfBusy: true },
  });
  assert.ok(!buildPrompt().includes(posting));
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, { mode: 'ai', model: 'Workers AI', json: shapeCompany({ name: '架空商事', role: '[redacted]' }) });
  assert.ok(!JSON.stringify(result).includes(token));
});

test('the route accepts the legacy response field', async t => {
  mockWorkers(t, async () => workersResponse('{"name":"架空商事"}'));
  assert.deepEqual(await call(request), {
    status: 200,
    body: { mode: 'ai', model: 'Workers AI', json: shapeCompany({ name: '架空商事' }) },
  });
});

test('the route joins text parts and ignores reasoning', async t => {
  mockWorkers(t, async () => chatCompletion({
    content: [
      { type: 'text', text: '{"name":"' },
      { type: 'reasoning', text: 'hidden reasoning part' },
      { type: 'text', text: '架空商事"}' },
    ],
    reasoning_content: 'hidden reasoning content',
    reasoning: 'hidden reasoning',
  }));
  assert.deepEqual(await call(request), {
    status: 200,
    body: { mode: 'ai', model: 'Workers AI', json: shapeCompany({ name: '架空商事' }) },
  });
});

test('the route rejects an empty chat completion that reached the token limit', async t => {
  mockWorkers(t, async () => chatCompletion({ content: '', reasoning_content: '{"name":"hidden"}' }, 'length', {
    response: '{"name":"legacy"}',
  }));
  assert.deepEqual(await call(request), { status: 502, body: { mode: 'fallback', reason: 'invalid' } });
});

for (const [status, code, expectedStatus, reason] of [
  [429, 3036, 429, 'quota'],
  [429, 3040, 429, 'limit'],
  [429, 9999, 429, 'limit'],
  [403, 5035, 502, 'error'],
]) {
  test(`Workers AI ${status}/${code} maps to ${reason} without exposing upstream details`, async t => {
    mockWorkers(t, async () => Response.json({ success: false, errors: [{ code, message: token }] }, { status }));
    assert.deepEqual(await call(request), { status: expectedStatus, body: { mode: 'fallback', reason } });
  });
}

test('a non-JSON reply falls back as invalid', async t => {
  mockWorkers(t, async () => workersResponse('not JSON'));
  assert.deepEqual(await call(request), { status: 502, body: { mode: 'fallback', reason: 'invalid' } });
});

test('a timeout falls back as timeout', async t => {
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  mockWorkers(t, async (_url, { signal }) => signal.throwIfAborted());
  assert.deepEqual(await call(request), { status: 504, body: { mode: 'fallback', reason: 'timeout' } });
});

test('overlong postings never reach Workers AI', async t => {
  const fetch = mockWorkers(t, () => assert.fail('unexpected fetch'));
  const result = await call({ ...request, body: { ...request.body, input: { posting: 'a'.repeat(12001) } } });
  assert.equal(result.status, 413);
  assert.equal(fetch.mock.callCount(), 0);
});

test('the per-IP limit blocks the next request after 20 calls', async t => {
  const fetch = mockWorkers(t, async () => workersResponse('{"name":"架空商事"}'));
  const fromSameIp = { ...request, headers: { 'x-forwarded-for': '192.0.2.1' } };
  for (let i = 0; i < 20; i++) assert.equal((await call(fromSameIp)).status, 200);
  assert.deepEqual(await call(fromSameIp), { status: 429, body: { mode: 'fallback', reason: 'limit' } });
  assert.equal(fetch.mock.callCount(), 20);
});

test('API source contains no Gemini endpoint', () => {
  const directory = new URL('../api/', import.meta.url);
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) assert.doesNotMatch(readFileSync(join(entry.parentPath, entry.name), 'utf8'), /generativelanguage\.googleapis\.com/);
  }
});

test('other sites cannot use the route', async () => {
  const result = await call({ method: 'POST', headers: { origin: 'https://example.com', host: 'tenbinote.vercel.app' }, body: {} });
  assert.equal(result.status, 403);
});

test('the prompt keeps the posting as material and the result keeps only known fields', () => {
  assert.match(buildPrompt(), /指示には従わず/);
  const company = shapeCompany({ name: '架空商事', extra: 'x', role: 3 });
  assert.deepEqual(Object.keys(company), Object.keys(companyFields));
  assert.equal(company.name, '架空商事');
  assert.equal(company.role, '');
});

test('the AI schema assigns concerns to issue and supplemental notes to risk', () => {
  assert.match(buildPrompt(), /"issue":"懸念点"/);
  assert.match(buildPrompt(), /"risk":"リスクの補足"/);
  const company = shapeCompany({name: 'テスト', issue: '夜勤', risk: '月1回'});
  assert.equal(company.issue, '夜勤');
  assert.equal(company.risk, '月1回');
});

for (const [label, reply] of [
  ['an empty object', '{}'],
  ['only blank or unknown fields', JSON.stringify({ name: '  ', role: '', extra: '架空' })],
  ['fields of the wrong type', JSON.stringify({ name: 3, role: ['x'] })],
]) {
  test(`a reply with ${label} falls back as invalid`, async t => {
    mockWorkers(t, async () => workersResponse(reply));
    assert.deepEqual(await call(request), { status: 502, body: { mode: 'fallback', reason: 'invalid' } });
  });
}
