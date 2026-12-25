import assert from 'node:assert/strict';
import test from 'node:test';
import {getConsent, organizeLocally, organizePosting, postingAiAction, retireSharedConsent, saveConsent, workersConsent, workersDecline} from '../src/jobAi.js';
import {observeAuthSession} from '../src/cloud.js';
import task from '../integrations/p06-ai-task.cjs';

const guest = null;
const getGuest = () => guest;
const legacyKey = 'tenbin-job-ai-consent';

function fakeStorage(values) {
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
}

// localStorage gets `initial`; sessionStorage starts empty and is returned as `.session`.
function mockStorage(t, initial = []) {
  const values = new Map(initial);
  values.session = new Map();
  for (const [name, map] of [['localStorage', values], ['sessionStorage', values.session]]) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {configurable: true, value: fakeStorage(map)});
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  return values;
}

test('legacy shared and versioned answers require fresh consent', async t => {
  const storage = mockStorage(t, [
    [legacyKey, workersConsent],
    [legacyKey + ':user:A', 'workers-allow'],
    [legacyKey + ':user:B', 'deny'],
    [legacyKey + ':guest', 'allow'],
  ]);
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  retireSharedConsent();
  assert.equal(storage.has(legacyKey), false);
  assert.equal(storage.has(legacyKey + ':guest'), false);
  for (const account of ['A', 'B', guest]) {
    assert.equal(getConsent(account), '');
    await assert.rejects(organizePosting('会社名：テスト', account, () => account), /同意が必要/);
  }
  assert.equal(fetch.mock.callCount(), 0);
});

test('consent is independent for two accounts and the guest', t => {
  mockStorage(t);
  assert.equal(postingAiAction('A', () => 'A', true), 'send');
  assert.equal(getConsent('B'), '');
  assert.equal(getConsent(guest), '');
  saveConsent('B', workersDecline);
  saveConsent(guest, workersConsent);
  assert.equal(getConsent('A'), workersConsent);
  assert.equal(getConsent('B'), workersDecline);
  saveConsent('A', '');
  assert.equal(getConsent('A'), '');
  assert.equal(getConsent(guest), workersConsent);
});

test('a guest answer lasts only for the browser session', t => {
  const storage = mockStorage(t);
  saveConsent(guest, workersConsent);
  saveConsent('A', workersConsent);
  assert.equal(storage.has(legacyKey + ':guest'), false);
  assert.equal(storage.session.get(legacyKey + ':guest'), workersConsent);
  assert.equal(storage.get(legacyKey + ':user:A'), workersConsent);
  assert.equal(getConsent(guest), workersConsent);
  // A new browser session starts with an empty sessionStorage: the guest is asked again, A is not.
  storage.session.clear();
  assert.equal(getConsent(guest), '');
  assert.equal(postingAiAction(guest, getGuest), 'ask');
  assert.equal(getConsent('A'), workersConsent);
});

test('session fallback is scoped when storage is unavailable', t => {
  mockStorage(t);
  t.mock.method(localStorage, 'setItem', () => { throw new Error('Storage disabled'); });
  saveConsent('offline-storage-A', workersConsent);
  assert.equal(getConsent('offline-storage-A'), workersConsent);
  assert.equal(getConsent('offline-storage-B'), '');
  assert.equal(getConsent(guest), '');
});

test('the AI action waits for Supabase and asks again after switching accounts', async t => {
  mockStorage(t);
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  let notify;
  let currentAccount;
  const client = {auth: {onAuthStateChange(callback) {
    notify = callback;
    return {data: {subscription: {unsubscribe() {}}}};
  }}};
  const stop = observeAuthSession(session => { currentAccount = session?.user?.id ?? null; }, client);
  t.after(stop);
  const getAccount = () => currentAccount;

  saveConsent('A', workersConsent);
  saveConsent(undefined, workersConsent);
  assert.equal(postingAiAction(undefined, getAccount), undefined);
  await assert.rejects(organizePosting('会社名：テスト', undefined, getAccount), /同意が必要/);
  assert.equal(fetch.mock.callCount(), 0);

  notify('INITIAL_SESSION', {user: {id: 'A'}});
  assert.equal(postingAiAction('A', getAccount), 'send');
  notify('SIGNED_IN', {user: {id: 'B'}});
  assert.equal(postingAiAction('A', getAccount, true), undefined);
  await assert.rejects(organizePosting('会社名：テスト', 'A', getAccount), /同意が必要/);
  assert.equal(postingAiAction('B', getAccount), 'ask');
  assert.equal(getConsent('B'), '');
  notify('SIGNED_OUT', null);
  assert.equal(postingAiAction(guest, getAccount), 'ask');
  assert.equal(fetch.mock.callCount(), 0);
});

