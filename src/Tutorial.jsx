import React, {useState, useEffect, useLayoutEffect, useRef} from 'react';

const STEPS=[
 {target:null, title:'ようこそ、キャリア選択ラボへ', body:<>
   <p>はじめまして。キャリア選択ラボは、転職活動の情報を「自分だけのデータ」で整理するための作業場です。</p>
   <p>最初にお伝えすると、<b>登録やログインは不要です</b>。入力したデータは、まずこの端末の中に保存されます。ログインは任意で、あとからでも大丈夫ですので、安心して始めてください。</p>
   <ul className="tour-list">
    <li><b>候補の整理</b>：気になる会社を登録して、選考の進み具合や待遇をカードで管理します</li>
    <li><b>評価とランキング</b>：会社ごとに点数を付けて、自分の基準で順位を付けます</li>
    <li><b>2社の比較</b>：条件や仕事内容を、同じ項目で横に並べて見比べます</li>
    <li><b>想定問答</b>：聞かれそうな質問と、回答のメモを会社ごとに用意します</li>
    <li><b>資料・ログ</b>：求人資料や面接の記録、連絡メモを会社ごとに残します</li>
   </ul></>},
 {target:'.welcome', title:'まずは「今日」タブから', body:<p>ここがホーム画面です。候補の会社の数、いま面接・結果待ちの会社数、まだ終わっていない予定の件数がまとめて見られます。「今日は何をすればいいかな」と思ったら、まずここを開いてみてください。</p>},
 {target:'#all-events', title:'予定と締切を登録しましょう', body:<p>面接の日程や返信の締切は、ここに登録します。登録した予定は日付の近い順に並び、期限を過ぎると赤く表示されるので、うっかり忘れを防げます。「＋ 予定を追加」から、いつでも追加や編集ができます。その下の「選考ステータスを素早く更新」では、各社の進み具合もここから変えられます。</p>},
 {target:'.bottom-nav', title:'画面の切り替えは下のタブから', body:<>
   <p>画面の下にあるタブで、主な画面を行き来します。</p>
   <ul className="tour-list">
    <li><b>候補</b>：会社の一覧とランキング。会社の追加や評価はここです</li>
    <li><b>比較</b>：2社、または全社を同じ項目で見比べます</li>
    <li><b>面接</b>：想定問答（聞かれそうな質問と回答メモ）の置き場です</li>
    <li><b>設定</b>：データの保存、テーマ、ログインなどはこちらです</li>
   </ul></>},
 {target:null, samples:true, title:'会社カードと「評価」の付け方', body:<>
   <p>「候補」タブでは、会社ごとにカードが並びます。カードには、選考の進み具合、待遇、仕事内容などがまとまっています。</p>
   <p>各社には6つの観点で「評価」を付けられます。評価を動かせるのは、カードの<b>「編集」を開いている間だけ</b>です（見ているときに誤って触ってしまわないための仕組みです）。編集を閉じると、その評価をもとにしたランキングに反映されます。ランキングの並び順は、「専門性重視」などの重み付けの切り替えでも変わります。</p>
   <p>いま画面には、練習用の<b>サンプル企業</b>が入っています。本物のデータではないので、気軽に触って試してみてください。サンプルは、設定画面からいつでもまとめて消せます。</p></>},
 {target:null, title:'2社を比べてみましょう', body:<p>気になる会社が2社あったら、「比較」タブで同じ項目を横に並べて見比べられます。年収や休み、仕事内容などを揃えて見ることで、「なんとなく良さそう」から一歩進んで、自分の基準で比べられるようになります。迷ったときの判断材料として使ってみてください。</p>},
 {target:null, title:'想定問答と、資料・ログ', body:<>
   <p>「面接」タブには、想定問答を用意できます。聞かれそうな質問と、答え方のメモです。本番前に目を通しておくだけでも、落ち着いて臨めます。</p>
   <p>また、各社のカードにある「資料・ログ」には、求人資料（PDFや画像）や面接の記録、エージェントとの連絡メモを残せます。面接が終わった直後にメモしておくと、あとで会社を比べたり振り返ったりするときに、とても役立ちます。</p></>},
 {target:null, title:'データの保存と、任意のログイン', body:<>
   <p>データはこの端末に自動で保存されます。大事な節目では、設定画面の「バックアップ保存」からJSONファイルとして書き出しておくと、さらに安心です。</p>
   <p><b>ログインは任意です。</b>スマホとPCの両方で使いたい場合だけ、設定画面からログインしてください。ログインするとデータがクラウド（インターネット上の保管場所）に同期されて、別の端末でも同じ内容が見られます。ログインしなくても、機能はすべて使えます。</p>
   <p>このサイトは、ブラウザのメニューから「ホーム画面に追加」すると、アプリのように開けるようにもなります。</p>
   <p>準備はこれでおしまいです。それでは、はじめましょう。</p></>},
];

