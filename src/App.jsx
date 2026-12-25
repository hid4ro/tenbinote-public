import JobCard from './JobCard.jsx';
import Compare from './Compare.jsx';
import Icon from './Icon.jsx';
import CompanyNotes from './CompanyNotes.jsx';
import JobImport from './JobImport.jsx';
import Interview from './Interview.jsx';
import React, {useState, useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {parseImportJson, EMPTY, WEIGHTS, PRESETS, STAGES, normalize, makeId, score, sortedCompanies, nextEvents, isPast, formatDate, downloadJson, resolveTheme} from './core.js';
import Tutorial from './Tutorial.jsx';
import {makeSamples} from './samples.js';
import {WorkspaceSync} from './sync.js';
import {supabase, isCloudConfigured, getWorkspace, putWorkspace, sampleLoginNote, signInSample, signOutSample} from './cloud.js';

const STORE='career-decision-lab-v38-local';
const SHADOW_KEY='career-decision-lab-v38-local-shadow';
const TUTORIAL_KEY='career-lab-tutorial-v46';
const NAV=[['home','今日'],['companies','候補'],['compare','比較'],['interview','面接'],['settings','設定']];
const clone=x=>JSON.parse(JSON.stringify(x));
const compact=n=>n===undefined||n===null||n===''?'未確認':String(n);
const readStored=(key)=>{try{const raw=localStorage.getItem(key);return raw?JSON.parse(raw):null}catch{return null}};
const hasLocalContent=w=>!!(w&&(w.companies?.length||w.events?.length||w.interviewDecks?.length));
// ローカル側にだけ存在するレコードがあるか。ログイン時にクラウドが正となった場合、
// ローカルデータは消さず「退避データ」として保持し、JSONで書き出せるようにする。
const orphanData=(local,remote)=>{
  if(!hasLocalContent(local))return null;
  const r=remote||EMPTY;
  const cids=new Set((r.companies||[]).map(c=>c.id)),eids=new Set((r.events||[]).map(e=>e.id)),dids=new Set((r.interviewDecks||[]).map(d=>d.id));
  const lost=(local.companies||[]).some(c=>!c.sample&&!cids.has(c.id))||(local.events||[]).some(e=>!e.sample&&!eids.has(e.id))||(local.interviewDecks||[]).some(d=>!dids.has(d.id));
  return lost?local:null;
};

function Label({children}){return <span className="eyebrow">{children}</span>}
function Pill({children,tone=''}){return <span className={'pill '+tone}>{children}</span>}
function Empty({children}){return <div className="empty">{children}</div>}
function SettingRow({label,children,help}){return <label className="setting-row"><span className="setting-name">{label}{help&&<small>{help}</small>}</span>{children}</label>}

// 保存表示の常駐バー（第5段階）。全ビュー共通の定位置に置き、main の外にあるため
// ビュー切替・テーマ切替で作り直されない。未保存／保存中／保存済みを視線を移さず確認でき、
// 失敗・競合は消せない表示で、対処操作（再試行／設定へ）を解決まで画面内に残す。
function SaveStatusBar({status,error,onRetry,onOpenSettings}){
 const tone=/失敗|エラー/.test(status)?'danger':status==='未保存'?'warn':status==='保存中'?'info':/保存済み|端末内に保存/.test(status)?'good':'';
 const conflict=status==='保存失敗'&&error.includes('別端末');
 return <div className={'save-status-bar '+tone} role="status"><span className="save-dot" aria-hidden="true"/><span>{status}</span>
 {status==='保存失敗'&&<span className="save-note">{conflict?'別端末で更新されています':'接続を確認してください'}</span>}
 {status==='保存失敗'&&(conflict?<button type="button" className="subtle" onClick={onOpenSettings}>設定で確認</button>:<button type="button" className="subtle" onClick={onRetry}>保存を再試行</button>)}
 </div>
}

function Login({error,onError,onClose}){
 const [busy,setBusy]=useState(false);
 const submit=async()=>{setBusy(true);onError('');try{
 await signInSample();
 }catch{onError('サンプルでログインできませんでした。')}finally{setBusy(false)}};
 return <div className="auth-background"><div className="auth-card"><div className="logo-mark"><Icon name="logo" size={32}/></div><Label>PRIVATE CAREER WORKSPACE</Label><h1>キャリア選択ラボ</h1>
 <p>{sampleLoginNote}</p>
 {error&&<p className="error" role="alert">{error}</p>}
 <button type="button" className="primary wide" disabled={busy} onClick={submit}>{busy?'ログイン中…':'サンプルで入る'}</button>
 {onClose&&<button type="button" className="link-button login-close" onClick={onClose}>ログインせず、このまま使う</button>}
</div></div>
}

function EventEditor({draft,onChange,onSave,onCancel,companies=[]}){
  return <form className="form-grid" onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);onSave({...draft,date:String(form.get("date")),time:String(form.get("time"))})}}>
    <label>会社・対象<select value={draft.companyId||companies.find(c=>c.name===draft.title)?.id||''} onChange={e=>{const company=companies.find(c=>c.id===e.target.value);onChange({...draft,companyId:company?.id||'',title:company?.name||''})}}><option value="">その他・自由入力</option>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
    {!draft.companyId&&!companies.some(c=>c.name===draft.title)&&<label>対象名<input required value={draft.title||''} onChange={e=>onChange({...draft,title:e.target.value})}/></label>}
    <label>用件<input required value={draft.label||''} onChange={e=>onChange({...draft,label:e.target.value})}/></label>
    <label>日付<input name="date" type="date" required value={draft.date||''} onChange={e=>onChange({...draft,date:e.target.value})}/></label>
    <label>時間（任意）<input name="time" type="time" value={draft.time||''} onChange={e=>onChange({...draft,time:e.target.value})}/></label>
    <label className="full">メモ<textarea rows="3" value={draft.description||''} onChange={e=>onChange({...draft,description:e.target.value})}/></label>
    <div className="button-row full"><button type="submit" className="primary">保存</button><button type="button" className="subtle" onClick={onCancel}>キャンセル</button></div>
  </form>
}

