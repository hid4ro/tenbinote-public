import assert from 'node:assert/strict';
import test from 'node:test';

test('demo is sticky in the same tab and workspace storage is isolated', async () => {
  const local = new Map();
  const session = new Map();
  globalThis.localStorage = {getItem: key => local.get(key) ?? null};
  globalThis.sessionStorage = {
    getItem: key => session.get(key) ?? null,
    setItem: (key, value) => session.set(key, value),
  };
  globalThis.location = new URL('https://example.test/');
  const real = await import('../src/demoData.js');
  assert.equal(real.readDemo().companies.length, 0);
  local.set(real.STORE, JSON.stringify({...real.emptyWorkspace(), companies: [{id: 'local', name: '候補'}]}));

  globalThis.location.search = '?mode=demo';
  const demo = await import('../src/mode.js?explicit');
  assert.equal(demo.isDemo, true);
  assert.equal(demo.storageKey('workspace'), 'demo:workspace');

  globalThis.location.search = '';
  assert.equal((await import('../src/mode.js?navigation')).isDemo, true);
  assert.equal(real.readDemo().companies[0].id, 'local');

  session.clear();
  assert.equal((await import('../src/mode.js?new-tab')).isDemo, false);
});
