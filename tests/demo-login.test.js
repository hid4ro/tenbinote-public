import assert from 'node:assert/strict';
import {test} from 'node:test';
import {displayName, getWorkspace, putWorkspace, signInSample, signInWith, signOutSample} from '../src/cloud.js';

test('anonymous login and local sign-out use the Supabase auth API', async () => {
  let signedIn = false;
  const client = {auth: {
    signInAnonymously: async () => { signedIn = true; return {}; },
    signOut: async options => {
      assert.deepEqual(options, {scope: 'local'});
      signedIn = false;
      return {};
    },
  }};
  await signInSample(client);
  assert.equal(signedIn, true);
  await signOutSample(client);
  assert.equal(signedIn, false);
});

test('p06_state returns a revision and rejects concurrent updates', async () => {
  const row = {data: {companies: []}, updated_at: '2026-12-07T00:00:00.000Z'};
  const filters = [];
  const query = {
    select() { return this; },
    eq(key, value) { filters.push([key, value]); return this; },
    async maybeSingle() { return {data: filters.length === 1 ? row : null}; },
    update() { return this; },
  };
  const client = {from(table) { assert.equal(table, 'p06_state'); return query; }};
  assert.deepEqual(await getWorkspace('sample', client), {...row, revision: row.updated_at});
  filters.length = 0;
  await assert.rejects(putWorkspace('sample', row.data, row.updated_at, client), {code: '40001'});
  assert.deepEqual(filters, [['user_id', 'sample'], ['updated_at', row.updated_at]]);
});

test('Tenbinote starts OAuth with each provider and redirects to the app path', async () => {
  const previousLocation = globalThis.location;
  globalThis.location = new URL('https://tenbinote.example.invalid/app/?ref=portfolio#settings');
  try {
    const calls = [];
    const client = {auth: {
      signInWithOAuth: async options => { calls.push(options); return {}; },
    }};
    await signInWith('google', client);
    await signInWith('github', client);
    assert.deepEqual(calls, [
      {provider: 'google', options: {redirectTo: 'https://tenbinote.example.invalid/app/'}},
      {provider: 'github', options: {redirectTo: 'https://tenbinote.example.invalid/app/'}},
    ]);
  } finally {
    if (previousLocation === undefined) delete globalThis.location;
    else globalThis.location = previousLocation;
  }
});

test('displayName prefers full_name, name, user_name, then the email prefix', () => {
  const email = 'local-part@example.invalid';
  const metadata = {full_name: ' Full Name ', name: 'Name', user_name: 'username'};
  assert.equal(displayName({email, user_metadata: metadata}), 'Full Name');
  assert.equal(displayName({email, user_metadata: {...metadata, full_name: ' '}}), 'Name');
  assert.equal(displayName({email, user_metadata: {name: 42, user_name: 'username'}}), 'username');
  assert.equal(displayName({email, user_metadata: {user_name: ''}}), 'local-part');
  assert.equal(displayName({email}), 'local-part');
  assert.equal(displayName({}), 'ログイン中');
});
