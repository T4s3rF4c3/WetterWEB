import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchAlerts, fetchCurrent, fetchEnsemble, fetchModels, fetchMosmix, fetchRadarPoint, fetchSun, modelRate } from './lib/api.ts';
import { berlinDay, buildForecast, dailySummary, ensembleDays, skyKind, sunHours } from './lib/logic.ts';
import { time } from './lib/format.ts';
import type { BsAlerts, BsCurrent, EnsembleDay, Forecast, Place, Range, RatePoint, SunInfo } from './lib/types.ts';
import { Hero, Tiles, nowIndex, snapshot } from './components/Current.tsx';
import { Hourly } from './components/Hourly.tsx';
import { Icon } from './components/Icons.tsx';
import { ModelChart } from './components/ModelChart.tsx';
import { Nowcast } from './components/Nowcast.tsx';
import { RadarMap } from './components/RadarMap.tsx';
import { Search } from './components/Search.tsx';
import { Warnings } from './components/Warnings.tsx';
import { Week } from './components/Week.tsx';

const DEFAULT_PLACE: Place = { id: '2950159', name: 'Berlin', region: 'Berlin', country: 'Deutschland', lat: 52.5244, lon: 13.4105 };

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* privater Modus: dann eben ohne Speichern */
  }
}

interface Data {
  placeId: string;
  current: BsCurrent | null;
  alerts: BsAlerts | null;
  radar: RatePoint[] | null;
  model: RatePoint[];
  forecast: Forecast | null;
  ensemble: Record<string, EnsembleDay>;
  sun: SunInfo | null;
  sunshine: Record<string, Range>;
  fetchedAt: number;
  /** DWD-Daten (Bright Sky) für diesen Ort vorhanden */
  dwd: boolean;
}

