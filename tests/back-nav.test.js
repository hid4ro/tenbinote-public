import assert from 'node:assert/strict';
import test from 'node:test';
import {backNav, beginLoginTrip, createBackNav, endLoginTrip, settleLoginTrip} from '../src/backNav.js';

// A tab's history: traversals are delivered by settle(), as late as a real browser delivers them.
function browser() {
  const entries = [{state: null, url: '/'}];
  const listeners = [];
  const listened = [];
  const pending = [];
  const stored = new Map();
  let index = 0;
  const win = {
    history: {
      get state() { return entries[index].state; },
      get length() { return entries.length; },
      pushState(state, _title, url) {
        entries.splice(index + 1);
        entries.push({state: structuredClone(state), url: url ?? entries[index].url});
        index += 1;
      },
      replaceState(state, _title, url) {
        entries[index] = {state: structuredClone(state), url: url ?? entries[index].url};
      },
      back() { pending.push(-1); },
      go(steps) { pending.push(steps); },
    },
    addEventListener(type, listener) {
      listened.push(type);
      if (type === 'popstate') listeners.push(listener);
    },
    sessionStorage: {
      getItem: key => stored.get(key) ?? null,
      setItem: (key, value) => stored.set(key, value),
      removeItem: key => stored.delete(key),
    },
  };
  return {
    win, entries, listened,
    get index() { return index; },
    get url() { return entries[index].url; },
    settle() {
      while (pending.length) {
        index = Math.max(0, Math.min(entries.length - 1, index + pending.shift()));
        for (const listener of listeners) listener({state: entries[index].state});
      }
    },
    back() {
      pending.push(-1);
      this.settle();
    },
  };
}

test('outside a browser the shared helper is off', () => {
  assert.equal(backNav, null);
  assert.equal(endLoginTrip(), false);
  beginLoginTrip();
});

test('the first screen is marked without adding an entry, and back restores each screen', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  let notified = 0;
  nav.subscribe(() => { notified += 1; });
  assert.equal(tab.entries.length, 1);
  assert.ok(tab.entries[0].state);

  nav.set('tab', 'companies', 'screen', '#companies');
  nav.set('tab', 'companies', 'screen', '#companies');
  nav.set('company', 'c1');
  nav.set('company', 'c2');
  nav.set('tab', 'compare', 'screen', '#compare');
  assert.equal(tab.entries.length, 4);
  assert.equal(notified, 0);

  tab.back();
  assert.deepEqual([nav.get('tab'), nav.get('company'), tab.url], ['companies', 'c2', '#companies']);
  tab.back();
  assert.deepEqual([nav.get('tab'), nav.get('company')], ['companies', undefined]);
  tab.back();
  assert.deepEqual([nav.get('tab'), tab.index, tab.url], [undefined, 0, '/']);
  assert.equal(notified, 3);
});

test('a reload keeps the screen of the current entry', () => {
  const tab = browser();
  createBackNav(tab.win).set('tab', 'settings', 'screen', '#settings');
  const reloaded = createBackNav(tab.win);
  assert.equal(reloaded.get('tab'), 'settings');
  assert.equal(tab.entries.length, 2);
});

test('closing a layer with its own button leaves its entry instead of keeping an empty step', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  nav.set('event-add', true);
  assert.equal(tab.index, 1);
  nav.set('event-add', undefined);
  tab.settle();
  assert.equal(tab.index, 0);
  assert.equal(nav.get('event-add'), undefined);
});

test('a layer closed under a newer entry is not reopened by going back', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  nav.set('company-add', true);
  nav.set('company', 'c1');
  nav.set('company-edit:c1', true);
  nav.set('company-add', undefined);
  assert.equal(tab.index, 3);
  assert.deepEqual([nav.get('company-add'), nav.get('company')], [undefined, 'c1']);

  tab.back();
  assert.deepEqual([tab.index, nav.get('company-add'), nav.get('company')], [2, undefined, 'c1']);
  // The entry that only showed the add form is stepped over.
  tab.back();
  assert.deepEqual([tab.index, nav.get('company-add'), nav.get('company')], [0, undefined, undefined]);

  // Opened again later, the layer is a normal step.
  nav.set('company-add', true);
  nav.set('tab', 'compare', 'screen');
  tab.back();
  assert.deepEqual([tab.index, nav.get('company-add')], [1, true]);
});

