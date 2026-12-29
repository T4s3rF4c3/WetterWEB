import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  apparentTemperature,
  berlinDay,
  buildForecast,
  compass,
  consensus,
  dailySummary,
  hourIcon,
  ensembleDays,
  median,
  niceTicks,
  nowcastVerdict,
  quantile,
  radarToRate,
  rateAgreement,
  skyKind,
  sunHours,
  tempColor,
  zipPlaces,
} from '../src/lib/logic.ts';
import type { BsHour, OmResponse } from '../src/lib/types.ts';

const HOUR = 3_600_000;
// 29.12.2026 00:00 Uhr in Berlin (MEZ = UTC+1)
const START = Date.UTC(2026, 11, 28, 23);

/** 48 Stunden, zwei Modelle: ICON konstant 4 °C und trocken, ECMWF 8 °C mit 0,1 mm je Stunde. */
function sample(): OmResponse {
  const time = Array.from({ length: 48 }, (_, i) => (START + i * HOUR) / 1000);
  const fill = (v: number) => time.map(() => v);
  return {
    hourly: {
      time,
      temperature_2m_icon_seamless: fill(4),
      precipitation_icon_seamless: fill(0),
      wind_gusts_10m_icon_seamless: fill(30),
      cloud_cover_icon_seamless: fill(100),
      temperature_2m_ecmwf_ifs025: fill(8),
      precipitation_ecmwf_ifs025: fill(0.1),
      wind_gusts_10m_ecmwf_ifs025: fill(50),
      cloud_cover_ecmwf_ifs025: fill(100),
    } as OmResponse['hourly'],
  };
}

test('median: gerade und ungerade Anzahl', () => {
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 3, 2]), 2.5);
});

test('buildForecast führt Modelle und MOSMIX auf einem Raster zusammen', () => {
  const mosmix = [{ timestamp: new Date(START + 2 * HOUR).toISOString(), temperature: 6, precipitation: 0 }];
  const fc = buildForecast(sample(), mosmix)!;
  assert.deepEqual(fc.sources, ['mosmix', 'icon_seamless', 'ecmwf_ifs025']);
  assert.equal(fc.times.length, 48);
  assert.equal(fc.series.mosmix.temperature[2], 6);
  assert.equal(fc.series.mosmix.temperature[3], null);
  // Modelle ohne Daten (z. B. GFS in dieser Antwort) tauchen nicht auf
  assert.equal(fc.series.gfs_seamless, undefined);
});

test('buildForecast: ohne Modelle bleibt MOSMIX allein nutzbar, ohne alles null', () => {
  const fc = buildForecast(null, [{ timestamp: new Date(START).toISOString(), temperature: 1 }]);
  assert.deepEqual(fc?.sources, ['mosmix']);
  assert.equal(buildForecast(null, null), null);
});

test('consensus: Median und Spanne, ausgeblendete Quellen zählen nicht', () => {
  const fc = buildForecast(sample(), null)!;
  const all = consensus(fc, 'temperature');
  assert.equal(all.median[0], 6);
  assert.equal(all.min[0], 4);
  assert.equal(all.max[0], 8);
  const one = consensus(fc, 'temperature', new Set(['icon_seamless']));
  assert.equal(one.median[0], 8);
  assert.equal(one.count[0], 1);
});

test('dailySummary: 00:00 Uhr zählt zum Vortag, Regen wird je Quelle summiert', () => {
  const days = dailySummary(buildForecast(sample(), null)!);
  // 48 Stunden ab 00:00 → Stunde 0 gehört zum 28.12. (zu kurz, fällt weg), dann 24 h und 23 h
  assert.deepEqual(days.map((d) => d.day), ['2026-12-29', '2026-12-30']);
  const d = days[0];
  assert.equal(d.sourceCount, 2);
  assert.equal(d.tMax.median, 6);
  assert.ok(Math.abs(d.precip.max - 2.4) < 1e-9);
  assert.equal(d.wetCount, 1);
  assert.equal(d.gust.max, 50);
  assert.equal(d.agreement, 'gering'); // eine Quelle nass, eine trocken
});