function Events({companies=[],events,onUpdate,onAdd,onRemove,compactView=false}){
  const [editing,setEditing]=useState(null);
  const ordered=[...events].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999')||(a.time||'99').localeCompare(b.time||'99'));
  const visible=ordered.filter(e=>!e.done);
  return <div className="events-list">
    {!compactView&&<div className="section-toolbar"><h2>予定・締切</h2><button className="primary small" onClick={()=>setEditing({id:makeId(),companyId:companies[0]?.id||'',title:companies[0]?.name||'',label:'面接',date:'',time:'',description:'',done:false})}>＋ 予定を追加</button></div>}
    {editing&&<div className="panel event-form"><h3>{events.some(e=>e.id===editing.id)?'予定を編集':'予定を追加'}</h3><EventEditor companies={companies} draft={editing} onChange={setEditing} onSave={saved=>{if(events.some(e=>e.id===saved.id))onUpdate(saved.id,saved);else onAdd(saved);setEditing(null)}} onCancel={()=>setEditing(null)}/></div>}
    {visible.length===0&&<Empty>予定はまだないよ。面接や検査の締切を登録するとここに表示される。</Empty>}
    {visible.map(ev=><article key={ev.id} className={'event-card '+(ev.done?'completed':'')+' '+(!ev.done&&isPast(ev)?'overdue':'')}>
      <div className="datebox"><strong>{ev.date?ev.date.slice(5).replace('-','/'):'--/--'}</strong><small>{ev.time||'時刻未確認'}</small></div>
      <div className="event-content"><div className="flexline"><strong>{ev.title}</strong><Pill tone={ev.done?'good':!ev.done&&isPast(ev)?'danger':''}>{ev.done?'完了':!ev.done&&isPast(ev)?'期限を確認':ev.label}</Pill></div>
        <div className="muted small">{ev.label} · {formatDate(ev.date,ev.time)}</div>
        {ev.description&&<p className="event-description">{ev.description}</p>}
        {!compactView&&Array.isArray(ev.prep)&&ev.prep.length>0&&<p className="tiny">準備：{ev.prep.join(' / ')}</p>}
        <div className="button-row"><label className="check"><input type="checkbox" checked={!!ev.done} onChange={e=>onUpdate(ev.id,{done:e.target.checked})}/>完了</label>
        {!compactView&&<><button className="link-button" onClick={()=>setEditing({...ev})}>編集</button><button className="link-button danger-text" onClick={()=>{if(confirm('この予定を削除しますか？'))onRemove(ev.id)}}>削除</button></>}</div>
      </div>
    </article>)}
  </div>
}

