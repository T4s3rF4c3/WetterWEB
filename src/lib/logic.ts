// Reine Rechenlogik ohne Browser-Abhängigkeiten – wird von tests/logic.test.ts geprüft.
import type {
  Agreement,
  BsHour,
  Consensus,
  DaySummary,
  EnsembleDay,
  Forecast,
  OmEnsemble,
  OmResponse,
  ParamId,
  Range,
  RatePoint,
  Series,
  ZipResponse,
} from './types.ts';

export const PARAMS: Record<ParamId, { label: string; unit: string; digits: number }> = {
  temperature: { label: 'Temperatur', unit: '°C', digits: 1 },
  precipitation: { label: 'Niederschlag', unit: 'mm/h', digits: 1 },
  precipProb: { label: 'Regenrisiko', unit: '%', digits: 0 },
  wind: { label: 'Wind', unit: 'km/h', digits: 0 },
  gusts: { label: 'Böen', unit: 'km/h', digits: 0 },
  cloud: { label: 'Bewölkung', unit: '%', digits: 0 },
};
export const PARAM_IDS = Object.keys(PARAMS) as ParamId[];

/** Feste Reihenfolge = feste Farbe je Quelle (Farbe folgt der Quelle, nie dem Rang). */
export const SOURCES: Array<{ id: string; label: string; note: string }> = [
  { id: 'mosmix', label: 'DWD MOSMIX', note: 'Stationsbezogene DWD-Vorhersage, bis jetzt Messwerte' },
  { id: 'icon_seamless', label: 'DWD ICON', note: 'ICON-D2 / ICON-EU / ICON global' },
  { id: 'ecmwf_ifs025', label: 'ECMWF IFS', note: 'Europäisches Zentrum für mittelfristige Vorhersage' },
  { id: 'gfs_seamless', label: 'NOAA GFS', note: 'US-Wetterdienst, globales Modell' },
  { id: 'meteofrance_seamless', label: 'Météo-France', note: 'AROME / ARPEGE' },
  { id: 'ukmo_seamless', label: 'UK Met Office', note: 'UKV / Global 10 km' },
  // Bewusst nicht „knmi_seamless": das füllt ab Stunde 59 mit ECMWF-Werten auf und zählt ECMWF doppelt
  { id: 'knmi_harmonie_arome_europe', label: 'KNMI Harmonie', note: 'Niederländischer Wetterdienst, reicht 2,5 Tage' },
];
export const OM_MODELS = SOURCES.filter((s) => s.id !== 'mosmix').map((s) => s.id);

const OM_VARS: Record<ParamId, string> = {
  temperature: 'temperature_2m',
  precipitation: 'precipitation',
  precipProb: 'precipitation_probability',
  wind: 'wind_speed_10m',
  gusts: 'wind_gusts_10m',
  cloud: 'cloud_cover',
};
export const OM_HOURLY = Object.values(OM_VARS).join(',');

const BS_VARS: Record<ParamId, keyof BsHour> = {
  temperature: 'temperature',
  precipitation: 'precipitation',
  precipProb: 'precipitation_probability',
  wind: 'wind_speed',
  gusts: 'wind_gust_speed',
  cloud: 'cloud_cover',
};

const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Führt Open-Meteo-Modelle und DWD-MOSMIX auf ein gemeinsames Stundenraster zusammen. */
export function buildForecast(om: OmResponse | null, mosmix: BsHour[] | null): Forecast | null {
  const mos = (mosmix ?? [])
    .map((h) => ({ t: Date.parse(h.timestamp), h }))
    .filter((e) => Number.isFinite(e.t));
  const times = om?.hourly?.time?.length ? om.hourly.time.map((s) => s * 1000) : mos.map((e) => e.t);
  if (!times.length) return null;

  const series: Record<string, Series> = {};
  const hourly = om?.hourly;
  if (hourly) {
    for (const model of OM_MODELS) {
      const s = {} as Series;
      for (const p of PARAM_IDS) {
        const raw = hourly[`${OM_VARS[p]}_${model}`];
        s[p] = times.map((_, i) => num(raw?.[i]));
      }
      if (s.temperature.some((v) => v !== null)) series[model] = s;
    }
  }
  if (mos.length) {
    const byTime = new Map(mos.map((e) => [e.t, e.h]));
    const s = {} as Series;
    for (const p of PARAM_IDS) s[p] = times.map((t) => num(byTime.get(t)?.[BS_VARS[p]]));
    if (s.temperature.some((v) => v !== null)) series.mosmix = s;
  }
  const sources = SOURCES.map((s) => s.id).filter((id) => series[id]);
  // Tag oder Nacht liefert Open-Meteo je Modell; ohne Modelle hilft eine grobe Uhrzeit-Regel
  const dayRaw = OM_MODELS.map((m) => hourly?.[`is_day_${m}`]).find((a) => a?.some((v) => v !== null));
  const isDay = times.map((t, i) => {
    const v = num(dayRaw?.[i]);
    if (v !== null) return v === 1;
    const h = berlinHour(t);
    return h >= 7 && h < 19;
  });
  return sources.length ? { times, sources, series, isDay } : null;
}

