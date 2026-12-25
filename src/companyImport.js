import {cardLabel} from './cardLabels.js';
import {parseImportJson} from './core.js';
import {companyFields, companyFieldLabels} from './companyFields.js';

export function parseCompany(text) {
  if (text.length > 500000) throw new Error('JSONが大きすぎます。50万文字以下にしてください。');
  const data = parseImportJson(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  if (data?.format !== 'career-company' || data.version !== 1 || !data.company ||
      typeof data.company !== 'object' || Array.isArray(data.company)) {
    throw new Error('career-company形式のJSONと会社名が必要です。');
  }
  const company = Object.fromEntries(Object.keys(companyFields).map(key => {
    const value = data.company[key];
    if (value != null && typeof value !== 'string') {
      throw new Error(companyFieldLabels[key] + 'は文字列にしてください。');
    }
    return [key, value ?? ''];
  }));
  // Version 1 templates generated before issue was introduced stored concerns in risk.
  if (!Object.hasOwn(data.company, 'issue')) {
    company.issue = company.risk;
    company.risk = '';
  }
  if (!company.name.trim()) throw new Error('会社名を入力してください。');
  for (const key of ['role', 'track', 'salary', 'media']) company[key + 'Label'] = cardLabel(company, key);
  return company;
}
