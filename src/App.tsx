import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAlerts, fetchCurrent, fetchEnsemble, fetchModels, fetchMosmix, fetchRadarPoint, fetchSun, modelRate } from './lib/api.ts';
import { berlinDay, buildForecast, dailySummary, ensembleDays, skyKind, sunHours } from './lib/logic.ts';
import { time } from './lib/format.ts';
import { VIEWS, useView } from './lib/view.ts';
import type { BsAlerts, BsCurrent, EnsembleDay, Forecast, Place, Range, RatePoint, SunInfo } from './lib/types.ts';
import { Hero, Tiles, nowIndex, snapshot } from './components/Current.tsx';
import { Hourly } from './components/Hourly.tsx';
import { Icon, Logo } from './components/Icons.tsx';
import { ModelChart } from './components/ModelChart.tsx';
import { Nowcast, RainTeaser } from './components/Nowcast.tsx';
import { RadarMap } from './components/RadarMap.tsx';
import { Search } from './components/Search.tsx';
import { Start } from './components/Start.tsx';
import { Tabs } from './components/Tabs.tsx';
import { Warnings } from './components/Warnings.tsx';
import { Week } from './components/Week.tsx';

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

/** Zuletzt gewählter Ort, null = Startansicht mit Suchfeld. */
function loadPlace(): Place | null {
  const saved = load<Place | null | undefined>('wetterweb.ort', undefined);
  if (saved !== undefined) return saved;
  // Früher wurde Berlin ungefragt als Standard gespeichert, das zählt nicht als Auswahl
  const old = load<Place | null>('wetterweb.place', null);
  return old?.id === '2950159' ? null : old;
}

