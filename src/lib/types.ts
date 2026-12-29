export interface Place {
  id: string;
  name: string;
  region?: string;
  country?: string;
  lat: number;
  lon: number;
  /** true = Name ist nur ein Platzhalter (GPS / Kartenklick) und darf ersetzt werden */
  generic?: boolean;
}

export type ParamId = 'temperature' | 'precipitation' | 'precipProb' | 'wind' | 'gusts' | 'cloud';

export type Series = Record<ParamId, (number | null)[]>;

export interface Forecast {
  /** Stundenraster in Unix-Millisekunden */
  times: number[];
  /** Quellen mit Daten, in fester Reihenfolge */
  sources: string[];
  series: Record<string, Series>;
  /** je Stunde: steht die Sonne über dem Horizont? */
  isDay: boolean[];
}

export interface Consensus {
  median: (number | null)[];
  min: (number | null)[];
  max: (number | null)[];
  count: number[];
}

export type Agreement = 'hoch' | 'mittel' | 'gering';

export interface DaySummary {
  day: string; // YYYY-MM-DD (Europe/Berlin)
  noon: number; // Zeitstempel zur Beschriftung
  sourceCount: number;
  tMax: Range;
  tMin: Range;
  precip: Range;
  gust: Range;
  wetCount: number;
  icon: string;
  agreement: Agreement;
}

export interface Range {
  median: number;
  min: number;
  max: number;
}

/** Auswertung der Ensemble-Rechenläufe für einen Tag (10. bis 90. Perzentil = 80 % der Läufe). */
export interface EnsembleDay {
  runs: number;
  tMax: { lo: number; hi: number };
  tMin: { lo: number; hi: number };
  /** Anteil der Läufe mit mindestens 1 mm Niederschlag, 0 bis 1 */
  wetShare: number;
}

export interface RatePoint {
  t: number;
  /** Niederschlagsrate in mm/h */
  rate: number;
}

/* ---- Rohformate der Schnittstellen (nur genutzte Felder) ---- */

export interface BsCurrent {
  weather?: {
    timestamp?: string;
    temperature?: number | null;
    dew_point?: number | null;
    relative_humidity?: number | null;
    pressure_msl?: number | null;
    wind_speed_10?: number | null;
    wind_gust_speed_10?: number | null;
    wind_direction_10?: number | null;
    precipitation_60?: number | null;
    cloud_cover?: number | null;
    visibility?: number | null;
    sunshine_60?: number | null;
    icon?: string | null;
  };
  sources?: Array<{ station_name?: string | null; distance?: number | null; height?: number | null }>;
}

export interface BsAlert {
  id: number;
  onset?: string | null;
  expires?: string | null;
  severity?: 'minor' | 'moderate' | 'severe' | 'extreme' | null;
  urgency?: string | null;
  event_de?: string | null;
  headline_de?: string | null;
  description_de?: string | null;
  instruction_de?: string | null;
}

export interface BsAlerts {
  alerts?: BsAlert[];
  location?: { name?: string | null; district?: string | null; state?: string | null };
}

export interface BsHour {
  /** Sonnenminuten in der Stunde davor */
  sunshine?: number | null;
  timestamp: string;
  temperature?: number | null;
  precipitation?: number | null;
  precipitation_probability?: number | null;
  wind_speed?: number | null;
  wind_gust_speed?: number | null;
  cloud_cover?: number | null;
}

export interface BsRadar {
  radar?: Array<{ timestamp: string; precipitation_5?: number[][] }>;
}

/** Antwort von api.zippopotam.us/de/<PLZ> */
export interface ZipResponse {
  places?: Array<{ 'place name': string; state?: string; latitude: string; longitude: string }>;
}

export interface OmSun {
  current?: { apparent_temperature?: number | null };
  daily?: { sunrise?: number[]; sunset?: number[] };
}

/** Sonnenzeiten für heute (Unix-ms) und die gefühlte Temperatur laut Modell. */
export interface SunInfo {
  sunrise: number | null;
  sunset: number | null;
  feelsModel: number | null;
}

export interface OmEnsemble {
  daily?: { time: number[] } & Record<string, (number | null)[]>;
}

export interface OmResponse {
  hourly?: { time: number[] } & Record<string, (number | null)[]>;
  minutely_15?: { time: number[] } & Record<string, (number | null)[]>;
  daily?: { time: number[] } & Record<string, (number | null)[]>;
}
