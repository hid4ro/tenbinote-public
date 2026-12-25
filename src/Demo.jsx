import React, {useEffect, useMemo, useRef, useState} from 'react';
import {readDemo, STORE, emptyWorkspace, prepareWorkspace} from './demoData.js';
import Comparison from './DemoCompare.jsx';
import {Pipeline} from './DemoWork.jsx';

import {resolveTheme} from './core.js';
import {Today, Settings} from './DemoDashboard.jsx';
import Companies, {retireSharedPostingDraft} from './DemoCompanies.jsx';
import Interview from './DemoInterview.jsx';
import {observeAuthSession, supabase} from './cloud.js';
import {accountKey, backupKey, createAccountSync, guestCount, importGuestWorkspace, logoutAccount, readStored, removeLocalBackup, removeWorkspaceData} from './accountWorkspace.js';
import {createAttachmentStore} from './attachments.js';
import {localAttachments} from './localAttachments.js';
import {isDemo, storageKey} from './mode.js';
import {pointManifest, rememberTheme} from './pwa.js';
import {retireSharedConsent} from './jobAi.js';
import Account from './Account.jsx';
import Tutorial from './TenbinTutorial.jsx';
import {endLoginTrip, useBackState} from './backNav.js';

const tutorialKey = storageKey('tenbin-tutorial-completed');
const guestDismissalKey = userId => accountKey(userId) + ':guest-import-dismissed';

