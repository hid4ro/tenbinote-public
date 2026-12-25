import test from 'node:test';
import assert from 'node:assert/strict';
import {STAGES,normalize,selectionStagePatch} from '../src/core.js';

test('STAGESは新しいステータス一覧（順序どおり）',()=>{
 assert.deepEqual(STAGES,['検討中','書類選考','適性検査','適性検査・結果待ち','一次面接','一次面接・結果待ち','二次面接','二次面接・結果待ち','最終面接','最終・結果待ち','内定','選考終了']);
});
test('STAGESには削除された値（面接／結果待ち）が含まれない',()=>{
 assert.equal(STAGES.includes('面接'),false);
 assert.equal(STAGES.includes('結果待ち'),false);
});
test('normalizeは旧ステータスと既存の選考終了を保持する',()=>{
 const input={companies:[
  {id:'a',name:'A社',stage:'面接'},
  {id:'b',name:'B社',stage:'結果待ち'},
  {id:'c',name:'C社',stage:'選考終了'},
  {id:'d',name:'D社',stage:'一次面接・結果待ち'}
 ],events:[],interviewDecks:[],settings:{}};
 const out=normalize(input);
 assert.deepEqual(out.companies.map(c=>c.stage),['面接','結果待ち','選考終了','一次面接・結果待ち']);
});
test('normalizeはステータス未設定の企業を検討中に倒す',()=>{
 const out=normalize({companies:[{id:'a',name:'A社'}],events:[],interviewDecks:[],settings:{}});
 assert.equal(out.companies[0].stage,'検討中');
});

test('終了理由を保存し、選考を再開すると消去する', () => {
 const ended = selectionStagePatch('選考終了', '辞退');
 const work = normalize({companies: [{id: 'a', name: 'A社', ...ended}]});
 assert.equal(work.companies[0].endReason, '辞退');
 assert.deepEqual(selectionStagePatch('内定', '辞退'), {stage: '内定', endReason: ''});
});
