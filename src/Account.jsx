import React, {useLayoutEffect, useRef, useState} from 'react';
import {displayName, signInWith, supabase} from './cloud.js';
import {appUrl, isDemo} from './mode.js';
import {downloadJson} from './core.js';
import {beginLoginTrip, useBackState} from './backNav.js';

/** @type {Array<['google' | 'github', string]>} */
const providers = [['google', 'Google でログイン'], ['github', 'GitHub でログイン']];

export default function Account({user, online, status, error, retry, logout, backup, clearLocalBackup}) {
  const [message, setMessage] = useState('');
  const [showForm, setShowForm] = useBackState('login', false);
  const [providerInProgress, setProviderInProgress] = useState(/** @type {'google' | 'github' | ''} */ (''));
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const opener = useRef(null);
  const restoreFocus = useRef(false);
  useLayoutEffect(() => {
    if (!showForm && restoreFocus.current) {
      restoreFocus.current = false;
      opener.current?.focus();
    }
  }, [showForm]);

  function checkAvailability(action) {
    setMessage('');
    if (isDemo) {
      setMessage('デモではログインしません。アプリを開くと使えます。');
      return;
    }
    if (!online) setMessage('オフラインでは使えません。');
    else if (supabase) action();
  }

  /** @param {'google' | 'github'} provider */
  async function authenticate(provider) {
    if (providerInProgress) return;
    setProviderInProgress(provider);
    setLoginError('');
    try {
      beginLoginTrip();
      await signInWith(provider);
    } catch {
      setLoginError('ログインを始められませんでした。少し時間をおいてもう一度お試しください。');
      setProviderInProgress('');
    }
  }

  async function signOut() {
    setBusy(true);
    try { await logout(); }
    catch { setMessage('保存またはログアウトに失敗しました。接続を確認してください。'); }
    finally { setBusy(false); }
  }

  return <section className="panel demo-section cloud-panel" aria-labelledby="cloud-heading">
    <h2 id="cloud-heading">データ保存</h2>
    {isDemo && <p>デモ用アカウント</p>}
    {!isDemo && !user && !showForm && <p>データはこの端末に保存されます。ログインすると別の端末と同期できます。</p>}
    {!isDemo && !supabase && <p>同期は準備中です</p>}
    {!isDemo && !online && <p>同期はオフラインでは使えません。</p>}
    <div className="button-row">
      {user ? <>
        <span>{displayName(user)}</span>
        <button className="action secondary" onClick={() => checkAvailability(retry)}>同期</button>
        <button className="action secondary" disabled={busy} onClick={() => checkAvailability(signOut)}>ログアウト</button>
      </> : <>
        {!showForm && <button ref={opener} className="action" disabled={Boolean(providerInProgress)} onClick={() => checkAvailability(() => setShowForm(true))}>ログインして同期</button>}
      </>}
    </div>
    {user && online && <p role="status">{status}</p>}
    {!user && showForm && online && <section className="login-options" aria-labelledby="login-heading">
      <h3 id="login-heading">ログインして同期</h3>
      <p>応募先の情報や予定、面接準備の内容を、ほかの端末と同期できます。</p>
      {providers.map(([provider, label]) => <button key={provider} type="button" className="action secondary login-provider"
        disabled={Boolean(providerInProgress)} onClick={() => void authenticate(provider)}>
        {providerInProgress === provider ? '移動しています…' : label}
      </button>)}
      {loginError && <p role="alert">{loginError}</p>}
      <button type="button" className="login-cancel" disabled={Boolean(providerInProgress)} onClick={() => {
        restoreFocus.current = true;
        setShowForm(false);
        setLoginError('');
      }}>キャンセル</button>
    </section>}
    {message && <p role="status">{message} {isDemo && <a href={appUrl} target="_blank" rel="noopener noreferrer">アプリを開く</a>}</p>}
    {error && <p role="alert">{error}</p>}
    {backup && <div className="button-row">
      <button className="action secondary" onClick={() => downloadJson('tenbin-local-backup.json', backup)}>同期前のデータを保存</button>
      <button className="action secondary" onClick={() => {
        if (confirm('同期前の端末データを削除しますか？')) clearLocalBackup();
      }}>同期前のデータを削除</button>
    </div>}
  </section>;
}
