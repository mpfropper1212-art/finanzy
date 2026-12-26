// Zähler für Nikotinfrei und Alkoholfrei: Startseiten-Widget und eigener Bereich.

import { el, clear, isoDatum } from './util.js';
import { symbolSvg } from './logo.js';
import {
  ZAEHLER, lokalZeit, datumTeil, zeitTeil, baueLokalZeit,
  dauerSeit, formatDauerKurz, formatStart, istPlausibel,
} from './frei-logik.js';

const TICK_MS = 30000;

/* ------------------------ Startseiten-Widget ------------------------ */

export function createFreiWidget({ store, onUebersicht }) {
  const daten = () => store.data.frei;
  // Bewusst nur eine schmale Zeile: die Zähler sollen auf der Startseite
  // mitlaufen, aber nicht die Hauptrolle spielen.
  const box = el('section', { class: 'frei-widget' });

  function render() {
    clear(box);
    box.appendChild(el('span', { class: 'frei-widget-titel' }, 'Frei seit'));

    const jetzt = new Date();
    for (const z of ZAEHLER) {
      const eintrag = daten()[z.id];
      const dauer = dauerSeit(eintrag.seit, jetzt);
      const laeuft = Boolean(dauer && !dauer.zukunft);

      const chip = el('button', {
        type: 'button',
        class: 'frei-chip' + (laeuft ? ' ist-aktiv' : ''),
        style: `--frei: ${z.farbe}`,
        title: eintrag.seit ? `${z.name} seit ${formatStart(eintrag.seit)}` : `${z.name} einstellen`,
      });
      chip.append(el('span', { class: 'frei-punkt' }), el('span', { class: 'frei-chip-name' }, z.name));
      // Nur die Hauptzahl, Stunden und Startdatum stehen im Tooltip und im Bereich.
      chip.append(el('span', { class: 'frei-chip-wert' }, laeuft ? formatDauerKurz(dauer).haupt : '–'));
      if (onUebersicht) chip.addEventListener('click', onUebersicht);
      box.appendChild(chip);
    }
  }

  render();

  // Läuft im Hintergrund mit und räumt sich selbst ab, sobald das Widget
  // beim Tab-Wechsel oder Neuzeichnen aus dem DOM fällt.
  const timer = setInterval(() => {
    if (!box.isConnected) {
      clearInterval(timer);
      return;
    }
    if (store.data) render();
  }, TICK_MS);

  return box;
}

/* ---------------------------- Kopfzeile ---------------------------- */

/** Laufende Zähler neben dem Schriftzug: Symbol und Zeit, in jedem Bereich sichtbar. */
export function createFreiKopf({ host, store, onOeffne }) {
  function render() {
    clear(host);
    if (!store.data) return;
    const jetzt = new Date();
    for (const z of ZAEHLER) {
      const { seit } = store.data.frei[z.id];
      const dauer = dauerSeit(seit, jetzt);
      // Wer einen Zähler nicht benutzt, soll oben auch keinen leeren sehen.
      if (!dauer || dauer.zukunft) continue;
      const { haupt, neben } = formatDauerKurz(dauer);
      const k = el('button', {
        type: 'button', class: 'frei-kopfchip', style: `--frei: ${z.farbe}`,
        title: `${z.name} seit ${formatStart(seit)}`,
        'aria-label': `${z.name}: ${haupt}${dauer.tage ? `, ${neben}` : ''}`,
      });
      const zeit = el('span', { class: 'frei-kopfzeit' });
      if (dauer.tage) {
        zeit.append(`${dauer.tage.toLocaleString('de-DE')} T`, el('span', { class: 'nicht-handy' }, ` ${dauer.stunden} Std.`));
      } else {
        zeit.append(dauer.stunden ? `${dauer.stunden} Std.` : `${dauer.minuten} Min.`);
      }
      k.append(symbolSvg(z.id, { size: 18 }), zeit);
      k.addEventListener('click', onOeffne);
      host.appendChild(k);
    }
  }

  const timer = setInterval(render, TICK_MS);
  return { render, stop() { clearInterval(timer); clear(host); } };
}

/* ------------------------- Eigener Bereich ------------------------- */

