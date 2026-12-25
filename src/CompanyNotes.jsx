import CompanyFiles from './CompanyFiles.jsx';
import React,{useState,useRef} from 'react';
import {makeId,todayLocal} from './core.js';
const KINDS=['面接ログ','求人資料','企業資料','連絡メモ','その他メモ'];
async function copyToClipboard(text){
try{await navigator.clipboard.writeText(text);return true;}
catch{
try{const ta=document.createElement('textarea');ta.value=text;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();const ok=document.execCommand('copy');ta.remove();return ok;}catch{return false;}
}
}
const recordText=n=>`${n.title||'無題'}（${n.date||'日付なし'}）\n${n.body||''}`;
export default function CompanyNotes({company,onUpdate,embedded=false}){
const [open,setOpen]=useState(false),[draft,setDraft]=useState(null),[copied,setCopied]=useState('');
const timer=useRef(null);
const notes=Array.isArray(company.records)?company.records:[];
const sorted=[...notes].sort((a,b)=>(b.date||'').localeCompare(a.date||''));
const markCopied=key=>{setCopied(key);clearTimeout(timer.current);timer.current=setTimeout(()=>setCopied(''),2200);};
const copyOne=async n=>{if(await copyToClipboard(recordText(n)))markCopied(n.id);};
const copyAll=async()=>{const text=`${company.name} の記録（全${sorted.length}件）\n\n`+sorted.map(recordText).join('\n\n---\n\n');if(await copyToClipboard(text))markCopied('all');};
const newDraft=kind=>setDraft({id:makeId(),title:'',kind,date:todayLocal(),body:''});
const save=e=>{e.preventDefault();const record={...draft,date:new FormData(e.currentTarget).get('date'),updatedAt:new Date().toISOString()};onUpdate(company.id,{records:notes.some(n=>n.id===record.id)?notes.map(n=>n.id===record.id?record:n):[...notes,record]});setDraft(null)};
return <div className="company-records">{!embedded&&<button className="subtle wide" onClick={()=>setOpen(!open)}>{open?'資料・面接ログを閉じる':`資料・面接ログ（テキスト記録 ${notes.length}件）`}</button>}{(open||embedded)&&<div className="records-content"><div className="records-columns"><div className="records-col records-col-files"><CompanyFiles key={company.id} companyId={company.id}/></div><div className="records-col records-col-notes"><h4 className="records-notes-heading">テキスト記録 <span className="muted">{notes.length}件</span></h4><div className="button-row record-actions"><button className="primary" onClick={()=>newDraft('面接ログ')}>＋ 記録を追加</button><button className="subtle" onClick={()=>newDraft('連絡メモ')}>＋ 連絡メモを追加</button>{notes.length>0&&<button className="subtle" onClick={copyAll}>{copied==='all'?'コピーしました ✓':'全記録をコピー'}</button>}</div>
{draft&&<form className="form-grid record-editor" onSubmit={save}><label>種類<select value={draft.kind} onChange={e=>setDraft({...draft,kind:e.target.value})}>{KINDS.map(k=><option key={k}>{k}</option>)}</select></label><label>記録日<input name="date" type="date" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label><label className="full">記録のタイトル<input required maxLength="200" value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})} placeholder={draft.kind==='連絡メモ'?'例：担当者へ面接の感想を送信':''}/></label><label className="full">資料・ログの本文<textarea required maxLength="200000" rows="12" value={draft.body} onChange={e=>setDraft({...draft,body:e.target.value})} placeholder={draft.kind==='連絡メモ'?'誰に・いつ・何を送ったかを貼り付け／記入':'資料の文章・面接の文字起こし・URLなどを貼り付け'}/></label><div className="button-row full"><button className="primary" type="submit">記録を保存</button><button type="button" className="subtle" onClick={()=>setDraft(null)}>キャンセル</button></div></form>}
{sorted.map(n=><details className="record-item" key={n.id}><summary><span className="pill">{n.kind}</span> {n.title}<small>{n.date}</small></summary><div className="record-body">{n.body}</div><div className="button-row"><button className="subtle" onClick={()=>copyOne(n)}>{copied===n.id?'コピーしました ✓':'この記録をコピー'}</button><button className="subtle" onClick={()=>setDraft({...n})}>記録を編集</button><button className="link-button danger-text" onClick={()=>{if(confirm('この記録を削除しますか？'))onUpdate(company.id,{records:notes.filter(x=>x.id!==n.id)})}}>削除</button></div></details>)}</div></div></div>}</div>
}
