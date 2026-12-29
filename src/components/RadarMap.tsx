import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { fetchRainViewer } from '../lib/api.ts';
import { time } from '../lib/format.ts';
import type { Place } from '../lib/types.ts';
import { Icon } from './Icons.tsx';

type Source = 'dwd' | 'rainviewer';

interface Frame {
  t: number;
  forecast: boolean;
  /** nur RainViewer: fertige Kachel-Adresse */
  url?: string;
}

const DWD_WMS = 'https://maps.dwd.de/geoserver/dwd/wms';
const STEP = 5 * 60_000;
const RADAR_OPACITY = 0.8;

function dwdFrames(): { frames: Frame[]; start: number } {
  // Die jüngste Messung liegt wenige Minuten zurück; davor 1 h Verlauf, danach 2 h Prognose
  const latest = Math.floor((Date.now() - STEP) / STEP) * STEP;
  const frames: Frame[] = [];
  for (let k = -12; k <= 24; k++) frames.push({ t: latest + k * STEP, forecast: k > 0 });
  return { frames, start: 12 };
}

function makeLayer(source: Source, f: Frame): L.TileLayer {
  if (source === 'dwd') {
    return L.tileLayer.wms(DWD_WMS, {
      layers: 'dwd:Radar_wn-product_1x1km_ger',
      format: 'image/png',
      transparent: true,
      version: '1.3.0',
      tileSize: 512,
      pane: 'radar',
      opacity: 0,
      attribution: 'Radar: Deutscher Wetterdienst',
      time: new Date(f.t).toISOString(),
    } as L.WMSOptions);
  }
  return L.tileLayer(f.url!, {
    pane: 'radar',
    opacity: 0,
    maxNativeZoom: 7,
    attribution: 'Radar: <a href="https://www.rainviewer.com/">RainViewer</a>',
  });
}

interface Props {
  place: Place;
  onPick: (lat: number, lon: number) => void;
}

