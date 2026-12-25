import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCompany} from '../src/companyImport.js';
import {parseImportJson} from '../src/core.js';

const companyJson = fields => JSON.stringify({format: 'career-company', version: 1, company: {name: 'A社', ...fields}});

test('malformed JSON and invalid field types use Japanese screen labels', () => {
  assert.throws(() => parseImportJson('{,'), /JSONとして読めませんでした/);
  assert.throws(() => parseCompany('```json\n{,\n```'), /JSONとして読めませんでした/);
  assert.throws(() => parseCompany(companyJson({salary: 500})), {message: '年収は文字列にしてください。'});
});

test('company imports keep concerns and risk notes distinct and support the old template', () => {
  const current = parseCompany(companyJson({issue: '懸念点の内容', risk: '補足の内容'}));
  assert.equal(current.issue, '懸念点の内容');
  assert.equal(current.risk, '補足の内容');
  const legacy = parseCompany(companyJson({risk: '旧テンプレートの懸念点'}));
  assert.equal(legacy.issue, '旧テンプレートの懸念点');
  assert.equal(legacy.risk, '');
});
