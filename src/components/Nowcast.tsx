import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { WET_RATE, niceTicks, nowcastVerdict, rateLabel } from '../lib/logic.ts';
import type { NowcastVerdict } from '../lib/logic.ts';
import { n, time } from '../lib/format.ts';
import type { RatePoint } from '../lib/types.ts';
import { Icon } from './Icons.tsx';
import { useWidth } from './ModelChart.tsx';

const H = 170;
const M = { top: 12, right: 18, bottom: 24, left: 38 };
const MIN = 60_000;

function headline(v: NowcastVerdict, now: number): { title: string; sub: string } {
  const peak = `Stärkste Phase: ${rateLabel(v.peak)} (${n(v.peak, 1)} mm/h).`;
  switch (v.kind) {
    case 'dry':
      return { title: 'Trocken in den nächsten 2 Stunden', sub: 'Das DWD-Radar zeigt keinen Niederschlag im Anzug.' };
    case 'starts':
      return {
        title: `Regen ab etwa ${time(v.at!)} Uhr`,
        sub: `In rund ${Math.max(5, Math.round((v.at! - now) / MIN / 5) * 5)} Minuten. ${peak}`,
      };
    case 'ends':
      return { title: `Regen lässt gegen ${time(v.at!)} Uhr nach`, sub: peak };
    case 'lasting':
      return { title: 'Regen hält die nächsten 2 Stunden an', sub: peak };
    default:
      return { title: 'Kein Radar-Nowcast für diesen Ort', sub: 'Das DWD-Radar deckt nur Deutschland und die Grenzregionen ab.' };
  }
}

interface Props {
  radar: RatePoint[] | null;
  model: RatePoint[];
  now: number;
}

/** Kurzfassung für „Heute", führt zum Radar. */
export function RainTeaser({ radar, now }: { radar: RatePoint[] | null; now: number }) {
  const pts = (radar ?? []).filter((p) => p.t >= now - 35 * MIN && p.t <= now + 120 * MIN).sort((a, b) => a.t - b.t);
  const { title, sub } = headline(nowcastVerdict(pts, now), now);
  return (
    <a className="card teaser" href="#radar">
      <span>
        <span className="card-title">Regen</span>
        <strong>{title}</strong>
        <span className="muted">{sub}</span>
      </span>
      <Icon name="next" />
    </a>
  );
}