function Home({work,setView,onEventUpdate,onEventAdd,onEventRemove,onJobUpdate}){
 const ordered=sortedCompanies(work.companies,work.settings.weights);
 const active=ordered.filter(c=>!['選考終了'].includes(c.stage));
 const due=nextEvents(work.events);
 return <div className="content-stack home-page">
   <div className="welcome"><Label>MY CAREER DASHBOARD</Label><h1>今日、何を進めよう？</h1></div>
   <div className="stat-grid"><div className="stat"><strong>{work.companies.length}<small>社</small></strong><span>検討中・選考中の候補</span></div><div className="stat"><strong>{active.filter(c=>['面接','適性検査・結果待ち','一次面接','一次面接・結果待ち','二次面接','二次面接・結果待ち','最終面接','最終・結果待ち','結果待ち'].includes(c.stage)).length}<small>社</small></strong><span>面接・結果待ち</span></div><div className="stat"><strong>{due.length}<small>件</small></strong><span>未完了の予定</span></div></div>
   <div id="all-events" className="panel"><Events companies={work.companies} events={work.events} onUpdate={onEventUpdate} onAdd={onEventAdd} onRemove={onEventRemove}/></div>
   <div className="panel"><h2>選考ステータスを素早く更新</h2>{[...new Set([...STAGES,...active.map(c=>c.stage)])].filter(stage=>active.some(c=>c.stage===stage)).map(stage=><section key={stage} className="stage-group"><h3 className="stage-heading">{stage}<span className="stage-count">{active.filter(c=>c.stage===stage).length}社</span></h3><div className="stage-quick-grid">{active.filter(c=>c.stage===stage).map(c=><label className="stage-quick" key={c.id}><span>{c.name}</span><select aria-label={c.name+'の選考状況'} value={c.stage} onChange={e=>onJobUpdate(c.id,{stage:e.target.value})}>{[...new Set([...STAGES,c.stage])].map(x=><option key={x}>{x}</option>)}</select></label>)}</div></section>)}{active.length===0&&<p className="muted">進行中の企業はありません。</p>}</div>
 </div>
}