function guestImportDismissed(userId) {
  try { return sessionStorage.getItem(guestDismissalKey(userId)) === 'true'; }
  catch { return false; }
}
const tabs = [
  ['today', '今日', 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-8 9 2 2 5-5'],
  ['companies', '候補', 'M4 4h16v16H4zM8 8h8m-8 4h8m-8 4h5'],
  ['compare', '比較', 'M3 18V9m6 9V4m6 14v-6m6 6V6'],
  ['pipeline', '選考', 'M4 4h16v16H4zM9 4v16m6-16v16'],
  ['interview', '面接', 'M4 5h16v11H9l-5 4zM8 9h8m-8 3h5'],
  ['settings', '設定', 'M4 6h16M4 12h16M4 18h16M8 3v6m8 0v6m-7 0v6'],
];

const currentTab = () => Math.max(0, tabs.findIndex(([key]) => location.hash === '#' + key));

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = event => setReduced(event.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  return reduced;
}

export function Glyph({path, size = 20}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
}

// demo.css の --paper（ヘッダーと下のタブの地の色）と同じ値。
const BAR_COLORS = {light: '#ffffff', dark: '#131d30'};

export default function Demo() {
  const [session, setSession] = useState(() => supabase ? undefined : null);
  const currentAiAccount = useRef(session);
  const aiAccountGeneration = useRef(0);
  const getAiAccount = () => currentAiAccount.current;
  const getAiAccountGeneration = () => aiAccountGeneration.current;
  useEffect(() => {
    if (isDemo) return;
    retireSharedConsent();
    retireSharedPostingDraft();
  }, []);
  useEffect(() => {
    let accountId;
    return observeAuthSession(session => {
      const nextAiAccount = session?.user?.id ?? null;
      // Auth events can arrive between renders, including a switch back to the same account.
      if (currentAiAccount.current !== nextAiAccount) {
        currentAiAccount.current = nextAiAccount;
        aiAccountGeneration.current += 1;
      }
      const user = session?.user && !session.user.is_anonymous ? session.user : null;
      if (accountId && accountId !== user?.id) {
        try { sessionStorage.removeItem(guestDismissalKey(accountId)); } catch {}
      }
      accountId = user?.id;
      if (endLoginTrip()) {
        // Going back to the screen the login started from; it reloads signed in.
        setTimeout(() => setSession(session), 2000);
        return;
      }
      setSession(session);
    });
  }, []);

  if (session === undefined) return null;
  const user = session?.user && !session.user.is_anonymous ? session.user : null;
  return <Workspace key={user ? accountKey(user.id) : STORE} user={user}
    aiAccount={session?.user?.id ?? null} getAiAccount={getAiAccount} getAiAccountGeneration={getAiAccountGeneration} />;
}

function Workspace({user, aiAccount, getAiAccount, getAiAccountGeneration}) {
  const [cache] = useState(() => user ? readStored(accountKey(user.id)) : null);
  const [work, setWork] = useState(() => user
    ? (cache?.work ? prepareWorkspace(cache.work) : emptyWorkspace())
    : readDemo());
  const [tabKey, setTabKey] = useBackState('tab', tabs[0][0], {screen: true, keep: true,
    initial: () => tabs[currentTab()][0], url: key => '#' + key});
  const tab = Math.max(0, tabs.findIndex(([key]) => key === tabKey));
  const setTab = (index, how) => setTabKey(tabs[index][0], how);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [cloudStatus, setCloudStatus] = useState('');
  const [cloudError, setCloudError] = useState('');
  const [backup, setBackup] = useState(() => user ? readStored(backupKey(user.id)) : null);
  const [addingEvent, setAddingEvent] = useBackState('event-add', false);
  const [tour, setTour] = useBackState('tour', false, {initial: () => !isDemo && !readStored(tutorialKey)});
  const tutorialOrigin = useRef('today');
  const [aiSettingsOpen, setAiSettingsOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const sync = useRef(null);
  const latestWork = useRef(work);
  const [ready, setReady] = useState(!user || Boolean(cache));
  const [operation, setOperation] = useState(false);
  const busy = useRef(false);
  const [guest, setGuest] = useState(() => user && !guestImportDismissed(user.id) ? readDemo() : null);
  const [importError, setImportError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const cloudAttachments = useMemo(() => user ? createAttachmentStore(supabase, user.id) : null, [user?.id]);

  useEffect(() => {
    const observe = () => setOnline(navigator.onLine);
    window.addEventListener('online', observe);
    window.addEventListener('offline', observe);
    return () => {
      window.removeEventListener('online', observe);
      window.removeEventListener('offline', observe);
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    const saved = reload ? null : readStored(accountKey(user.id));
    let loaded = Boolean(saved);
    let loading = false;
    const controller = createAccountSync({
      userId: user.id, client: supabase, cache: saved,
      onRemote: next => {
        latestWork.current = next;
        setWork(next);
      },
      onStatus: (status, error, failed) => {
        setCloudStatus(status);
        setCloudError(error);
        setStorageError(failed);
      },
    });
    const {engine} = controller;
    if (loaded && !engine.dirty) setCloudStatus('保存済み');

    async function connect() {
      if (!navigator.onLine || engine.disposed || loading || busy.current) return;
      loading = true;
      try {
        if (!loaded) {
          setCloudStatus('クラウドから読み込み中…');
          await engine.load();
          if (engine.disposed) return;
          loaded = true;
          setReady(true);
        } else if (engine.dirty) {
          await engine.flush();
        } else {
          await engine.refresh();
        }
      } catch {
        if (!engine.disposed && !loaded) setCloudError('クラウドから読み込めませんでした。同期を押して再試行してください。');
      } finally {
        loading = false;
      }
    }
    sync.current = {...controller, connect};
    void connect();
    window.addEventListener('online', connect);
    window.addEventListener('focus', connect);
    const poll = setInterval(connect, 45000);
    return () => {
      engine.dispose();
      sync.current = null;
      window.removeEventListener('online', connect);
      window.removeEventListener('focus', connect);
      clearInterval(poll);
    };
  }, [user?.id, reload]);

  function clearLocalBackup() {
    removeLocalBackup(user?.id);
    setBackup(null);
  }

  async function deleteAttachments(companyIds) {
    return (cloudAttachments ?? localAttachments).clear(companyIds);
  }

  async function deleteWorkspace(prepare, companyIds) {
    if (busy.current || !ready || (user && !sync.current)) throw new Error('Workspace unavailable');
    busy.current = true;
    setOperation(true);
    try {
      const next = prepare(latestWork.current);
      await removeWorkspaceData({next, all: companyIds === null, userId: user?.id,
        clearAttachments: () => deleteAttachments(companyIds)});
      if (companyIds === null) setBackup(null);
      latestWork.current = next;
      setWork(next);
      sync.current?.edit(next);
    } finally {
      busy.current = false;
      setOperation(false);
    }
  }

  async function logout() {
    const controller = sync.current;
    if (busy.current || !controller) return;
    busy.current = true;
    setOperation(true);
    try {
      await logoutAccount(user.id, controller.engine, supabase);
    } finally {
      busy.current = false;
      setOperation(false);
    }
  }

  async function importGuest() {
    const controller = sync.current;
    if (!guest || !controller || !ready || busy.current || controller.engine.conflict) return;
    busy.current = true;
    setOperation(true);
    setImportError('');
    try {
      const imported = await importGuestWorkspace({
        account: () => latestWork.current, controller: {
          ...controller,
          edit(next) {
            latestWork.current = next;
            setWork(next);
            controller.edit(next);
          },
        },
        localFiles: localAttachments, cloudFiles: cloudAttachments,
      });
      setGuest(imported ? null : readDemo());
      if (imported) setCompanyId(null);
    } catch {
      setImportError('端末のデータを取り込めませんでした。同期の状態を確認して、もう一度お試しください。');
    } finally {
      busy.current = false;
      setOperation(false);
    }
  }

  function dismissGuestImport() {
    try { sessionStorage.setItem(guestDismissalKey(user.id), 'true'); } catch {}
    setGuest(null);
  }

  function retrySync() {
    const controller = sync.current;
    if (busy.current) return;
    if (controller?.engine.conflict) {
      if (confirm('クラウドから読み込み直しますか？ この端末の変更は同期前のデータに退避されます。')) {
        try {
          localStorage.setItem(backupKey(user.id), JSON.stringify(latestWork.current));
          setBackup(latestWork.current);
          localStorage.removeItem(accountKey(user.id));
          setReady(false);
          setReload(value => value + 1);
        } catch {
          setStorageError(true);
        }
      }
    } else {
      void controller?.connect();
    }
  }

  function closeTutorial(completed = false) {
    try { localStorage.setItem(tutorialKey, 'true'); } catch {}
    setTour(false);
    const target = completed ? 'today' : tutorialOrigin.current;
    // Returning to where the guide started is not a new step back.
    selectTab(tabs.findIndex(([key]) => key === target), target === tutorialOrigin.current ? 'replace' : undefined);
  }

  const buttons = useRef([]);
  const reduced = useReducedMotion();
  const [id] = tabs[tab];
  const [companyId, setCompanyId] = useBackState('company', null);

  const [prefersDark, setPrefersDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  const theme = resolveTheme(work.settings.theme, prefersDark);
  const previousTheme = useRef(theme);

  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const change = event => setPrefersDark(event.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const apply = () => {
      document.documentElement.dataset.demoTheme = theme;
      // 端末の上の帯（ステータスバー）を、アプリで選んだテーマのヘッダーの色に合わせる。
      for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', BAR_COLORS[theme] || BAR_COLORS.light);
      // データを読み終える前のテーマは仮のものなので、manifest の向き先と記録は読み終えてから変える。
      if (ready) {
        pointManifest(theme === 'dark' ? 'dark' : 'light');
        rememberTheme(theme === 'dark' ? 'dark' : 'light');
      }
    };
    if (previousTheme.current !== theme && !reduced && document.startViewTransition) {
      document.startViewTransition(apply);
    } else {
      apply();
      if (previousTheme.current !== theme && !reduced) {
        document.body.animate([{opacity: .55}, {opacity: 1}], 220);
      }
    }
    previousTheme.current = theme;
  }, [theme, reduced, ready]);
  useEffect(() => {
    const sync = () => {
      const index = currentTab();
      setTab(index, 'adopt');
      if (location.hash !== '#' + tabs[index][0]) history.replaceState(history.state, '', '#' + tabs[index][0]);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  useEffect(() => {
    const button = buttons.current[tab];
    if (!button) return;
    const row = button.parentElement;
    const bounds = row.getBoundingClientRect();
    const item = button.getBoundingClientRect();
    if (item.right > bounds.right) row.scrollLeft += item.right - bounds.right + 8;
    if (item.left < bounds.left) row.scrollLeft -= bounds.left - item.left + 8;
  }, [tab]);

  function selectTab(index, how) {
    setTab(index, how);
    // The app adds its history entries in backNav; the demo keeps plain hash tabs.
    if (isDemo && location.hash !== '#' + tabs[index][0]) location.hash = tabs[index][0];
  }
  function openCompany(company) {
    selectTab(1);
    setCompanyId(company, 'replace');
  }

  function updateWork(update) {
    if (!ready || busy.current || (user && !sync.current)) return;
    const next = typeof update === 'function' ? update(latestWork.current) : update;
    latestWork.current = next;
    setWork(next);
    if (user) sync.current?.edit(next);
  }

  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(STORE, JSON.stringify(work));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [work, user]);

  useEffect(() => {
    const engine = sync.current?.engine;
    if (!engine?.dirty || engine.conflict) return;
    const timer = setTimeout(() => {
      if (navigator.onLine && !engine.disposed && !busy.current) void engine.flush().catch(() => {});
    }, 500);
    return () => clearTimeout(timer);
  }, [work, reload]);

  function moveTab(event, index) {
    const directions = {ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1};
    const target = directions[event.key];
    if (!Number.isInteger(target)) return;
    event.preventDefault();
    selectTab(target);
    buttons.current[target].focus();
  }

  const count = guest ? guestCount(guest) : 0;

  return <>
    <header className="app-header">
      <div className="shell header-content">
        <div className="brand"><span className="brand-mark"><Glyph path="M9 3h6m-5 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8m-5 3h.01" size={23} /></span>Tenbinote</div>
        <nav role="tablist" aria-label="Tenbinote" className="tabs">
          {tabs.map(([key, label, path], index) => <button key={key} type="button" role="tab"
            id={'tab-' + key} aria-controls={'panel-' + key} aria-selected={tab === index}
            tabIndex={tab === index ? 0 : -1} ref={node => { buttons.current[index] = node; }}
            onKeyDown={event => moveTab(event, index)} onClick={() => selectTab(index)}>
            <Glyph path={path} size={17} />{label}
          </button>)}
        </nav>
      </div>
    </header>
    <main className="shell">
      <p className="save-status" role="status">{storageError ? '変更を端末に保存できませんでした。' :
        user && !online ? (ready ? '端末に保存済み・同期はオフラインでは使えません' : 'オンラインになるとデータを読み込めます。') :
        user && cloudError ? cloudError : user && cloudStatus ? cloudStatus : '端末に保存済み'}
        {user && cloudError && online && <button className="action compact secondary" onClick={retrySync}>
          {sync.current?.engine.conflict ? 'クラウド再読込' : '同期を再試行'}
        </button>}
      </p>
      {count > 0 && <aside className="panel demo-section guest-import" aria-label="端末に保存したデータ">
        <p>この端末に保存したデータ{guest.companies.length + guest.events.length > 0 &&
          `（会社${guest.companies.length}件・予定${guest.events.length}件）`}があります</p>
        <div className="button-row">
          <button className="action compact" onClick={importGuest}
            disabled={!online || !ready || operation || Boolean(sync.current?.engine.conflict)}>このアカウントに入れる</button>
          <button className="action compact secondary" disabled={operation} onClick={dismissGuestImport}>そのままにする</button>
        </div>
        {importError && <p role="alert">{importError}</p>}
      </aside>}
      {tabs.map(([key], index) => <div key={key} id={'panel-' + key} hidden={index !== tab}
        role="tabpanel" aria-labelledby={'tab-' + key} tabIndex={0}>
        {id === key && ready && <div inert={operation}>{React.createElement({
          today: Today, companies: Companies, compare: Comparison, pipeline: Pipeline, interview: Interview, settings: Settings,
        }[key], {work, update: updateWork, reduced, companyId, setCompanyId, openCompany, cloudAttachments, online,
          deleteAttachments, deleteWorkspace, adding: addingEvent, setAdding: setAddingEvent, openTutorial: () => { tutorialOrigin.current = key; setTour(true); },
          aiAccount, getAiAccount, getAiAccountGeneration, aiSettingsOpen, openAiSettings: () => { setAiSettingsOpen(true); selectTab(tabs.length - 1); },
          consumeAiSettings: () => setAiSettingsOpen(false)})}</div>}
        {id === key && key === 'settings' && <Account user={user} online={online} status={cloudStatus} error={cloudError}
          retry={retrySync} logout={logout} backup={backup} clearLocalBackup={clearLocalBackup} />}
        {id === key && key === 'settings' && <p className="muted app-version">版 {__APP_COMMIT__}</p>}
      </div>)}
    </main>
    {tour && ready && !operation && <Tutorial goTo={key => selectTab(tabs.findIndex(([id]) => id === key), 'replace')} onClose={closeTutorial} addingEvent={addingEvent} beginEvent={() => setAddingEvent(true)} eventCount={work.events.length} />}
  </>;
}
