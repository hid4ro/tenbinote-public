import test from 'node:test';
import assert from 'node:assert/strict';
import {blankQuestion,isFav,countFavs,toggleFavQuestion,filterQuestionEntries,parseInterview,interviewFile} from '../src/interviewIO.js';

const qs=()=>[
 {...blankQuestion(),q:'自己紹介をしてください',head:'経歴の要点'},
 {...blankQuestion(),q:'志望動機は？',keys:['成長'],fav:true},
 {...blankQuestion(),q:'逆質問はありますか',ans:'研修について聞く'}
];

test('isFav/countFavs: favが無い旧データでも壊れない',()=>{
 const list=qs();
 assert.equal(isFav(list[0]),false);
 assert.equal(isFav(list[1]),true);
 assert.equal(isFav(null),false);
 assert.equal(countFavs(list),1);
 assert.equal(countFavs([]),0);
 assert.equal(countFavs(undefined),0);
});
test('toggleFavQuestion: ONで fav:true が付く（元配列は不変）',()=>{
 const list=qs();
 const next=toggleFavQuestion(list,0);
 assert.equal(next[0].fav,true);
 assert.equal('fav' in list[0],false);
 assert.equal(next[1],list[1]);
 assert.equal(next[2],list[2]);
});
test('toggleFavQuestion: OFFで fav キー自体が消える',()=>{
 const next=toggleFavQuestion(qs(),1);
 assert.equal('fav' in next[1],false);
 assert.equal(countFavs(next),0);
});
test('filterQuestionEntries: 検索は元のインデックスを保持する',()=>{
 const entries=filterQuestionEntries(qs(),{query:'研修'});
 assert.deepEqual(entries.map(e=>e.i),[2]);
 assert.equal(entries[0].q.q,'逆質問はありますか');
});
test('filterQuestionEntries: お気に入りだけ表示と検索の併用',()=>{
 assert.deepEqual(filterQuestionEntries(qs(),{favOnly:true}).map(e=>e.i),[1]);
 assert.deepEqual(filterQuestionEntries(qs(),{favOnly:true,query:'自己'}),[]);
 assert.deepEqual(filterQuestionEntries([blankQuestion()],{favOnly:true}),[]);
});
test('parseInterview: fav:true は保持し、無い質問には付けない',()=>{
 const input={format:'career-interview',version:1,questions:[
  {q:'質問A',keys:[],fav:true},
  {q:'質問B',keys:[]},
  {q:'質問C',keys:[],fav:false}
 ]};
 const parsed=parseInterview(input);
 assert.equal(parsed[0].fav,true);
 assert.equal('fav' in parsed[1],false);
 assert.equal('fav' in parsed[2],false);
});
test('parseInterview: favが真偽値でないJSONはエラーにする',()=>{
 const input={format:'career-interview',version:1,questions:[{q:'質問A',keys:[],fav:'yes'}]};
 assert.throws(()=>parseInterview(input),/お気に入りは真偽値/);
});
test('interviewFile: 書き出したJSONを読み直しても fav が往復する',()=>{
 const file=interviewFile({id:'c1',name:'テスト社'},qs());
 const parsed=parseInterview(file);
 assert.equal(parsed[1].fav,true);
 assert.equal(countFavs(parsed),1);
});

test('想定問答の型エラーに画面の項目名を使う', () => {
 assert.throws(() => parseInterview(interviewFile(null, [{q: '質問A', keys: [], flow: 1}])), /話す順番は文字列/);
});
