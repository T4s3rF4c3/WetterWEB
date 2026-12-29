import { useState } from 'react';
import { tempColor } from '../lib/logic.ts';
import { CONDITION, date, n, weekdayLong } from '../lib/format.ts';
import type { Agreement, DaySummary, EnsembleDay, Range } from '../lib/types.ts';
import { WeatherIcon } from './Icons.tsx';

const DOTS: Record<Agreement, number> = { hoch: 3, mittel: 2, gering: 1 };

interface Props {
  /** Tageswerte aus dailySummary() */
  all: DaySummary[];
  ensemble: Record<string, EnsembleDay>;
  sunshine: Record<string, Range>;
  today: string;
  nowTemp: number | null;
}

export function Week({ all, ensemble, sunshine, today, nowTemp }: Props) {
  const [span, setSpan] = useState<7 | 16>(7);
  const days = all.slice(0, span);
  if (!days.length) return null;
  const thin = days.some((d) => d.sourceCount <= 3);

  // Heller Balken: 80 % der Ensemble-Läufe; ohne Ensemble die Spanne der Modelle
  const band = (d: (typeof days)[number]) => {
    const e = ensemble[d.day];
    return e
      ? { lo: Math.min(e.tMin.lo, d.tMin.median), hi: Math.max(e.tMax.hi, d.tMax.median) }
      : { lo: d.tMin.min, hi: d.tMax.max };
  };
  const runs = Math.max(0, ...days.map((d) => ensemble[d.day]?.runs ?? 0));
  const lo = Math.min(...days.map((d) => band(d).lo));
  const hi = Math.max(...days.map((d) => band(d).hi));
  const pct = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;

  return (
    <section className="card col-full" aria-labelledby="week-h">
      <div className="card-head">
        <div>
          <h2 id="week-h" className="card-title">
            Die nächsten Tage
          </h2>
          <p className="muted">
            Je Tag der Median aller Quellen.{' '}
            {runs > 0
              ? `Die Farbe steht für die Temperatur. Der blasse Teil des Balkens und die Spanne zeigen, wo 80 % von ${runs} Rechenläufen (ECMWF und GFS) liegen. Als Regentag zählt ein Tag ab 1 mm, bei den Quellen wie beim Regenrisiko (Anteil der Läufe).`
              : 'Die Farbe steht für die Temperatur. Der blasse Teil des Balkens zeigt, wie weit die Quellen bei der Temperatur auseinanderliegen.'}
          </p>
        </div>
        {all.length > 7 && (
          <div className="segmented" role="group" aria-label="Zeitraum">
            <button type="button" aria-pressed={span === 7} onClick={() => setSpan(7)}>
              7 Tage
            </button>
            <button type="button" aria-pressed={span === 16} onClick={() => setSpan(16)}>
              {all.length} Tage
            </button>
          </div>
        )}
      </div>
      <div className="table-scroll">
        <table className="week">
          <thead>
            <tr>
              <th scope="col">Tag</th>
              <th scope="col">
                <span className="sr-only">Wetter</span>
              </th>
              <th scope="col">Temperatur</th>
              {runs > 0 && <th scope="col">Spanne Höchstwert</th>}
              <th scope="col">Niederschlag</th>
              {runs > 0 && <th scope="col" className="hide-s">Regenrisiko</th>}
              <th scope="col">Sonne</th>
              <th scope="col" className="hide-s">
                Böen
              </th>
              <th scope="col">Einigkeit</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => {
              const e = ensemble[d.day];
              const b = band(d);
              const s = sunshine[d.day];
              return (
              <tr key={d.day}>
                <th scope="row">
                  {d.day === today ? 'Heute' : weekdayLong(d.noon)}
                  <span className="muted"> {date(d.noon)}</span>
                </th>
                <td title={CONDITION[d.icon]}>
                  <WeatherIcon kind={d.icon} size={36} />
                  <span className="sr-only">{CONDITION[d.icon]}</span>
                  {e && Math.round(e.wetShare * 100) >= 10 && (
                    <span className="icon-risk show-s">
                      {Math.round(e.wetShare * 100)} %<span className="sr-only"> Regenrisiko</span>
                    </span>
                  )}
                </td>
                <td>
                  <div
                    className="temp-range"
                    title={
                      e
                        ? `80 % der Rechenläufe: Tiefstwert ${n(e.tMin.lo, 1)} bis ${n(e.tMin.hi, 1)} °C, Höchstwert ${n(e.tMax.lo, 1)} bis ${n(e.tMax.hi, 1)} °C`
                        : `Quellen: Tiefstwert ${n(d.tMin.min, 1)} bis ${n(d.tMin.max, 1)} °C, Höchstwert ${n(d.tMax.min, 1)} bis ${n(d.tMax.max, 1)} °C`
                    }
                  >
                    <span className="t-min">{n(d.tMin.median)}°</span>
                    <span className="track">
                      <i className="spread" style={{ left: `${pct(b.lo)}%`, right: `${100 - pct(b.hi)}%` }} />
                      <i
                        style={{
                          left: `${pct(d.tMin.median)}%`,
                          right: `${100 - pct(d.tMax.median)}%`,
                          background: `linear-gradient(90deg, ${tempColor(d.tMin.median)}, ${tempColor(d.tMax.median)})`,
                        }}
                      />
                      {d.day === today && nowTemp !== null && (
                        <i className="now-dot" style={{ left: `${Math.min(100, Math.max(0, pct(nowTemp)))}%` }} title="Jetzt" />
                      )}
                    </span>
                    <span className="t-max">{n(d.tMax.median)}°</span>
                  </div>
                </td>
                {runs > 0 && (
                  <td className="nowrap">{e ? `${n(e.tMax.lo)} bis ${n(e.tMax.hi)}°` : <span className="muted">–</span>}</td>
                )}
                <td>
                  {d.precip.max < 0.1 ? (
                    <span className="muted">trocken</span>
                  ) : (
                    <>
                      <strong>{n(d.precip.median, 1)} mm</strong>
                      <span className="muted sub">
                        {d.wetCount} von {d.sourceCount} Quellen mit Regen
                      </span>
                    </>
                  )}
                </td>
                {runs > 0 && (
                  <td className="hide-s">
                    {e ? (
                      <span className="risk">
                        <span className="risk-bar" aria-hidden="true">
                          <i style={{ width: `${Math.round(e.wetShare * 100)}%` }} />
                        </span>
                        {Math.round(e.wetShare * 100)} %
                      </span>
                    ) : (
                      <span className="muted">–</span>
                    )}
                  </td>
                )}
                <td className="nowrap">
                  {s ? (
                    <>
                      {n(s.median, 1)} Std.
                      <span className="muted sub">
                        {n(s.min, 1)} bis {n(s.max, 1)}
                      </span>
                    </>
                  ) : (
                    <span className="muted">–</span>
                  )}
                </td>
                <td className="hide-s nowrap">
                  {n(d.gust.median)} km/h
                  <span className="muted sub">
                    {n(d.gust.min)} bis {n(d.gust.max)}
                  </span>
                </td>
                <td>
                  {d.sourceCount < 2 ? (
                    <span className="muted">kein Vergleich</span>
                  ) : (
                    <span className="agree" data-level={d.agreement}>
                      <span className="agree-dots" aria-hidden="true">
                        {[1, 2, 3].map((k) => (
                          <i key={k} className={k <= DOTS[d.agreement] ? 'on' : undefined} />
                        ))}
                      </span>
                      {d.agreement}
                    </span>
                  )}
                  <span className="muted sub">
                    {d.sourceCount} {d.sourceCount === 1 ? 'Quelle' : 'Quellen'}
                  </span>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {thin && (
        <p className="muted long-range-note">
          Ab etwa Tag 8 rechnen nur noch wenige Modelle so weit. Die Werte zeigen dann eine Tendenz, keine verlässliche
          Vorhersage – auch wenn sich die verbliebenen Quellen einig sind.
          {runs > 0 && ' Wie sicher die Tendenz ist, zeigt die Spanne der Rechenläufe: je breiter, desto offener.'}
        </p>
      )}
    </section>
  );
}
