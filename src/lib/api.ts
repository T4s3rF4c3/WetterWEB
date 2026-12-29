// Alle Abrufe laufen direkt aus dem Browser – die Dienste erlauben CORS, ein eigener Server ist nicht nötig.
import { OM_HOURLY, OM_MODELS, radarToRate, zipPlaces } from './logic.ts';
import type { BsAlerts, BsCurrent, BsHour, BsRadar, OmEnsemble, OmResponse, OmSun, Place, RatePoint, SunInfo, ZipResponse } from './types.ts';

const BRIGHTSKY = 'https://api.brightsky.dev';
const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
const ENSEMBLE = 'https://ensemble-api.open-meteo.com/v1/ensemble';
const GEOCODING = 'https://geocoding-api.open-meteo.com/v1/search';

async function getJson<T>(url: string, timeoutMs = 12_000): Promise<T> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`${new URL(url).hostname} antwortet mit ${res.status}`);
  return (await res.json()) as T;
}

const pos = (lat: number, lon: number) => `lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Open-Meteo kennt nur einen Teil der deutschen Postleitzahlen, daher ein eigener Dienst dafür. */
async function searchZip(zip: string): Promise<Place[]> {
  const found = zipPlaces(await getJson<ZipResponse>(`https://api.zippopotam.us/de/${zip}`, 6000));
  const places = await Promise.all(
    found.map(async ({ name, region, lat, lon }): Promise<Place | null> => {
      const base = { id: `plz:${zip}:${name}`, name, region, country: 'Deutschland' };
      if (lat !== null && lon !== null) return { ...base, lat, lon };
      const hits = await searchByName(name).catch(() => []);
      // endsWith: dort heißt es „Freie Hansestadt Bremen", hier nur „Bremen"
      const hit = hits.find((h) => h.country === 'Deutschland' && h.region?.endsWith(region ?? ''));
      return hit ? { ...base, lat: hit.lat, lon: hit.lon } : null;
    }),
  );
  return places.filter((p) => p !== null).slice(0, 8);
}

export async function searchPlaces(query: string): Promise<Place[]> {
  if (/^\d{5}$/.test(query)) {
    const places = await searchZip(query).catch(() => []);
    if (places.length) return places;
  }
  return searchByName(query); // auch für ausländische Postleitzahlen
}

async function searchByName(query: string): Promise<Place[]> {
  interface Geo {
    results?: Array<{
      id: number;
      name: string;
      latitude: number;
      longitude: number;
      country_code?: string;
      country?: string;
      admin1?: string;
    }>;
  }
  const data = await getJson<Geo>(`${GEOCODING}?name=${encodeURIComponent(query)}&count=10&language=de&format=json`, 8000);
  return (data.results ?? [])
    .sort((a, b) => Number(b.country_code === 'DE') - Number(a.country_code === 'DE'))
    .slice(0, 8)
    .map((r) => ({
      id: String(r.id),
      name: r.name,
      region: r.admin1,
      country: r.country,
      lat: r.latitude,
      lon: r.longitude,
    }));
}

export const fetchCurrent = (lat: number, lon: number) =>
  getJson<BsCurrent>(`${BRIGHTSKY}/current_weather?${pos(lat, lon)}`);

export const fetchAlerts = (lat: number, lon: number) => getJson<BsAlerts>(`${BRIGHTSKY}/alerts?${pos(lat, lon)}`);

export async function fetchMosmix(lat: number, lon: number): Promise<BsHour[]> {
  const now = Date.now();
  const data = await getJson<{ weather?: BsHour[] }>(
    `${BRIGHTSKY}/weather?${pos(lat, lon)}&date=${isoDay(now - 86_400_000)}&last_date=${isoDay(now + 11 * 86_400_000)}`,
  );
  return data.weather ?? [];
}

/** DWD-Radarvorhersage (RV-Produkt, 1 km, 5-Minuten-Schritte) für genau diesen Punkt. */
export async function fetchRadarPoint(lat: number, lon: number): Promise<RatePoint[]> {
  const now = Date.now();
  const from = new Date(now - 35 * 60_000).toISOString();
  const to = new Date(now + 125 * 60_000).toISOString();
  const data = await getJson<BsRadar>(
    `${BRIGHTSKY}/radar?${pos(lat, lon)}&distance=0&format=plain&date=${encodeURIComponent(from)}&last_date=${encodeURIComponent(to)}`,
  );
  return (data.radar ?? [])
    .map((r) => ({ t: Date.parse(r.timestamp), rate: radarToRate(r.precipitation_5?.[0]?.[0] ?? 0) }))
    .filter((p) => Number.isFinite(p.t));
}

export const fetchModels = (lat: number, lon: number) =>
  getJson<OmResponse>(
    `${OPEN_METEO}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&hourly=${OM_HOURLY},is_day&daily=sunshine_duration` +
      `&minutely_15=precipitation&past_minutely_15=2&forecast_minutely_15=9&models=${OM_MODELS.join(',')}` +
      `&forecast_days=16&timeformat=unixtime&timezone=Europe%2FBerlin`,
    15_000,
  );

/** Tageswerte aller Rechenläufe der Ensembles von ECMWF (51) und GFS (31), bis 16 Tage. */
export const fetchEnsemble = (lat: number, lon: number) =>
  getJson<OmEnsemble>(
    `${ENSEMBLE}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&models=ecmwf_ifs025,gfs_seamless` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=16&timeformat=unixtime&timezone=Europe%2FBerlin`,
    15_000,
  );

/** Sonnenauf- und -untergang für heute sowie die gefühlte Temperatur laut Modell. */
export async function fetchSun(lat: number, lon: number): Promise<SunInfo> {
  const d = await getJson<OmSun>(
    `${OPEN_METEO}?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&daily=sunrise,sunset` +
      `&current=apparent_temperature&forecast_days=1&timeformat=unixtime&timezone=Europe%2FBerlin`,
    8000,
  );
  const ms = (s: number | undefined) => (typeof s === 'number' && s > 0 ? s * 1000 : null);
  return {
    sunrise: ms(d.daily?.sunrise?.[0]),
    sunset: ms(d.daily?.sunset?.[0]),
    feelsModel: d.current?.apparent_temperature ?? null,
  };
}

/** 15-Minuten-Niederschlag des ICON-Modells als Rate in mm/h – Gegenprobe zum Radar. */
export function modelRate(om: OmResponse | null): RatePoint[] {
  const m = om?.minutely_15;
  const vals = m?.precipitation_icon_seamless;
  if (!m || !vals) return [];
  return m.time
    .map((s, i) => ({ t: s * 1000, v: vals[i] }))
    .filter((e): e is { t: number; v: number } => typeof e.v === 'number')
    .map((e) => ({ t: e.t, rate: e.v * 4 }));
}

export interface RainViewerFrame {
  time: number;
  path: string;
}
export async function fetchRainViewer(): Promise<{ host: string; past: RainViewerFrame[]; nowcast: RainViewerFrame[] }> {
  const d = await getJson<{ host: string; radar?: { past?: RainViewerFrame[]; nowcast?: RainViewerFrame[] } }>(
    'https://api.rainviewer.com/public/weather-maps.json',
    8000,
  );
  return { host: d.host, past: d.radar?.past ?? [], nowcast: d.radar?.nowcast ?? [] };
}
