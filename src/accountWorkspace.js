import {getWorkspace, putWorkspace, signOutSample} from './cloud.js';
import {emptyWorkspace, prepareWorkspace, readDemo, STORE} from './demoData.js';
import {WorkspaceSync} from './sync.js';

export function readStored(key) {
  try { return JSON.parse(localStorage.getItem(key)); }
  catch { return null; }
}

export const accountKey = userId => `${STORE}:account:${userId}`;
export const backupKey = userId => `${accountKey(userId)}:backup`;

export function createAccountSync({userId, client, cache, onRemote, onStatus}) {
  let work = cache?.work ? prepareWorkspace(cache.work) : emptyWorkspace();
  const engine = new WorkspaceSync({
    read: () => getWorkspace(userId, client),
    write: (data, revision) => putWorkspace(userId, data, revision, client),
    onRemote: data => {
      work = data ? prepareWorkspace(data) : emptyWorkspace();
      onRemote(work);
    },
    onStatus: (status, error) => {
      let storageError = false;
      try {
        localStorage.setItem(accountKey(userId), JSON.stringify({
          work, revision: engine.revision, dirty: status !== '保存済み',
        }));
      } catch { storageError = true; }
      onStatus(status, error, storageError);
    },
  });
  engine.revision = cache?.revision ?? 0;
  if (cache?.dirty) engine.edit(work);
  return {
    engine,
    edit(next) {
      work = next;
      engine.edit(next);
    },
  };
}

export async function logoutAccount(userId, engine, client) {
  await engine.flush();
  await signOutSample(client);
  engine.dispose();
  localStorage.removeItem(accountKey(userId));
  localStorage.removeItem(backupKey(userId));
  localStorage.removeItem('tenbin-sync:' + userId);
}

export function guestCount(work) {
  const defaults = emptyWorkspace().settings;
  const hasSettings = JSON.stringify(work.settings) !== JSON.stringify(defaults);
  return work.companies.length + work.events.length + work.interviewDecks.length +
    Object.keys(work.answerNotes).length + Number(hasSettings);
}

function mergeById(account, guest) {
  const items = new Map(account.map(item => [item.id, item]));
  for (const item of guest) items.set(item.id, item);
  return [...items.values()];
}

export function mergeGuestWorkspace(account, guest) {
  const settings = {...account.settings, weights: {...account.settings.weights}};
  const defaults = emptyWorkspace().settings;
  for (const [key, value] of Object.entries(guest.settings)) {
    if (key !== 'weights' && value !== defaults[key]) settings[key] = value;
  }
  for (const [key, value] of Object.entries(guest.settings.weights)) {
    if (value !== defaults.weights[key]) settings.weights[key] = value;
  }
  return prepareWorkspace({
    ...account, settings,
    companies: mergeById(account.companies, guest.companies),
    events: mergeById(account.events, guest.events),
    interviewDecks: mergeById(account.interviewDecks, guest.interviewDecks),
    answerNotes: {...account.answerNotes, ...guest.answerNotes},
  });
}

export async function importGuestWorkspace({account, controller, localFiles, cloudFiles}) {
  const guestSnapshot = localStorage.getItem(STORE);
  const guest = readDemo();
  if (!guestCount(guest)) return true;
  const canContinue = () => !controller.engine.disposed;
  // The guest workspace can still be edited from another tab.
  function guestUnchanged() {
    return localStorage.getItem(STORE) === guestSnapshot;
  }
  const importedFiles = [];
  for (const {id} of guest.companies) {
    for (const file of await localFiles.list(id)) {
      if (!canContinue() || !guestUnchanged()) return false;
      await cloudFiles.importLocal(id, file);
      importedFiles.push({companyId: id, name: file.name});
    }
  }
  if (!canContinue() || !guestUnchanged()) return false;
  controller.edit(mergeGuestWorkspace(account(), guest));
  await controller.engine.flush();
  if (!canContinue() || !guestUnchanged()) return false;
  await localFiles.removeImported(importedFiles);
  if (!canContinue() || !guestUnchanged()) return false;
  localStorage.removeItem(STORE);
  return true;
}

export function removeLocalBackup(userId) {
  if (userId) localStorage.removeItem(backupKey(userId));
}

// Stage reversible storage changes before deleting attachments.
export async function removeWorkspaceData({next, all, userId, clearAttachments}) {
  const key = userId ? backupKey(userId) : STORE;
  const changesStorage = !userId || all;
  const previous = changesStorage ? localStorage.getItem(key) : null;
  if (!userId) localStorage.setItem(STORE, JSON.stringify(next));
  else if (all) removeLocalBackup(userId);
  try {
    await clearAttachments();
  } catch (error) {
    if (changesStorage) {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    }
    throw error;
  }
}
