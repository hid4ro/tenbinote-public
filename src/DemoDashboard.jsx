import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {DEADLINE_LABEL, deadlineSummary, sortByDeadline, parseImportJson, downloadJson, eventDateTime, formatDate, ENDED_STAGE, isPast, makeId, nextEvents, score, sortedCompanies, todayLocal, urgentEvents} from './core.js';
import {emptyWorkspace, prepareWorkspace} from './demoData.js';
import {appUrl, isDemo} from './mode.js';
import {consentText, getConsent, saveConsent, workersConsent, workersDecline} from './jobAi.js';
import {installApp} from './pwa.js';
import {useBackState} from './backNav.js';

const eventKinds = [DEADLINE_LABEL, '面接', '適性検査', '連絡', 'その他・自由入力'];

function EventForm({companies, item, onAdd, onClose}) {
  const [target, setTarget] = useState(item ? companies.find(company => company.id === item.companyId || (!item.companyId && company.name === item.title))?.id || '' : companies[0]?.id || '');
  const [kind, setKind] = useState(item ? eventKinds.find(kind => kind === item.label) || eventKinds.at(-1) : eventKinds[0]);
  return <form className="demo-form" onSubmit={event => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const company = companies.find(item => item.id === target);
    const title = company?.name || String(values.get('title') ?? '').trim();
    const label = String(values.get('label') ?? '').trim() || kind;
    if (!title) return;
    onAdd({...item, id: item?.id || makeId(), companyId: company?.id, title, label, date: values.get('date'), time: values.get('time'), description: values.get('description'), prep: String(values.get('prep')).split(/\r?\n/).map(line => line.trim()).filter(Boolean), done: item?.done ?? false});
  }}>
    <label>会社・対象<select value={target} onChange={event => setTarget(event.target.value)}>
      {companies.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      <option value="">自由入力</option>
    </select></label>
    {!target && <label>対象名<input name="title" required defaultValue={item?.title} /></label>}
    <label>用件<select value={kind} onChange={event => setKind(event.target.value)}>
      {eventKinds.map(item => <option key={item}>{item}</option>)}
    </select></label>
    {kind === eventKinds.at(-1) && <label>用件の名前<input name="label" required defaultValue={item?.label} /></label>}
    <label>日付<input name="date" type="date" required defaultValue={item?.date || todayLocal()} /></label>
    <label>時間（任意）<input name="time" type="time" defaultValue={item?.time} /></label>
    <label className="full">準備（1行に1項目）<textarea name="prep" rows={2} defaultValue={Array.isArray(item?.prep) ? item.prep.join('\n') : ''} /></label>
    <label className="full">メモ<textarea name="description" rows={2} defaultValue={item?.description} /></label>
    <div className="button-row full"><button className="action">{item ? '保存' : '追加'}</button><button type="button" className="action secondary" onClick={onClose}>キャンセル</button></div>
  </form>;
}

function EventRow({item, exiting = false, onCheck, onEdit, onDelete}) {
  return <div className={'event-row today-event' + (item.done ? ' event-done' : '') + (exiting ? ' event-exit' : '')}>
    <label className="today-event-label">
      <input type="checkbox" checked={item.done} disabled={exiting} aria-label={item.title + ' ' + item.label + 'を完了'} onChange={event => onCheck(item.id, event.target.checked)} />
      <span className="event-description"><strong>{item.title}</strong><span className="stage-chip">{item.label}</span>
        {item.description && <span className="event-memo">{item.description}</span>}
        {!!item.prep?.length && Array.isArray(item.prep) && <span className="event-memo">準備：{item.prep.join(' / ')}</span>}</span>
      <time dateTime={item.date ? item.date + (item.time ? 'T' + item.time : '') : undefined}>{formatDate(item.date, item.time)}</time>
      {!item.done && isPast(item) && <span className="stage-chip overdue">期限切れ</span>}
    </label>
    <div className="button-row event-actions"><button className="action compact secondary" disabled={exiting} onClick={() => onEdit(item)}>編集</button>
      <button className="action compact secondary" disabled={exiting} onClick={() => onDelete(item.id)}>削除</button></div>
  </div>;
}

