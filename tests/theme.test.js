import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeTheme,resolveTheme,normalize,EMPTY} from '../src/core.js';

test('normalizeThemeは system/light/dark だけを通し、それ以外は system に倒す',()=>{
 assert.equal(normalizeTheme('system'),'system');
 assert.equal(normalizeTheme('light'),'light');
 assert.equal(normalizeTheme('dark'),'dark');
 assert.equal(normalizeTheme('auto'),'system');
 assert.equal(normalizeTheme(''),'system');
 assert.equal(normalizeTheme(undefined),'system');
 assert.equal(normalizeTheme(null),'system');
});
test('resolveThemeは system のときだけ OS の希望に従う',()=>{
 assert.equal(resolveTheme('system',true),'dark');
 assert.equal(resolveTheme('system',false),'light');
 assert.equal(resolveTheme('light',true),'light');
 assert.equal(resolveTheme('dark',false),'dark');
 assert.equal(resolveTheme(undefined,true),'dark');
});
test('normalizeは settings.theme を保持し、不正値は system に補正する',()=>{
 const base={companies:[],events:[],interviewDecks:[],settings:{theme:'dark'}};
 assert.equal(normalize(base).settings.theme,'dark');
 assert.equal(normalize({companies:[],settings:{theme:'rainbow'}}).settings.theme,'system');
 assert.equal(normalize({companies:[]}).settings.theme,'system');
 assert.equal(EMPTY.settings.theme,'system');
});
