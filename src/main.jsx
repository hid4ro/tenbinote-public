import React from 'react';
import {createRoot} from 'react-dom/client';
import Demo from './Demo.jsx';
import {isDemo} from './mode.js';
import {STORE} from './demoData.js';
import {localAttachments} from './localAttachments.js';
import {registerPwa} from './pwa.js';
import {retireSharedConsent} from './jobAi.js';
import './demo.css';

async function resetDemo(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    await localAttachments.clear(null);
    localStorage.removeItem(STORE);
    retireSharedConsent();
    location.reload();
  } catch {
    button.disabled = false;
    window.alert('最初の状態に戻せませんでした。');
  }
}

createRoot(document.getElementById('root')).render(<>
  {isDemo && <aside className="demo-strip" aria-label="デモの案内">
    <span className="demo-lead"><strong>サンプル</strong><span>サンプルのデータで動くデモです</span></span>
    <span className="demo-actions"><button type="button" id="demo-reset" onClick={resetDemo}>最初の状態に戻す</button>
      <a href="https://hiromu-works.vercel.app/P06.html" target="_top">作品の説明へ</a></span>
  </aside>}
  <Demo />
</>);

if (!isDemo) registerPwa();
