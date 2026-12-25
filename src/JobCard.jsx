import React,{useState,useEffect,useRef} from 'react';
import {score,WEIGHTS,STAGES} from './core.js';
import {cardLabel,LABEL_LIMITS} from './cardLabels.js';
import {fixedAnnualPay} from './pay.js';
import CompanyNotes from './CompanyNotes.jsx';
import {countAttachments} from './CompanyFiles.jsx';
import Icon from './Icon.jsx';
const details=[['role','職種'],['track','キャリアの方向性'],['media','応募経路'],['judgement','評価・判断'],['work','具体的な業務'],['training','研修・育成'],['salary','年収'],['monthly','月給・基本給'],['fixed','固定給与の補足'],['overtime','残業'],['hours','勤務時間'],['holiday','休日'],['bonus','賞与'],['housing','手当・福利厚生'],['three','経験につながること'],['verify','優先確認事項'],['issue','懸念点'],['risk','リスクの補足'],['source','情報の出典'],['evidence','根拠・確認状況']];
export default function JobCard({c,index,weights,onUpdate,onRemove}){
 const [panel,setPanel]=useState('');
 const editBtnRef=useRef(null);
 const closedEditRef=useRef(false);
 // 編集パネルを閉じたら、その企業の「編集」ボタンにフォーカスを戻し、見える位置に置く。
 // 順位が大きく動いた場合の再発見も兼ねる（スクロールは block:'nearest' で必要最小限にする）。
 useEffect(()=>{if(!closedEditRef.current)return;closedEditRef.current=false;const btn=editBtnRef.current;if(btn){btn.focus({preventScroll:true});btn.scrollIntoView({block:'nearest'});}},[panel]);
 const [fileCount,setFileCount]=useState(null);
 useEffect(()=>{let alive=true;countAttachments(c.id).then(n=>{if(alive)setFileCount(n)});return()=>{alive=false}},[c.id,panel]);
 const recordCount=Array.isArray(c.records)?c.records.length:0;
 const countBadges=[...(fileCount>0?[['添付',fileCount]]:[]),...(recordCount>0?[['記録',recordCount]]:[])];
 const [draftScores,setDraftScores]=useState(null);
 const commitScores=()=>{if(draftScores){onUpdate(c.id,{scores:draftScores});setDraftScores(null);}};
 // 編集パネルから離れるときは、どの経路でも一度だけ確定する。
 // 従来は「評価を保存して閉じる」（toggle('edit')）の経路で commitScores が呼ばれず、
 // スライダーの下書きが確定されないまま閉じていたため、閉じる経路を問わず確定させる。
 const toggle=key=>{if(panel==='edit'){commitScores();closedEditRef.current=true;}setPanel(panel===key?'':key)};
 const total=score(c,weights).toFixed(1);
 const average=(Object.keys(WEIGHTS).reduce((s,k)=>s+Math.max(0,Math.min(100,Number(c.scores?.[k])||0)),0)/6).toFixed(1);
 const fixedPay=fixedAnnualPay(c);
 const editingScores=draftScores||c.scores||{};
 return <article data-company-id={c.id} className={'job-card '+(index===0?'winner':'')}>
 <div className="job-head"><div className="rank-medal">{String(index+1).padStart(2,'0')}</div><div className="job-heading"><h3>{c.name}</h3><p>{cardLabel(c,'role')}</p></div><strong className="job-score">{total}<small>/100</small></strong></div>
 <div className="chip-row"><span className="pill">{c.stage}</span><span className="pill">{cardLabel(c,'track')}</span><span className="pill">{cardLabel(c,'salary')}</span></div>
 <p className="job-route">応募経路：{cardLabel(c,'media')}</p>
 <div className="card-actions">{[['detail','待遇・根拠','detail'],['edit','編集','edit'],['notes','資料・ログ','notes']].map(([key,label,icon])=><button key={key} ref={key==='edit'?editBtnRef:undefined} className={panel===key?'selected':''} aria-expanded={panel===key} onClick={()=>toggle(key)}><Icon name={icon} size={16}/><span>{label}</span>{key==='notes'&&countBadges.length>0&&<span className="ca-counts">{countBadges.map(([name,n])=><span className="ca-count" key={name}>{name} {n}</span>)}</span>}</button>)}</div>
 {panel==='detail'&&<div className="job-extra">
 <section className="score-editor"><div className="score-heading"><div><h4>6つの評価点</h4></div><div className="score-totals" aria-live="polite"><span>総合 <b>{total}</b></span><span>単純平均 <b>{average}</b></span></div></div>
 <div className="scores-grid">{Object.entries(WEIGHTS).map(([key,label])=>{const v=Math.max(0,Math.min(100,Number(c.scores?.[key])||0));return <div className="score-view" key={key}><span>{label}<b>{c.scores?.[key]??50}</b></span><div className="score-bar" role="img" aria-label={`${label} ${v}`}><i style={{width:v+'%'}}/></div></div>})}</div></section>
 {fixedPay&&<div className="detail fixed-pay"><b>固定給のみの年収（残業・賞与なし）</b><p>約{fixedPay.annualMan}万円 ＝（基本給 {fixedPay.base.toLocaleString('ja-JP')}円{fixedPay.allowance>0?`＋固定手当 ${fixedPay.allowance.toLocaleString('ja-JP')}円`:''}）×12か月。</p></div>}
 <div className="detail-grid">{details.map(([key,label])=><div className="detail" key={key}><b>{label}</b><p>{c[key]||(key==='judgement'?c.summary:'')||'未確認'}</p></div>)}</div>
 {Array.isArray(c.link)&&<div className="source-links">{c.link.filter(l=>Array.isArray(l)&&/^https:\/\//.test(l[1]||'')).map(([name,url],i)=><a key={i} href={url} target="_blank" rel="noopener noreferrer">{name} ↗</a>)}</div>}
 {c.note&&<div className="detail personal-note"><b>自分用メモ</b><p>{c.note}</p></div>}</div>}
 {panel==='edit'&&<div className="job-editor">
 <section className="score-editor"><div className="score-heading"><div><h4>6つの評価点</h4></div></div>
 <div className="scores-grid">{Object.entries(WEIGHTS).map(([key,label])=><label key={key}><span>{label}<b>{editingScores[key]??50}</b></span><input aria-label={c.name+' '+label} type="range" min="0" max="100" step="1" value={editingScores[key]??50} onChange={e=>setDraftScores({...editingScores,[key]:Number(e.target.value)})}/></label>)}</div>
 <button className="primary small" onClick={()=>toggle('edit')}>評価を保存して閉じる</button></section>
 <div className="form-grid"><label>会社名<input value={c.name||''} onChange={e=>onUpdate(c.id,{name:e.target.value})}/></label><label>選考状況<select value={c.stage} onChange={e=>onUpdate(c.id,{stage:e.target.value})}>{[...new Set([...STAGES,c.stage])].map(x=><option key={x}>{x}</option>)}</select></label></div>
 <fieldset className="label-fields"><legend>カード用の短い表示名</legend><div className="form-grid">{[['role','職種'],['track','キャリアタグ'],['salary','年収タグ'],['media','応募経路']].map(([key,label])=><label key={key}>{label}<input maxLength={LABEL_LIMITS[key+'Label']} value={c[key+'Label']??cardLabel(c,key)} onChange={e=>onUpdate(c.id,{[key+'Label']:e.target.value})}/></label>)}</div></fieldset>
 <details className="edit-details"><summary>求人条件・評価・出典の全文を編集</summary><div className="form-grid">{details.map(([key,label])=><label key={key} className="full">{label}<textarea rows="3" value={c[key]||''} onChange={e=>onUpdate(c.id,{[key]:e.target.value})}/></label>)}</div></details>
 <label className="stack-label">自分用メモ<textarea rows="4" value={c.note||''} onChange={e=>onUpdate(c.id,{note:e.target.value})}/></label>
 <button className="link-button danger-text" onClick={()=>{if(confirm('この会社と関連する予定を完全削除しますか？'))onRemove(c.id)}}>この企業を削除</button></div>}
 {panel==='notes'&&<CompanyNotes company={c} onUpdate={onUpdate} embedded/>}
 </article>
}