test('rateAgreement', () => {
  assert.equal(rateAgreement(1.5, 0), 'hoch');
  assert.equal(rateAgreement(1.5, 1), 'hoch');
  assert.equal(rateAgreement(3, 0), 'mittel');
  assert.equal(rateAgreement(5, 0), 'gering');
  assert.equal(rateAgreement(1, 0.5), 'gering');
});

test('nowcastVerdict erkennt Beginn, Ende, Dauerregen und Trockenheit', () => {
  const now = START;
  const series = (rates: number[]) => rates.map((rate, i) => ({ t: now + i * 5 * 60_000, rate }));
  assert.equal(nowcastVerdict([], now).kind, 'none');
  assert.equal(nowcastVerdict(series([0, 0, 0]), now).kind, 'dry');
  const starts = nowcastVerdict(series([0, 0, 1.2, 3]), now);
  assert.equal(starts.kind, 'starts');
  assert.equal(starts.at, now + 10 * 60_000);
  assert.equal(starts.peak, 3);
  // eine einzelne trockene Lücke beendet den Regen noch nicht
  const ends = nowcastVerdict(series([2, 0, 2, 0, 0]), now);
  assert.equal(ends.kind, 'ends');
  assert.equal(ends.at, now + 15 * 60_000);
  assert.equal(nowcastVerdict(series([2, 2, 2]), now).kind, 'lasting');
});

test('hourIcon: Niederschlag geht vor, sonst Bewölkung mit Tag/Nacht', () => {
  assert.equal(hourIcon(1, 8, 100, true), 'rain');
  assert.equal(hourIcon(1, 1.5, 100, true), 'sleet');
  assert.equal(hourIcon(1, -2, 100, false), 'snow');
  assert.equal(hourIcon(0, 8, 10, true), 'clear-day');
  assert.equal(hourIcon(0, 8, 10, false), 'clear-night');
  assert.equal(hourIcon(0.1, 8, 50, false), 'partly-cloudy-night');
  assert.equal(hourIcon(0, 8, 90, true), 'cloudy');
});

test('buildForecast: Tag/Nacht aus den Modelldaten, sonst nach Uhrzeit', () => {
  const om = sample();
  om.hourly!.is_day_icon_seamless = om.hourly!.time.map((_, i) => (i === 3 ? 1 : 0));
  assert.deepEqual(buildForecast(om, null)!.isDay.slice(0, 5), [false, false, false, true, false]);
  // ohne Angabe: 00:00 Uhr Nacht, 12:00 Uhr Tag
  const plain = buildForecast(sample(), null)!;
  assert.equal(plain.isDay[0], false);
  assert.equal(plain.isDay[12], true);
});

test('apparentTemperature: Wind kühlt, Feuchte wärmt', () => {
  // 6,6 °C, 81 % Feuchte, 24,8 km/h Wind → knapp über 0 °C gefühlt
  assert.ok(Math.abs(apparentTemperature(6.6, 81, 24.8) - 0.38) < 0.05);
  assert.ok(apparentTemperature(6.6, 81, 0) > apparentTemperature(6.6, 81, 30));
  assert.ok(apparentTemperature(28, 80, 5) > apparentTemperature(28, 30, 5));
});

test('skyKind: Wetter, Tageszeit und Dämmerung', () => {
  const rise = START + 8 * HOUR;
  const set = START + 16 * HOUR;
  assert.equal(skyKind('clear-day', START + 12 * HOUR, rise, set, true), 'clear-day');
  assert.equal(skyKind('partly-cloudy-night', START + 2 * HOUR, rise, set, false), 'clear-night');
  assert.equal(skyKind('clear-day', set - HOUR / 4, rise, set, true), 'dusk');
  assert.equal(skyKind('rain', set - HOUR / 4, rise, set, true), 'rain-day'); // Regen geht vor
  assert.equal(skyKind('snow', START + 20 * HOUR, rise, set, false), 'snow-night');
  assert.equal(skyKind('fog', START, null, null, true), 'cloudy-day'); // ohne Sonnenzeiten zählt isDay
});