export function median(values: number[]): number {
  const a = [...values].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** Median und Spanne über alle aktiven Quellen, je Stunde. */
export function consensus(fc: Forecast, param: ParamId, hidden: ReadonlySet<string> = new Set()): Consensus {
  const active = fc.sources.filter((s) => !hidden.has(s));
  const out: Consensus = { median: [], min: [], max: [], count: [] };
  for (let i = 0; i < fc.times.length; i++) {
    const vals: number[] = [];
    for (const s of active) {
      const v = fc.series[s][param][i];
      if (v !== null) vals.push(v);
    }
    out.count.push(vals.length);
    out.median.push(vals.length ? median(vals) : null);
    out.min.push(vals.length ? Math.min(...vals) : null);
    out.max.push(vals.length ? Math.max(...vals) : null);
  }
  return out;
}

const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Berlin',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' });

export const berlinDay = (ms: number): string => dayFmt.format(ms);
export const berlinHour = (ms: number): number => Number(hourFmt.format(ms));

const range = (vals: number[]): Range => ({ median: median(vals), min: Math.min(...vals), max: Math.max(...vals) });

export function rateAgreement(tMaxSpread: number, wetShare: number): Agreement {
  const split = Math.min(wetShare, 1 - wetShare); // 0 = alle einig, 0.5 = halbe-halbe
  if (tMaxSpread > 4 || split > 0.35) return 'gering';
  if (tMaxSpread <= 2 && split <= 0.15) return 'hoch';
  return 'mittel';
}

export function dayIcon(precipMm: number, tMax: number, cloud: number): string {
  if (precipMm >= 1) return tMax <= 1 ? 'snow' : 'rain';
  if (precipMm >= 0.2) return tMax <= 1 ? 'snow' : 'showers';
  if (cloud < 25) return 'clear-day';
  if (cloud < 70) return 'partly-cloudy-day';
  return 'cloudy';
}

/** Symbol für eine einzelne Stunde aus Niederschlag (mm/h), Temperatur und Bewölkung. */
export function hourIcon(precipMm: number, temp: number, cloud: number, isDay: boolean): string {
  if (precipMm >= 0.2) return temp <= 0.5 ? 'snow' : temp <= 2 ? 'sleet' : 'rain';
  if (cloud < 25) return isDay ? 'clear-day' : 'clear-night';
  if (cloud < 70) return isDay ? 'partly-cloudy-day' : 'partly-cloudy-night';
  return 'cloudy';
}

const WET_ICONS = new Set(['rain', 'showers', 'sleet', 'hail', 'thunderstorm']);
const TWILIGHT = 40 * 60_000;

/** Hintergrund-Stimmung der Seite aus Wettersymbol und Sonnenstand. */
export function skyKind(icon: string, now: number, sunrise: number | null, sunset: number | null, isDay: boolean): string {
  const known = sunrise !== null && sunset !== null;
  const phase = (known ? now >= sunrise && now < sunset : isDay) ? 'day' : 'night';
  if (WET_ICONS.has(icon)) return `rain-${phase}`;
  if (icon === 'snow') return `snow-${phase}`;
  if (icon.startsWith('clear') || icon.startsWith('partly')) {
    const twilight = known && Math.min(Math.abs(now - sunrise), Math.abs(now - sunset)) <= TWILIGHT;
    return twilight ? 'dusk' : `clear-${phase}`;
  }
  return `cloudy-${phase}`;
}

const TEMP_STOPS: Array<[number, [number, number, number]]> = [
  [-15, [150, 140, 245]],
  [-5, [96, 170, 248]],
  [5, [86, 208, 222]],
  [14, [146, 214, 96]],
  [21, [246, 212, 64]],
  [28, [250, 156, 56]],
  [36, [240, 82, 64]],
];

/** Feste Farbe je Temperatur, damit gleiche Werte an jedem Tag gleich aussehen. */
export function tempColor(t: number): string {
  const first = TEMP_STOPS[0];
  const last = TEMP_STOPS[TEMP_STOPS.length - 1];
  const v = Math.min(last[0], Math.max(first[0], t));
  const k = Math.max(1, TEMP_STOPS.findIndex(([s]) => s >= v));
  const [a, ca] = TEMP_STOPS[k - 1];
  const [b, cb] = TEMP_STOPS[k];
  const f = (v - a) / (b - a);
  return `rgb(${ca.map((c, i) => Math.round(c + (cb[i] - c) * f)).join(', ')})`;
}

