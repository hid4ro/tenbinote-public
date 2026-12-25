import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {linkify} from './linkify.js';
import {companyDeadline, setCompanyDeadline, deadlineSummary, sortByDeadline, withoutCompany, makeId, score, sortedCompanies, ENDED_STAGE, END_REASONS, selectionStagePatch, STAGES, todayLocal} from './core.js';
import {AXES, COLORS} from './demoData.js';
import {Glyph} from './Demo.jsx';
import {cardLabel, LABEL_LIMITS} from './cardLabels.js';
import {fixedAnnualPay} from './pay.js';
import CompanyFiles from './CompanyFiles.jsx';
import {localAttachments} from './localAttachments.js';
import {parseCompany, saveJobRequest} from './JobImport.jsx';
import {useBackLayer, useBackState} from './backNav.js';

const payFields = [['salary', '年収'], ['monthly', '月給'], ['bonus', '賞与'], ['housing', '手当・福利厚生'], ['overtime', '残業'], ['hours', '勤務時間'], ['holiday', '休日'], ['fixed', '固定給与の補足']];
const workFields = [['work', '具体的な業務'], ['training', '研修・育成'], ['three', '経験につながること'], ['issue', '懸念点'], ['risk', 'リスクの補足'], ['verify', '確認したいこと'], ['judgement', '評価・判断'], ['source', '出典'], ['evidence', '根拠']];
const identityFields = [['name', '会社名'], ['role', '職種'], ['track', 'キャリアタグ'], ['media', '応募経路']];
const shortFields = [['roleLabel', 'カード用職種名'], ['trackLabel', 'カード用キャリアタグ'], ['salaryLabel', 'カード用年収タグ'], ['mediaLabel', 'カード用応募経路名']];
export const jobFields = [...identityFields.slice(1), ...payFields, ...workFields, ...shortFields, ['note', '自分用メモ'], ['stage', '選考段階']];

import {isDemo, storageKey} from './mode.js';
import {aiAccountSuffix, consentText, getConsent, organizeLocally, organizePosting, postingAiAction, postingLimit, saveConsent, workersDecline} from './jobAi.js';

const postingDraftBaseKey = storageKey('tenbinote:posting-draft');
const postingDraftKeyForAccount = account => isDemo ? postingDraftBaseKey : postingDraftBaseKey + ':' + aiAccountSuffix(account);

export function retireSharedPostingDraft() {
  if (isDemo) return;
  try { sessionStorage.removeItem(postingDraftBaseKey); } catch { /* storage unavailable */ }
}

const example = {
  format: 'career-company', version: 1,
  company: {
    name: '星屑ポスト製作所', role: '物流システムエンジニア', track: '物流・業務改善', media: 'サンプルの求人掲示板',
    salary: '430〜510万円', monthly: '基本給 34万円', bonus: '年2回', housing: '固定手当 2万円、交通費支給',
    overtime: '月平均15時間', hours: '9:00〜18:00', holiday: '完全週休2日制（土日祝）', work: '小包追跡システムを開発し、倉庫の作業手順を改善する。',
    training: '最初の1か月は先輩とペア作業', three: '現場ヒアリングから運用改善までの経験を積める。',
    issue: '繁忙期に問い合わせ対応が増える可能性がある。', verify: '繁忙期の当番と入社初年度の賞与を確認する。',
    judgement: '物流の業務改善と開発を両方経験できるサンプル求人。', source: 'デモ用のサンプル求人票',
    evidence: '表示されている条件はすべて見本。実在の資料は使用していない。',
    roleLabel: '物流システムエンジニア', trackLabel: '物流・業務改善', salaryLabel: '430〜510万円', mediaLabel: 'サンプルの求人掲示板',
  },
};

export function Star({active, onClick, reduced}) {
  return <button type="button" className="star-button" aria-label="お気に入り" aria-pressed={active} onClick={event => {
    if (!reduced) {
      event.currentTarget.getAnimations().forEach(animation => animation.cancel());
      event.currentTarget.animate([{transform: 'scale(1)'}, {transform: 'scale(1.25)'}, {transform: 'scale(1)'}], 220);
    }
    onClick();
  }}><Glyph path="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9z" /></button>;
}