test('tempColor: feste Stufen, dazwischen gemischt, außerhalb begrenzt', () => {
  assert.equal(tempColor(5), 'rgb(86, 208, 222)');
  assert.equal(tempColor(0), 'rgb(91, 189, 235)');
  assert.equal(tempColor(-40), tempColor(-15));
  assert.equal(tempColor(50), tempColor(36));
});

test('zipPlaces: verrutschte Koordinaten werden verworfen', () => {
  const places = zipPlaces({
    places: [
      { 'place name': 'Morbach', state: 'Rheinland-Pfalz', latitude: '49.8207', longitude: '7.0999' },
      { 'place name': 'Dresden', state: 'Sachsen', latitude: '14612', longitude: '51.05' },
    ],
  });
  assert.deepEqual([places[0].lat, places[0].lon], [49.8207, 7.0999]);
  assert.deepEqual([places[1].lat, places[1].lon], [null, null]);
  assert.deepEqual(zipPlaces({}), []);
});

test('sunHours: Modelle in Sekunden, MOSMIX in Minuten, nur ganze Tage', () => {
  const om = {
    daily: { time: [START / 1000], sunshine_duration_icon_seamless: [7200], sunshine_duration_gfs_seamless: [14400], sunshine_duration_ecmwf_ifs025: [null] },
  };
  const day = berlinDay(START);
  const hours = Array.from({ length: 24 }, (_, i) => ({
    timestamp: new Date(START + (i + 1) * HOUR).toISOString(),
    sunshine: i >= 10 && i < 13 ? 60 : 0,
  })) as unknown as BsHour[];
  assert.deepEqual(sunHours(om, null)[day], { median: 3, min: 2, max: 4 });
  assert.deepEqual(sunHours(null, hours)[day], { median: 3, min: 3, max: 3 });
  assert.deepEqual(sunHours(null, hours.slice(0, 12)), {}); // angebrochener Tag zählt nicht
});

test('quantile interpoliert linear', () => {
  assert.equal(quantile([1, 2, 3, 4, 5], 0.5), 3);
  assert.equal(quantile([0, 10], 0.1), 1);
  assert.equal(quantile([7], 0.9), 7);
});

test('ensembleDays: Spanne und Regenrisiko aus den Rechenläufen', () => {
  const day1 = Date.UTC(2026, 11, 28, 23) / 1000; // 29.12. 00:00 Uhr Berlin
  const daily: Record<string, (number | null)[]> = { time: [day1, day1 + 86_400] };
  // 11 Läufe: Kontrolllauf + 10 Member; Höchstwerte 0…10 °C, Regen in 3 von 11 Läufen
  for (let m = 0; m <= 10; m++) {
    const name = m === 0 ? 'ecmwf_ifs025_ensemble' : `member${String(m).padStart(2, '0')}_ecmwf_ifs025_ensemble`;
    daily[`temperature_2m_max_${name}`] = [m, null];
    daily[`temperature_2m_min_${name}`] = [m - 5, null];
    daily[`precipitation_sum_${name}`] = [m >= 8 ? 2 : 0.4, null];
  }
  const days = ensembleDays({ daily: daily as never });
  assert.deepEqual(Object.keys(days), ['2026-12-29']); // Tag 2 hat keine Werte und fällt weg
  const d = days['2026-12-29'];
  assert.equal(d.runs, 11);
  assert.deepEqual(d.tMax, { lo: 1, hi: 9 });
  assert.deepEqual(d.tMin, { lo: -4, hi: 4 });
  assert.ok(Math.abs(d.wetShare - 3 / 11) < 1e-9);
  assert.deepEqual(ensembleDays(null), {});
});

test('Hilfsfunktionen', () => {
  assert.equal(radarToRate(25), 3);
  assert.equal(compass(0), 'N');
  assert.equal(compass(90), 'O');
  assert.equal(compass(225), 'SW');
  assert.equal(compass(359), 'N');
  assert.deepEqual(niceTicks(0, 100, 5), [0, 20, 40, 60, 80, 100]);
  assert.deepEqual(niceTicks(-3, 6, 5), [-2, 0, 2, 4, 6]);
});
