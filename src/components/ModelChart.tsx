import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { PARAMS, PARAM_IDS, SOURCES, berlinHour, consensus, niceTicks } from '../lib/logic.ts';
import { date, dayTime, n, weekday } from '../lib/format.ts';
import type { Forecast, ParamId } from '../lib/types.ts';
import { nowIndex } from './Current.tsx';

export function useWidth(ref: RefObject<HTMLElement | null>): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}

export const sourceColor = (id: string) => `var(--s${SOURCES.findIndex((s) => s.id === id) + 1})`;
const sourceLabel = (id: string) => SOURCES.find((s) => s.id === id)?.label ?? id;

const H = 380;
const M = { top: 30, right: 14, bottom: 26, left: 44 };

/** Ab welcher Spanne die Quellen als „uneinig" gelten. */
const NOTABLE: Record<ParamId, number> = {
  temperature: 2,
  precipitation: 0.5,
  precipProb: 30,
  wind: 8,
  gusts: 12,
  cloud: 40,
};

export function ModelChart({ forecast, now }: { forecast: Forecast; now: number }) {
  const [param, setParam] = useState<ParamId>('temperature');
  const [hours, setHours] = useState<48 | 168 | 384>(48);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<number | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const width = useWidth(wrap);

  const { times, sources } = forecast;
  const meta = PARAMS[param];
  const visible = sources.filter((s) => !hidden.has(s));
  const cons = useMemo(() => consensus(forecast, param, hidden), [forecast, param, hidden]);
  const iNow = nowIndex(forecast, now);

  const [i0, i1] = useMemo(() => {
    if (hours !== 48) {
      // ab heute 00:00 Uhr: 7 Tage oder alles, was die Quellen liefern (bis 16 Tage)
      let b = times.length - 1;
      while (hours === 168 && b > 0 && times[b] > times[0] + 168 * 3_600_000) b--;
      return [0, b];
    }
    let a = times.findIndex((t) => t >= now - 3 * 3_600_000);
    if (a < 0) a = 0;
    let b = a;
    while (b < times.length - 1 && times[b + 1] <= times[a] + 48 * 3_600_000) b++;
    return [a, b];
  }, [times, hours, now]);

  const t0 = times[i0];
  const t1 = times[i1];
  const pw = Math.max(0, width - M.left - M.right);
  const ph = H - M.top - M.bottom;
  const x = (t: number) => M.left + ((t - t0) / (t1 - t0 || 1)) * pw;

  let lo = Infinity;
  let hi = -Infinity;
  for (let i = i0; i <= i1; i++) {
    const a = cons.min[i];
    const b = cons.max[i];
    if (a !== null) lo = Math.min(lo, a);
    if (b !== null) hi = Math.max(hi, b);
  }
  if (!Number.isFinite(lo)) [lo, hi] = [0, 1];
  if (param === 'precipProb' || param === 'cloud') [lo, hi] = [0, 100];
  else if (param === 'temperature') [lo, hi] = [Math.floor(lo - 1), Math.ceil(hi + 1)];
  else [lo, hi] = [0, Math.max(param === 'precipitation' ? 1 : 20, hi * 1.12)];
  const y = (v: number) => M.top + (1 - (v - lo) / (hi - lo)) * ph;
  const ticks = niceTicks(lo, hi, 5);

  const line = (vals: (number | null)[]) => {
    let d = '';
    let pen = false;
    for (let i = i0; i <= i1; i++) {
      const v = vals[i];
      if (v === null) {
        pen = false;
        continue;
      }
      d += `${pen ? 'L' : 'M'}${x(times[i]).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    }
    return d;
  };

  const band = () => {
    let d = '';
    let seg: number[] = [];
    const flush = () => {
      if (seg.length > 1) {
        const top = seg.map((i) => `${x(times[i]).toFixed(1)},${y(cons.max[i] as number).toFixed(1)}`);
        const bottom = [...seg].reverse().map((i) => `${x(times[i]).toFixed(1)},${y(cons.min[i] as number).toFixed(1)}`);
        d += `M${top.join('L')}L${bottom.join('L')}Z`;
      }
      seg = [];
    };
    for (let i = i0; i <= i1; i++) {
      if (cons.count[i] >= 2) seg.push(i);
      else flush();
    }
    flush();
    return d;
  };

  // Tagesgrenzen und Stundenbeschriftung
  const midnights: number[] = [];
  const hourTicks: number[] = [];
  const stepH = hours === 48 ? (pw < 520 ? 12 : 6) : hours === 384 || pw < 700 ? 24 : 12;
  for (let i = i0; i <= i1; i++) {
    const h = berlinHour(times[i]);
    if (h === 0 && i > i0) midnights.push(i);
    else if (h % stepH === 0 && h !== 0) hourTicks.push(i);
  }
  const dayStarts = [i0, ...midnights];
  const dayLabels = dayStarts
    .map((s, k) => ({ s, w: x(times[dayStarts[k + 1] ?? i1]) - x(times[s]) }))
    .filter(({ w }) => w >= 30);

  // Wo liegen die Quellen am weitesten auseinander?
  const insight = useMemo(() => {
    let best = -1;
    let spread = 0;
    for (let i = Math.max(i0, iNow); i <= i1; i++) {
      if (cons.count[i] < 2) continue;
      const s = (cons.max[i] as number) - (cons.min[i] as number);
      if (s > spread) [spread, best] = [s, i];
    }
    return { best, spread };
  }, [cons, i0, i1, iNow]);

  const toggle = (id: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (visible.length > 1) next.add(id);
      return next;
    });

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - box.left) / (box.width || 1)) * (t1 - t0);
    let best = i0;
    for (let i = i0; i <= i1; i++) if (Math.abs(times[i] - t) < Math.abs(times[best] - t)) best = i;
    setHover(best);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const cur = hover ?? Math.min(Math.max(iNow, i0), i1);
    setHover(Math.min(i1, Math.max(i0, cur + (e.key === 'ArrowRight' ? 1 : -1))));
  };

  const hx = hover !== null && hover >= i0 && hover <= i1 ? x(times[hover]) : null;
  const tableStep = hours === 48 ? 3 : hours === 168 ? 6 : 12;
  const tableRows: number[] = [];
  for (let i = i0; i <= i1; i += tableStep) tableRows.push(i);

  return (
    <section className="card col-full" aria-labelledby="models-h">
      <div className="card-head">
        <div>
          <h2 id="models-h" className="card-title">
            Modellvergleich
          </h2>
          <p className="muted">
            {insight.best < 0
              ? 'Zu wenige Quellen für einen Vergleich.'
              : insight.spread < NOTABLE[param]
                ? `${sources.length} Quellen liegen im gesamten Zeitraum eng beieinander.`
                : `Am weitesten auseinander liegen die Quellen ${dayTime(times[insight.best])} Uhr: ${n(cons.min[insight.best], meta.digits)} bis ${n(cons.max[insight.best], meta.digits)} ${meta.unit}.`}
          </p>
        </div>
        <div className="filters">
          <div className="segmented" role="group" aria-label="Messgröße">
            {PARAM_IDS.map((p) => (
              <button key={p} type="button" aria-pressed={p === param} onClick={() => setParam(p)}>
                {PARAMS[p].label}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Zeitraum">
            <button type="button" aria-pressed={hours === 48} onClick={() => setHours(48)}>
              48 Stunden
            </button>
            <button type="button" aria-pressed={hours === 168} onClick={() => setHours(168)}>
              7 Tage
            </button>
            <button type="button" aria-pressed={hours === 384} onClick={() => setHours(384)}>
              16 Tage
            </button>
          </div>
        </div>
      </div>

      <div className="legend">
        <span className="legend-item">
          <i className="key key-median" /> Median
        </span>
        <span className="legend-item">
          <i className="key key-band" /> Spanne aller Quellen
        </span>
        {sources.map((s) => (
          <button
            key={s}
            type="button"
            className="legend-item legend-toggle"
            aria-pressed={!hidden.has(s)}
            title={SOURCES.find((d) => d.id === s)?.note}
            onClick={() => toggle(s)}
          >
            <i className="key" style={{ background: sourceColor(s) }} /> {sourceLabel(s)}
          </button>
        ))}
      </div>

      <div className="chart" ref={wrap}>
        {width > 0 && (
          <svg
            width={width}
            height={H}
            role="img"
            tabIndex={0}
            aria-label={`${meta.label} in ${meta.unit}: Vorhersagen von ${sources.length} Quellen. Mit den Pfeiltasten stundenweise ablesen.`}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line className="gridline" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
                <text className="tick" x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {n(t, meta.digits && Math.abs(hi - lo) < 5 ? 1 : 0)}
                </text>
              </g>
            ))}
            <text className="tick" x={M.left - 8} y={14} textAnchor="end">
              {meta.unit}
            </text>

            {midnights.map((i) => (
              <line key={i} className="day-line" x1={x(times[i])} x2={x(times[i])} y1={M.top - 14} y2={H - M.bottom} />
            ))}
            {dayLabels.map(({ s, w }) => (
              <text key={s} className="day-label" x={x(times[s]) + 6} y={14}>
                {weekday(times[s] + 1)} {w >= 62 ? date(times[s] + 1) : ''}
              </text>
            ))}
            {hourTicks.map((i) => (
              <text key={i} className="tick" x={x(times[i])} y={H - 8} textAnchor="middle">
                {String(berlinHour(times[i])).padStart(2, '0')} Uhr
              </text>
            ))}

            <path className="band" d={band()} />
            {visible.map((s) => (
              <path key={s} className="src-line" d={line(forecast.series[s][param])} stroke={sourceColor(s)} />
            ))}
            <path className="median-line" d={line(cons.median)} />

            {now >= t0 && now <= t1 && (
              <g>
                <line className="now-line" x1={x(now)} x2={x(now)} y1={M.top} y2={H - M.bottom} />
                <text className="now-label" x={x(now) + 5} y={M.top + 11}>
                  Jetzt
                </text>
              </g>
            )}

            {hx !== null && hover !== null && (
              <g pointerEvents="none">
                <line className="crosshair" x1={hx} x2={hx} y1={M.top} y2={H - M.bottom} />
                {visible.map((s) => {
                  const v = forecast.series[s][param][hover];
                  return v === null ? null : <circle key={s} className="dot" cx={hx} cy={y(v)} r={4} fill={sourceColor(s)} />;
                })}
                {cons.median[hover] !== null && (
                  <circle className="dot dot-median" cx={hx} cy={y(cons.median[hover] as number)} r={5} />
                )}
              </g>
            )}
            <rect
              x={M.left}
              y={M.top}
              width={pw}
              height={ph}
              fill="transparent"
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}

        {hx !== null && hover !== null && (
          <div
            className="tooltip"
            style={hx > width / 2 ? { right: width - hx + 14, top: M.top } : { left: hx + 14, top: M.top }}
          >
            <p className="tooltip-head">{dayTime(times[hover])} Uhr</p>
            <p className="tooltip-row">
              <i className="key key-median" />
              <strong>
                {n(cons.median[hover], meta.digits)} {meta.unit}
              </strong>
              <span>Median</span>
            </p>
            {visible.map((s) => (
              <p className="tooltip-row" key={s}>
                <i className="key" style={{ background: sourceColor(s) }} />
                <strong>{n(forecast.series[s][param][hover], meta.digits)}</strong>
                <span>{sourceLabel(s)}</span>
              </p>
            ))}
          </div>
        )}
      </div>

      <details className="table-view">
        <summary>Werte als Tabelle</summary>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Zeit</th>
                <th scope="col">Median</th>
                {visible.map((s) => (
                  <th scope="col" key={s}>
                    {sourceLabel(s)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((i) => (
                <tr key={i}>
                  <th scope="row">{dayTime(times[i])}</th>
                  <td>
                    <strong>{n(cons.median[i], meta.digits)}</strong>
                  </td>
                  {visible.map((s) => (
                    <td key={s}>{n(forecast.series[s][param][i], meta.digits)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
