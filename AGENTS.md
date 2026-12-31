# AGENTS.md – Finanzy

## Zweck
Statische Web-App (Alltags- & Finanz-Werkzeugkasten) aus reinem HTML, CSS und ES-Modulen ohne Build-Schritt, ohne Framework und ohne npm-Abhängigkeiten. Läuft direkt über GitHub Pages aus dem Repo-Root. Aktuelle Version: `js/version.js` (`2.13.0`).

## Ordnerstruktur
- `index.html` – Login-Maske, App-Shell, alle Bereichs-Panels (`<main id="panel-...">`), Theme-Preload-Skript.
- `manifest.webmanifest`, `symbole/` – App-Symbol für den Home-Bildschirm (kein Service Worker).
- `css/style.css` – Gesamtes Styling inkl. Light/Dark-Mode und Mobile-Layout (`< 760px`).
- `js/` – Alle ES-Module (Einstieg: `js/app.js`).
- `daten/nachrichten.json` – Täglich per GitHub Action aktualisierte Wirtschaftsmeldungen.
- `daten/reiseziele.json` – Orte für „Reise-Inspo“, von Hand gepflegt (siehe unten).
- `scripts/nachrichten.py` – Python-Skript (nur Standardbibliothek) für RSS-Abruf → `daten/nachrichten.json`.
- `.github/workflows/nachrichten.yml` – Cron-Job (05:17 UTC), committet `daten/nachrichten.json` automatisch.

## Module in `js/`
**Kern & Infrastruktur:**
- `app.js` – Bootstrap, Login/Logout, Seitenleiste (`renderSeitenleiste`, am Handy wischbare Leiste oben), Datenmenü (Export/Import/Reset/Versionen), Geldfluss-Szenarien.
- `store.js` – Zentraler `Store`, `createDefaultData()`, `migrate()`, 400 ms Save-Debounce, `HUB_ID = 'einnahmen'`.
- `abgleich.js` – DOM-freies Drei-Wege-Zusammenführen (`dreiWege`), Vergleich ohne Schlüsselreihenfolge (`gleich`) und `einspielen()`, das Objekte an Ort und Stelle ändert.
- `cloud.js` – Supabase Auth & REST direkt per `fetch` (Tabelle `finanzen`), Passwort-Rücksetz-Link (`leseRuecksetzLink`, `setzeNeuesPasswort`), Token-Refresh, Offline-Backup.
- `vault.js` – Nur noch Lesezugriff (AES-GCM/PBKDF2) zur einmaligen Übernahme alter lokaler Tresore.
- `versionen.js` – Lokaler Versionsverlauf (`localStorage`, max. 40 Stände) + Lösch-Wächter mit 15 s Undo-Toast.
- `bereiche.js` – Zentrale Registry aller 10 Bereiche (`BEREICHE`, `GRUPPEN`, `WIDGETS`, `START_VORGABE`).
- `dashboard.js`, `muenze.js`, `nachrichten.js` – Startseite (konfigurierbare Widgets, Bereichskacheln, Münze, News).
- `logo.js`, `theme.js`, `export.js`, `util.js`, `version.js` – Inline-SVGs/Favicon, Theme-Umschaltung, SVG/PNG/JSON-Export, Helfer, Versionsstring.

