import React from 'react';

// ASCII だけを URL とみなすので、直後に続く日本語（「で補完」など）は含めない。
const URL_PATTERN = /https?:\/\/[!#-;=?-~]+/g;

/** 文末の句読点や、対になっていない閉じかっこは URL から外す。 */
function trimUrl(url) {
  let end = url.length;
  for (;;) {
    const last = url[end - 1];
    if (/[.,;:!?'"]/.test(last)) end--;
    else if (last === ')' && (url.slice(0, end).match(/\(/g) || []).length < (url.slice(0, end).match(/\)/g) || []).length) end--;
    else break;
  }
  return url.slice(0, end);
}

/** 文章を、URL の部分だけ別タブで開くリンクにした React の要素列に分ける。 */
export function linkify(text) {
  const value = String(text ?? '');
  const parts = [];
  let index = 0;
  for (const match of value.matchAll(URL_PATTERN)) {
    const url = trimUrl(match[0]);
    if (match.index > index) parts.push(value.slice(index, match.index));
    parts.push(React.createElement('a', {key: match.index, href: url, target: '_blank', rel: 'noopener noreferrer'}, url));
    index = match.index + url.length;
  }
  if (index < value.length) parts.push(value.slice(index));
  return parts;
}
