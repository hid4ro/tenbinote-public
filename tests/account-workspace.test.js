import test from 'node:test';
import assert from 'node:assert/strict';
import {accountKey, backupKey, createAccountSync, guestCount, importGuestWorkspace, logoutAccount, readStored, removeLocalBackup, removeWorkspaceData} from '../src/accountWorkspace.js';
import {createAttachmentStore} from '../src/attachments.js';
import {emptyWorkspace, prepareWorkspace, readDemo, STORE} from '../src/demoData.js';

test('A can sync and log out without exposing or uploading its data to B; guest import requires the explicit action', async t => {
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const storage = new Map();
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  }});
  t.after(() => {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  });

  const aId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const bId = 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
  const sample = (id, name) => prepareWorkspace({...emptyWorkspace(), companies: [{id, name}]});
  const aWork = sample('a-company', 'A社');
  const guest = sample('guest-company', '端末の候補');
  localStorage.setItem(STORE, JSON.stringify(guest));
  const rows = new Map([[aId, {data: aWork, updated_at: '2026-01-01T00:00:00.000Z'}]]);
  const writes = [];
  const cloudUploads = [];
  let signedIn = aId;
  const client = {
    auth: {
      async signOut() { signedIn = null; return {}; },
      async getUser() { return {data: {user: signedIn && {id: signedIn}}}; },
    },
    storage: {from: () => ({
      async list() { return {data: []}; },
      async upload(path) { cloudUploads.push(path); return {}; },
    })},
    from(table) {
      assert.equal(table, 'p06_state');
      let owner, revision, pending;
      return {
        select() { return this; },
        eq(key, value) {
          if (key === 'user_id') owner = value;
          else if (key === 'updated_at') revision = value;
          return this;
        },
        insert({user_id, ...row}) { owner = user_id; pending = row; return this; },
        update(row) { pending = row; return this; },
        async maybeSingle() {
          assert.equal(owner, signedIn);
          if (!pending) return {data: rows.get(owner) ?? null};
          assert.equal(rows.get(owner)?.updated_at, revision);
          rows.set(owner, pending);
          writes.push(owner);
          return {data: {updated_at: pending.updated_at}};
        },
      };
    },
  };

  let visible;
  function openAccount(userId) {
    return createAccountSync({
      userId, client, cache: readStored(accountKey(userId)),
      onRemote: data => { visible = data; }, onStatus() {},
    });
  }

  const a = openAccount(aId);
  await a.engine.load();
  assert.deepEqual(visible, aWork);
  assert.deepEqual(readDemo(), guest);
  const aEdit = {...aWork, settings: {...aWork.settings, memo: 'A only'}};
  a.edit(aEdit);
  localStorage.setItem(backupKey(aId), JSON.stringify(aWork));
  await logoutAccount(aId, a.engine, client);
  assert.equal(signedIn, null);
  assert.deepEqual(writes, [aId]);
  assert.deepEqual(rows.get(aId).data, aEdit);
  assert.equal(readStored(accountKey(aId)), null);
  assert.equal(readStored(backupKey(aId)), null);
  assert.deepEqual(readDemo(), guest);

  signedIn = bId;
  const b = openAccount(bId);
  await b.engine.load();
  await b.engine.flush();
  assert.deepEqual(visible, emptyWorkspace());
  assert.deepEqual(writes, [aId]);
  assert.equal(rows.has(bId), false);
  assert.deepEqual(cloudUploads, []);
  assert.equal(guestCount(readDemo()), 1);

  const file = {
    name: 'cccccccc-cccc-4ccc-accc-cccccccccccc', displayName: 'memo.txt',
    blob: new Blob(['guest attachment'], {type: 'text/plain'}),
  };
  let localFiles = [file];
  await importGuestWorkspace({
    account: () => visible, controller: b,
    localFiles: {
      async list(id) { assert.equal(id, 'guest-company'); return localFiles; },
      async removeImported(files) {
        assert.deepEqual(files, [{companyId: 'guest-company', name: file.name}]);
        localFiles = [];
      },
    },
    cloudFiles: createAttachmentStore(client, bId),
  });
  assert.deepEqual(writes, [aId, bId]);
  assert.deepEqual(rows.get(bId).data, guest);
  assert.equal(cloudUploads.length, 1);
  assert.ok(cloudUploads[0].startsWith(bId + '/'));
  assert.deepEqual(localFiles, []);
  assert.equal(guestCount(readDemo()), 0);
});

test('guest deletion stages workspace changes before clearing attachments and restores them on failure', async t => {
  const original = JSON.stringify(prepareWorkspace({...emptyWorkspace(), companies: [{id: 'a', name: 'A社'}],
    events: [{id: 'b', title: 'A社'}]}));
  const storage = new Map([[STORE, original]]);
  const local = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key),
  };
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: local});
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
  const remove = t.mock.method(local, 'removeItem');
  removeLocalBackup(null);
  assert.equal(remove.mock.callCount(), 0);
  const next = emptyWorkspace();
  const clearAttachments = t.mock.fn(async () => {
    assert.deepEqual(JSON.parse(storage.get(STORE)), next);
  });
  const write = t.mock.method(local, 'setItem', () => { throw new Error('storage blocked'); });
  await assert.rejects(removeWorkspaceData({next, all: true, userId: null, clearAttachments}), /storage blocked/);
  assert.equal(clearAttachments.mock.callCount(), 0);
  assert.equal(storage.get(STORE), original);
  write.mock.restore();
  await assert.rejects(removeWorkspaceData({next, all: true, userId: null, clearAttachments: async () => {
    throw new Error('attachment storage unavailable');
  }}), /attachment storage unavailable/);
  assert.equal(storage.get(STORE), original);
  await removeWorkspaceData({next, all: true, userId: null, clearAttachments});
  assert.equal(clearAttachments.mock.callCount(), 1);
  assert.deepEqual(JSON.parse(storage.get(STORE)), next);
});