**Fachbereiche (10 Bereiche in 4 Gruppen):**
- *Geld:* `sankey.js`, `sankey-editor.js`, `sankey-sicht.js` (Geldfluss-Sankey, Szenarien, probeweises Ausblenden), `accounts.js` (Kontomodell-Graph), `schulden.js` + `schulden-text.js` (regelbasierter Satzparser), `gruppen.js` (Gruppenkasse & Ausgleich).
- *Alltag:* `tanken.js` (Tanktabelle, Tabellen-Import, Markierungen), `strom.js` (Zählerstände & Tarif), `auto.js` + `auto-logik.js` + `auto-daten.js` (Vollkosten, Wartung, km-Stände).
- *Alltag, Filamentlager:* `filament.js` + `filament-logik.js` + `filament-daten.js` (Schrank und P2S mit AMS 2 Pro maßstäblich als SVG, 1 Einheit = 1 mm). Plätze: `Schrank-Reihe-Platz`, `AMS-1` bis `AMS-4`, `"drucker"` (externe Spule) mit je einer Spule; `"lager"` (in der Oberfläche „Kartonregal“, für Filament im Karton) mit beliebig vielen, gezeichnet in `zeichneRegal()`; `null` = ohne Platz. `filament.version` 2; bei Version 1 zieht `"drucker"` ins AMS um. `filament-daten.js` enthält Leergewichte und Richtpreise mit Quelle und Stand. Richtpreise werden nie an der Spule gespeichert, nur `preis_eur` vom Nutzer; geschätzte Beträge immer mit „ca.“ zeigen. „Datei einspielen“ ergänzt bei `{spulen}` nur (`ergaenzen()`), bei einer vollen Sicherung mit `schraenke` ersetzt es alles. Umräumen per Ziehen (Pointer Events: Maus sofort, Touch nach 260 ms Halten; Ziele tragen `data-ziel`, Quellen `data-spule`). Blickrichtung der Zeichnung ist schräg rechts, Verläufe stehen einmal in `verlaeufe()`. Suche, Nachkaufliste und Klima stehen in `filament.js` (`filtern`, `nachkaufKarte`, `zeigeKlima`).
- *Freizeit, Reise-Inspo:* `reise.js` + `reise-logik.js` (eigene Weltkarte ohne Bibliothek: Web-Mercator, OpenStreetMap-Kacheln, Pins mit Bündelung, Ortskarte mit Fotos beim Überfahren, am Handy als Blatt von unten). Die Orte stehen in `daten/reiseziele.json`, im Konto liegt nur `data.reise.marken` (`{id, gemerkt, besucht}`); eine `id` deshalb nie umbenennen, Marken nie löschen.
- *Gesundheit:* `frei.js` + `frei-logik.js` (Nikotinfrei-/Alkoholfrei-Zähler, Startseiten-Widget & laufende Zähler in der Kopfzeile über `createFreiKopf()`).
- **Stillgelegt in 2.4.0:** Immobilien, Gerichte, Wochenplan, Gewohnheiten, Training, Projektplanung, PDF verkleinern. Die Module sind gelöscht (in der Git-Historie vor 2.4.0 noch vorhanden), ihre Daten reisen über `stillgelegt()` in `store.js` unverändert mit.

## Datenmodell & Speicherung
- **Supabase (`cloud.js`):** Projekt `finanzy` (Frankfurt), kein SDK. Tabelle `finanzen`: 1 Zeile pro `user_id` mit gesamtem JSON-Zustand in `data` (RLS: `auth.uid() = user_id`, unverschlüsselt für Passwort-Reset). Tabelle `gerichte` (geteilte Rezepte) existiert noch, wird aber nicht mehr genutzt.
- **Root-Schema (`DATA_VERSION = 2`):** `szenarien` + `szenarioId` (+ aufzählbarer Getter/Setter `data.sankey` auf aktives Szenario), `accounts`, `schulden`, `gruppen`, `start`, `frei`, `reise`, `auto`, `strom`, `filament`, `tanken`. Dazu, falls vorhanden, unverändert durchgereicht: `immobilien`, `gerichte`, `wochenplan`, `habits`, `gym`, `projekte`, `pdf` (`STILLGELEGT` in `store.js` – nie wegwerfen, sonst verschwinden sie beim nächsten Speichern aus der Cloud).
- **Speicherfluss:** Mutationen rufen `store.commit()` → nach 400 ms `flushNow()` → `versionen.js` prüft auf gelöschte `id`-Objekte → lokales Backup (mit `basis` und `stand`) in `localStorage` → `cloud.saveData(data, stand)` → Backup löschen. `saveData` schreibt nur, wenn `updated_at` noch dem bekannten `stand` entspricht, sonst `KonfliktError` → laden, `dreiWege()`, erneut speichern. `store.aktualisieren()` sieht jede Minute und beim Zurückkehren nach Neuem; `app.js` zeichnet erst neu, wenn niemand tippt oder zieht. Bei Tab-Wechsel/`beforeunload` wird sofort geflusht.
- **`localStorage`-Keys:** `finanzsankey.session` (Auth), `finanzsankey.backup.<uid>` (Offline-Fallback), `finanzy.versionen.<uid>` (Verlauf), `finanzsankey.theme` (Geräte-Theme), `finanzy.filament.zoom` (Zoom des Filamentschranks je Gerät), `finanzy.filament.groesse.drucker` und `.regal` (Größe von Drucker und Kartonregal in Prozent, je Gerät), `finanzsankey.vault.<id>` (Alt-Tresor).

