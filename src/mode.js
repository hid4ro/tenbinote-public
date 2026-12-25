function detectDemo() {
  const requested = new URLSearchParams(globalThis.location?.search).get('mode') === 'demo';
  try {
    if (requested) sessionStorage.setItem('app-mode', 'demo');
    return requested || sessionStorage.getItem('app-mode') === 'demo';
  } catch {
    return requested;
  }
}

export const isDemo = detectDemo();
export const storageKey = key => (isDemo ? 'demo:' : '') + key;
export const appUrl = new URL('./', globalThis.location?.href ?? 'http://localhost/').href;
