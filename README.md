# WetterWEB

Eine Wetterseite, die mehrere Quellen an einem Ort zusammenführt: DWD-Regenradar, amtliche Warnungen, Stationsmesswerte und die Vorhersagen von sieben Wettermodellen im direkten Vergleich. Vorbild war [moritztw/WarnWetterWeb](https://github.com/moritztw/WarnWetterWeb).

**Live:** <https://t4s3rf4c3.github.io/WetterWEB/> (wird bei jedem Push auf `main` neu veröffentlicht)

## Was die Seite zeigt

- **Jetzt:** Messwerte der nächsten DWD-Station, gefühlte Temperatur, Sonnenauf- und -untergang, Sonnenstunden, dazu der Wert, den die Modelle für diese Stunde berechnen.
- **Regen in den nächsten 2 Stunden:** DWD-Radarvorhersage für genau den gewählten Punkt in 5-Minuten-Schritten, als Klartext („Regen ab etwa 14:20 Uhr") und als Diagramm. Das ICON-Modell läuft als Gegenprobe mit.
- **Heute und morgen, stündlich:** seitlich scrollbare Leiste mit Symbol, Temperatur, Regenrisiko, Regenmenge und Wind je Stunde (Median aller Quellen).
- **Regenradar:** Karte mit zwei umschaltbaren Radarquellen – DWD (1 Stunde Rückblick, 2 Stunden Prognose) und RainViewer (Messung, europaweit) – sowie den DWD-Warngebieten.
- **Amtliche Warnungen** des DWD für den Ort, nach Stufe sortiert.
- **Modellvergleich:** DWD MOSMIX, DWD ICON, ECMWF, NOAA GFS, Météo-France, UK Met Office und KNMI in einem Diagramm, mit Median und Spanne, für 48 Stunden, 7 oder 16 Tage. Die Seite nennt den Zeitpunkt, an dem die Quellen am weitesten auseinanderliegen.
- **Die nächsten Tage:** Median aller Quellen je Tag, wie viele Quellen Regen sehen und wie einig sie sich sind – wahlweise 7 oder bis zu 16 Tage. Jedes Modell endet an seiner eigenen Reichweite (KNMI nach 2,5, Météo-France nach 4, ICON nach 7 Tagen). Ab Tag 8 bleiben ECMWF, GFS und bis Tag 10 MOSMIX; die Seite weist darauf hin.
- **Unsicherheit aus Ensembles:** Für jeden Tag wertet die Seite 82 Rechenläufe aus (51 von ECMWF, 31 von GFS). Die Tagesdetails zeigen, in welcher Spanne 80 % der Läufe beim Höchstwert liegen, und als Regenrisiko den Anteil der Läufe mit mindestens 1 mm.

Beim ersten Besuch startet die Seite mit einem Suchfeld, danach mit dem zuletzt gewählten Ort. Ein Klick auf das Logo führt zurück zur Suche.

Ortssuche, Standort per GPS, Klick in die Karte, Favoriten sind eingebaut. Der Hintergrund folgt Wetter und Tageszeit am gewählten Ort.

Die Seite ist in vier Bereiche geteilt: **Heute** (Lage, Stunden, Messwerte), **Radar** (Karte und Regenverlauf), **Tage** (bis 16 Tage, Details je Tag zum Aufklappen) und **Modelle** (Vergleich der Quellen). Jeder Bereich hat eine eigene Adresse, zum Beispiel `#radar`.

## Starten

```bash
npm install
npm run dev
```

Danach läuft die Seite unter http://localhost:5173.

```bash
npm test        # Rechenlogik prüfen
npm run build   # fertige Seite nach dist/ bauen
```

Der Ordner `dist/` enthält nur statische Dateien und läuft auf jedem Webspace, auch in einem Unterordner (z. B. GitHub Pages). Einen eigenen Server braucht die Seite nicht: Alle Daten kommen direkt aus dem Browser von den Diensten unten.

## Unterschiede zum Vorbild

| | WarnWetterWeb | WetterWEB |
|---|---|---|
| Betrieb | Node-Server mit Proxy | rein statisch, kein Server |
| Vorhersage | eine Quelle (DWD MOSMIX) | sieben Quellen mit Median und Spanne |
| Radar | DWD | DWD und RainViewer umschaltbar |
| Regen-Nowcast | Diagramm | Klartext-Aussage, Diagramm und Modell-Gegenprobe |

Nicht übernommen: Wolken- und Gewitter-Ebene der Karte, Sonnen- und Mondbahnen.

## Zu wetter.com

wetter.com bietet keine offene Schnittstelle; das Auslesen der Seite verbieten die Nutzungsbedingungen. Stattdessen sind die Rohdaten eingebunden, auf denen solche Portale aufbauen: die Modelle der Wetterdienste (ICON, ECMWF, GFS und weitere) über Open-Meteo.

## Datenquellen

| Quelle | Wofür | Bedingungen |
|---|---|---|
| [DWD Open Data](https://www.dwd.de/DE/leistungen/opendata/opendata.html) über [Bright Sky](https://brightsky.dev/) | Messwerte, MOSMIX, Warnungen, Radar am Punkt | Quellenangabe „Deutscher Wetterdienst" |
| DWD-GeoServer (`maps.dwd.de`) | Radar- und Warnkarte | wie oben |
| [Open-Meteo](https://open-meteo.com/) | Wettermodelle, Ensemble-Läufe, Ortssuche | CC BY 4.0, kostenlos nur für nicht-kommerzielle Nutzung |
| [Zippopotam](https://api.zippopotam.us/) | Orte zu deutschen Postleitzahlen | Daten von GeoNames |
| [RainViewer](https://www.rainviewer.com/api.html) | zweites Radarbild | kostenlos für private Nutzung, Quellenangabe |
| [BKG TopPlusOpen](https://gdz.bkg.bund.de/index.php/default/wms-topplusopen-wms-topplus-open.html) | Grundkarte | dl-de/by-2-0, „© GeoBasis-DE / BKG" |

Die DWD-Daten (Messwerte, Warnungen, Radar) gibt es nur für Deutschland. Für Orte im Ausland zeigt die Seite die Modellvorhersagen und das RainViewer-Radar.

## Aufbau

```
src/lib/logic.ts      Rechenlogik: Zusammenführen, Median, Tageswerte, Nowcast-Aussage
src/lib/api.ts        Abrufe bei Bright Sky, Open-Meteo, RainViewer
src/components/       Oberfläche (Karte, Diagramme, Tabellen)
tests/logic.test.ts   Tests der Rechenlogik
```

## Hinweis

Private Seite ohne Gewähr und ohne Verbindung zum Deutschen Wetterdienst. Bei Unwetter zählen die amtlichen Kanäle (WarnWetter-App, NINA, Rundfunk). Die Seite setzt keine Cookies; Ort und Favoriten liegen nur im Browser. Beim Laden der Daten erfahren die oben genannten Dienste die IP-Adresse des Besuchers.