## Konventionen
- **Sprache:** Code, Kommentare, UI-Texte und Commit-Nachrichten auf Deutsch. In Commit-Nachrichten Umlaute als `ae`/`oe`/`ue` schreiben.
- **Keine Abhängigkeiten:** Reines HTML/CSS/ES-Module, kein Bundler, kein Framework, keine externen CDNs. Einzige Ausnahme zur Laufzeit sind Bilder in „Reise-Inspo“ (OpenStreetMap, Wikimedia Commons), geladen erst beim Öffnen des Bereichs. Die Quellenangaben dort sind Pflicht.
- **Architektur:** Rechenlogik neuer Bereiche möglichst DOM-frei in `*-logik.js` auslagern. Datumsstrings immer lokal über `isoDatum()` aus `util.js` (nie `toISOString()`).
- **Version:** Bei Feature-/Fix-Commits `VERSION` in `js/version.js` hochzählen.
- **Git & Workflow:** Abgeschlossene Änderungen direkt auf `main` committen (Commit-Nachricht auf Deutsch, Umlaute als `ae`/`oe`/`ue`), aber nicht automatisch pushen – der Push erfolgt durch den Nutzer in GitHub Desktop. Vor jedem Push immer `git pull` (wegen täglicher `"Nachrichten vom ..."`-Commits). Automatische Nachrichten-Commits nie umschreiben/rebasen.

## Neue Reiseziele eintragen
Der Nutzer schickt einen Link zu einem Reel oder Beitrag mit schönen Orten. Dann:
1. Beitrag im Browser ansehen und alle Orte notieren (stehen oft nur als Text im Bild). Was schon in `daten/reiseziele.json` steht, nicht doppelt anlegen.
2. Je Ort ergänzen: `id`, `name`, `lat`, `lon`, `region` (endet mit dem Bundesland bzw. der Region, danach gruppiert die Liste), `land`, `text` (1–2 eigene Sätze), `tipp`, `quelle` (`name`, `url` des Beitrags), `hinzugefuegt`, `bilder`.
3. Fotos nur aus Wikimedia Commons mit `src` (960px-Vorschau, nur verlinkt), `urheber`, `lizenz`, `seite`; `zeigt` nur, wenn das Bild nicht den Ort selbst zeigt. Keine Bilder aus dem Reel ins Repo kopieren (fremdes Urheberrecht, Repo ist öffentlich). Bilder vor dem Eintragen ansehen.
4. Wikimedia und Nominatim langsam abfragen (Pausen, mehrere Titel je Anfrage), sonst kommt 429.

## Starten & Testen
- **Lokal starten:** `python3 -m http.server 8000` im Repo-Root, dann `http://localhost:8000` öffnen (ES-Module funktionieren nicht über `file://`).
- **Nachrichten manuell testen:** `python3 scripts/nachrichten.py`.
- **Logik-Tests:** Keine automatisierte Test-Suite vorhanden. DOM-freie Module (`auto-logik.js`, `filament-logik.js`, `frei-logik.js`, `reise-logik.js`, `abgleich.js`, `schulden-text.js`, `sankey-sicht.js`) lassen sich direkt mit `node --input-type=module` testen. Temporäre Prüfdateien passen auf `.gitignore` (`_t/`, `_v/`, `_probe*.html`), ebenso `privat/` für persönliche Dateien (Repo ist öffentlich).

