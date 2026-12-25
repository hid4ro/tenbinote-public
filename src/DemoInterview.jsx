import React, {useState} from 'react';
import {parseImportJson, downloadJson, makeId} from './core.js';
import {aiTemplate, blankQuestion, countFavs, filterQuestionEntries, interviewFile, isFav, parseInterview, toggleFavQuestion} from './interviewIO.js';
import {InterviewDeck} from './DemoWork.jsx';
import {Star} from './DemoCompanies.jsx';
import {useBackLayer, useBackState} from './backNav.js';

const fields = [['q', '質問'], ['head', '要点'], ['keys', 'キーワード'], ['flow', '話す順番'], ['ans', '回答全文'], ['warn', '注意']];

function Highlight({value, query}) {
  const text = String(value || '');
  const needle = query.toLowerCase();
  if (!needle) return text;
  const haystack = text.toLowerCase();
  const parts = [];
  let cursor = 0;
  let match = haystack.indexOf(needle);
  while (match !== -1) {
    parts.push(text.slice(cursor, match), <mark key={match}>{text.slice(match, match + needle.length)}</mark>);
    cursor = match + needle.length;
    match = haystack.indexOf(needle, cursor);
  }
  return [...parts, text.slice(cursor)];
}

function Notebook({company, questions, save, reduced}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [query, setQuery] = useState('');
  const [favOnly, setFavOnly] = useState(false);
  const [editing, setEditing] = useState(null);
  useBackLayer('question-edit', Boolean(editing), () => setEditing(null));
  const [imported, setImported] = useState(null);
  const [message, setMessage] = useState('');
  const needle = query.trim();
  const entries = filterQuestionEntries(questions, {query: needle, favOnly});
  const selected = entries.find(entry => entry.i === selectedIndex) || entries[0];
  const question = selected?.q;
  const flow = String(question?.flow || '').split(/\r?\n|→/).map(value => value.trim()).filter(Boolean);
  const highlight = value => <Highlight value={value} query={needle} />;
  function identified(items) {
    return items.map((item, index) => item.id ? item : {...item, id: 'deck-' + index});
  }
  function finishImport(replace) {
    const next = imported.map(item => ({...item, id: makeId()}));
    save(replace ? next : [...identified(questions), ...next]);
    setSelectedIndex(replace ? 0 : questions.length);
    setQuery('');
    setFavOnly(false);
    setEditing(null);
    setImported(null);
    setMessage('質問を読み込みました。');
  }

  return <>
    <div className="button-row notebook-tools">
      <button className="action" onClick={() => setEditing({index: -1, values: {...blankQuestion(), q: '', keys: ''}})}>質問追加</button>
      <button className="action secondary" onClick={() => downloadJson('career-interview.json', interviewFile(company, questions))}>JSON保存</button>
      <label className="action secondary file-pick">JSON読込<input className="sr-only" type="file" accept=".json,application/json" onChange={async event => {
        const file = event.target.files[0];
        event.target.value = '';
        if (!file) return;
        setImported(null);
        setMessage('');
        try { setImported(parseInterview(parseImportJson(await file.text()))); }
        catch (error) { setMessage('読み込めません：' + error.message); }
      }} /></label>
      <button className="action secondary" onClick={() => downloadJson('interview-ai-template.json', aiTemplate(company))}>AI用ひな形を保存</button>
    </div>
    {message && <p role="status">{message}</p>}
    {imported && <div className="panel demo-section">
      <p>{imported.length}件の質問を読み込みます。</p>
      <div className="button-row">
        <button className="action" onClick={() => finishImport(false)}>今の質問に追加</button>
        <button className="action secondary" onClick={() => finishImport(true)}>質問を置換</button>
        <button className="action secondary" onClick={() => setImported(null)}>キャンセル</button>
      </div>
    </div>}
    <div className="notebook">
      <section className="panel demo-section question-list" aria-label="質問一覧">
        <input type="search" aria-label="質問・回答を検索" placeholder="質問・回答を検索" value={query} onChange={event => setQuery(event.target.value)} />
        <label className="check-line"><input type="checkbox" checked={favOnly} onChange={event => setFavOnly(event.target.checked)} />お気に入り（{countFavs(questions)}件）</label>
        {entries.map(({q, i}) => <div className="question-row" key={q.id || i}>
          <button className="question-link" aria-pressed={selected?.i === i} onClick={() => { setSelectedIndex(i); setEditing(null); }}>
            {highlight(q.q)}
          </button>
          <Star active={isFav(q)} reduced={reduced} onClick={() => save(toggleFavQuestion(questions, i))} />
        </div>)}
        {!entries.length && <p className="muted">質問はありません。</p>}
      </section>
      <section className="panel demo-section question-detail" aria-label="質問の詳細">
        {editing ? <form className="demo-form" onSubmit={event => {
          event.preventDefault();
          if (!editing.values.q.trim()) return;
          const existing = identified(questions);
          const item = {...existing[editing.index], ...editing.values, keys: editing.values.keys.split(/[、,\n]/).map(key => key.trim()).filter(Boolean)};
          save(editing.index < 0 ? [...existing, {...item, id: makeId()}] : existing.map((old, index) => index === editing.index ? item : old));
          setSelectedIndex(editing.index < 0 ? questions.length : editing.index);
          setQuery('');
          setFavOnly(false);
          setEditing(null);
        }}>
          {fields.map(([key, label]) => <label key={key} className="full">{label}<textarea rows={key === 'ans' ? 5 : 2} required={key === 'q'} value={editing.values[key] || ''}
            onChange={event => setEditing({...editing, values: {...editing.values, [key]: event.target.value}})} /></label>)}
          <div className="button-row full"><button className="action">質問を保存</button><button type="button" className="action secondary" onClick={() => setEditing(null)}>キャンセル</button></div>
        </form> : question ? <>
          <div className="panel-heading"><h2>{highlight(question.q)}</h2><Star active={isFav(question)} reduced={reduced} onClick={() => save(toggleFavQuestion(questions, selected.i))} /></div>
          <h3>要点</h3><p className="pre-wrap">{highlight(question.head) || '—'}</p>
          <h3>キーワード</h3><div className="candidate-tags">{question.keys.map((key, index) => <span className="stage-chip" key={index}>{highlight(key)}</span>)}</div>
          <h3>話す順番</h3><ol className="speaking-order">{flow.map((part, index) => <li key={index}>{highlight(part)}</li>)}</ol>
          <h3>回答全文</h3><p className="pre-wrap">{highlight(question.ans) || '—'}</p>
          <h3>注意</h3><p className="pre-wrap">{highlight(question.warn) || '—'}</p>
          <div className="button-row">
            <button className="action compact secondary" onClick={() => setEditing({index: selected.i, values: {...question, keys: question.keys.join('\n')}})}>編集</button>
            <button className="action compact secondary" onClick={() => {
              if (confirm('この質問を削除しますか？')) save(identified(questions).filter((_, index) => index !== selected.i));
            }}>質問を削除</button>
          </div>
        </> : <p className="muted">質問を選択してください。</p>}
      </section>
    </div>
  </>;
}