export function Today({work, update, reduced, openCompany, adding, setAdding}) {
  const [editingId, setEditingId] = useBackState('event-edit', null);
  const editing = work.events.find(item => item.id === editingId) || null;
  const setEditing = item => setEditingId(item?.id ?? null);
  const [stageFilter, setStageFilter] = useState('active');
  const [companyOrder, setCompanyOrder] = useState('score');
  const [exiting, setExiting] = useState({});
  const [now, setNow] = useState(Date.now);
  const list = useRef(null);
  const timers = useRef(new Map());
  const previousRows = useRef(new Map());
  const addedEvent = useRef(null);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (!reduced) return;
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    setExiting({});
  }, [reduced]);

  const pending = nextEvents(work.events.map(item => exiting[item.id] ? {...item, done: false} : item));
  const completed = work.events.filter(item => item.done && !exiting[item.id]);
  const urgent = urgentEvents(work.events, new Date(now));
  const ranked = sortedCompanies(work.companies, work.settings.weights);

  useLayoutEffect(() => {
    const positions = new Map();
    for (const node of list.current.children) {
      const id = node.dataset.eventId;
      const top = node.offsetTop;
      const old = previousRows.current.get(id);
      positions.set(id, top);
      if (!reduced && id === addedEvent.current) {
        node.animate([{opacity: 0, transform: 'translateY(-10px)'}, {opacity: 1, transform: 'translateY(0)'}],
          {duration: 280, easing: 'ease-out'});
      } else if (!reduced && old !== undefined && old !== top) {
        node.getAnimations().forEach(animation => animation.cancel());
        node.animate([{transform: `translateY(${old - top}px)`}, {transform: 'translateY(0)'}], {duration: 280, easing: 'ease-out'});
      }
    }
    previousRows.current = positions;
    addedEvent.current = null;
  });

  function check(id, done) {
    if (done && !reduced) {
      setExiting(previous => ({...previous, [id]: true}));
      timers.current.set(id, setTimeout(() => {
        timers.current.delete(id);
        setExiting(previous => {
          const next = {...previous};
          delete next[id];
          return next;
        });
      }, 500));
    }
    update(previous => ({...previous, events: previous.events.map(item => item.id === id ? {...item, done} : item)}));
  }
  function deleteEvent(id) {
    if (!confirm('この予定を削除しますか？')) return;
    update(previous => ({...previous, events: previous.events.filter(item => item.id !== id)}));
    if (editing?.id === id) setEditing(null);
  }
  function editEvent(item) {
    setEditing(item);
    setAdding(false);
    document.getElementById('schedule')?.scrollIntoView({block: 'nearest', behavior: 'instant'});
  }
  function deadlineNote(company) {
    const deadline = deadlineSummary(work.events, company);
    return deadline && <span className={'deadline-note' + (deadline.soon ? ' deadline-soon' : '')}>{deadline.text}</span>;
  }
  function companyRows(companies) {
    return companies.length ? companies.map(company => <button className="dashboard-company" key={company.id} onClick={() => openCompany(company.id)}>
      <span className="dashboard-company-name"><strong>{company.name}</strong>{deadlineNote(company)}</span><span className="stage-chip">{company.stage}{company.stage === ENDED_STAGE && company.endReason ? '・' + company.endReason : ''}</span><span>総合 <b>{score(company, work.settings.weights).toFixed(1)}</b></span>
    </button>) : <p className="muted">該当する候補はありません。</p>;
  }

  return <div className="workspace-stack today-layout">
    <div className="page-title"><h1>今日、何を進めよう？</h1></div>
    {!!urgent.length && <aside className="panel urgent-band" aria-label="48時間以内の予定">
      {urgent.map(item => {
        const timestamp = eventDateTime(item).getTime();
        const minutes = Math.max(0, Math.ceil((timestamp - now) / 60000));
        return <div key={item.id}><strong>{timestamp < now ? '期限切れ' : minutes >= 60 ? `あと${Math.floor(minutes / 60)}時間` : `あと${minutes}分`}</strong><span>{item.title}</span><span>{item.label}</span></div>;
      })}
    </aside>}
    <section className="panel demo-section" id="schedule">
      <div className="panel-heading"><h2>予定・締切</h2><button id="add-event" className="action compact" aria-expanded={adding} onClick={() => {setEditing(null); setAdding(!adding);}}>＋ 予定を追加</button></div>
      {(adding || editing) && <EventForm key={editing?.id || 'new'} item={editing} companies={work.companies} onClose={() => {setAdding(false); setEditing(null);}} onAdd={item => {
        if (!editing) addedEvent.current = item.id;
        update(previous => ({...previous, events: editing ? previous.events.map(old => old.id === item.id ? item : old) : [...previous.events, item]}));
        setEditing(null);
        setAdding(false);
      }} />}
      <div className="today-events" ref={list}>{pending.map(item => <div key={item.id} data-event-id={item.id}>
        <EventRow item={exiting[item.id] ? {...item, done: true} : item} exiting={exiting[item.id]} onCheck={check} onEdit={editEvent} onDelete={deleteEvent} />
      </div>)}</div>
      {!pending.length && <p className="muted">予定はありません。</p>}
      <details><summary>完了した予定（{completed.length}件）</summary>
        {completed.map(item => <EventRow key={item.id} item={item} onCheck={check} onEdit={editEvent} onDelete={deleteEvent} />)}
      </details>
    </section>
    <section className="panel demo-section today-candidates">
      <div className="panel-heading"><h2>候補</h2><div className="heading-filters">
        <label className="heading-filter">表示<select value={stageFilter} onChange={event => setStageFilter(event.target.value)}>
          <option value="active">検討中・選考中</option><option>内定</option><option>{ENDED_STAGE}</option>
        </select></label>
        <label className="heading-filter">並び順<select value={companyOrder} onChange={event => setCompanyOrder(event.target.value)}>
          <option value="score">総合点が高い順</option><option value="deadline">締切が近い順</option>
        </select></label>
      </div></div>
      {companyRows((companyOrder === 'deadline' ? sortByDeadline(ranked, work.events) : ranked).filter(item => stageFilter === 'active'
        ? ![ENDED_STAGE, '内定'].includes(item.stage) : item.stage === stageFilter))}
    </section>
    <section className="panel demo-section today-waiting"><h2>面接・結果待ち</h2>{companyRows(ranked.filter(item => item.stage.includes('結果待ち')))}</section>
  </div>;
}

