import { useLayoutEffect, useRef, useState } from 'react';
import { tempColor } from '../lib/logic.ts';
import { CONDITION, date, n, weekdayLong } from '../lib/format.ts';
import type { DaySummary, EnsembleDay, Forecast, Range } from '../lib/types.ts';
import { DayDetail } from './DayDetail.tsx';
import { Icon, WeatherIcon } from './Icons.tsx';

interface Props {
  /** Tageswerte aus dailySummary() */
  all: DaySummary[];
  ensemble: Record<string, EnsembleDay>;
  sunshine: Record<string, Range>;
  today: string;
  nowTemp: number | null;
  forecast: Forecast;
  now: number;
}

export function Week({ all, ensemble, sunshine, today, nowTemp, forecast, now }: Props) {
  const [span, setSpan] = useState<7 | 16>(7);
  const [open, setOpen] = useState<string | null>(null);

  // Es ist immer nur ein Tag offen. Schließt sich dabei einer weiter oben, bleibt die angeklickte Zeile trotzdem an ihrem Platz.
  const clicked = useRef<{ row: HTMLElement; top: number } | null>(null);
  const toggle = (day: string, row: HTMLElement) => {
    clicked.current = { row, top: row.getBoundingClientRect().top };
    setOpen((o) => (o === day ? null : day));
  };
  useLayoutEffect(() => {
    if (!clicked.current) return;
    const { row, top } = clicked.current;
    clicked.current = null;
    window.scrollBy(0, row.getBoundingClientRect().top - top);
  }, [open]);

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
          <p className="muted">Ein Klick auf den Tag zeigt Stundenverlauf und Einzelwerte.</p>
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
      <ul className="days">
        {days.map((d) => {
          const e = ensemble[d.day];
          const b = band(d);
          const name = d.day === today ? 'Heute' : weekdayLong(d.noon);
          const isOpen = open === d.day;
          const risk = e ? Math.round(e.wetShare * 100) : null;
          return (
            <li key={d.day} className={isOpen ? 'is-open' : undefined}>
              <h3>
                <button
                  type="button"
                  className="day-row"
                  aria-expanded={isOpen}
                  aria-controls={`day-${d.day}`}
                  onClick={(ev) => toggle(d.day, ev.currentTarget)}
                >
                  <span className="day-name">
                    {name} <span className="muted">{date(d.noon)}</span>
                  </span>
                  <span className="day-icon">
                    <WeatherIcon kind={d.icon} size={36} />
                  </span>
                  <span className="day-cond">{CONDITION[d.icon]}</span>
                  <span className="temp-range">
                    <span className="t-min">
                      <span className="sr-only">Tiefstwert </span>
                      {n(d.tMin.median)}°</span>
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
                        <i className="now-dot" style={{ left: `${Math.min(100, Math.max(0, pct(nowTemp)))}%` }} />
                      )}
                    </span>
                    <span className="t-max">
                      <span className="sr-only">Höchstwert </span>
                      {n(d.tMax.median)}°</span>
                  </span>
                  <span className={`day-rain${(risk ?? 0) >= 30 ? ' is-wet' : ''}`}>
                    {risk !== null ? (
                      <>
                        {risk} %<span className="sr-only"> Regenrisiko</span>
                      </>
                    ) : d.precip.median >= 0.1 ? (
                      `${n(d.precip.median, 1)} mm`
                    ) : (
                      'trocken'
                    )}
                  </span>
                  <Icon name="next" />
                </button>
              </h3>
              <div id={`day-${d.day}`} className="day-detail" hidden={!isOpen}>
                {isOpen && (
                  <DayDetail day={d} ensemble={e} sunshine={sunshine[d.day]} forecast={forecast} now={now} name={name} />
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {thin && (
        <p className="muted long-range-note">
          Ab etwa Tag 8 rechnen nur noch wenige Modelle so weit. Die Werte zeigen dann eine Tendenz, keine verlässliche
          Vorhersage – auch wenn sich die verbliebenen Quellen einig sind.
          {runs > 0 && ' Wie sicher die Tendenz ist, zeigt die Spanne der Rechenläufe: je breiter, desto offener.'}
        </p>
      )}
      <details className="help">
        <summary>So liest du die Liste</summary>
        <p className="muted">
          {runs > 0
            ? `Jeder Wert ist der Median aller Quellen. Die Farbe steht für die Temperatur. Der blasse Teil des Balkens und „wahrscheinlich“ zeigen, wo 80 % von ${runs} Rechenläufen (ECMWF und GFS) liegen. Die Prozentzahl ist das Regenrisiko: der Anteil der Läufe mit mindestens 1 mm. Auch bei den Quellen zählt ein Tag ab 1 mm als Regentag.`
            : 'Jeder Wert ist der Median aller Quellen. Die Farbe steht für die Temperatur. Der blasse Teil des Balkens zeigt, wie weit die Quellen bei der Temperatur auseinanderliegen.'}
        </p>
      </details>
    </section>
  );
}
