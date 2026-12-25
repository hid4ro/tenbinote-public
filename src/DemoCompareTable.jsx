import React, {useLayoutEffect, useRef, useState} from 'react';
import {AXES} from './demoData.js';
import {jobFields} from './DemoCompanies.jsx';
import {ENDED_STAGE, score} from './core.js';

export default function CompareTable({companies, weights, pair, reduced}) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [includeEnded, setIncludeEnded] = useState(false);
  const [full, setFull] = useState(false);
  const table = useRef(null);
  const swapPositions = useRef(null);
  const a = companies.find(item => item.id === first) || companies[0];
  const b = companies.find(item => item.id === second) || companies.find(item => item.id !== a?.id) || a;
  const visible = pair ? [a, b].filter(Boolean) : companies.filter(item => includeEnded || item.stage !== ENDED_STAGE);
  const rows = [['total', '総合'], ...AXES, ...jobFields];
  function cell(company, key) {
    if (key === 'total') return score(company, weights).toFixed(1);
    if (key === 'stage' && company.stage === ENDED_STAGE && company.endReason) return company.stage + '・' + company.endReason;
    if (Object.hasOwn(company.scores, key)) return String(company.scores[key]);
    return company[key] || (key === 'judgement' ? company.summary : '') || '—';
  }
  function swap() {
    if (!a || !b || a.id === b.id) return;
    if (!reduced) swapPositions.current = [...table.current.querySelectorAll('[data-column]')].map(node => node.getBoundingClientRect().left);
    setFirst(b.id);
    setSecond(a.id);
  }
  useLayoutEffect(() => {
    if (!swapPositions.current) return;
    const left = swapPositions.current;
    swapPositions.current = null;
    if (reduced) return;
    const cells = [...table.current.querySelectorAll('[data-column]')];
    cells.forEach((node, index) => {
      node.getAnimations().forEach(animation => animation.cancel());
      const origin = left[index ^ 1];
      node.animate([{transform: `translateX(${origin - node.getBoundingClientRect().left}px)`}, {transform: 'translateX(0)'}], {duration: 320, easing: 'ease-in-out'});
    });
  });
  return <section className="panel demo-section">
    {pair ? <div className="table-controls">
      {[['会社A', a, setFirst], ['会社B', b, setSecond]].map(([label, current, set]) =>
        <label className="form-field" key={label}>{label}<select value={current?.id || ''} onChange={event => set(event.target.value)}>
          {companies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
        </select></label>)}
      <button className="action compact secondary" disabled={!a || !b || a.id === b.id} onClick={swap}>AとBを入れ替える</button>
    </div> : <div className="button-row">
      <label className="check-line"><input type="checkbox" checked={includeEnded} onChange={event => setIncludeEnded(event.target.checked)} />選考終了も含める</label>
      <label className="check-line"><input type="checkbox" checked={full} onChange={event => setFull(event.target.checked)} />長い項目も全文表示</label>
    </div>}
    {visible.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label={pair ? '2社の比較表' : '全社の比較表'}>
      <table className={'compare-table' + (pair || full ? '' : ' clamp-cells')} ref={table}>
        <thead><tr><th scope="col">項目</th>{visible.map((company, index) => <th scope="col" key={index} data-column>{company.name}</th>)}</tr></thead>
        <tbody>{rows.map(([key, label]) => {
          const values = visible.map(company => cell(company, key));
          const differs = pair && values[0] !== values[1];
          const numeric = key === 'total' || AXES.some(([axis]) => key === axis);
          return <tr key={key} className={differs ? 'table-difference' : undefined}><th scope="row">{label}</th>
            {values.map((value, index) => <td key={index} data-column className={differs && numeric && Number(value) > Number(values[1 - index]) ? 'table-winner' : undefined}><span>{value}</span></td>)}
          </tr>;
        })}</tbody>
      </table>
    </div> : <p className="muted">比較できる候補はありません。</p>}
  </section>;
}