export function Nowcast({ radar, model, now }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const width = useWidth(wrap);
  const [hover, setHover] = useState<number | null>(null);

  const t0 = now - 30 * MIN;
  const t1 = now + 120 * MIN;
  const pts = (radar ?? []).filter((p) => p.t >= t0 - 5 * MIN && p.t <= t1).sort((a, b) => a.t - b.t);
  const verdict = nowcastVerdict(pts, now);
  const { title, sub } = headline(verdict, now);

  const modelPts = model.filter((p) => p.t > t0 && p.t - 15 * MIN < t1);
  const modelFuture = model.filter((p) => p.t > now && p.t <= t1 + 15 * MIN);
  const modelPeak = modelFuture.length ? Math.max(...modelFuture.map((p) => p.rate)) : null;
  /** Modellwert, der die Viertelstunde um t abdeckt */
  const modelAt = (t: number) => model.find((p) => t > p.t - 15 * MIN && t <= p.t)?.rate ?? null;

  let check: string | null = null;
  if (verdict.kind !== 'none' && modelPeak !== null) {
    const radarWet = verdict.peak >= WET_RATE;
    const modelWet = modelPeak >= WET_RATE;
    if (radarWet && modelWet) check = `Das ICON-Modell rechnet ebenfalls mit Regen (bis ${n(modelPeak, 1)} mm/h).`;
    else if (!radarWet && !modelWet) check = 'Das ICON-Modell rechnet ebenfalls mit keinem Regen.';
    else if (modelWet)
      check = `Das ICON-Modell rechnet dagegen mit Regen (bis ${n(modelPeak, 1)} mm/h). Für die nächsten zwei Stunden ist das Radar meist verlässlicher.`;
    else check = 'Das ICON-Modell sagt diesen Regen nicht vorher. Für die nächsten zwei Stunden ist das Radar meist verlässlicher.';
  }

  const pw = Math.max(0, width - M.left - M.right);
  const ph = H - M.top - M.bottom;
  const top = Math.max(2.5, verdict.peak * 1.15, (modelPeak ?? 0) * 1.15);
  const x = (t: number) => M.left + ((t - t0) / (t1 - t0)) * pw;
  const y = (v: number) => M.top + (1 - Math.min(v, top) / top) * ph;
  const barW = Math.max(1, (pw * 5 * MIN) / (t1 - t0) - 2);
  const ticks = niceTicks(0, top, 3);

  const xTicks: number[] = [];
  for (let t = Math.ceil(t0 / (30 * MIN)) * 30 * MIN; t <= t1; t += 30 * MIN) xTicks.push(t);

  const modelPath = modelPts
    .map((p) => {
      const a = Math.max(x(p.t - 15 * MIN), M.left);
      const b = Math.min(x(p.t), M.left + pw);
      return b > a ? `M${a.toFixed(1)},${y(p.rate).toFixed(1)}H${b.toFixed(1)}` : '';
    })
    .join('');

  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const t = t0 + ((e.clientX - box.left) / (box.width || 1)) * (t1 - t0) + 2.5 * MIN;
    let best = 0;
    pts.forEach((p, i) => {
      if (Math.abs(p.t - t) < Math.abs(pts[best].t - t)) best = i;
    });
    setHover(best);
  };
  const hp = hover !== null ? pts[hover] : undefined;
  const hx = hp ? x(hp.t - 2.5 * MIN) : 0;

  return (
    <section className="card" aria-labelledby="nowcast-h">
      <h2 id="nowcast-h" className="card-title">
        Regen in den nächsten 2 Stunden
      </h2>
      <p className="verdict">{title}</p>
      <p className="muted">
        {sub} {check}
      </p>

      {pts.length > 0 && (
        <>
          <div className="legend">
            <span className="legend-item">
              <i className="key key-box" style={{ background: 'var(--s1)' }} /> DWD-Radar, gemessen
            </span>
            <span className="legend-item">
              <i className="key key-box" style={{ background: 'var(--s1)', opacity: 0.45 }} /> DWD-Radar, Prognose
            </span>
            {modelPts.length > 0 && (
              <span className="legend-item">
                <i className="key" style={{ background: 'var(--s2)' }} /> ICON-Modell
              </span>
            )}
          </div>
          <div className="chart" ref={wrap}>
            {width > 0 && (
              <svg width={width} height={H} role="img" aria-label={`Niederschlagsrate in mm/h. ${title}.`}>
                {ticks.map((t) => (
                  <g key={t}>
                    <line className={t === 0 ? 'axis' : 'gridline'} x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} />
                    <text className="tick" x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end">
                      {n(t, top < 5 ? 1 : 0)}
                    </text>
                  </g>
                ))}
                {xTicks.map((t) => (
                  <text key={t} className="tick" x={x(t)} y={H - 7} textAnchor="middle">
                    {time(t)}
                  </text>
                ))}
                {pts.map((p, i) => {
                  const left = x(p.t - 5 * MIN) + 1;
                  if (p.rate <= 0 || left < M.left - 1) return null;
                  const h = Math.max(2, y(0) - y(p.rate));
                  return (
                    <rect
                      key={p.t}
                      className={`bar${hover === i ? ' is-hover' : ''}`}
                      x={left}
                      y={y(0) - h}
                      width={barW}
                      height={h}
                      rx={Math.min(3, barW / 2)}
                      opacity={p.t > now ? 0.45 : 1}
                    />
                  );
                })}
                {modelPath && <path className="model-step" d={modelPath} />}
                <line className="now-line" x1={x(now)} x2={x(now)} y1={M.top} y2={H - M.bottom} />
                <text className="now-label" x={x(now) + 5} y={M.top + 9}>
                  Jetzt
                </text>
                {hp && <line className="crosshair" x1={hx} x2={hx} y1={M.top} y2={H - M.bottom} />}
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
            {hp && (
              <div className="tooltip" style={hx > width / 2 ? { right: width - hx + 12, top: 4 } : { left: hx + 12, top: 4 }}>
                <p className="tooltip-head">
                  {time(hp.t - 5 * MIN)} bis {time(hp.t)} Uhr
                </p>
                <p className="tooltip-row">
                  <i className="key" style={{ background: 'var(--s1)' }} />
                  <strong>{n(hp.rate, 1)} mm/h</strong>
                  <span>
                    Radar{hp.t > now ? '-Prognose' : ''}, {rateLabel(hp.rate)}
                  </span>
                </p>
                {modelAt(hp.t) !== null && (
                  <p className="tooltip-row">
                    <i className="key" style={{ background: 'var(--s2)' }} />
                    <strong>{n(modelAt(hp.t), 1)} mm/h</strong>
                    <span>ICON-Modell</span>
                  </p>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
