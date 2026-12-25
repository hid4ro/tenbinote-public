import React, {useEffect, useLayoutEffect, useRef, useState} from 'react';
import {PRESETS, score, sortedCompanies} from './core.js';
import {AXES, STANDARD_WEIGHTS} from './demoData.js';
import {Glyph} from './Demo.jsx';
import CompareTable from './DemoCompareTable.jsx';
import {useBackState} from './backNav.js';

const width = 600;
const height = 470;
const center = [300, 232];
const radius = 151;
const handlePoint = (index, value) => point(index, Math.max(34, radius * value / 100));
const directions = AXES.map((_, index) => {
  const angle = index * Math.PI / 3 - Math.PI / 2;
  return [Math.cos(angle), Math.sin(angle)];
});
const labelLines = [
  ['持ち運べる専門性'], ['経験・関心', 'との相性'], ['入社の現実性'],
  ['待遇の納得度'], ['働き方'], ['特定商材への', '依存の小ささ'],
];
const paletteSize = 10;
const eye = 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z';

function assignColors(companies, previous) {
  const colors = new Map(companies.filter(({id}) => previous.has(id)).map(({id}) => [id, previous.get(id)]));
  const available = Array.from({length: paletteSize}, (_, index) => index).filter(index => ![...colors.values()].includes(index));
  companies.forEach(({id}, index) => {
    if (!colors.has(id)) colors.set(id, available.shift() ?? index % paletteSize);
  });
  return colors;
}

function point(index, distance) {
  return directions[index].map((value, axis) => center[axis] + value * distance);
}

function points(values) {
  return values.map((value, index) => point(index, radius * value / 100).join(',')).join(' ');
}

function animate(duration, render) {
  let frame;
  const start = performance.now();
  function tick(now) {
    const progress = Math.min(1, (now - start) / duration);
    render(1 - (1 - progress) ** 3);
    if (progress < 1) frame = requestAnimationFrame(tick);
  }
  frame = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(frame);
}

function RadarShape({company, reduced, emphasized, dimmed, selected, change, svgRef, setFocused}) {
  const target = AXES.map(([key]) => company.scores[key]);
  const current = useRef(target);
  const [values, setValues] = useState(target);
  const pointer = useRef(null);
  const targetKey = target.join(',');
  const visibility = useRef(0);
  const [shown, setShown] = useState(0);
  useLayoutEffect(() => {
    const next = selected ? 1 : 0;
    const previous = visibility.current;
    if (previous === next) return;
    if (reduced) {
      visibility.current = next;
      setShown(next);
      return;
    }
    return animate(200, progress => {
      visibility.current = previous + (next - previous) * progress;
      setShown(visibility.current);
    });
  }, [selected, reduced]);
  useLayoutEffect(() => {
    const next = targetKey.split(',').map(Number);
    const previous = current.current;
    if (reduced) {
      current.current = next;
      setValues(next);
      return;
    }
    if (next.every((value, index) => value === previous[index])) return;
    return animate(150, progress => {
      current.current = previous.map((value, index) => value + (next[index] - value) * progress);
      setValues(current.current);
    });
  }, [targetKey, reduced]);

  function readPointer(event, index) {
    const matrix = svgRef.current.getScreenCTM();
    if (!matrix) return;
    const cursor = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const [dx, dy] = directions[index];
    const distance = (cursor.x - center[0]) * dx + (cursor.y - center[1]) * dy;
    const raw = (distance - pointer.current.offset) / radius * 100;
    change(company.id, AXES[index][0], Math.max(0, Math.min(100, Math.round(raw / 5) * 5)));
  }

  const progress = reduced ? Number(selected) : shown;
  if (!selected && progress === 0) return null;
  return <div className={'radar-layer' + (dimmed ? ' dimmed' : '')}
    style={{'--company': company.color, zIndex: emphasized ? 2 : undefined}}>
    <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <polygon points={points(values)} fill={company.color} fillOpacity=".18" stroke={company.color}
        strokeWidth="2" strokeLinejoin="round" opacity={progress}
        transform={`translate(${center.join(' ')}) scale(${progress}) translate(${center.map(value => -value).join(' ')})`} />
      {selected && values.map((value, index) => {
        const [x, y] = point(index, radius * value / 100);
        const [hx, hy] = handlePoint(index, value);
        return <line key={index} x1={x} y1={y} x2={hx} y2={hy} stroke={company.color} strokeOpacity=".55" />;
      })}
    </svg>
    {selected && AXES.map(([key, label], index) => {
      const [x, y] = handlePoint(index, values[index]);
      return <button type="button" className="vertex" key={key}
        style={{left: x / width * 100 + '%', top: y / height * 100 + '%'}}
        aria-label={`${company.name} の ${label} ${target[index]}点`}
        onFocus={() => setFocused(company.id)} onBlur={() => setFocused(null)}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          const matrix = svgRef.current.getScreenCTM();
          if (!matrix) return;
          const cursor = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
          const [dx, dy] = directions[index];
          const distance = (cursor.x - center[0]) * dx + (cursor.y - center[1]) * dy;
          pointer.current = {id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
            offset: distance - radius * target[index] / 100};
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const start = pointer.current;
          if (start?.id !== event.pointerId) return;
          if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 2) return;
          start.moved = true;
          readPointer(event, index);
        }}
        onPointerUp={event => {
          if (pointer.current?.id === event.pointerId && pointer.current.moved) readPointer(event, index);
        }}
        onLostPointerCapture={() => { pointer.current = null; }}
        onKeyDown={event => {
          const step = {ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5}[event.key];
          if (!step) return;
          event.preventDefault();
          change(company.id, key, Math.max(0, Math.min(100, target[index] + step)));
        }} />;
    })}
  </div>;
}

