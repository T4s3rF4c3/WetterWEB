import { useMemo } from 'react';
import { berlinDay, berlinHour, consensus, hourIcon } from '../lib/logic.ts';
import { CONDITION, date, n, weekday } from '../lib/format.ts';
import type { Forecast } from '../lib/types.ts';
import { nowIndex } from './Current.tsx';
import { WeatherIcon } from './Icons.tsx';

/** Stündliche Leiste von jetzt bis morgen Abend – je Stunde der Median aller Quellen. */
export function Hourly({ forecast, now }: { forecast: Forecast; now: number }) {
  const c = useMemo(
    () => ({
      temp: consensus(forecast, 'temperature').median,
      mm: consensus(forecast, 'precipitation').median,
      risk: consensus(forecast, 'precipProb').median,
      wind: consensus(forecast, 'wind').median,
      cloud: consensus(forecast, 'cloud').median,
    }),
    [forecast],
  );

  const { times } = forecast;
  const tomorrow = berlinDay(now + 86_400_000);
  const start = nowIndex(forecast, now);
  const hours: number[] = [];
  for (let i = start; i < times.length && berlinDay(times[i]) <= tomorrow; i++) {
    if (c.temp[i] !== null) hours.push(i);
  }
  if (hours.length < 2) return null;

  return (
    <section className="card col-full" aria-labelledby="hourly-h">
      <h2 id="hourly-h" className="card-title">
        Heute und morgen, stündlich
      </h2>
      <p className="muted">Je Stunde: Temperatur, Regenrisiko, Regenmenge und Wind als Median aller Quellen.</p>
      <ol className="hourly" tabIndex={0} aria-label="Stündliche Vorhersage, seitlich scrollbar">
        {hours.map((i) => {
          const hour = berlinHour(times[i]);
          const icon = hourIcon(c.mm[i] ?? 0, c.temp[i] ?? 5, c.cloud[i] ?? 100, forecast.isDay[i]);
          const risk = c.risk[i];
          const mm = c.mm[i] ?? 0;
          return (
            <li key={i} className={`${i === start ? 'is-now' : ''}${hour === 0 && i !== start ? ' is-newday' : ''}`}>
              <span className="h-day">{hour === 0 && i !== start ? `${weekday(times[i])} ${date(times[i])}` : ''}</span>
              <span className="h-time">{i === start ? 'Jetzt' : `${String(hour).padStart(2, '0')} Uhr`}</span>
              <span title={CONDITION[icon]}>
                <WeatherIcon kind={icon} size={34} />
                <span className="sr-only">{CONDITION[icon]}</span>
              </span>
              <strong className="h-temp">{n(c.temp[i])}°</strong>
              <span className={`h-risk${risk !== null && risk >= 30 ? ' is-wet' : ''}`}>
                {risk === null ? '–' : `${n(risk)} %`}
                <span className="sr-only"> Regenrisiko</span>
              </span>
              <span className="h-mm">{mm >= 0.1 ? `${n(mm, 1)} mm` : ''}</span>
              <span className="h-wind">
                {n(c.wind[i])} <small>km/h</small>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
