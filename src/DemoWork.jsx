import React, {useEffect, useRef, useState} from 'react';
import {eventDateTime, formatDate, selectionStagePatch, withoutCompany, END_REASONS, ENDED_STAGE, STAGES} from './core.js';
import {companyQuestions} from './demoData.js';
import {Glyph} from './Demo.jsx';

const arrow = 'M4 12h15m-6-6 6 6-6 6';

function countdown(milliseconds) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1000));
  return {
    days: Math.floor(seconds / 86400),
    hours: Math.floor(seconds / 3600) % 24,
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
  };
}

export function Pipeline({work, update, reduced, deleteAttachments, setCompanyId}) {
  const [now, setNow] = useState(Date.now);
  const [drag, setDrag] = useState(null);
  const pointer = useRef(null);
  const board = useRef(null);
  const tickets = useRef(new Map());
  const autoScroll = useRef(null);
  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), reduced ? 60000 : 1000);
    return () => clearInterval(timer);
  }, [reduced]);
  useEffect(() => () => cancelAnimationFrame(autoScroll.current), []);

  const events = [...work.events].sort((a, b) => (eventDateTime(a)?.getTime() ?? 0) - (eventDateTime(b)?.getTime() ?? 0));
  const upcoming = events.filter(event => !event.done && eventDateTime(event)?.getTime() > now);
  const next = upcoming[0];
  const remaining = next && countdown(eventDateTime(next).getTime() - now);
  const columns = STAGES.filter(stage => (stage === ENDED_STAGE && work.companies.length > 0) || work.companies.some(company => company.stage === stage));

  function moveCompany(id, stage, endReason) {
    update(previous => ({
      ...previous,
      companies: previous.companies.map(company => company.id === id ? {...company, ...selectionStagePatch(stage, endReason)} : company),
    }));
  }

  async function deleteCompany(company) {
    if (!confirm('この会社と関連する予定や添付を完全削除しますか？')) return;
    try { await deleteAttachments([company.id]); }
    catch { alert('添付を削除できませんでした。接続を確認して再試行してください。'); return; }
    update(previous => withoutCompany(previous, company));
    setCompanyId(current => current === company.id ? null : current);
  }

  function stageAt(x, y) {
    const column = document.elementFromPoint(x, y)?.closest('[data-stage]');
    return column instanceof HTMLElement && board.current?.contains(column) ? column.dataset.stage : null;
  }

  function scrollBoard() {
    const current = pointer.current;
    if (!current?.moved) return;
    const area = board.current.getBoundingClientRect();
    if (current.y >= area.top && current.y <= area.bottom && current.x >= area.left && current.x <= area.right) {
      const shift = current.x < area.left + 36 ? -12 : current.x > area.right - 36 ? 12 : 0;
      if (shift) {
        board.current.scrollLeft += shift;
        setDrag(previous => previous && {...previous, stage: stageAt(current.x, current.y)});
      }
    }
    autoScroll.current = requestAnimationFrame(scrollBoard);
  }

  function start(event, company) {
    if (!event.isPrimary || event.button !== 0 || event.target.closest('button, select') || (event.pointerType !== 'mouse' && !event.target.closest('.ticket-drag-handle'))) return;
    const box = event.currentTarget.getBoundingClientRect();
    const nextEvent = upcoming.find(item => item.companyId === company.id);
    pointer.current = {id: event.pointerId, company, nextEvent, box, startX: event.clientX, startY: event.clientY};
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event) {
    const current = pointer.current;
    if (current?.id !== event.pointerId) return;
    const x = event.clientX;
    const y = event.clientY;
    const dx = x - current.startX;
    const dy = y - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < 6) return;
    const firstMove = !current.moved;
    Object.assign(current, {moved: true, x, y});
    setDrag({...current, dx, dy, stage: stageAt(x, y)});
    if (firstMove) autoScroll.current = requestAnimationFrame(scrollBoard);
  }

  function stop(event, dropped) {
    const current = pointer.current;
    if (current?.id !== event.pointerId) return;
    const stage = dropped && current.moved && stageAt(event.clientX, event.clientY);
    if (stage && stage !== current.company.stage) moveCompany(current.company.id, stage);
    cancelAnimationFrame(autoScroll.current);
    pointer.current = null;
    setDrag(null);
  }

  return <>
    <div className="page-title"><h1>選考の進み具合</h1><p>企業を次の段階へ移動し、予定を確認する。</p></div>
    <section className="next-event panel" aria-label="次の予定">
      <span className="calendar-mark"><Glyph path="M5 5h14v15H5zm0 5h14M9 3v4m6-4v4" size={26} /></span>
      <div><h2>次の予定</h2><p>{next ? next.title + '　' + next.label : '今後の予定はありません'}</p></div>
      {remaining && <div className="countdown"><span>まで</span> <strong>{remaining.days}</strong>日 <strong>{remaining.hours}</strong>時間 <strong>{remaining.minutes}</strong>分
        {!reduced && <> <strong>{remaining.seconds}</strong>秒</>}</div>}
    </section>
    <section className="board-section" aria-labelledby="board-heading">
      <div className="panel-heading"><h2 id="board-heading">選考ボード</h2><span className="chart-unit">{work.companies.length} 社</span></div>
      <div className={drag ? 'board dragging' : 'board'} ref={board}>
        {columns.map(stage => {
          const companies = work.companies.filter(company => company.stage === stage);
          const nextStage = STAGES[STAGES.indexOf(stage) + 1];
          return <section className={'stage-column' + (drag?.stage === stage ? ' drop-target' : '')} data-stage={stage} key={stage}>
            <h3>{stage}<span>{companies.length}</span></h3>
            {companies.map(company => {
              const event = upcoming.find(item => item.companyId === company.id);
              return <article key={company.id} tabIndex={-1} ref={node => {
                if (node) tickets.current.set(company.id, node);
                else tickets.current.delete(company.id);
              }} className={'company-ticket' + (drag?.company.id === company.id ? ' ticket-origin' : '')}
                style={{'--company': company.color}} onPointerDown={event => start(event, company)}
                onPointerMove={move} onPointerUp={event => stop(event, true)} onPointerCancel={event => stop(event, false)}
                onLostPointerCapture={event => stop(event, false)}>
                <div className="ticket-title"><h4>{company.name}</h4><span className="ticket-drag-handle" aria-hidden="true"><Glyph path="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" size={19} /></span></div>
                {event && <p>{formatDate(event.date, event.time)}　{event.label}</p>}
                <div className="ticket-controls">
                  <label className="ticket-field"><span>選考段階</span><select value={company.stage} aria-label={company.name + 'の選考段階'}
                    onChange={event => moveCompany(company.id, event.target.value)}>
                    {[...new Set([...STAGES, company.stage])].map(item => <option key={item}>{item}</option>)}
                  </select></label>
                  {company.stage === ENDED_STAGE && <label className="ticket-field"><span>終了理由</span><select value={company.endReason || ''} aria-label={company.name + 'の終了理由'}
                    onChange={event => moveCompany(company.id, company.stage, event.target.value)}>
                    <option value="">未設定</option>
                    {END_REASONS.map(reason => <option key={reason}>{reason}</option>)}
                  </select></label>}
                </div>
                <div className="ticket-actions">
                {nextStage && <button type="button" className="action compact"
                  aria-label={company.name + 'を次の段階へ進める：' + nextStage}
                  onClick={event => {
                    const keyboard = event.detail === 0;
                    moveCompany(company.id, nextStage);
                    if (keyboard) requestAnimationFrame(() => {
                      const ticket = tickets.current.get(company.id);
                      (ticket?.querySelector('button') || ticket)?.focus();
                    });
                  }}>次の段階へ <Glyph path={arrow} size={16} /></button>}
                <button type="button" className="ticket-delete" aria-label={company.name + 'を削除'}
                  onClick={() => deleteCompany(company)}>削除</button>
                </div>
              </article>;
            })}
          </section>;
        })}
      </div>
    </section>
    {drag && <div aria-hidden="true" className="company-ticket ticket-lifted"
      style={{'--company': drag.company.color, left: drag.box.left, top: drag.box.top, width: drag.box.width, height: drag.box.height,
        transform: `translate(${drag.dx}px, ${drag.dy}px)${reduced ? '' : ' scale(1.03) rotate(1.5deg)'}`}}>
      <div className="ticket-title"><h4>{drag.company.name}</h4></div>
      {drag.nextEvent && <p>{formatDate(drag.nextEvent.date, drag.nextEvent.time)}　{drag.nextEvent.label}</p>}
      {drag.company.stage !== STAGES.at(-1) && <span className="action compact">次の段階へ <Glyph path={arrow} size={16} /></span>}
    </div>}
    <section className="panel event-list" aria-labelledby="events-heading">
      <div className="panel-heading"><h2 id="events-heading">予定一覧</h2></div>
      {events.map(event => <label key={event.id} className={'event-row' + (event.done ? ' event-done' : '')}>
        <input type="checkbox" checked={event.done} aria-label={event.title + ' ' + event.label + 'を完了'}
          onChange={e => {
            const done = e.target.checked;
            update(previous => ({...previous, events: previous.events.map(item => item.id === event.id ? {...item, done} : item)}));
          }} />
        <span className="event-description">{event.title}　{event.label}</span>
        <time dateTime={event.date + (event.time ? 'T' + event.time : '')}>{formatDate(event.date, event.time)}</time>
      </label>)}
    </section>
  </>;
}