const FOOTER = (
  <footer className="footer">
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
  </footer>
);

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
  const [place, setPlace] = useState<Place | null>(loadPlace);
  const [view, resetView] = useView();
  const [favs, setFavs] = useState<Place[]>(() => load('wetterweb.favs', []));
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const locateRun = useRef(0); // eine neue Ortswahl macht eine laufende Standortabfrage ungültig
  const [tick, setTick] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => save('wetterweb.ort', place), [place]);
  useEffect(() => save('wetterweb.favs', favs), [favs]);
  useEffect(() => {
    const minute = setInterval(() => setNow(Date.now()), 60_000);
    const refresh = setInterval(() => setTick((t) => t + 1), 5 * 60_000);
    return () => {
      clearInterval(minute);
      clearInterval(refresh);
    };
  }, []);

  const { lat, lon, id } = place ?? {};
  useEffect(() => {
    if (lat === undefined || lon === undefined || id === undefined) return;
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
  const zone = place && data?.placeId === place.id ? data.alerts?.location : undefined;
  useEffect(() => {
    if (place?.generic && zone?.name) {
      setPlace((p) => p && ({ ...p, name: zone.name!, region: zone.state ?? undefined, generic: false }));
    }
  }, [place?.generic, zone]);

  const choose = useCallback((p: Place | null) => {
    locateRun.current++;
    setLocating(false);
    setNotice(null);
    setPlace(p);
  }, []);

  const goHome = () => {
    resetView();
    choose(null);
    setData(null);
    setFailed(false);
    window.scrollTo(0, 0);
  };

  const pickPoint = useCallback((la: number, lo: number, label = 'Kartenpunkt') => {
    choose({ id: `p:${la.toFixed(3)},${lo.toFixed(3)}`, name: label, lat: la, lon: lo, generic: true });
  }, [choose]);

  const locate = () => {
    if (!navigator.geolocation) {
      setNotice('Dieser Browser kann den Standort nicht bestimmen. Bitte den Ort über die Suche wählen.');
      return;
    }
    const run = ++locateRun.current;
    setNotice(null);
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (run === locateRun.current) pickPoint(p.coords.latitude, p.coords.longitude, 'Mein Standort');
      },
      (e) => {
        if (run !== locateRun.current) return;
        setLocating(false);
        setNotice(
          e.code === e.PERMISSION_DENIED
            ? 'Der Standort wurde nicht freigegeben. Bitte den Ort über die Suche wählen.'
            : 'Der Standort konnte nicht bestimmt werden. Bitte den Ort über die Suche wählen.',
        );
      },
      { timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  };

  const forecast = data?.forecast ?? null;
  const snap = useMemo(() => (data ? snapshot(data.current, data.forecast, data.sun, now) : null), [data, now]);
  const days = useMemo(() => (forecast ? dailySummary(forecast) : []), [forecast]);
  const todayKey = berlinDay(now);
  const today = days.find((d) => d.day === todayKey);

  // Der Hintergrund folgt Wetter und Sonnenstand (Farben in styles.css)
  const sky = snap
    ? skyKind(snap.icon, now, data?.sun?.sunrise ?? null, data?.sun?.sunset ?? null, forecast ? forecast.isDay[nowIndex(forecast, now)] : true)
    : null;
  const atStart = !place;
  useEffect(() => {
    if (atStart) {
      const hour = new Date().getHours();
      document.documentElement.dataset.sky = hour >= 7 && hour < 19 ? 'clear-day' : 'clear-night';
    } else if (sky) document.documentElement.dataset.sky = sky;
  }, [sky, atStart]);

  const placeName = place?.name;
  useEffect(() => {
    const label = VIEWS.find((v) => v.id === view)?.label;
    document.title = placeName ? `${label} in ${placeName} – WetterWEB` : 'WetterWEB – Radar, Warnungen und Modellvergleich';
  }, [view, placeName]);

  if (!place) {
    return (
      <div className="start-page">
        <div className="sky" aria-hidden="true" />
        <div className="sky-fx" aria-hidden="true" />
        <Start favs={favs} notice={notice} locating={locating} onSelect={choose} onLocate={locate} />
        {FOOTER}
      </div>
    );
  }

  const isFav = favs.some((f) => f.id === place.id);
  const toggleFav = () => setFavs((list) => (isFav ? list.filter((f) => f.id !== place.id) : [...list, place].slice(-8)));
  const stale = loading || data?.placeId !== place.id;
  const fresh = data?.placeId === place.id;
  const warnings = data && <Warnings alerts={data.alerts} available={data.dwd} />;
  const rain = data && <RainTeaser radar={data.radar} now={now} />;
  const hasWarnings = (data?.alerts?.alerts?.length ?? 0) > 0;

  return (
    <>
      <div className="sky" aria-hidden="true" />
      <div className="sky-fx" aria-hidden="true" />
      <header className="topbar">
        <div className="topbar-inner">
          <button type="button" className="brand glass" onClick={goHome} aria-label="WetterWEB, zur Startseite" title="Zur Startseite">
            <Logo />
            <span>WetterWEB</span>
          </button>
          <Tabs view={view} />
          <div className="topbar-tools">
            <Search onSelect={choose} />
            <button type="button" className="icon-btn glass" onClick={locate} aria-label="Meinen Standort verwenden" title="Meinen Standort verwenden">
              <Icon name="locate" />
            </button>
          </div>
        </div>
      </header>

      <main className="page">
        <div className={`hero${view === 'heute' ? '' : ' is-compact'}`}>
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
                <button key={f.id} type="button" aria-current={f.id === place.id ? 'true' : undefined} onClick={() => choose(f)}>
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

        <div className={`grid view-${view}${stale && data ? ' is-stale' : ''}`}>
          {view === 'heute' && data && (
            <>
              {/* Aktive Warnungen stehen ganz oben, sonst zuerst die Stunden */}
              {hasWarnings && warnings}
              {hasWarnings && rain}
              {forecast && <Hourly forecast={forecast} now={now} />}
              {!hasWarnings && rain}
              {!hasWarnings && warnings}
              {snap && <Tiles snap={snap} sun={data.sun} sunshine={data.sunshine[todayKey]} today={today} now={now} />}
            </>
          )}
          {view === 'radar' && (
            <>
              <RadarMap place={place} onPick={pickPoint} />
              {data && <Nowcast radar={data.radar} model={data.model} now={now} />}
            </>
          )}
          {view === 'tage' && data && forecast && days.length > 0 && (
            <Week all={days} ensemble={data.ensemble} sunshine={data.sunshine} today={todayKey} nowTemp={snap?.temp ?? null} forecast={forecast} now={now} />
          )}
          {view === 'modelle' && forecast && <ModelChart forecast={forecast} now={now} />}
          {(view === 'tage' || view === 'modelle') && data && !forecast && (
            <p className="card col-full">Für diesen Ort liegt gerade keine Modellvorhersage vor. Die Seite versucht es in fünf Minuten erneut.</p>
          )}
        </div>
      </main>

      {FOOTER}
    </>
  );
}
