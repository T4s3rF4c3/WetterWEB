import type { ReactNode } from 'react';
import { apparentTemperature, compass, consensus, hourIcon } from '../lib/logic.ts';
import { CONDITION, n, time } from '../lib/format.ts';
import type { BsCurrent, DaySummary, Forecast, ParamId, Range, SunInfo } from '../lib/types.ts';

/** Index der Stunde, die „jetzt" am nächsten liegt. */
export function nowIndex(fc: Forecast, now: number): number {
  let best = 0;
  fc.times.forEach((t, i) => {
    if (Math.abs(t - now) < Math.abs(fc.times[best] - now)) best = i;
  });
  return best;
}

/** Alles, was die Seite über „jetzt" weiß: Messwerte der Station, sonst der Median der Modelle. */
export function snapshot(current: BsCurrent | null, forecast: Forecast | null, sun: SunInfo | null, now: number) {
  const w = current?.weather;
  const i = forecast ? nowIndex(forecast, now) : 0;
  const model = (p: ParamId) => {
    if (!forecast) return null;
    const c = consensus(forecast, p);
    return { median: c.median[i], min: c.min[i], max: c.max[i] };
  };
  const mTemp = model('temperature');
  const measured = typeof w?.temperature === 'number';
  const temp = w?.temperature ?? mTemp?.median ?? null;
  const humidity = w?.relative_humidity ?? null;
  const wind = w?.wind_speed_10 ?? model('wind')?.median ?? null;
  const cloud = w?.cloud_cover ?? model('cloud')?.median ?? null;
  return {
    measured,
    temp,
    modelTemp: mTemp,
    humidity,
    wind,
    cloud,
    gust: w?.wind_gust_speed_10 ?? model('gusts')?.median ?? null,
    windDir: w?.wind_direction_10 ?? null,
    rain: w?.precipitation_60 ?? null,
    dewPoint: w?.dew_point ?? null,
    pressure: w?.pressure_msl ?? null,
    visibility: w?.visibility ?? null,
    timestamp: w?.timestamp ?? null,
    station: current?.sources?.[0],
    icon:
      w?.icon ??
      hourIcon(model('precipitation')?.median ?? 0, temp ?? 5, cloud ?? 100, forecast ? forecast.isDay[i] : true),
    // Gefühlt: aus den Messwerten der Station berechnet, sonst der Modellwert
    feels:
      measured && temp !== null && humidity !== null && wind !== null
        ? apparentTemperature(temp, humidity, wind)
        : (sun?.feelsModel ?? null),
  };
}
export type Snapshot = ReturnType<typeof snapshot>;

/** Große Temperatur mit Wetterzustand und Tagesspanne. */
export function Hero({ snap, today }: { snap: Snapshot; today?: DaySummary }) {
  const { station, modelTemp } = snap;
  return (
    <>
      <p className="hero-temp">
        {n(snap.temp)}
        <span aria-hidden="true">°</span>
        <span className="sr-only"> Grad</span>
      </p>
      <p className="hero-cond">{CONDITION[snap.icon] ?? 'Aktuelles Wetter'}</p>
      {today && (
        <p className="hero-range">
          {/* Die Messung kann außerhalb der Vorhersage liegen, dann zählt sie als Tageswert */}
          <span>Höchstwert {n(Math.max(today.tMax.median, snap.temp ?? -Infinity))}°</span>
          <span>Tiefstwert {n(Math.min(today.tMin.median, snap.temp ?? Infinity))}°</span>
        </p>
      )}
      <p className="hero-note">
        {snap.measured && station
          ? `${n(snap.temp, 1)} °C an der DWD-Station ${station.station_name ?? 'in der Nähe'}` +
            (typeof station.distance === 'number' ? `, ${n(station.distance / 1000, 1)} km entfernt` : '') +
            (snap.timestamp ? `, ${time(Date.parse(snap.timestamp))} Uhr` : '')
          : 'Keine DWD-Messstation in der Nähe. Gezeigt wird der Median der Wettermodelle.'}
        {snap.measured && modelTemp && modelTemp.median !== null && (
          <>
            <br />
            Modelle für diese Stunde: {n(modelTemp.median, 1)} °C (Spanne {n(modelTemp.min, 1)} bis {n(modelTemp.max, 1)} °C)
          </>
        )}
      </p>
    </>
  );
}

