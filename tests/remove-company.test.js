import test from 'node:test';
import assert from 'node:assert/strict';
import {withoutCompany} from '../src/core.js';

test('会社を消すと、その会社の予定・想定問答・回答メモだけが消える', () => {
  const work = {
    companies: [{id: 'c1', name: 'テスト商事'}, {id: 'c2', name: 'サンプル工業'}],
    events: [
      {id: 'e1', companyId: 'c1', title: 'テスト商事'},
      {id: 'e2', companyId: 'c2', title: 'サンプル工業'},
      {id: 'e3', title: 'テスト商事'},
      {id: 'e4', title: '自分の用事'},
    ],
    interviewDecks: [{id: 'd1', companyId: 'c1'}, {id: 'c2'}],
    answerNotes: {'c1:q1': 'a', 'c2:q1': 'b'},
    settings: {theme: 'dark'},
  };
  const next = withoutCompany(work, work.companies[0]);
  assert.deepEqual(next.companies.map(item => item.id), ['c2']);
  assert.deepEqual(next.events.map(item => item.id), ['e2', 'e4']);
  assert.deepEqual(next.interviewDecks.map(item => item.id), ['c2']);
  assert.deepEqual(next.answerNotes, {'c2:q1': 'b'});
  assert.equal(next.settings, work.settings);
});