export default function Tutorial({onClose, onInsertSamples, samplesInserted}){
 const [steps]=useState(()=>STEPS.filter(s=>!s.target||document.querySelector(s.target)));
 const [index,setIndex]=useState(0);
 const [rect,setRect]=useState(null);
 const [cardPos,setCardPos]=useState(null);
 const [inserted,setInserted]=useState(samplesInserted);
 const cardRef=useRef(null);
 const step=steps[Math.min(index,steps.length-1)]||STEPS[0];
 const isLast=index>=steps.length-1;

 useEffect(()=>{
   const prev=document.body.style.overflow;
   document.body.style.overflow='hidden';
   const onKey=e=>{
     if(e.key==='Escape')onClose();
     if(e.key==='ArrowRight')setIndex(i=>Math.min(i+1,steps.length-1));
     if(e.key==='ArrowLeft')setIndex(i=>Math.max(i-1,0));
   };
   window.addEventListener('keydown',onKey);
   return()=>{document.body.style.overflow=prev;window.removeEventListener('keydown',onKey)};
 },[onClose,steps.length]);

 const measure=()=>{
   if(!step.target){setRect(null);return}
   const el=document.querySelector(step.target);
   if(!el){setIndex(i=>Math.min(i+1,steps.length-1));return}
   const r=el.getBoundingClientRect();
   setRect({top:r.top,left:r.left,width:r.width,height:r.height});
 };
 useLayoutEffect(()=>{
   if(step.target){
     const el=document.querySelector(step.target);
     if(el){el.scrollIntoView({block:'center',behavior:'auto'});}
   }
   const raf=requestAnimationFrame(()=>measure());
   const t=setTimeout(()=>measure(),80);
   return()=>{cancelAnimationFrame(raf);clearTimeout(t)};
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[index,step.target]);
 useEffect(()=>{
   const onResize=()=>measure();
   window.addEventListener('resize',onResize);
   return()=>window.removeEventListener('resize',onResize);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[index,step.target,steps.length]);

 useLayoutEffect(()=>{
   const card=cardRef.current;
   if(!card){return}
   if(!rect){setCardPos(null);return}
   const w=card.offsetWidth,h=card.offsetHeight,vw=window.innerWidth,vh=window.innerHeight,gap=14,pad=12;
   let top=rect.top+rect.height+gap;
   if(top+h>vh-pad)top=rect.top-h-gap;
   if(top<pad)top=Math.max(pad,Math.min(rect.top+rect.height+gap,vh-h-pad));
   const left=Math.max(pad,Math.min(rect.left,vw-w-pad));
   setCardPos({top,left});
 },[rect,index,inserted]);

 const insert=()=>{onInsertSamples();setInserted(true);};
 const spot=rect?{top:rect.top-6,left:rect.left-6,width:rect.width+12,height:rect.height+12}:null;

 return <div className={'tour-overlay'+(rect?' has-spot':'')} role="dialog" aria-modal="true" aria-label="使い方チュートリアル">
  <div className="tour-blocker"/>
  {spot&&<div className="tour-spot" style={spot} aria-hidden="true"/>}
  <div ref={cardRef} className={'tour-card '+(rect?'anchored':'centered')} style={cardPos?{top:cardPos.top,left:cardPos.left}:undefined}>
   <div className="tour-meta"><span className="eyebrow">{index+1} / {steps.length}</span><button className="link-button" onClick={onClose}>スキップ</button></div>
   <div className="tour-progress" aria-hidden="true"><span style={{width:((index+1)/steps.length*100)+'%'}}/></div>
   <h2>{step.title}</h2>
   <div className="tour-body">{step.body}</div>
   {step.samples&&<button className="subtle" disabled={inserted} onClick={insert}>{inserted?'サンプル企業を追加しました':'サンプル企業を入れてみる'}</button>}
   <div className="tour-actions">
    <button className="link-button" onClick={onClose}>あとで見る</button>
    <span className="tour-nav">
     <button className="subtle" disabled={index===0} onClick={()=>setIndex(i=>Math.max(i-1,0))}>前へ</button>
     {isLast?<button className="primary" onClick={onClose}>はじめる</button>:<button className="primary" onClick={()=>setIndex(i=>Math.min(i+1,steps.length-1))}>次へ</button>}
    </span>
   </div>
   <p className="tiny">このチュートリアルは、設定画面の「使い方チュートリアルを見る」からいつでも開き直せます。</p>
  </div>
 </div>;
}
