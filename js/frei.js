// Zähler für Nikotinfrei und Alkoholfrei: Startseiten-Widget und eigener Bereich.

import { el, clear, isoDatum } from './util.js';
import {
  ZAEHLER, lokalZeit, datumTeil, zeitTeil, baueLokalZeit,
  dauerSeit, formatDauerKurz, formatStart,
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

  function aenderung() {
    store.commit({ silent: true });
    renderAll();
  }

  function zeigeZahlen(dauer) {
    const zeile = el('div', { class: 'frei-einheiten' });
    const teile = [
      [String(dauer.tage), dauer.tage === 1 ? 'Tag' : 'Tage'],
      [String(dauer.stunden), dauer.stunden === 1 ? 'Stunde' : 'Stunden'],
      [String(dauer.minuten), dauer.minuten === 1 ? 'Minute' : 'Minuten'],
    ];
    for (const [zahl, einheit] of teile) {
      const box = el('div', { class: 'frei-einheit' });
      box.append(el('strong', {}, zahl), el('span', {}, einheit));
      zeile.appendChild(box);
    }
    return zeile;
  }

  function renderAll() {
    if (!store.data) return;
    clear(host);

    const kopf = el('div', { class: 'frei-kopf' });
    kopf.append(
      el('h2', {}, 'Frei seit'),
      el('p', { class: 'feld-hinweis' },
        'Wähle Startdatum und Uhrzeit – die Zähler laufen von selbst weiter.'),
    );
    host.appendChild(kopf);

    const gitter = el('div', { class: 'frei-gitter' });
    const jetzt = new Date();

    for (const z of ZAEHLER) {
      const eintrag = daten()[z.id];
      const dauer = dauerSeit(eintrag.seit, jetzt);

      const karte = el('section', {
        class: 'frei-karte' + (dauer && !dauer.zukunft ? ' ist-aktiv' : ''),
        style: `--frei: ${z.farbe}`,
      });

      const kKopf = el('div', { class: 'frei-karte-kopf' });
      kKopf.append(el('span', { class: 'frei-punkt' }), el('h3', {}, z.name));
      karte.appendChild(kKopf);

      if (dauer && !dauer.zukunft) {
        karte.appendChild(zeigeZahlen(dauer));
        karte.appendChild(el('p', { class: 'frei-meta' },
          `Seit ${formatStart(eintrag.seit)} · insgesamt ${dauer.gesamtStunden.toLocaleString('de-DE')} Stunden`));
      } else if (dauer?.zukunft) {
        karte.appendChild(el('p', { class: 'frei-leer' },
          `Startet am ${formatStart(eintrag.seit)} (liegt in der Zukunft).`));
      } else {
        karte.appendChild(el('p', { class: 'frei-leer' }, 'Noch nicht gestartet.'));
      }

      const eingaben = el('div', { class: 'frei-eingaben' });

      // Datum und Uhrzeit getrennt: so reicht es, einfach nur den Tag zu
      // wählen, statt wie bei datetime-local beides ausfüllen zu müssen.
      const datumWrap = el('label', { class: 'field frei-feld' });
      datumWrap.appendChild(el('span', {}, 'Aufgehört am'));
      const datumFeld = el('input', {
        type: 'date',
        value: datumTeil(eintrag.seit),
        'aria-label': `${z.name} Datum`,
      });
      datumFeld.addEventListener('change', () => {
        const tag = datumFeld.value.trim();
        if (!tag) {
          eintrag.seit = null;
          aenderung();
          return;
        }
        const neu = baueLokalZeit(tag, zeitTeil(eintrag.seit) || '00:00');
        if (neu) {
          eintrag.seit = neu;
          aenderung();
        }
      });
      datumWrap.appendChild(datumFeld);

      const zeitWrap = el('label', { class: 'field frei-feld frei-feld-zeit' });
      zeitWrap.appendChild(el('span', {}, 'Uhrzeit (optional)'));
      const zeitFeld = el('input', {
        type: 'time',
        value: zeitTeil(eintrag.seit),
        'aria-label': `${z.name} Uhrzeit`,
      });
      zeitFeld.addEventListener('change', () => {
        const tag = datumTeil(eintrag.seit) || datumFeld.value.trim() || isoDatum();
        const neu = baueLokalZeit(tag, zeitFeld.value.trim() || '00:00');
        if (neu) {
          eintrag.seit = neu;
          aenderung();
        }
      });
      zeitWrap.appendChild(zeitFeld);

      eingaben.append(datumWrap, zeitWrap);
      karte.appendChild(eingaben);

      const aktionen = el('div', { class: 'frei-aktionen' });
      const jetztKnopf = el('button', {
        class: eintrag.seit ? 'btn btn-ghost btn-sm' : 'btn btn-primary btn-sm',
        type: 'button',
      }, eintrag.seit ? 'Auf jetzt setzen' : 'Jetzt starten');
      jetztKnopf.addEventListener('click', () => {
        if (eintrag.seit && !window.confirm(`Zähler „${z.name}“ wirklich auf jetzt neu starten?`)) return;
        eintrag.seit = lokalZeit();
        aenderung();
      });
      aktionen.appendChild(jetztKnopf);

      if (eintrag.seit) {
        const loeschen = el('button', { class: 'link-btn', type: 'button' }, 'Zurücksetzen');
        loeschen.addEventListener('click', () => {
          if (!window.confirm(`Startzeit für „${z.name}“ wirklich löschen?`)) return;
          eintrag.seit = null;
          aenderung();
        });
        aktionen.appendChild(loeschen);
      }

      karte.appendChild(aktionen);
      gitter.appendChild(karte);
    }

    host.appendChild(gitter);

    // Nur aktualisieren, solange der Bereich auch wirklich sichtbar ist.
    if (!timer) {
      timer = setInterval(() => {
        if (!host.isConnected || !store.data) {
          clearInterval(timer);
          timer = null;
          return;
        }
        const panel = host.closest('.panel');
        if (panel && !panel.hidden && document.activeElement?.tagName !== 'INPUT') {
          renderAll();
        }
      }, TICK_MS);
    }
  }

  return { renderAll };
}
