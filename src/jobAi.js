import {isDemo, storageKey} from './mode.js';

export const consentText = '貼った求人票の文章を Cloudflare Workers AI に送ります。Cloudflare は送った内容を保存せず、AI の学習にも使いません。';
const legacyConsentKey = storageKey('tenbin-job-ai-consent');
export const aiAccountSuffix = account => account === null ? 'guest' : 'user:' + account;
const consentKey = account => legacyConsentKey + ':' + aiAccountSuffix(account);
export const workersConsent = 'workers-v2-allow';
export const workersDecline = 'workers-v2-deny';
const validConsent = value => value === workersConsent || value === workersDecline ? value : '';
export const postingLimit = 12000;

const sessionConsent = new Map();
// A guest may be someone else on the same browser next time, so a guest's
// answer lasts only for this browser session. Signed-in answers are kept.
const storeFor = account => account === null ? sessionStorage : localStorage;

export function retireSharedConsent() {
  try {
    localStorage.removeItem(legacyConsentKey);
    localStorage.removeItem(consentKey(null));
  } catch {}
}

export function getConsent(account) {
  if (isDemo || account === undefined) return '';
  if (sessionConsent.has(account)) return sessionConsent.get(account);
  try { return validConsent(storeFor(account).getItem(consentKey(account))); }
  catch { return ''; }
}

export function saveConsent(account, value) {
  if (isDemo || account === undefined) return;
  value = validConsent(value);
  try {
    if (value) storeFor(account).setItem(consentKey(account), value);
    else storeFor(account).removeItem(consentKey(account));
    sessionConsent.delete(account);
  } catch {
    sessionConsent.set(account, value);
  }
}

export function postingAiAction(account, getAiAccount, allow = false) {
  if (isDemo || account === undefined || account !== getAiAccount()) return;
  if (allow) saveConsent(account, workersConsent);
  const consent = getConsent(account);
  if (!consent) return 'ask';
  if (consent === workersConsent) return 'send';
}

export async function organizePosting(posting, account, getAiAccount, signal) {
  if (isDemo) throw new Error('デモではAIを使えません。');
  if (account === undefined || account !== getAiAccount() || getConsent(account) !== workersConsent) {
    throw new Error('AIへの送信には同意が必要です。');
  }
  signal?.throwIfAborted();
  if (!navigator.onLine) throw new Error('オフラインなのでAIは使えませんでした。');
  const response = await fetch('/api/organize', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, signal, redirect: 'error',
    body: JSON.stringify({task: 'p06-organize-posting', input: {posting}}),
  });
  const early = response.ok ? null : await response.json().catch(() => null);
  if (early?.reason === 'no-key') throw new Error('このサイトではAIの準備がまだできていません。');
  if (early?.reason === 'quota') throw new Error('今日の無料のAI枠を使い切りました。朝9時にまた使えます。');
  if (response.status === 429 || response.status === 503) {
    throw new Error('AIが混み合っているか、利用上限に達していました。');
  }
  if (!response.ok) throw new Error('AIから返事がありませんでした。');
  const result = await response.json();
  if (result.reason === 'limit' || result.reason === 'timeout' || result.upstream?.status === 503) {
    throw new Error('AIが混み合っているか、利用上限に達していました。');
  }
  if (result.mode !== 'ai') throw new Error('AIから返事がありませんでした。');
  const company = result.json;
  const usable = company && typeof company === 'object' && !Array.isArray(company)
    && Object.values(company).some(field => typeof field === 'string' && field.trim());
  if (!usable) throw new Error('AIの返事に使える項目がありませんでした。');
  return company;
}

export function organizeLocally(posting, fields) {
  const result = Object.fromEntries(fields.map(([key]) => [key, '']));
  const keys = new Map(fields.map(([key, label]) => [label, key]));
  const synonyms = {
    社名: 'name', 企業名: 'name', 会社: 'name', 法人名: 'name',
    募集職種: 'role', 職種名: 'role', 募集ポジション: 'role', ポジション: 'role', 求人職種: 'role',
    給与: 'salary', 給与・待遇: 'salary', 待遇: 'salary', 想定年収: 'salary', 年間給与: 'salary',
    基本給: 'monthly', 月額給与: 'monthly', 賞与・昇給: 'bonus',
    手当: 'housing', 諸手当: 'housing', 福利厚生: 'housing',
    就業時間: 'hours', 勤務時間帯: 'hours', 休暇: 'holiday', 休日休暇: 'holiday', '休日・休暇': 'holiday', 年間休日: 'holiday',
    時間外労働: 'overtime', 仕事内容: 'work', 業務内容: 'work', 勤務地: 'work', 研修: 'training',
  };
  for (const [label, key] of Object.entries(synonyms)) {
    if (!keys.has(label) && Object.hasOwn(result, key)) keys.set(label, key);
  }
  // "給与" often holds a monthly figure: put it under 月給 when it says so.
  const route = (key, value) => key === 'salary' && Object.hasOwn(result, 'monthly') && /月給|月額|基本給/.test(value) && !/年収/.test(value) ? 'monthly' : key;
  const known = [...keys.keys()].sort((a, b) => b.length - a.length);
  // Postings copied from a web page often lose their line breaks: break before each heading or "label：".
  const labels = known.map(label => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const text = posting
    .replace(/(?<=\S)[ \t\u3000]*(?=[【■◆●▼])/g, '\n')
    .replace(new RegExp(`(?:[、,，;；。／/|｜]|[ \\t\\u3000]+)[ \\t\\u3000]*(?=(?:${labels})[ \\t\\u3000]*[:：])`, 'g'), '\n')
    .replace(new RegExp(`[、,，;；。][ \\t\\u3000]*(?=(?:${labels})[ \\t\\u3000]+\\S)`, 'g'), '\n')
    .replace(new RegExp(`[ \\t\\u3000]+(?=(?:${labels})\\u3000+\\S)`, 'g'), '\n');
  const clean = value => value.replace(/[、,，;；\s\u3000]+$/, '');
  let pending = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const spaced = known.find(label => line.startsWith(label) && /^[\s\u3000]+\S/.test(line.slice(label.length)));
    const heading = line.match(/^【([^】]+)】(.*)$/) || line.match(/^\[([^\]]+)\](.*)$/) ||
      line.match(/^[■◆●▼]\s*([^:：]+?)(?:[\s\u3000]*([:：].*))?$/) || line.match(/^([^:：]+)([:：].*)$/) ||
      (spaced && [line, spaced, line.slice(spaced.length)]);
    const label = (heading?.[1] || line).trim();
    let key = keys.get(label);
    let value = heading?.[2]?.replace(/^[\s\u3000]*[:：]?[\s\u3000]*/, '') || '';
    let fieldLabel = label;
    if (!key && pending && (!heading || /^\d/.test(line))) {
      fieldLabel = pending;
      key = keys.get(pending);
      value = line;
    }
    pending = key && !value ? label : '';
    if (!key || !value) continue;
    key = route(key, value);
    const entry = fieldLabel === '勤務地' && key === 'work' ? '勤務地：' + value : value;
    result[key] = [result[key], clean(entry)].filter(Boolean).join('\n');
  }
  // A company name often stands alone at the top of a posting.
  if (Object.hasOwn(result, 'name') && !result.name) {
    const line = text.split(/\r?\n/).map(part => clean(part.trim()))
      .find(text => text.length <= 40 && /株式会社|有限会社|合同会社|（株）|\(株\)/.test(text) && !/[:：]/.test(text));
    if (line) result.name = line.replace(/^[【\[■◆●▼]\s*|[】\]]$/g, '');
  }
  return result;
}
