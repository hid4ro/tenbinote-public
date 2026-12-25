import React,{useState,useEffect} from 'react';
import {score,sortedCompanies} from './core.js';
import {cardLabel} from './cardLabels.js';
export default function Compare({work}){
 const companies=sortedCompanies(work.companies,work.settings.weights);
 const [mode,setMode]=useState(()=>window.matchMedia('(min-width:900px)').matches?'all':'pair');
 const [aid,setAid]=useState(companies[0]?.id||''),[bid,setBid]=useState(companies[1]?.id||'');
 const [includeEnded,setIncludeEnded]=useState(true),[full,setFull]=useState(false);
 // v59: 全社比較の表の内側幅は、CSSの列幅と一致させるために画面幅で切り替える。
 // 899px境は styles.css の @media(max-width:899px) と同じ。幅が変わって再描画されても
 // mode/aid/bid/full/includeEnded の state は保持され、比較モードや比較相手は保たれる。
 const [narrow,setNarrow]=useState(()=>window.matchMedia('(max-width:899px)').matches);
 useEffect(()=>{const mq=window.matchMedia('(max-width:899px)');const on=()=>setNarrow(mq.matches);mq.addEventListener('change',on);return ()=>mq.removeEventListener('change',on);},[]);
 const labelW=narrow?95:125,colW=narrow?190:230;
 const a=companies.find(c=>c.id===aid)||companies[0],b=companies.find(c=>c.id===bid)||companies[1];
 const selected=mode==='all'?companies.filter(c=>includeEnded||c.stage!=='選考終了'):[a,b].filter(Boolean);
 const salaryText=c=>(full?c.salary:cardLabel(c,'salary'))||'';
 const fields=[['総合評価',c=>score(c,work.settings.weights).toFixed(1)+' /100'],['選考状況',c=>c.stage],['職種',c=>full?c.role:cardLabel(c,'role')],['応募経路',c=>full?c.media:cardLabel(c,'media')],['年収',salaryText],['月給',c=>c.monthly],['残業',c=>c.overtime],['休日',c=>c.holiday],['勤務時間',c=>c.hours],['仕事内容',c=>c.work],['研修・育成',c=>c.training],['経験につながること',c=>c.three],['評価・判断',c=>c.judgement||c.summary],['懸念点',c=>c.issue||c.risk],['確認事項',c=>c.verify],['自分用メモ',c=>c.note]];
 return <div className="content-stack compare-page"><div className="page-heading"><span className="eyebrow">COMPANY COMPARISON</span><h1>企業を比較</h1></div><div className="panel compare-controls"><div className="segmented"><button className={mode==='pair'?'active':''} onClick={()=>setMode('pair')}>2社を比較</button><button className={mode==='all'?'active':''} onClick={()=>setMode('all')}>全社を比較</button></div><label className="check"><input type="checkbox" checked={full} onChange={e=>setFull(e.target.checked)}/>長い項目も全文表示</label>{mode==='all'&&<label className="check"><input type="checkbox" checked={includeEnded} onChange={e=>setIncludeEnded(e.target.checked)}/>選考終了も含める</label>}
 {mode==='pair'&&<div className="compare-choose"><label>会社A<select value={a?.id||''} onChange={e=>setAid(e.target.value)}>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><span className="versus">VS</span><label>会社B<select value={b?.id||''} onChange={e=>setBid(e.target.value)}>{companies.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>}</div>
 {!selected.length?<div className="empty">候補を登録すると比較できます。</div>:mode==='pair'?<><p className="tiny">2社を表示</p><div className="comparison compare-pair" role="table" aria-label="2社の比較">
 <div className="comparison-row head" role="row"><div className="compare-label" role="columnheader">比較項目</div>{selected.map((c,i)=><div className="compare-val company-name" role="columnheader" key={c.id+'-'+i}><span className="tiny">{i+1}</span><strong>{c.name}</strong></div>)}</div>
 {fields.map(([label,fn])=><div className="comparison-row" role="row" key={label}><div className="compare-label" role="rowheader">{label}</div>{selected.map((c,i)=><div className="compare-val" role="cell" key={c.id+'-'+i}>{String(fn(c)||'未確認')}</div>)}</div>)}
 </div></>:<><p className="tiny">{selected.length}社を表示</p><div className={'comparison-scroll '+(full?'full-text':'')} tabIndex="0" role="region" aria-label="企業比較表"><table className="comparison-table" style={{width:labelW+selected.length*colW,minWidth:"100%"}}><thead><tr><th scope="col">比較項目</th>{selected.map((c,i)=><th scope="col" key={c.id+'-'+i}><span className="tiny">{i+1}</span><strong>{c.name}</strong></th>)}</tr></thead><tbody>{fields.map(([label,fn])=><tr key={label}><th scope="row">{label}</th>{selected.map((c,i)=><td key={c.id+'-'+i}><div className="cell-text">{String(fn(c)||'未確認')}</div></td>)}</tr>)}</tbody></table></div></>}</div>
}
