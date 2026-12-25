import React,{useState,useEffect,useRef,useCallback} from 'react';
import {supabase} from './cloud.js';
import {createAttachmentStore,FILE_ACCEPT,fileKind} from './attachments.js';
import Icon from './Icon.jsx';
import {useBackLayer} from './backNav.js';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
const store=createAttachmentStore(supabase);
export async function countAttachments(companyId){
 if(!supabase)return null;
 try{return (await store.list(companyId)).length;}catch{return null;}
}
const sizeLabel=n=>n>=1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';

function PdfViewer({blob, onError}){
 const canvasRef = useRef(null);
 const [doc, setDoc] = useState(null);
 const [page, setPage] = useState(1);

 useEffect(() => {
  let cancelled = false;
  let task;
  async function load() {
   try {
    const pdfjs = await import('pdfjs-dist');
    const data = await blob.arrayBuffer();
    if (cancelled) return;
    pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
    task = pdfjs.getDocument({data});
    const document = await task.promise;
    if (!cancelled) setDoc(document);
   } catch {
    if (!cancelled) onError('PDFを読み込めませんでした。ダウンロードして確認してください。');
   }
  }
  load();
  return () => { cancelled = true; void task?.destroy().catch(() => {}); };
 }, [blob, onError]);

 useEffect(() => {
  if (!doc) return;
  let cancelled = false;
  let task;
  async function render() {
   try {
    const pdfPage = await doc.getPage(page);
    const canvas = canvasRef.current;
    if (cancelled || !canvas) return;
    const base = pdfPage.getViewport({scale: 1});
    const viewport = pdfPage.getViewport({scale: Math.min(2.5, canvas.parentElement.clientWidth / base.width)});
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    task = pdfPage.render({canvas, viewport});
    await task.promise;
   } catch {
    if (!cancelled) onError('ページを描画できませんでした。');
   }
  }
  render();
  return () => { cancelled = true; task?.cancel(); };
 }, [doc, page, onError]);

 return <div className="pdf-viewer">
  <div className="button-row">
   <button className="action compact secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>前のページ</button>
   <span>{doc ? `${page} / ${doc.numPages} ページ` : '読み込み中…'}</span>
   <button className="action compact secondary" disabled={!doc || page >= doc.numPages} onClick={() => setPage(page + 1)}>次のページ</button>
  </div>
  <canvas ref={canvasRef} aria-label="PDFのプレビュー" />
 </div>;
}

function ImagePreview({blob,displayName}){
 const [url,setUrl]=useState('');
 useEffect(()=>{const u=URL.createObjectURL(blob);setUrl(u);return()=>URL.revokeObjectURL(u);},[blob]);
 return url?<img className="file-preview-image" src={url} alt={displayName+' のプレビュー'}/>:<p className="small muted">読み込み中…</p>;
}

function TextPreview({blob,onError}){
 const [text,setText]=useState(null);
 useEffect(()=>{let cancelled=false;(async()=>{try{const value=await blob.text();if(!cancelled)setText(value);}catch{if(!cancelled)onError('テキストを読み込めませんでした。ダウンロードして確認してください。');}})();return()=>{cancelled=true;};},[blob]);
 return text===null?<p className="small muted">読み込み中…</p>:<pre className="file-preview-text">{text}</pre>;
}