export default function Interview({work, update, reduced}) {
  const [view, setView] = useBackState('interview-view', '練習', {screen: true});
  const [id, setId] = useState('');
  const company = work.companies.find(item => item.id === id) || work.companies[0];
  const questions = work.interviewDecks.filter(item => (item.companyId || item.id) === company?.id).flatMap(item => item.questions);
  return <>
    <div className="view-switch" role="group" aria-label="面接の表示">
      {['練習', '想定問答'].map(item => <button className="switch-chip" key={item} aria-pressed={item === view} onClick={() => setView(item)}>{item}</button>)}
    </div>
    {view === '練習' ? <InterviewDeck work={work} update={update} reduced={reduced} /> : <>
      <div className="page-title"><h1>想定問答</h1></div>
      {company ? <>
        <label className="company-select">企業を選択<select value={company.id} onChange={event => setId(event.target.value)}>
          {work.companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <Notebook key={company.id} company={company} questions={questions} reduced={reduced} save={next => update(previous => ({
          ...previous, interviewDecks: [...previous.interviewDecks.filter(item => (item.companyId || item.id) !== company.id),
            {id: company.id, companyId: company.id, questions: next}],
        }))} />
      </> : <p className="muted">候補を追加してください。</p>}
    </>}
  </>;
}