function Companies({work,onJobUpdate,onJobAdd,onJobRemove,onStructuredAdd}){
 const [preset,setPreset]=useState('default');const [adding,setAdding]=useState(false);const [newName,setNewName]=useState('');const [newRole,setNewRole]=useState('');
 const weights=work.settings.weights;
 const list=useMemo(()=>sortedCompanies(work.companies,weights),[work.companies,weights]);
 const gridRef=useRef(null);const prevOrderRef=useRef([]);const prevTopsRef=useRef(new Map());const committedIdRef=useRef(null);
 const handleJobUpdate=(id,patch)=>{if(id&&patch&&patch.scores)committedIdRef.current=id;onJobUpdate(id,patch)};
 // 編集を閉じて順位が変わったときだけ、移動が小さいカードを短く動かす（FLIP・200ms）。
 // 大きく動いた場合（順位が3つ以上変わる）はアニメーションせず、新しい順位の表示と
 // JobCard 側のフォーカス復帰＋見える位置へのスクロールで編集した企業を再発見できるようにする。
 // 位置はグリッド起点の相対値で測り、描画間のスクロールの影響を受けないようにする。
 // 動きを減らす設定ではアニメーションしない。順位が変わらない描画では何もしない。
 useLayoutEffect(()=>{
   const grid=gridRef.current;const order=list.map(c=>c.id);const prevOrder=prevOrderRef.current;const prevTops=prevTopsRef.current;
   const orderChanged=prevOrder.length>0&&prevOrder.length===order.length&&order.some((id,i)=>prevOrder[i]!==id);
   if(orderChanged&&grid&&window.matchMedia&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
     const committedId=committedIdRef.current;const prevIndex=prevOrder.indexOf(committedId);const newIndex=order.indexOf(committedId);
     const bigMove=prevIndex===-1||newIndex===-1||Math.abs(newIndex-prevIndex)>2;
     if(!bigMove){const gridTop=grid.getBoundingClientRect().top;grid.querySelectorAll('[data-company-id]').forEach(el=>{const prevTop=prevTops.get(el.getAttribute('data-company-id'));if(prevTop===undefined)return;const dy=prevTop-(el.getBoundingClientRect().top-gridTop);if(dy)el.animate([{transform:'translateY('+dy+'px)'},{transform:'translateY(0)'}],{duration:200,easing:'ease-out'});});}
   }
   committedIdRef.current=null;
   const tops=new Map();if(grid){const gridTop=grid.getBoundingClientRect().top;grid.querySelectorAll('[data-company-id]').forEach(el=>tops.set(el.getAttribute('data-company-id'),el.getBoundingClientRect().top-gridTop));}
   prevTopsRef.current=tops;prevOrderRef.current=order;
 },[list]);
 const choosePreset=(key)=>{setPreset(key);onJobUpdate(null,{weights:{...PRESETS[key].weights}})};
 return <div className="content-stack"><div className="section-toolbar"><div><Label>DECISION BOARD</Label><h1>転職候補ランキング</h1></div><button className="primary small" onClick={()=>setAdding(v=>!v)}>＋ 候補追加</button></div>
   {adding&&<form className="panel form-grid" onSubmit={e=>{e.preventDefault();onJobAdd(newName,newRole);setNewName('');setNewRole('');setAdding(false)}}><label>会社名<input value={newName} required onChange={e=>setNewName(e.target.value)}/></label><label>職種<input value={newRole} onChange={e=>setNewRole(e.target.value)}/></label><div className="full button-row"><button type="submit" className="primary">登録</button><button type="button" className="subtle" onClick={()=>setAdding(false)}>キャンセル</button></div></form>}
   <JobImport onAdd={onStructuredAdd}/><div className="panel tools-panel">
      <div className="preset-row">{Object.entries(PRESETS).map(([key,p])=><button key={key} className={'preset '+(JSON.stringify(weights)===JSON.stringify(p.weights)?'selected':'')} onClick={()=>choosePreset(key)}>{p.label}</button>)}</div>
    </div>
    {work.companies.length>0&&<div className="list-caption">{list.length}社を表示</div>}
    {list.length===0&&<Empty>候補がないよ。JSONを読み込むか、候補を追加してね。</Empty>}
    <div className="job-grid" ref={gridRef}>{list.map((c,i)=><JobCard key={c.id} c={c} index={i} weights={weights} onUpdate={handleJobUpdate} onRemove={onJobRemove}/>)}</div>
 </div>
}

