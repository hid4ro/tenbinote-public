import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

test('the service worker serves the offline shell and skips API, Supabase and demo requests', async () => {
  const listeners = {};
  const fallback = new Response('offline shell');
  const origin = 'https://example.test';
  const scope = origin + '/tenbin/';
  let network = async () => { throw new Error('offline'); };
  let precached;
  const deleted = [];
  const cache = {
    addAll: async urls => { precached = Array.from(urls); },
    match: async request => request === scope ? fallback : new Response('saved asset'),
  };
  const template = await readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
  runInNewContext(template.replace('__BUILD_ID__', 'current')
    .replace('/* PRECACHE */ []', '["./assets/index-abc.js"]'), {
    self: {registration: {scope}, clients: {claim: async () => {}}, addEventListener: (name, handle) => {
      listeners[name] = handle;
    }},
    location: {origin}, URL, Response,
    caches: {open: async () => cache, keys: async () => ['tenbin-previous', 'tenbin-current', 'another-app'],
      delete: async name => { deleted.push(name); }},
    fetch: request => network(request),
  });
  await new Promise(resolve => listeners.install({waitUntil: promise => resolve(promise)}));
  assert.ok(precached.includes(scope));
  assert.ok(precached.includes('./assets/index-abc.js'));
  await new Promise(resolve => listeners.activate({waitUntil: promise => resolve(promise)}));
  assert.deepEqual(deleted, ['tenbin-previous']);

  const request = (url, mode = 'navigate') => {
    let response;
    listeners.fetch({request: {url, method: 'GET', mode}, respondWith: promise => { response = promise; }});
    return response;
  };
  assert.equal(await (await request(scope)).text(), 'offline shell');
  network = async () => new Response('current network page');
  assert.equal(await (await request(scope)).text(), 'current network page');
  assert.equal(await (await request(scope + 'assets/index-abc.js', 'cors')).text(), 'saved asset');
  assert.equal(request(scope + '?mode=demo'), undefined);
  assert.equal(request(origin + '/api/ai'), undefined);
  assert.equal(request('https://test.supabase.co/rest/v1/p06_state'), undefined);
  assert.equal(request('https://test.firebaseio.com/data.json'), undefined);
});
