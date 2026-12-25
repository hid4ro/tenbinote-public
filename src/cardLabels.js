export const LABEL_LIMITS={roleLabel:28,trackLabel:22,salaryLabel:20,mediaLabel:26};
const clean=value=>String(value||'').replace(/\s+/g,' ').trim();
const fit=(value,n)=>Array.from(clean(value)).slice(0,n).join('');
export function cardLabel(company,key){
 const labelKey=key+'Label',limit=LABEL_LIMITS[labelKey]||24;
 if(clean(company[labelKey]))return fit(company[labelKey],limit);
 const raw=clean(company[key]);
 if(!raw)return {role:'職種未確認',track:'キャリア候補',salary:'給与未確認',media:'未確認'}[key];
 if(key==='media'&&/^(?:未確認|不明|記載なし)/.test(raw))return '未確認';
 if(raw.length<=limit)return raw;
 if(key==='salary'){
  const range=raw.match(/(?:年収|年俸)?\s*([\d,]+)\s*万?円?\s*[〜～~－–-]\s*([\d,]+)\s*万円/);
  if(range)return `${range[1]}〜${range[2]}万円`;
  const annual=raw.match(/(?:年収|年俸)\s*([\d,]+)\s*万円/);
  if(annual)return `${annual[1]}万円`;
  return '給与条件は詳細へ';
 }
 if(key==='track'){
  const terms=['ITコンサル','組み込み','通信','クラウド','ネットワーク','インフラ','SaaS','導入支援','PM','SE','営業','運用'];
  const matches=terms.filter(t=>raw.includes(t));
  if(matches.length)return fit(matches.slice(0,3).join('・'),limit);
 }
 const first=raw.split(/[。\n／]/)[0].replace(/（.*$/,'').trim();
 return first.length<=limit?first:({role:'職種の詳細あり',track:'キャリアの詳細あり',media:'応募経路の詳細あり'}[key]||fit(first,limit));
}