/* ---------- Kacheln ---------- */

function Tile({ title, value, unit, note, children }: { title: string; value?: string; unit?: string; note?: string; children?: ReactNode }) {
  return (
    <section className="card tile">
      <h2 className="card-title">{title}</h2>
      {value !== undefined && (
        <p className="tile-value">
          {value}
          {unit && <small>{unit}</small>}
        </p>
      )}
      {children}
      {note && <p className="tile-note">{note}</p>}
    </section>
  );
}

const polar = (deg: number, r: number, c = 60): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [c + Math.cos(a) * r, c + Math.sin(a) * r];
};

function Ticks({ from, to, count, r }: { from: number; to: number; count: number; r: number }) {
  return (
    <g className="dial-ticks">
      {Array.from({ length: count }, (_, k) => {
        const deg = from + ((to - from) * k) / (count - 1);
        const [x1, y1] = polar(deg, r);
        const [x2, y2] = polar(deg, r - 6);
        return <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} />;
      })}
    </g>
  );
}

function WindDial({ speed, dir }: { speed: number | null; dir: number | null }) {
  const label = `Wind ${n(speed)} km/h${dir !== null ? ` aus ${compass(dir)}` : ''}`;
  return (
    <svg className="dial" viewBox="0 0 120 120" role="img" aria-label={label}>
      <Ticks from={0} to={355} count={72} r={57} />
      {(['N', 'O', 'S', 'W'] as const).map((c, k) => {
        const [x, y] = polar(k * 90, 43);
        return (
          <text key={c} className="dial-letter" x={x} y={y} dy="0.35em" textAnchor="middle">
            {c}
          </text>
        );
      })}
      {dir !== null && (
        // Pfeil zeigt, wohin der Wind weht
        <g className="dial-arrow" transform={`rotate(${dir + 180} 60 60)`}>
          <path d="M60 34V6M60 114V86" />
          <path d="M60 2l-5.5 11h11z" className="dial-head" />
          <circle cx="60" cy="112" r="3.5" className="dial-head" />
        </g>
      )}
      <text className="dial-value" x="60" y="60" dy="0.18em" textAnchor="middle">
        {n(speed)}
      </text>
      <text className="dial-unit" x="60" y="75" textAnchor="middle">
        km/h
      </text>
    </svg>
  );
}

const P_MIN = 980;
const P_MAX = 1045;

function PressureDial({ hpa }: { hpa: number }) {
  const f = Math.min(1, Math.max(0, (hpa - P_MIN) / (P_MAX - P_MIN)));
  const deg = -130 + f * 260;
  const [x1, y1] = polar(deg, 58);
  const [x2, y2] = polar(deg, 46);
  return (
    <svg className="dial" viewBox="0 0 120 120" role="img" aria-label={`Luftdruck ${n(hpa)} hPa`}>
      <Ticks from={-130} to={130} count={53} r={57} />
      <line className="dial-needle" x1={x1} y1={y1} x2={x2} y2={y2} />
      <text className="dial-value" x="60" y="60" dy="0.2em" textAnchor="middle">
        {n(hpa)}
      </text>
      <text className="dial-unit" x="60" y="78" textAnchor="middle">
        hPa
      </text>
      <text className="dial-unit" x="26" y="112" textAnchor="middle">
        Tief
      </text>
      <text className="dial-unit" x="94" y="112" textAnchor="middle">
        Hoch
      </text>
    </svg>
  );
}

function SunArc({ rise, set, now }: { rise: number; set: number; now: number }) {
  const x = (f: number) => 20 + 80 * f;
  const y = (f: number) => 40 - 30 * Math.sin(Math.PI * f);
  const f = Math.min(1.15, Math.max(-0.15, (now - rise) / (set - rise)));
  const path = Array.from({ length: 53 }, (_, k) => -0.15 + k * 0.025)
    .map((v, k) => `${k ? 'L' : 'M'}${x(v).toFixed(1)},${y(v).toFixed(1)}`)
    .join('');
  const up = f > 0 && f < 1;
  return (
    <svg className="sun-arc" viewBox="0 0 120 58" aria-hidden="true">
      <path className="sun-path" d={path} />
      <line className="sun-horizon" x1="2" x2="118" y1="40" y2="40" />
      <circle className={up ? 'sun-dot' : 'sun-dot is-down'} cx={x(f)} cy={y(f)} r="5" />
    </svg>
  );
}

