# AGENTS.md – Finanzy

## Zweck
Statische Web-App (Alltags- & Finanz-Werkzeugkasten) aus reinem HTML, CSS und ES-Modulen ohne Build-Schritt, ohne Framework und ohne npm-Abhängigkeiten. Läuft direkt über GitHub Pages aus dem Repo-Root. Aktuelle Version: `js/version.js` (`2.3.0`).

## Ordnerstruktur
- `index.html` – Login-Maske, App-Shell, alle Bereichs-Panels (`<main id="panel-...">`), Theme-Preload-Skript.
- `css/style.css` – Gesamtes Styling inkl. Light/Dark-Mode und Mobile-Layout (`< 760px`).
- `js/` – Alle ES-Module (Einstieg: `js/app.js`).
- `daten/nachrichten.json` – Täglich per GitHub Action aktualisierte Wirtschaftsmeldungen.
- `scripts/nachrichten.py` – Python-Skript (nur Standardbibliothek) für RSS-Abruf → `daten/nachrichten.json`.
- `.github/workflows/nachrichten.yml` – Cron-Job (05:17 UTC), committet `daten/nachrichten.json` automatisch.

## Module in `js/`
**Kern & Infrastruktur:**
- `app.js` – Bootstrap, Login/Logout, Tab-/Bereichsmenü, Datenmenü (Export/Import/Reset/Versionen), Geldfluss-Szenarien.
- `store.js` – Zentraler `Store`, `createDefaultData()`, `migrate()`, 400 ms Save-Debounce, `HUB_ID = 'einnahmen'`.
- `cloud.js` – Supabase Auth & REST direkt per `fetch` (Tabellen `finanzen` und `gerichte`), Token-Refresh, Offline-Backup.
- `vault.js` – Nur noch Lesezugriff (AES-GCM/PBKDF2) zur einmaligen Übernahme alter lokaler Tresore.
- `versionen.js` – Lokaler Versionsverlauf (`localStorage`, max. 40 Stände) + Lösch-Wächter mit 15 s Undo-Toast.
- `bereiche.js` – Zentrale Registry aller 15 Bereiche (`BEREICHE`, `GRUPPEN`, `WIDGETS`, `START_VORGABE`).
- `dashboard.js`, `muenze.js`, `nachrichten.js` – Startseite (konfigurierbare Widgets, Bereichskacheln, Münze, News).
- `logo.js`, `theme.js`, `export.js`, `util.js`, `version.js` – Inline-SVGs/Favicon, Theme-Umschaltung, SVG/PNG/JSON-Export, Helfer, Versionsstring.

**Fachbereiche (15 Bereiche in 4 Gruppen):**
- *Geld:* `sankey.js`, `sankey-editor.js`, `sankey-sicht.js` (Geldfluss-Sankey, Szenarien, probeweises Ausblenden), `accounts.js` (Kontomodell-Graph), `immobilien.js` (Rendite-/Tilgungsrechner), `schulden.js` + `schulden-text.js` (regelbasierter Satzparser), `gruppen.js` (Gruppenkasse & Ausgleich).
- *Alltag:* `gerichte.js` + `gerichte-daten.js` + `gerichte-bild.js` + `gerichte-text.js` (Startdatenbank + geteilte Nutzer-Gerichte, SVG-Teller, Rezeptparser), `wochenplan.js` (Wochenplan + Einkaufsliste), `tanken.js` (Tanktabelle, Tabellen-Import, Markierungen), `strom.js` (Zählerstände & Tarif), `auto.js` + `auto-logik.js` + `auto-daten.js` (Vollkosten, Wartung, km-Stände).
- *Gesundheit:* `habits.js` (Gewohnheiten-Kalender & Startseiten-Widget), `frei.js` + `frei-logik.js` (Nikotinfrei-/Alkoholfrei-Zähler & Startseiten-Widget), `gym.js` + `gym-logik.js` + `gym-daten.js` + `gym-plaene.js` (Trainingslogger & Pläne).
- *Arbeit:* `projekte.js` + `projekte-logik.js` (Gantt-/Terminrechnung), `pdf-werkzeug.js` + `pdf-logik.js` (lokale JPEG-in-PDF-Komprimierung via Canvas, rein im Browser).

## Datenmodell & Speicherung
- **Supabase (`cloud.js`):** Projekt `finanzy` (Frankfurt), kein SDK. Tabelle `finanzen`: 1 Zeile pro `user_id` mit gesamtem JSON-Zustand in `data` (RLS: `auth.uid() = user_id`, unverschlüsselt für Passwort-Reset). Tabelle `gerichte`: geteilte Rezepte (alle lesen, nur `autor` ändert/löscht).
- **Root-Schema (`DATA_VERSION = 2`):** `szenarien` + `szenarioId` (+ aufzählbarer Getter/Setter `data.sankey` auf aktives Szenario), `accounts`, `immobilien`, `gerichte` (`{ favoriten }`), `schulden`, `gruppen`, `wochenplan`, `start`, `habits`, `frei`, `gym`, `auto`, `pdf`, `projekte`, `strom`, `tanken`.
- **Speicherfluss:** Mutationen rufen `store.commit()` → nach 400 ms `flushNow()` → `versionen.js` prüft auf gelöschte `id`-Objekte → lokales Backup in `localStorage` → `cloud.saveData()` → Backup löschen. Bei Tab-Wechsel/`beforeunload` wird sofort geflusht.
- **`localStorage`-Keys:** `finanzsankey.session` (Auth), `finanzsankey.backup.<uid>` (Offline-Fallback), `finanzy.versionen.<uid>` (Verlauf), `finanzsankey.theme` (Geräte-Theme), `finanzsankey.vault.<id>` (Alt-Tresor).