/** @param {{companyId: string, storage?: Pick<typeof store, 'list' | 'upload' | 'download' | 'remove'>, enabled?: boolean, title?: string, unavailable?: string, synced?: boolean}} props */
export default function CompanyFiles({companyId,storage=store,enabled=!!supabase,synced=storage===store,title='添付ファイル',unavailable='添付にはクラウドへのログインが必要です。'}){
 const [files,setFiles]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[viewer,setViewer]=useState(null);
 useBackLayer('file:'+companyId,!!viewer,()=>setViewer(null));
 const picker=useRef(null),alive=useRef(false),request=useRef(0),lock=useRef(false);
 const refresh=useCallback(async()=>{const seq=++request.current;setLoading(true);try{const list=await storage.list(companyId);if(alive.current&&seq===request.current){setFiles(list);setError('');}}catch{if(alive.current&&seq===request.current)setError('添付一覧を取得できません。通信状態を確認して再読み込みしてください。');}finally{if(alive.current&&seq===request.current)setLoading(false);}},[companyId,storage]);
 useEffect(()=>{alive.current=true;if(enabled)refresh();else setLoading(false);const onFocus=()=>{if(!lock.current&&enabled)refresh();};window.addEventListener('focus',onFocus);return()=>{alive.current=false;request.current++;window.removeEventListener('focus',onFocus);};},[enabled,refresh]);
 const run=async(label,action)=>{if(lock.current)return;lock.current=true;setBusy(label);setError('');setMessage('');try{await action();}catch(e){if(alive.current)setError(e?.message?.includes('20MB')||e?.message?.includes('形式')||e?.message?.includes('空の')||e?.message?.includes('長すぎ')?e.message:'処理できませんでした。通信状態とログイン状態を確認して再試行してください。');}finally{lock.current=false;if(alive.current)setBusy('');}};
 const upload=e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;run('アップロード中…',async()=>{await storage.upload(companyId,file);if(alive.current){setMessage('添付を保存しました。');await refresh();}});};
 const download=f=>run('ダウンロード中…',async()=>{const blob=await storage.download(companyId,f.name);const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=f.displayName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);if(alive.current)setMessage('ダウンロードを開始しました。');});
 const openFile=f=>{const kind=fileKind(f.displayName);if(kind==='other')return;run('読み込み中…',async()=>{const blob=await storage.download(companyId,f.name);if(alive.current)setViewer({name:f.name,displayName:f.displayName,kind,blob});});};
 const remove=f=>{if(!confirm(`「${f.displayName}」を完全に削除しますか？\n${synced?'他の端末からも開けなくなります。':''}この操作は取り消せません。`))return;run('削除中…',async()=>{await storage.remove(companyId,f.name);if(alive.current){setFiles(list=>list.filter(x=>x.name!==f.name));setViewer(v=>v&&v.name===f.name?null:v);setMessage('添付ファイルを削除しました。');}});};
 return <section className="company-files" aria-label={title}><div className="files-toolbar"><h3>{title} <span className="muted">{files.length}件</span></h3><div className="button-row"><button className="action compact" disabled={!enabled||!!busy} onClick={()=>picker.current.click()}><Icon name="upload" size={15}/> ファイル添付</button><button className="action compact secondary" disabled={!enabled||loading||!!busy} onClick={refresh}>再読み込み</button></div></div>
 <input ref={picker} className="sr-only" tabIndex={-1} type="file" accept={FILE_ACCEPT} onChange={upload} aria-label="添付するファイル" disabled={!enabled||!!busy}/>
 {!enabled&&<p className="small muted">{unavailable}</p>}
 <p className="small" role="status" aria-live="polite">{busy||message||(loading?'添付一覧を読み込み中…':'')}</p>{error&&<p className="error" role="alert">{error}</p>}
 {!loading&&enabled&&!error&&files.length===0&&<p className="empty">添付ファイルはまだありません。</p>}
 {enabled && <ul className="file-list">{files.map(f=>{const kind=fileKind(f.displayName);return <li key={f.name}><div className="file-description"><strong>{f.displayName}</strong><small>{sizeLabel(Number(f.metadata?.size)||0)}{f.created_at?' · '+new Date(f.created_at).toLocaleDateString('ja-JP'):''}</small></div><div className="file-actions">{kind!=='other'&&<button className="action compact" disabled={!!busy} onClick={()=>openFile(f)} aria-label={f.displayName+'をアプリ内で開く'}>開く</button>}<button className="action compact secondary" disabled={!!busy} onClick={()=>download(f)} aria-label={f.displayName+'をダウンロード'}><Icon name="download" size={16}/><span>ダウンロード</span></button><button className="action compact secondary" disabled={!!busy} onClick={()=>remove(f)} aria-label={f.displayName+'を削除'}>削除</button></div></li>})}</ul>}
 {enabled&&viewer&&<div className="file-viewer"><div className="file-viewer-head"><strong>{viewer.displayName}</strong><button className="action compact secondary" onClick={()=>setViewer(null)}>閉じる</button></div>{viewer.kind==='pdf'?<PdfViewer key={viewer.name} blob={viewer.blob} onError={setError}/>:viewer.kind==='text'?<TextPreview blob={viewer.blob} onError={m=>setError(m)}/>:<ImagePreview blob={viewer.blob} displayName={viewer.displayName}/>}</div>}
 </section>;
}
