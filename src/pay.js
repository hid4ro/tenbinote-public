// 待遇テキストから「基本給＋固定手当だけ」の年収を推定する。
// 残業代・賞与は含めない。読み取れない場合は null を返し、無理に表示しない。
const normalizeDigits=s=>String(s||'').replace(/[０-９]/g,ch=>String.fromCharCode(ch.charCodeAt(0)-0xFEE0)).replace(/[,，、\s]/g,'');

export function parseAmountYen(text){
  if(text==null)return null;
  const m=normalizeDigits(text).match(/([0-9]+(?:\.[0-9]+)?)(万円|円)/);
  if(!m)return null;
  const v=parseFloat(m[1]);
  if(!Number.isFinite(v))return null;
  return m[2]==='万円'?Math.round(v*10000):Math.round(v);
}

function amountAfter(text, keyword, windowSize=40){
  if(!text)return null;
  const idx=String(text).indexOf(keyword);
  if(idx<0)return null;
  return parseAmountYen(String(text).slice(idx,idx+windowSize));
}

const ALLOWANCE_KEYS=['住宅手当','食事手当','地域手当','家族手当','資格手当','固定手当','一律手当'];

export function fixedAnnualPay(company){
  if(!company || typeof company!=='object')return null;
  let base=null;
  for(const text of [company.monthly, company.salary, company.fixed]){
    const v=amountAfter(text,'基本給');
    if(v && v>=30000 && v<=3000000){base=v;break;}
  }
  if(!base)return null;
  let allowance=0;
  const found=[];
  for(const key of ALLOWANCE_KEYS){
    for(const text of [company.housing, company.fixed, company.monthly]){
      const v=amountAfter(text,key,30);
      if(v && v>0 && v<=500000){allowance+=v;found.push(key);break;}
    }
  }
  if(!found.length){
    for(const text of [company.housing, company.fixed, company.monthly]){
      if(!text)continue;
      const m=normalizeDigits(text).match(/一律([0-9]+)円/);
      if(m){allowance+=Number(m[1]);found.push('一律手当');break;}
    }
  }
  const monthlyTotal=base+allowance;
  return {base, allowance, allowances:found, monthly:monthlyTotal, annual:monthlyTotal*12, annualMan:Math.round(monthlyTotal*12/10000)};
}
