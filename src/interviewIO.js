export const blankQuestion=()=>({q:'新しい質問',head:'',keys:[],flow:'',ans:'',warn:''});
export const isFav=q=>!!q&&q.fav===true;
export const countFavs=questions=>(Array.isArray(questions)?questions:[]).reduce((n,q)=>n+(isFav(q)?1:0),0);
export function toggleFavQuestion(questions,index){
 return (Array.isArray(questions)?questions:[]).map((q,i)=>{
  if(i!==index)return q;
  const next={...q};
  if(isFav(next))delete next.fav;else next.fav=true;
  return next;
 });
}
export function filterQuestionEntries(questions,{query='',favOnly=false}={}){
 const needle=String(query||'').toLowerCase();
 return (Array.isArray(questions)?questions:[]).map((q,i)=>({q,i})).filter(({q})=>{
  if(favOnly&&!isFav(q))return false;
  if(!needle)return true;
  return [q.q,q.head,q.ans,...(q.keys||[])].join(' ').toLowerCase().includes(needle);
 });
}
const interviewLabels = {head: '要点', flow: '話す順番', ans: '回答全文', warn: '注意'};
export function parseInterview(input){
 if(input?.format!=='career-interview'||input.version!==1||!Array.isArray(input.questions)||input.questions.length>200)throw new Error('想定問答専用JSON（career-interview / version: 1）を選んでください。');
 return input.questions.map((q,i)=>{
  if(!q||typeof q.q!=='string'||!q.q.trim())throw new Error(`${i+1}件目の質問を入力してください。`);
  if(!Array.isArray(q.keys)||q.keys.some(k=>typeof k!=='string'))throw new Error(`${i+1}件目のキーワードは文字列の配列にしてください。`);
  for(const k of ['head','flow','ans','warn'])if(q[k]!=null&&typeof q[k]!=='string')throw new Error(`${i+1}件目の${interviewLabels[k]}は文字列にしてください。`);
  if(q.fav!=null&&typeof q.fav!=='boolean')throw new Error(`${i+1}件目のお気に入りは真偽値にしてください。`);
  return {q:q.q,head:q.head||'',keys:q.keys,flow:q.flow||'',ans:q.ans||'',warn:q.warn||'',...(q.fav?{fav:true}:{})};
 });
}
export const interviewFile=(company,questions)=>({format:'career-interview',version:1,company:{id:company?.id||'',name:company?.name||''},questions});
export function aiTemplate(company){return {...interviewFile(company,[blankQuestion()]),instructions:'このJSONのcompanyと下記contextを参考に、この企業の想定問答を作成してください。formatとversionとcompanyは変更せず、questionsだけを編集し、有効なJSONのみ返してください。各質問はq（質問）、head（要点）、keys（短いキーワードの配列）、flow（話す順番）、ans（回答全文）、warn（注意事項）を文字列／配列で埋めてください。特に重要な質問には fav: true（お気に入りマーク）を付けられます。経歴・実績・企業情報を捏造せず、不明点は要確認と記載してください。',context:{role:company?.role||'',work:company?.work||'',training:company?.training||'',source:company?.source||'',evidence:company?.evidence||'',verify:company?.verify||'',candidateBackground:'ここに自分の経歴・実績・転職理由を追記してください。'}};}
