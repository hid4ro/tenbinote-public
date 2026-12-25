import {storageKey} from './mode.js';

let installPrompt;
let installed = false;
const THEME_KEY = storageKey('tenbin-bar-theme');

/** 前回この端末で使っていたテーマ。記録がなければ端末の明暗に合わせる。 */
function startingTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch { /* storage unavailable */ }
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

/** 次に開いたとき、最初から同じ manifest を指せるようにテーマを覚えておく。 */
export function rememberTheme(theme) {
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable */ }
}

/**
 * インストールしたアプリの下の帯（ジェスチャーの帯）は、インストール時に読んだ manifest の色で塗られ、
 * 開いているページからは変えられない。そこで、アプリで選んだテーマに合う manifest を指しておく。
 * @param {'light' | 'dark'} theme
 */
export function pointManifest(theme) {
  const href = new URL(theme === 'dark' ? './manifest-dark.webmanifest' : './manifest.webmanifest', location.href).href;
  let link = /** @type {HTMLLinkElement | null} */ (document.querySelector('link[rel="manifest"]'));
  if (!link) {
    link = document.createElement('link');
    link.rel = 'manifest';
    document.head.append(link);
  }
  if (link.href !== href) link.href = href;
}

export function registerPwa() {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
  });
  window.addEventListener('appinstalled', () => { installed = true; });
  // Chrome は開いた直後の manifest を見てインストール済みアプリを作り直すことがある。
  // ログインやデータの読み込みを待つあいだに別の色の manifest を指さないよう、前回のテーマで始める。
  pointManifest(startingTheme());
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(new URL('./sw.js', location.href)).catch(console.warn);
  }
}

export async function installApp() {
  if (installed || matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)) {
    return 'ホーム画面から開けます。';
  }
  if (installPrompt) {
    const event = installPrompt;
    installPrompt = null;
    await event.prompt();
    return '';
  }
  return 'iPhoneのSafariでは、共有 → ホーム画面に追加を選んでください。';
}