/** Tageswerte je Quelle bilden und dann über die Quellen zusammenfassen. */
export function dailySummary(fc: Forecast): DaySummary[] {
  const groups = new Map<string, number[]>();
  fc.times.forEach((t, i) => {
    // Stundenwerte gelten für die Stunde davor: 00:00 gehört noch zum Vortag
    const d = berlinDay(t - 1);
    let g = groups.get(d);
    if (!g) groups.set(d, (g = []));
    g.push(i);
  });

  const out: DaySummary[] = [];
  for (const [day, idx] of groups) {
    if (idx.length < 12) continue;
    const tMax: number[] = [];
    const tMin: number[] = [];
    const precip: number[] = [];
    const gust: number[] = [];
    const cloud: number[] = [];
    for (const src of fc.sources) {
      const s = fc.series[src];
      const pick = (p: ParamId, only?: (i: number) => boolean) =>
        idx.filter((i) => !only || only(i)).map((i) => s[p][i]).filter((v): v is number => v !== null);
      const temps = pick('temperature');
      if (temps.length < idx.length * 0.75) continue; // Quelle deckt den Tag nicht ab
      tMax.push(Math.max(...temps));
      tMin.push(Math.min(...temps));
      precip.push(pick('precipitation').reduce((a, b) => a + b, 0));
      const g = pick('gusts');
      if (g.length) gust.push(Math.max(...g));
      const c = pick('cloud', (i) => {
        const h = berlinHour(fc.times[i]);
        return h >= 8 && h <= 18;
      });
      if (c.length) cloud.push(c.reduce((a, b) => a + b, 0) / c.length);
    }
    if (!tMax.length) continue;
    const wetCount = precip.filter((p) => p >= WET_DAY_MM).length; // gleiche Schwelle wie beim Ensemble
    const rMax = range(tMax);
    const rPrecip = range(precip);
    out.push({
      day,
      noon: fc.times[idx[Math.floor(idx.length / 2)]],
      sourceCount: tMax.length,
      tMax: rMax,
      tMin: range(tMin),
      precip: rPrecip,
      gust: gust.length ? range(gust) : { median: 0, min: 0, max: 0 },
      wetCount,
      icon: dayIcon(rPrecip.median, rMax.median, cloud.length ? median(cloud) : 100),
      agreement: rateAgreement(rMax.max - rMax.min, wetCount / tMax.length),
    });
  }
  return out;
}

/** Sonnenstunden je Tag über alle Quellen, die den ganzen Tag abdecken. */
export function sunHours(om: OmResponse | null, mosmix: BsHour[] | null): Record<string, Range> {
  const values: Record<string, number[]> = {};
  const add = (day: string, hours: number) => (values[day] ??= []).push(hours);

  const daily = om?.daily;
  daily?.time.forEach((s, i) => {
    const day = berlinDay(s * 1000);
    for (const m of OM_MODELS) {
      const v = num(daily[`sunshine_duration_${m}`]?.[i]);
      if (v !== null) add(day, v / 3600);
    }
  });

  const minutes: Record<string, number[]> = {};
  for (const h of mosmix ?? []) {
    const v = num(h.sunshine);
    if (v !== null) (minutes[berlinDay(Date.parse(h.timestamp) - 1)] ??= []).push(v);
  }
  for (const [day, list] of Object.entries(minutes)) {
    if (list.length >= 23) add(day, list.reduce((a, b) => a + b, 0) / 60); // 23 Stunden bei der Zeitumstellung
  }
  return Object.fromEntries(Object.entries(values).map(([day, v]) => [day, range(v)]));
}

/** Quantil einer aufsteigend sortierten Liste, linear interpoliert. */
export function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const i = Math.floor(pos);
  const next = sorted[Math.min(i + 1, sorted.length - 1)];
  return sorted[i] + (next - sorted[i]) * (pos - i);
}

export const WET_DAY_MM = 1; // ab hier zählt ein Tag als Regentag – für Quellen und Rechenläufe
const MIN_RUNS = 10;

/**
 * Fasst die einzelnen Rechenläufe der Ensembles (ECMWF, GFS) je Tag zusammen.
 * Die Reihen heißen z. B. „temperature_2m_max_member07_ecmwf_ifs025_ensemble";
 * der Kontrolllauf trägt kein „member" im Namen und zählt mit.
 */