export function App() {
  const [place, setPlace] = useState<Place>(() => load('wetterweb.place', DEFAULT_PLACE));
  const [favs, setFavs] = useState<Place[]>(() => load('wetterweb.favs', []));
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => save('wetterweb.place', place), [place]);
  useEffect(() => save('wetterweb.favs', favs), [favs]);
  useEffect(() => {
    const minute = setInterval(() => setNow(Date.now()), 60_000);
    const refresh = setInterval(() => setTick((t) => t + 1), 5 * 60_000);
    return () => {
      clearInterval(minute);
      clearInterval(refresh);
    };
  }, []);

  const { lat, lon, id } = place;
  useEffect(() => {
    let alive = true;
    setLoading(true);
    void Promise.allSettled([
      fetchCurrent(lat, lon),
      fetchAlerts(lat, lon),
      fetchRadarPoint(lat, lon),
      fetchMosmix(lat, lon),
      fetchModels(lat, lon),
      fetchEnsemble(lat, lon),
      fetchSun(lat, lon),
    ]).then(([cur, al, rad, mos, om, ens, sun]) => {
      if (!alive) return;
      const val = <T,>(r: PromiseSettledResult<T>): T | null => (r.status === 'fulfilled' ? r.value : null);
      const models = val(om);
      const forecast = buildForecast(models, val(mos));
      const current = val(cur);
      setLoading(false);
      setNow(Date.now());
      if (!forecast && !current) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setData({
        placeId: id,
        current,
        alerts: val(al),
        radar: val(rad),
        model: modelRate(models),
        forecast,
        ensemble: ensembleDays(val(ens)),
        sun: val(sun),
        sunshine: sunHours(models, val(mos)),
        fetchedAt: Date.now(),
        dwd: cur.status === 'fulfilled' || al.status === 'fulfilled',
      });
    });
    return () => {
      alive = false;
    };
  }, [lat, lon, id, tick]);

  // Standort per GPS oder Kartenklick: den Namen liefert die DWD-Warnzelle nach
  const zone = data?.placeId === place.id ? data.alerts?.location : undefined;
  useEffect(() => {
    if (place.generic && zone?.name) {
      setPlace((p) => ({ ...p, name: zone.name!, region: zone.state ?? undefined, generic: false }));
    }
  }, [place.generic, zone]);

  const pickPoint = useCallback((la: number, lo: number, label = 'Kartenpunkt') => {
    setNotice(null);
    setPlace({ id: `p:${la.toFixed(3)},${lo.toFixed(3)}`, name: label, lat: la, lon: lo, generic: true });
  }, []);

  const locate = () => {
    if (!navigator.geolocation) {
      setNotice('Dieser Browser kann den Standort nicht bestimmen. Bitte den Ort über die Suche wählen.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => pickPoint(p.coords.latitude, p.coords.longitude, 'Mein Standort'),
      () => setNotice('Der Standort wurde nicht freigegeben. Bitte den Ort über die Suche wählen.'),
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  };

  const isFav = favs.some((f) => f.id === place.id);
  const toggleFav = () => setFavs((list) => (isFav ? list.filter((f) => f.id !== place.id) : [...list, place].slice(-8)));
  const stale = loading || data?.placeId !== place.id;

  const forecast = data?.forecast ?? null;
  const snap = useMemo(() => (data ? snapshot(data.current, data.forecast, data.sun, now) : null), [data, now]);
  const days = useMemo(() => (forecast ? dailySummary(forecast) : []), [forecast]);
  const todayKey = berlinDay(now);
  const today = days.find((d) => d.day === todayKey);

  // Der Hintergrund folgt Wetter und Sonnenstand (Farben in styles.css)
  const sky = snap
    ? skyKind(snap.icon, now, data?.sun?.sunrise ?? null, data?.sun?.sunset ?? null, forecast ? forecast.isDay[nowIndex(forecast, now)] : true)
    : null;
  useEffect(() => {
    if (sky) document.documentElement.dataset.sky = sky;
  }, [sky]);

  const fresh = data?.placeId === place.id;
  const warnings = data && <Warnings alerts={data.alerts} available={data.dwd} />;
  const hasWarnings = (data?.alerts?.alerts?.length ?? 0) > 0;

  return (
    <>
      <div className="sky" aria-hidden="true" />
      <div className="sky-fx" aria-hidden="true" />
      <header className="topbar">
        <div className="topbar-inner">
          <a className="brand" href="./">
            <svg width="26" height="26" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="17" cy="17" r="9" fill="var(--wx-sun)" />
              <path d="M14 38h20a8 8 0 0 0 1-15.9A11 11 0 0 0 13.6 24 7 7 0 0 0 14 38z" fill="var(--wx-cloud)" />
            </svg>
            WetterWEB
          </a>
          <Search
            onSelect={(p) => {
              setNotice(null);
              setPlace(p);
            }}
          />
          <button type="button" className="icon-btn" onClick={locate} aria-label="Meinen Standort verwenden" title="Meinen Standort verwenden">
            <Icon name="locate" />
          </button>
        </div>
      </header>

      <main className="page">
        <div className="hero">
          <h1>
            {place.name}
            <button
              type="button"
              className={`icon-btn star${isFav ? ' is-on' : ''}`}
              onClick={toggleFav}
              aria-pressed={isFav}
              aria-label={isFav ? 'Aus Favoriten entfernen' : 'Als Favorit merken'}
              title={isFav ? 'Aus Favoriten entfernen' : 'Als Favorit merken'}
            >
              <Icon name="star" filled={isFav} size={17} />
            </button>
          </h1>
          <p className="hero-sub" aria-live="polite">
            {[place.region, place.country].filter(Boolean).join(', ')}
            {(place.region || place.country) && ' · '}
            {loading ? 'Daten werden geladen …' : data ? `Stand ${time(data.fetchedAt)} Uhr` : ''}
          </p>
          {snap && fresh ? <Hero snap={snap} today={today} /> : loading && <div className="hero-wait" />}
          {favs.length > 0 && (
            <nav className="favs" aria-label="Favoriten">
              {favs.map((f) => (
                <button key={f.id} type="button" aria-current={f.id === place.id ? 'true' : undefined} onClick={() => setPlace(f)}>
                  {f.name}
                </button>
              ))}
            </nav>
          )}
        </div>

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        {failed && !loading && (
          <div className="card error-card" role="alert">
            <p>
              <strong>Die Wetterdaten konnten nicht geladen werden.</strong> Internetverbindung prüfen und erneut versuchen.
            </p>
            <button type="button" className="btn" onClick={() => setTick((t) => t + 1)}>
              Erneut laden
            </button>
          </div>
        )}

        <div className={`grid${stale && data ? ' is-stale' : ''}`}>
          {hasWarnings && <div className="col-full">{warnings}</div>}
          {forecast && <Hourly forecast={forecast} now={now} />}
          {data && (
            <div className="col-side">
              <Nowcast radar={data.radar} model={data.model} now={now} />
              {!hasWarnings && warnings}
            </div>
          )}
          <RadarMap place={place} onPick={pickPoint} />
          {snap && <Tiles snap={snap} sun={data?.sun ?? null} sunshine={data?.sunshine[todayKey]} today={today} now={now} />}
          {days.length > 0 && data && (
            <Week all={days} ensemble={data.ensemble} sunshine={data.sunshine} today={todayKey} nowTemp={snap?.temp ?? null} />
          )}
          {forecast && <ModelChart forecast={forecast} now={now} />}
        </div>
      </main>

      <footer className="footer">
        <div className="card">
        <p>
          <strong>Quellen:</strong> Messwerte, Warnungen, MOSMIX und Radar vom{' '}
          <a href="https://www.dwd.de/DE/leistungen/opendata/opendata.html">Deutschen Wetterdienst</a> (über{' '}
          <a href="https://brightsky.dev/">Bright Sky</a> und den DWD-GeoServer) · Wettermodelle über{' '}
          <a href="https://open-meteo.com/">Open-Meteo</a> (CC BY 4.0) · Postleitzahlen über{' '}
          <a href="https://api.zippopotam.us/">Zippopotam</a> (GeoNames) · zweites Radarbild von{' '}
          <a href="https://www.rainviewer.com/">RainViewer</a> · Karte © <a href="https://www.bkg.bund.de/">GeoBasis-DE / BKG</a>
        </p>
        <p>
          Private Seite ohne Gewähr und ohne Verbindung zum DWD. Bei Unwetter zählen die amtlichen Kanäle wie die WarnWetter-App
          oder NINA.
        </p>
        </div>
      </footer>
    </>
  );
}
