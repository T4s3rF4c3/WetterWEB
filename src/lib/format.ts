const TZ = 'Europe/Berlin';

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('de-DE', { timeZone: TZ, ...opts });

const timeF = fmt({ hour: '2-digit', minute: '2-digit' });
const weekdayF = fmt({ weekday: 'short' });
const weekdayLongF = fmt({ weekday: 'long' });
const dateF = fmt({ day: 'numeric', month: 'numeric' });
const dayTimeF = fmt({ weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

export const time = (ms: number) => timeF.format(ms);
export const weekday = (ms: number) => weekdayF.format(ms).replace('.', '');
export const weekdayLong = (ms: number) => weekdayLongF.format(ms);
export const date = (ms: number) => dateF.format(ms);
export const dayTime = (ms: number) => dayTimeF.format(ms);

export function n(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–';
  const v = Math.abs(value) < 0.5 * 10 ** -digits ? 0 : value; // kein „-0"
  return v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export const CONDITION: Record<string, string> = {
  'clear-day': 'Sonnig',
  'clear-night': 'Klar',
  'partly-cloudy-day': 'Heiter bis wolkig',
  'partly-cloudy-night': 'Teils bewölkt',
  cloudy: 'Bedeckt',
  fog: 'Nebel',
  wind: 'Windig',
  rain: 'Regen',
  showers: 'Schauer',
  sleet: 'Schneeregen',
  snow: 'Schnee',
  hail: 'Hagel',
  thunderstorm: 'Gewitter',
};