export function RadarMap({ place, onPick }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const marker = useRef<L.CircleMarker | null>(null);
  const warnLayer = useRef<L.TileLayer | null>(null);
  const cache = useRef(new Map<number, { layer: L.TileLayer; loaded: boolean }>());
  const wanted = useRef<number | null>(null);
  const pick = useRef(onPick);
  pick.current = onPick;

  const [source, setSource] = useState<Source>('dwd');
  const [frames, setFrames] = useState<Frame[]>([]);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showWarn, setShowWarn] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Karte einmalig aufbauen
  useEffect(() => {
    if (!el.current) return;
    const m = L.map(el.current, {
      center: [place.lat, place.lon],
      zoom: 8,
      minZoom: 5,
      maxZoom: 12,
      scrollWheelZoom: false,
    });
    m.attributionControl.setPrefix(false);
    // Das Mausrad scrollt die Seite; gezoomt wird nur mit gedrückter Strg-Taste
    el.current.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey) {
          e.preventDefault();
          m.scrollWheelZoom.enable();
        } else {
          m.scrollWheelZoom.disable();
        }
      },
      { capture: true, passive: false },
    );
    L.tileLayer('https://sgx.geodatenzentrum.de/wmts_topplus_open/tile/1.0.0/web_grau/default/WEBMERCATOR/{z}/{y}/{x}.png', {
      className: 'base-tiles',
      attribution: 'Karte: © <a href="https://www.bkg.bund.de/">GeoBasis-DE / BKG</a> (dl-de/by-2-0)',
    }).addTo(m);
    m.createPane('radar').style.zIndex = '350';
    m.createPane('warn').style.zIndex = '360';
    for (const name of ['radar', 'warn']) m.getPane(name)!.style.pointerEvents = 'none';
    marker.current = L.circleMarker([place.lat, place.lon], {
      radius: 7,
      color: '#ffffff',
      weight: 2.5,
      fillColor: '#1b64be',
      fillOpacity: 1,
      interactive: false,
    }).addTo(m);
    m.on('click', (e) => pick.current(e.latlng.lat, e.latlng.lng));
    // Nach dem Verschieben nur das sichtbare Bild behalten – sonst laden alle Zeitschritte neu
    m.on('moveend', () => {
      for (const [t, entry] of cache.current) {
        if (t !== wanted.current) {
          entry.layer.remove();
          cache.current.delete(t);
        }
      }
    });
    map.current = m;
    // Ändert sich die Kartenbreite (Daten geladen, Fenster gedreht), bleibt der Ort in der Mitte
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(el.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
      cache.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    map.current?.setView([place.lat, place.lon], map.current.getZoom(), { animate: true });
    marker.current?.setLatLng([place.lat, place.lon]);
  }, [place.lat, place.lon]);

  // Zeitschritte der gewählten Radarquelle
  useEffect(() => {
    let alive = true;
    const load = async () => {
      if (source === 'dwd') {
        const d = dwdFrames();
        setFrames(d.frames);
        setIdx(d.start);
        setError(null);
        return;
      }
      try {
        const rv = await fetchRainViewer();
        if (!alive) return;
        const toFrame = (forecast: boolean) => (f: { time: number; path: string }) => ({
          t: f.time * 1000,
          forecast,
          url: `${rv.host}${f.path}/256/{z}/{x}/{y}/2/1_1.png`,
        });
        const list = [...rv.past.map(toFrame(false)), ...rv.nowcast.map(toFrame(true))];
        setFrames(list);
        setIdx(Math.max(0, rv.past.length - 1));
        setError(list.length ? null : 'RainViewer liefert gerade keine Radarbilder.');
      } catch {
        if (!alive) return;
        setFrames([]);
        setError('RainViewer ist gerade nicht erreichbar. Das DWD-Radar funktioniert weiterhin.');
      }
    };
    void load();
    const timer = setInterval(load, 5 * 60_000);
    const layers = cache.current;
    return () => {
      alive = false;
      clearInterval(timer);
      for (const entry of layers.values()) entry.layer.remove();
      layers.clear();
      wanted.current = null;
    };
  }, [source]);

  // Gewählten Zeitschritt zeigen: erst laden, dann einblenden – so flackert nichts
  useEffect(() => {
    const m = map.current;
    const f = frames[idx];
    if (!m || !f) return;
    wanted.current = f.t;
    const reveal = () => {
      for (const [t, entry] of cache.current) entry.layer.setOpacity(t === f.t ? RADAR_OPACITY : 0);
    };
    const hit = cache.current.get(f.t);
    if (hit) {
      if (hit.loaded) reveal();
      return;
    }
    const entry = { layer: makeLayer(source, f), loaded: false };
    cache.current.set(f.t, entry);
    entry.layer.on('loading', () => (entry.loaded = false));
    entry.layer.on('load', () => {
      entry.loaded = true;
      if (wanted.current === f.t) reveal();
    });
    entry.layer.addTo(m);
    // source steckt bereits in frames; ein Wechsel ersetzt die Liste
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames, idx]);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const timer = setInterval(() => setIdx((i) => (i + 1) % frames.length), 600);
    return () => clearInterval(timer);
  }, [playing, frames.length]);

  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (showWarn && !warnLayer.current) {
      warnLayer.current = L.tileLayer
        .wms(DWD_WMS, {
          layers: 'dwd:Warnungen_Gemeinden_vereinigt',
          format: 'image/png',
          transparent: true,
          version: '1.3.0',
          tileSize: 512,
          pane: 'warn',
          opacity: 0.55,
          attribution: 'Warnungen: Deutscher Wetterdienst',
        })
        .addTo(m);
    } else if (!showWarn && warnLayer.current) {
      warnLayer.current.remove();
      warnLayer.current = null;
    }
  }, [showWarn]);

  const frame = frames[idx];
  const offset = frame ? Math.round((frame.t - Date.now()) / 60_000) : 0;

  return (
    <section className="card map-card" aria-labelledby="map-h">
      <div className="card-head">
        <h2 id="map-h" className="card-title">
          Regenradar
        </h2>
        <div className="filters">
          <div className="segmented" role="group" aria-label="Radarquelle">
            <button type="button" aria-pressed={source === 'dwd'} onClick={() => setSource('dwd')}>
              DWD mit Prognose
            </button>
            <button type="button" aria-pressed={source === 'rainviewer'} onClick={() => setSource('rainviewer')}>
              RainViewer, Europa
            </button>
          </div>
          <label className="check">
            <input type="checkbox" checked={showWarn} onChange={(e) => setShowWarn(e.target.checked)} />
            Warngebiete
          </label>
        </div>
      </div>

      <div className="map" ref={el} aria-label="Karte mit Regenradar. Ein Klick wählt den Ort." />
      <p className="muted map-hint">Klick in die Karte wählt den Ort. Zoomen mit Strg + Mausrad oder den Tasten oben links.</p>

      {error ? (
        <p className="muted map-note">{error}</p>
      ) : (
        <div className="timeline">
          <button
            type="button"
            className="icon-btn"
            aria-label={playing ? 'Animation anhalten' : 'Animation abspielen'}
            onClick={() => setPlaying((p) => !p)}
          >
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <input
            type="range"
            min={0}
            max={Math.max(0, frames.length - 1)}
            value={idx}
            aria-label="Zeitpunkt des Radarbilds"
            aria-valuetext={frame ? `${time(frame.t)} Uhr, ${frame.forecast ? 'Prognose' : 'Messung'}` : undefined}
            onChange={(e) => {
              setPlaying(false);
              setIdx(Number(e.target.value));
            }}
          />
          {frame && (
            <p className="timeline-label">
              <strong>{time(frame.t)} Uhr</strong>
              <span className={`pill${frame.forecast ? ' pill-forecast' : ''}`}>
                {frame.forecast ? `Prognose, in ${offset} Min.` : offset >= -7 ? 'Messung, aktuell' : `Messung, vor ${-offset} Min.`}
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