## Stolperfallen
- **Datenverlust-Risiko:** Änderungen an `store.js`, `cloud.js` und `vault.js` sehr vorsichtig vornehmen. `migrate()` muss Altbestände rückwärtskompatibel auffangen.
- **Nie blind speichern:** `stand` und `basis` im `Store` gehören zusammen. Wer nur `stand` erneuert, überschreibt beim nächsten Speichern fremde Änderungen. Neue Listen brauchen Einträge mit `id`, sonst gewinnt beim Zusammenführen die ganze lokale Liste.
- **`undefined` vs. `[]` in `migrate()`:** In `auto`, `start` und `filament` bedeutet `undefined` „Feld fehlte → Seed/Vorgabe füllen“, ein leeres Array `[]` dagegen „Nutzer hat bewusst geleert → nicht wiederherstellen“.
- **`data.sankey` ist ein Getter/Setter (`mitSzenarien`):** Zeigt auf das aktive Szenario in `data.szenarien` und ist bewusst `enumerable: true`, damit `JSON.stringify` und `import-json` (`raw.sankey`) funktionieren. Nicht versehentlich durch ein normales Property überschreiben.
- **`HUB_ID = 'einnahmen'`:** Graph-Traversierungen im Geldfluss (Löschen in `sankey-editor.js`, Ausblenden in `sankey-sicht.js`) müssen immer an `HUB_ID` stoppen – sonst laufen Einnahmen durch den Knoten hindurch und erfassen alle Ausgaben.
- **Neuen Bereich anlegen:** Muss an mehreren Stellen verdrahtet werden: `bereiche.js`, `index.html` (`<main>`), `logo.js` (Symbol), `app.js` (Init, `leaveApp`, `rebuildAll`, `setTab`, `btn-theme`, ggf. `activeSvg`/`activeName`; die Seitenleiste liest `bereiche.js` von selbst), `css/style.css` (`.dash-<tab>`-Farbe), `dashboard.js` (Kennzahl), `store.js` (`createDefaultData` + `migrate`).
- **Dark-Mode-CSS:** Dunkle Tokens stehen in `css/style.css` doppelt (`@media (prefers-color-scheme: dark)` mit `:root:not([data-theme="light"])` und `:root[data-theme="dark"]`) – beide synchron halten.
- **Neuzeichnen nach Eingaben:** Bereiche, die nach einer Änderung alles neu aufbauen (`renderAll`), reißen sonst das Feld weg, in dem man steht (Tab springt ins Leere, Chrome meldet bei Datumsfeldern schon nach Tag/Monat ein `change`). In Auto und Tanken läuft das deshalb über `schonendNeuZeichnen()` aus `util.js`. Neue Formulare entweder genauso anbinden oder Eingabefelder gar nicht neu aufbauen (Muster `frei.js`).
- **Adresse:** Der aktive Bereich steht im Hash (`#tanken`), `setTab()` pflegt den Verlauf. Der Hash wird auch vom Passwort-Link benutzt, der beim Start zuerst ausgewertet wird.
- **Gestaltung:** Bewusst nüchtern: Linien statt Kästchen, kleine Rundungen (`--radius`, `--radius-klein`), keine Schatten auf Flächen, keine Großbuchstaben-Überschriften, ein dunkler Hauptknopf je Formular. Felder nutzen `--feld`; Einheiten stehen im Feld (`.feld-input` + `.feld-einheit`).
- **iOS-Inputs:** Eingabefelder auf Mobilgeräten brauchen mind. `16px` Schriftgröße gegen Auto-Zoom.

## Offene Baustellen & Hinweise aus dem Code
- Keine expliziten `TODO`/`FIXME`-Kommentare im Code vorhanden.
- **Passwort zurücksetzen:** Funktioniert nur, wenn die Seitenadresse in Supabase unter Authentication → URL Configuration freigegeben ist. Ob das eingerichtet ist, ist nicht geprüft.
- **Keine automatisierten Tests:** Reine Logik-Module sind zwar testbar aufgebaut, haben aber noch kein festes Test-Skript.
- **Persönliche Seed-Daten:** `js/auto-daten.js` enthält konkrete VW-Touran-Daten als Standard-Seed für neue Konten.