export function ensembleDays(res: OmEnsemble | null): Record<string, EnsembleDay> {
  const out: Record<string, EnsembleDay> = {};
  const daily = res?.daily;
  if (!daily?.time) return out;
  const keys = Object.keys(daily);
  const collect = (prefix: string, i: number) =>
    keys
      .filter((k) => k.startsWith(prefix))
      .map((k) => num(daily[k][i]))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
  daily.time.forEach((t, i) => {
    const max = collect('temperature_2m_max', i);
    const min = collect('temperature_2m_min', i);
    const rain = collect('precipitation_sum', i);
    if (max.length < MIN_RUNS || min.length < MIN_RUNS || rain.length < MIN_RUNS) return;
    // Zeitstempel = lokale Mitternacht; +12 h macht die Tageszuordnung robust
    out[berlinDay(t * 1000 + 12 * 3_600_000)] = {
      runs: max.length,
      tMax: { lo: quantile(max, 0.1), hi: quantile(max, 0.9) },
      tMin: { lo: quantile(min, 0.1), hi: quantile(min, 0.9) },
      wetShare: rain.filter((v) => v >= WET_DAY_MM).length / rain.length,
    };
  });
  return out;
}

export const WET_RATE = 0.1; // mm/h – darunter gilt es als trocken

export interface NowcastVerdict {
  kind: 'none' | 'dry' | 'starts' | 'ends' | 'lasting';
  /** Zeitpunkt des Umschwungs (Beginn bzw. Ende des Regens) */
  at?: number;
  peak: number;
}

/** Kernaussage für die nächsten zwei Stunden aus dem Radar-Nowcast. */
export function nowcastVerdict(points: RatePoint[], now: number): NowcastVerdict {
  const fut = points.filter((p) => p.t >= now - 5 * 60_000).sort((a, b) => a.t - b.t);
  if (!fut.length) return { kind: 'none', peak: 0 };
  const peak = Math.max(...fut.map((p) => p.rate));
  const wet = (p: RatePoint) => p.rate >= WET_RATE;
  if (wet(fut[0])) {
    // Ende erst, wenn es zwei Schritte in Folge trocken ist (kurze Lücken zählen nicht)
    const end = fut.findIndex((p, i) => !wet(p) && (i + 1 >= fut.length || !wet(fut[i + 1])));
    return end === -1 ? { kind: 'lasting', peak } : { kind: 'ends', at: fut[end].t, peak };
  }
  const start = fut.find(wet);
  return start ? { kind: 'starts', at: start.t, peak } : { kind: 'dry', peak };
}

export function rateLabel(rate: number): string {
  if (rate < WET_RATE) return 'trocken';
  if (rate < 2.5) return 'leichter Regen';
  if (rate < 10) return 'mäßiger Regen';
  if (rate < 50) return 'starker Regen';
  return 'Starkregen';
}

/**
 * Gefühlte Temperatur nach Steadman in der Form des australischen Wetterdienstes
 * (ohne Sonneneinstrahlung): Feuchte macht es wärmer, Wind kälter.
 */
export function apparentTemperature(tempC: number, humidityPct: number, windKmh: number): number {
  const vapour = (humidityPct / 100) * 6.105 * Math.exp((17.27 * tempC) / (237.7 + tempC)); // Dampfdruck in hPa
  return tempC + 0.33 * vapour - 0.7 * (windKmh / 3.6) - 4;
}

const COMPASS = ['N', 'NNO', 'NO', 'ONO', 'O', 'OSO', 'SO', 'SSO', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (deg: number): string => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

/** „Schöne" Achsenwerte (1/2/5 × 10ⁿ) zwischen min und max. */
export function niceTicks(min: number, max: number, target = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Math.round(v / step) * step);
  return ticks;
}

/** Bright-Sky-Radarwerte (0,01 mm je 5 min) in mm/h. */
export const radarToRate = (v: number): number => (v / 100) * 12;

/**
 * Orte zu einer deutschen Postleitzahl. Bei kreisfreien Städten sind im Datenbestand die Spalten
 * verrutscht (latitude „14612" für Dresden), solche Einträge kommen mit lat/lon = null zurück.
 */
export function zipPlaces(res: ZipResponse): Array<{ name: string; region?: string; lat: number | null; lon: number | null }> {
  return (res.places ?? []).map((p) => {
    const lat = Number(p.latitude);
    const lon = Number(p.longitude);
    const ok = lat > 47 && lat < 55.5 && lon > 5.5 && lon < 15.5;
    return { name: p['place name'], region: p.state, lat: ok ? lat : null, lon: ok ? lon : null };
  });
}
