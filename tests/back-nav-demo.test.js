import assert from 'node:assert/strict';
import test from 'node:test';

test('the demo never touches history, so the page that frames it keeps its own back button', async () => {
  const calls = [];
  const touch = name => () => { calls.push(name); };
  globalThis.location = new URL('https://tenbinote.example.invalid/?mode=demo');
  globalThis.sessionStorage = {getItem: () => null, setItem() {}, removeItem() {}};
  globalThis.window = {
    history: {state: null, length: 1, pushState: touch('pushState'), replaceState: touch('replaceState'),
      back: touch('back'), go: touch('go')},
    addEventListener: touch('addEventListener'),
    sessionStorage: globalThis.sessionStorage,
  };
  const {backNav, beginLoginTrip, endLoginTrip} = await import('../src/backNav.js');
  assert.equal(backNav, null);
  beginLoginTrip();
  assert.equal(endLoginTrip(), false);
  assert.deepEqual(calls, []);
});