function Radar({companies, active, selected, toggleCompany, setHovered, setFocused, change, reduced, weights}) {
  const svg = useRef(null);

  const maxWeight = Math.max(1, ...AXES.map(([key]) => weights[key]));
  const weightProfile = AXES.map(([key]) => weights[key] * 100 / maxWeight);
  return <section className="panel radar-panel" aria-labelledby="radar-heading">
    <div className="panel-heading">
      <h2 id="radar-heading">6つの軸で見る</h2>
      <span className="chart-unit">0–100</span>
    </div>
    <div className="radar">
      <svg ref={svg} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        {[100, 75, 50, 25].map(value => <polygon key={value} className="radar-grid"
          points={points(AXES.map(() => value))} fill={value === 100 ? 'var(--radar-paper)' : 'none'} />)}
        {AXES.map(([key], index) => {
          const [x, y] = point(index, radius);
          const [lx, ly] = point(index, radius + 17);
          const side = directions[index][0];
          return <g key={key}>
            <line x1={center[0]} y1={center[1]} x2={x} y2={y} className="radar-axis" />
            <text x={lx} y={ly + (index === 0 ? -5 : index === 3 ? 16 : 4)}
              textAnchor={Math.abs(side) < .1 ? 'middle' : side > 0 ? 'start' : 'end'}>
              {labelLines[index].map((line, i) => <tspan x={lx} dy={i ? 18 : labelLines[index].length > 1 ? -8 : 0} key={line}>{line}</tspan>)}
            </text>
          </g>;
        })}
        <polygon points={points(weightProfile)} className="radar-weight-profile" />
        {[25, 50, 75, 100].map(value => <text key={value} className="tick" x={center[0] + 7} y={point(0, radius * value / 100)[1] - 4}>{value}</text>)}
      </svg>
      {companies.map(company => <RadarShape key={company.id} company={company}
        svgRef={svg} change={change} reduced={reduced} selected={selected.includes(company.id)}
        setFocused={setFocused} emphasized={company.id === active}
        dimmed={!!active && active !== company.id && selected.includes(company.id)} />)}
    </div>
    <div className="chart-legend" role="group" aria-label="グラフに表示する企業">
      {companies.map(company => <button type="button" key={company.id} style={{'--company': company.color}}
        aria-pressed={selected.includes(company.id)} onClick={() => toggleCompany(company.id)}
        onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(company.id); }}
        onPointerLeave={() => setHovered(null)}>
        <span className="legend-dot" />{company.name.replace('（見本）', '')}
      </button>)}
    </div>
    <p className="weight-key"><span />判断基準の重み</p>
    <p className="chart-help"><Glyph path="M12 2v20M2 12h20M9 5l3-3 3 3M19 9l3 3-3 3M9 19l3 3 3-3M5 9l-3 3 3 3" size={15} />
      頂点をドラッグ、または矢印キーで調整</p>
  </section>;
}

