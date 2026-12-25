import {useEffect, useRef, useState} from 'react';
import {isDemo} from './mode.js';

// The phone's back button moves between the app's own screens. Every screen change adds a history
// entry whose state holds what is open; going back shows the entry below. The address stays as it
// is unless the caller passes one (the tab hash). The demo runs inside another page's frame and
// must leave that page's history alone, so nothing here runs there.

const MARK = 'tenbinNav';
const TRIP = 'tenbin-login-trip';

/** @param {any} win */
export function createBackNav(win) {
  const {history} = win;
  const listeners = new Set();
  // Layers closed on screen while a newer entry was on top, with the depth they were closed at.
  const dismissed = new Map();
  const queue = [];
  let waiting = false;
  let newest = false;
  /** @type {{by?: string, n: number, nav: Record<string, any>}} */
  let entry = {n: 0, nav: {}};

  function write(method, next, url) {
    try {
      history[method]({[MARK]: next}, '', url);
      entry = next;
      if (method === 'pushState') newest = true;
    } catch {
      // The browser refused the call (Safari limits how often history may change): keep the screen.
      entry = {...entry, nav: next.nav};
    }
  }

  const saved = history.state?.[MARK];
  if (saved?.nav) entry = saved;
  else write('replaceState', entry);

  /**
   * @param {string} key
   * @param {unknown} value undefined closes the key
   * @param {'layer' | 'screen' | 'replace' | 'drop' | 'adopt'} [mode] A layer adds an entry when it
   *   opens and goes back when it closes; a screen adds one on every change; replace rewrites the
   *   current entry; drop is a layer leaving the page; adopt marks an entry the browser made itself.
   * @param {string} [url]
   */
  function set(key, value, mode = 'layer', url) {
    if (waiting) return void queue.push(() => set(key, value, mode, url));
    const open = value !== undefined;
    const was = key in entry.nav;
    if (mode === 'adopt' ? history.state?.[MARK] : open ? entry.nav[key] === value : !was) return;
    const nav = {...entry.nav};
    if (open) nav[key] = value;
    else delete nav[key];
    if (mode === 'adopt') {
      write('replaceState', {by: key, n: entry.n + 1, nav});
      newest = true;
    } else if (mode === 'screen' || (mode === 'layer' && open && !was)) {
      write('pushState', {by: key, n: entry.n + 1, nav}, url);
    } else if (!open && entry.by === key && (mode === 'layer' || mode === 'drop')) {
      // This entry was added for the layer: leave it, so no empty step stays behind.
      waiting = true;
      history.back();
    } else {
      if (!open && mode === 'layer' && entry.n) dismissed.set(key, entry.n);
      write('replaceState', {...entry, nav}, url);
    }
  }

  function arrive(event) {
    const next = event.state?.[MARK];
    // No state: a hash link or a typed address. The caller adopts it from hashchange.
    if (!next?.nav) return;
    newest = false;
    const nav = {...next.nav};
    for (const [key, depth] of dismissed) {
      if (next.n >= depth) continue;
      if (!(key in nav)) {
        dismissed.delete(key);
      } else if (next.by === key) {
        // This entry only ever showed a layer that has been closed since: step over it.
        entry = next;
        waiting = true;
        history.back();
        return;
      } else {
        delete nav[key];
      }
    }
    entry = next;
    if (Object.keys(nav).length !== Object.keys(next.nav).length) write('replaceState', {...next, nav});
    waiting = false;
    for (const run of queue.splice(0)) run();
    if (!waiting) for (const listener of [...listeners]) listener();
  }
  win.addEventListener('popstate', arrive);

  return {
    set,
    get: key => entry.nav[key],
    by: () => entry.by,
    /** True while the current entry is known to be the last one in the tab's history. */
    newest: () => newest,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const backNav = !isDemo && typeof window !== 'undefined' ? createBackNav(window) : null;

/**
 * useState for something the back button should undo. `base` is the value when nothing is open.
 * @template T
 * @param {string} key
 * @param {T} base
 * @param {{screen?: boolean, keep?: boolean, initial?: T | (() => T), url?: (value: T) => string}} [options]
 *   screen: every change is a step back (tabs, views); otherwise only opening is.
 *   keep: the value outlives the component. initial: first value when the entry has none.
 * @returns {[T, (update: T | ((current: T) => T), how?: 'replace' | 'adopt') => void]}
 */
export function useBackState(key, base, {screen = false, keep = false, initial, url} = {}) {
  const first = useRef(/** @type {T} */ (undefined));
  const [value, setValue] = useState(() => {
    first.current = (typeof initial === 'function' ? /** @type {() => T} */ (initial)() : initial) ?? base;
    return backNav?.get(key) ?? first.current;
  });
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => {
    if (!backNav) return;
    const stored = backNav.get(key);
    if (stored === undefined && first.current !== base) backNav.set(key, first.current, 'replace');
    setValue(stored ?? first.current);
    const stop = backNav.subscribe(() => setValue(backNav.get(key) ?? base));
    return () => {
      stop();
      if (!keep) backNav.set(key, undefined, screen ? 'replace' : 'drop');
    };
  }, [key]);
  const set = (update, how) => {
    const next = typeof update === 'function' ? update(latest.current) : update;
    latest.current = next;
    setValue(next);
    backNav?.set(key, next === base ? undefined : next, how ?? (screen ? 'screen' : 'layer'), url?.(next));
  };
  return [value, set];
}

/**
 * Lets the back button close a layer whose content cannot be kept in history (a file, a half-typed form).
 * @param {string} key
 * @param {boolean} open
 * @param {() => void} close
 */
export function useBackLayer(key, open, close) {
  const live = useRef({open, close});
  live.current = {open, close};
  useEffect(() => {
    backNav?.set(key, open || undefined);
  }, [key, open]);
  useEffect(() => {
    if (!backNav) return;
    const stop = backNav.subscribe(() => {
      if (!backNav.get(key)) {
        if (live.current.open) live.current.close();
      } else if (!live.current.open) {
        backNav.set(key, undefined);
      }
    });
    return () => {
      stop();
      backNav.set(key, undefined, 'drop');
    };
  }, [key]);
}

// A login leaves the app for the provider's pages and comes back as a new entry, so going back
// would show those pages. The trip is undone on return: the app goes back to the entry it left
// from, which then reloads signed in.

const returned = /[?&](code|error)=/.test(globalThis.location?.search ?? '');
let leaving = false;

function trip(win, value) {
  try {
    if (value === undefined) return win.sessionStorage.getItem(TRIP);
    if (value) win.sessionStorage.setItem(TRIP, value);
    else win.sessionStorage.removeItem(TRIP);
  } catch { /* storage unavailable: history stays as the browser left it */ }
  return null;
}

/** Call just before leaving for the login provider. */
export function beginLoginTrip(nav = backNav, win = globalThis.window) {
  // Entries ahead of this one would make the count on return wrong.
  if (!nav?.newest()) return;
  // Come back to the screen under the login choices, not to the choices themselves.
  trip(win, String(win.history.length - (nav.by() === 'login' ? 1 : 0)));
  // A page kept in memory would still show the login as in progress.
  win.addEventListener('pageshow', event => { if (event.persisted) win.location.reload(); });
}

/**
 * Call once the session from the provider is stored.
 * @returns {boolean} true when the app is going back to where the login started
 */
export function endLoginTrip(nav = backNav, win = globalThis.window, back = returned) {
  if (leaving) return true;
  const target = Number(trip(win));
  if (!nav || !back || !target) return false;
  const steps = target - win.history.length;
  // Browsers stop counting at 50 entries; past that the distance is unknown.
  if (steps >= 0 || win.history.length >= 50) {
    trip(win, '');
    return false;
  }
  trip(win, 'done');
  leaving = true;
  win.history.go(steps);
  return true;
}

/** Run on load: finishes a trip that came back, forgets one that was abandoned. */
export function settleLoginTrip(win = globalThis.window, back = returned) {
  const state = trip(win);
  if (!state || (back && state !== 'done')) return;
  trip(win, '');
  if (state !== 'done') return;
  // The provider's pages are still ahead of this entry: a new entry drops them.
  win.history.pushState(win.history.state, '');
  win.history.back();
}

if (backNav) settleLoginTrip();