export function createFreiView({ host, store, beiAenderung = () => {} }) {
  const daten = () => store.data.frei;
  let timer = null;

  // Je Zähler die Teile, die sich ändern dürfen. Die Eingabefelder gehören
  // ausdrücklich nicht dazu: Würden sie beim Tippen neu gebaut, verlöre das
  // Feld mitten in der Jahreszahl den Fokus - genau das war der Fehler beim
  // Eintragen.
  const teile = new Map();

  function speichern() {
    store.commit({ silent: true });
    beiAenderung();
  }

  function zeigeZahlen(dauer) {
    const zeile = el('div', { class: 'frei-einheiten' });
    const stuecke = [
      [String(dauer.tage), dauer.tage === 1 ? 'Tag' : 'Tage'],
      [String(dauer.stunden), dauer.stunden === 1 ? 'Stunde' : 'Stunden'],
      [String(dauer.minuten), dauer.minuten === 1 ? 'Minute' : 'Minuten'],
    ];
    for (const [zahl, einheit] of stuecke) {
      const box = el('div', { class: 'frei-einheit' });
      box.append(el('strong', {}, zahl), el('span', {}, einheit));
      zeile.appendChild(box);
    }
    return zeile;
  }

  // Zahlen und Knöpfe eines Zählers neu zeichnen - die Felder bleiben stehen.
  function aktualisiere(z) {
    const t = teile.get(z.id);
    if (!t) return;
    const eintrag = daten()[z.id];
    const dauer = dauerSeit(eintrag.seit, new Date());

    t.karte.classList.toggle('ist-aktiv', Boolean(dauer && !dauer.zukunft));

    clear(t.anzeige);
    if (dauer && !dauer.zukunft) {
      t.anzeige.appendChild(zeigeZahlen(dauer));
      t.anzeige.appendChild(el('p', { class: 'frei-meta' },
        `Seit ${formatStart(eintrag.seit)} · insgesamt ${dauer.gesamtStunden.toLocaleString('de-DE')} Stunden`));
    } else if (dauer?.zukunft) {
      t.anzeige.appendChild(el('p', { class: 'frei-leer' },
        `Startet am ${formatStart(eintrag.seit)} (liegt in der Zukunft).`));
    } else {
      t.anzeige.appendChild(el('p', { class: 'frei-leer' }, 'Noch nicht gestartet.'));
    }

    clear(t.aktionen);
    const jetztKnopf = el('button', {
      class: eintrag.seit ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm',
      type: 'button',
    }, eintrag.seit ? 'Auf jetzt setzen' : 'Jetzt starten');
    jetztKnopf.addEventListener('click', () => {
      if (eintrag.seit && !window.confirm(`Zähler „${z.name}“ wirklich auf jetzt neu starten?`)) return;
      eintrag.seit = lokalZeit();
      speichern();
      renderAll();
    });
    t.aktionen.appendChild(jetztKnopf);

    if (eintrag.seit) {
      const loeschen = el('button', { class: 'link-btn', type: 'button' }, 'Zurücksetzen');
      loeschen.addEventListener('click', () => {
        if (!window.confirm(`Startzeit für „${z.name}“ wirklich löschen?`)) return;
        eintrag.seit = null;
        speichern();
        renderAll();
      });
      t.aktionen.appendChild(loeschen);
    }
  }

  function renderAll() {
    if (!store.data) return;
    clear(host);
    teile.clear();

    const kopf = el('div', { class: 'frei-kopf' });
    kopf.append(
      el('h2', {}, 'Frei seit'),
      el('p', { class: 'feld-hinweis' },
        'Wähle Startdatum und Uhrzeit – die Zähler laufen von selbst weiter.'),
    );
    host.appendChild(kopf);

    const gitter = el('div', { class: 'frei-gitter' });

    for (const z of ZAEHLER) {
      const eintrag = daten()[z.id];

      const karte = el('section', { class: 'frei-karte', style: `--frei: ${z.farbe}` });
      const kKopf = el('div', { class: 'frei-karte-kopf' });
      kKopf.append(el('span', { class: 'frei-punkt' }), el('h3', {}, z.name));
      const anzeige = el('div', { class: 'frei-anzeige' });
      const eingaben = el('div', { class: 'frei-eingaben' });
      const aktionen = el('div', { class: 'frei-aktionen' });
      karte.append(kKopf, anzeige, eingaben, aktionen);

      // Datum und Uhrzeit getrennt: so reicht es, einfach nur den Tag zu
      // wählen, statt wie bei datetime-local beides ausfüllen zu müssen.
      const datumWrap = el('label', { class: 'field frei-feld' });
      datumWrap.appendChild(el('span', {}, 'Aufgehört am'));
      const datumFeld = el('input', {
        type: 'date',
        value: datumTeil(eintrag.seit),
        'aria-label': `${z.name} Datum`,
      });
      datumWrap.appendChild(datumFeld);

      const zeitWrap = el('label', { class: 'field frei-feld frei-feld-zeit' });
      zeitWrap.appendChild(el('span', {}, 'Uhrzeit (optional)'));
      const zeitFeld = el('input', {
        type: 'time',
        value: zeitTeil(eintrag.seit),
        'aria-label': `${z.name} Uhrzeit`,
      });
      zeitWrap.appendChild(zeitFeld);

      // Übernimmt, was in beiden Feldern steht. Halbe Eingaben wie die
      // Jahreszahl "202" werden schlicht übergangen, bis das Datum steht.
      const uebernehmen = () => {
        const tag = datumFeld.value.trim();
        if (!tag) {
          if (eintrag.seit !== null) {
            eintrag.seit = null;
            speichern();
            aktualisiere(z);
          }
          return;
        }
        const neu = baueLokalZeit(tag, zeitFeld.value.trim() || '00:00');
        if (!neu || !istPlausibel(neu)) return;
        if (neu === eintrag.seit) return;
        eintrag.seit = neu;
        speichern();
        aktualisiere(z);
      };
      datumFeld.addEventListener('change', uebernehmen);
      zeitFeld.addEventListener('change', () => {
        // Nur eine Uhrzeit, aber noch kein Tag: dann heute.
        if (!datumFeld.value) datumFeld.value = isoDatum();
        uebernehmen();
      });

      eingaben.append(datumWrap, zeitWrap);
      gitter.appendChild(karte);

      teile.set(z.id, { karte, anzeige, aktionen });
      aktualisiere(z);
    }

    host.appendChild(gitter);

    // Läuft nur die Anzeige mit - die Felder rührt das nicht an, also auch
    // nicht, während jemand gerade tippt.
    if (!timer) {
      timer = setInterval(() => {
        if (!host.isConnected || !store.data) {
          clearInterval(timer);
          timer = null;
          return;
        }
        const panel = host.closest('.panel');
        if (panel && !panel.hidden) for (const z of ZAEHLER) aktualisiere(z);
      }, TICK_MS);
    }
  }

  return { renderAll };
}