function Total({value, reduced}) {
  const current = useRef(value);
  const [shown, setShown] = useState(value);
  useLayoutEffect(() => {
    const previous = current.current;
    if (reduced) {
      current.current = value;
      setShown(value);
      return;
    }
    if (previous === value) return;
    return animate(300, progress => {
      current.current = previous + (value - previous) * progress;
      setShown(current.current);
    });
  }, [value, reduced]);
  return <span className="total"><strong aria-hidden="true">{shown.toFixed(1)}</strong>
    <span className="sr-only">{value.toFixed(1)}</span><small> / 100</small></span>;
}

function Ranking({ranked, weights, selected, toggleCompany, setHovered, setFocused, reduced}) {
  const items = useRef(new Map());
  const previous = useRef(new Map());
  const leader = useRef(null);
  const order = ranked.map(company => company.id).join(',');
  useLayoutEffect(() => {
    const next = new Map();
    for (const [id, element] of items.current) {
      const old = previous.current.get(id);
      element.getAnimations().forEach(animation => animation.cancel());
      const top = element.offsetTop;
      next.set(id, top);
      if (!reduced && old !== undefined && old !== top) {
        element.animate([{transform: `translateY(${old - top}px)`}, {transform: 'translateY(0)'}],
          {duration: 300, easing: 'cubic-bezier(.2,.7,.3,1)'});
      }
    }
    const first = order.split(',')[0];
    if (!reduced && leader.current && leader.current !== first) {
      items.current.get(first)?.querySelector('.rank-pulse')?.animate(
        [{opacity: .75, transform: 'scale(.96)'}, {opacity: 0, transform: 'scale(1)'}], 550);
    }
    leader.current = first;
    previous.current = next;
  }, [order, reduced]);

  return <section className="ranking" aria-labelledby="rank-heading">
    <div className="panel-heading"><h2 id="rank-heading">比較ランキング</h2><span className="chart-unit">加重スコア</span></div>
    <ol className="rank-list">
      {ranked.map((company, index) => <li key={company.id} ref={node => {
        if (node) items.current.set(company.id, node);
        else items.current.delete(company.id);
      }}>
        <div className="rank-card" data-selected={selected.includes(company.id)}
          style={{'--company': company.color}}
          onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(company.id); }}
          onPointerLeave={() => setHovered(null)}>
          <span className="rank-pulse" aria-hidden="true" />
          <span aria-label={index + 1 + '位'} className="rank-number">{String(index + 1).padStart(2, '0')}</span>
          <span className="rank-company"><strong>{company.name}</strong><span className="stage-chip">{company.stage}</span></span>
          <Total value={score(company, weights)} reduced={reduced} />
          <button className="rank-graph-toggle" type="button" aria-pressed={selected.includes(company.id)}
            aria-label={`${company.name}をグラフに表示`} onClick={() => toggleCompany(company.id)}
            onFocus={() => setFocused(company.id)} onBlur={() => setFocused(null)}>
            <Glyph path={eye} size={14} />グラフに表示
          </button>
        </div>
      </li>)}
    </ol>
  </section>;
}