test('changes made while a step back is on its way are applied after it', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  let seen;
  nav.subscribe(() => { seen = nav.get('tab'); });
  nav.set('tab', 'settings', 'screen', '#settings');
  nav.set('tour', true);
  nav.set('tab', 'companies', 'replace', '#companies');
  // Finishing the guide closes it and moves to another tab in the same click.
  nav.set('tour', undefined);
  nav.set('tab', undefined, 'screen', '#today');
  assert.equal(tab.index, 2);
  tab.settle();
  assert.deepEqual(tab.entries.map(entry => entry.url), ['/', '#settings', '#today']);
  assert.deepEqual([tab.index, nav.get('tour'), nav.get('tab'), seen], [2, undefined, undefined, undefined]);
  tab.back();
  assert.equal(nav.get('tab'), 'settings');
});

test('a layer that leaves the page gives up its entry only when that entry is on top', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  nav.set('company', 'c1');
  nav.set('company-edit:c1', true);
  // Folding the card removes the edit form with it.
  nav.set('company', undefined);
  nav.set('company-edit:c1', undefined, 'drop');
  tab.settle();
  assert.deepEqual([tab.index, nav.get('company')], [0, undefined]);

  nav.set('event-edit', 'e1');
  nav.set('tab', 'companies', 'screen');
  nav.set('event-edit', undefined, 'drop');
  assert.equal(tab.index, 2);
  tab.back();
  assert.equal(nav.get('event-edit'), 'e1');
});

test('an entry the browser made for a hash link is adopted as a screen', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  nav.set('tab', 'compare', 'adopt');
  assert.equal(nav.get('tab'), undefined);
  tab.win.history.pushState(null, '', '#settings');
  nav.set('tab', 'settings', 'adopt');
  assert.equal(nav.get('tab'), 'settings');
  tab.back();
  assert.equal(nav.get('tab'), undefined);
});

test('a login round trip returns to the screen it started from and drops the provider pages', () => {
  const tab = browser();
  const {win} = tab;
  const nav = createBackNav(win);
  // Without a trip nothing happens.
  assert.equal(endLoginTrip(nav, win, true), false);
  nav.set('tab', 'settings', 'screen', '#settings');
  nav.set('login', true);
  beginLoginTrip(nav, win);
  assert.ok(tab.listened.includes('pageshow'));
  win.history.pushState(null, '', 'https://provider.example.invalid/login');
  win.history.pushState(null, '', 'https://provider.example.invalid/consent');
  win.history.pushState(null, '', '/?code=sample');
  assert.equal(tab.entries.length, 6);

  // The page that came back waits for the session before it moves.
  settleLoginTrip(win, true);
  assert.equal(tab.index, 5);
  assert.equal(endLoginTrip(nav, win, true), true);
  assert.equal(endLoginTrip(nav, win, true), true);
  tab.settle();
  assert.deepEqual([tab.index, tab.url], [1, '#settings']);

  settleLoginTrip(win, false);
  tab.settle();
  assert.equal(tab.index, 1);
  assert.deepEqual(tab.entries.map(entry => entry.url), ['/', '#settings', '#settings']);
  assert.equal(win.sessionStorage.getItem('tenbin-login-trip'), null);

  // A trip the user gave up on is forgotten on the next load.
  win.sessionStorage.setItem('tenbin-login-trip', '2');
  settleLoginTrip(win, false);
  assert.equal(win.sessionStorage.getItem('tenbin-login-trip'), null);
  assert.equal(tab.entries.length, 3);
});

test('a login started with entries ahead leaves history alone', () => {
  const tab = browser();
  const nav = createBackNav(tab.win);
  nav.set('login', true);
  nav.set('tab', 'compare', 'screen');
  tab.back();
  beginLoginTrip(nav, tab.win);
  assert.equal(tab.win.sessionStorage.getItem('tenbin-login-trip'), null);
});
