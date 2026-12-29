import type { ReactNode } from 'react';
import { n } from '../lib/format.ts';
import type { Agreement, DaySummary, EnsembleDay, Forecast, Range } from '../lib/types.ts';
import { HourStrip } from './Hourly.tsx';

const DOTS: Record<Agreement, number> = { hoch: 3, mittel: 2, gering: 1 };

function Fact({ label, value, note }: { label: string; value: ReactNode; note?: string }) {
  return (
    <div className="fact">
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong>
        {note && <span className="muted">{note}</span>}
      </dd>
    </div>
  );
}

interface Props {
  day: DaySummary;
  ensemble?: EnsembleDay;
  sunshine?: Range;
  forecast: Forecast;
  now: number;
  name: string;
}

/** Aufgeklappter Tag: Stundenverlauf und alle Einzelwerte mit ihrer Spanne. */
export function DayDetail({ day: d, ensemble: e, sunshine: s, forecast, now, name }: Props) {
  const spread = (runs: { lo: number; hi: number } | undefined, models: Range) =>
    runs ? `wahrscheinlich ${n(runs.lo)} bis ${n(runs.hi)}°` : `Quellen: ${n(models.min)} bis ${n(models.max)}°`;
  return (
    <>
      <HourStrip forecast={forecast} from={d.day} to={d.day} now={now} label={`Stundenverlauf ${name}`} />
      <dl className="facts">
        <Fact label="Höchstwert" value={`${n(d.tMax.median)}°`} note={spread(e?.tMax, d.tMax)} />
        <Fact label="Tiefstwert" value={`${n(d.tMin.median)}°`} note={spread(e?.tMin, d.tMin)} />
        <Fact
          label="Niederschlag"
          value={d.precip.max < 0.1 ? 'trocken' : `${n(d.precip.median, 1)} mm`}
          note={`${d.wetCount} von ${d.sourceCount} Quellen mit Regen`}
        />
        {e && <Fact label="Regenrisiko" value={`${Math.round(e.wetShare * 100)} %`} note={`aus ${e.runs} Rechenläufen`} />}
        {s && <Fact label="Sonne" value={`${n(s.median, 1)} Std.`} note={`Quellen: ${n(s.min, 1)} bis ${n(s.max, 1)}`} />}
        <Fact label="Böen" value={`${n(d.gust.median)} km/h`} note={`Quellen: ${n(d.gust.min)} bis ${n(d.gust.max)}`} />
        <Fact
          label="Einigkeit der Quellen"
          value={
            d.sourceCount < 2 ? (
              'kein Vergleich'
            ) : (
              <span className="agree">
                <span className="agree-dots" aria-hidden="true">
                  {[1, 2, 3].map((k) => (
                    <i key={k} className={k <= DOTS[d.agreement] ? 'on' : undefined} />
                  ))}
                </span>
                {d.agreement}
              </span>
            )
          }
          note={`${d.sourceCount} ${d.sourceCount === 1 ? 'Quelle' : 'Quellen'}`}
        />
      </dl>
    </>
  );
}
