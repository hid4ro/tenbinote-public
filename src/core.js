export const WEIGHTS = {
  portable: '持ち運べる専門性',
  fit: '経験・関心との相性',
  feasibility: '入社の現実性',
  pay: '待遇の納得度',
  wlb: '働き方',
  freedom: '特定商材への依存の小ささ'
};
export const PRESETS = {
  default: { label:'自分の希望', weights:{portable:30,fit:25,feasibility:20,pay:10,wlb:7,freedom:8} },
  skills: { label:'専門性重視', weights:{portable:42,fit:20,feasibility:13,pay:7,wlb:5,freedom:13} },
  realistic: { label:'内定現実性重視', weights:{portable:18,fit:25,feasibility:34,pay:12,wlb:6,freedom:5} },
  life: { label:'待遇・生活重視', weights:{portable:17,fit:12,feasibility:13,pay:33,wlb:22,freedom:3} }
};
export const STAGES = ['検討中','書類選考','適性検査','適性検査・結果待ち','一次面接','一次面接・結果待ち','二次面接','二次面接・結果待ち','最終面接','最終・結果待ち','内定','選考終了'];
export const ENDED_STAGE = STAGES.at(-1);
export const END_REASONS = ['不採用', '辞退', '内定承諾'];

export function selectionStagePatch(stage, endReason = '') {
  return {stage, endReason: stage === ENDED_STAGE && END_REASONS.includes(endReason) ? endReason : ''};
}
/** 会社と、その会社に紐づく予定・想定問答・回答メモをまとめて取り除く。 */
export function withoutCompany(work, company) {
  return {...work,
    companies: work.companies.filter(item => item.id !== company.id),
    events: work.events.filter(item => item.companyId ? item.companyId !== company.id : item.title !== company.name),
    interviewDecks: work.interviewDecks.filter(item => (item.companyId || item.id) !== company.id),
    answerNotes: Object.fromEntries(Object.entries(work.answerNotes).filter(([key]) => !key.startsWith(company.id + ':'))),
  };
}
export const DEADLINE_LABEL = '書類締切';
/** 会社の未完了の書類締切のうち、いちばん早いもの。なければ null。 */
export function companyDeadline(events, company) {
  return events
    .filter(item => !item.done && item.label === DEADLINE_LABEL && item.date &&
      (item.companyId ? item.companyId === company.id : item.title === company.name))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'))[0] || null;
}
/** 会社の書類締切を入れる・変える・消す（日付が空なら消す）。予定の一覧と同じデータを使う。 */
export function setCompanyDeadline(work, company, date, time = '') {
  const current = companyDeadline(work.events, company);
  if (current) {
    return {...work, events: date
      ? work.events.map(item => item.id === current.id ? {...item, date, time} : item)
      : work.events.filter(item => item.id !== current.id)};
  }
  if (!date) return work;
  return {...work, events: [...work.events,
    {id: makeId(), companyId: company.id, title: company.name, label: DEADLINE_LABEL, date, time, description: '', prep: [], done: false}]};
}
/** 締切日まであと何日か（今日は0、過ぎていれば負）。日付だけで数える。 */
export function daysUntil(date, today = todayLocal()) {
  const toDay = value => { const [y, m, d] = value.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
  return toDay(date) - toDay(today);
}
/** 一覧に出す締切の文言。締切がなければ null。3日以内と期限切れは soon。 */
export function deadlineSummary(events, company, today = todayLocal()) {
  const deadline = companyDeadline(events, company);
  if (!deadline) return null;
  const days = daysUntil(deadline.date, today);
  const left = days < 0 ? '期限切れ' : days === 0 ? '今日まで' : `あと${days}日`;
  return {text: `${DEADLINE_LABEL} ${formatDate(deadline.date, deadline.time)}・${left}`, soon: days <= 3};
}
/** 締切が近い会社を先に、締切のない会社はそのままの順で後ろに並べる。 */
export function sortByDeadline(companies, events) {
  const withDeadline = companies.map((company, index) => ({company, index, deadline: companyDeadline(events, company)}));
  return withDeadline.sort((a, b) => {
    if (a.deadline && b.deadline) return a.deadline.date.localeCompare(b.deadline.date) || (a.deadline.time || '99').localeCompare(b.deadline.time || '99') || a.index - b.index;
    if (a.deadline || b.deadline) return a.deadline ? -1 : 1;
    return a.index - b.index;
  }).map(item => item.company);
}
export const THEMES = ['system','light','dark'];
export function normalizeTheme(value){return THEMES.includes(value)?value:'system';}
export function resolveTheme(setting, prefersDark){
  const theme=normalizeTheme(setting);
  return theme==='system'?(prefersDark?'dark':'light'):theme;
}
export const EMPTY = {
  schemaVersion:1, companies:[], events:[], interviewDecks:[],
  settings:{weights:{...PRESETS.default.weights}, currentSalary:0, acceptSalary:0, memo:'', theme:'system'}
};
const DELETED = new Set(['lakeel','hyperion']);
export function parseImportJson(text) {
  try { return JSON.parse(text); }
  catch { throw new Error('JSONとして読めませんでした。最初の { から最後の } までをそのまま貼ってください。'); }
}

export function normalize(input) {
  if (!input || typeof input!=='object' || !Array.isArray(input.companies)) throw new Error('対応していないJSON形式です。');
  if (input.companies.length>300) throw new Error('候補企業が多すぎます。');
  const companies=input.companies.filter(c=>c && c.id && !DELETED.has(c.id) && !c.archived).map(c=>({
    ...c, id:String(c.id), name:String(c.name||'会社名未入力'), stage:String(c.stage||'検討中'),
    scores:{...Object.fromEntries(Object.keys(WEIGHTS).map(k=>[k,50])), ...(c.scores||{})},
    note:String(c.note||''), favorite:!!c.favorite
  }));
  const events=(Array.isArray(input.events)?input.events:[]).filter(Boolean).map(e=>({
    ...e,id:String(e.id||makeId()),title:String(e.title||e.company||''),label:String(e.label||e.kind||'予定'),
    date:String(e.date||''),time:String(e.time||''),description:String(e.description||''),done:!!e.done
  }));
  const interviewDecks=(Array.isArray(input.interviewDecks)?input.interviewDecks:[]).filter(Boolean);
  const settings={...EMPTY.settings,...(input.settings||{}),weights:{...EMPTY.settings.weights,...(input.settings?.weights||{})},theme:normalizeTheme(input.settings?.theme)};
  return {schemaVersion:1,companies,events,interviewDecks,settings};
}
export function makeId(){return typeof crypto!=='undefined' && crypto.randomUUID?crypto.randomUUID():`id-${Date.now()}-${Math.random().toString(36).slice(2)}`;}
export function score(company, weights){
  const keys=Object.keys(WEIGHTS),total=keys.reduce((sum,k)=>sum+Math.max(0,Number(weights[k])||0),0);
  return total?keys.reduce((sum,k)=>sum+Math.max(0,Math.min(100,Number(company.scores?.[k])||0))*Math.max(0,Number(weights[k])||0),0)/total:0;
}
export function sortedCompanies(companies, weights){return [...companies].sort((a,b)=>score(b,weights)-score(a,weights));}
export function formatDate(date, time='') {
  if(!date)return '日程未入力';
  const [y,m,d]=date.split('-').map(Number);
  const w=new Date(y,m-1,d).toLocaleDateString('ja-JP',{weekday:'short'});
  return `${m}/${d}（${w}）${time?' '+time:''}`;
}
export function todayLocal(){ const n=new Date();return `${n.getFullYear()}-${String(n.getMonth()+1).padStart(2,'0')}-${String(n.getDate()).padStart(2,'0')}`; }
export function isPast(e){return !!e.date && (e.date<todayLocal() || (e.date===todayLocal() && e.time && e.time<new Date().toTimeString().slice(0,5)));}
export function nextEvents(events){return [...events].filter(e=>!e.done).sort((a,b)=>(a.date||'9999') .localeCompare(b.date||'9999') || (a.time||'99').localeCompare(b.time||'99'));}
export function eventDateTime(e){
  if(!e || !e.date)return null;
  const [y,m,d]=String(e.date).split('-').map(Number);
  if(!y || !m || !d)return null;
  const timeStr=String(e.time||'');
  const [hh,mm]=timeStr.split(':').map(Number);
  const hasTime=timeStr.includes(':')&&Number.isFinite(hh);
  return new Date(y,m-1,d,hasTime?hh:23,hasTime&&Number.isFinite(mm)?mm:59);
}
export function urgentEvents(events, now=new Date(), withinHours=48){
  const limit=now.getTime()+withinHours*3600*1000;
  return (Array.isArray(events)?events:[]).filter(e=>{
    if(!e || e.done)return false;
    const t=eventDateTime(e);
    return t && t.getTime()<=limit;
  }).sort((a,b)=>eventDateTime(a).getTime()-eventDateTime(b).getTime());
}
export function downloadJson(filename, data) {
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
  const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
