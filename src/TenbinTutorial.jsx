import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {isDemo} from './mode.js';

export const steps = [
  {tab: 'today', target: '.brand', title: 'ようこそ、Tenbinoteへ', text: 'Tenbinoteは、転職活動の情報を自分のデータで整理するためのアプリです。登録は不要で、入力したデータはこの端末に保存されます。'},
  {tab: 'today', target: '#panel-today h1', title: 'まずは「今日」タブから', text: 'これからの予定と、検討中・選考中の候補をまとめて確認できます。今日進めることを決めるときに開いてください。'},
  {tab: 'today', target: '#add-event', title: '予定と締切を登録しましょう', text: '面接の日程や返信の締切を登録できます。予定は日付の近い順に並び、期限を過ぎると「期限切れ」と表示されます。'},
  {tab: 'companies', target: '#add-candidate', title: '会社カードと評価の付け方', text: '気になる会社を登録すると、会社ごとに選考段階、待遇、仕事内容を整理できます。6つの評価点をつけると、候補の順位に反映されます。'},
  {tab: 'compare', target: '#tab-compare', title: '候補を比べてみましょう', text: '気になる会社が複数あったら、年収や休日、仕事内容を同じ項目で見比べてみましょう。重視する条件に合わせて、評価の重みも調整できます。'},
  {tab: 'interview', target: '#panel-interview .view-switch', title: '面接の想定問答と、資料・ログ', text: '「面接」では、聞かれそうな質問と回答を用意して練習できます。各社のカードには、求人資料や面接の記録、連絡メモを残せます。'},
  {tab: 'settings', target: '#tab-settings', title: 'データの保存と、任意のログイン', text: '設定の「バックアップ保存」からデータをJSONファイルに書き出せます。別の端末でも同じ内容を使いたいときは、設定からログインしてください。'},
  {tab: 'settings', target: '#install-app', title: 'ホーム画面に追加', text: '設定の「ホーム画面に追加」から、Tenbinoteをアプリのように開けます。iPhoneのSafariでは「共有」から「ホーム画面に追加」を選んでください。'},
];

export default function Tutorial({goTo, onClose, addingEvent, beginEvent, eventCount}) {
  const [index, setIndex] = useState(0);
  const [previousCount, setPreviousCount] = useState(null);
  const [placement, setPlacement] = useState(null);
  const dialog = useRef(null);
  const card = useRef(null);
  const heading = useRef(null);
  const last = isDemo ? steps.length - 2 : steps.length - 1;
  const step = steps[index];
  const practicing = previousCount !== null;

  useEffect(() => {
    if (!practicing || addingEvent) return;
    if (eventCount > previousCount) setIndex(current => current + 1);
    setPreviousCount(null);
  }, [practicing, addingEvent, eventCount, previousCount]);

  useEffect(() => {
    if (!practicing) return;
    function cancel(event) { if (event.key === 'Escape') onClose(); }
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [practicing, onClose]);

  useLayoutEffect(() => {
    goTo(step.tab);
  }, [step.tab]);

  useLayoutEffect(() => {
    if (practicing) return;
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, [practicing]);

  useLayoutEffect(() => {
    if (practicing) return;
    const inset = 16;
    const spotGap = 4;
    let target;
    function measure() {
      if (!target || !card.current) return;
      const rect = target.getBoundingClientRect();
      const height = card.current.offsetHeight;
      const width = card.current.offsetWidth;
      const left = Math.max(inset, Math.min(rect.left, innerWidth - width - inset));
      const below = Math.max(inset, rect.bottom + 14);
      const above = Math.min(innerHeight - height - inset, rect.top - height - 14);
      const top = below + height <= innerHeight - inset ? below :
        above >= inset ? above : innerHeight - height - inset;
      setPlacement({card: {top, left}, spot: {
        top: rect.top - spotGap, left: rect.left - spotGap,
        width: rect.width + 2 * spotGap, height: rect.height + 2 * spotGap,
      }});
    }
    const observer = new ResizeObserver(measure);
    const raf = requestAnimationFrame(() => {
      target = document.querySelector(step.target);
      target?.scrollIntoView({block: 'nearest', inline: 'nearest', behavior: 'instant'});
      measure();
      heading.current?.focus({preventScroll: true});
      if (target) observer.observe(target);
      if (card.current) observer.observe(card.current);
    });
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [index, practicing, step.target]);

  if (practicing) return <aside className="panel tour-practice" aria-label="使い方">
    <span>{index + 1} / {last + 1} ・ 予定を保存すると次に進みます。</span>
    <button className="action compact secondary" onClick={() => onClose()}>スキップ</button>
  </aside>;

  return <dialog className="tenbin-tour" ref={dialog} role="dialog" aria-labelledby="tour-heading"
    onCancel={event => { event.preventDefault(); onClose(); }}>
    {placement && <div className="tour-spot" style={placement.spot} aria-hidden="true" />}
    <div className="panel tour-bubble" ref={card} style={placement?.card}>
      <div className="tour-heading">
        <span>{index + 1} / {last + 1}</span>
        <h2 id="tour-heading" ref={heading} tabIndex={-1}>{step.title}</h2>
        <button className="action compact secondary" onClick={() => onClose()}>スキップ</button>
      </div>
      <p>{step.text}</p>
      <div className="button-row">
        <button className="action compact secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>戻る</button>
        {index === 2 && <button className="action compact secondary" onClick={() => {
          setPreviousCount(eventCount);
          beginEvent();
        }}>予定を追加してみる</button>}
        <button className="action compact" onClick={() => index === last ? onClose(true) : setIndex(index + 1)}>
          {index === last ? 'はじめる' : '次へ'}
        </button>
      </div>
    </div>
  </dialog>;
}