function Flashcards({company, work, update, reduced}) {
  const questions = companyQuestions(company, work.interviewDecks);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [exit, setExit] = useState(null);
  const card = useRef(null);
  const frontButton = useRef(null);
  const backButton = useRef(null);
  const touch = useRef(null);
  const ignoreClick = useRef(0);
  const question = questions[index % questions.length];
  const noteKey = company.id + ':' + question?.id;

  function advance() {
    const focusInCard = card.current?.contains(document.activeElement);
    setExit(null);
    setFlipped(false);
    setIndex(previous => (previous + 1) % questions.length);
    if (focusInCard) requestAnimationFrame(() => frontButton.current?.focus());
  }

  useEffect(() => {
    if (!exit) return;
    if (reduced) {
      advance();
      return;
    }
    const timer = setTimeout(advance, 320);
    return () => clearTimeout(timer);
  }, [exit, reduced]);

  function next(direction) {
    if (exit) return;
    if (reduced) advance();
    else setExit(direction);
  }

  function flip(event, value) {
    if (exit || (event.detail && performance.now() < ignoreClick.current)) return;
    setFlipped(value);
    if (!event.detail) requestAnimationFrame(() => (value ? backButton : frontButton).current?.focus());
  }

  if (!question) return <p className="muted">「想定問答」で最初の質問を追加してください。</p>;

  return <>
    <div ref={card} className={'flash-perspective' + (exit ? ' exiting-' + exit : '')}
      onPointerDown={event => {
        if (event.pointerType === 'touch' && event.target instanceof Element && !event.target.closest('textarea')) touch.current = {id: event.pointerId, x: event.clientX, y: event.clientY};
      }}
      onPointerCancel={() => { touch.current = null; }}
      onPointerUp={event => {
        const start = touch.current;
        touch.current = null;
        if (start?.id !== event.pointerId) return;
        const dx = event.clientX - start.x;
        if (Math.abs(dx) < 55 || Math.abs(dx) < Math.abs(event.clientY - start.y) * 1.3) return;
        ignoreClick.current = performance.now() + 500;
        next(dx < 0 ? 'left' : 'right');
      }}>
      <div className={'flash-inner' + (flipped ? ' flipped' : '')}>
        <button type="button" className="flash-face flash-front" ref={frontButton} inert={flipped}
          aria-label={question.prompt + '。回答メモを表示'} onClick={event => flip(event, true)}>
          <span className="flash-tag">質問</span>
          <strong>{question.prompt}</strong>
          <span className="flash-hint"><Glyph path="M5 8h13l-4-4m5 12H6l4 4" size={18} />裏返して回答を見る</span>
        </button>
        <div className="flash-face flash-back" inert={!flipped}>
          <div className="flash-back-header"><label className="flash-tag" htmlFor="answer-note">回答メモ</label>
            <button type="button" className="action compact" ref={backButton} onClick={event => flip(event, false)}>質問に戻る</button></div>
          <textarea id="answer-note" placeholder="話す内容をメモする" value={work.answerNotes[noteKey] ?? question.answer}
            onChange={event => {
              const note = event.target.value;
              update(previous => ({...previous, answerNotes: {...previous.answerNotes, [noteKey]: note}}));
            }} />
        </div>
      </div>
    </div>
    <div className="flash-actions">
      <button type="button" className="action secondary" aria-disabled={!!exit} onClick={() => next('left')}>
        <Glyph path="M5 9a7 7 0 1 1 0 7M5 4v5h5" size={18} />もう一回</button>
      <span className="flash-progress" aria-live="polite">{questions.length}枚中{index + 1}枚</span>
      <button type="button" className="action" aria-disabled={!!exit} onClick={() => next('right')}>話せた <Glyph path="m5 12 4 4L19 6" size={18} /></button>
    </div>
  </>;
}

export function InterviewDeck({work, update, reduced}) {
  const [id, setId] = useState(() => work.companies[0]?.id);
  const company = work.companies.find(item => item.id === id) || work.companies[0];
  if (!company) return <p>候補を追加してください。</p>;
  return <div className="practice-layout">
    <div className="practice-side">
      <div className="page-title"><h1>面接の練習</h1><p>声に出して答えてから、カードを裏返して確認する。</p></div>
      <label className="company-select">練習する企業
        <select value={company.id} onChange={event => setId(event.target.value)}>
          {work.companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
    </div>
    <section className="deck" aria-label="面接練習カード">
      <Flashcards key={company.id} company={company} work={work} update={update} reduced={reduced} />
    </section>
  </div>;
}
