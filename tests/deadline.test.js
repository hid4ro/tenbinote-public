import test from 'node:test';
import assert from 'node:assert/strict';
import {urgentEvents,eventDateTime} from '../src/core.js';

const now=new Date(2026,10,11,12,0,0); // 2026-11-11 12:00 local
test('48時間以内の未完了予定だけを拾い、完了済みと遠い予定は除外する',()=>{
 const events=[
  {id:'a',title:'A社',date:'2026-11-12',time:'19:00',done:false},
  {id:'b',title:'B社',date:'2026-11-20',time:'',done:false},
  {id:'c',title:'C社',date:'2026-11-11',time:'13:00',done:true},
  {id:'d',title:'D社',date:'',time:'',done:false}
 ];
 const r=urgentEvents(events,now);
 assert.deepEqual(r.map(e=>e.id),['a']);
});
test('期限を過ぎた未完了予定も含み、時刻順に並ぶ',()=>{
 const events=[
  {id:'late',title:'L社',date:'2026-11-12',time:'10:00',done:false},
  {id:'past',title:'P社',date:'2026-11-10',time:'11:00',done:false},
  {id:'soon',title:'S社',date:'2026-11-11',time:'18:00',done:false}
 ];
 const r=urgentEvents(events,now);
 assert.deepEqual(r.map(e=>e.id),['past','soon','late']);
});
test('時刻未入力の予定はその日の終わりとして扱う',()=>{
 const t=eventDateTime({date:'2026-11-13',time:''});
 assert.equal(t.getHours(),23);
 assert.equal(urgentEvents([{id:'x',date:'2026-11-12',time:'',done:false}],now).length,1);
 assert.equal(urgentEvents([{id:'x',date:'2026-11-13',time:'',done:false}],now).length,0);
});