function Settings({work,onSettings,saveStatus,onExport,onImport,onReset,onCloudRefresh,onRetry,cloudUser,cloudAvailable,onLogin,localShadow,onExportLocal,onClearLocalShadow,onSignOut,onShowTutorial,onRemoveSamples,hasSamples}){
 const [openWeights,setOpenWeights]=useState(false);
 const fileRef=useRef(null);
 const sum=Object.values(work.settings.weights).reduce((a,b)=>a+(Number(b)||0),0);
 return <div className="content-stack settings-page"><div className="page-heading"><Label>PERSONAL SETTINGS</Label><h1>設定とバックアップ</h1></div><div className="settings-grid">
   <div className="panel"><h2>データ保存</h2><div className="save-line"><Pill tone={cloudUser?'good':'warn'}>{cloudUser?'クラウド同期モード':'この端末のみ'}</Pill><span className="small">{saveStatus}</span></div>
   <div className="utility-actions"><button className="primary" onClick={onExport}>バックアップ保存</button><button className="subtle" onClick={()=>fileRef.current?.click()}>JSON読込</button>{cloudUser&&<button className="subtle" onClick={onCloudRefresh}>クラウド再読込</button>}</div>
   <p className="tiny">バックアップJSONには添付ファイル本体は含まれません。</p>
   <input ref={fileRef} type="file" accept=".json,application/json" className="visually-hidden" onChange={async e=>{const f=e.target.files?.[0];if(f)await onImport(f);e.target.value=''}}/>
   {(/失敗|エラー/.test(saveStatus))&&<button className="subtle retry-button" onClick={onRetry}>保存を再試行</button>}
   <div className="account-area">
   {cloudUser&&<div className="account-line"><span className="small muted account-email">サンプルでログイン中</span><button className="subtle" onClick={onSignOut}>ログアウト</button></div>}
   {!cloudUser&&cloudAvailable&&<><p className="small muted">ログインは任意です。ログインしなくても、データはこの端末に保存されてそのまま使えます。</p><button className="primary wide" onClick={onLogin}>サンプルで入る</button><p className="small muted">{sampleLoginNote}</p></>}
   {cloudUser&&localShadow&&<div className="shadow-note"><p className="small">この端末には、クラウドとは別のローカルデータが残っています。ログイン時はクラウド側のデータを表示しているため、そのローカルデータは消えていません。必要な場合はJSONで書き出して保管してください。</p><div className="button-row"><button className="subtle" onClick={onExportLocal}>ローカルデータを書き出す</button><button className="link-button danger-text" onClick={onClearLocalShadow}>退避データを削除</button></div></div>}
   <button className="link-button danger-text" onClick={onReset}>全データを空にする</button>
   </div>
   </div>
   <div className="panel"><h2>表示テーマ</h2><div className="segmented theme-switch" role="group" aria-label="表示テーマ">{[['system','システム'],['light','ライト'],['dark','ダーク']].map(([value,label])=><button key={value} className={(work.settings.theme||'system')===value?'active':''} aria-pressed={(work.settings.theme||'system')===value} onClick={()=>onSettings({theme:value})}>{label}</button>)}</div></div>
   <div className="panel"><h2>判断基準</h2><div className="form-grid salary-grid"><label>現年収（万円）<input type="number" min="0" value={work.settings.currentSalary??0} onChange={e=>onSettings({currentSalary:Number(e.target.value)})}/></label><label>検討する年収の目安（万円）<input type="number" min="0" value={work.settings.acceptSalary??0} onChange={e=>onSettings({acceptSalary:Number(e.target.value)})}/></label></div>
      <button className="subtle wide weights-toggle" onClick={()=>setOpenWeights(v=>!v)}>{openWeights?'評価の重みを閉じる':'ランキング評価の重みを調整する'}</button>
      {openWeights&&<div className="weight-list">{Object.entries(WEIGHTS).map(([key,label])=><label key={key} className="weight-control"><span>{label}<b>{Math.round(sum?100*work.settings.weights[key]/sum:0)}%</b></span><input type="range" min="0" max="50" value={work.settings.weights[key]??0} onChange={e=>onSettings({weights:{...work.settings.weights,[key]:Number(e.target.value)}})}/></label>)}<button className="subtle" onClick={()=>onSettings({weights:{...PRESETS.default.weights}})}>標準に戻す</button></div>}
   </div>
   <div className="panel"><h2>使い方・サンプル</h2><div className="utility-actions one-col"><button className="subtle" onClick={onShowTutorial}>使い方チュートリアルを見る</button>{hasSamples&&<button className="subtle" onClick={()=>{if(confirm('サンプル企業と、その予定・記録をすべて削除しますか？'))onRemoveSamples()}}>サンプル企業をすべて削除</button>}</div></div>
   <div className="panel"><h2>自分用フリーメモ</h2><textarea aria-label="自分用フリーメモ" className="main-memo" rows="5" value={work.settings.memo||''} onChange={e=>onSettings({memo:e.target.value})} placeholder="選考の方針、希望条件、エージェントとのやりとりを自由に記録"/></div>
 </div></div>
}

