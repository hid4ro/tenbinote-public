import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {transformSync} from 'esbuild';
import React from 'react';

export default React;

// Run the component functions and their event handlers without a browser.
let hooks;
export function useState(initial) {
  const slot = hooks.next();
  if (!('value' in slot)) slot.value = typeof initial === 'function' ? initial() : initial;
  return [slot.value, value => { slot.value = value; }];
}
export function useRef(initial) {
  const slot = hooks.next();
  if (!('current' in slot)) slot.current = initial;
  return slot;
}
export function useMemo(create) { return create(); }
export function useEffect(run, deps) {
  const slot = hooks.next();
  if (hooks.skipEffects || (deps && slot.deps && deps.every((value, index) => Object.is(value, slot.deps[index])))) return;
  slot.deps = deps;
  hooks.effects.push(() => {
    slot.cleanup?.();
    slot.cleanup = run();
  });
}
export const useLayoutEffect = useEffect;

function renderer({skipEffects = false} = {}) {
  let slots = [];
  return {
    render(component, props) {
      let index = 0;
      hooks = {skipEffects, next: () => slots[index++] ??= {}, effects: []};
      const tree = component(props);
      for (const effect of hooks.effects) effect();
      return tree;
    },
    unmount() {
      for (const slot of slots) slot.cleanup?.();
      slots = [];
    },
  };
}

function* elements(tree) {
  if (Array.isArray(tree)) {
    for (const child of tree) yield* elements(child);
  } else if (React.isValidElement(tree)) {
    yield tree;
    yield* elements(tree.props.children);
  }
}

function storage() {
  const entries = new Map();
  return {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: key => entries.delete(key),
  };
}

let authChange;
export const createClient = () => ({auth: {
  onAuthStateChange(callback) {
    authChange = callback;
    return {data: {subscription: {unsubscribe() {}}}};
  },
}});

test('posting drafts follow auth and an A → B → A switch invalidates a pending review', async t => {
  globalThis.location = new URL('https://tenbinote.example.invalid/#companies');
  globalThis.localStorage = storage();
  globalThis.sessionStorage = storage();
  globalThis.matchMedia = () => ({matches: false});
  Object.defineProperty(navigator, 'onLine', {configurable: true, value: true});
  const loader = registerHooks({
    resolve(specifier, context, next) {
      if ((specifier === 'react' && /\/(?:Demo(?:Companies)?\.jsx|backNav\.js)$/.test(context.parentURL)) ||
          specifier === '@supabase/supabase-js') {
        return {url: import.meta.url, shortCircuit: true};
      }
      if (specifier.endsWith('?url')) return {url: 'data:text/javascript,export default ""', shortCircuit: true};
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!/\/(?:[^/]+\.jsx|cloud\.js)$/.test(url)) return next(url, context);
      const source = readFileSync(new URL(url), 'utf8');
      const {code} = transformSync(source, {loader: url.endsWith('.jsx') ? 'jsx' : 'js', define: {
        'import.meta.env': JSON.stringify({VITE_SUPABASE_URL: 'https://supabase.example.invalid', VITE_SUPABASE_ANON_KEY: 'mock'}),
      }});
      return {format: 'module', source: code, shortCircuit: true};
    },
  });
  t.after(() => loader.deregister());

  let reply;
  const fetch = t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.equal(url, '/api/organize');
    assert.equal(JSON.parse(options.body).input.posting, 'Posting A');
    return new Promise(resolve => { reply = resolve; });
  });

  const {default: Demo} = await import('../src/Demo.jsx');
  const {default: Companies} = await import('../src/DemoCompanies.jsx');
  const {accountKey} = await import('../src/accountWorkspace.js');
  const {emptyWorkspace} = await import('../src/demoData.js');
  const {saveConsent, workersConsent} = await import('../src/jobAi.js');
  for (const id of ['A', 'B']) {
    localStorage.setItem(accountKey(id), JSON.stringify({work: emptyWorkspace()}));
  }

  const demo = renderer();
  // The cached workspace allows rendering the panel without starting sync or DOM effects.
  const workspace = renderer({skipEffects: true});
  const companies = renderer();
  const stepper = renderer();
  let workspaceKey;
  let stepperKey;
  function render() {
    const app = demo.render(Demo);
    if (app.key !== workspaceKey) {
      workspace.unmount();
      companies.unmount();
      stepper.unmount();
      workspaceKey = app.key;
    }
    const panel = [...elements(workspace.render(app.type, app.props))].find(element => element.type === Companies);
    const job = [...elements(companies.render(panel.type, panel.props))]
      .find(element => typeof element.type === 'function' && element.props.getAiAccount);
    if (job.key !== stepperKey) {
      stepper.unmount();
      stepperKey = job.key;
    }
    return [...elements(stepper.render(job.type, job.props))];
  }
  const posting = () => render().find(element => element.type === 'textarea')?.props;
  const switchTo = id => authChange('SIGNED_IN', id ? {user: {id}} : null);
  const legacyKey = 'tenbinote:posting-draft';

  sessionStorage.setItem(legacyKey, 'Private legacy posting');
  demo.render(Demo);
  assert.equal(sessionStorage.getItem(legacyKey), null);
  for (const [id, value] of [['A', 'Posting A'], ['B', 'Posting B'], [null, 'Guest posting']]) {
    switchTo(id);
    assert.equal(posting().value, '');
    posting().onChange({target: {value}});
    assert.equal(posting().value, value);
  }
  for (const [id, value] of [['A', 'Posting A'], ['B', 'Posting B'], [null, 'Guest posting']]) {
    switchTo(id);
    assert.equal(posting().value, value);
  }
  // Anonymous Supabase users share the guest Workspace key but have distinct drafts.
  authChange('SIGNED_IN', {user: {id: 'anonymous', is_anonymous: true}});
  assert.equal(posting().value, '');
  switchTo(null);
  assert.equal(posting().value, 'Guest posting');

  switchTo('A');
  saveConsent('A', workersConsent);
  const aiButton = () => render().find(element => element.type === 'button' && element.props.children === 'AIで整理');
  aiButton().props.onClick();
  assert.equal(fetch.mock.callCount(), 1);
  const respond = () => reply(Response.json({mode: 'ai', json: {name: 'Returned company'}}));
  // Both events can arrive before React renders either update.
  switchTo('B');
  switchTo('A');
  respond();
  await new Promise(setImmediate);
  assert.equal(posting().value, 'Posting A');
  assert.equal(aiButton().props.disabled, false);

  // A fresh request under an unchanged account still reaches review.
  aiButton().props.onClick();
  assert.equal(fetch.mock.callCount(), 2);
  respond();
  await new Promise(setImmediate);
  assert.ok(render().some(element => element.type === 'textarea' && element.props.value === 'Returned company'));
});