const Meter = ({ value }: { value: number }) => (
  <span className="meter" aria-hidden="true">
    <i style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
  </span>
);

interface TilesProps {
  snap: Snapshot;
  sun: SunInfo | null;
  /** Sonnenstunden für heute */
  sunshine?: Range;
  today?: DaySummary;
  now: number;
}

export function Tiles({ snap, sun, sunshine, today, now }: TilesProps) {
  const { feels, temp } = snap;
  const sight = snap.visibility === null ? null : snap.visibility / 1000;
  const sunUp = sun?.sunrise && sun.sunset ? now >= sun.sunrise && now < sun.sunset : false;

  return (
    <div className="tiles">
      {feels !== null && (
        <Tile
          title="Gefühlt"
          value={`${n(feels)}°`}
          note={
            temp === null || Math.abs(feels - temp) < 1
              ? 'Ähnlich wie die tatsächliche Temperatur.'
              : feels < temp
                ? 'Der Wind lässt es kühler wirken.'
                : 'Die Luftfeuchte lässt es wärmer wirken.'
          }
        />
      )}
      {snap.wind !== null && (
        <Tile title="Wind" note={`Böen bis ${n(snap.gust)} km/h${snap.windDir !== null ? `, aus ${compass(snap.windDir)}` : ''}`}>
          <WindDial speed={snap.wind} dir={snap.windDir} />
        </Tile>
      )}
      {sun?.sunrise && sun.sunset && (
        <Tile
          title={sunUp ? 'Sonnenuntergang' : 'Sonnenaufgang'}
          value={time(sunUp ? sun.sunset : sun.sunrise)}
          note={
            (sunUp ? `Sonnenaufgang war um ${time(sun.sunrise)}` : `Sonnenuntergang um ${time(sun.sunset)}`) +
            (sunshine
              ? `\nSonnenstunden heute: ${n(sunshine.median, 1)} von ${n((sun.sunset - sun.sunrise) / 3_600_000, 1)} möglichen`
              : '')
          }
        >
          <SunArc rise={sun.sunrise} set={sun.sunset} now={now} />
        </Tile>
      )}
      {(snap.rain !== null || today) && (
        <Tile
          title="Niederschlag"
          value={n(snap.rain ?? today?.precip.median, 1)}
          unit="mm"
          note={
            snap.rain === null
              ? 'Erwartet für heute.'
              : `In der letzten Stunde.${today ? ` Für heute insgesamt ${n(today.precip.median, 1)} mm erwartet.` : ''}`
          }
        />
      )}
      {snap.humidity !== null && (
        <Tile title="Luftfeuchte" value={n(snap.humidity)} unit="%" note={`Der Taupunkt liegt bei ${n(snap.dewPoint, 1)} °C.`}>
          <Meter value={snap.humidity} />
        </Tile>
      )}
      {sight !== null && (
        <Tile
          title="Sicht"
          value={n(sight, sight < 10 ? 1 : 0)}
          unit="km"
          note={sight < 1 ? 'Nebel, sehr geringe Sicht.' : sight < 10 ? 'Eingeschränkte Sicht.' : sight < 30 ? 'Gute Sicht.' : 'Sehr klare Sicht.'}
        />
      )}
      {snap.pressure !== null && (
        <Tile title="Luftdruck">
          <PressureDial hpa={snap.pressure} />
        </Tile>
      )}
      {snap.cloud !== null && (
        <Tile title="Bewölkung" value={n(snap.cloud)} unit="%" note={snap.measured ? 'Anteil des bedeckten Himmels.' : 'Median der Wettermodelle.'}>
          <Meter value={snap.cloud} />
        </Tile>
      )}
    </div>
  );
}