export default function App(){
 const [session,setSession]=useState(null);const [authReady,setAuthReady]=useState(!isCloudConfigured);const [ready,setReady]=useState(false);const [work,setWork]=useState(null);const [view,setView]=useState('home');const [status,setStatus]=useState('読込中');const [error,setError]=useState('');
 const [tutorial,setTutorial]=useState(()=>{try{return !localStorage.getItem(TUTORIAL_KEY)}catch{return false}});
 const closeTutorial=()=>{try{localStorage.setItem(TUTORIAL_KEY,'done')}catch{}setTutorial(false)};
 const [showLogin,setShowLogin]=useState(false);
 const [localShadow,setLocalShadow]=useState(()=>{const s=readStored(SHADOW_KEY);return hasLocalContent(s)?s:null});
 const syncRef=useRef(null), timerRef=useRef(null), dirtyRef=useRef(false), workRef=useRef(null);
 const pendingLocalRef=useRef(null), hadStoredRef=useRef(false), autoStartRef=useRef(false);
 const setRemote=data=>{const value=data?normalize(data):clone(EMPTY);workRef.current=value;setWork(value)};
 useEffect(()=>{
   if(!isCloudConfigured){
     // demo: the static portfolio demo runs on device storage only
     try{hadStoredRef.current=!!localStorage.getItem(STORE);setRemote(JSON.parse(localStorage.getItem(STORE)||'null'))}catch{setRemote(null)}
     setReady(true);setStatus('端末内に保存');return;
   }
   let active=true;
   supabase.auth.getSession().then(({data,error:err})=>{if(active){if(err)setError(err.message);setSession(data.session?.user.is_anonymous ? data.session : null);setAuthReady(true)}}).catch(()=>{if(active){setError('認証情報を確認できません');setAuthReady(true)}});
   const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active)setSession(next?.user.is_anonymous ? next : null)});
   return()=>{active=false;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
   if(!isCloudConfigured)return;
   const id=session?.user?.id;
   if(!id){
     // 未ログイン: ログイン画面は出さず、端末保存モードでそのまま使う。
     // ログアウト直後は表示中のデータ（workRef）を引き継ぎ、初回だけ端末データを読む。
     if(!workRef.current){
       let raw=null;try{raw=localStorage.getItem(STORE)}catch{}
       hadStoredRef.current=!!raw;
       try{setRemote(raw?JSON.parse(raw):null)}catch{setRemote(null)}
     }
     setReady(true);setStatus('端末内に保存');
     return;
   }
   // ログイン中: 初回は端末データの引き継ぎ判定に使うため、現在のデータを退避してからクラウドを読む。
   pendingLocalRef.current=workRef.current;
   setReady(false);setWork(null);workRef.current=null;
   const engine=new WorkspaceSync({read:()=>getWorkspace(id),write:(data,rev)=>putWorkspace(id,data,rev),onRemote:setRemote,onStatus:(state,message)=>{setStatus(state);setError(message)},
     initialData:()=>{const local=pendingLocalRef.current;return hasLocalContent(local)?local:null},
     onInitialData:(adopted,remote)=>{
       const local=pendingLocalRef.current;pendingLocalRef.current=null;
       if(adopted){setLocalShadow(null);try{localStorage.removeItem(SHADOW_KEY)}catch{}}
       else{const orphan=orphanData(local,remote);if(orphan){setLocalShadow(orphan);try{localStorage.setItem(SHADOW_KEY,JSON.stringify(orphan))}catch{}}}
     }});
   syncRef.current=engine;
   engine.load().then(()=>{if(!engine.disposed)setReady(true)}).catch(()=>{if(!engine.disposed)setError('データを読み込めません。接続とアカウント設定を確認してください。')});
   const refresh=()=>engine.refresh().catch(()=>{});
   const retry=()=>{if(engine.dirty&&!engine.conflict)engine.flush().catch(()=>{});else refresh()};
   const interval=setInterval(refresh,15000);
   window.addEventListener('focus',refresh);window.addEventListener('online',retry);
   return()=>{engine.dispose();syncRef.current=null;clearTimeout(timerRef.current);clearInterval(interval);window.removeEventListener('focus',refresh);window.removeEventListener('online',retry)};
 },[session?.user?.id]);
 useEffect(()=>{
   const before=e=>{if(syncRef.current?.dirty||dirtyRef.current){e.preventDefault();e.returnValue=''}};
   window.addEventListener('beforeunload',before);
   return()=>window.removeEventListener('beforeunload',before);
 },[]);
 useEffect(()=>{
   const setting=work?.settings?.theme||'system';
   const mq=window.matchMedia?window.matchMedia('(prefers-color-scheme: dark)'):null;
   const apply=()=>{const resolved=resolveTheme(setting,!!mq?.matches);document.documentElement.dataset.theme=resolved;document.documentElement.style.colorScheme=resolved};
   apply();
   if(setting==='system'&&mq?.addEventListener){mq.addEventListener('change',apply);return()=>mq.removeEventListener('change',apply)}
 },[work?.settings?.theme]);
 useEffect(()=>{if(session)setShowLogin(false)},[session]);
 // 初回起動: 保存データもチュートリアル既読フラグも無いときだけ、サンプル入りの状態でチュートリアルを自動開始する。
 // 認証確認が終わるまでは判定しない（復元セッションのクラウド読込と競合させないため）。
 useEffect(()=>{
   if(!ready||!work||!authReady||autoStartRef.current)return;
   autoStartRef.current=true;
   let seen=false;try{seen=!!localStorage.getItem(TUTORIAL_KEY)}catch{}
   if(seen||hadStoredRef.current||work.companies.length>0)return;
   insertSamples();
   setTutorial(true);
 },[ready,work,authReady]);
 const replaceWork=value=>{
   workRef.current=value;setWork(value);clearTimeout(timerRef.current);
   // 同期エンジンがある（ログイン中）ときだけクラウドへ。それ以外は端末へ保存する。
   if(syncRef.current){syncRef.current.edit(value);timerRef.current=setTimeout(()=>syncRef.current?.flush().catch(()=>{}),500)}
   else{try{localStorage.setItem(STORE,JSON.stringify(value));dirtyRef.current=false;setStatus('端末内に保存済み')}catch{dirtyRef.current=true;setError('端末への保存に失敗しました。JSONバックアップを保存してください。')}}
 };
 const update=fn=>{if(!workRef.current)return;const n=clone(workRef.current);fn(n);replaceWork(n)};
 const retrySave=()=>{if(syncRef.current)syncRef.current.flush().catch(()=>{});else if(workRef.current)replaceWork(workRef.current)};
 const updateJob=(id,patch)=>update(n=>{if(id===null){n.settings={...n.settings,...patch};return;}const c=n.companies.find(c=>c.id===id);if(c)Object.assign(c,patch)});
 const removeJob=(id)=>update(n=>{const c=n.companies.find(x=>x.id===id);n.companies=n.companies.filter(x=>x.id!==id);if(c)n.events=n.events.filter(e=>e.companyId!==id&&e.title!==c.name);n.interviewDecks=n.interviewDecks.filter(d=>d.companyId!==id)});
 const addJob=(name,role)=>update(n=>{n.companies.push({id:makeId(),name,role,stage:'検討中',scores:{portable:50,fit:50,feasibility:50,pay:50,wlb:50,freedom:50},favorite:false,note:'',salary:'未確認',judgement:'',verify:'',work:'',source:'自分で追加'})});
 const updateEvent=(id,patch)=>update(n=>{const e=n.events.find(x=>x.id===id);if(e)Object.assign(e,patch)});
 const addEvent=(e)=>update(n=>n.events.push(e));
 const removeEvent=(id)=>update(n=>n.events=n.events.filter(e=>e.id!==id));
 const updateSettings=(patch)=>update(n=>Object.assign(n.settings,patch));
 const insertSamples=()=>update(n=>{const s=makeSamples();for(const c of s.companies)if(!n.companies.some(x=>x.id===c.id))n.companies.push(c);for(const e of s.events)if(!n.events.some(x=>x.id===e.id))n.events.push(e)});
 const removeSamples=()=>update(n=>{n.companies=n.companies.filter(c=>!c.sample);n.events=n.events.filter(e=>!e.sample)});
 const exportFile=()=>{if(work)downloadJson('career_backup_v44_'+new Date().toISOString().slice(0,10)+'.json',work)};
 const importFile=async(file)=>{try{const txt=await file.text();if(txt.length>2500000)throw new Error('ファイル容量が大きすぎます。');const input=normalize(parseImportJson(txt));if(work.companies.length>0&&!confirm('今のデータを置き換えます。バックアップは保存した？'))return;setError('');replaceWork(input)}catch(e){setError('インポート失敗: '+e.message)}};
 const reset=()=>{if(confirm('全データを空にします。復元するにはバックアップが必要です。実行しますか？')&&confirm('最終確認：本当に全て消しますか？'))replaceWork(clone(EMPTY))};
 const cloudRefresh=async()=>{
   const engine=syncRef.current;if(!engine)return;
   if(engine.running){setError('保存処理が終わってから再読み込みしてください。');return}
   if(engine.dirty&&!confirm('未保存の変更を破棄して再読み込みします。必要なJSONバックアップは保存しましたか？'))return;
   clearTimeout(timerRef.current);
   try{const row=await getWorkspace(session.user.id);engine.pending=null;engine.conflict=false;engine.revision=row?.revision??0;setRemote(row?.data);setStatus('保存済み');setError('')}catch{setError('再読み込みに失敗しました。画面の変更は保持しています。')}
 };
 const logout=async()=>{
   clearTimeout(timerRef.current);
   try{
     await syncRef.current?.flush();
     // ログアウト後は端末保存モードでそのまま使えるよう、表示中のデータを端末へ引き継ぐ（workはnullにしない）。
     const current=workRef.current;
     if(current){try{localStorage.setItem(STORE,JSON.stringify(current));hadStoredRef.current=true}catch{}}
     await signOutSample();
     setSession(null);setShowLogin(false);setStatus('端末内に保存');setView('home');
   }catch{setError('保存またはログアウトに失敗しました。変更を保護するため画面を維持しています。バックアップを保存してください。')}
 };
 const exportLocalShadow=()=>{if(localShadow)downloadJson('career_local_backup_'+new Date().toISOString().slice(0,10)+'.json',localShadow)};
 const clearLocalShadow=()=>{setLocalShadow(null);try{localStorage.removeItem(SHADOW_KEY)}catch{}};
 // demo: no cloud-setup gate in the static portfolio demo
 if(!authReady)return <div className="loading">認証を確認中…</div>;
 if(!ready||!work)return <div className="loading"><h2>キャリア選択ラボ</h2><p>{error||status}</p>{error&&<button className="subtle" onClick={()=>location.reload()}>再読み込み</button>}</div>;
 return <div className="app-shell">
  <SaveStatusBar status={status} error={error} onRetry={retrySave} onOpenSettings={()=>setView('settings')}/>
  {!isCloudConfigured&&<div className="local-banner">現在は端末内保存モード。スマホとPCの同期には、同梱の手順でSupabaseを設定してね。</div>}
  {error&&<div className="alert" role="alert">{error} <button className="link-button" onClick={()=>setError('')}>閉じる</button></div>}
  <main className="main" key={view}>{view==='home'&&<Home work={work} setView={setView} onEventUpdate={updateEvent} onEventAdd={addEvent} onEventRemove={removeEvent} onJobUpdate={updateJob}/>}{view==='companies'&&<Companies onStructuredAdd={company=>update(n=>{n.companies.push({...company,id:makeId(),stage:"検討中",scores:Object.fromEntries(Object.keys(WEIGHTS).map(k=>[k,50])),note:"",favorite:false})})} work={work} onJobUpdate={updateJob} onJobAdd={addJob} onJobRemove={removeJob}/>}{view==='compare'&&<Compare work={work}/>}{view==='interview'&&<Interview work={work} onChange={decks=>update(n=>{n.interviewDecks=decks})}/>}{view==='settings'&&<Settings work={work} onSettings={updateSettings} saveStatus={status} onExport={exportFile} onImport={importFile} onReset={reset} onCloudRefresh={cloudRefresh} onRetry={retrySave} cloudUser={session?.user} cloudAvailable={isCloudConfigured} onLogin={()=>setShowLogin(true)} localShadow={!!localShadow} onExportLocal={exportLocalShadow} onClearLocalShadow={clearLocalShadow} onSignOut={logout} onShowTutorial={()=>setTutorial(true)} onRemoveSamples={removeSamples} hasSamples={work.companies.some(c=>c.sample)}/>}</main>
  {tutorial&&<Tutorial onClose={closeTutorial} onInsertSamples={insertSamples} samplesInserted={work.companies.some(c=>c.sample)}/>}
  {showLogin&&isCloudConfigured&&!session&&<div className="login-modal"><Login error={error} onError={setError} onClose={()=>setShowLogin(false)}/></div>}
  <nav className="bottom-nav" aria-label="メインメニュー">{NAV.map(([key,label])=><button key={key} className={view===key?'active':''} aria-current={view===key?'page':undefined} onClick={()=>{setView(key);window.scrollTo({top:0,behavior:'instant'})}}><Icon name={key} size={22}/><span>{label}</span></button>)}</nav>
 </div>
}