function ScoreRing({total, reduced}) {
  const ring = useRef(null);
  const [seen, setSeen] = useState(reduced || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen) return;
    if (reduced) {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true);
        observer.disconnect();
      }
    });
    observer.observe(ring.current);
    return () => observer.disconnect();
  }, [seen, reduced]);
  return <span ref={ring} className={'score-ring ' + (seen ? 'in-view' : 'waiting')} style={{'--score': total + '%'}}>
    <span>総合</span><b>{Math.round(total)}<small>/100</small></b>
  </span>;
}

function JobStepper({onAdd, online, openAiSettings, aiAccount, getAiAccount, getAiAccountGeneration}) {
  const [step, setStep] = useState(0);
  const postingDraftKey = postingDraftKeyForAccount(aiAccount);
  // Keep the pasted posting while the user visits another tab; cleared once the company is added.
  const [posting, setPosting] = useState(() => { try { return sessionStorage.getItem(postingDraftKey) ?? ''; } catch { return ''; } });
  useEffect(() => { try { if (posting) sessionStorage.setItem(postingDraftKey, posting); else sessionStorage.removeItem(postingDraftKey); } catch { /* storage unavailable */ } }, [posting, postingDraftKey]);
  const [json, setJson] = useState('');
  const [draft, setDraft] = useState(null);
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef(null);
  const currentStep = useRef(null);
  const reviewMessage = useRef(null);
  const consent = getConsent(aiAccount);
  useLayoutEffect(() => {
    const chip = currentStep.current;
    if (!chip) return;
    const row = chip.closest('ol');
    const left = chip.getBoundingClientRect().left - row.getBoundingClientRect().left;
    if (left < 0) row.scrollLeft += left;
    if (left + chip.offsetWidth > row.clientWidth) row.scrollLeft += left + chip.offsetWidth - row.clientWidth;
    if (step === 2 && reviewMessage.current) {
      reviewMessage.current.focus({preventScroll: true});
      reviewMessage.current.scrollIntoView({block: 'nearest'});
    }
  }, [step]);
  useEffect(() => () => request.current?.abort(), []);
  const reviewFields = [...identityFields, ...payFields, ...workFields, ...shortFields];

  // When AI was not used, say why once and that the fields came from the text itself.
  function localReview(reason = '') {
    const result = organizeLocally(posting, reviewFields);
    setDraft(result);
    setJson(Object.values(result).some(Boolean) ? JSON.stringify({format: 'career-company', version: 1, company: Object.fromEntries(Object.entries(result).filter(([, value]) => value))}, null, 2) : '');
    setMessage(Object.values(result).some(Boolean)
      ? [reason, reason ? '代わりに、' : '', '文章から読み取れた項目を入れました。内容を確かめてください。'].join('')
      : [reason, '文章から読み取れる項目が見つかりませんでした。「会社名：〇〇」のように項目名をつけて書くか、手で入力してください。'].join(''));
    setStep(2);
  }

  function declineConsent() {
    if (aiAccount === undefined || aiAccount !== getAiAccount()) return;
    saveConsent(aiAccount, workersDecline);
    setAsking(false);
    localReview();
  }

  async function aiReview(allow = false) {
    const action = postingAiAction(aiAccount, getAiAccount, allow);
    if (action === 'ask') {
      setAsking(true);
      return;
    }
    if (action !== 'send') return;
    setAsking(false);
    setMessage('');
    if (posting.length > postingLimit) {
      localReview('AIで整理できるのは12,000文字までです。');
      return;
    }
    const generation = getAiAccountGeneration();
    const controller = new AbortController();
    const stale = () => controller.signal.aborted || generation !== getAiAccountGeneration();
    request.current = controller;
    setBusy(true);
    try {
      const company = await organizePosting(posting, aiAccount, getAiAccount, controller.signal);
      if (stale()) return;
      const parsed = parseCompany(JSON.stringify({format: 'career-company', version: 1, company: {...company, name: company.name || '確認して入力'}}));
      parsed.name = company.name || '';
      setDraft(parsed);
      setJson(JSON.stringify({format: 'career-company', version: 1, company}, null, 2));
      setStep(2);
    } catch (error) {
      if (stale()) return;
      localReview(error instanceof TypeError ? 'AIに接続できませんでした。' : error.message);
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const steps = ['求人票の文章', '整理したJSON', '確認して追加'];
  function confirmContent() {
    try {
      setDraft(parseCompany(json));
      setStep(2);
      setMessage('');
    } catch (error) {
      setMessage('読み込めません：' + error.message);
    }
  }
  return <section className="panel demo-section">
    <h2>求人票から追加</h2>
    <p className="muted">求人票の文章から項目を整理し、確認して候補に追加できます。</p>
    <ol className="job-steps">{steps.map((label, index) => <li key={label}>
      <button type="button" className="switch-chip" ref={step === index ? currentStep : null} aria-current={step === index ? 'step' : undefined}
        disabled={busy || (index === 2 && !draft)} onClick={() => { if (step !== index) setMessage(''); setStep(index); }}><b>{index + 1}</b> {label}</button>
    </li>)}</ol>
    {message && <p ref={reviewMessage} tabIndex={-1} role="status">{message}</p>}
    {step === 0 && <>
      <label className="form-field">求人票の文章<textarea rows={4} maxLength={200000} disabled={busy} value={posting} onChange={event => setPosting(event.target.value)} aria-describedby="posting-note" /></label>
      <p id="posting-note" className="muted">会社が公開している求人票の文章だけを貼ってください。応募書類や面接のメモ、名前や連絡先は入れないでください。</p>
      {asking && <section aria-label="AIへの送信の確認">
        <p>{consentText}</p>
        <div className="button-row">
          <button className="action" onClick={() => void aiReview(true)}>同意して整理</button>
          <button className="action secondary" onClick={declineConsent}>AIを使わずに続ける</button>
        </div>
      </section>}
      {!isDemo && !online && <p className="muted">AIはオフラインでは使えません。</p>}
      <div className="button-row">
        {!isDemo && consent !== workersDecline && <button className="action" disabled={aiAccount === undefined || busy || asking || !online || !posting.trim()} onClick={() => void aiReview()}>{busy ? '整理中…' : 'AIで整理'}</button>}
        {!isDemo && consent === workersDecline && <button className="action secondary" onClick={openAiSettings}>AI設定を開く</button>}
        <button className={isDemo || consent === workersDecline ? 'action' : 'action secondary'} disabled={busy || !posting.trim()} onClick={() => {setAsking(false); localReview();}}>端末で整理</button>
        <button className="action secondary" disabled={busy || !posting.trim()} onClick={() => { saveJobRequest(posting); setStep(1); }}>AIへの依頼用JSONを保存</button>
        <button className="action secondary" disabled={busy} onClick={() => setStep(1)}>次へ</button>
      </div>
    </>}
    {step === 1 && <>
      <label className="form-field">整理したJSON<textarea rows={5} value={json} onChange={event => { setJson(event.target.value); setDraft(null); setMessage(''); }} /></label>
      <div className="button-row">{isDemo && <button className="action secondary" onClick={() => { setJson(JSON.stringify(example, null, 2)); setDraft(null); }}>見本のJSONを入れる</button>}
        <button className="action" disabled={!json.trim()} onClick={confirmContent}>内容を確認</button></div>
    </>}
    {step === 2 && draft && <form className="demo-form" onSubmit={event => {
      event.preventDefault();
      if (!draft.name.trim()) return;
      onAdd(draft, event.currentTarget.querySelector('button').getBoundingClientRect());
      setStep(0);
      setDraft(null);
      setJson('');
      setPosting('');
      setMessage('候補に追加しました。評価点は初期値50です。内容を確認して調整してください。');
    }}>
      {reviewFields.filter(([key]) => Object.hasOwn(draft, key)).map(([key, label]) =>
        <label key={key}>{label}<textarea rows={2} required={key === 'name'} maxLength={LABEL_LIMITS[key]} value={draft[key]} onChange={event => setDraft({...draft, [key]: event.target.value})} /></label>)}
      <div className="full"><button className="action">確認して候補に追加</button></div>
    </form>}
  </section>;
}

const recordKinds = ['面接ログ', '求人資料', '企業資料', '連絡メモ', 'その他'];
const recordText = item => `${item.title || '無題'}（${item.date || '日付なし'}）
${item.body || ''}`;

function Records({company, onChange}) {
  const [draft, setDraft] = useState(null);
  useBackLayer('record:' + company.id, Boolean(draft), () => setDraft(null));
  const [copyMessage, setCopyMessage] = useState('');
  const notes = company.records;
  const sorted = [...notes].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      setCopyMessage('コピーしました。');
    } catch {
      const field = document.createElement('textarea');
      field.value = text;
      field.className = 'sr-only';
      document.body.append(field);
      const focused = document.activeElement;
      field.select();
      try {
        setCopyMessage(document.execCommand('copy') ? 'コピーしました。' : 'コピーできませんでした。');
      } catch {
        setCopyMessage('コピーできませんでした。');
      } finally {
        field.remove();
        if (focused instanceof HTMLElement) focused.focus({preventScroll: true});
      }
    }
  }
  function add(kind) {
    setDraft({id: makeId(), kind, date: todayLocal(), title: '', body: ''});
  }
  return <section>
    <h3>記録</h3>
    <div className="button-row">
      <button className="action compact" onClick={() => add('面接ログ')}>＋ 記録を追加</button>
      <button className="action compact secondary" onClick={() => add('連絡メモ')}>＋ 連絡メモを追加</button>
      {!!notes.length && <button className="action compact secondary" onClick={() => copy(`${company.name} の記録（全${sorted.length}件）\n\n` + sorted.map(recordText).join('\n\n---\n\n'))}>全記録をコピー</button>}
    </div>
    {draft && <form className="demo-form" onSubmit={event => {
      event.preventDefault();
      const record = {...draft, updatedAt: new Date().toISOString()};
      onChange({records: notes.some(item => item.id === record.id) ? notes.map(item => item.id === record.id ? record : item) : [...notes, record]});
      setDraft(null);
    }}>
      <label>種類<select value={draft.kind} onChange={event => setDraft({...draft, kind: event.target.value})}>
        {[...new Set([...recordKinds, draft.kind])].map(kind => <option key={kind}>{kind}</option>)}
      </select></label>
      <label>記録日<input type="date" value={draft.date} onChange={event => setDraft({...draft, date: event.target.value})} /></label>
      <label className="full">タイトル<input required value={draft.title} onChange={event => setDraft({...draft, title: event.target.value})} /></label>
      <label className="full">本文<textarea required rows={4} value={draft.body} onChange={event => setDraft({...draft, body: event.target.value})} /></label>
      <div className="button-row full"><button className="action">記録を保存</button><button type="button" className="action secondary" onClick={() => setDraft(null)}>キャンセル</button></div>
    </form>}
    {copyMessage && <p role="status">{copyMessage}</p>}
    {sorted.map(item => <details className="record-item" key={item.id}>
      <summary><span className="stage-chip">{item.kind}</span> {item.title} <time>{item.date}</time></summary>
      <p className="pre-wrap">{linkify(item.body)}</p>
      <div className="button-row">
        <button className="action compact secondary" onClick={() => setDraft({...item})}>記録を編集</button>
        <button className="action compact secondary" onClick={() => copy(recordText(item))}>この記録をコピー</button>
        <button className="action compact secondary" onClick={() => {
          if (!confirm('この記録を削除しますか？')) return;
          onChange({records: notes.filter(note => note.id !== item.id)});
          if (draft?.id === item.id) setDraft(null);
        }}>削除</button>
      </div>
    </details>)}
  </section>;
}