test('a declined or unanswered consent never calls the AI endpoint', async t => {
  mockStorage(t);
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('unexpected fetch'));
  await assert.rejects(organizePosting('会社名：テスト', guest, getGuest), /同意が必要/);
  saveConsent(guest, workersDecline);
  await assert.rejects(organizePosting('会社名：テスト', guest, getGuest), /同意が必要/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('local fallback only fills matching labeled fields', () => {
  assert.deepEqual(organizeLocally('会社名：テスト\n【年収】: 450万円\n連絡先：未記入',
    [['name', '会社名'], ['salary', '年収'], ['work', '具体的な業務']]),
  {name: 'テスト', salary: '450万円', work: ''});
});

test('the portfolio task bounds input and validates its structured response', () => {
  const [name, handler] = task;
  const input = {posting: '会社名：テスト'};
  assert.equal(name, 'p06-organize-posting');
  assert.equal(handler.validate(input), true);
  assert.equal(handler.validate({posting: 'a'.repeat(12001)}), false);
  assert.equal(handler.validate({...input, extra: true}), false);
  const {prompt, responseSchema} = handler.request(input);
  assert.deepEqual(JSON.parse(prompt), input);
  const result = Object.fromEntries(responseSchema.required.map(field => [field, '']));
  assert.equal(handler.validateResult(result), true);
  assert.equal(handler.validateResult({...result, name: null}), false);
});

test('consent permits only the posting task to be sent to the same-origin organize endpoint', async t => {
  mockStorage(t);
  Object.defineProperty(navigator, 'onLine', {value: true, configurable: true});
  t.after(() => {
    delete navigator.onLine;
  });
  const fetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/organize');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), {
      task: 'p06-organize-posting', input: {posting: '会社名：テスト'},
    });
    return new Response(JSON.stringify({mode: 'ai', json: {name: 'テスト'}}));
  });
  saveConsent(guest, workersConsent);
  assert.deepEqual(await organizePosting('会社名：テスト', guest, getGuest), {name: 'テスト'});
  assert.equal(fetch.mock.callCount(), 1);
});

test('quota has a distinct message with the Japan reset time', async t => {
  mockStorage(t);
  Object.defineProperty(navigator, 'onLine', {value: true, configurable: true});
  t.after(() => {
    delete navigator.onLine;
  });
  saveConsent(guest, workersConsent);
  t.mock.method(globalThis, 'fetch', async () => Response.json({mode: 'fallback', reason: 'quota'}, {status: 429}));
  await assert.rejects(organizePosting('会社名：テスト', guest, getGuest), {
    message: '今日の無料のAI枠を使い切りました。朝9時にまた使えます。',
  });
});

test('local fallback reads bracket headings, synonyms and next-line values', () => {
  const result = organizeLocally('【残業】月20時間\n■勤務地\n東京\n給与\n450万円\n休暇：土日\n勤務時間：\n9:00〜18:00\n仕事内容：設計',
    [['salary', '年収'], ['holiday', '休日'], ['work', '具体的な業務'], ['overtime', '残業'], ['hours', '勤務時間']]);
  assert.deepEqual(result, {salary: '450万円', holiday: '土日', work: '勤務地：東京\n設計', overtime: '月20時間', hours: '9:00〜18:00'});
  assert.deepEqual(organizeLocally('詳細は面談でお伝えします。', [['salary', '年収']]), {salary: ''});
});

test('local fallback finds the company, role and monthly pay in a plain posting', () => {
  const result = organizeLocally('株式会社サンプル物流\n募集職種：社内SE\n給与：月給28万円〜\n勤務時間：9:00〜18:00\n休日　土日祝',
    [['name', '会社名'], ['role', '職種'], ['salary', '年収'], ['monthly', '月給'], ['hours', '勤務時間'], ['holiday', '休日']]);
  assert.deepEqual(result, {name: '株式会社サンプル物流', role: '社内SE', salary: '', monthly: '月給28万円〜', hours: '9:00〜18:00', holiday: '土日祝'});
});

test('local fallback reads a posting whose line breaks were lost', () => {
  const fields = [['name', '会社名'], ['role', '職種'], ['monthly', '月給'], ['salary', '年収'], ['hours', '勤務時間'], ['holiday', '休日']];
  const expected = {name: '株式会社サンプル物流', role: '社内SE', monthly: '月給28万円〜', salary: '', hours: '9:00〜18:00', holiday: '土日祝'};
  assert.deepEqual(organizeLocally('株式会社サンプル物流、募集職種：社内SE、給与：月給28万円〜、勤務時間：9:00〜18:00、休日：土日祝', fields), expected);
  assert.deepEqual(organizeLocally('株式会社サンプル物流 募集職種：社内SE 給与：月給28万円〜 勤務時間：9:00〜18:00 休日\u3000土日祝', fields), expected);
  assert.deepEqual(organizeLocally('【会社名】株式会社サンプル物流【職種】社内SE【勤務時間】9:00〜18:00', fields).hours, '9:00〜18:00');
});

for (const [label, json] of [['an empty object', {}], ['only blank fields', {name: ' ', role: ''}], ['no object', null]]) {
  test(`an AI answer with ${label} is refused, so the screen fills the fields locally`, async t => {
    mockStorage(t);
    Object.defineProperty(navigator, 'onLine', {value: true, configurable: true});
    t.after(() => {
      delete navigator.onLine;
      });
    saveConsent(guest, workersConsent);
    t.mock.method(globalThis, 'fetch', async () => Response.json({mode: 'ai', model: 'Workers AI', json}));
    await assert.rejects(organizePosting('会社名：テスト', guest, getGuest), {message: 'AIの返事に使える項目がありませんでした。'});
  });
}
