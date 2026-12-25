import test from 'node:test';
import assert from 'node:assert/strict';
import {companyDeadline, daysUntil, deadlineSummary, setCompanyDeadline, sortByDeadline} from '../src/core.js';

const companies = [{id: 'a', name: 'テスト商事'}, {id: 'b', name: 'サンプル工業'}, {id: 'c', name: '架空システムズ'}];
const events = [
  {id: 1, companyId: 'a', label: '書類締切', date: '2026-12-25', done: false},
  {id: 2, companyId: 'a', label: '書類締切', date: '2026-12-20', done: true},
  {id: 3, companyId: 'a', label: '面接', date: '2026-12-18', done: false},
  {id: 4, companyId: 'c', label: '書類締切', date: '2026-12-19', time: '17:00', done: false},
  {id: 5, title: 'サンプル工業', label: '書類締切', date: '2026-12-22', done: false},
];

test('未完了の書類締切のうち最も早いものを会社ごとに拾う', () => {
  assert.equal(companyDeadline(events, companies[0]).id, 1);
  assert.equal(companyDeadline(events, companies[1]).id, 5);
  assert.equal(companyDeadline(events, companies[2]).id, 4);
  assert.equal(companyDeadline([], companies[0]), null);
});

test('締切が近い順に並べ、締切のない会社は元の順で後ろに残す', () => {
  const extra = [...companies, {id: 'd', name: '無締切A'}, {id: 'e', name: '無締切B'}];
  assert.deepEqual(sortByDeadline(extra, events).map(item => item.id), ['c', 'b', 'a', 'd', 'e']);
});

test('締切までの日数を日付だけで数える', () => {
  assert.equal(daysUntil('2026-12-16', '2026-12-16'), 0);
  assert.equal(daysUntil('2026-12-20', '2026-12-16'), 4);
  assert.equal(daysUntil('2026-12-15', '2026-12-16'), -1);
  assert.equal(daysUntil('2027-01-02', '2026-12-30'), 3);
});

test('一覧に出す締切の文言と、近いかどうか', () => {
  assert.deepEqual(deadlineSummary(events, companies[2], '2026-12-16'), {text: '書類締切 12/19（土） 17:00・あと3日', soon: true});
  assert.equal(deadlineSummary(events, companies[0], '2026-12-16').soon, false);
  assert.match(deadlineSummary(events, companies[0], '2026-12-25').text, /今日まで$/);
  assert.match(deadlineSummary(events, companies[0], '2026-12-26').text, /期限切れ$/);
  assert.equal(deadlineSummary([], companies[0]), null);
});

test('会社の書類締切を入れる・変える・消す', () => {
  const company = {id: 'a', name: 'テスト商事'};
  const empty = {companies: [company], events: [{id: 'x', companyId: 'a', label: '面接', date: '2026-12-20', done: false}]};
  assert.equal(setCompanyDeadline(empty, company, ''), empty);
  const added = setCompanyDeadline(empty, company, '2026-12-24', '');
  const deadline = companyDeadline(added.events, company);
  assert.deepEqual({companyId: deadline.companyId, title: deadline.title, label: deadline.label, date: deadline.date, done: deadline.done},
    {companyId: 'a', title: 'テスト商事', label: '書類締切', date: '2026-12-24', done: false});
  const moved = setCompanyDeadline(added, company, '2026-12-26', '17:00');
  assert.equal(moved.events.length, 2);
  assert.deepEqual([companyDeadline(moved.events, company).date, companyDeadline(moved.events, company).time], ['2026-12-26', '17:00']);
  const removed = setCompanyDeadline(moved, company, '');
  assert.deepEqual(removed.events.map(item => item.id), ['x']);
});