function CompanyDetail({company, total, settings, onChange, onDelete, deadline, onDeadline, cloudAttachments, online}) {
  const [editing, setEditing] = useBackState('company-edit:' + company.id, false);
  const fixed = fixedAnnualPay(company);
  const average = AXES.reduce((sum, [key]) => sum + Number(company.scores[key]), 0) / AXES.length;
  function fields(items) {
    return <dl className="detail-fields">{items.map(([key, label]) => <div key={key}><dt>{label}</dt>
      <dd>{linkify(company[key] || (key === 'judgement' ? company.summary : '') || '未確認')}</dd></div>)}</dl>;
  }
  function difference(label, target) {
    if (!Number(target)) return null;
    const delta = Math.round((fixed.annualMan - target) * 10) / 10;
    return <span className={delta >= 0 ? 'salary-up' : 'salary-down'}>{label} {delta > 0 ? '+' : ''}{delta}万円</span>;
  }
  return <div className="company-detail">
    <section>
      <button className="action compact secondary" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? '編集を閉じる' : '会社情報を編集'}</button>
      {editing && <form className="demo-form" onSubmit={event => {
        event.preventDefault();
        const patch = Object.fromEntries(new FormData(event.currentTarget));
        patch.name = String(patch.name).trim();
        if (!patch.name) return;
        onChange(patch);
        setEditing(false);
      }}>
        {[...identityFields, ...shortFields].map(([key, label]) => <label key={key}>{label}
          <input name={key} required={key === 'name'} defaultValue={company[key] ?? ''} maxLength={LABEL_LIMITS[key]} />
        </label>)}
        {[...payFields, ...workFields].map(([key, label]) => <label key={key}>{label}
          <textarea name={key} rows={2} defaultValue={company[key] ?? (key === 'judgement' ? company.summary : '')} />
        </label>)}
        <div className="button-row full"><button className="action">会社情報を保存</button><button type="button" className="action secondary" onClick={() => setEditing(false)}>キャンセル</button></div>
      </form>}
    </section>
    <section>
      <h3>6つの評価点</h3>
      <p>総合 <b>{total.toFixed(1)}</b>　単純平均 <b>{average.toFixed(1)}</b></p>
      <div className="demo-form">
        {AXES.map(([key, label]) => <label key={key} className="score-control"><span>{label} <output>{company.scores[key]}</output></span>
          <input type="range" min={0} max={100} value={company.scores[key]} onChange={event => onChange({scores: {...company.scores, [key]: Number(event.target.value)}})} />
        </label>)}
      </div>
    </section>
    <section><h3>待遇</h3>{fields(payFields)}
      {fixed && <div className="salary-result"><strong>固定給だけの年収の目安 約{fixed.annualMan}万円</strong>
        {difference('今より', settings.currentSalary)}{difference('納得できる年収との差', settings.acceptSalary)}</div>}
    </section>
    <section><h3>仕事</h3>{fields(workFields)}</section>
    <Records company={company} onChange={onChange} />
    {!cloudAttachments && <CompanyFiles companyId={company.id} storage={localAttachments} enabled title="端末の添付ファイル" />}
    {cloudAttachments && <CompanyFiles companyId={company.id} storage={cloudAttachments} enabled={online} synced
      title="クラウドの添付ファイル" unavailable="オフラインでは使えません。" />}
    <section className="demo-form">
      <label className="full">自分用メモ<textarea rows={4} value={company.note} onChange={event => onChange({note: event.target.value})} /></label>
      <label>書類締切<input type="date" value={deadline?.date || ''} onChange={event => onDeadline(event.target.value, deadline?.time || '')} /></label>
      <label>締切の時間（任意）<input type="time" value={deadline?.time || ''} disabled={!deadline} onChange={event => onDeadline(deadline.date, event.target.value)} /></label>
      <p className="full muted">書類締切は「今日」の予定にも入ります。日付を消すと締切の予定も消えます。</p>
      <label>選考段階<select value={company.stage} onChange={event => onChange(selectionStagePatch(event.target.value))}>
        {[...new Set([...STAGES, company.stage])].map(stage => <option key={stage}>{stage}</option>)}
      </select></label>
      {company.stage === ENDED_STAGE && <label>終了理由<select value={company.endReason || ''} onChange={event => onChange(selectionStagePatch(company.stage, event.target.value))}>
        <option value="">未設定</option>
        {END_REASONS.map(reason => <option key={reason}>{reason}</option>)}
      </select></label>}
      <div className="full"><button className="action secondary" onClick={onDelete}>この企業を削除</button></div>
    </section>
  </div>;
}

