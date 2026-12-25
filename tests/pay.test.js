import test from 'node:test';
import assert from 'node:assert/strict';
import {fixedAnnualPay,parseAmountYen} from '../src/pay.js';

test('基本給と固定手当から固定給のみ年収を計算する（残業・賞与は含めない）',()=>{
 const r=fixedAnnualPay({monthly:'基本給 233,200円',housing:'住宅手当 11,000円／食事手当 6,000円',salary:'想定年収468万円（残業30h・賞与込み試算）'});
 assert.equal(r.base,233200);
 assert.equal(r.allowance,17000);
 assert.equal(r.annual,(233200+17000)*12);
 assert.equal(r.annualMan,300);
});
test('万円表記の基本給も読める',()=>{
 const r=fixedAnnualPay({monthly:'月給33万円（基本給 28万円＋手当）',housing:'住宅手当 10,000円'});
 assert.equal(r.base,280000);
 assert.equal(r.allowance,10000);
 assert.equal(r.annualMan,348);
});
test('小数万円と全角数字に対応する',()=>{
 const r=fixedAnnualPay({monthly:'基本給 ２３.３２万円'});
 assert.equal(r.base,233200);
 assert.equal(r.allowance,0);
});
test('基本給が読み取れない企業では null を返す',()=>{
 assert.equal(fixedAnnualPay({monthly:'月給25万円程度',salary:'400〜510万円'}),null);
 assert.equal(fixedAnnualPay({}),null);
 assert.equal(fixedAnnualPay(null),null);
});
test('固定残業代を基本給や固定手当と誤認しない',()=>{
 const r=fixedAnnualPay({monthly:'月給30万円（基本給 260,000円＋固定残業代 40,000円）'});
 assert.equal(r.base,260000);
 assert.equal(r.allowance,0);
});
test('一律手当の表記も拾う',()=>{
 const r=fixedAnnualPay({monthly:'基本給 215,100円',housing:'諸手当一律 13,000円'});
 assert.equal(r.allowance,13000);
});
test('parseAmountYen は単位なしでは null',()=>{
 assert.equal(parseAmountYen('233200'),null);
 assert.equal(parseAmountYen('25万円'),250000);
});