## Konventionen
- **Sprache:** Code, Kommentare, UI-Texte und Commit-Nachrichten auf Deutsch. In Commit-Nachrichten Umlaute als `ae`/`oe`/`ue` schreiben.
- **Keine Abhängigkeiten:** Reines HTML/CSS/ES-Module, kein Bundler, kein Framework, keine externen CDNs.
- **Architektur:** Rechenlogik neuer Bereiche möglichst DOM-frei in `*-logik.js` auslagern. Datumsstrings immer lokal über `isoDatum()` aus `util.js` (nie `toISOString()`).
- **Version:** Bei Feature-/Fix-Commits `VERSION` in `js/version.js` hochzählen.
- **Git & Workflow:** Abgeschlossene Änderungen direkt auf `main` committen (Commit-Nachricht auf Deutsch, Umlaute als `ae`/`oe`/`ue`), aber nicht automatisch pushen – der Push erfolgt durch den Nutzer in GitHub Desktop. Vor jedem Push immer `git pull` (wegen täglicher `"Nachrichten vom ..."`-Commits). Automatische Nachrichten-Commits nie umschreiben/rebasen.

## Starten & Testen
- **Lokal starten:** `python3 -m http.server 8000` im Repo-Root, dann `http://localhost:8000` öffnen (ES-Module funktionieren nicht über `file://`).
- **Nachrichten manuell testen:** `python3 scripts/nachrichten.py`.
- **Logik-Tests:** Keine automatisierte Test-Suite vorhanden. DOM-freie Module (`auto-logik.js`, `gym-logik.js`, `projekte-logik.js`, `schulden-text.js`, `sankey-sicht.js`, `pdf-logik.js`) lassen sich direkt mit `node --input-type=module` testen. Temporäre Prüfdateien passen auf `.gitignore` (`_t/`, `_v/`, `_probe*.html`).

## Stolperfallen
- **Datenverlust-Risiko:** Änderungen an `store.js`, `cloud.js` und `vault.js` sehr vorsichtig vornehmen. `migrate()` muss Altbestände rückwärtskompatibel auffangen.
- **`undefined` vs. `[]` in `migrate()`:** In `auto`, `gym` und `start` bedeutet `undefined` „Feld fehlte → Seed/Vorgabe füllen“, ein leeres Array `[]` dagegen „Nutzer hat bewusst geleert → nicht wiederherstellen“.
- **`data.sankey` ist ein Getter/Setter (`mitSzenarien`):** Zeigt auf das aktive Szenario in `data.szenarien` und ist bewusst `enumerable: true`, damit `JSON.stringify` und `import-json` (`raw.sankey`) funktionieren. Nicht versehentlich durch ein normales Property überschreiben.
- **`HUB_ID = 'einnahmen'`:** Graph-Traversierungen im Geldfluss (Löschen in `sankey-editor.js`, Ausblenden in `sankey-sicht.js`) müssen immer an `HUB_ID` stoppen – sonst laufen Einnahmen durch den Knoten hindurch und erfassen alle Ausgaben.
- **Neuen Bereich anlegen:** Muss an mehreren Stellen verdrahtet werden: `bereiche.js`, `index.html` (`<main>`), `logo.js` (Symbol), `app.js` (Init, `leaveApp`, `rebuildAll`, `setTab`, `btn-theme`, ggf. `activeSvg`/`activeName`), `dashboard.js` (Kennzahl), `store.js` (`createDefaultData` + `migrate`).
- **Dark-Mode-CSS:** Dunkle Tokens stehen in `css/style.css` doppelt (`@media (prefers-color-scheme: dark)` mit `:root:not([data-theme="light"])` und `:root[data-theme="dark"]`) – beide synchron halten.
- **iOS-Inputs:** Eingabefelder auf Mobilgeräten brauchen mind. `16px` Schriftgröße gegen Auto-Zoom.

## Offene Baustellen & Hinweise aus dem Code
- Keine expliziten `TODO`/`FIXME`-Kommentare im Code vorhanden.
- **Veraltete Doku/Texte:** `README.md` beschreibt noch 8 Bereiche und 17 JS-Dateien (aktuell 14 Bereiche, 40 JS-Dateien); Login-Untertitel in `index.html` nennt nur 5 Bereiche; Zeile 1 in `js/store.js` spricht noch von „verschlüsselt zurückschreiben“ (Cloud-Daten liegen unverschlüsselt).
- **Keine automatisierten Tests:** Reine Logik-Module sind zwar testbar aufgebaut, haben aber noch kein festes Test-Skript.
- **Persönliche Seed-Daten:** `js/auto-daten.js` enthält konkrete VW-Touran-Daten als Standard-Seed für neue Konten, `js/gym-daten.js` eine FitX-Vorlage.