const WIDE_QUERY = '(min-width: 1100px)';
function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE_QUERY).matches);
  useEffect(() => {
    const media = matchMedia(WIDE_QUERY);
    const change = () => setWide(media.matches);
    media.addEventListener?.('change', change);
    return () => media.removeEventListener?.('change', change);
  }, []);
  return wide;
}

export default function Companies({work, update, companyId, setCompanyId, reduced, cloudAttachments, online, deleteAttachments, openAiSettings, aiAccount, getAiAccount, getAiAccountGeneration}) {
  const [manual, setManual] = useBackState('company-add', false);
  const cards = useRef(new Map());
  const flight = useRef(null);
  const linked = useRef(companyId);
  const ranked = sortedCompanies(work.companies, work.settings.weights);
  const [companyOrder, setCompanyOrder] = useState('score');
  const wide = useWide();
  const pane = useRef(null);
  useEffect(() => {
    // 下までスクロールした状態で別の会社を選んだら、右の中身の先頭が見える位置へ戻す。
    if (wide && companyId && pane.current && pane.current.getBoundingClientRect().top < 0) pane.current.scrollIntoView({block: 'start'});
  }, [wide, companyId]);
  useLayoutEffect(() => {
    if (linked.current) cards.current.get(linked.current)?.scrollIntoView({block: 'nearest'});
    linked.current = null;
  }, []);
  useLayoutEffect(() => {
    if (!flight.current) return;
    const {id, origin} = flight.current;
    flight.current = null;
    const node = cards.current.get(id)?.querySelector('.company-face');
    if (reduced || !node) return;
    const end = node.getBoundingClientRect();
    node.animate([
      {transform: `translate(${origin.left - end.left}px, ${origin.top - end.top}px) scale(.35)`, opacity: 0},
      {transform: 'translate(0, 0) scale(1)', opacity: 1},
    ], {duration: 500, easing: 'cubic-bezier(.2,.7,.25,1)'});
  });
  function addCompany({deadline = '', ...data}, origin) {
    const id = makeId();
    if (origin) flight.current = {id, origin};
    else setCompanyId(id);
    update(previous => {
      const company = {
        ...data, name: data.name.trim(), id, color: COLORS[previous.companies.length % COLORS.length], stage: STAGES[0],
        scores: Object.fromEntries(AXES.map(([key]) => [key, 50])), note: '', favorite: false, records: [],
      };
      return setCompanyDeadline({...previous, companies: [...previous.companies, company]}, company, String(deadline));
    });
  }
  function changeCompany(id, patch) {
    update(previous => ({
      ...previous,
      companies: previous.companies.map(item => item.id === id ? {...item, ...patch} : item),
      events: patch.name ? previous.events.map(item => item.companyId === id ? {...item, title: patch.name} : item) : previous.events,
    }));
  }
  async function deleteCompany(company) {
    if (!confirm('この会社と関連する予定や添付を完全削除しますか？')) return;
    try { await deleteAttachments([company.id]); }
    catch { alert('添付を削除できませんでした。接続を確認して再試行してください。'); return; }
    update(previous => withoutCompany(previous, company));
    setCompanyId(null);
  }
  // PC 幅では左に一覧、右に選んだ会社（選んでいなければ求人票からの追加）を並べる。狭い幅では今まで通りカードの中で開く。
  const selected = wide ? work.companies.find(company => company.id === companyId) : null;
  const detail = company => <CompanyDetail company={company} total={score(company, work.settings.weights)} settings={work.settings}
    cloudAttachments={cloudAttachments} online={online}
    onChange={patch => changeCompany(company.id, patch)} onDelete={() => deleteCompany(company)}
    deadline={companyDeadline(work.events, company)} onDeadline={(date, time) => update(previous => setCompanyDeadline(previous, company, date, time))} />;
  return <div className="workspace-stack">
    <div className="page-title"><h1>候補</h1></div>
    <div className="candidates-layout">
    <div className="candidates-posting" hidden={!!selected}>
    <JobStepper key={postingDraftKeyForAccount(aiAccount)} onAdd={addCompany} online={online} openAiSettings={openAiSettings}
      aiAccount={aiAccount} getAiAccount={getAiAccount} getAiAccountGeneration={getAiAccountGeneration} />
    </div>
    <div className="candidates-side">
    <div className="candidates-actions"><button id="add-candidate" className="action" aria-expanded={manual} onClick={() => setManual(!manual)}>＋ 候補追加</button>
      {selected && <button className="action secondary" onClick={() => setCompanyId(null)}>求人票から追加</button>}</div>
    {manual && <form className="panel demo-section demo-form" onSubmit={event => {
      event.preventDefault();
      const data = Object.fromEntries(new FormData(event.currentTarget));
      if (!String(data.name).trim()) return;
      addCompany(data);
      setManual(false);
    }}>
      <label>会社名<input name="name" required /></label><label>職種<input name="role" /></label>
      <label>書類締切（任意）<input name="deadline" type="date" /></label>
      <div className="full"><button className="action">追加</button></div>
    </form>}
    {!ranked.length && <p className="muted">候補はありません。</p>}
    {ranked.length > 1 && <div className="list-tools"><label className="heading-filter">並び順<select value={companyOrder} onChange={event => setCompanyOrder(event.target.value)}>
      <option value="score">総合点が高い順</option><option value="deadline">締切が近い順</option>
    </select></label></div>}
    {(companyOrder === 'deadline' ? sortByDeadline(ranked, work.events) : ranked).map(company => {
      const total = score(company, work.settings.weights);
      const deadline = deadlineSummary(work.events, company);
      const open = companyId === company.id;
      return <article className={'panel candidate-card' + (selected?.id === company.id ? ' candidate-selected' : '')} key={company.id} ref={node => {
        if (node) cards.current.set(company.id, node);
        else cards.current.delete(company.id);
      }}>
        <div className="company-face">
          <button className="company-summary" aria-expanded={open} onClick={() => setCompanyId(open ? null : company.id)}>
            <span><strong>{company.name}</strong><span className="candidate-tags">
              {['role', 'track', 'salary', 'media'].map(key => <span className="stage-chip" key={key}>{cardLabel(company, key)}</span>)}
              <span className="stage-chip candidate-stage">{company.stage}</span>
              {deadline && <span className={'stage-chip deadline-chip' + (deadline.soon ? ' deadline-soon' : '')}>{deadline.text}</span>}
            </span></span>
            <ScoreRing total={total} reduced={reduced} />
            <Glyph path={open ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} size={17} />
          </button>
          <Star active={company.favorite} reduced={reduced} onClick={() => changeCompany(company.id, {favorite: !company.favorite})} />
        </div>
        {open && !wide && detail(company)}
      </article>;
    })}
    </div>
    {selected && <section className="panel candidates-detail" ref={pane} aria-label={selected.name + 'の詳細'}>
      <div className="detail-head"><h2>{selected.name}</h2>
        <span className="stage-chip candidate-stage">{selected.stage}</span>
        <button className="action compact secondary" onClick={() => setCompanyId(null)}>閉じる</button></div>
      {detail(selected)}
    </section>}
    </div>
  </div>;
}
