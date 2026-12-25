import assert from 'node:assert/strict';
import test from 'node:test';

test('demo never asks for AI consent or sends a request', async t => {
  globalThis.location = new URL('https://tenbinote.example.invalid/?mode=demo');
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  const {getConsent, organizePosting, postingAiAction, saveConsent, workersConsent} = await import('../src/jobAi.js');
  const getAccount = () => null;

  saveConsent(null, workersConsent);
  assert.equal(getConsent(null), '');
  assert.equal(postingAiAction(null, getAccount), undefined);
  await assert.rejects(organizePosting('会社名：テスト', null, getAccount), /デモではAIを使えません/);
  assert.equal(fetch.mock.callCount(), 0);
});