export function Settings({work, update, openTutorial, deleteWorkspace, aiSettingsOpen, consumeAiSettings, aiAccount, getAiAccount}) {
  const [message, setMessage] = useState('');
  const [showAi, setShowAi] = useBackState('ai-settings', false, {initial: aiSettingsOpen});
  useEffect(() => {
    if (aiSettingsOpen) {
      document.getElementById('ai-settings')?.scrollIntoView({block: 'nearest'});
      consumeAiSettings();
    }
  }, [aiSettingsOpen]);
  const [, refreshConsent] = useState(0);
  const [busy, setBusy] = useState(false);
  const importedCompanies = work.companies.filter(company => company.sample);
  async function removeData(all) {
    if (!confirm(all ? 'すべてのデータを削除しますか？' : '練習用の会社と関連データを削除しますか？')) return;
    if (all && !confirm('本当にすべて削除しますか？ この操作は取り消せません。')) return;
    const ids = importedCompanies.map(company => company.id);
    const names = importedCompanies.map(company => company.name);
    setBusy(true);
    try {
      await deleteWorkspace(previous => all ? emptyWorkspace() : {
        ...previous,
        companies: previous.companies.filter(company => !ids.includes(company.id)),
        events: previous.events.filter(item => !item.sample && !(item.companyId ? ids.includes(item.companyId) : names.includes(item.title))),
        interviewDecks: previous.interviewDecks.filter(deck => !ids.includes(deck.companyId || deck.id)),
        answerNotes: Object.fromEntries(Object.entries(previous.answerNotes).filter(([key]) => !ids.some(id => key.startsWith(id + ':')))),
      }, all ? null : ids);
      setMessage('削除しました。');
    } catch {
      setMessage('データの削除を完了できませんでした。保存状態や接続を確認して再試行してください。');
    } finally {
      setBusy(false);
    }
  }
  const settings = work.settings;
  const set = (key, value) => update(previous => ({...previous, settings: {...previous.settings, [key]: value}}));
  return <>
    <div className="page-title"><h1>設定</h1></div>
    <section className="panel demo-section">
      <div className="demo-form">
        <label>表示テーマ<select value={settings.theme} onChange={event => set('theme', event.target.value)}>
          <option value="system">端末に合わせる</option><option value="light">ライト</option><option value="dark">ダーク</option>
        </select></label>
        {[['currentSalary', '現年収（万円）'], ['acceptSalary', '納得できる年収（万円）']].map(([key, label]) =>
          <label key={key}>{label}<input type="number" min="0" step="any" value={settings[key] || ''} onChange={event => set(key, Math.max(0, Number(event.target.value)))} /></label>)}
        <label className="full">自分用フリーメモ<textarea rows={5} value={settings.memo} onChange={event => set('memo', event.target.value)} /></label>
      </div>
      <div className="button-row">
        <button className="action" onClick={() => downloadJson('tenbin-backup.json', work)}>バックアップ保存</button>
        <label className="action secondary file-pick">JSON読込<input className="sr-only" type="file" accept=".json,application/json" onChange={async event => {
          const file = event.target.files[0];
          event.target.value = '';
          if (!file) return;
          try {
            const next = prepareWorkspace(parseImportJson(await file.text()));
            update(next);
            setMessage('バックアップを読み込みました。');
          } catch (error) {
            setMessage('読み込めません：' + error.message);
          }
        }} /></label>
        <button className="action secondary" onClick={openTutorial}>使い方</button>
        {isDemo ? <button className="action secondary" onClick={() => document.getElementById('demo-reset').click()}>見本データに戻す</button> : <>
          <button id="install-app" className="action secondary" onClick={async () => {
            try { setMessage(await installApp()); }
            catch { setMessage('ホーム画面への追加を開始できませんでした。'); }
          }}>ホーム画面に追加</button>
          {!!importedCompanies.length && <button className="action secondary" disabled={busy} onClick={() => removeData(false)}>練習用の会社をまとめて削除</button>}
          <button className="action secondary" disabled={busy} onClick={() => removeData(true)}>全データ削除</button>
        </>}
      </div>
      {message && <p role="status">{message}</p>}
    </section>
    <section className="panel demo-section">
      <div id="ai-settings" className="panel-heading"><h2>AI設定</h2><button className="action secondary" aria-expanded={showAi}
        onClick={() => setShowAi(!showAi)}>AI設定を開く</button></div>
      {showAi && (isDemo ? <p>AI設定はアプリを開くと使えます。 <a href={appUrl} target="_blank" rel="noopener noreferrer">アプリを開く</a></p> : <>
        <p>{consentText}</p>
        <label className="form-field">求人票をAIに送る<select value={getConsent(aiAccount)} disabled={aiAccount === undefined} onChange={event => {
          if (aiAccount === undefined || aiAccount !== getAiAccount()) return;
          saveConsent(aiAccount, event.target.value);
          refreshConsent(value => value + 1);
        }}>
          <option value="">初回に確認する</option><option value={workersConsent}>同意する</option><option value={workersDecline}>同意しない</option>
        </select></label>
      </>)}
    </section>
  </>;
}