export default function Comparison({work, update, reduced}) {
  const [view, setView] = useBackState('compare-view', 'レーダー', {screen: true});
  const [animated, setAnimated] = useState(null);
  const cancelPreset = useRef(null);
  const weights = animated || work.settings.weights;
  const companyColors = useRef(new Map());
  const colors = assignColors(work.companies, companyColors.current);
  useLayoutEffect(() => { companyColors.current = colors; }, [colors]);
  const companies = work.companies.map(company => ({
    ...company, color: `var(--radar-company-${colors.get(company.id) + 1})`,
  }));
  const ranked = sortedCompanies(companies, weights);
  useEffect(() => () => cancelPreset.current?.(), []);
  useEffect(() => {
    if (!reduced) return;
    cancelPreset.current?.();
    setAnimated(null);
  }, [reduced]);
  function setWeights(next, transition = false) {
    cancelPreset.current?.();
    update(previous => ({...previous, settings: {...previous.settings, weights: next}}));
    if (!transition || reduced) {
      setAnimated(null);
      return;
    }
    setAnimated(weights);
    cancelPreset.current = animate(400, progress => {
      setAnimated(progress === 1 ? null : Object.fromEntries(AXES.map(([key]) => [
        key, weights[key] + (next[key] - weights[key]) * progress,
      ])));
    });
  }
  const [selection, setSelection] = useState(null);
  const [hovered, setHovered] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(null);
  const defaultSelection = ranked.slice(0, 2).map(company => company.id);
  const selected = selection === null ? defaultSelection : selection.filter(id => colors.has(id));
  const active = [hovered, focused].find(id => selected.includes(id));

  function toggleCompany(id) {
    setSelection(previous => {
      const current = previous === null ? defaultSelection : previous.filter(item => colors.has(item));
      return current.includes(id)
        ? current.filter(item => item !== id)
        : [...current.slice(-2), id];
    });
  }

  function changeScore(id, key, value) {
    update(previous => ({
      ...previous,
      companies: previous.companies.map(company => company.id === id
        ? {...company, scores: {...company.scores, [key]: value}} : company),
    }));
  }

  return <>
    <div className="page-title"><h1>企業を比較</h1><p>評価と重みを変えて、自分の優先順位を確かめる。</p></div>
    <div className="preset-panel">
      <h2>判断基準</h2>
      <div className="button-row">{Object.entries(PRESETS).map(([key, preset]) => <button className="switch-chip" key={key}
        aria-pressed={AXES.every(([axis]) => work.settings.weights[axis] === preset.weights[axis])}
        onClick={() => setWeights(preset.weights, true)}>{preset.label}</button>)}
        <button className="switch-chip" onClick={() => setWeights(STANDARD_WEIGHTS, true)}>標準に戻す</button>
      </div>
    </div>
    <div className="view-switch" role="group" aria-label="比較方法">
      {['レーダー', '2社を表示', '全社を比較'].map(item => <button className="switch-chip" key={item} aria-pressed={view === item}
        onClick={() => { setView(item); setHovered(null); setFocused(null); }}>{item}</button>)}
    </div>
    {view !== 'レーダー' ? <CompareTable key={view} companies={ranked} weights={weights} pair={view === '2社を表示'} reduced={reduced} /> :
    <div className="comparison">
      <Radar companies={companies} active={active} selected={selected} toggleCompany={toggleCompany}
        setHovered={setHovered} setFocused={setFocused} change={changeScore} reduced={reduced} weights={weights} />
      <div className="comparison-side">
        <section className="panel weight-panel" aria-labelledby="weights-heading">
          <div className="panel-heading weight-desktop"><h2 id="weights-heading">何を重視する？</h2><span className="chart-unit">0–100</span></div>
          <button type="button" className="weights-toggle" aria-expanded={expanded} aria-controls="weight-controls" onClick={() => setExpanded(!expanded)}>
            重視する点 <Glyph path={expanded ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'} size={18} />
          </button>
          <div className={'weights' + (expanded ? ' expanded' : '')} id="weight-controls">
            {AXES.map(([key, label]) => <label key={key}>
              <span>{label}</span>
              <input type="range" min="0" max="100" step="any" value={weights[key]}
                onChange={event => {
                  const value = Number(event.target.value);
                  setWeights({...work.settings.weights, [key]: Math.round(value)});
                }} />
              <output aria-hidden="true">{Math.round(weights[key])}</output>
            </label>)}
          </div>
        </section>
        <Ranking ranked={ranked} weights={weights} selected={selected} toggleCompany={toggleCompany} setHovered={setHovered} setFocused={setFocused} reduced={reduced} />
      </div>
    </div>}
  </>;
}
