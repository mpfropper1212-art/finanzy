// Zähler für Nikotinfrei und Alkoholfrei: Startseiten-Widget und eigener Bereich.

import { el, clear, isoDatum } from './util.js';
import {
  ZAEHLER, lokalZeit, datumTeil, zeitTeil, baueLokalZeit,
  dauerSeit, formatDauerKurz, formatStart, istPlausibel,
} from './frei-logik.js';

const TICK_MS = 30000;

/* ------------------------ Startseiten-Widget ------------------------ */

export function createFreiWidget({ store, onUebersicht }) {
  const daten = () => store.data.frei;
  const box = el('section', { class: 'frei-widget' });

  function render() {
    clear(box);

    const kopf = el('div', { class: 'habits-kopf' });
    kopf.appendChild(el('h3', {}, 'Frei seit'));
    if (onUebersicht) {
      const mehr = el('button', { class: 'link-btn', type: 'button' }, 'Einstellungen');
      mehr.addEventListener('click', onUebersicht);
      kopf.appendChild(mehr);
    }
    box.appendChild(kopf);

    const gitter = el('div', { class: 'frei-widget-gitter' });
    const jetzt = new Date();

    for (const z of ZAEHLER) {
      const eintrag = daten()[z.id];
      const dauer = dauerSeit(eintrag.seit, jetzt);
      const text = formatDauerKurz(dauer);

      const karte = el('div', {
        class: 'frei-mini' + (dauer && !dauer.zukunft ? ' ist-aktiv' : ''),
        style: `--frei: ${z.farbe}`,
      });

      const titel = el('div', { class: 'frei-mini-kopf' });
      titel.append(el('span', { class: 'frei-punkt' }), el('span', { class: 'frei-mini-name' }, z.name));
      karte.appendChild(titel);

      if (eintrag.seit) {
        karte.append(
          el('strong', { class: 'frei-mini-wert' }, text.haupt),
          el('span', { class: 'frei-mini-neben' }, `${text.neben} · seit ${formatStart(eintrag.seit)}`),
        );
      } else {
        const aktionen = el('div', { class: 'frei-mini-aktionen' });
        const startKnopf = el('button', { class: 'btn btn-ghost btn-sm', type: 'button' }, 'Jetzt starten');
        startKnopf.addEventListener('click', () => {
          eintrag.seit = lokalZeit();
          store.commit({ silent: true });
          render();
        });
        aktionen.appendChild(startKnopf);
        if (onUebersicht) {
          const datumKnopf = el('button', { class: 'link-btn', type: 'button' }, 'Datum wählen');
          datumKnopf.addEventListener('click', onUebersicht);
          aktionen.appendChild(datumKnopf);
        }
        karte.append(el('span', { class: 'frei-mini-neben' }, 'Noch nicht gestartet'), aktionen);
      }

      gitter.appendChild(karte);
    }

    box.appendChild(gitter);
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

/* ------------------------- Eigener Bereich ------------------------- */

export function createFreiView({ host, store }) {
  const daten = () => store.data.frei;
  let timer = null;

  // Je Zähler die Teile, die sich ändern dürfen. Die Eingabefelder gehören
  // ausdrücklich nicht dazu: Würden sie beim Tippen neu gebaut, verlöre das
  // Feld mitten in der Jahreszahl den Fokus - genau das war der Fehler beim
  // Eintragen.
  const teile = new Map();

  function speichern() {
    store.commit({ silent: true });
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
