import test from 'node:test';
import assert from 'node:assert/strict';
import {linkify} from '../src/linkify.js';

const hrefs = text => linkify(text).filter(part => typeof part !== 'string').map(part => part.props.href);

test('URL だけをリンクにし、直後の日本語や句読点は含めない', () => {
  assert.deepEqual(hrefs('育成は https://example.com/a/1 で補完。'), ['https://example.com/a/1']);
  assert.deepEqual(hrefs('出典：https://example.com/jobs/engineerと確認'), ['https://example.com/jobs/engineer']);
  assert.deepEqual(hrefs('（https://example.com/x）を参照。https://example.org/y.'), ['https://example.com/x', 'https://example.org/y']);
  assert.deepEqual(hrefs('https://example.com/wiki/A_(b)'), ['https://example.com/wiki/A_(b)']);
});

test('URL のない文章とリンクの属性', () => {
  assert.deepEqual(linkify('未確認'), ['未確認']);
  const [, link] = linkify('見て https://example.com');
  assert.equal(link.props.target, '_blank');
  assert.equal(link.props.rel, 'noopener noreferrer');
  assert.equal(linkify('a https://example.com b').map(part => typeof part === 'string' ? part : part.props.children).join(''), 'a https://example.com b');
});
